// 三池：BTC、ETH、INS（插針復活）各自一份帳。唯一能跨池付錢的是 InsPool.settleCover，而且只付已觸發保障的差額、當場付清。
import { Engine } from './engine.js?v=9';
import { Oms, PaperVenue } from './hedge.js?v=9';
import { LP } from './lp.js?v=9';
import { P } from './params.js?v=9';
import { r6 } from './pricing.js?v=9';

const EPS = 1e-9, sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
export const POOL = {
  keys: ['BTC', 'ETH', 'INS'], name: { BTC: 'SBLP-BTC', ETH: 'SBLP-ETH', INS: 'SBLP-INS' },
  start: { BTC: { cash: 6000, hedge: 4000 }, ETH: { cash: 6000, hedge: 4000 }, INS: { cash: 3000, hedge: 2000 } },
  acctCap: .04, acctCapLp: .02, netCap: .3, lpDrop: .10,            // 6.6.4、6.6.5
  cover: { total: .6, acct: .08, side: .4, max: .10 },              // max：每張保障最多賠名目的比例（6.6.3）
};
export const poolSize = (k) => POOL.start[k].cash + POOL.start[k].hedge;

class Pool extends Engine {
  constructor(key, hub, opts) {
    super(opts.state ? { state: opts.state } : { ...opts, poolCash: POOL.start[key].cash, hedgeCash: POOL.start[key].hedge });
    this.key = key; this.hub = hub; this.out = hub.out;
  }
  emit(type, d = {}) { const e = { type, t: this.s.t, n: ++this.hub.r.n, pk: this.key, ...d }; this.hub.out.push(e); return e; }
  drain() { return this.hub.drain(); }
  capBase() { return Math.max(0, this.s.dayStart); }
  /** 執行中樞已經推進時間並去重的命令。 */
  run(c) { this.s.seq++; return this['on_' + c.type](c) ?? { ok: true }; }
  get stopped() { const f = this.s.flags; return f.pause ?? f.frozen ?? f.reduceOnly ?? f.stopOpen; }
  /** 熔斷只看自己的餘額；歸零後只准平倉，不再重複暫停。 */
  checkBreakers() {
    const s = this.s; if (s.dayStart > 0) return super.checkBreakers();
    if (!s.flags.reduceOnly) { s.flags.reduceOnly = { reason: '池子已沒有餘額，只准平倉', t: s.t, confirms: [] }; this.emit('alert', { level: 'crit', msg: s.flags.reduceOnly.reason }); }
  }
  snap(due) { const s = this.s, l = s.lp; (s.hist ??= []).push({ t: s.t, due, nav: r6(this.nav()), price: l?.total > 0 ? this.lpNow().price : null, pnl: { ...s.pnl } }); if (s.hist.length > 400) s.hist.shift(); }
}

export class MarketPool extends Pool {
  get mk() { return [this.key]; }
  get bk() { return this.hub.ins; }
  covers() { return []; }
  lockedCash() { return 0; }
  lim(k) { return k === 'acctCap' ? (this.s.lp?.total > 0 ? POOL.acctCapLp : POOL.acctCap) : POOL.netCap; }
  hedgeTarget(m, extra = 0) { return sum(this.open((p) => p.status !== 'waiting'), (p) => p.side * p.qty) + extra; } // 等待判定的部位在 INS  池對沖
  limNet(m) { return this.userNet(m); } // 等待中的倉位可能復活回來，算上限時全額計入
  coverUsage(x) { return this.hub.ins.coverUsage(x); }
  whyNoCover(m) { return this.hub.ins.whyNoCover(m); }
  whyCoverLimits(...a) { return this.hub.ins.whyCoverLimits(...a); }
  whyNoOpen(m, side) { return super.whyNoOpen(m, side) ?? (this.nav() <= 0 ? '這個池已沒有餘額，只能平倉' : null); }

  // ---- 復活結算 ----
  onTrigger(p, q) { this.fromIns(p, p.side * p.qty * (p.stop - q.px), 'trigger'); }
  onRevive(p) { const v = p.side * p.qty * ((this.px(p.mkt) ?? p.stop) - p.stop); if (v < 0) p.cover.below = -v; this.fromIns(p, v, 'revive'); }
  onSecond(p, gap) { this.fromIns(p, gap - (p.cover.below ?? 0), 'second'); }
  fromIns(p, need, kind) {
    if (!(need > EPS)) return; const x = this.hub.ins.settleCover(p, need, kind), s = this.s; s.pool.cash += x.pay; s.pnl.settle = (s.pnl.settle ?? 0) + x.pay;
    if (x.over > EPS) { // 超過 10% 的部分由用戶的這筆保證金承擔
      const y = Math.min(x.over, p.margin), a = this.account(p.acct); p.margin = r6(p.margin - y); s.pool.cash += y; a.realized = r6(a.realized - y); p.over = r6((p.over ?? 0) + y);
      this.emit('coverOver', { pos: p.id, acct: p.acct, mkt: p.mkt, amt: r6(y), kind }); x.short += x.over - y;
    }
    if (x.short > EPS) { s.pnl.badDebt += x.short; this.emit('shortfall', { pos: p.id, amt: r6(x.short), buffer: 0, pool: r6(x.short) }); }
  }
  /** 市場池已停止新倉：復活改由 INS 池直接付現金差額，不重開倉位。 */
  payAsCash(p, j) {
    const f = this.s.flags; if (!(f.reduceOnly || f.stopOpen || f.frozen || !this.s.hedge.connected || this.nav() <= 0)) return false;
    const x = this.hub.ins.settleCover(p, p.side * p.qty * (j.px - p.stop), 'cash'), a = this.account(p.acct); p.cash = r6(x.pay); a.free = r6(a.free + p.cash); a.realized = r6(a.realized + p.cash);
    this.close(p, p.stop, 'cashRevive', j); return true;
  }
  reduce(p, frac, q) { if (p.cover) for (const k of ['paid', 'below']) if (p.cover[k]) p.cover[k] *= 1 - frac; super.reduce(p, frac, q); }

  // ---- 付款與自動減倉：只看本池 ----
  payNow(amt) { return super.payNow(Math.min(amt, Math.max(0, this.s.pool.cash - this.s.pool.feesPayable))); }
  flushPayouts() {
    const s = this.s; if (s.flags.pause || !s.payouts.length) return;
    if (s.t - s.payouts[0].at >= P.payoutMaxWait) {
      const have = Math.max(0, s.pool.cash + s.pool.inTransit + this.hedgeEquity()), owe = sum(s.payouts, (x) => x.amt);
      if (have < owe - 1e-6) { const f = have / owe; for (const x of s.payouts) { const c = x.amt * (1 - f); x.amt -= c; const a = this.account(x.acct); a.realized = r6(a.realized - c); this.emit('payoutCut', { acct: x.acct, amt: r6(c) }); } s.payouts = s.payouts.filter((x) => x.amt > 1e-6); }
    }
    while (s.payouts.length) {
      const x = s.payouts[0], n = s.t - x.at >= P.payoutMaxWait ? Math.min(x.amt, Math.max(0, s.pool.cash)) : this.payNow(x.amt); if (n <= 1e-6) break;
      s.pool.cash -= n; const a = this.account(x.acct); a.free = r6(a.free + n); x.amt -= n; this.emit('payout', { acct: x.acct, amt: r6(n) }); if (x.amt <= 1e-6) s.payouts.shift(); else break;
    }
  }
  /** 淨值低於零才啟動；排序同單一池，保障中的倉位不選。 */
  maybeAdl() {
    let need = -this.nav(); if (this.adl || !(need > 1e-6)) return; const m = this.key, px = this.px(m); if (!px) return; this.adl = true;
    const list = this.open((p) => p.status === 'open' && !this.covered(p) && this.upnl(p, px) > 0).sort((a, b) => (this.upnl(b, px) / b.margin * b.lev) - (this.upnl(a, px) / a.margin * a.lev) || (a.id < b.id ? -1 : 1));
    for (const p of list) { if (need <= 1e-6) break; const cut = Math.min(this.upnl(p, px), need); this.close(p, px - p.side * cut / p.qty, 'adl', this.s.qp[m]); need = -this.nav(); }
    this.adl = false; if (list.length) this.emit('adl', { covered: need <= 1e-6, remaining: r6(Math.max(0, need)) });
  }
  onQualified(m, q) {
    super.onQualified(m, q); this.maybeAdl();
    const l = this.s.lp; if (l?.total > 0 && !this.s.flags.reduceOnly && this.lpNow().price <= (1 - POOL.lpDrop) * l.high + EPS) { this.s.flags.reduceOnly = { reason: '份額價格自高點下跌 10%，只准平倉', t: this.s.t, confirms: [] }; this.emit('alert', { level: 'crit', msg: this.s.flags.reduceOnly.reason }); }
  }

  // ---- SBLP ----
  /** 即時估值，算法與每日結算相同，但不改帳。parts：這段期間每份的損益來源。 */
  lpNow() {
    const s = this.s, l = s.lp, inc = this.lpIncome(), incD = inc - l.inc, cut = Math.max(0, incD) * LP.protocolCut, d = this.nav() - cut - l.own - l.ext;
    return { ...this.parts({ d, cut, incD, own0: l.own, ext0: l.ext, total: l.total }), cut };
  }
  parts({ d, cut, incD, own0, ext0, total }) {
    const w = own0 + ext0, sh = w > 0 ? ext0 / w : 0, e = d < 0 ? -Math.min(ext0, Math.max(0, -d - own0)) : d * sh, fee = (incD - cut) * sh, per = (x) => (total > EPS ? x / total : 0);
    return { ext: ext0 + e, own: d < 0 ? Math.max(0, own0 + d) : own0 + d - e, price: total > EPS ? (ext0 + e) / total : 1, fee: per(fee), other: per(d * sh - fee), shield: per(e - d * sh) };
  }
  onStrike(x) {
    const l = this.s.lp, a = l.acc ??= { fee: 0, other: 0, shield: 0 }, p = this.parts({ ...x, total: l.total }); if (l.total > EPS) { for (const k in a) a[k] += p[k]; l.high = Math.max(l.high ?? 0, x.px); } else l.high = 1;
    l.cut = (l.cut ?? 0) + x.cut;
  }
  lpStrike() { const l = this.s.lp, due = l?.due; super.lpStrike(); if (due !== null && due !== undefined && l.due === null) this.snap(due * P.DAY); }
  emit(type, d) {
    if (type === 'lpPaid' || type === 'lpRefund') { const a = this.account(d.acct); a.free = r6(a.free + r6(d.amt)); }
    if (type === 'lpIssued' || type === 'lpPaid' || type === 'lpRefund') this.book(type, d);
    return super.emit(type, d);
  }
  /** 每個帳戶在這個池的成本、已實現損益與紀錄。 */
  book(type, d) {
    const l = this.s.lp, b = (l.book ??= {})[d.acct] ??= { cost: 0, real: 0, base: { fee: 0, other: 0, shield: 0 }, log: [] };
    if (type === 'lpIssued') { b.cost += d.amt; for (const k in b.base) b.base[k] += d.shares * (l.acc?.[k] ?? 0); l.since ??= this.s.t; }
    if (type === 'lpPaid') { const left = l.shares[d.acct] ?? 0, f = Math.min(1, d.shares / (left + d.shares || 1)), c = b.cost * f; b.cost -= c; b.real += d.amt - c; for (const k in b.base) b.base[k] *= 1 - f; if (!(left > 1e-9)) b.cost = 0; }
    b.log.push({ k: type, t: this.s.t, amt: r6(d.amt), shares: d.shares, price: d.price, id: d.id, at: d.at, due: d.due, partial: d.partial }); if (b.log.length > 200) b.log.shift();
  }
}

export class InsPool extends Pool {
  get mk() { return P.MARKETS; }
  emit(type, d) { return ['funding', 'dayStart', 'badPrice'].includes(type) ? null : super.emit(type, d); } // 市場池已經發過同一則
  covers() { return this.hub.mkts.flatMap((e) => e.open((p) => e.covered(p))); }
  waiting(m) { return this.hub.pool(m).open((p) => p.status === 'waiting'); }
  pend(except) { return this.hub.mkts.flatMap((e) => Object.values(e.s.orders)).filter((o) => o.type === 'open' && o.cover && o.id !== except); }
  hedgeTarget(m, extra = 0) { return P.cover.hedgeWeight * sum(this.waiting(m), (p) => p.side * p.qty) + extra; }
  lockOf(p) { return this.covered(p) ? Math.max(0, POOL.cover.max * this.coverNotional(p) - (p.cover.paid ?? 0)) : 0; }
  /** 每張已售保障與待成交保障單都鎖住名目 10%，扣掉已付的。 */
  lockedCash(except) { return sum(this.covers(), (p) => this.lockOf(p)) + POOL.cover.max * sum(this.pend(except), (o) => o.notional); }
  coverUsage(except = null) {
    const c = this.covers(), o = this.pend(except), b = this.capBase(), k = POOL.cover, of = (d) => sum(c.filter((p) => !d || p.side === d), (p) => this.coverNotional(p)) + sum(o.filter((x) => !d || x.side === d), (x) => x.notional);
    return { long: of(1), short: of(-1), total: of(0), sideCap: b * k.side, totalCap: b * k.total, acctCap: b * k.acct, reserve: this.lockedCash(except), reserveCap: Math.max(0, this.s.pool.cash) };
  }
  whyNoCover(m) {
    const f = this.stopped; if (f) return 'INS 池停售：' + f.reason;
    if (!this.s.hedge.connected) return 'INS 池對沖場所斷線'; const l = this.s.hedge.lagSince[m]; if (l && this.s.t - l.t >= P.hedgeStop) return 'INS 池對沖逾 60 秒未完成';
    return super.whyNoCover(m);
  }
  whyCoverLimits(acct, side, nt, self = null, legacy = false) {
    const u = this.coverUsage(self), g = this.account(acct).group, h = this.half(), $ = (x) => '$' + Math.floor(x + 1e-6).toLocaleString('en-US');
    const mine = sum(this.covers().filter((p) => this.account(p.acct).group === g), (p) => this.coverNotional(p)) + sum(this.pend(self).filter((o) => o.group === g), (o) => o.notional);
    if (!legacy && mine + nt > u.acctCap * h + EPS) return `單戶插針復活額度 ${$(u.acctCap * h)}（兩市場合計），已用 ${$(mine)}`;
    if ((side === 1 ? u.long : u.short) + nt > u.sideCap * h + EPS) return '同方向插針復活額度已售完'; if (u.total + nt > u.totalCap * h + EPS) return '插針復活總額度已售完';
    if (u.reserveCap < u.reserve + POOL.cover.max * nt - EPS) return 'INS 池可鎖定的賠付款不足，暫停加購'; return null;
  }
  /** 唯一的跨池付款。over：超過 10% 由用戶承擔；short：INS 池真的不夠（只會發生在舊保障）。 */
  settleCover(p, need, kind) {
    const c = p.cover, s = this.s, left = c.legacy ? Infinity : Math.max(0, POOL.cover.max * this.coverNotional(p) - (c.paid ?? 0)), others = this.lockedCash() - this.lockOf(p), avail = Math.max(0, s.pool.cash - others);
    const pay = Math.min(need, left, avail), over = Math.max(0, need - left); s.pool.cash -= pay; c.paid = (c.paid ?? 0) + pay; s.pnl.settle = (s.pnl.settle ?? 0) - pay;
    if (pay > 0) this.emit('insSettle', { pos: p.id, acct: p.acct, mkt: p.mkt, kind, amt: r6(pay), over: r6(over) });
    return { pay, over, short: Math.max(0, need - pay - over) };
  }
  on_lpEnable() { return this.reject({ type: 'lpEnable' }, 'SBLP-INS 目前只用自有資金，不能買'); }
  on_lpDeposit(c) { return this.reject({ ...c, type: 'lpDeposit' }, 'SBLP-INS 目前只用自有資金，不能買'); }
  on_toHedge(c) { if (this.s.pool.cash - c.amt < this.lockedCash() - EPS) return this.reject({ id: c.id, type: 'toHedge' }, '已鎖定的賠付款不能調走'); return super.on_toHedge(c); }
  advance(t) { const d = this.s.day; super.advance(t); if (this.s.day !== d) this.s.histDue = this.s.day; }
  onQualified(m, q) { super.onQualified(m, q); const s = this.s; if (s.histDue && this.mk.every((k) => this.fresh(k))) { this.snap(s.histDue * P.DAY); s.histDue = null; } }
}

const byKey = (f) => Object.fromEntries(P.MARKETS.map((m) => [m, f(m)]));
/** 三個池的入口。讀起來像原本的單一引擎，但錢都在各池自己的帳上。 */
export class Pools {
  constructor(o = {}) {
    const z = o.state && structuredClone(o.state); this.out = [];
    this.r = z ? { v: 2, acct: z.acct, seen: z.seen, n: z.n, t: z.t } : { v: 2, acct: {}, seen: {}, n: 0, t: o.t ?? 0 };
    this.p = {}; for (const k of POOL.keys) { const e = this.p[k] = new (k === 'INS' ? InsPool : MarketPool)(k, this, z ? { state: z.pools[k] } : { t: o.t, macro: o.macro, macroUntil: o.macroUntil, backup: o.backup }); e.s.acct = this.r.acct; }
    if (!z) { for (const e of this.mkts) e.on_lpEnable({ who: 'system' }); for (const k of POOL.keys) this.p[k].snap(null); this.out.length = 0; }
    this.s = this.view();
  }
  get ins() { return this.p.INS; } get mkts() { return [this.p.BTC, this.p.ETH]; }
  pool(k) { return this.p[k]; }
  drain() { return this.out.splice(0); }
  reject(c, reason) { this.out.push({ type: 'reject', t: this.r.t, n: ++this.r.n, id: c.id, cmd: c.type, acct: c.acct, reason }); return { ok: false, reason }; }
  state() { return { ...this.r, pools: Object.fromEntries(POOL.keys.map((k) => { const { acct, ...s } = this.p[k].s; return [k, s]; })) }; }
  view() {
    const h = this, all = (k) => ({ ...h.p.BTC.s[k], ...h.p.ETH.s[k] }), one = (k) => byKey((m) => h.p[m].s[k]?.[m]);
    const v = { get t() { return h.r.t; }, get acct() { return h.r.acct; }, get seen() { return h.r.seen; }, get coverDay() { return h.ins.s.coverDay; }, get macro() { return h.ins.s.macro; }, set macro(x) { for (const k of POOL.keys) h.p[k].s.macro = x; }, get macroUntil() { return h.ins.s.macroUntil; }, set macroUntil(x) { for (const k of POOL.keys) h.p[k].s.macroUntil = x; }, get payouts() { return h.mkts.flatMap((e) => e.s.payouts); }, get funding() { return { rate: byKey((m) => h.p[m].s.funding.rate[m]), done: { ...h.p.BTC.s.funding.done, ...h.p.ETH.s.funding.done } }; } };
    for (const k of ['pos', 'done', 'orders', 'quotes']) Object.defineProperty(v, k, { get: () => all(k), enumerable: true }); for (const k of ['qp', 'src', 'var', 'var15', 'varAt', 'dev', 'min']) Object.defineProperty(v, k, { get: () => one(k), enumerable: true });
    return v;
  }
  // ---- 查詢 ----
  open(f) { return this.mkts.flatMap((e) => e.open(f)); } find(id) { return this.p.BTC.find(id) ?? this.p.ETH.find(id); }
  account(id) { return this.p.BTC.account(id); } covered(p) { return this.ins.covered(p); } coverNotional(p) { return this.ins.coverNotional(p); }
  upnl(p, px) { return this.p[p.mkt].upnl(p, px); } px(m) { return this.p[m].px(m); } fresh(m) { return this.p[m].fresh(m); } fast(m) { return this.p[m].fast(m); }
  whyNoOpen(m, s) { return this.p[m].whyNoOpen(m, s); } whyLimits(a, m, ...x) { return this.p[m].whyLimits(a, m, ...x); } whyNoCover(m) { return this.ins.whyNoCover(m); } whyCoverLimits(...a) { return this.ins.whyCoverLimits(...a); }
  coverUsage(x) { return this.ins.coverUsage(x); } userNet(m) { return this.p[m].userNet(m); } nav() { return sum(POOL.keys, (k) => this.p[k].nav()); }
  /** 單戶在某市場的上限與已用。 */
  room(acct, m) {
    const e = this.p[m], g = this.account(acct).group, cap = e.capBase() * e.half() * e.lim('acctCap');
    return { cap, used: sum(e.open((p) => this.account(p.acct).group === g), (p) => p.qty * p.entry) + sum(Object.values(e.s.orders).filter((o) => o.type === 'open' && o.group === g), (o) => o.notional) };
  }
  holding(acct, k) {
    const l = this.p[k].s.lp, sh = l?.shares[acct] ?? 0; if (!l) return null; const n = this.p[k].lpNow(), b = l.book?.[acct], wd = l.wd.filter((x) => x.acct === acct), q = sum(wd, (x) => x.shares), has = sh > EPS;
    const part = (x) => (has && b ? sh * ((l.acc?.[x] ?? 0) + n[x]) - b.base[x] : 0);
    return { shares: sh, sellable: Math.max(0, sh - q), queued: q, price: n.price, value: sh * n.price, cost: has ? b?.cost ?? 0 : 0, real: b?.real ?? 0, pnl: has ? sh * n.price - (b?.cost ?? 0) : 0, fee: part('fee'), other: part('other'), shield: part('shield'), dep: l.dep.filter((x) => x.acct === acct), wd, log: b?.log ?? [] };
  }
  /** 總資產四格：先各自取到分，再相加，畫面上一定對得起來。 */
  assets(acct) {
    const a = this.account(acct), c = (x) => Math.round(x * 100) / 100, hs = P.MARKETS.map((m) => this.holding(acct, m));
    const perp = sum(this.open((p) => p.acct === acct), (p) => p.margin + Math.max(-p.margin, this.upnl(p, this.px(p.mkt) ?? p.entry))) + a.reserved + sum(Object.values(this.s.orders).filter((o) => o.acct === acct && o.hold), (o) => o.hold.margin + o.hold.feeMax + o.hold.res);
    const x = { free: c(a.free), perp: c(perp), sblp: c(sum(hs, (h) => h.sellable * h.price)), queue: c(sum(hs, (h) => h.queued * h.price + sum(h.dep, (d) => d.amt)) + sum(this.s.payouts.filter((p) => p.acct === acct), (p) => p.amt)) };
    return { ...x, total: c(x.free + x.perp + x.sblp + x.queue) };
  }
  // ---- 命令 ----
  apply(cmd) {
    const r = this.r; if (cmd.t !== undefined) this.advance(cmd.t);
    if (cmd.id && cmd.type !== 'price') { if (r.seen[cmd.id]) { this.out.push({ type: 'duplicate', t: r.t, n: ++r.n, id: cmd.id, cmd: cmd.type }); return { ok: false, reason: '重複訊息，已忽略' }; } r.seen[cmd.id] = 1; }
    const f = this['on_' + cmd.type] ?? ROUTE[cmd.type]; if (!f) throw new Error('未知命令 ' + cmd.type);
    const out = f.call(this, cmd) ?? { ok: true }; for (const m of P.MARKETS) this.ins.planHedge(m); return out;
  }
  advance(t) { if (t > this.r.t) this.r.t = t; for (const k of POOL.keys) this.p[k].advance(this.r.t); }
  mkt(c) { const e = P.MARKETS.includes(c.mkt) && this.p[c.mkt]; return e ? e.run(c) : this.reject(c, '市場或方向不正確'); }
  both(c) { if (!P.MARKETS.includes(c.mkt)) return this.reject(c, '市場不正確'); this.ins.run(c); return this.p[c.mkt].run(c); }
  byPos(c) { return (this.mkts.find((e) => e.find(c.pos)) ?? this.p.BTC).run(c); }
  some(c) { const l = c.pool ? [this.p[c.pool]] : POOL.keys.map((k) => this.p[k]); let r; for (const e of l) r = e.run(c); return r; }
  on_cancelOrder(c) { return (this.mkts.find((e) => e.s.orders[c.order]) ?? this.p.BTC).run(c); }
  on_deposit(c) { return this.p.BTC.constructor.prototype.on_deposit.call(this.all(), c); }
  on_withdraw(c) { return this.p.BTC.constructor.prototype.on_withdraw.call(this.all(), c); }
  /** 可用餘額不屬於任何一池：三池都停才停止存提。 */
  all() { const h = this, f = (k) => (POOL.keys.every((x) => h.p[x].s.flags.pause || h.p[x].s.flags.frozen) ? { reason: k } : null); return { s: { mode: 'SIM', flags: { pause: f('pause'), frozen: f('frozen') } }, account: (a) => h.account(a), reject: (c, r) => h.reject(c, r), emit: (type, d) => h.out.push({ type, t: h.r.t, n: ++h.r.n, ...d }) }; }
  on_lpBuy({ id, acct, pool, amt }) {
    const no = (r) => this.reject({ id, type: 'lpBuy', acct }, r), e = this.p[pool]; if (!e) return no('沒有這個池子'); if (pool === 'INS') return no('SBLP-INS 目前只用自有資金，不能買');
    amt = r6(amt); const a = this.account(acct); if (!(amt > 0) || !Number.isFinite(amt)) return no('金額不正確'); if (amt > a.free + EPS) return no('超過可用餘額'); if (e.nav() <= 0) return no('這個池已沒有餘額');
    const x = e.run({ type: 'lpDeposit', id, acct, amt }); if (x.ok) a.free = r6(a.free - amt); return x;
  }
  on_lpSell({ id, acct, pool, shares }) { const e = this.p[pool]; if (!e || pool === 'INS') return this.reject({ id, type: 'lpSell', acct }, '沒有可賣的份額'); return e.run({ type: 'lpWithdraw', id, acct, shares }); }
  cashTotal() { const s = (e) => e.s.pool.cash + e.s.pool.buffer + e.s.pool.inTransit + (e.s.lp?.escrow ?? 0) + e.s.hedge.cash + sum(e.open(), (p) => p.margin) + sum(Object.values(e.s.orders).filter((o) => o.hold), (o) => o.hold.margin + o.hold.feeMax + o.hold.res); return sum(POOL.keys, (k) => s(this.p[k])) + sum(Object.values(this.r.acct), (a) => a.free + a.reserved); }
}
const ROUTE = {}; const at = (l, k) => { for (const t of l) ROUTE[t] = function (c) { return this[k](c); }; };
at(['quote', 'open'], 'mkt'); at(['pair', 'price', 'vol', 'fundingRate', 'funding'], 'both'); at(['close', 'giveUp', 'moveStop', 'setTp', 'cancelCover', 'addCover'], 'byPos'); at(['tick', 'tighten', 'loosen', 'recon', 'hedgeConn'], 'some');

/** 三池引擎 + 每池各自的模擬對沖帳戶。介面和 Sim 相同。 */
export class PoolSim {
  constructor(o = {}) {
    const z = o.saved; this.e = new Pools(z ? { state: z } : o); this.on = o.on ?? (() => {}); this.log = o.log; this.v = {}; this.oms = {};
    for (const k of POOL.keys) { const w = z?.venues?.[k]; this.v[k] = [new PaperVenue(`${k} 對沖帳戶（模擬）`, w?.[0]), ...(o.backup || w?.[1] ? [new PaperVenue(`${k} 備援帳戶（模擬）`, w?.[1])] : [])]; this.oms[k] = new Oms(this.e.pool(k), this.v[k], z?.oms?.[k]); }
  }
  do(c) { this.log?.(c); const r = this.e.apply(c); this.pump(c.t); return r; }
  pump(t) { for (let i = 0; i < 20; i++) { const x = this.e.drain(); for (const ev of x) this.on(ev); for (const k of POOL.keys) { this.oms[k].take(x.filter((y) => y.pk === k)); this.oms[k].pump(t ?? this.e.r.t); } if (!this.e.out.length) break; } }
  save() { return JSON.parse(JSON.stringify({ ...this.e.state(), venues: Object.fromEntries(POOL.keys.map((k) => [k, this.v[k].map((v) => v.s)])), oms: Object.fromEntries(POOL.keys.map((k) => [k, this.oms[k].s])) })); }
}

/** 單一池舊存檔 → 三池。帳戶、倉位、委託、紀錄照搬；池子重新以 $10,000、$10,000、$5,000 起算。舊保障與舊掛單標 legacy，沿用原條件。 */
export function migrate(v1) {
  const o = structuredClone(v1.engine), sim = new PoolSim({ t: o.t, macro: o.macro, macroUntil: o.macroUntil }), e = sim.e; if (!o.acct || !o.pos || !o.done) throw new Error('舊存檔格式不符');
  Object.assign(e.r.acct, o.acct); Object.assign(e.r.seen, o.seen); e.r.n = o.n ?? 0;
  for (const x of o.payouts ?? []) { const a = e.account(x.acct); a.free = r6(a.free + x.amt); }
  for (const m of P.MARKETS) {
    const s = e.pool(m).s, i = e.ins.s, mine = (b) => Object.fromEntries(Object.entries(b ?? {}).filter(([, x]) => x.mkt === m || o.pos[x.pos]?.mkt === m));
    s.pos = mine(o.pos); s.done = mine(o.done); s.orders = mine(o.orders); s.quotes = mine(o.quotes);
    for (const p of Object.values(s.pos)) if (p.cover && ['active', 'waiting', 'revived'].includes(p.cover.status)) p.cover.legacy = true; for (const x of Object.values(s.orders)) if (x.type === 'open') x.legacy = true;
    for (const k of ['src', 'qp', 'var', 'var15', 'varAt', 'min', 'dev']) if (o[k]?.[m] !== undefined) { (s[k] ??= {})[m] = o[k][m]; (i[k] ??= {})[m] = structuredClone(o[k][m]); }
    if (o.funding?.rate?.[m] !== undefined) s.funding.rate[m] = i.funding.rate[m] = o.funding.rate[m]; const pick = (b) => Object.fromEntries(Object.entries(b ?? {}).filter(([k]) => k.startsWith(m))); s.funding.done = pick(o.funding?.done); s.funding.snaps = pick(o.funding?.snaps); Object.assign(i.funding.done, pick(o.funding?.done));
    for (const k of [m, 'INS']) { const x = e.pool(k), px = x.px(m) ?? o.hedge?.pos?.[m]?.avg ?? 0, q = px ? x.hedgeTarget(m) : 0; x.s.hedge.pos[m] = { qty: q, avg: q ? px : 0 }; sim.v[k][0].s.pos[m] = q; }
  }
  for (const k of POOL.keys) { const x = e.pool(k), s = x.s, n = poolSize(k); s.day = o.day; if (k === 'INS') s.coverDay = 0; s.pool.cash += n - x.nav(); s.dayStart = n; s.hist = []; x.snap(null); if (s.lp) s.lp.own = n; }
  e.out.length = 0; return sim.save();
}
