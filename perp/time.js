// 台北時間的顯示。成交時間寫的是台北時間 08:00，所以不跟著瀏覽器時區走。
const FMT = new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const at = (t) => Object.fromEntries(FMT.formatToParts(t).map((x) => [x.type, x.value]));
export const md = (t) => { const o = at(t); return `${o.month}/${o.day}`; };
export const hm = (t) => { const o = at(t); return `${o.hour}:${o.minute}`; };
export const hms = (t) => `${hm(t)}:${at(t).second}`;
export const dt = (t) => `${md(t)} ${hm(t)}`;
export const yr = (t) => at(t).year;
/** 跨年才加年份。 */
export const dn = (t, now) => (yr(t) !== yr(now) ? yr(t) + '/' : '') + dt(t);
