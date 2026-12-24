// 技術指標：純函式，只供看圖。b 是 K 線陣列（取 close）。資料不夠時回傳 null。
export const DEFAULTS = { ma: true, bb: false, vol: true, fast: 20, slow: 60, len: 20, mult: 2 };
export const LIMITS = { fast: [2, 200, 0], slow: [2, 200, 0], len: [2, 200, 0], mult: [.5, 5, 1] };
export function sma(b, n, i) { if (i < n - 1) return null; let s = 0; for (let j = i - n + 1; j <= i; j++) s += b[j].close; return s / n; }
/** 布林帶：[上, 中, 下]，用母體標準差。 */
export function boll(b, n, k, i) { const m = sma(b, n, i); if (m === null) return null; let v = 0; for (let j = i - n + 1; j <= i; j++) v += (b[j].close - m) ** 2; const d = Math.sqrt(v / n) * k; return [m + d, m, m - d]; }
/** 使用者輸入的參數：超出範圍夾回，不是數字就沿用原值。 */
export function clean(k, x, old = DEFAULTS[k]) { const [lo, hi, dp] = LIMITS[k], n = Number(x); return x === '' || !Number.isFinite(n) ? old : +Math.min(hi, Math.max(lo, n)).toFixed(dp); }
/** 瀏覽器存檔可能是舊格式或壞掉的內容。 */
export function restore(x) { const o = { ...DEFAULTS }; if (x && typeof x === 'object') { for (const k of ['ma', 'bb', 'vol']) if (typeof x[k] === 'boolean') o[k] = x[k]; for (const k of Object.keys(LIMITS)) if (k in x) o[k] = clean(k, x[k]); } return o; }
