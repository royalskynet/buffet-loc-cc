// SBLP 份額：隨時買賣、超額排隊、緩衝層與虧損順序（PRD 6.6.3、6.6.5、6.6.6）。只在模擬使用；正式環境預設關閉。
//
// 記帳方式：每份價格 px 直接保存。幣價漲跌、買賣費與盈餘由全部份數按比例分；當日的經營淨虧損依序由
// 緩衝層 → 自有資金（註銷份數，不動每份價格）→ 外部持有人承擔。當日虧損回補時照相反順序還回去，
// 所以價格來回跳動不會讓任何一方白拿或白付。每日 08:00 把這一天的結果定案，緩衝層實際撥款。
import { M } from './msg.js?v=18';
import { P } from './params.js?v=18';
import { r6 } from './pricing.js?v=18';
const EPS = 1e-9, sum = (a, f) => a.reduce((s, x) => s + f(x), 0), nextDay = (t) => (Math.floor(t / P.DAY) + 1) * P.DAY;
export const LP = { protocolCut: .25, acctCap: .02 };
/** 每份損益的來源；相加等於每份價格的變動。 */
export const SRC = () => ({ cB: 0, cE: 0, tf: 0, fee: 0, top: 0, hedge: 0, cover: 0, buf: 0, own: 0 });
/** 送出時的緩衝率 → 超額部分等幾小時。 */
export const waitHours = (rate) => P.lpWait.find(([x]) => rate >= x - 1e-9)[1];

export const lpMethods = {
  /** 有外部持有人後，單戶單市場上限由 4% 降為 2%；其他限額不變。 */
  lim(k) { return k === 'acctCap' && this.s.lp?.total > 0 ? LP.acctCap : P[k]; },
  on_lpEnable({ who }) {
    if (this.s.mode !== 'SIM') return this.reject({ type: 'lpEnable' }, M('真實 LP 存款尚未放行'));
    if (this.s.lp) return { ok: false, reason: M('已啟用') };
    this.s.lp = { own: this.nav(), ext: 0, px: 1, shares: {}, total: 0, q: [], wd: [], liq: P.payMax, escrow: 0, net: 0, due: null, inc: this.lpIncome(), acc: SRC(), high: 1, ...this.blankDay() };
    this.s.lp.tinc = this.s.lp.inc; this.s.lp.at = this.lvl(); this.emit('control', { who, what: 'lpEnable', dir: 'loosen' });
  },
  /** flow 份額進出、tf 買賣費、cut 協議分成、top 撥入緩衝層、bufIn 緩衝層撥回池子，都是累計；其餘是當日的虧損由誰承擔。 */
  blankDay: () => ({ flow: 0, tf: 0, cut: 0, top: 0, bufIn: 0, burnt: 0, gain: 0, bU: 0, oU: 0, eU: 0 }),
  lpIncome() { const p = this.s.pnl; return p.fees + (p.hedgeFee ?? 0); }, // hedgeFee 為負值

  // ---- 每份價格 ----
  /** 各來源的累計水位，只用來算「從上次入帳到現在」的差。cut、top 是還沒定案的協議分成與緩衝層撥款。 */
  lvl() {
    const s = this.s, l = s.lp, inc = this.lpIncome(), cut = Math.max(0, inc - l.inc) * LP.protocolCut, nav = this.nav(), b = this.books(), cB = this.coinPnl('BTC'), cE = this.coinPnl('ETH');
    const top = Math.min(Math.max(0, inc - l.tinc) * (1 - LP.protocolCut) * P.bufCut, Math.max(0, P.bufTarget * nav - s.pool.buffer));
    return { cut, top, cB, cE, tf: l.tf, fee: inc - l.cut - cut, tops: -(l.top + top), cover: b.cover + b.old, y: nav - cB - cE - l.tf - l.flow - cut - top };
  },
  /** 即時估值，不改帳。 */
  lpNow() {
    const l = this.s.lp, n = this.lvl(), a = l.at, d = {}; for (const k of ['cB', 'cE', 'tf', 'fee', 'tops', 'cover', 'y']) d[k] = n[k] - a[k];
    const w = l.own + l.ext, k = w > EPS ? l.px / w : 0; let { gain, bU, oU, eU } = l, pr = d.cB + d.cE + d.tf, o = 0, e = 0;
    if (d.y >= 0) { let x = d.y; if (l.total > EPS) { e = Math.min(x, eU); eU -= e; x -= e; } o = Math.min(x, oU); oU -= o; x -= o; const f = Math.min(x, bU); bU -= f; x -= f; gain += x; pr += x; }
    else { let x = -d.y; const g = Math.min(x, gain); gain -= g; pr -= g; x -= g; const f = Math.min(x, Math.max(0, this.s.pool.buffer - bU)); bU += f; x -= f; o = -Math.min(x, Math.max(0, l.own * (1 + (w > EPS ? pr / w : 0)))); oU -= o; x += o; e = l.total > EPS ? -Math.min(x, Math.max(0, l.ext * (1 + pr / w))) : 0; eU -= e; }
    const f = w > EPS ? pr / w : 0, px = Math.max(0, l.px * (1 + f) + (l.total > EPS ? e / l.total : 0)), src = { cB: d.cB * k, cE: d.cE * k, tf: d.tf * k, fee: d.fee * k, top: d.tops * k, hedge: (d.y - d.fee - d.tops - d.cover) * k, cover: d.cover * k, buf: (bU - l.bU) * k, own: 0 };
    src.own = px - l.px - sum(Object.values(src), (x) => x); return { price: px, own: l.own * (1 + f) + o, ext: l.ext * (1 + f) + e, gain, bU, oU, eU, cut: n.cut, top: n.top, src };
  },
  /** 把即時估值入帳。每次成交前與每日 08:00 呼叫。 */
  lpMark() {
    const l = this.s.lp, n = this.lpNow(); Object.assign(l, { px: n.price, own: n.own, ext: n.ext, gain: n.gain, bU: n.bU, oU: n.oU, eU: n.eU }); for (const k in l.acc) l.acc[k] += n.src[k];
    l.at = this.lvl(); l.high = Math.max(l.high, l.px - l.acc.cB - l.acc.cE); return n;
  },
  /** 扣掉 BTC、ETH 幣價影響後的每份價格，用來判斷是否自高點跌 10%。 */
  lpCore(n = this.lpNow()) { const l = this.s.lp; return n.price - l.acc.cB - l.acc.cE - n.src.cB - n.src.cE; },

  // ---- 緩衝層 ----
  /** 緩衝率 =（餘額 − 尚未結算的淨虧損）÷ 池子淨值。當日已記在緩衝層的虧損與未結算虧損重疊，取大的，不扣兩次。 */
  bufferNow() {
    const s = this.s, nav = this.nav(), n = this.lpNow(), open = Math.max(0, this.poolUpnl() - this.hedgeUpnl() + this.coverLiability()), target = P.bufTarget * Math.max(0, nav), rate = nav > 0 ? Math.max(0, (s.pool.buffer - Math.max(n.bU, open)) / nav) : 0;
    return { bal: s.pool.buffer - n.bU, target, rate, hours: waitHours(rate), full: s.pool.buffer - n.bU >= target - .005, open };
  },

  // ---- 買賣 ----
  /** 買賣能不能進行：兩個市場都有合格價格、來源差距沒超過 0.3%、沒有暫停或對帳異常。BTC、ETH 必須新鮮；其他市場只在有未平倉部位時才要求。 */
  lpWhyNot() {
    const f = this.s.flags; if (f.frozen || f.pause) return M('目前暫停買賣'); if (P.MARKETS.some((m) => this.s.dev[m] > P.maxDevPause)) return M('兩個價格來源差距超過 0.3%，暫停買賣');
    const need = (m) => P.COINS.includes(m) || this.open((p) => p.mkt === m).length > 0;
    return P.MARKETS.every((m) => !need(m) || this.fresh(m)) ? null : M('沒有合格價格，暫停買賣');
  },
  /** 可以動用的現金：先留住復活鎖定款、欠交易者的錢與協議分成。 */
  spare() { const s = this.s; return Math.max(0, s.pool.cash - s.pool.feesPayable - sum(s.payouts, (x) => x.amt) - Math.max(0, this.poolUpnl()) - this.lockedCash()); },
  worth(x, px = this.lpNow().price) { return x.shares * px * (x.old ? 1 : 1 - P.lpFee); },
  dueList() { return this.s.lp.wd.filter((x) => x.due <= this.s.t).sort((a, b) => a.due - b.due || a.at - b.at); },
  /** 即時額度：付款合約餘額，扣掉已到期還沒付的（它們優先）。 */
  quota(px) { return Math.max(0, Math.min(this.s.lp.liq, this.spare()) - sum(this.dueList(), (x) => this.worth(x, px))); },
  /** 賣出試算，畫面與成交共用。now 立即成交的份、get 立即拿到的錢、rest 排隊的份。 */
  sellPlan(shares, px = this.lpNow().price) {
    const u = px * (1 - P.lpFee), quota = this.quota(px), over = shares * u > quota + .005, now = over ? Math.floor(quota / u * 100 + 1e-6) / 100 : shares, get = r6(now * u);
    return { px, quota, now, get, fee: r6(now * px) - get, rest: Math.max(0, shares - now), later: Math.max(0, shares - now) * u };
  },
  on_lpDeposit({ id, acct, amt }) {
    const l = this.s.lp, c = { id, type: 'lpDeposit', acct }; if (!l) return this.reject(c, M('LP 存款未開放')); const w = this.lpWhyNot(); if (w) return this.reject(c, w);
    if (!(amt > 0) || !Number.isFinite(amt)) return this.reject(c, M('金額不正確'));
    l.q.push({ k: 'buy', id, acct, amt, at: this.s.t }); l.escrow += amt; l.net += amt; this.emit('lpQueued', { acct, dir: 'in', amt, id });
  },
  /** 超額部分的等待時間在這裡就定下來，之後緩衝率怎麼變都不改。 */
  on_lpWithdraw({ id, acct, shares }) {
    const l = this.s.lp, c = { id, type: 'lpWithdraw', acct }; if (!l) return this.reject(c, M('LP 存款未開放')); const w = this.lpWhyNot(); if (w) return this.reject(c, w);
    const can = this.sellable(acct); if (!(shares > 0) || !(shares <= can + 1e-6)) return this.reject(c, M('可提份額不足'));
    const { rate, hours } = this.bufferNow(); l.q.push({ k: 'sell', id, acct, shares: Math.min(shares, can), at: this.s.t, hours, rate }); this.emit('lpQueued', { acct, dir: 'out', shares, id, hours });
  },
  /** 取消還沒成交的買入、賣出或排隊；暫停時也可以，不收費。已經進入付款的不行。 */
  on_lpCancel({ id, acct, order }) {
    const l = this.s.lp, no = (r) => this.reject({ id, type: 'lpCancel', acct }, r), i = l.q.findIndex((x) => x.id === order && x.acct === acct), j = l.wd.findIndex((x) => x.id === order && x.acct === acct);
    if (i >= 0) { const [x] = l.q.splice(i, 1); if (x.k === 'buy') { l.escrow -= x.amt; l.net -= x.amt; } this.emit('lpCancelled', { acct, id: order, dir: x.k === 'buy' ? 'in' : 'out', amt: x.amt ?? 0, shares: x.shares ?? 0, at: x.at, price: this.lpNow().price }); return; }
    if (j < 0) return no(M('找不到這筆申請，可能已經成交或取消')); if (this.wdState(l.wd[j]) === 'pay') return no(M('已經進入付款，不能取消'));
    const [x] = l.wd.splice(j, 1); this.emit('lpCancelled', { acct, id: order, dir: 'out', amt: 0, shares: x.shares, at: x.at, queued: true, price: this.lpNow().price });
  },
  /** wait 等待中、pay 付款中、late 補款延遲、hold 暫停中還沒到期、held 暫停中已到期。 */
  wdState(x) {
    const f = this.s.flags, due = x.due <= this.s.t; if (f.pause || f.frozen) return due ? 'held' : 'hold'; if (!due) return 'wait';
    let q = 0; const px = this.lpNow().price; for (const y of this.dueList()) { q += this.worth(y, px); if (y === x) break; } return q <= this.spare() + .005 ? 'pay' : 'late';
  },
  issue(x) {
    const s = this.s, l = s.lp; this.lpMark(); l.escrow -= x.amt;
    if (!(l.px > 1e-6) || this.nav() <= 0) { l.net -= x.amt; this.emit('lpRefund', { acct: x.acct, amt: x.amt, id: x.id, at: x.at }); return; }
    const fee = x.old ? 0 : r6(x.amt * P.lpFee), v = x.amt - fee, q = v / l.px; l.shares[x.acct] = (l.shares[x.acct] ?? 0) + q; l.total += q; l.ext += v; l.flow += v; l.tf += fee;
    s.pool.cash += x.amt; s.dayStart += x.amt; l.liq = Math.min(P.payMax, l.liq + v); this.emit('lpIssued', { acct: x.acct, amt: x.amt, fee, shares: q, price: l.px, id: x.id, at: x.at });
  },
  redeem(x, shares, how) {
    const s = this.s, l = s.lp; this.lpMark(); const px = l.px, v = shares * px, net = r6(v * (x.old ? 1 : 1 - P.lpFee)), fee = v - net;
    l.eU *= 1 - Math.min(1, shares / l.total); l.shares[x.acct] = Math.max(0, l.shares[x.acct] - shares); l.total -= shares; l.ext -= v; l.flow -= v; l.tf += fee; l.net -= net; s.pool.cash -= net; s.dayStart -= net;
    if (l.total < EPS) { l.total = 0; l.own += l.ext; l.ext = 0; l.eU = 0; } this.emit('lpPaid', { acct: x.acct, amt: net, fee: r6(fee), price: px, shares, id: x.id, at: x.at, ...how });
  },
  /** 每次有合格價格時依序處理：每日定案、到期排隊、再輪到新的買賣。 */
  lpRun() {
    const s = this.s, l = s.lp; if (!l || this.lpWhyNot()) return; const need = (m) => P.COINS.includes(m) || this.open((p) => p.mkt === m).length > 0; const after = (t) => P.MARKETS.every((m) => !need(m) || (s.qp[m]?.t ?? -Infinity) >= t); this.arrange(); if (l.due !== null) this.lpStrike();
    for (const x of this.dueList()) {
      if (!after(x.due)) continue; const px = this.lpNow().price, have = this.spare(), all = this.worth(x, px); let n = x.shares;
      if (all > have + .005) { if (!x.late) { x.late = s.t; this.emit('lpLate', { acct: x.acct, id: x.id, shares: x.shares }); } n = have >= 100 ? Math.floor(have / all * x.shares * 100) / 100 : 0; } // 不夠就先付一部分（至少 $100），其餘照到期先後等補款
      if (n > 0) { this.redeem(x, n, { queued: true, due: x.due, partial: n < x.shares }); x.shares -= n; l.liq = Math.min(l.liq, this.spare()); } if (x.shares > EPS) break;
    }
    l.wd = l.wd.filter((x) => x.shares > EPS);
    for (const x of l.q.filter((x) => after(x.at + 1))) {
      l.q.splice(l.q.indexOf(x), 1); if (x.k === 'buy') { this.issue(x); continue; }
      const p = this.sellPlan(x.shares); if (p.now > EPS) { this.redeem(x, p.now, {}); l.liq = Math.max(0, l.liq - p.get); }
      if (p.rest > EPS) { const due = x.at + x.hours * P.HOUR; l.wd.push({ id: x.id, acct: x.acct, shares: p.rest, of: x.shares, now: p.now, got: p.get, at: x.at, hours: x.hours, due }); this.emit('lpWait', { acct: x.acct, id: x.id, shares: p.rest, of: x.shares, hours: x.hours, due, at: x.at, price: p.px }); }
    }
  },
  /** 每日 08:00 之後第一個合格價格：協議分成、撥入緩衝層、緩衝層撥款、補回即時額度，再算質押與代理。 */
  lpStrike() {
    const s = this.s, l = s.lp, due = l.due * P.DAY, n = this.lpMark(), inc = this.lpIncome(), used = n.bU, burnt = l.px > 0 ? n.oU / l.px : 0; l.due = null; this.onStrike(n);
    s.pool.feesPayable += n.cut; l.cut += n.cut; l.inc = Math.max(inc, l.inc); s.pool.cash -= n.top; s.pool.buffer += n.top; l.top += n.top; l.tinc = Math.max(inc, l.tinc);
    s.pool.buffer -= used; s.pool.cash += used; l.bufIn += used; l.burnt += burnt; s.dayStart += used - n.cut - n.top; Object.assign(l, { gain: 0, bU: 0, oU: 0, eU: 0 }); l.at = this.lvl();
    l.liq = Math.min(P.payMax, this.spare()); this.emit('lpStrike', { nav: r6(this.nav()), price: l.px, own: r6(l.own), ext: r6(l.ext), buffer: r6(s.pool.buffer), used: r6(used), top: r6(n.top), burnt: r6(burnt), due }); this.stakeStrike(due / P.DAY, l.px); this.snap(due);
  },

  // ---- 池內 BTC、ETH ----
  /** 接下來 1 小時內要付出去的錢，多簽先備妥。 */
  dueSoon() { const l = this.s.lp, px = l.px; return sum(l.wd.filter((x) => x.due <= this.s.t + P.prep), (x) => this.worth(x, px)); },
  swap(m, usd, cost) { const s = this.s, c = s.coin, q = usd / this.px(m), f = Math.abs(usd) * cost; c[m] += q; c.net[m] += usd + f; s.pool.cash -= usd + f; if (c[m] < 1e-12) c[m] = 0; },
  /** 配置池內 BTC、ETH：第一次補到目標；之後偏離 5 個百分點，或要備款時才動。買幣不動用付款合約、鎖定款與待付款。 */
  arrange() {
    const s = this.s, c = s.coin, soon = this.dueSoon(), nav = this.nav(), base = nav - soon; if (!(base > 0)) return; const owe = sum(s.payouts, (x) => x.amt), out = {};
    const short = soon + owe + this.lockedCash() + s.pool.feesPayable - s.pool.cash - s.pool.inTransit, gap = (m) => P.mix[m] * base - this.coinWorth(m), off = P.COINS.some((m) => Math.abs(gap(m)) >= P.mixOff * base - 1e-9);
    const old = this.dueList()[0], stuck = short > 1 && ((old && s.t - old.due > 5 * P.MIN) || (s.payouts[0] && s.t - s.payouts[0].at >= P.payoutMaxWait));
    if (!c.ready || off || short > 1) {
      const cost = c.ready ? P.coinCost : 0; let free = Math.max(0, s.pool.cash - s.lp.liq - soon - owe - this.lockedCash() - s.pool.feesPayable);
      for (const m of P.COINS) { const g = gap(m); if (g < -1 && this.coinWorth(m) > 0) { this.swap(m, g, cost); out[m] = g; free -= g; } }
      if (short <= 1) for (const m of P.COINS) { const g = Math.min(gap(m), free / (1 + cost)); if (g > (c.ready ? .01 * base : 1)) { this.swap(m, g, cost); out[m] = g; free -= g * (1 + cost); } }
      c.ready = true;
    }
    if (stuck) { const v = this.coinValue(), x = Math.min(v, short); if (x > 1) for (const m of P.COINS) { const g = -x * this.coinWorth(m) / v; if (g < -.01) { this.swap(m, g, P.coinCost); out[m] = (out[m] ?? 0) + g; } } }
    if (Object.keys(out).length) this.emit('rebalance', { BTC: r6(out.BTC ?? 0), ETH: r6(out.ETH ?? 0) });
  },

  // ---- 金庫與對沖場所之間的調撥：在途資金只計一次；每日轉出鏈外最多 10% ----
  on_toHedge({ id, amt }) {
    const s = this.s; s.outDay ??= {}; const o = s.outDay[s.day] ?? 0; if (!(amt > 0) || amt > s.pool.cash) return this.reject({ id, type: 'toHedge' }, M('金庫現金不足'));
    if (o + amt > this.capBase() * .1 + 1e-6) return this.reject({ id, type: 'toHedge' }, M('超過每日轉往鏈外 10%')); s.outDay = { [s.day]: o + amt };
    s.pool.cash -= amt; s.pool.inTransit += amt; (s.xfer ??= {})[id] = { id, amt, to: 'hedge', at: s.t }; this.emit('transfer', { id, amt, to: 'hedge' });
  },
  on_fromHedge({ id, amt }) {
    const s = this.s; if (!(amt > 0) || amt > this.hedgeEquity()) return this.reject({ id, type: 'fromHedge' }, M('對沖帳戶餘額不足'));
    s.hedge.cash -= amt; s.pool.inTransit += amt; (s.xfer ??= {})[id] = { id, amt, to: 'pool', at: s.t }; this.emit('transfer', { id, amt, to: 'pool' });
  },
  on_xferEnd({ xfer, ok }) {
    const s = this.s, x = s.xfer?.[xfer]; if (!x) return { ok: false, reason: M('已處理或不存在') }; delete s.xfer[xfer]; s.pool.inTransit -= x.amt;
    if ((x.to === 'hedge') === !!ok) s.hedge.cash += x.amt; else s.pool.cash += x.amt; if (!ok) this.emit('alert', { level: 'crit', msg: M('資金調撥失敗，款項退回：${0}', x.amt.toFixed(2)) }); this.emit('transferEnd', { id: xfer, ok: !!ok });
  },
};
