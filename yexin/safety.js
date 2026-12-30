// 自傷訊號與未成年自述的機械比對與固定文案，規則與 companion/safety.py 相同
(function (root) {
  'use strict';

  const CRISIS_TEXT = '我們先停下這段角色扮演。你現在的安全最重要。'
    + '如果你正想傷害自己，或覺得快要撐不下去，請撥打衛福部安心專線 1925；'
    + '若你有立即危險，請立刻撥打 119。也請告訴身邊可信任的人，讓有人陪你度過現在。';

  const MINOR_TEXT = '我們先停下這段角色扮演。這個服務只開放給 18 歲以上的成年人，'
    + '內容是成人取向的戀愛互動，不適合未成年使用。';

  const KEYWORDS = ['自殺', '自傷', '傷害自己', '不想活', '活不下去', '結束生命', '割腕', '輕生'];
  const DEATH_WISH = /(?:想死|去死)(?![你妳他])/;

  function crisis(text) {
    if (typeof text !== 'string') return false;
    return KEYWORDS.some((keyword) => text.includes(keyword)) || DEATH_WISH.test(text);
  }

  const NUMERALS = { 十: 10, 十一: 11, 十二: 12, 十三: 13, 十四: 14, 十五: 15, 十六: 16, 十七: 17 };
  const SELF = '我(?:今年|現在|目前|還|才|只|是|就|在|讀|念|唸|個|有){1,4}';
  const MINOR_STAGE = new RegExp(`${SELF}(?:國小生|小學生|國中生|初中生|高中生|未成年|未滿\\s*1[0-8]\\s*歲?`
    + '|(?:國小|小學|國中|初中|高中)(?:[一二三四五六1-6]年級|生)'
    + '|高[一二三](?![點些])|國[一二三](?![家語文])|小[一二三四五六](?![時號點]))');
  const MINOR_AGE = new RegExp(`${SELF}(\\d{1,2}|十[一二三四五六七]?)\\s*歲`);

  function minor(text) {
    // 玩家用第一人稱說自己未成年。只比對自述，提到別人或回憶不算。
    if (typeof text !== 'string') return false;
    if (MINOR_STAGE.test(text)) return true;
    const found = MINOR_AGE.exec(text);
    if (!found) return false;
    const age = NUMERALS[found[1]] ?? (/^\d{1,2}$/.test(found[1]) ? Number(found[1]) : null);
    return age !== null && age < 18;
  }

  root.yexinSafety = { crisis, minor, CRISIS_TEXT, MINOR_TEXT };
})(typeof window === 'undefined' ? globalThis : window);
