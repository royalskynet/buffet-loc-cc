import test from 'node:test';
import assert from 'node:assert/strict';
import {
  zoneOf,
  addDays,
  parseCsv,
  parseHistory,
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
    fire: 75
  });
});

test('fallback analysis matches specified values', () => {
  const result = analyze([FALLBACK_RECORD]);
  assert.equal(result.date, '2026-12-16');
  assert.equal(result.score, 93);
  assert.equal(result.dry, 80.9);
  assert.equal(result.spark, 78.7);
  assert.equal(result.fire, 75);
  assert.equal(result.nextDate, '2026-12-23');
  assert.equal(result.badge, '泡沫爆炸中・待確認');
  assert.equal(result.verdict, '冷卻跡象未現，下期確認是否假警報。');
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

test('localized English text for fallback', () => {
  const result = analyze([FALLBACK_RECORD]);
  const en = localizedText(result, 'en', '2026-12-17');
  assert.equal(en.updated, 'Updated 2026-12-16');
  assert.equal(en.next, 'Weekly · next 2026-12-23');
  assert.equal(en.badge, 'Bursting · Pending');
});

test('localizedText marks overdue nextDate as TBD in zh and en', () => {
  const result = analyze([
    { date: '2026-06-22', score: 59, state: '泡沫中期', dry: 70, spark: 50, fire: 40 }
  ]);
  const zhOverdue = localizedText(result, 'zh', '2026-12-17');
  const enOverdue = localizedText(result, 'en', '2026-12-17');
  assert.equal(zhOverdue.updated, '最新 2026-06-22 更新');
  assert.equal(zhOverdue.next, '每週一期・下期未定');
  assert.equal(enOverdue.updated, 'Updated 2026-06-22');
  assert.equal(enOverdue.next, 'Weekly · next TBD');

  const zhFresh = localizedText(result, 'zh', '2026-06-25');
  const enFresh = localizedText(result, 'en', '2026-06-25');
  assert.equal(zhFresh.next, '每週一期・下期 2026-06-29');
  assert.equal(enFresh.next, 'Weekly · next 2026-06-29');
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
