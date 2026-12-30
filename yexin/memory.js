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

    function utcTime(d) {
      return d.toISOString().slice(0, 19) + 'Z';
    }

    function taipeiDate(d) {
      const shifted = new Date(d.getTime() + 8 * 60 * 60 * 1000);
      return [shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate()]
        .map((n) => String(n).padStart(2, '0')).join('-');
    }

    function readMilestones(data) {
      const saved = data.milestones || {};
      return {
        first: typeof saved.first === 'string' ? saved.first : null,
        stages: Array.isArray(saved.stages) ? saved.stages : []
      };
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

    // 玩家動手改的資料，寫不進儲存空間就不算數：不留在記憶體暫存，資料維持原樣
    function persist(key, data) {
      try {
        options.storage().setItem(PREFIX + key, JSON.stringify(data));
        delete fallback[key];
        return true;
      } catch (error) {
        return false;
      }
    }

    // 舊資料沒有 id 的補上；同一件事（topic 與 value 相同）的 id 從此固定
    function ensureIds(data) {
      let seq = Number.isInteger(data.factSeq)
        ? data.factSeq
        : data.facts.reduce((max, fact) => (Number.isInteger(fact.id) && fact.id > max ? fact.id : max), 0);
      let dirty = false;
      data.facts = data.facts.map((fact) => {
        if (Number.isInteger(fact.id)) {
          return fact;
        }
        dirty = true;
        return Object.assign({ pinned: false, corrected: false }, fact, { id: ++seq });
      });
      if (dirty) {
        data.factSeq = seq;
      }
      return dirty;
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
            turns: turns.map((turn) => ({ id: turn.id, role: turn.role, day: turn.day, text: turn.text.slice(0, 300) }))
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

    function committedTurns(data) {
      const turns = data.turns;
      for (let index = turns.length - 2; index >= 0; index -= 1) {
        if (turns[index].role === 'player' && turns[index + 1].role === 'character') {
          return turns.slice(0, index);
        }
      }
      return turns;
    }

    async function tidy(key) {
      const started = epoch;
      let data = load(key);
      const committed = committedTurns(data);
      const loose = committed.filter((turn) => turn.id > data.factAt).slice(0, 24);
      if (loose.length >= FACT_EVERY) {
        const result = await task(key, 'remember', loose, data.facts);
        if (started !== epoch) {
          return true;
        }
        if (!result || !Array.isArray(result.facts)) {
          return false;
        }
        data = load(key);
        // 玩家刪掉、改過或釘選的事，不要被整理結果蓋回去
        const removedKey = new Set((data.removed || []).map((item) => item.topic + '\u0000' + item.value));
        const corrected = data.facts.filter((fact) => fact.corrected);
        const byKey = new Map(data.facts.map((fact) => [fact.topic + '\u0000' + fact.value, fact]));
        const merged = [];
        for (const fact of result.facts) {
          if (removedKey.has(fact.topic + '\u0000' + fact.value)) {
            continue;
          }
          if (corrected.some((mine) => mine.topic === fact.topic)) {
            continue;
          }
          const old = byKey.get(fact.topic + '\u0000' + fact.value);
          if (old) {
            merged.push(Object.assign({}, old, fact, { id: old.id, pinned: old.pinned, corrected: old.corrected, asked: old.asked || fact.asked }));
          } else {
            merged.push(fact);
          }
        }
        for (const mine of corrected) {
          if (!merged.some((fact) => fact.topic === mine.topic)) {
            merged.push(mine);
          }
        }
        data.facts = merged;
        ensureIds(data);
        if (Array.isArray(result.own)) {
          data.own = result.own;
        }
        data.factAt = loose[loose.length - 1].id;
        if (!persist(key, data)) return false;
        if (options.onNotes) options.onNotes(key);
      }
      const page = committedTurns(data).filter((turn) => turn.id > data.diaryAt).slice(0, DIARY_EVERY);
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

      lastTurn(key) {
        const turns = load(key).turns;
        return turns.length ? turns[turns.length - 1] : null;
      },

      setAlternate(key, text, expectedId) {
        if (typeof text !== 'string' || !text.trim()) {
          return false;
        }
        const data = load(key);
        const index = expectedId === undefined
          ? data.turns.length - 1
          : data.turns.findIndex((turn) => turn.id === expectedId);
        const last = data.turns[index];
        const onlyGreetingsFollow = data.turns.slice(index + 1)
          .every((turn) => turn.role === 'character' && turn.kind === 'greet');
        if (!last || last.role !== 'character' || last.kind || !onlyGreetingsFollow) {
          return false;
        }
        last.alt = last.text;
        last.text = text;
        last.ver = 2;
        save(key, data);
        return true;
      },

      appendReply(key, expected, extra) {
        const data = load(key);
        const last = data.turns[data.turns.length - 1];
        if (!last || last.id !== expected.id || last.text !== expected.text || last.kind
            || last.role !== 'character' || bond(data).mode !== 'story') return null;
        last.text += '\n' + extra;
        return persist(key, data) ? last.text : null;
      },

      pickVersion(key) {
        const data = load(key);
        const last = data.turns[data.turns.length - 1];
        if (!last || last.role !== 'character' || last.kind || typeof last.alt !== 'string') {
          return null;
        }
        const previous = last.text;
        last.text = last.alt;
        last.alt = previous;
        last.ver = last.ver === 2 ? 1 : 2;
        save(key, data);
        return { text: last.text, ver: last.ver };
      },

      facts(key) {
        const data = load(key);
        if (ensureIds(data)) {
          save(key, data);
        }
        return data.facts;
      },

      list(key) {
        const data = load(key);
        if (ensureIds(data)) {
          save(key, data);
        }
        return data.facts.slice();
      },

      remove(key, id) {
        const data = load(key);
        const index = data.facts.findIndex((fact) => fact.id === id);
        if (index < 0) {
          return false;
        }
        const gone = data.facts[index];
        const next = Object.assign({}, data, { facts: data.facts.filter((fact) => fact.id !== id) });
        next.removed = (data.removed || []).concat({ topic: gone.topic, value: gone.value });
        return persist(key, next);
      },

      correct(key, id, value) {
        const text = typeof value === 'string' ? value.trim() : '';
        const size = [...text].length;
        if (size < 1 || size > 60) {
          return false;
        }
        const data = load(key);
        if (!data.facts.some((fact) => fact.id === id)) {
          return false;
        }
        const facts = data.facts.map((fact) => fact.id === id
          ? Object.assign({}, fact, { value: text, corrected: true }) : fact);
        return persist(key, Object.assign({}, data, { facts }));
      },

      pin(key, id, on) {
        const data = load(key);
        const index = data.facts.findIndex((fact) => fact.id === id);
        if (index < 0) {
          return false;
        }
        const want = !!on;
        if (!!data.facts[index].pinned === want) {
          return true;
        }
        if (want && data.facts.filter((fact) => fact.pinned).length >= 20) {
          return false;
        }
        const facts = data.facts.map((fact) => fact.id === id
          ? Object.assign({}, fact, { pinned: want }) : fact);
        return persist(key, Object.assign({}, data, { facts }));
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

      milestones(key) {
        const saved = readMilestones(load(key));
        return { first: saved.first, stages: saved.stages.slice() };
      },

      generation() {
        return epoch;
      },

      greet(key, characterText, asked, generation) {
        if (generation !== undefined && generation !== epoch) {
          return null;
        }
        const data = load(key);
        const current = now();
        const day = today();
        const turn = {
          id: data.last + 1,
          role: 'character',
          text: characterText,
          kind: 'greet',
          day: day,
          at: utcTime(current),
          date: taipeiDate(current)
        };
        data.turns.push(turn);
        data.last += 1;
        data.turns = data.turns.slice(-KEEP_TURNS);
        data.facts.forEach((fact) => {
          if (asked && fact.topic === asked && fact.due && fact.due < day) {
            fact.asked = true;
          }
        });
        save(key, data);
        return turn;
      },

      add(key, playerText, characterText, asked, lore) {
        const data = load(key);
        const previous = data.turns.slice().reverse()
          .find((turn) => turn.role === 'character' && !turn.kind);
        if (previous) {
          delete previous.alt;
          delete previous.ver;
        }
        if (lore) {
          data.lore = lore;
        }
        const current = now();
        const at = utcTime(current);
        const date = taipeiDate(current);
        const day = today();
        data.turns.push({ id: data.last + 1, role: 'player', text: playerText, day: day, at: at, date: date },
          { id: data.last + 2, role: 'character', text: characterText, day: day, at: at, date: date });
        data.last += 2;
        data.turns = data.turns.slice(-KEEP_TURNS);
        data.facts.forEach((fact) => {
          if (asked && fact.topic === asked && fact.due && fact.due < day) {
            fact.asked = true;
          }
        });
        const milestones = readMilestones(data);
        if (!milestones.first) {
          milestones.first = date;
        }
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
        const after = stageOf(love.score);
        if (after > before) {
          data.turns[data.turns.length - 1].stage = { level: after, title: STAGES[after - 1][0], date };
          milestones.stages.push({ stage: after, title: STAGES[after - 1][0], date: date });
        }
        data.milestones = milestones;
        data.love = love;
        save(key, data);
        return after > before ? STAGES[after - 1][0] : '';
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
