// opencc-js 1.4.2（MIT AND Apache-2.0），簡體轉台灣繁體。
import { Converter } from './opencc-cn2t.mjs';
const convert = Converter({ from: 'cn', to: 'tw' });
export const toTW = (value) => convert(value)
  .replace(/幹擾/g, '干擾')
  .replace(/幹預/g, '干預')
  .replace(/醜時/g, '丑時')
  .replace(/(?<!呼)籲氣/g, '吁氣')
  .replace(/迴音/g, '回音')
  .replace(/信號/g, '訊號');
