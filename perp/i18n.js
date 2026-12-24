// 介面語言。代碼就是繁中原句，簡中與英文各一份對照檔；切換時不重整頁面。
import { SEP, M, say } from './core/msg.js?v=15';
export { M };

export const LANGS = [['zh-Hant', '繁體中文'], ['zh-Hans', '简体中文'], ['en', 'English']], LK = 'wick-lang';
const FILE = { 'zh-Hans': ['./lang-hans.js?v=15', './docs-hans.js?v=15'], en: ['./lang-en.js?v=15', './docs-en.js?v=15'] }, got = {}, subs = [];
let cur = 'zh-Hant', dict = null, docs = null, seq = 0;
export const lang = () => cur, docsOf = () => docs, onLang = (f) => subs.push(f);
/** 舊紀錄存的是組好的中文。用代碼的樣子比對回來，才能換語言；比對不到就照原文顯示。 */
const OLD = []; export const oldCodes = (l) => { OLD.length = 0; const w = (k) => k.replace(/\{\d+\}|[^\u4e00-\u9fff]/g, '').length; for (const k of l.filter(w).sort((a, b) => w(b) - w(a))) OLD.push([k, k.includes('{') && new RegExp('^' + k.replace(/##\w+$/, '').replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\d+\}/g, '(.+?)') + '$')]); };
const CJK = /[\u4e00-\u9fff]/, memo = new Map();
function recall(m) {
  if (m.includes(SEP) || dict[m] !== undefined || !CJK.test(m)) return m; if (memo.has(m)) return memo.get(m); let r = m;
  for (const [k, re] of OLD) { const x = re && re.exec(m); if (x) { r = M(k, ...x.slice(1)); break; } } if (memo.size > 500) memo.clear(); memo.set(m, r); return r;
}
/** 顯示一則「代碼＋參數」。 */
export const tr = (m) => (typeof m === 'string' && dict ? say(recall(m), dict) : say(m));
/** 畫面文字：第一個參數是代碼，後面依序填入 {0}、{1}。 */
export const $t = (code, ...p) => say(p.length ? M(code, ...p) : code, dict);

/** 第一次進站：看瀏覽器語言，判斷不出來用繁中。 */
export function guess(list = []) {
  for (const x of list) { const l = String(x).toLowerCase(); if (/^zh\b/.test(l)) return /hans|-cn|-sg|-my/.test(l) && !/hant/.test(l) ? 'zh-Hans' : 'zh-Hant'; if (/^en\b/.test(l)) return 'en'; } return 'zh-Hant';
}
export const first = () => { let v; try { v = localStorage.getItem(LK); } catch {} return LANGS.some(([k]) => k === v) ? v : guess(navigator.languages?.length ? navigator.languages : [navigator.language]); };
/** 換語言。對照檔沒載到就留在原本的語言，回傳 false。 */
export async function setLang(k, keep = true) {
  const n = ++seq; if (FILE[k] && !got[k]) { try { const [a, b] = await Promise.all(FILE[k].map((f) => import(f))); got[k] = { d: a.default, docs: b.DOCS }; if (!OLD.length) oldCodes(Object.keys(a.default)); } catch { return false; } }
  if (n !== seq) return true; cur = k; dict = got[k]?.d ?? null; docs = got[k]?.docs ?? null; memo.clear(); document.documentElement.lang = k; if (keep) try { localStorage.setItem(LK, k); } catch {} for (const f of subs) f(); return true;
}
/** 給測試用：不經過網路直接換字典。 */
export const useDict = (k, d) => { cur = k; dict = d; memo.clear(); if (d && !OLD.length) oldCodes(Object.keys(d)); };
/** 只建立一次的清單與句子：讀的時候才翻譯，換語言後自動是新的。live 給陣列與物件，text 給字串。 */
export const live = (make) => {
  let k, v; const now = () => { if (k !== cur || !v) { k = cur; v = make(); } return v; };
  return new Proxy({}, { get: (_, p) => { const o = now(), x = o[p]; return typeof x === 'function' && Array.isArray(o) ? x.bind(o) : x; }, has: (_, p) => p in now(), ownKeys: () => Reflect.ownKeys(now()).filter((p) => p !== 'length'), getOwnPropertyDescriptor: (_, p) => ({ value: now()[p], enumerable: true, configurable: true }) });
};
// toJSON：當成 $t 的參數時也要先變成字，否則會顯示 [object Object]。
export const text = (make) => ({ toString: make, toJSON: make });
