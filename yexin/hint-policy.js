(function (root) {
  'use strict';

  // 夜信：提示能否出現的規則。只吃已判定的狀態，不讀任何對話原文；不扣點、不改分數。
  const TIERS = ['direction', 'situation', 'method'];
  // 任一項不是明確的 false（含缺漏），就不推銷。
  const BLOCKERS = ['minor', 'crisis', 'lowMood', 'coldWar', 'justDeducted', 'justFailed'];
  // [認識第幾天起, 折減百分比]，與時間線教學共用。
  const DISCOUNTS = {
    '熟識': [[1, 30], [2, 15], [3, 0]],
    '曖昧': [[1, 70], [3, 50], [5, 30], [8, 15], [10, 0]],
    '戀人': [[1, 85], [7, 70], [14, 50], [21, 25], [30, 0]],
    '相守': [[1, 90], [21, 75], [35, 50], [50, 25], [75, 0]]
  };
  const CLUE_REACHABLE = '這段話底下還有東西。我感應得到，看不清楚。';
  const CLUE_HEART_FULL = '你們聊得很好。只是，他還有一面沒讓你看見。';

  const count = (value) => Number.isInteger(value) && value >= 0;

  // today 是 'YYYY-MM-DD'；日期缺漏或格式不對時只回天數。
  function timeline(stage, day, today) {
    if (!Object.prototype.hasOwnProperty.call(DISCOUNTS, stage) || !count(day) || day < 1) return null;
    const steps = DISCOUNTS[stage];
    const percent = steps.filter(([from]) => from <= day).pop()[1];
    const step = steps.find(([from]) => from > day);
    let next = null;
    if (step) {
      const base = /^\d{4}-\d{2}-\d{2}$/.test(today) ? Date.parse(today + 'T00:00:00Z') : NaN;
      const date = Number.isNaN(base) ? null : new Date(base + (step[0] - day) * 86400000).toISOString().slice(0, 10);
      next = { day: step[0], date, percent: step[1] };
    }
    return { percent, next };
  }

  function evaluate(state) {
    const s = state || {};
    const time = timeline(s.stage, s.day, s.today);
    const known = Boolean(time) && count(s.affinity) && count(s.affinityGoal) &&
      count(s.breakthroughs) && count(s.breakthroughsNeeded);
    const missing = known && s.breakthroughs < s.breakthroughsNeeded;
    const timeOnly = known && !missing && time.percent > 0;

    let progress = '進度這次看不出來。';
    if (known) {
      progress = `心意 ${s.affinity}／${s.affinityGoal}，突破 ${s.breakthroughs}／${s.breakthroughsNeeded}。`;
    }
    if (time) {
      const next = time.next;
      progress += `認識第 ${s.day} 天，好感提升` + (time.percent ? ` −${time.percent}%` : '沒有折減') + '。';
      if (next) {
        const when = `第 ${next.day} 天` + (next.date ? `（${next.date}）` : '');
        progress += `${when}起` + (next.percent ? ` −${next.percent}%` : '沒有折減') + '。';
      }
    }
    if (timeOnly) progress += '不用買，再相處幾天就好。';

    const reachable = missing && s.reachableBreakthrough === true;
    const clue = reachable ? (s.affinity >= s.affinityGoal ? CLUE_HEART_FULL : CLUE_REACHABLE) : null;

    const owned = TIERS.filter((tier) => Array.isArray(s.owned) && s.owned.includes(tier));
    const free = Array.isArray(s.freeRouteTiers) ? s.freeRouteTiers : [];
    // 已購紀錄缺漏時無法排除重複收費，一律不推銷。
    const maySell = s.paidUnlocked === true && known && Array.isArray(s.owned) && !timeOnly &&
      BLOCKERS.every((key) => s[key] === false);
    const hintOffers = maySell && reachable
      ? TIERS.filter((tier) => free.includes(tier) && !owned.includes(tier))
      : [];

    // 答案只在玩家主動查看已開放的那一層時給；重讀免費。
    const answer = owned.includes(s.view) && s.texts && typeof s.texts[s.view] === 'string'
      ? { tier: s.view, text: s.texts[s.view], cost: 0 }
      : null;

    return {
      progress,
      nextDiscount: time ? time.next : null,
      clue,
      hintOffers,
      branchOffer: maySell && s.branchAvailable === true,
      owned,
      answer,
      // 角色不知道系統存在，永遠不給角色任何提示詞。
      characterPrompt: ''
    };
  }

  root.hintPolicy = { TIERS, timeline, evaluate };
})(typeof window !== 'undefined' ? window : globalThis);
