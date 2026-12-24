// 被掃單檢查器。只計算能證實為止損的單；其餘列出原因，不推測。
import { M } from './msg.js?v=15';
import { feeRateFromVar, revived } from './pricing.js?v=15';
import { getJson, klines, volAt } from './feed.js?v=15';
const HL = 'https://api.hyperliquid.xyz/info', MIN = 60_000, DAY = 86_400_000;
const hl = (b) => getJson(HL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
export const isAddr = (a) => /^0x[0-9a-fA-F]{40}$/.test(a);

/** 純函式：把 Hyperliquid 訂單狀態與成交轉成止損清單。 */
export function parseHl(orders, fills = []) {
  const by = new Map(); for (const x of orders) { const l = by.get(x.order.oid) ?? []; l.push(x); by.set(x.order.oid, l); }
  const stops = [], skipped = {}; const skip = (r) => { skipped[r] = (skipped[r] ?? 0) + 1; };
  const times = orders.map((x) => x.statusTimestamp);
  for (const [oid, l] of by) {
    const o = l[0].order; if (!/^Stop (Market|Limit)$/.test(o.orderType)) continue;
    const trig = l.find((x) => x.status === 'triggered'), filled = l.some((x) => x.status === 'filled');
    if (!trig) { filled ? skip(M('觸發紀錄已超出查詢範圍，無法還原觸發價')) : skip(M('止損沒有觸發或已取消')); continue; }
    if (!trig.order.reduceOnly) { skip(M('不是減倉單，可能是突破進場')); continue; }
    if (!filled) { skip(M('已觸發但沒有成交')); continue; }
    const px = +trig.order.triggerPx; if (!(px > 0)) { skip(M('缺少觸發價')); continue; }
    const side = o.side === 'A' ? 1 : -1, fs = fills.filter((f) => f.oid === oid), sz = fs.reduce((s, f) => s + +f.sz, 0);
    let entry = null, openAt = null, size = sz || +l.find((x) => x.status === 'filled').order.origSz || null, fillPx = null;
    if (sz) {
      fillPx = fs.reduce((s, f) => s + f.px * f.sz, 0) / sz; const pnl = fs.reduce((s, f) => s + +f.closedPnl, 0); entry = fillPx - side * pnl / sz;
      const before = fills.filter((f) => f.coin === o.coin && f.time <= trig.statusTimestamp && f.oid !== oid).sort((a, b) => b.time - a.time);
      const st = before.find((f) => { const s = +f.startPosition, e = s + (f.side === 'B' ? 1 : -1) * f.sz; return s * side <= 1e-12 && e * side > 0; }); if (st) openAt = st.time;
    }
    stops.push({ id: String(oid), coin: o.coin, side, stop: px, at: trig.statusTimestamp, size, entry, openAt, fillPx, type: o.orderType });
  }
  stops.sort((a, b) => b.at - a.at);
  return { stops, skipped, records: orders.length, from: times.length ? Math.min(...times) : null, to: times.length ? Math.max(...times) : null, truncated: orders.length >= 2000 };
}

/** 純函式：依規則判定一筆。judge = {px, t}；bars = 判定後的 [t, high, low]。 */
export function evaluate(s, { rate, judge, bars }) {
  const ok = revived(s.side, s.stop, judge.px), exp = (s.openAt ?? s.at) + DAY;
  const after = bars.filter((b) => b[0] >= judge.t + MIN && b[0] < exp), hit = ok ? after.find((b) => (s.side === 1 ? b[2] <= s.stop : b[1] >= s.stop)) : null;
  const dist = s.entry ? s.side * (s.entry - s.stop) / s.entry : null, notes = [];
  if (dist === null) notes.push(M('查不到入場價，無法確認止損距離')); else if (dist < .01 - 1e-9 || dist > .02 + 1e-9) notes.push(dist <= 0 ? M('止損在獲利側，不符合插針復活條件') : M('止損距離 {0}%，不在 1% 至 2% 內', (dist * 100).toFixed(2)));
  if (!s.openAt) notes.push(M('查不到開倉時間，復活費用觸發當下的波動率估算')); else if (s.at >= s.openAt + DAY) notes.push(M('開倉超過 24 小時，插針復活早已到期'));
  if (Math.abs(judge.px / s.stop - 1) > .1) notes.push(M('判定價和止損價差超過 10%，請核對止損價或觸發時間'));
  if (Math.abs(judge.px / s.stop - 1) < .0015) notes.push(M('判定價很接近止損價，各交易所價差可能改變結果'));
  return { ...s, rate, judgePx: judge.px, judgeAt: judge.t, revived: ok, retouchAt: hit ? hit[0] : null, dist, eligible: dist !== null && dist >= .01 - 1e-9 && dist <= .02 + 1e-9 && !!s.openAt && s.at < s.openAt + DAY, notes };
}

const cb = async (m, t) => { const iso = (x) => new Date(x).toISOString(); return getJson(`https://api.exchange.coinbase.com/products/${m}-USD/candles?granularity=60&start=${iso(t)}&end=${iso(t + 10 * MIN)}`); };
export async function enrich(s) {
  const due = Math.ceil((s.at + 15 * MIN) / MIN) * MIN; if (Date.now() < due + 2 * MIN) return { ...s, pending: M('15 分鐘還沒到') };
  const [vol, k, c] = await Promise.all([volAt(s.coin, s.openAt ?? s.at), klines(s.coin + 'USDC', { startTime: due, limit: 1500 }), cb(s.coin, due).catch(() => [])]);
  const cm = new Map(c.map((x) => [x[0] * 1000, x[3]])); let judge = null;
  for (const b of k.slice(0, 10)) { const y = cm.get(b[0]); if (y && Math.abs(+b[1] / y - 1) <= .001) { judge = { t: b[0], px: (+b[1] + y) / 2 }; break; } }
  if (!judge) return { ...s, pending: M('15 分鐘後沒有兩個來源都合格的價格，不判定') };
  return evaluate(s, { rate: feeRateFromVar(vol.v), judge, bars: k.map((x) => [x[0], +x[2], +x[3]]) });
}

export async function checkAddress(addr, onRow = () => {}, max = 20) {
  if (!isAddr(addr)) throw new Error(M('地址格式不正確，應為 0x 開頭共 42 個字元'));
  const [orders, fills] = await Promise.all([hl({ type: 'historicalOrders', user: addr }), hl({ type: 'userFills', user: addr })]);
  const r = parseHl(orders, fills), sup = r.stops.filter((s) => ['BTC', 'ETH'].includes(s.coin)); const other = r.stops.length - sup.length;
  if (other) r.skipped[M('BTC、ETH 以外的市場')] = other; if (sup.length > max) r.skipped[M('只計算最近 {0} 筆', max)] = sup.length - max;
  r.rows = []; for (const s of sup.slice(0, max)) { let x; try { x = await enrich(s); } catch (e) { x = { ...s, pending: M('價格資料讀取失敗：{0}', e.message) }; } r.rows.push(x); onRow(x, r); }
  return r;
}

/** 使用者自備紀錄。必須有止損價欄位；沒有就明說無法辨識。時間未寫時區一律視為 UTC。 */
export function parseCsv(text) {
  const lines = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/).filter(Boolean); if (lines.length < 2) throw new Error(M('檔案沒有資料列'));
  if (lines.length > 501) throw new Error(M('一次最多 500 列'));
  const split = (l) => (l.match(/("([^"]|"")*"|[^,]*)(,|$)/g) ?? []).map((x) => x.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"').trim());
  const h = split(lines[0]).map((x) => x.toLowerCase()); const col = (...n) => h.findIndex((x) => n.includes(x));
  const c = { coin: col('coin', M('幣種')), side: col('side', M('方向')), stop: col('stop', 'stop_price', M('止損價')), at: col('triggered_at', M('觸發時間')), entry: col('entry', M('入場價')), open: col('opened_at', M('開倉時間')), size: col('size', M('數量')) };
  if (c.stop < 0) throw new Error(M('缺少 stop 欄位。只有成交紀錄無法辨識哪一筆是止損，因此不計算'));
  for (const k of ['coin', 'side', 'at']) if (c[k] < 0) throw new Error(M('缺少必要欄位：coin、side、stop、triggered_at'));
  const ts = (v) => { if (!v) return null; if (/^\d{13}$/.test(v)) return +v; if (/^\d{10}$/.test(v)) return +v * 1000; const s = v.replace(' ', 'T'); return Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(s) ? s : (s.length === 10 ? s + 'T00:00' : s) + 'Z'); };
  const stops = [], errors = [];
  lines.slice(1).forEach((l, i) => {
    const v = split(l), g = (k) => (c[k] < 0 ? '' : v[c[k]] ?? ''), coin = g('coin').toUpperCase().replace(/[-/_]?(USD[TC]?|PERP).*$/, ''), sd = g('side').toLowerCase(), side = ['long', 'buy', M('多'), M('做多')].includes(sd) ? 1 : ['short', 'sell', M('空'), M('做空')].includes(sd) ? -1 : 0;
    const at = ts(g('at')), stop = +g('stop'); if (!['BTC', 'ETH'].includes(coin)) return errors.push(M('第 {0} 列：只支援 BTC、ETH', i + 2)); if (!side) return errors.push(M('第 {0} 列：方向須為 long 或 short', i + 2));
    if (!(stop > 0)) return errors.push(M('第 {0} 列：缺少止損價，不計算', i + 2)); if (!at || at > Date.now()) return errors.push(M('第 {0} 列：觸發時間不正確', i + 2));
    stops.push({ id: 'u' + (i + 2), coin, side, stop, at, entry: +g('entry') || null, openAt: ts(g('open')) || null, size: +g('size') || null, fillPx: null, type: M('使用者提供') });
  });
  return { stops, errors };
}
