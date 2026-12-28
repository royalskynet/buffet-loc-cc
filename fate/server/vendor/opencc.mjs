// opencc-js 1.4.2（MIT AND Apache-2.0），簡體轉台灣繁體。
import { Converter } from './opencc-cn2t.mjs';
export const toTW = Converter({ from: 'cn', to: 'twp' });
