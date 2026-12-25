// SBLP 池：一個池子承接 BTC、ETH 與插針復活。錢只有一份，損益分三本帳記（只供揭露，不是三份錢）。
import { M } from './msg.js?v=18';
import { Engine } from './engine.js?v=18';
import { SRC } from './lp.js?v=18';
import { stakeMethods, blankStake } from './stake.js?v=18';
import { P, SPEC } from './params.js?v=18';
import { r6 } from './pricing.js?v=18';

const EPS = 1e-9, sum = (a, f) => a.reduce((s, x) => s + f(x), 0), $ = (x) => '$' + Math.floor(x + 1e-6).toLocaleString('en-US');
export const POOL = { name: 'SBLP', start: P.poolCash + P.hedgeCash, drop: .10, coverMax: .10 }; // drop：份額自高點跌多少就只准平倉；coverMax：每張復活最多賠名目的比例

const LOGGED = new Set(['lpIssued', 'lpPaid', 'lpRefund', 'lpWait', 'lpCancelled', 'staked', 'unstaking', 'claimed']);

export class Pool extends Engine {
  constructor(o = {}) {
    super(o); const s = this.s; s.stake ??= blankStake(); s.inc ??= Object.fromEntries(P.MARKETS.map((m) => [m, 0])); s.cutBy ??= Object.fromEntries(P.MARKETS.map((m) => [m, 0])); s.revFee ??= 0; if (o.state) return;
    s.start = s.pool.cash + s.hedge.cash; s.book = { ...Object.fromEntries(P.MARKETS.map((m) => [m, 0])), old: 0 }; s.rev = Object.fromEntries(P.MARKETS.map((m) => [m, 0])); s.hist = [];
    if (s.mode === 'SIM' && o.lp !== false) { this.on_lpEnable({ who: 'system' }); this.snap(null); this.out.length = 0; }
  }
  capBase() { return Math.max(0, this.s.dayStart); }
  limNet(m) { return this.userNet(m); } // 等待中的倉位可能復活回來，算上限時全額計入
  get stopped() { const f = this.s.flags; return f.pause ?? f.frozen ?? f.reduceOnly ?? f.stopOpen; }
  whyNoOpen(m, side) { return super.whyNoOpen(m, side) ?? (this.nav() <= 0 ? M('池子已沒有餘額，只能平倉') : null); }
  /** 熔斷看池子餘額；歸零後只准平倉，不再重複暫停。 */
  checkBreakers() {
    const s = this.s; if (s.dayStart > 0) return super.checkBreakers();
    if (!s.flags.reduceOnly) { s.flags.reduceOnly = { reason: M('池子已沒有餘額，只准平倉'), t: s.t, confirms: [] }; this.emit('alert', { level: 'crit', msg: s.flags.reduceOnly.reason }); }
  }

  // ---- 三本帳：每筆現金變動記到所屬市場，插針復活的部分再拆出來 ----
  liquid() { const s = this.s; return s.pool.cash + s.pool.inTransit + s.hedge.cash - sum(s.payouts, (x) => x.amt); }
  track(m, f) {
    if (this._in || !this.s.book) return f(); this._in = true; this._m = m; const a = this.liquid();
    try { return f(); } finally { this.s.book[m] += this.liquid() - a; this._in = false; }
  }
  onQualified(m, q) {
    this.track(m, () => { super.onQualified(m, q); this.maybeAdl(); }); this.lpRun(); this.sample(); const l = this.s.lp;
    if (l?.total > 0 && !this.s.flags.reduceOnly && this.lpCore() <= (1 - POOL.drop) * l.high + EPS) { this.s.flags.reduceOnly = { reason: M('不計幣價影響，份額價格自高點下跌 10%，只准平倉'), t: this.s.t, confirms: [] }; this.emit('alert', { level: 'crit', msg: this.s.flags.reduceOnly.reason }); }
  }
  judge(p) { return this.track(p.mkt, () => super.judge(p)); }
  on_giveUp(c) { return this.track(this.s.pos[c.pos]?.mkt ?? 'BTC', () => super.on_giveUp(c)); }
  on_funding(c) { return this.track(c.mkt, () => super.on_funding(c)); }
  bookHedge(m, d, px) { const a = this.s.pnl.hedgeFee ?? 0, r = this.track(m, () => super.bookHedge(m, d, px)); this.s.inc[m] += (this.s.pnl.hedgeFee ?? 0) - a; return r; }
  takeFee(f) { super.takeFee(f); this.s.inc[this._m ?? 'BTC'] += f; }
  coverCost(p, px, ok) { super.coverCost(p, px, ok); this.s.rev[p.mkt] -= p.cover.poolCost; }
  /** 這張復活此刻若以止損價結束，等待期的對沖差額。 */
  waitCost(p) { const c = p.cover; return -.5 * p.side * p.qty * ((c.trigPx - p.stop) + ((this.px(p.mkt) ?? p.stop) - p.stop)); }
  /** 起始至今，三部分的損益（扣協議分成前）。每市場一帳、cover 是插針復活、old 是舊存檔無法拆開的部分；相加等於池子的變動。 */
  books() {
    const s = this.s, u = {}, w = {}, out = {}; for (const m of this.mk) { const h = s.hedge.pos[m], x = this.open((p) => p.mkt === m); w[m] = sum(x.filter((p) => p.status === 'waiting'), (p) => this.waitCost(p)); u[m] = (h.qty ? h.qty * ((this.px(m) ?? h.avg) - h.avg) : 0) - sum(x, (p) => Math.max(this.upnl(p, this.px(m) ?? p.entry), -p.margin)); }
    for (const m of this.mk) out[m] = (s.book[m] ?? 0) + u[m] - (s.rev[m] ?? 0) + w[m];
    out.cover = sum(this.mk, (m) => (s.rev[m] ?? 0) - w[m]) - this.coverLiability();
    out.old = s.book.old ?? 0;
    return out;
  }

  // ---- 插針復活：每張賠付上限與鎖定款 ----
  onTrigger(p, q) { this.s.rev[p.mkt] += p.cover.feePaid; this.s.revFee += p.cover.feePaid; this.useCap(p, p.side * p.qty * (p.stop - q.px), 'trigger'); }
  onRevive(p) { const v = p.side * p.qty * ((this.px(p.mkt) ?? p.stop) - p.stop); if (v < 0) p.cover.below = -v; this.useCap(p, v, 'revive'); }
  onSecond(p, gap) { this.s.rev[p.mkt] -= gap; this.useCap(p, gap - (p.cover.below ?? 0), 'second'); }
  /** 記下已用掉的賠付；超過名目 10% 的部分，由使用者這筆保證金承擔。回傳池子實際承擔的金額。 */
  useCap(p, need, kind) {
    if (!(need > EPS)) return 0; const c = p.cover, left = c.legacy ? Infinity : Math.max(0, POOL.coverMax * this.coverNotional(p) - (c.paid ?? 0)), pay = Math.min(need, left), over = need - pay; c.paid = (c.paid ?? 0) + pay;
    if (over > EPS) { const y = Math.min(over, p.margin), a = this.account(p.acct); p.margin = r6(p.margin - y); this.s.pool.cash += y; this.s.rev[p.mkt] += y; a.realized = r6(a.realized - y); p.over = r6((p.over ?? 0) + y); this.emit('coverOver', { pos: p.id, acct: p.acct, mkt: p.mkt, amt: r6(y), kind }); }
    return pay;
  }
  reduce(p, frac, q) { if (p.cover) for (const k of ['paid', 'below']) if (p.cover[k]) p.cover[k] *= 1 - frac; super.reduce(p, frac, q); }
  lockOf(p) { return this.covered(p) ? Math.max(0, POOL.coverMax * this.coverNotional(p) - (p.cover.paid ?? 0)) : 0; }
  pend(except) { return Object.values(this.s.orders).filter((o) => o.type === 'open' && o.cover && o.id !== except); }
  /** 每張已售復活與待成交的復活單都鎖住名目 10%，扣掉已付的。 */
  lockedCash(except) { return sum(this.covers(), (p) => this.lockOf(p)) + POOL.coverMax * sum(this.pend(except), (o) => o.notional); }
  coverUsage(except = null) { return { ...super.coverUsage(except), reserve: this.lockedCash(except), reserveCap: Math.max(0, this.s.pool.cash) }; }
  whyNoCover(m) {
    const f = this.stopped; if (f) return f.reason; if (!this.s.hedge.connected) return M('對沖場所斷線');
    const l = this.s.hedge.lagSince[m]; if (l && this.s.t - l.t >= P.hedgeStop) return M('對沖逾 60 秒未完成，暫停加插針復活'); return super.whyNoCover(m);
  }
  whyCoverLimits(acct, side, nt, self = null, legacy = false) {
    const u = this.coverUsage(self), g = this.account(acct).group, h = this.half();
    const mine = sum(this.covers().filter((p) => this.account(p.acct).group === g), (p) => this.coverNotional(p)) + sum(this.pend(self).filter((o) => o.group === g), (o) => o.notional);
    if (!legacy && mine + nt > u.acctCap * h + EPS) return M('單戶插針復活額度 {0}（兩市場合計），已用 {1}', $(u.acctCap * h), $(mine));
    if ((side === 1 ? u.long : u.short) + nt > u.sideCap * h + EPS) return M('同方向插針復活額度已售完'); if (u.total + nt > u.totalCap * h + EPS) return M('插針復活總額度已售完');
    if (u.reserveCap < u.reserve + POOL.coverMax * nt - EPS) return M('池子可鎖定的賠付款不足，暫停加購'); return null;
  }
  on_toHedge(c) { if (this.s.pool.cash - c.amt < this.lockedCash() - EPS) return this.reject({ id: c.id, type: 'toHedge' }, M('已鎖定的賠付款不能調走')); return super.on_toHedge(c); }

  // ---- 付款與自動減倉 ----
  payNow(amt) { return super.payNow(Math.min(amt, Math.max(0, this.s.pool.cash - this.s.pool.feesPayable))); }
  flushPayouts() {
    const s = this.s; if (s.flags.pause || !s.payouts.length) return;
    if (s.t - s.payouts[0].at >= P.payoutMaxWait) { // 等滿 24 小時仍不夠：所有欠款按同一比例減付
      const have = Math.max(0, s.pool.cash + this.coinValue() + s.pool.inTransit + this.hedgeEquity()), owe = sum(s.payouts, (x) => x.amt);
      if (have < owe - 1e-6) { const f = have / owe; for (const x of s.payouts) { const c = x.amt * (1 - f), a = this.account(x.acct); x.amt -= c; if (s.book && !this._in) s.book[x.mkt ?? 'old'] += c; a.realized = r6(a.realized - c); this.emit('payoutCut', { acct: x.acct, amt: r6(c) }); } s.payouts = s.payouts.filter((x) => x.amt > 1e-6); }
    }
    while (s.payouts.length) {
      const x = s.payouts[0], n = s.t - x.at >= P.payoutMaxWait ? Math.min(x.amt, Math.max(0, s.pool.cash)) : this.payNow(x.amt); if (n <= 1e-6) break;
      s.pool.cash -= n; const a = this.account(x.acct); a.free = r6(a.free + n); x.amt -= n; this.emit('payout', { acct: x.acct, amt: r6(n) }); if (x.amt <= 1e-6) s.payouts.shift(); else break;
    }
  }
  /** 淨值低於零才啟動；獲利率 × 槓桿由高到低，保障中的倉位不選。 */
  maybeAdl() {
    let need = -this.nav(); if (this._adl || !(need > 1e-6)) return; this._adl = true; const u = (p) => (this.px(p.mkt) ? this.upnl(p, this.px(p.mkt)) : 0);
    const list = this.open((p) => p.status === 'open' && !this.covered(p) && u(p) > 0).sort((a, b) => (u(b) / b.margin * b.lev) - (u(a) / a.margin * a.lev) || (a.id < b.id ? -1 : 1));
    for (const p of list) { if (need <= 1e-6) break; const px = this.px(p.mkt); this.close(p, px - p.side * Math.min(u(p), need) / p.qty, 'adl', this.s.qp[p.mkt]); need = -this.nav(); }
    this._adl = false; if (list.length) this.emit('adl', { covered: need <= 1e-6, remaining: r6(Math.max(0, need)) });
  }

  // ---- SBLP ----
  /** 協議分成照各市場上次結算以來的淨手續費比例分。 */
  cutSplit(cut) {
    const s = this.s, l = s.lp, i = l.incAt ?? {}, w = {}, c = {}; for (const m of this.mk) w[m] = Math.max(0, s.inc[m] - (i[m] ?? 0));
    const t = sum(this.mk, (m) => w[m]); for (const m of this.mk) c[m] = t > 0 ? cut * w[m] / t : m === 'BTC' ? cut : 0;
    return c;
  }
  /** 畫面用：三部分的收入 a 與支出 b。手續費已扣對沖成本與協議分成；old 是合成一池以前無法拆開的部分。 */
  sources() {
    const s = this.s, b = this.books(), c = this.cutSplit(this.lpNow().cut), o = {}; for (const m of this.mk) o[m] = { a: s.inc[m] - s.cutBy[m] - c[m], b: b[m] - s.inc[m] };
    return { ...o, cover: { a: s.revFee, b: b.cover - s.revFee }, old: b.old };
  }
  onStrike(x) { const s = this.s, c = this.cutSplit(x.cut); for (const m of this.mk) s.cutBy[m] += c[m]; s.lp.incAt = { ...s.inc }; }
  snap(due) { const s = this.s, l = s.lp; s.hist.push({ t: s.t, due, nav: r6(this.nav()), price: this.lpNow().price, books: this.books() }); if (s.hist.length > 400) s.hist.shift(); }
  /** 每份價格走勢：[時間, 每份價格, 扣掉幣價影響]。近一天每 15 分一點，更早每小時一點，留 7 天。只給畫面用，不影響任何計算。 */
  sample() {
    const s = this.s; if (!s.lp) return; const a = s.ser ??= [], k = (t, w) => Math.floor(t / w), Q = 9e5; if (a.length && k(a.at(-1)[0], Q) === k(s.t, Q)) return;
    const n = this.lpNow(); a.push([s.t, r6(n.price), r6(this.lpCore(n))]); const old = s.t - 25 * P.HOUR;
    s.ser = a.filter((x, i) => x[0] >= s.t - 7 * P.DAY && (x[0] >= old || !i || k(x[0], P.HOUR) !== k(a[i - 1][0], P.HOUR)));
  }
  emit(type, d = {}) {
    if (type === 'lpPaid' || type === 'lpRefund' || (type === 'lpCancelled' && d.dir === 'in')) { const a = this.account(d.acct); a.free = r6(a.free + r6(d.amt)); }
    if (LOGGED.has(type)) this.note(type, d);
    return super.emit(type, d);
  }
  lpBook(acct) { return (this.s.lp.book ??= {})[acct] ??= { cost: 0, real: 0, base: SRC(), log: [] }; }
  /** 每個帳戶的成本、已實現損益與紀錄。質押與解除質押不改變成本。 */
  note(type, d) {
    const l = this.s.lp, b = this.lpBook(d.acct);
    if (type === 'lpIssued') { b.cost += d.amt; b.fee = (b.fee ?? 0) + (d.fee ?? 0); for (const k in b.base) b.base[k] += d.shares * (l.acc?.[k] ?? 0); l.since ??= this.s.t; }
    if (type === 'lpPaid') { const k = this.staked(d.acct), left = (l.shares[d.acct] ?? 0) + k.stU + k.unU, f = Math.min(1, d.shares / (left + d.shares || 1)), c = b.cost * f; b.cost -= c; b.fee = (b.fee ?? 0) * (1 - f); b.real += d.amt - c; for (const k in b.base) b.base[k] *= 1 - f; const more = k.stU - (this.s.stake.inn[d.acct] ?? 0); b.grow = ((b.grow ?? 0) + more) * (1 - f) - more; if (!(left > 1e-9)) b.cost = 0; }
    b.log.push({ k: type, t: this.s.t, amt: r6(d.amt ?? d.shares * d.price), ...(d.st ? { st: d.st } : {}), shares: d.shares, price: d.price, id: d.id, at: d.at, due: d.due, partial: d.partial, ...(d.fee ? { fee: d.fee } : {}), ...(d.hours ? { hours: d.hours } : {}), ...(d.dir ? { dir: d.dir } : {}) }); if (b.log.length > 200) b.log.shift();
  }
  on_lpBuy({ id, acct, amt }) {
    const no = (r) => this.reject({ id, type: 'lpBuy', acct }, r), a = this.account(acct); amt = r6(amt); if (!(amt > 0) || !Number.isFinite(amt)) return no(M('金額不正確'));
    if (amt > a.free + EPS) return no(M('超過可用餘額')); if (this.nav() <= 0) return no(M('池子已沒有餘額')); const x = this.on_lpDeposit({ id, acct, amt }) ?? { ok: true }; if (x.ok) a.free = r6(a.free - amt); return x;
  }
  on_lpSell({ id, acct, shares }) { return this.on_lpWithdraw({ id, acct, shares }); }
  /** 單戶在某市場的上限與已用。 */
  room(acct, m) { return { cap: this.capBase() * this.half() * this.lim('acctCap') * SPEC[m].capK, used: this.acctUsed(this.account(acct).group, m) }; }
  /** 沒在排隊賣出、也沒質押的份，可以賣或質押。 */
  sellable(acct) { const l = this.s.lp; return Math.max(0, (l.shares[acct] ?? 0) - sum(l.wd.filter((x) => x.acct === acct), (x) => x.shares) - sum(l.q.filter((x) => x.k === 'sell' && x.acct === acct), (x) => x.shares)); }
  /** shares 是所有 SBLP，含質押庫與解除質押中；grow 是質押多出來的份的現值。 */
  holding(acct) {
    const l = this.s.lp, n = this.lpNow(), b = l.book?.[acct], wd = l.wd.filter((x) => x.acct === acct), mine = l.q.filter((x) => x.acct === acct), sell = mine.filter((x) => x.k === 'sell'), q = sum(wd, (x) => x.shares) + sum(sell, (x) => x.shares), k = this.staked(acct), sh = (l.shares[acct] ?? 0) + k.stU + k.unU, has = sh > EPS;
    const more = has ? (b?.grow ?? 0) + k.stU - (this.s.stake.inn[acct] ?? 0) : 0, part = (x) => (has && b ? (sh - more) * ((l.acc?.[x] ?? 0) + n.src[x]) - b.base[x] : 0);
    return { shares: sh, sellable: this.sellable(acct), queued: q, price: n.price, value: sh * n.price, cost: has ? b?.cost ?? 0 : 0, real: b?.real ?? 0, pnl: has ? sh * n.price - (b?.cost ?? 0) : 0, src: { ...Object.fromEntries(Object.keys(SRC()).map((x) => [x, part(x)])), paid: has ? -(b?.fee ?? 0) : 0 }, /* paid：自己買入時付的費用 */ grow: more * n.price, ...k, stValue: k.stU * n.price, unValue: k.unU * n.price, dep: mine.filter((x) => x.k === 'buy'), sell, wd, log: b?.log ?? [] };
  }
  /** 總資產＝可用＋合約＋Earn（SBLP、stSBLP、解除質押中、排隊中）。先各自取到分，再相加，畫面上一定對得起來。 */
  assets(acct) {
    const a = this.account(acct), c = (x) => Math.round(x * 100) / 100, h = this.holding(acct);
    const perp = sum(this.open((p) => p.acct === acct), (p) => p.margin + Math.max(-p.margin, this.upnl(p, this.px(p.mkt) ?? p.entry))) + a.reserved + sum(Object.values(this.s.orders).filter((o) => o.acct === acct && o.hold), (o) => o.hold.margin + o.hold.feeMax + o.hold.res);
    const x = { free: c(a.free), perp: c(perp), sblp: c(h.sellable * h.price), st: c(h.stValue), un: c(h.unValue), queue: c(h.queued * h.price + sum(h.dep, (d) => d.amt) + sum(this.s.payouts.filter((p) => p.acct === acct), (p) => p.amt)) };
    const earn = c(x.sblp + x.st + x.un + x.queue); return { ...x, earn, total: c(x.free + x.perp + earn) };
  }
}
Object.assign(Pool.prototype, stakeMethods);
