// opencc-js 1.4.2（MIT AND Apache-2.0），簡體轉台灣繁體。
import { Converter } from './opencc-cn2t.mjs';
const convert = Converter({ from: 'cn', to: 'twp' });
export const toTW = (value) => convert(value)
  .replace(/幹擾/g, '干擾')
  .replace(/幹預/g, '干預')
  .replace(/醜時/g, '丑時')
  .replace(/(?<!呼)籲氣/g, '吁氣');
