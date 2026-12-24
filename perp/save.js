// 模擬帳戶存檔。只用傳進來的 store（localStorage 的 get／set），可在 Node 測試。
import { Sim } from './core/sim.js?v=14';
import { M } from './core/msg.js?v=14';
import { migrate } from './core/migrate.js?v=14';

export const KEY = 'wick-sim-v4', OLDER = ['wick-sim-v3', 'wick-sim-v2', 'wick-sim-v1'], BAD = 'wick-sim-v4-bad';
const parse = (s) => { try { return JSON.parse(s); } catch { return null; } };
/**
 * 讀存檔。順序：現在的存檔 → 上一版 → 更早版（轉換，舊檔留著不動）→ 沒有。
 * 讀不出來的現用存檔另存一份再重新開始，不直接蓋掉。使用者重設過就不再讀舊檔。
 */
export function readSave(get, set) {
  const raw = get(KEY), z = raw && parse(raw), fine = (s) => { try { new Sim({ saved: structuredClone(s) }); return true; } catch { return false; } };
  if (z?.reset) return { from: 'new', sim: null, log: [] };
  if (raw) { if (z?.sim?.ver === 4 && fine(z.sim)) return { from: 'v4', sim: z.sim, log: z.log ?? [] }; try { set(BAD, raw); } catch {} }
  let any = !!raw;
  for (const [i, k] of OLDER.entries()) {
    const o = get(k), y = o && parse(o); if (y?.reset) break; any ||= !!o; if (!(y?.sim?.pools || y?.sim?.engine)) continue;
    try { const sim = migrate(y.sim); if (fine(sim)) return { from: ['v3', 'v2', 'v1'][i] + (raw ? '-again' : ''), sim, log: y.log ?? [] }; } catch {}
  }
  return { from: any ? 'unreadable' : 'new', sim: null, log: [] };
}
/** 開頁時要告訴使用者的話；一般情況不說。 */
export const saveNote = (from) => (/again$/.test(from) ? M('上次的存檔讀不出來，已從較早的存檔恢復。讀不出來的那份另外留著。') : { v3: M('SBLP 改成隨時可以買賣。你的份額、質押與總資產都不變；還沒成交的買入會在下一個合格價格成交，還沒付款的賣出照原本的 08:00 付款，都不收費。舊存檔也留著。'), v2: M('SBLP 已合成一個池子。你的份額照現值換成新的 SBLP，總資產不變，倉位、委託與紀錄都照舊。舊存檔也留著。'), v1: M('已改成一個 SBLP 池。你的餘額、倉位、委託與紀錄都照舊，舊存檔也留著。'), unreadable: M('之前的存檔讀不出來，已重新開始。原檔另外留著，沒有刪除。') }[from] ?? null);
