// 品牌只在這裡設定。改名：改 name，再執行 node scripts/brand.mjs（會更新頁面標題、分享文字、主畫面設定與 favicon.svg）。
// 換標誌：改 mark，另外要重出 brand/ 裡的 PNG（設計稿 tools/all.sh）。
export const BRAND = {
  name: 'Stopback',
  title: '插針復活模擬交易',
  about: '被插針掃到止損時，虧損先鎖住；15 分鐘後價格回來，倉位還你，之後仍可能再虧。全站為模擬測試，非真實資金。',
  mark: '<path d="M19 4H6.5v8M17.5 12v8H5" fill="none" stroke="currentColor" stroke-width="3.4"/><path d="M1 12h22" stroke="currentColor" stroke-width="3.4"/>',
};
export const logo = (size) => `<svg class="logo" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${BRAND.mark}</svg>`;
