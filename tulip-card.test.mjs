import test from 'node:test';
import assert from 'node:assert/strict';
import {
  zoneOf,
  addDays,
  parseCsv,
  parseHistory,
  rowToRecord,
  analyze,
  localizedText,
  FALLBACK_RECORD,
  CSV_URL
} from './tulip-card.js';

test('zoneOf boundaries', () => {
  assert.equal(zoneOf(0), '前期');
  assert.equal(zoneOf(49.9), '前期');
  assert.equal(zoneOf(50), '中期');
  assert.equal(zoneOf(74.9), '中期');
  assert.equal(zoneOf(75), '後期');
  assert.equal(zoneOf(89.9), '後期');
  assert.equal(zoneOf(90), '爆炸中');
  assert.equal(zoneOf(100), '爆炸中');
});

test('addDays handles UTC dates', () => {
  assert.equal(addDays('2026-12-16', 7), '2026-12-23');
  assert.equal(addDays('2026-12-29', 7), '2027-01-05');
  assert.equal(addDays('', 7), '');
});

test('parseCsv strips BOM and handles quoted fields with commas and escaped quotes', () => {
  const csv = '\uFEFFa,b,c\r\n1,"x, y","say ""hi"""\r\n2,plain,ok\r\n';
  const rows = parseCsv(csv);
  assert.deepEqual(rows, [
    ['a', 'b', 'c'],
    ['1', 'x, y', 'say "hi"'],
    ['2', 'plain', 'ok']
  ]);
});

test('parseHistory reads tulip header columns', () => {
  const csv = '\uFEFF' + [
    'date,TI_display,TI_raw,state,M1,放大器(乾柴多高),領先引信(火星點了沒),確認(燒起來沒),note',
    '2026-12-09,88,70.0,後期,1,70.5,60.0,65.0,"first, row"',
    '2026-12-16,93,80.0,爆炸中,2,80.9,78.7,75.0,latest'
  ].join('\n');
  const records = parseHistory(csv);
  assert.equal(records.length, 2);
  assert.deepEqual(records[1], {
    date: '2026-12-16',
    score: 93,
    state: '爆炸中',
    dry: 80.9,
    spark: 78.7,
    fire: 75,
    carried: false
  });
});

test('rowToRecord marks carried rows from note', () => {
  const base = {
    TI_display: '91',
    state: '進行中/太晚',
    '放大器(乾柴多高)': '50.5',
    '領先引信(火星點了沒)': '77.6',
    '確認(燒起來沒)': '90.7'
  };
  assert.equal(rowToRecord({ date: '2026-12-18', ...base, note: 'M1 更新；其餘沿用 2026-12-17 列' }).carried, true);
  assert.equal(rowToRecord({ date: '2026-12-17', ...base, note: 'M1.hy_oas=3.91%' }).carried, false);
  assert.equal(rowToRecord({ date: '2026-12-17', ...base }).carried, false);
});

test('fallback analysis matches specified values', () => {
  const result = analyze([FALLBACK_RECORD]);
  assert.equal(result.date, '2026-12-17');
  assert.equal(result.score, 91);
  assert.equal(result.dry, 50.5);
  assert.equal(result.spark, 77.6);
  assert.equal(result.fire, 90.7);
  assert.equal(result.carried, false);
  assert.equal(result.baseDate, '2026-12-17');
  assert.equal('nextDate' in result, false);
  assert.equal(result.badge, '泡沫爆炸中');
  assert.equal(result.verdict, '冷卻跡象未現。');
});

test('single-period zone jump adds pending confirmation', () => {
  const records = [
    { date: '2026-12-09', score: 80, state: '', dry: 70, spark: 70, fire: 70 },
    { date: '2026-12-16', score: 92, state: '', dry: 80, spark: 80, fire: 80 }
  ];
  const result = analyze(records);
  assert.equal(result.zone, '爆炸中');
  assert.equal(result.prevZone, '後期');
  assert.equal(result.pending, true);
  assert.equal(result.badge, '泡沫爆炸中・待確認');
});

test('same zone is confirmed and drops the pending suffix', () => {
  const records = [
    { date: '2026-12-09', score: 92, state: '', dry: 80, spark: 80, fire: 80 },
    { date: '2026-12-16', score: 95, state: '', dry: 81, spark: 81, fire: 81 }
  ];
  const result = analyze(records);
  assert.equal(result.pending, false);
  assert.equal(result.badge, '泡沫爆炸中');
});

test('cooling signs appear when bursting and spark and fire both fall', () => {
  const records = [
    { date: '2026-12-09', score: 92, state: '', dry: 80, spark: 80, fire: 80 },
    { date: '2026-12-16', score: 93, state: '', dry: 80, spark: 79, fire: 78 }
  ];
  const result = analyze(records);
  assert.equal(result.cooling, '冷卻跡象出現');
  assert.equal(result.verdict, '冷卻跡象出現。');
});

test('consecutive falls produce cooling', () => {
  const records = [
    { date: '2026-12-02', score: 92, state: '', dry: 80, spark: 84, fire: 84 },
    { date: '2026-12-09', score: 93, state: '', dry: 80, spark: 82, fire: 81 },
    { date: '2026-12-16', score: 94, state: '', dry: 80, spark: 80, fire: 79 }
  ];
  const result = analyze(records);
  assert.equal(result.cooling, '冷卻中');
});

test('score falling back below 75 produces cooling confirmed', () => {
  const records = [
    { date: '2026-12-09', score: 92, state: '', dry: 80, spark: 80, fire: 80 },
    { date: '2026-12-16', score: 70, state: '', dry: 70, spark: 70, fire: 70 }
  ];
  const result = analyze(records);
  assert.equal(result.cooling, '冷卻確認，回到累積');
});

test('score falling below 75 without spark and fire both falling does not confirm cooling', () => {
  const flat = analyze([
    { date: '2026-12-09', score: 76, state: '', dry: 70, spark: 61, fire: 50 },
    { date: '2026-12-16', score: 74, state: '', dry: 68, spark: 61, fire: 50 }
  ]);
  assert.equal(flat.cooling, '冷卻跡象未現');

  const onlySpark = analyze([
    { date: '2026-12-09', score: 76, state: '', dry: 70, spark: 61, fire: 50 },
    { date: '2026-12-16', score: 74, state: '', dry: 68, spark: 59, fire: 50 }
  ]);
  assert.equal(onlySpark.cooling, '冷卻跡象未現');
});

test('carried rows do not count as independent confirmation or cooling', () => {
  const records = [
    { date: '2026-06-22', score: 59, state: '累積', dry: 50, spark: 33.6, fire: 22.7, carried: false },
    { date: '2026-12-17', score: 91, state: '進行中/太晚', dry: 50, spark: 77.6, fire: 90.7, carried: false },
    { date: '2026-12-18', score: 91, state: '', dry: 50, spark: 70, fire: 80, carried: true }
  ];
  const result = analyze(records);
  assert.equal(result.date, '2026-12-18');
  assert.equal(result.pending, true);
  assert.equal(result.carried, true);
  assert.equal(result.baseDate, '2026-12-17');
  assert.equal(result.cooling, '冷卻跡象未現');
  assert.ok(result.badge.includes('待確認'));
  assert.equal('nextDate' in result, false);
});

test('a later independent reading in the same zone confirms after carried rows', () => {
  const records = [
    { date: '2026-06-22', score: 59, state: '累積', dry: 50, spark: 33.6, fire: 22.7, carried: false },
    { date: '2026-12-17', score: 91, state: '進行中/太晚', dry: 50, spark: 77.6, fire: 90.7, carried: false },
    { date: '2026-12-18', score: 91, state: '', dry: 50, spark: 70, fire: 80, carried: true },
    { date: '2026-12-24', score: 92, state: '', dry: 50, spark: 78, fire: 91, carried: false }
  ];
  const result = analyze(records);
  assert.equal(result.pending, false);
  assert.equal(result.carried, false);
  assert.equal(result.baseDate, '2026-12-24');
});

test('carried row crossing into a new zone is pending despite prior confirmation', () => {
  const records = [
    { date: '2026-12-10', score: 92, state: '', dry: 50, spark: 78, fire: 91, carried: false },
    { date: '2026-12-17', score: 91, state: '', dry: 50, spark: 77.6, fire: 90.7, carried: false },
    { date: '2026-12-18', score: 89, state: '', dry: 50, spark: 77, fire: 90.7, carried: true }
  ];
  const result = analyze(records);
  assert.equal(result.zone, '後期');
  assert.equal(result.pending, true);
  assert.ok(result.badge.includes('待確認'));
});

test('carried row staying in the independent zone is not newly pending', () => {
  const records = [
    { date: '2026-12-10', score: 92, state: '', dry: 50, spark: 78, fire: 91, carried: false },
    { date: '2026-12-17', score: 91, state: '', dry: 50, spark: 77.6, fire: 90.7, carried: false },
    { date: '2026-12-18', score: 91.5, state: '', dry: 50, spark: 77, fire: 90.7, carried: true }
  ];
  const result = analyze(records);
  assert.equal(result.pending, false);
});

test('localizedText explains carried-forward rows in zh and en', () => {
  const baseRecords = [
    { date: '2026-06-22', score: 59, state: '累積', dry: 50, spark: 33.6, fire: 22.7, carried: false },
    { date: '2026-12-17', score: 91, state: '進行中/太晚', dry: 50, spark: 77.6, fire: 90.7, carried: false }
  ];
  const carriedResult = analyze([
    ...baseRecords,
    { date: '2026-12-18', score: 91, state: '', dry: 50, spark: 70, fire: 80, carried: true }
  ]);
  const zh = localizedText(carriedResult, 'zh', '2026-12-18');
  const en = localizedText(carriedResult, 'en', '2026-12-18');
  assert.equal(zh.updated, '最新 2026-12-18 更新（其餘指標沿用 2026-12-17）');
  assert.equal(en.updated, 'Updated 2026-12-18 (other indicators carried from 2026-12-17)');

  const independentResult = analyze(baseRecords);
  const zhIndependent = localizedText(independentResult, 'zh', '2026-12-18');
  const enIndependent = localizedText(independentResult, 'en', '2026-12-18');
  assert.equal(zhIndependent.updated, '最新 2026-12-17 更新');
  assert.equal(enIndependent.updated, 'Updated 2026-12-17');
});

test('localized English text for fallback', () => {
  const result = analyze([FALLBACK_RECORD]);
  const en = localizedText(result, 'en', '2026-12-17');
  assert.equal(en.updated, 'Updated 2026-12-17');
  assert.equal(en.next, 'Daily · weekdays');
  assert.equal(en.badge, 'Bursting');
});

test('localizedText uses fixed daily update text in zh and en', () => {
  const result = analyze([
    { date: '2026-06-22', score: 59, state: '泡沫中期', dry: 70, spark: 50, fire: 40 }
  ]);
  const zh = localizedText(result, 'zh', '2026-12-17');
  const en = localizedText(result, 'en', '2026-12-17');
  assert.equal(zh.updated, '最新 2026-06-22 更新');
  assert.equal(zh.next, '每日更新・平日');
  assert.equal(en.updated, 'Updated 2026-06-22');
  assert.equal(en.next, 'Daily · weekdays');
});

test('single-row baseline history without pending state is not marked pending or false alarm', () => {
  const result = analyze([
    { date: '2026-06-22', score: 59, state: '累積', dry: 82.8, spark: 33.6, fire: 22.7 }
  ]);
  assert.equal(result.zone, '中期');
  assert.equal(result.pending, false);
  assert.equal(result.badge, '泡沫中期');
  assert.equal(result.verdict, '冷卻跡象未現。');
});

test('csv url points at the history file', () => {
  assert.match(CSV_URL, /ti_history_v2\.csv$/);
});
