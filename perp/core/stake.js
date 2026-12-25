// stSBLP 質押（PRD 6.7）與代理資格（PRD 6.8）。只在模擬使用。
// 質押的 SBLP 移進質押庫，總份數不變，所以質押與解除質押都不影響池子價格。
import { M } from './msg.js?v=18';
import { P } from './params.js?v=18';
import { r6 } from './pricing.js?v=18';

const EPS = 1e-9, WEEK = 7 * P.DAY;
export const STAKE = { cut: .006, week: WEEK, wait: 30 * P.DAY };
/** 台北週一 08:00 = UTC 週一 00:00；1970-01-01 是週四。 */
const weekOf = (day) => Math.floor((day - 4) / 7);
export const blankStake = () => ({ tot: 0, bal: 0, sh: {}, inn: {}, un: [], left: 0, at: 0, to: 0, week: null, mark: null, last: null });

export const stakeMethods = {
  /** 這一刻的質押庫：已放入的 SBLP 與每 1 stSBLP 換回多少 SBLP。不改帳。 */
  vault(t = this.s.t) {
    const k = this.s.stake; if (!(k.tot > EPS)) return { bal: k.bal, left: k.left, rate: 1 };
    const q = t >= k.to ? k.left : k.left * Math.max(0, t - k.at) / (k.to - k.at); return { bal: k.bal + q, left: k.left - q, rate: (k.bal + q) / k.tot };
  },
  /** 把到此刻為止該放入的份入帳；沒有人質押時，剩下的往後順延，不會白白流掉。 */
  settleStake() {
    const k = this.s.stake, t = this.s.t; if (k.tot > EPS) { const v = this.vault(); k.bal = v.bal; k.left = v.left; } else if (k.left > EPS) k.to += Math.max(0, t - k.at); k.at = Math.max(k.at, t);
  },
  staked(acct) {
    const k = this.s.stake, st = k.sh[acct] ?? 0, v = this.vault(), un = k.un.filter((x) => x.acct === acct);
    return { st, stU: st * v.rate, un, unU: un.reduce((q, x) => q + x.shares, 0), rate: v.rate };
  },
  on_stake({ id, acct, shares }) {
    const no = (r) => this.reject({ id, type: 'stake', acct }, r), s = this.s, l = s.lp, k = s.stake; if (!l) return no(M('質押未開放'));
    if (!(shares > 0) || !Number.isFinite(shares)) return no(M('份數不正確')); const can = this.sellable(acct); if (shares > can + EPS) return no(M('可質押的 SBLP 不足'));
    this.settleStake(); const u = Math.min(shares, can), rate = this.vault().rate, st = u / rate;
    l.shares[acct] -= u; k.bal += u; k.tot += st; k.sh[acct] = (k.sh[acct] ?? 0) + st; k.inn[acct] = (k.inn[acct] ?? 0) + u;
    this.emit('staked', { acct, shares: u, st, rate, price: this.lpNow().price });
  },
  on_unstake({ id, acct, st }) {
    const no = (r) => this.reject({ id, type: 'unstake', acct }, r), s = this.s, k = s.stake, has = k.sh[acct] ?? 0;
    if (!(st > 0) || !Number.isFinite(st)) return no(M('份數不正確')); if (st > has + EPS) return no(M('stSBLP 不足'));
    this.settleStake(); const q = Math.min(st, has), f = q / has, rate = this.vault().rate, u = q * rate, p = (k.inn[acct] ?? 0) * f, b = this.lpBook(acct);
    k.bal -= u; k.tot -= q; k.sh[acct] = has - q; k.inn[acct] = (k.inn[acct] ?? 0) - p; b.grow = (b.grow ?? 0) + u - p;
    if (k.sh[acct] < EPS) { delete k.sh[acct]; delete k.inn[acct]; } if (k.tot < EPS) { k.tot = 0; k.bal = 0; }
    const end = s.t + STAKE.wait; k.un.push({ id, acct, shares: u, st: q, at: s.t, end }); this.emit('unstaking', { acct, shares: u, st: q, rate, end, un: id, price: this.lpNow().price });
  },
  on_claim({ id, acct, un }) {
    const no = (r) => this.reject({ id, type: 'claim', acct }, r), s = this.s, k = s.stake, i = k.un.findIndex((x) => x.id === un && x.acct === acct); if (i < 0) return no(M('找不到這筆解除質押'));
    const x = k.un[i]; if (s.t < x.end) return no(M('還沒滿 30 天，不能領回')); k.un.splice(i, 1); s.lp.shares[acct] = (s.lp.shares[acct] ?? 0) + x.shares; this.emit('claimed', { acct, shares: x.shares, un, at: x.at, price: this.lpNow().price });
  },
  /** 每日結算後呼叫。換週時，用協議分成買 SBLP：上週市場手續費的 0.6%，之後 7 天逐秒放入。 */
  stakeStrike(due, px) {
    const s = this.s, l = s.lp, k = s.stake, w = weekOf(due), fees = s.pnl.fees; this.settleStake();
    if (k.week === null) { k.week = w; k.mark = fees; } else if (w > k.week) {
      const gross = Math.max(0, fees - k.mark), amt = k.tot > EPS && px > 0 ? Math.min(gross * STAKE.cut, Math.max(0, s.pool.feesPayable)) : 0; k.week = w; k.mark = fees; k.last = { t: s.t, amt: r6(amt), fees: r6(gross) };
      if (amt > EPS) { const q = amt / px; s.pool.feesPayable -= amt; l.ext += amt; l.flow += amt; l.total += q; s.dayStart += amt; k.left += q; k.at = s.t; k.to = s.t + WEEK; k.last.shares = q; this.emit('stakeReward', { amt: r6(amt), shares: q, price: px, fees: r6(gross) }); }
    }
    // 沒有任何人持有時，剩下還沒放入的份歸回自有資金
    if (k.left > 0 && k.tot <= EPS && !k.un.length && l.total - k.left < EPS) { k.left = 0; l.total = 0; l.own += l.ext; l.ext = 0; }
    this.agentStrike(px);
  },
  agentStrike(px) {
    const s = this.s, k = s.stake, g = s.agent ??= {}, rate = this.vault().rate;
    for (const a of new Set([...Object.keys(k.sh), ...Object.keys(g)])) { const on = agentOn(agentProgress((k.sh[a] ?? 0) * rate * px, 0), !!g[a]); if (on !== !!g[a]) this.emit('agent', { acct: a, on }); if (on) g[a] = true; else delete g[a]; }
  },
};

// ---- 代理制度的純規則 ----
export const AGENT = { stake: 1000, fee: 600, on: 1, off: .8, direct: .04, agentDirect: .07, over: .03, peer: .02, discount: .025 };
/** 直接業績取「近 30 天」與「再前 30 天」較高者。 */
export const bestFee = (last, prev) => Math.max(0, last, prev);
export const agentProgress = (stValue, fee) => stValue / AGENT.stake + fee / AGENT.fee;
/** 滿 100% 取得；已是代理時，低於 80% 才取消。 */
export const agentOn = (p, was) => p >= (was ? AGENT.off : AGENT.on) - 1e-9;
/** 一筆手續費的分成。direct：直接邀請人是不是代理；upper：再上一層是不是代理。沒有這一層就傳 null。 */
export function split(fee, direct, upper) {
  const a = direct === null ? 0 : direct ? AGENT.agentDirect : AGENT.direct, b = direct === null || !upper ? 0 : direct ? AGENT.peer : AGENT.over;
  return { direct: fee * a, upper: fee * b, total: fee * (a + b) };
}
