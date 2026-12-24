import { M } from './msg.js?v=14';
import { P } from './params.js?v=14';

export const r6 = (x) => Math.round((x + Number.EPSILON * Math.sign(x)) * 1e6) / 1e6;

/** closes：依時間排列的 1 分鐘收盤價，至少 1441 根，取最後 1441 根。 */
export function minuteVar(closes, n = P.cover.volN) {
  if (closes.length < n + 1) throw new Error(M('需要 {0} 根一分鐘價格，只有 {1} 根', n + 1, closes.length));
  let s = 0;
  for (let i = closes.length - n; i < closes.length; i++) {
    const a = closes[i - 1], b = closes[i];
    if (!(a > 0 && b > 0)) throw new Error(M('價格資料不正確'));
    s += Math.log(b / a) ** 2;
  }
  return s / n;
}
export const feeRateFromVar = (v) => P.cover.mult * P.cover.k * Math.sqrt(v * P.cover.waitMin);
export const feeRate = (closes) => feeRateFromVar(minuteVar(closes));

/** 下單前的最壞虧損（資金費另計）。與 PRD 2.1 的 $14.40 算例一致。 */
export function worstCase({ side, notional, entry, stop, rate = 0, cover }) {
  const stopLoss = r6(notional * side * (entry - stop) / entry);
  const openFee = r6(notional * P.feeWorse), closeFee = r6(notional * P.feeShort);
  const reviveFee = cover ? r6(notional * rate) : 0;
  return { stopLoss, reviveFee, openFee, closeFee, total: r6(stopLoss + reviveFee + openFee + closeFee) };
}

export const checkStop = (side, entry, stop) => {
  const d = side * (entry - stop) / entry;
  return { dist: d, ok: d >= P.cover.minDist - 1e-9 && d <= P.cover.maxDist + 1e-9 };
};

/** 做多須高於止損價，做空須低於；相等視為未復活。 */
export const revived = (side, stop, px) => side * (px - stop) > 0;

const cdf = (x) => { // Abramowitz–Stegun 26.2.17
  const t = 1 / (1 + .2316419 * Math.abs(x)), d = .3989423 * Math.exp(-x * x / 2);
  const p = d * t * (.3193815 + t * (-.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
};
/** 等待判定部位的估計價值：E[max(到期有利幅度, 0)]，常態近似。 */
export function waitValue(side, stop, px, minuteV, msLeft) {
  const m = side * (px - stop) / stop, sd = Math.sqrt(minuteV * Math.max(msLeft, 0) / 60_000);
  if (sd === 0) return Math.max(m, 0);
  const z = m / sd;
  return m * cdf(z) + sd * .3989423 * Math.exp(-z * z / 2);
}
