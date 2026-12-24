// 外部 LP 排隊存提（PRD 6.5、6.3）。只在模擬使用；正式環境預設關閉，任何地區都不放行。
// 規則：申請後按「下一個每日 NAV」成交；提款等 4 天，現金不足按比例分批；份額不可轉讓；自有資金先承擔虧損。
import { P } from './params.js?v=9';
import { r6 } from './pricing.js?v=9';
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
export const LP = { wait: 4 * P.DAY, protocolCut: .25, one: { netCapAll: .1, netCapMkt: .1, acctCap: .02 }, two: { netCapAll: .2, netCapMkt: .15, acctCap: .02 } };

export const lpMethods = {
  /** 開放存款後改用較低上限（PRD 第 7 節右欄）。 */
  lim(k) { return this.s.lp ? (this.s.venues > 1 ? LP.two : LP.one)[k] : P[k]; },
  on_lpEnable({ who }) {
    if (this.s.mode !== 'SIM') return this.reject({ type: 'lpEnable' }, '真實 LP 存款尚未放行');
    if (this.s.lp) return { ok: false, reason: '已啟用' };
    const n = this.nav(); this.s.lp = { own: n, ext: 0, shares: {}, total: 0, dep: [], wd: [], escrow: 0, net: 0, due: null, inc: this.lpIncome() }; this.emit('control', { who, what: 'lpEnable', dir: 'loosen' });
  },
  lpIncome() { const p = this.s.pnl; return p.fees + (p.hedgeFee ?? 0); }, // hedgeFee 為負值
  on_lpDeposit({ id, acct, amt }) {
    const l = this.s.lp, c = { id, type: 'lpDeposit', acct }; if (!l) return this.reject(c, 'LP 存款未開放');
    if (this.s.flags.frozen || this.s.flags.pause) return this.reject(c, '目前暫停存提'); if (!(amt > 0) || !Number.isFinite(amt)) return this.reject(c, '金額不正確');
    l.dep.push({ id, acct, amt, at: this.s.t }); l.escrow += amt; l.net += amt; this.emit('lpQueued', { acct, dir: 'in', amt });
  },
  on_lpWithdraw({ id, acct, shares }) {
    const l = this.s.lp, c = { id, type: 'lpWithdraw', acct }; if (!l) return this.reject(c, 'LP 存款未開放');
    if (this.s.flags.frozen || this.s.flags.pause) return this.reject(c, '目前暫停存提');
    const locked = sum(l.wd.filter((x) => x.acct === acct), (x) => x.shares); if (!(shares > 0) || shares > (l.shares[acct] ?? 0) - locked + 1e-9) return this.reject(c, '可提份額不足');
    l.wd.push({ id, acct, shares, at: this.s.t }); this.emit('lpQueued', { acct, dir: 'out', shares });
  },
  /** 換日後，等第一個兩市場都有合格價格的時刻，用同一個 NAV 處理全部申請。 */
  lpStrike() {
    const s = this.s, l = s.lp; if (!l || l.due === null || s.flags.pause || s.flags.frozen || !this.mk.every((m) => this.fresh(m))) return;
    const B = l.due * P.DAY; l.due = null;
    const inc = this.lpIncome(), cut = Math.max(0, inc - l.inc) * LP.protocolCut; const incD = inc - l.inc, own0 = l.own, ext0 = l.ext; l.inc = Math.max(inc, l.inc); s.pool.feesPayable += cut;
    const n = this.nav(), d = n - l.own - l.ext;
    if (d < 0) { const x = Math.min(l.own, -d); l.own -= x; l.ext = Math.max(0, l.ext + d + x); } else { const w = l.own + l.ext, e = w > 0 ? d * l.ext / w : 0; l.ext += e; l.own += d - e; }
    const px = l.total > 1e-9 ? l.ext / l.total : 1; this.onStrike({ n, d, cut, incD, own0, ext0, px });
    const due = l.wd.filter((x) => x.at + LP.wait <= B), want = sum(due, (x) => x.shares * px);
    const spare = Math.max(0, s.pool.cash - s.pool.feesPayable - sum(s.payouts, (x) => x.amt) - Math.max(0, this.poolUpnl()) - this.lockedCash()), f = want > 0 ? Math.min(1, spare / want) : 1;
    let out = 0; for (const x of due) { const q = x.shares * f, v = q * px; x.shares -= q; l.shares[x.acct] -= q; l.total -= q; l.ext -= v; out += v; if (v > 0 || f === 1) this.emit('lpPaid', { acct: x.acct, amt: r6(v), partial: f < 1, price: px, shares: q, id: x.id, at: x.at, due: B }); }
    s.pool.cash -= out; l.net -= out; l.wd = l.wd.filter((x) => x.shares > 1e-9); if (l.total < 1e-9) { l.total = 0; l.own += l.ext; l.ext = 0; }
    let inn = 0; for (const x of l.dep.filter((x) => x.at < B)) { l.escrow -= x.amt; if (n <= 0 || (l.total > 0 && !(px > 0))) { l.net -= x.amt; this.emit('lpRefund', { acct: x.acct, amt: x.amt, id: x.id, at: x.at, due: B }); continue; } const p = l.total > 0 ? px : 1, q = x.amt / p; l.shares[x.acct] = (l.shares[x.acct] ?? 0) + q; l.total += q; l.ext += x.amt; inn += x.amt; this.emit('lpIssued', { acct: x.acct, amt: x.amt, shares: q, price: p, id: x.id, at: x.at, due: B }); }
    l.dep = l.dep.filter((x) => x.at >= B); s.pool.cash += inn; s.dayStart += inn - out - cut; this.emit('lpStrike', { nav: r6(n), price: px, in: inn, out: r6(out), own: r6(l.own), ext: r6(l.ext), due: B });
  },
  // ---- 金庫與對沖場所之間的調撥：在途資金只計一次；每日轉出鏈外最多 10% ----
  on_toHedge({ id, amt }) {
    const s = this.s; s.outDay ??= {}; const o = s.outDay[s.day] ?? 0; if (!(amt > 0) || amt > s.pool.cash) return this.reject({ id, type: 'toHedge' }, '金庫現金不足');
    if (o + amt > this.capBase() * .1 + 1e-6) return this.reject({ id, type: 'toHedge' }, '超過每日轉往鏈外 10%'); s.outDay = { [s.day]: o + amt };
    s.pool.cash -= amt; s.pool.inTransit += amt; (s.xfer ??= {})[id] = { id, amt, to: 'hedge', at: s.t }; this.emit('transfer', { id, amt, to: 'hedge' });
  },
  on_fromHedge({ id, amt }) {
    const s = this.s; if (!(amt > 0) || amt > this.hedgeEquity()) return this.reject({ id, type: 'fromHedge' }, '對沖帳戶餘額不足');
    s.hedge.cash -= amt; s.pool.inTransit += amt; (s.xfer ??= {})[id] = { id, amt, to: 'pool', at: s.t }; this.emit('transfer', { id, amt, to: 'pool' });
  },
  on_xferEnd({ xfer, ok }) {
    const s = this.s, x = s.xfer?.[xfer]; if (!x) return { ok: false, reason: '已處理或不存在' }; delete s.xfer[xfer]; s.pool.inTransit -= x.amt;
    if ((x.to === 'hedge') === !!ok) s.hedge.cash += x.amt; else s.pool.cash += x.amt; if (!ok) this.emit('alert', { level: 'crit', msg: `資金調撥失敗，款項退回：$${x.amt.toFixed(2)}` }); this.emit('transferEnd', { id: xfer, ok: !!ok });
  },
};
