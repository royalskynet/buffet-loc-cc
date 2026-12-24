// 文字代碼：代碼就是繁中原句，參數寫成 {0}、{1}。這裡只組「代碼＋參數」的字串存進紀錄，顯示時才由 web/i18n.js 翻譯。
export const SEP = '\u001f';
/** 沒有參數時就是代碼本身；代碼後面的 ## 只用來分辨同字不同義，不會顯示。 */
export const M = (code, ...p) => (p.length ? code + SEP + JSON.stringify(p) : code);
/** 換回可讀的字。dict 沒給就是繁中；參數本身也可以是代碼。沒有這個代碼時照原文顯示。 */
export function say(m, dict) {
  if (typeof m !== 'string') return m ?? ''; const i = m.indexOf(SEP), k = i < 0 ? m : m.slice(0, i), hit = dict?.[k]; if (i < 0) return hit ?? cut(m);
  let p; try { p = JSON.parse(m.slice(i + 1)); } catch { return cut(k); } return cut(hit ?? k).replace(/\{(\d+)\}/g, (_, n) => (p[n] === undefined || p[n] === null ? '' : Array.isArray(p[n]) ? p[n].map((x) => say(x, dict)).join(dict?.['；'] ?? '；') : say(typeof p[n] === 'number' ? String(p[n]) : p[n], dict)));
}
const cut = (s) => s.replace(/##\w+$/, '');
