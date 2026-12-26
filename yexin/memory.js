// 對話、記憶與日記都存在玩家自己的瀏覽器；後端只代為整理，不留存。
(function (root) {
  'use strict';

  const PREFIX = 'yexin:mem:';
  const KEEP_TURNS = 200;
  const KEEP_DIARY = 60;
  const FACT_EVERY = 10; // 要小於聊天附帶的近期對話則數，中間才不會漏記
  const DIARY_EVERY = 20;
  const DIARY_MIN = 8; // 隔天回來時，前一天至少聊這麼多則才補寫
  const COOL_MS = 60000;
  const TASK_MS = 50000;
  // 好感：每聊一句 +1，當天第一句再 +2，每天每位角色最多 +15；不會因為沒來而倒扣
  const STAGES = [['陌生', 0], ['熟識', 20], ['曖昧', 60], ['戀人', 120]];
  const LOVE_DAILY = 15;

  root.createYexinMemory = function (options) {
    const now = options.now || (() => new Date());
    const fallback = {};
    const busy = {};
    const coolUntil = {};
    let epoch = 0;

    function today() {
      const d = now();
      return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
    }

    function load(key) {
      let data = fallback[key];
      if (!data) {
        try {
          data = JSON.parse(options.storage().getItem(PREFIX + key));
        } catch (error) {
          // 儲存空間被停用或內容壞掉：當作還沒聊過
        }
      }
      return data && Array.isArray(data.turns) && Array.isArray(data.facts) && Array.isArray(data.diary)
        ? data : { turns: [], facts: [], diary: [], last: 0, factAt: 0, diaryAt: 0 };
    }

    function save(key, data) {
      try {
        options.storage().setItem(PREFIX + key, JSON.stringify(data));
        delete fallback[key];
      } catch (error) {
        fallback[key] = data;
      }
    }

    function bond(data) {
      const love = data.love || {};
      return {
        score: Number(love.score) || 0,
        days: Array.isArray(love.days) ? love.days : [],
        mode: love.mode === 'story' ? 'story' : 'chat',
        nickname: typeof love.nickname === 'string' ? love.nickname : ''
      };
    }

    const stageOf = (score) => STAGES.filter((stage) => score >= stage[1]).length;

    async function task(key, name, turns, facts) {
      const controller = new root.AbortController();
      const timer = root.setTimeout(() => controller.abort(), TASK_MS);
      try {
        const response = await options.fetch(options.url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            task: name,
            key: key,
            today: today(),
            gender: options.gender(),
            facts: facts,
            own: name === 'remember' ? load(key).own || [] : [],
            turns: turns.map((turn) => ({ role: turn.role, day: turn.day, text: turn.text.slice(0, 300) }))
          }),
          credentials: 'omit',
          signal: controller.signal
        });
        return response.status === 200 ? await response.json() : null;
      } catch (error) {
        return null;
      } finally {
        root.clearTimeout(timer);
      }
    }

    async function tidy(key) {
      const started = epoch;
      let data = load(key);
      const loose = data.turns.filter((turn) => turn.id > data.factAt).slice(0, 24);
      if (loose.length >= FACT_EVERY) {
        const result = await task(key, 'remember', loose, data.facts);
        if (started !== epoch) {
          return true;
        }
        if (!result || !Array.isArray(result.facts)) {
          return false;
        }
        data = load(key);
        // 等待期間剛關心過的事，不要被舊資料蓋回去
        const asked = data.facts.filter((fact) => fact.asked).map((fact) => fact.topic + fact.value);
        data.facts = result.facts.map((fact) => (asked.includes(fact.topic + fact.value)
          ? Object.assign({}, fact, { asked: true }) : fact));
        if (Array.isArray(result.own)) {
          data.own = result.own;
        }
        data.factAt = loose[loose.length - 1].id;
        save(key, data);
      }
      const page = data.turns.filter((turn) => turn.id > data.diaryAt).slice(0, DIARY_EVERY);
      const last = page[page.length - 1];
      if (page.length >= DIARY_EVERY || (page.length >= DIARY_MIN && last.day < today())) {
        const result = await task(key, 'diary', page, []);
        if (started !== epoch) {
          return true;
        }
        if (!result || typeof result.text !== 'string') {
          return false;
        }
        data = load(key);
        data.diary = data.diary.concat({ id: last.id, day: last.day, text: result.text }).slice(-KEEP_DIARY);
        data.diaryAt = last.id;
        save(key, data);
        options.onDiary(key);
      }
      return true;
    }

    return {
      today: today,

      turns(key) {
        return load(key).turns;
      },

      facts(key) {
        return load(key).facts;
      },

      // 角色講過自己的哪些事；只用來接續聊天，畫面上不顯示
      own(key) {
        return load(key).own || [];
      },

      lore(key) {
        return load(key).lore;
      },

      diary(key) {
        return load(key).diary.slice().reverse();
      },

      add(key, playerText, characterText, asked, lore) {
        const data = load(key);
        if (lore) {
          data.lore = lore;
        }
        const day = today();
        data.turns.push({ id: data.last + 1, role: 'player', text: playerText, day: day },
          { id: data.last + 2, role: 'character', text: characterText, day: day });
        data.last += 2;
        data.turns = data.turns.slice(-KEEP_TURNS);
        data.facts.forEach((fact) => {
          if (asked && fact.topic === asked && fact.due && fact.due < day) {
            fact.asked = true;
          }
        });
        const love = bond(data);
        const before = stageOf(love.score);
        const latest = love.days[love.days.length - 1];
        const entry = latest && latest.day === day ? latest : { day: day, n: love.days.length ? latest.n + 1 : 1, delta: 0, chats: 0 };
        if (entry !== latest) {
          love.days.push(entry);
        }
        const gain = Math.min(LOVE_DAILY - entry.delta, entry.chats ? 1 : 3);
        entry.chats += 1;
        entry.delta += gain;
        love.score += gain;
        love.days = love.days.slice(-30);
        data.love = love;
        save(key, data);
        return stageOf(love.score) > before ? STAGES[stageOf(love.score) - 1][0] : '';
      },

      love(key) {
        const love = bond(load(key));
        const stage = stageOf(love.score);
        return Object.assign(love, { stage: stage, title: STAGES[stage - 1][0], stages: STAGES,
          goal: stage < STAGES.length ? STAGES[stage][1] : love.score });
      },

      setLove(key, change) {
        const data = load(key);
        data.love = Object.assign(bond(data), change);
        save(key, data);
      },

      // 今天和這位角色聊了幾句
      chatsToday(key) {
        const day = today();
        const entry = bond(load(key)).days.find((item) => item.day === day);
        return entry ? entry.chats : 0;
      },

      // 在背景整理，不擋聊天；失敗就隔一分鐘後、下次聊天或打開時再試。
      async settle(key) {
        if (busy[key] || now().getTime() < (coolUntil[key] || 0)) {
          return;
        }
        busy[key] = true;
        try {
          if (!await tidy(key)) {
            coolUntil[key] = now().getTime() + COOL_MS;
          }
        } finally {
          busy[key] = false;
        }
      },

      clear() {
        epoch += 1;
        Object.keys(fallback).forEach((key) => delete fallback[key]);
        const storage = options.storage();
        Object.keys(storage).filter((name) => name.startsWith(PREFIX)).forEach((name) => storage.removeItem(name));
      }
    };
  };
})(typeof window === 'undefined' ? globalThis : window);
