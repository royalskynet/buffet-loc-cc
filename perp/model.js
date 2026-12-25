// 把真引擎的狀態整理成畫面要用的一份資料 L。這裡只讀，不改帳；沒有紀錄就是 0 或空，不補示意數字。
import { P } from './core/params.js?v=18';
import { md, hm } from './time.js?v=18';
import { $t, live } from './i18n.js?v=18';

const DAY = P.DAY, FEE = .0006, WAIT = 30 * DAY, sum = (a, k = 'sh') => a.reduce((x, y) => x + y[k], 0);
export const c2 = (x) => Math.round((x + Math.sign(x) * 1e-9) * 100) / 100;
/** 台北 08:00 剛好是 UTC 00:00。 */
export const strike = (t) => (Math.floor(t / DAY) + 1) * DAY;
/** 年化：持有滿 7 天才算，用最近約 7 天的每份價格換算。 */
export function yearOf(hist, since) {
  const l = hist.filter((x) => x.price > 0 && x.due && x.t >= since), z = l.at(-1), a = l.findLast((x) => z && z.due - x.due >= 7 * DAY); return a ? (z.price / a.price) ** (365 * DAY / (z.due - a.due)) - 1 : null;
}
/** 收益試算：月成交量 × 0.035% × 75% × 占比；虧損緩衝金沒滿時，池子那份先撥 20% 給它。tot 是池子現在的大小（不含你要買的）。 */
export const calc = (vol, sb, tot, full = true) => { const r = sb / (tot + sb), all = vol * .00035 * .75 * r; return { r, full, all, tot: full ? all : all * (1 - P.bufCut) }; };
/** 代理：質押％＝stSBLP 價值 ÷ $1,000；業績％＝直接邀請手續費 ÷ $600。滿 100% 取得，低於 80% 才取消。 */
export const AG = { st: 1000, fee: 600, up: 100, down: 80, off: .025, r: { norm: { d: .04, n: 0, a: 0 }, agent: { d: .07, n: .03, a: .02 } } };
const f1 = (x) => Math.floor(x * 10 + 1e-7) / 10;
export const agent = (val, fee, was = false) => { const a = val / AG.st * 100, b = fee / AG.fee * 100, t = a + b, on = t >= AG.up - 1e-9 || was && t >= AG.down - 1e-9, gap = Math.max(0, AG.up - t); return { a: f1(a), b: f1(b), t: f1(f1(a) + f1(b)), raw: t, on, needSt: Math.ceil(gap / 100 * AG.st - 1e-7), needVol: Math.ceil(gap / 100 * AG.fee / FEE / 1e4 - 1e-7) * 1e4 }; };
export const prize = (on, d, n = 0, a = 0) => { const r = on ? AG.r.agent : AG.r.norm; return { d: d * r.d, n: n * r.n, a: a * r.a, tot: d * r.d + n * r.n + a * r.a }; };
// 五欄：名稱、占比、用途、管制、放的資產
const WHERE = live(() => ([[$t('多簽金庫'), .5, $t('大部分資金'), $t('5 人中 3 人簽核；付款合約沒有權限動用'), [['BTC', .25], ['ETH', .15], [$t('USDC，含復活賠付準備金'), .1]]], [$t('交易所避險帳戶'), .4, $t('抵銷交易者的漲跌'), $t('下單金鑰不能提款；提款地址固定'), [[$t('USDC，放在交易所的避險資金'), .4]]], [$t('鏈上付款合約'), .1, $t('立即賣出時從這裡付'), $t('餘額低就由多簽補充'), [[$t('USDC，即時付款'), .1]]]]));
const R = { rv: [11396, 11622], pay: [8468, 11714], net: [-317, 3153] }; // 14 個月歷史行情重播，用 $25,000 單一池計算；不是池子的實際紀錄

/** 一個帳戶看到的整個池子。 */
export function make(e, me, now) {
  const s = e.s, l = s.lp, n = e.lpNow(), h = e.holding(me), src = e.sources(), k = s.stake, v = e.vault(now), held = l.total > 1e-9, hist = s.hist ?? [], nc = e.lpCore(n);
  const on = !!(k.last && now < k.to && k.last.shares > 0), paidLog = h.log.filter((x) => x.k === 'lpPaid'), ser = [...(s.ser ?? []).filter((x) => x[0] < now), [now, n.price, nc]];
  return {
    paused: e.lpWhyNot(), held, since: held ? l.since ?? null : null, start: hist[0]?.t ?? null, own: n.own, ext: n.ext, px: n.price, nc, ser, year: held ? yearOf(hist, l.since ?? 0) : null,
    // btc、eth 幣價漲跌；fee 全部市場手續費加買賣費用；bc 撥給虧損緩衝金；hedge 全部市場對沖誤差與壞帳；rva、rvb 復活費與賠付；bp 虧損緩衝金補進來
    bk: { btc: e.coinPnl('BTC'), eth: e.coinPnl('ETH'), fee: sum(P.MARKETS, (m) => src[m]?.a ?? 0) + l.tf, bc: -(l.top + n.top), hedge: sum(P.MARKETS, (m) => src[m]?.b ?? 0), rva: src.cover.a, rvb: src.cover.b, bp: l.bufIn + n.bU }, old: src.old,
    buy: h.log.filter((x) => x.k === 'lpIssued').reduce((a, x) => a + x.amt, 0), sold: sum(paidLog, 'shares'), paid: sum(paidLog, 'amt'),
    sh: h.sellable + h.queued, st: h.st, rate: h.rate || 1, units: h.shares, h,
    lw: k.last ?? null, rw: on ? k.last.shares : 0, prog: on ? Math.min(1, Math.max(0, 1 - v.left / k.last.shares)) : 0, wkA: k.to - 7 * DAY, wkB: k.to,
    dep: h.dep.map((x) => ({ id: x.id, amt: x.amt, at: x.at })), sell: h.sell.map((x) => ({ id: x.id, sh: x.shares, at: x.at, d: x.hours / 24 })), un: h.un.map((x) => ({ id: x.id, sh: x.shares, at: x.at, end: x.end })),
    wd: h.wd.map((x) => ({ id: x.id, sh: x.shares, of: x.of ?? x.shares, now: x.now ?? 0, got: x.got ?? 0, at: x.at, due: x.due, d: x.hours / 24, old: !!x.old, st: e.wdState(x), worth: c2(e.worth(x)) })),
  };
}
/** 你的總資產與累計損益。每格先算到分再相加，畫面加總一定相等。 */
export function acct(e, me, L) {
  const a = e.assets(me), h = L.h, ps = e.open((p) => p.acct === me), up = ps.reduce((x, p) => x + Math.max(-p.margin, e.upnl(p, e.px(p.mkt) ?? p.entry)), 0), mg = c2(sum(ps, 'margin')), pnl = c2(up), dep = c2(sum(L.dep, 'amt')), wd = c2(h.queued * L.px);
  const S = h.src, x = { coin: c2(S.cB + S.cE), fee: c2(S.fee + S.tf), bc: c2(S.top), hedge: c2(S.hedge), bp: c2(S.buf), cover: c2(S.own), rev: c2(S.cover), grow: c2(h.grow), tf: c2(S.paid), real: c2(h.real) }, g = c2(h.pnl + h.real), odd = c2(g - Object.values(x).reduce((p, q) => p + q, 0));
  x.coin = c2(x.coin + odd); // 每格進位後差的一兩分放進幣價那格，不讓「插針復活」憑空出現金額
  return { av: a.free, ct: a.perp, free: h.sellable, sb: a.sblp, stq: h.stU, ss: a.st, un: a.un, dep, wd, owe: c2(a.queue - dep - wd), qu: a.queue, earn: a.earn, tot: a.total, ps, mg, pnl, hold: c2(a.perp - mg - pnl), gain: { g, ...x } };
}
/** 池內資產現在的樣子，加總等於池子大小。 */
export function mix(e) {
  const s = e.s, nav = e.nav(), btc = e.coinWorth('BTC'), eth = e.coinWorth('ETH'), mgn = e.hedgeEquity() + s.pool.inTransit, pay = Math.min(s.lp.liq, Math.max(0, nav - btc - eth - mgn)), v = { btc, eth, vlt: nav - btc - eth - mgn - pay, mgn, pay };
  return Object.keys(v).map((k) => ({ k, tg: MIX[k], v: v[k], pc: nav > 0 ? v[k] / nav : 0 }));
}
const MIX = { btc: P.mix.BTC, eth: P.mix.ETH, vlt: P.mix.vault, mgn: P.mix.hedge, pay: P.mix.pay }, TF = P.lpFee, fl2 = (x) => Math.floor(x * 100 + 1e-6) / 100;

export function createModel(c) {
  const e = () => c.sim.e, ext = (L) => L.ext, pool = (L) => L.own + L.ext;
  return { DAY, FEE, WAIT, WHERE, R, AG, MIX, TF, LIQ: P.payMax, get NOW() { return c.now(); }, c2, sum, strike, ext, pool, calc, agent, prize, units: (L) => L.units, make: () => make(e(), c.ME, c.now()), acct: (L) => acct(e(), c.ME, L), mix: () => mix(e()), lock: () => e().lockedCash(),
    buf: () => { const b = e().bufferNow(); return { bal: b.bal, tgt: b.target, r: b.rate, d: b.hours / 24, full: b.full, pc: Math.floor(b.rate * 1e4 + 1e-5) / 100 }; },
    /** 目前可立即賣出。 */
    room: () => e().quota(),
    qSell: (L, sh) => { const p = e().sellPlan(sh); return { ...p, sh, cut: p.rest > 1e-9, d: e().bufferNow().hours / 24 }; },
    qBuy: (L, amt) => { const fee = c2(amt * TF); return { amt, px: L.px, fee, sh: fl2((amt - fee) / L.px) }; },
    /** 近 24 小時漲跌；紀錄還不到 24 小時就從最早一點算，from 是起點。 */
    chg: (L) => { const t = c.now() - DAY, a = L.ser.findLast((r) => r[0] <= t + 9e5) ?? L.ser[0]; return { v: a[1] > 0 ? L.px / a[1] - 1 : 0, from: a[0], day: a[0] <= t + 9e5 }; },
    /** BTC、ETH 同跌 x，其他條件不變。 */
    drop: (x) => (P.mix.BTC + P.mix.ETH) * x,
    dz: (t) => $t('{0} 月 {1} 日 {2}', +md(t).slice(0, 2), +md(t).slice(3), hm(t)),
    /** 單戶單一市場上限：沒有外部持有人 4%，有了之後 2%。more 是這次準備買入的金額。 */
    cap: (L, more = 0) => Math.floor((e().capBase() + more) * e().half() * (L.ext + more > .005 ? .02 : .04)) };
}
