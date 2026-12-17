export const CSV_URL = 'https://raw.githubusercontent.com/royalskynet/tulip-indicator/main/history/ti_history_v2.csv';

export const FALLBACK_RECORD = Object.freeze({
  date: '2026-12-16',
  score: 93,
  state: '泡沫爆炸中・待確認',
  dry: 80.9,
  spark: 78.7,
  fire: 75.0
});

export function zoneOf(score) {
  var n = Number(score);
  if (!isFinite(n)) return '';
  if (n < 50) return '前期';
  if (n < 75) return '中期';
  if (n < 90) return '後期';
  return '爆炸中';
}

export function zoneDisplay(zone) {
  if (zone === '前期') return '泡沫前期';
  if (zone === '中期') return '泡沫中期';
  if (zone === '後期') return '泡沫後期';
  if (zone === '爆炸中') return '泡沫爆炸中';
  return zone || '';
}

export function addDays(dateStr, days) {
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr || ''));
  if (!m) return '';
  var d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (isNaN(d.getTime())) return '';
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function parseCsv(text) {
  if (text == null) return [];
  var src = String(text).replace(/^\uFEFF/, '');
  var rows = [];
  var row = [];
  var field = '';
  var inQuotes = false;
  for (var i = 0; i < src.length; i++) {
    var c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (c === '\r') {
      // ignore CR; LF pushes the row
    } else {
      field += c;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter(function (r) {
    return r.length > 0 && !(r.length === 1 && r[0] === '');
  });
}

function pickField(row, exact, prefix) {
  if (Object.prototype.hasOwnProperty.call(row, exact)) return row[exact];
  var keys = Object.keys(row);
  for (var i = 0; i < keys.length; i++) {
    if (keys[i].indexOf(prefix) === 0) return row[keys[i]];
  }
  return '';
}

function toNumber(value) {
  var n = Number(String(value == null ? '' : value).trim());
  return isFinite(n) ? n : 0;
}

export function rowToRecord(row) {
  if (!row || typeof row !== 'object') return null;
  var date = String(row.date || '').trim();
  var scoreRaw = row.TI_display != null ? row.TI_display : row.ti_display;
  var score = Number(String(scoreRaw == null ? '' : scoreRaw).trim());
  if (!date || !isFinite(score)) return null;
  return {
    date: date,
    score: score,
    state: String(row.state || '').trim(),
    dry: toNumber(pickField(row, '放大器(乾柴多高)', '放大器')),
    spark: toNumber(pickField(row, '領先引信(火星點了沒)', '領先引信')),
    fire: toNumber(pickField(row, '確認(燒起來沒)', '確認'))
  };
}

export function parseHistory(csvText) {
  var rows = parseCsv(csvText);
  if (rows.length < 2) return [];
  var header = rows[0].map(function (h) { return h.trim(); });
  var out = [];
  for (var i = 1; i < rows.length; i++) {
    var cols = rows[i];
    if (!cols.length || (cols.length === 1 && cols[0].trim() === '')) continue;
    var obj = {};
    for (var j = 0; j < header.length; j++) {
      obj[header[j]] = cols[j] !== undefined ? cols[j].trim() : '';
    }
    var rec = rowToRecord(obj);
    if (rec) out.push(rec);
  }
  return out;
}

export function coolingTerm(last, prev, prevPrev) {
  if (!last) return '冷卻跡象未現';
  var zone = zoneOf(last.score);
  var fallingNow = !!(prev && last.spark < prev.spark && last.fire < prev.fire);
  var fallingPrev = !!(prev && prevPrev && prev.spark < prevPrev.spark && prev.fire < prevPrev.fire);
  if (zone === '爆炸中' && fallingNow) {
    return fallingPrev ? '冷卻中' : '冷卻跡象出現';
  }
  if (prev && fallingNow && last.score < 75 && prev.score >= 75) {
    return '冷卻確認，回到累積';
  }
  return '冷卻跡象未現';
}

export function analyze(records) {
  if (!records || !records.length) return null;
  var last = records[records.length - 1];
  var prev = records.length > 1 ? records[records.length - 2] : null;
  var prevPrev = records.length > 2 ? records[records.length - 3] : null;
  var zone = zoneOf(last.score);
  var prevZone = prev ? zoneOf(prev.score) : null;
  var pending = prev ? zone !== prevZone : last.state.indexOf('待確認') !== -1;
  var cooling = coolingTerm(last, prev, prevPrev);
  return {
    date: last.date,
    score: last.score,
    state: last.state,
    dry: last.dry,
    spark: last.spark,
    fire: last.fire,
    zone: zone,
    prevZone: prevZone,
    pending: pending,
    cooling: cooling,
    badge: zoneDisplay(zone) + (pending ? '・待確認' : ''),
    verdict: cooling + (pending ? '，下期確認是否假警報。' : '。'),
    nextDate: addDays(last.date, 7),
    prev: prev ? {
      date: prev.date,
      score: prev.score,
      dry: prev.dry,
      spark: prev.spark,
      fire: prev.fire
    } : null
  };
}

var EN_ZONE = {
  '前期': 'Early bubble',
  '中期': 'Mid bubble',
  '後期': 'Late bubble',
  '爆炸中': 'Bursting'
};

var EN_COOLING = {
  '冷卻跡象出現': 'Cooling signs appearing',
  '冷卻中': 'Cooling',
  '冷卻確認，回到累積': 'Cooling confirmed, back to accumulating',
  '冷卻跡象未現': 'Cooling signs not yet present'
};

function normalizeDateStr(value) {
  if (value instanceof Date && !isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  var m = /^(\d{4}-\d{2}-\d{2})/.exec(String(value || ''));
  return m ? m[1] : '';
}

export function localizedText(result, lang, today) {
  if (!result) return null;
  var refDate = today !== undefined ? normalizeDateStr(today) : new Date().toISOString().slice(0, 10);
  var nextOverdue = !!(result.nextDate && refDate && result.nextDate < refDate);
  if (lang === 'en') {
    var badge = EN_ZONE[result.zone] || result.zone;
    if (result.pending) badge += ' · Pending';
    var cooling = EN_COOLING[result.cooling] || result.cooling;
    return {
      updated: 'Updated ' + result.date,
      next: nextOverdue || !result.nextDate ? 'Weekly · next TBD' : 'Weekly · next ' + result.nextDate,
      badge: badge,
      verdict: cooling + (result.pending ? '; confirm next period whether it is a false alarm.' : '.')
    };
  }
  return {
    updated: '最新 ' + result.date + ' 更新',
    next: nextOverdue || !result.nextDate ? '每週一期・下期未定' : '每週一期・下期 ' + result.nextDate,
    badge: result.badge,
    verdict: result.verdict
  };
}

function clampPercent(value) {
  var n = Number(value);
  if (!isFinite(n)) return 0;
  if (n < 0) return 0;
  if (n > 100) return 100;
  return n;
}

function formatValue(value) {
  var n = Number(value);
  if (!isFinite(n)) return '';
  return String(n);
}

function setText(el, text) {
  if (el) el.textContent = text;
}

function renderCard(card, result, lang) {
  var texts = localizedText(result, lang);
  setText(card.querySelector('[data-tulip-updated]'), texts.updated);
  setText(card.querySelector('[data-tulip-next]'), texts.next);
  setText(card.querySelector('[data-tulip-score]'), String(result.score));
  setText(card.querySelector('[data-tulip-badge]'), texts.badge);
  setText(card.querySelector('[data-tulip-verdict]'), texts.verdict);

  var needle = card.querySelector('[data-tulip-needle]');
  if (needle) {
    var deg = (clampPercent(result.score) - 50) * 1.8;
    needle.style.transform = 'rotate(' + deg.toFixed(2) + 'deg)';
  }

  var gauge = card.querySelector('[data-tulip-gauge-svg]');
  if (gauge) {
    gauge.setAttribute(
      'aria-label',
      (lang === 'en' ? 'Tulip Indicator gauge, score ' : '鬱金香指標量表，分數 ') + result.score
    );
  }

  var keys = ['dry', 'spark', 'fire'];
  for (var i = 0; i < keys.length; i++) {
    var key = keys[i];
    var pct = clampPercent(result[key]);
    var fill = card.querySelector('[data-tulip-bar="' + key + '"]');
    if (fill) fill.style.width = pct + '%';
    setText(card.querySelector('[data-tulip-value="' + key + '"]'), formatValue(result[key]));
  }
}

function initTulipCards() {
  var cards = document.querySelectorAll('[data-tulip-card]');
  if (!cards.length) return;
  var lang = (document.documentElement.lang || '').toLowerCase().indexOf('en') === 0 ? 'en' : 'zh';

  function renderAll(records) {
    var result = analyze(records && records.length ? records : [FALLBACK_RECORD]);
    if (!result) return;
    for (var i = 0; i < cards.length; i++) {
      renderCard(cards[i], result, lang);
    }
  }

  if (typeof fetch !== 'function') {
    renderAll([FALLBACK_RECORD]);
    return;
  }

  fetch(CSV_URL, { cache: 'no-store' })
    .then(function (res) {
      if (!res.ok) throw new Error('history fetch failed');
      return res.text();
    })
    .then(function (text) {
      var records = parseHistory(text);
      if (!records.length) throw new Error('history empty');
      renderAll(records);
    })
    .catch(function () {
      renderAll([FALLBACK_RECORD]);
    });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initTulipCards);
  } else {
    initTulipCards();
  }
}
