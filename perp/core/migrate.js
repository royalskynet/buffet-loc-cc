// 舊存檔轉成現在的單一 SBLP 池。只讀舊檔、回傳新檔，不改動傳進來的物件。
// 轉換規則：舊份額按轉換當下的現值，換成每份 $1.0000 的 SBLP；倉位、委託、復活、紀錄與所有現金照搬相加。
import { Engine } from './engine.js?v=15';
import { Pool } from './pool.js?v=15';
import { PaperVenue } from './hedge.js?v=15';
import { LP, SRC } from './lp.js?v=15';
import { P } from './params.js?v=15';
import { r6 } from './pricing.js?v=15';

const sum = (a, f) => a.reduce((s, x) => s + f(x), 0), add = (l) => l.reduce((o, x) => { for (const k in x ?? {}) if (Number.isFinite(x[k])) o[k] = (o[k] ?? 0) + x[k]; return o; }, {});
/** 舊的市場池：只看自己的市場，不含復活的負債。 */
class OldMarket extends Engine { constructor(s, m) { super({ state: { ...s, acct: {} } }); this.m = m; } get mk() { return [this.m]; } covers() { return []; } }
const lastX = (seen) => Math.max(0, ...Object.keys(seen ?? {}).map((k) => +(/^X(\d+)$/.exec(k)?.[1] ?? 0)));
/** 第 3 版的空白狀態：每日 08:00 成交、沒有緩衝層與池內 BTC、ETH。舊檔先轉到這裡，再由 fromV3 轉成現在的格式。 */
const blank = (t, o = {}) => { const s = new Pool({ t, macro: o.macro, macroUntil: o.macroUntil }).s; delete s.coin; delete s.dayCoin; s.pool.buffer = 0; s.lp = { own: s.lp.own, ext: 0, shares: {}, total: 0, dep: [], wd: [], escrow: 0, net: 0, due: null, inc: 0 }; return s; };

/** 在途調撥直接算到目的地，避免編號與備用帳戶混在一起。 */
function land(s) { for (const x of Object.values(s.xfer ?? {})) { s.pool.inTransit -= x.amt; if (x.to === 'hedge') s.hedge.cash += x.amt; else s.pool.cash += x.amt; } s.pool.cash += s.pool.inTransit; s.pool.inTransit = 0; delete s.xfer; }
function finish(s, seen) {
  const e = new Pool({ state: s }), v = new PaperVenue('主場所（模擬）'); for (const m of P.MARKETS) v.s.pos[m] = s.hedge.pos[m].qty; e.s.hist = [];
  return JSON.parse(JSON.stringify({ ver: 3, engine: e.s, v: [v.s], oms: { box: {}, active: 0, downSince: null, tries: 0, tr: { at: s.t, n: lastX(seen), wait: [] } } }));
}

/** 上一版：市場各一池、復活另一池。 */
function fromSplit(raw) {
  const z = structuredClone(raw), M = P.MARKETS, old = z.pools, all = Object.values(old), ins = old.INS, s = blank(z.t, ins); if (!z.acct || !M.every((m) => old[m]) || !ins) throw new Error('舊存檔格式不符');
  all.forEach(land); const worth = {}, cuts = {}, gain = {};
  for (const m of M) { const e = new OldMarket(old[m], m), l = old[m].lp, cut = l ? Math.max(0, e.lpIncome() - l.inc) * LP.protocolCut : 0, own = l?.own ?? 0, d = e.nav() - cut - own - (l?.ext ?? 0), ext = l ? l.ext + (d < 0 ? -Math.min(l.ext, Math.max(0, -d - own)) : own + l.ext > 0 ? d * l.ext / (own + l.ext) : 0) : 0; cuts[m] = cut; worth[m] = l?.total > 1e-9 ? ext / l.total : 1; gain[m] = e.nav() + old[m].pool.feesPayable - 10_000 - (l ? l.net - l.escrow : 0); }
  Object.assign(s, { t: z.t, n: z.n, seen: { ...z.seen }, acct: z.acct, day: Math.max(...all.map((x) => x.day)), seq: sum(all, (x) => x.seq) });
  for (const k of ['pos', 'done', 'orders', 'quotes']) s[k] = Object.assign({}, ...M.map((m) => old[m][k]));
  for (const k of ['src', 'qp', 'var', 'var15', 'varAt', 'min', 'dev']) s[k] = Object.fromEntries(M.filter((m) => old[m][k]?.[m] !== undefined).map((m) => [m, old[m][k][m]]));
  s.pool = add(all.map((x) => x.pool)); s.pnl = { ...s.pnl, ...add(all.map((x) => x.pnl)) }; delete s.pnl.settle;
  s.hedge.cash = sum(all, (x) => x.hedge.cash); s.hedge.seq = Math.max(0, ...all.map((x) => x.hedge.seq ?? 0)); s.hedge.connected = all.every((x) => x.hedge.connected);
  for (const m of M) { const a = old[m].hedge.pos[m], b = ins.hedge.pos[m], q = a.qty + b.qty, c = a.qty * a.avg + b.qty * b.avg; if (Math.abs(q) < 1e-12) { s.hedge.cash -= c; s.hedge.pos[m] = { qty: 0, avg: 0 }; } else s.hedge.pos[m] = { qty: q, avg: c / q }; }
  s.payouts = M.flatMap((m) => old[m].payouts.map((x) => ({ ...x, mkt: m }))).sort((a, b) => a.at - b.at); s.paid = M.flatMap((m) => old[m].paid); s.outDay = add(all.map((x) => x.outDay));
  for (const m of M) { const f = old[m].funding; if (f.rate[m] !== undefined) s.funding.rate[m] = f.rate[m]; Object.assign(s.funding.done, f.done); for (const [k, x] of Object.entries(f.snaps)) s.funding.snaps[k] = { ...x, hedge: x.hedge + (ins.funding.snaps[k]?.hedge ?? 0) }; }
  s.coverDay = ins.coverDay; s.breakerDone = 0; s.arb = { ...add(M.map((m) => old[m].arb)), open: M.flatMap((m) => old[m].arb.open) }; delete s.arb.alert;
  // 停止狀態從嚴：任一市場池停了，整池跟著停；復活池停了，只停售復活。
  for (const m of M) for (const [k, f] of Object.entries(old[m].flags)) if (f) s.flags[k] ??= f; { const f = ins.flags, x = f.stopSale ?? f.pause ?? f.frozen ?? f.reduceOnly ?? f.stopOpen; if (x) s.flags.stopSale ??= x; }

  // 份額
  const l = s.lp, ls = M.map((m) => [m, old[m].lp]).filter(([, x]) => x), book = {}; l.shares = {}; l.book = book; l.acc = { fee: 0, other: 0, shield: 0, BTC: 0, ETH: 0, cover: 0 }; l.high = 1;
  for (const [m, x] of ls) {
    for (const [a, n] of Object.entries(x.shares)) if (n > 1e-9) l.shares[a] = (l.shares[a] ?? 0) + n * worth[m];
    for (const w of x.wd) l.wd.push({ ...w, shares: w.shares * worth[m] }); l.dep.push(...x.dep); l.escrow += x.escrow; l.net += x.net; l.cut = (l.cut ?? 0) + (x.cut ?? 0) + cuts[m]; if (x.due != null) l.due = Math.max(l.due ?? 0, x.due); if (x.since) l.since = Math.min(l.since ?? Infinity, x.since);
    for (const [a, b] of Object.entries(x.book ?? {})) { const y = book[a] ??= { cost: 0, real: 0, base: { fee: 0, other: 0, shield: 0, BTC: 0, ETH: 0, cover: 0 }, log: [] }; if ((x.shares[a] ?? 0) > 1e-9) { y.cost += b.cost; y.base[m] -= x.shares[a] * worth[m] - b.cost; } y.real += b.real; y.log.push(...b.log.map((r) => ({ ...r, old: m }))); }
  }
  l.dep.sort((a, b) => a.at - b.at); l.wd.sort((a, b) => a.at - b.at);
  for (const [a, y] of Object.entries(book)) { y.log.sort((p, q) => p.t - q.t); const n = l.shares[a] ?? 0; if (n > 1e-9) { y.base.other = -(n - y.cost); y.log.push({ k: 'lpMerge', t: z.t, amt: r6(n), shares: n, price: 1, id: 'merge', at: z.t, due: null }); } }
  l.total = l.ext = sum(Object.values(l.shares), (x) => x); s.pool.feesPayable += cuts.BTC + cuts.ETH; const e = new Pool({ state: s }); l.own = e.nav() - l.ext; l.inc = e.lpIncome();
  s.dayStart = sum(all, (x) => x.dayStart) - cuts.BTC - cuts.ETH;
  // 三本帳接著舊數字算；復活併入前的損益直接沿用
  s.start = 25_000; s.book = { BTC: 0, ETH: 0, old: 0 }; s.rev = { BTC: 0, ETH: 0 }; e.s.book = s.book; e.s.rev = s.rev; e.s.lp = l; const u = e.books(); for (const m of M) s.book[m] = gain[m] - u[m];
  const cover = e.nav() + s.pool.feesPayable - s.start - (l.net - l.escrow) - gain.BTC - gain.ETH; s.rev.BTC = cover - u.cover; s.book.BTC += s.rev.BTC;
  // 手續費收入與協議分成照舊帳沿用，下次結算只算轉換之後的變動
  for (const m of M) { const q = old[m].pnl; s.inc[m] = (q.fees ?? 0) + (q.hedgeFee ?? 0); s.cutBy[m] = (old[m].lp?.cut ?? 0) + cuts[m]; } s.revFee = ins.pnl.reviveFees ?? 0; { const b = e.books(); l.mark = { BTC: b.BTC, ETH: b.ETH, cover: b.cover + b.old }; l.incAt = { ...s.inc }; }
  return finish(s, z.seen);
}

/** 更早的版本：本來就是單一池，只是還沒有 SBLP。 */
function fromSingle(raw) {
  const o = structuredClone(raw.engine); if (!o?.acct || !o.pos || !o.done) throw new Error('舊存檔格式不符'); land(o); const d = blank(o.t, o), s = { ...d, ...o, flags: { ...d.flags, ...o.flags } }; s.hedge.orders = {}; for (const m of P.MARKETS) s.hedge.lagSince[m] = null;
  for (const p of Object.values(s.pos)) if (p.cover && ['active', 'waiting', 'revived'].includes(p.cover.status)) p.cover.legacy = true; for (const x of Object.values(s.orders)) if (x.type === 'open') x.legacy = true;
  s.start = 25_000; s.book = { BTC: 0, ETH: 0, old: 0 }; s.rev = { BTC: 0, ETH: 0 }; s.hist = []; const e = new Pool({ state: s }); if (!o.lp) e.s.lp = { ...d.lp, own: e.nav(), inc: e.lpIncome() };
  const u = e.books(), l = e.s.lp; e.s.book.old = e.nav() + e.s.pool.feesPayable - e.s.start - (l.net - l.escrow) - u.BTC - u.ETH - u.cover; e.s.lp.acc ??= { fee: 0, other: 0, shield: 0, BTC: 0, ETH: 0, cover: 0 }; { const b = e.books(); l.mark = { BTC: b.BTC, ETH: b.ETH, cover: b.cover + b.old }; l.incAt = { ...e.s.inc }; } return finish(e.s, o.seen);
}
/**
 * 第 3 版（每日 08:00 成交）→ 現在（隨時買賣、超額排隊、緩衝層、池內 BTC 與 ETH）。
 * 1. 每份價格照轉換當下的淨值算，協議分成先結清；所有人的 SBLP、stSBLP、解除質押中的份數都不變。
 * 2. 還沒成交的買入：錢留在排隊，轉換後第一個合格價格成交，照舊規則不收費。
 * 3. 還沒付款的賣出：照原本的 08:00 付款，不收費，不重新等 24／48／72 小時；付款前可以取消。
 * 4. 緩衝層另外放 $2,500，加上舊檔已累積的清算費；不算進池子，也不算進份額價格。
 * 5. 池內 BTC、ETH 在轉換後第一個合格價格配置，不算成本，所以池子淨值不變。
 */
export function fromV3(raw) {
  const z = structuredClone(raw); if (!z.engine?.lp || !Array.isArray(z.engine.lp.dep) || !Array.isArray(z.engine.lp.wd)) throw new Error('舊存檔格式不符'); const e = new Pool({ state: z.engine }), s = e.s, l = s.lp, B = P.DAY;
  s.coin = { BTC: 0, ETH: 0, net: { BTC: 0, ETH: 0 }, ready: false }; s.dayCoin = 0; s.pool.buffer = (s.pool.buffer ?? 0) + P.buffer;
  const inc = e.lpIncome(), cut = Math.max(0, inc - l.inc) * LP.protocolCut, d = e.nav() - cut - l.own - l.ext, w = l.own + l.ext, k = w > 0 ? l.ext / w : 0, x = d < 0 ? -Math.min(l.ext, Math.max(0, -d - l.own)) : d * k;
  const p0 = l.total > 1e-9 ? l.ext / l.total : 1, px = l.total > 1e-9 ? (l.ext + x) / l.total : 1, per = (v) => (l.total > 1e-9 ? v / l.total : 0), feeD = per((inc - l.inc - cut) * k), shieldD = per(x - d * k), books = e.books(), mk = l.mark ?? { cover: 0 }, covD = per((books.cover + books.old - mk.cover) * k);
  const map = (o = {}) => ({ ...SRC(), fee: o.fee ?? 0, cover: o.cover ?? 0, own: o.shield ?? 0, hedge: (o.other ?? 0) - (o.cover ?? 0) }), acc = map(l.acc); acc.fee += feeD; acc.cover += covD; acc.own += shieldD; acc.hedge += px - p0 - feeD - covD - shieldD;
  const c = e.cutSplit(cut); for (const m of P.MARKETS) s.cutBy[m] += c[m]; l.incAt = { ...s.inc }; s.pool.feesPayable += cut; s.dayStart -= cut;
  const book = {}; for (const [a, b] of Object.entries(l.book ?? {})) book[a] = { ...b, base: map(b.base) };
  const nl = { own: l.own + d - x, ext: l.ext + x, px, shares: l.shares, total: l.total, escrow: l.escrow, net: l.net, due: l.due, inc: Math.max(inc, l.inc), acc, high: Math.max(l.high ?? 1, px), book, cut: 0, liq: P.payMax, incAt: l.incAt, ...(l.since ? { since: l.since } : {}),
    q: l.dep.map((y) => ({ k: 'buy', ...y, old: true })), wd: l.wd.map((y) => ({ ...y, of: y.shares, now: 0, got: 0, hours: null, old: true, due: (Math.floor(y.at / B) + 1) * B })) };
  s.lp = { ...nl, ...e.blankDay() }; s.lp.cut = (l.cut ?? 0) + cut; if (s.lp.ext < 1e-9) s.lp.ext = 0; s.lp.tinc = s.lp.inc; s.lp.at = e.lvl(); if (!s.hist?.length) { s.hist = []; e.snap(null); }
  return JSON.parse(JSON.stringify({ ...z, ver: 4, engine: s }));
}
export const migrate = (raw) => (raw?.pools ? fromV3(fromSplit(raw)) : raw?.ver === 3 ? fromV3(raw) : fromV3(fromSingle(raw)));
