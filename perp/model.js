// 把真引擎的狀態整理成畫面要用的一份資料 L。這裡只讀，不改帳；沒有紀錄就是 0 或空，不補示意數字。
import { P } from './core/params.js?v=11';
import { $t, live } from './i18n.js?v=11';

const DAY = P.DAY, FEE = .0006, WAIT = 30 * DAY, BK = ['btc', 'eth', 'rev'], sum = (a, k = 'sh') => a.reduce((x, y) => x + y[k], 0);
export const c2 = (x) => Math.round((x + Math.sign(x) * 1e-9) * 100) / 100;
/** 台北 08:00 剛好是 UTC 00:00。 */
export const strike = (t) => (Math.floor(t / DAY) + 1) * DAY;
/** 年化：持有滿 7 天才算，用最近約 7 天的每份價格換算。 */
export function yearOf(hist, since) {
  const l = hist.filter((x) => x.price > 0 && x.due && x.t >= since), z = l.at(-1), a = l.findLast((x) => z && z.due - x.due >= 7 * DAY); return a ? (z.price / a.price) ** (365 * DAY / (z.due - a.due)) - 1 : null;
}
/** 收益試算：月成交量 × 0.035% × 75% × 占比。 */
export const calc = (vol, sb, tot) => { const r = sb / (tot + sb); return { r, tot: vol * .00035 * .75 * r }; };
/** 代理：質押％＝stSBLP 價值 ÷ $1,000；業績％＝直接邀請手續費 ÷ $600。滿 100% 取得，低於 80% 才取消。 */
export const AG = { st: 1000, fee: 600, up: 100, down: 80, off: .025, r: { norm: { d: .04, n: 0, a: 0 }, agent: { d: .07, n: .03, a: .02 } } };
const f1 = (x) => Math.floor(x * 10 + 1e-7) / 10;
export const agent = (val, fee, was = false) => { const a = val / AG.st * 100, b = fee / AG.fee * 100, t = a + b, on = t >= AG.up - 1e-9 || was && t >= AG.down - 1e-9, gap = Math.max(0, AG.up - t); return { a: f1(a), b: f1(b), t: f1(f1(a) + f1(b)), raw: t, on, needSt: Math.ceil(gap / 100 * AG.st - 1e-7), needVol: Math.ceil(gap / 100 * AG.fee / FEE / 1e4 - 1e-7) * 1e4 }; };
export const prize = (on, d, n = 0, a = 0) => { const r = on ? AG.r.agent : AG.r.norm; return { d: d * r.d, n: n * r.n, a: a * r.a, tot: d * r.d + n * r.n + a * r.a }; };
const WHERE = live(() => ([[$t('多簽金庫'), .5, $t('大部分資金'), $t('5 人中 3 人簽核；付款合約沒有權限動用')], [$t('交易所對沖帳戶'), .4, $t('抵銷交易者的漲跌'), $t('下單金鑰不能提款；提款地址固定')], [$t('鏈上付款合約'), .1, $t('日常付款'), $t('餘額低就由多簽補充')]]));
const R = { rv: [11396, 11622], pay: [8468, 11714], net: [-317, 3153] }; // 14 個月歷史行情重播，用 $25,000 單一池計算；不是池子的實際紀錄

/** 一個帳戶看到的整個池子。 */
export function make(e, me, now) {
  const s = e.s, l = s.lp, n = e.lpNow(), h = e.holding(me), src = e.sources(), k = s.stake, v = e.vault(now), held = l.total > 1e-9, hist = s.hist ?? [], last = hist.findLast((x) => x.price > 0 && x.due), pair = (x) => ({ a: x.a, b: x.b });
  const paidOf = (id) => h.log.filter((x) => x.k === 'lpPaid' && x.id === id), on = !!(k.last && now < k.to && k.last.shares > 0), paidLog = h.log.filter((x) => x.k === 'lpPaid');
  return {
    paused: !!(s.flags.pause || s.flags.frozen), held, since: held ? l.since ?? null : null, start: hist[0]?.t ?? null, own: n.own, ext: n.ext, px: n.price, px0: held && last ? last.price : 1, at: held ? last ?? null : null, year: held ? yearOf(hist, l.since ?? 0) : null,
    bk: { btc: pair(src.BTC), eth: pair(src.ETH), rev: pair(src.cover) }, old: src.old,
    buy: h.log.filter((x) => x.k === 'lpIssued').reduce((a, x) => a + x.amt, 0), sold: sum(paidLog, 'shares'), paid: sum(paidLog, 'amt'),
    sh: h.sellable + h.queued, st: h.st, rate: h.rate || 1, units: h.shares, h,
    lw: k.last ?? null, rw: on ? k.last.shares : 0, prog: on ? Math.min(1, Math.max(0, 1 - v.left / k.last.shares)) : 0, wkA: k.to - 7 * DAY, wkB: k.to,
    dep: h.dep.map((x) => ({ id: x.id, amt: x.amt, at: x.at })), un: h.un.map((x) => ({ id: x.id, sh: x.shares, at: x.at, end: x.end })),
    wd: h.wd.map((x) => { const g = paidOf(x.id).filter((y) => y.shares > 0); return { id: x.id, sh: x.shares, at: x.at, ...(g.length ? { of: x.shares + sum(g, 'shares'), paid: sum(g, 'amt'), first: g[0].t } : {}) }; }),
  };
}
/** 你的總資產與累計損益。每格先算到分再相加，畫面加總一定相等。 */
export function acct(e, me, L) {
  const a = e.assets(me), h = L.h, ps = e.open((p) => p.acct === me), up = ps.reduce((x, p) => x + Math.max(-p.margin, e.upnl(p, e.px(p.mkt) ?? p.entry)), 0), mg = c2(sum(ps, 'margin')), pnl = c2(up), dep = c2(sum(L.dep, 'amt')), wd = c2(h.queued * L.px);
  const g = c2(h.pnl + h.real), btc = c2(h.BTC), eth = c2(h.ETH), cover = c2(h.shield), grow = c2(h.grow), real = c2(h.real);
  return { av: a.free, ct: a.perp, free: h.sellable, sb: a.sblp, stq: h.stU, ss: a.st, un: a.un, dep, wd, owe: c2(a.queue - dep - wd), qu: a.queue, earn: a.earn, tot: a.total, ps, mg, pnl, hold: c2(a.perp - mg - pnl), gain: { g, btc, eth, cover, grow, real, rev: c2(g - btc - eth - cover - grow - real) } };
}

export function createModel(c) {
  const e = () => c.sim.e, ext = (L) => L.ext, pool = (L) => L.own + L.ext;
  return { DAY, FEE, WAIT, BK, WHERE, R, AG, get NOW() { return c.now(); }, c2, sum, strike, ext, pool, calc, agent, prize, units: (L) => L.units, make: () => make(e(), c.ME, c.now()), acct: (L) => acct(e(), c.ME, L),
    /** 單戶單一市場上限：沒有外部持有人 4%，有了之後 2%。more 是這次準備買入的金額。 */
    cap: (L, more = 0) => Math.floor((e().capBase() + more) * e().half() * (L.ext + more > .005 ? .02 : .04)) };
}
