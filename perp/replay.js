// 近期真實行情回放：固定規則取樣，用同一套規則計算。純展示，不進引擎、不是任何人的交易。
import { P } from './core/params.js?v=11';
import { getJson, klines } from './core/feed.js?v=11';
import { feeRateFromVar, minuteVar, revived } from './core/pricing.js?v=11';
import { M } from './core/msg.js?v=11';
const MIN = P.MIN, H = P.HOUR, r2 = (x) => Math.round(x * 100) / 100, avg = (a, b) => (a + b) / 2;
export const RULE = { dist: .015, want: 10, maxDays: 14 };

/** 兩個來源都有的每分鐘價格。bn：幣安 K 線；cb：Coinbase [秒, 低, 高, 開, 收]。 */
export function merge(bn, cb) {
  const c = new Map(cb.map((x) => [x[0] * 1000, x])), out = [];
  for (const k of bn) { const y = c.get(k[0]); if (!y) continue; const a = +k[1], b = +y[3], o = avg(a, b); out.push({ t: k[0], a, b, o, h: avg(+k[2], +y[2]), l: avg(+k[3], +y[1]), ok: Math.abs(a - b) / o <= P.maxDevOpen }); }
  return out;
}
/** 每小時整點各開一筆多空，止損 1.5%，各看 24 小時。closes：幣安每分鐘收盤 Map，用來算當時費率。 */
/** 每列另附 path：觸發前 25 分到後 60 分的每分鐘價格，給小圖用；pre 是觸發那一分在 path 的位置。 */
export function scan(mkt, bars, closes, from) {
  const out = []; let opened = 0, skipped = 0; const at = new Map(bars.map((b, i) => [b.t, i])), end = bars.at(-1)?.t ?? 0;
  for (let t = Math.ceil(from / H) * H; t <= end; t += H) {
    const i = at.get(t), b0 = bars[i]; if (!b0?.ok) { skipped += 2; continue; }
    for (const side of [1, -1]) {
      opened++; const stop = r2(b0.o * (1 - side * RULE.dist)), exp = t + P.cover.term, hit = (b) => side * ((side > 0 ? b.l : b.h) - stop) <= 0;
      let j = i; while (j < bars.length && bars[j].t < exp && !(bars[j].ok && hit(bars[j]))) j++; if (j >= bars.length || bars[j].t >= exp) continue;
      const trigAt = bars[j].t + MIN; let k = j; while (k < bars.length && !(bars[k].t >= trigAt + P.cover.wait && bars[k].ok)) k++; if (k >= bars.length) continue; // 還沒到判定時間
      const g = bars[k], ok = revived(side, stop, g.o); let back = null; if (ok) for (let n = k; n < bars.length && bars[n].t < exp; n++) if (bars[n].ok && hit(bars[n])) { back = bars[n].t; break; }
      const c = []; for (let x = t - (P.cover.volN + 1) * MIN; x < t; x += MIN) if (closes.has(x)) c.push(closes.get(x));
      out.push({ id: `${mkt}${side > 0 ? 'L' : 'S'}${t}`, mkt, side, openAt: t, entry: r2(b0.o), stop, trigAt, judgeAt: g.t, a: g.a, b: g.b, judgePx: r2(g.o), revived: ok, retouchAt: back, rate: c.length > P.cover.volN ? feeRateFromVar(minuteVar(c)) : null, pre: j - Math.max(0, j - 25), path: bars.slice(Math.max(0, j - 25), j + 61).map((b) => r2(b.o)) });
    }
  }
  return { rows: out, opened, skipped };
}
/** 同市場、同方向、同一分鐘觸發且結果相同的合併；結果不同就分開列。 */
export function group(rows, result = (x) => `${x.revived}|${!!x.retouchAt}`) { const g = new Map(); for (const x of rows) { const k = `${x.mkt}|${x.side}|${Math.floor(x.trigAt / MIN)}|${result(x)}`; g.has(k) ? g.get(k).push(x) : g.set(k, [x]); } return [...g.values()]; }
/** 只採計 start 之後 24 小時起觸發的，這樣每個觸發時間點的樣本都完整。 */
export function pick(all, start) {
  const l = all.filter((x) => x.trigAt > start + P.cover.term).sort((a, b) => b.trigAt - a.trigAt || (a.id < b.id ? -1 : 1));
  return { total: l.length, revived: l.filter((x) => x.revived).length, retouch: l.filter((x) => x.retouchAt).length, rows: group(l).flat() };
}

const iso = (t) => new Date(t).toISOString();
async function pool(jobs, n = 3) { const out = []; let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < jobs.length) { const k = i++; out[k] = await jobs[k](); } })); return out.flat(); }
export async function load(now = Date.now()) {
  const end = Math.floor(now / MIN) * MIN, top = Math.floor(now / H) * H, bn = { BTC: [], ETH: [] }, cb = { BTC: [], ETH: [] }; let have = { bn: end, cb: end };
  for (let days = 2; ; days++) {
    const start = top - days * P.DAY, bs = start - P.DAY - 2 * MIN, jobs = (a, z, n, f) => { const l = []; for (let t = a; t < z; t += n * MIN) l.push(() => f(t, Math.min(z, t + n * MIN) - MIN)); return l; };
    const res = await Promise.all(P.MARKETS.flatMap((m) => [pool(jobs(bs, have.bn, 1500, (a, z) => klines(m + 'USDC', { startTime: a, endTime: z, limit: 1500 }))), pool(jobs(start, have.cb, 300, (a, z) => getJson(`https://api.exchange.coinbase.com/products/${m}-USD/candles?granularity=60&start=${iso(a)}&end=${iso(z)}`)), 2)]));
    P.MARKETS.forEach((m, i) => { bn[m] = [...res[i * 2], ...bn[m]].sort((a, b) => a[0] - b[0]); cb[m] = [...res[i * 2 + 1], ...cb[m]]; }); have = { bn: bs, cb: start };
    const s = P.MARKETS.map((m) => scan(m, merge(bn[m], cb[m]), new Map(bn[m].map((k) => [k[0], +k[4]])), start)), r = pick(s.flatMap((x) => x.rows), start);
    if (group(r.rows).length >= RULE.want || days >= RULE.maxDays) return { at: end, from: start + P.DAY, ...r, latest: Object.fromEntries(P.MARKETS.map((m) => [m, s[P.MARKETS.indexOf(m)].rows.sort((a, b) => b.trigAt - a.trigAt)[0] ?? null])) };
  }
}
/** 給 K 線圖用的標示，格式與 view.js 的 overlayOf 相同。 */
export const overlay = (x) => ({ id: x.id, side: x.side, live: false, entry: x.entry, stop: x.stop, zone: { from: x.trigAt, to: x.trigAt + P.cover.wait, waiting: false, left: 0 }, marks: [{ t: x.trigAt, px: x.stop, text: M('觸發'), kind: 'trig' }, { t: x.judgeAt, px: x.judgePx, text: x.revived ? M('判定：復活') : M('判定：未復活'), kind: x.revived ? 'ok' : 'end' }] });
