// 模擬帳戶存檔。只用傳進來的 store（localStorage 的 get／set），可在 Node 測試。
import { PoolSim, migrate } from './core/pools.js?v=9';

export const KEY = 'wick-sim-v2', OLD = 'wick-sim-v1', BAD = 'wick-sim-v2-bad';
const parse = (s) => { try { return JSON.parse(s); } catch { return null; } };
/**
 * 讀存檔。順序：三池存檔 → 單一池舊存檔（轉換，原檔留著不動）→ 沒有。
 * 讀不出來的三池存檔另存一份再重新開始，不直接蓋掉。
 */
export function readSave(get, set) {
  const raw = get(KEY), z = raw && parse(raw), fine = (s) => { try { new PoolSim({ saved: structuredClone(s) }); return true; } catch { return false; } };
  if (raw) { if (z?.sim?.v === 2 && fine(z.sim)) return { from: 'v2', sim: z.sim, log: z.log ?? [] }; try { set(BAD, raw); } catch {} }
  const o = get(OLD), y = o && parse(o);
  if (y?.sim?.engine) { try { const sim = migrate(y.sim); if (fine(sim)) return { from: raw ? 'v1-again' : 'v1', sim, log: y.log ?? [] }; } catch {} }
  return { from: raw || o ? 'unreadable' : 'new', sim: null, log: [] };
}
/** 開頁時要告訴使用者的話；一般情況不說。 */
export const saveNote = (from) => ({ v1: '已改成三個獨立的池。你的餘額、倉位、委託與紀錄都照舊，舊存檔也留著。', 'v1-again': '上次的存檔讀不出來，已從較早的存檔恢復。讀不出來的那份另外留著。', unreadable: '之前的存檔讀不出來，已重新開始。原檔另外留著，沒有刪除。' })[from] ?? null;
