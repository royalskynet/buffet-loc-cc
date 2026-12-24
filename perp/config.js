// 重大數據時間來源（2026-12-24 讀取）：federalreserve.gov FOMC 行事曆（聲明為美東 14:00）、bls.gov/schedule/2027（美東 08:30）。
import { M } from './core/msg.js?v=12';
export const INTENT_URL = 'https://buffet-perp-intent.vercel.app/api/intent';
// 2027 年美國夏令時間：3/14 至 11/7
const et = (d, h, m) => { const x = '2027-' + d, off = x >= '2027-03-14' && x < '2027-11-07' ? 4 : 5; return Date.parse(`${x}T00:00Z`) + ((h + off) * 60 + m) * 60_000; };
const L = (s, name, h, m) => s.split(' ').map((d) => ({ t: et(d, h, m), name }));
export const MACRO = [
  ...L('01-27 03-17 04-28 06-09 07-28 09-15 10-27 11-17', M('FOMC 利率決議'), 14, 0),
  ...L('01-13 02-11 03-10 04-13 05-12 06-10 07-14 08-11 09-14 10-14 11-10 12-10', M('美國 CPI'), 8, 30),
  ...L('01-08 02-05 03-05 04-02 05-07 06-04 07-02 08-06 09-03 10-08 11-05 12-03', M('美國非農就業'), 8, 30),
].sort((a, b) => a.t - b.t);
export const MACRO_UNTIL = Date.parse('2027-12-31T00:00Z');
