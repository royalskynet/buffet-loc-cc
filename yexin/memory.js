// 對話、記憶與日記都存在玩家自己的瀏覽器；後端只代為整理，不留存。
(function (root) {
  'use strict';

  const PREFIX = 'yexin:mem:';
  const CLEAR_NAME = 'yexin:clear-generation';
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
    const pending = {}; // 還沒寫進儲存空間的初始線，重試時沿用同一個 id
    const chosen = {}; // 各角色最後讀到的使用中線，索引暫時讀不到時沿用
    const rewound = {};
    let epoch = 0;
    let cleared = 0;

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

    // 索引與各線資料都掛在 PREFIX 底下，clear() 才清得到
    const indexName = (key) => PREFIX + 'index:' + key;
    const lineName = (key, id) => PREFIX + 'line:' + key + ':' + id;
    const creatingName = (key, id) => PREFIX + 'creating:' + key + ':' + id;
    const rewindName = (key, id) => PREFIX + 'rewind:' + key + ':' + id;

    function newRevision() {
      const bytes = new Uint8Array(16);
      if (root.crypto && root.crypto.getRandomValues) {
        root.crypto.getRandomValues(bytes);
      } else {
        bytes.forEach((_, i) => { bytes[i] = Math.floor(Math.random() * 256); });
      }
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }

    function storageNames(storage) {
      if (typeof storage.key !== 'function') {
        return Object.keys(storage);
      }
      const names = [];
      for (let index = 0; index < storage.length; index += 1) {
        const name = storage.key(index);
        if (name !== null) {
          names.push(name);
        }
      }
      return names;
    }

    function newLine() {
      const bytes = new Uint8Array(16);
      if (root.crypto && root.crypto.getRandomValues) {
        root.crypto.getRandomValues(bytes);
      } else {
        bytes.forEach((_, i) => { bytes[i] = Math.floor(Math.random() * 256); });
      }
      return {
        id: Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(''),
        name: '最初', parent: null, branchPoint: null, restore: 'full', createdAt: utcTime(now())
      };
    }

    function readIndex(key) {
      const raw = options.storage().getItem(indexName(key));
      if (raw === null) {
        return null;
      }
      const index = JSON.parse(raw);
      if (!index || !Array.isArray(index.lines) || !index.lines.length) {
        throw new Error('bad timeline index'); // 壞掉的索引不覆蓋，免得另開一條
      }
      return index;
    }

    // 回傳初始線的儲存鍵；第一次遇到舊資料就搬過去。搬不動回 null，繼續用舊鍵
    function resolve(key, register) {
      let storage;
      let name;
      let copied = false;
      try {
        storage = options.storage();
        const index = readIndex(key);
        if (index) {
          const oldName = PREFIX + key;
          try {
            if (storage.getItem(oldName) !== null
                && storage.getItem(lineName(key, index.lines[0].id)) !== null) {
              storage.removeItem(oldName);
            }
          } catch (error) {
            // 索引與線資料可用時，清理舊鍵失敗不影響讀取。
          }
          return lineName(key, index.lines[0].id);
        }
        const old = storage.getItem(PREFIX + key);
        if (old === null && !register) {
          return null;
        }
        let line = pending[key];
        if (!line && old !== null) {
          const prefix = PREFIX + 'line:' + key + ':';
          const existing = storageNames(storage).find((name) =>
            name.startsWith(prefix) && storage.getItem(name) === old);
          if (existing) {
            line = Object.assign(newLine(), { id: existing.slice(prefix.length) });
          }
        }
        line = line || newLine();
        pending[key] = line;
        name = lineName(key, line.id);
        if (old !== null) {
          if (storage.getItem(name) !== old) {
            storage.setItem(name, old);
          }
          copied = true;
        }
        storage.setItem(indexName(key), JSON.stringify({ lines: [line] }));
        delete pending[key];
        if (old !== null) {
          try { storage.removeItem(PREFIX + key); } catch (ignored) {}
        }
        return name;
      } catch (error) {
        if (storage && name && copied) {
          try {
            if (storage.getItem(indexName(key)) === null) {
              storage.removeItem(name);
            }
          } catch (ignored) {}
        }
        return null;
      }
    }

    function recover(key) {
      try {
        const storage = options.storage();
        const index = readIndex(key);
        if (!index) {
          return;
        }
        const indexed = new Set(index.lines.map((line) => line.id));
        const linePrefix = PREFIX + 'line:' + key + ':';
        const creatingPrefix = PREFIX + 'creating:' + key + ':';
        const names = storageNames(storage);
        const creating = new Set();

        names.filter((name) => name.startsWith(creatingPrefix)).forEach((name) => {
          const id = name.slice(creatingPrefix.length);
          if (!id || storage.getItem(name) !== id) {
            return;
          }
          creating.add(id);
          if (indexed.has(id)) {
            storage.removeItem(name);
          } else {
            storage.removeItem(lineName(key, id));
            storage.removeItem(name);
          }
        });

        names.filter((name) => name.startsWith(linePrefix)).forEach((name) => {
          const id = name.slice(linePrefix.length);
          if (!indexed.has(id) && !creating.has(id) && root.console && typeof root.console.warn === 'function') {
            root.console.warn('Unindexed timeline data retained:', name);
          }
        });
      } catch (error) {
        // 索引無法讀取或儲存空間停用時，不做清理。
      }
    }

    const activeOf = (index) => index.lines.find((line) => line.id === index.active) || index.lines[0];

    // 每個分頁保留自己的線；索引 active 只作第一次讀取時的預設。
    function current(key) {
      try {
        let index = readIndex(key);
        if (!index) {
          resolve(key, true);
          index = readIndex(key);
        }
        const lines = index ? index.lines : pending[key] ? [pending[key]] : [];
        if (chosen[key] && lines.some((line) => line.id === chosen[key])) {
          return chosen[key];
        }
        const line = index ? activeOf(index) : lines[0];
        chosen[key] = line && line.id;
      } catch (error) {
        // 讀不到就沿用上次的結果，不能退回初始線
      }
      return chosen[key] || (pending[key] && pending[key].id) || null;
    }

    function clearRevision() {
      try {
        return options.storage().getItem(CLEAR_NAME);
      } catch (error) {
        return null;
      }
    }

    function rewindRevision(key, line) {
      try {
        return options.storage().getItem(rewindName(key, line));
      } catch (error) {
        return null;
      }
    }

    function lineExists(key, line) {
      try {
        const index = readIndex(key);
        return index ? index.lines.some((item) => item.id === line)
          : !!(pending[key] && pending[key].id === line);
      } catch (error) {
        return line === null
          || !!(pending[key] && pending[key].id === line)
          || Object.prototype.hasOwnProperty.call(fallback, slot(key, line));
      }
    }

    function generationValid(key, line, generation) {
      if (!generation || generation.key !== key || generation.line !== line
          || generation.cleared !== cleared || generation.clear !== clearRevision()
          || generation.rewound !== (rewound[slot(key, line)] || 0)
          || generation.revision !== rewindRevision(key, line)) {
        return false;
      }
      return lineExists(key, line);
    }

    // 暫存、忙碌與冷卻都按角色＋線分開
    const slot = (key, line) => line ? key + '\u0000' + line : key;

    function storedName(key, line, register) {
      if (line) {
        try {
          const index = readIndex(key);
          if (index && index.lines.some((item) => item.id === line)) {
            return lineName(key, line);
          }
        } catch (error) {
          // 壞掉的索引不覆蓋；保留既有退路。
        }
        if (pending[key] && pending[key].id === line) {
          return PREFIX + key;
        }
        return lineName(key, line);
      }
      return resolve(key, register) || PREFIX + key;
    }

    function load(key, line = current(key)) {
      let data = fallback[slot(key, line)];
      if (!data) {
        try {
          data = JSON.parse(options.storage().getItem(storedName(key, line, false)));
        } catch (error) {
          // 儲存空間被停用或內容壞掉：當作還沒聊過
        }
      }
      return data && Array.isArray(data.turns) && Array.isArray(data.facts) && Array.isArray(data.diary)
        ? data : { turns: [], facts: [], diary: [], last: 0, factAt: 0, diaryAt: 0 };
    }

    function save(key, data, line = current(key)) {
      try {
        options.storage().setItem(storedName(key, line, true), JSON.stringify(data));
        delete fallback[slot(key, line)];
      } catch (error) {
        fallback[slot(key, line)] = data;
      }
    }

    // 玩家動手改的資料，寫不進儲存空間就不算數：不留在記憶體暫存，資料維持原樣
    function persist(key, data, line = current(key)) {
      try {
        options.storage().setItem(storedName(key, line, true), JSON.stringify(data));
        delete fallback[slot(key, line)];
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

    function relationshipSnapshot(data, id) {
      const love = bond(data);
      const milestones = readMilestones(data);
      return {
        id: id,
        love: {
          score: love.score,
          days: love.days.map((day) => Object.assign({}, day)),
          mode: love.mode,
          nickname: love.nickname
        },
        milestones: {
          first: milestones.first,
          stages: milestones.stages.map((stage) => Object.assign({}, stage))
        },
        factAt: Number.isSafeInteger(data.factAt) ? data.factAt : 0,
        diaryAt: Number.isSafeInteger(data.diaryAt) ? data.diaryAt : 0
      };
    }

    function advanceSnapshotCursor(data, name, id) {
      (Array.isArray(data.rewindSnapshots) ? data.rewindSnapshots : []).forEach((snapshot) => {
        if (snapshot && Number.isSafeInteger(snapshot.id) && snapshot.id >= id) {
          snapshot[name] = Math.max(Number.isSafeInteger(snapshot[name]) ? snapshot[name] : 0, id);
        }
      });
    }

    // 回溯與分支共用的截尾：回傳截到第 index 則的新資料與用到的快照，不改動 data
    function cutAt(data, id, index) {
      const turns = data.turns.slice(0, index + 1);
      const keptIds = new Set(turns.map((turn) => turn.id));
      const snapshots = (Array.isArray(data.rewindSnapshots) ? data.rewindSnapshots : [])
        .filter((item) => item && Number.isSafeInteger(item.id) && item.id <= id && keptIds.has(item.id));
      const snapshot = snapshots[snapshots.length - 1];
      const next = Object.assign({}, data, {
        turns: turns,
        rewindSnapshots: snapshots,
        // id 只增不減，比目標早的來源即使已超出保留則數仍然有效
        facts: data.facts.filter((fact) => Number.isSafeInteger(fact.source) && fact.source <= id),
        diary: data.diary.filter((entry) => Number.isSafeInteger(entry.id) && entry.id <= id),
        own: [],
        factAt: snapshot && Number.isSafeInteger(snapshot.factAt) ? Math.min(snapshot.factAt, id) : 0
      });
      const love = bond(data);
      const savedDiaryAt = snapshot && Number.isSafeInteger(snapshot.diaryAt) ? Math.min(snapshot.diaryAt, id) : 0;
      next.diaryAt = next.diary.reduce((last, entry) => Math.max(last, entry.id), savedDiaryAt);
      if (snapshot) {
        // 暱稱與模式是玩家的設定，不跟著回溯
        const restored = bond({ love: snapshot.love });
        next.love = Object.assign({}, love, { score: restored.score, days: restored.days });
        next.milestones = readMilestones({ milestones: snapshot.milestones });
      } else if (id === 0) {
        next.love = Object.assign({}, love, { score: 0, days: [] });
        next.milestones = { first: null, stages: [] };
      }
      // 沒有快照的舊資料算不出當時的好感：保留現值，不清零
      delete next.lore;
      return { next: next, snapshot: snapshot };
    }

    function branchRestore(cut) {
      return cut.snapshot && !cut.next.turns.some((turn) =>
        turn.id > cut.snapshot.id && turn.role === 'character' && !turn.kind)
        ? 'full' : 'approximate';
    }

    const stageOf = (score) => STAGES.filter((stage) => score >= stage[1]).length;

    async function task(key, line, name, turns, facts) {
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
            own: name === 'remember' ? load(key, line).own || [] : [],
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

    // line 在開始整理時就固定，中途切線也只寫回這一條
    async function tidy(key, line) {
      const id = slot(key, line);
      const started = [cleared, rewound[id]];
      const stale = () => started[0] !== cleared || started[1] !== rewound[id] || !lineExists(key, line);
      let data = load(key, line);
      const committed = committedTurns(data);
      const loose = committed.filter((turn) => turn.id > data.factAt).slice(0, 24);
      if (loose.length >= FACT_EVERY) {
        const result = await task(key, line, 'remember', loose, data.facts);
        if (stale()) {
          return true;
        }
        if (!result || !Array.isArray(result.facts)) {
          return false;
        }
        data = load(key, line);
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
        advanceSnapshotCursor(data, 'factAt', data.factAt);
        if (!persist(key, data, line)) return false;
        if (options.onNotes && current(key) === line) options.onNotes(key);
      }
      const page = committedTurns(data).filter((turn) => turn.id > data.diaryAt).slice(0, DIARY_EVERY);
      const last = page[page.length - 1];
      if (page.length >= DIARY_EVERY || (page.length >= DIARY_MIN && last.day < today())) {
        const result = await task(key, line, 'diary', page, []);
        if (stale()) {
          return true;
        }
        if (!result || typeof result.text !== 'string') {
          return false;
        }
        data = load(key, line);
        data.diary = data.diary.concat({ id: last.id, day: last.day, text: result.text }).slice(-KEEP_DIARY);
        data.diaryAt = last.id;
        advanceSnapshotCursor(data, 'diaryAt', data.diaryAt);
        save(key, data, line);
        if (current(key) === line) options.onDiary(key);
      }
      return true;
    }

    return {
      today: today,
      recover: recover,

      // 只讀：這位角色的時間線清單，第一條是初始線，active 標出使用中的線
      current(key) {
        return current(key);
      },

      timelines(key) {
        resolve(key, true);
        try {
          const index = readIndex(key);
          const lines = index ? index.lines : pending[key] ? [pending[key]] : [];
          const active = current(key);
          return lines.map((line) => Object.assign({}, line, { active: line.id === active }));
        } catch (error) {
          return [];
        }
      },

      // 預覽只讀本機資料，不建立或遷移時間線。
      branchPreview(key, at, parentId) {
        try {
          const storage = options.storage();
          const index = readIndex(key);
          let lines = index ? index.lines : pending[key] ? [pending[key]] : [];
          let legacy = false;
          if (!lines.length && storage.getItem(PREFIX + key) !== null) {
            const id = chosen[key] || null;
            lines = [{ id: id }];
            legacy = true;
          }
          const parent = parentId === undefined
            ? lines.find((line) => line.id === chosen[key]) || (index ? activeOf(index) : lines[0])
            : lines.find((line) => line.id === parentId);
          if (!parent) {
            return null;
          }
          let data = fallback[slot(key, parent.id)];
          const first = index && index.lines[0].id === parent.id;
          if (!data && first) {
            data = fallback[slot(key, null)];
          }
          if (!data) {
            const stored = storage.getItem(legacy || (!index && pending[key])
              ? PREFIX + key : lineName(key, parent.id));
            if (stored !== null) {
              data = JSON.parse(stored);
            }
          }
          data = data && Array.isArray(data.turns) ? data : { turns: [] };
          const turnIndex = data.turns.findIndex((turn) => turn.id === at);
          if (turnIndex < 0) {
            return null;
          }
          return branchRestore(cutAt(data, at, turnIndex));
        } catch (error) {
          return null;
        }
      },

      // 切換使用中的線；未知 id 或寫不進儲存空間回 false，維持原線
      useTimeline(key, id) {
        resolve(key, true);
        try {
          const index = readIndex(key);
          if (!index || !index.lines.some((line) => line.id === id)) {
            return false;
          }
          if (activeOf(index).id !== id) {
            options.storage().setItem(indexName(key), JSON.stringify(Object.assign({}, index, { active: id })));
          }
          chosen[key] = id;
          return true;
        } catch (error) {
          return false;
        }
      },

      turns(key, line) {
        return load(key, line).turns;
      },

      rewind(key, id, line = current(key)) {
        if (!Number.isSafeInteger(id) || id < 0) {
          return false;
        }
        const data = load(key, line);
        const index = id === 0 ? -1 : data.turns.findIndex((turn) => turn.id === id);
        if (id !== 0 && index < 0) {
          return false;
        }
        const next = cutAt(data, id, index).next;
        if (!persist(key, next, line)) {
          return false;
        }
        epoch += 1;
        const at = slot(key, line);
        rewound[at] = (rewound[at] || 0) + 1;
        coolUntil[at] = 0;
        try {
          options.storage().setItem(rewindName(key, line), newRevision());
        } catch (error) {
          // 本分頁仍可辨識回溯；儲存空間可用時，版本也會讓其他分頁辨識。
        }
        return true;
      },

      // 從父線第 at 則複製出一條獨立線；父線不動，不呼叫 AI。失敗回 null
      createBranch(key, at, request) {
        const wanted = request || {};
        try {
          if (!resolve(key, false)) {
            return null;
          }
          const storage = options.storage();
          const saved = readIndex(key);
          const lines = saved.lines;
          const requestId = typeof wanted.requestId === 'string' ? wanted.requestId : '';
          const made = requestId && lines.find((line) => line.requestId === requestId);
          if (made) {
            return Object.assign({}, made);
          }
          const parent = wanted.parent === undefined
            ? lines.find((line) => line.id === current(key)) || activeOf(saved)
            : lines.find((line) => line.id === wanted.parent);
          if (!parent) {
            return null;
          }
          // 初始線與有暫存（寫不進儲存空間）的線走 load
          const read = (line) => line === lines[0] ? load(key, null)
            : fallback[slot(key, line.id)] || JSON.parse(storage.getItem(lineName(key, line.id)));
          const data = JSON.parse(JSON.stringify(read(parent)));
          const index = data.turns.findIndex((turn) => turn.id === at);
          if (index < 0) {
            return null;
          }
          const cut = cutAt(data, at, index);
          const next = cut.next;
          // 任一條線上刪掉過的記憶，都不在新線復活
          const tombstone = (item) => item.topic + '\u0000' + item.value;
          const removed = new Map();
          lines.forEach((line) => {
            const source = read(line);
            ((source && source.removed) || []).forEach((item) => removed.set(tombstone(item), item));
          });
          if (removed.size) {
            next.removed = Array.from(removed.values());
            next.facts = next.facts.filter((fact) => !removed.has(tombstone(fact)));
          }
          const line = Object.assign(newLine(), {
            name: typeof wanted.name === 'string' && wanted.name.trim() ? wanted.name.trim() : '分支',
            parent: parent.id,
            branchPoint: at,
            restore: branchRestore(cut)
          });
          if (requestId) {
            line.requestId = requestId;
          }
          const name = lineName(key, line.id);
          const creating = creatingName(key, line.id);
          let indexed = false;
          try {
            storage.setItem(creating, line.id);
            storage.setItem(name, JSON.stringify(next));
            storage.setItem(indexName(key), JSON.stringify(Object.assign({}, saved, { lines: lines.concat(line) })));
            indexed = true;
          } catch (error) {
            if (!indexed) {
              try { storage.removeItem(name); } catch (ignored) {}
              try { storage.removeItem(creating); } catch (ignored) {}
            }
            throw error;
          }
          try { storage.removeItem(creating); } catch (ignored) {}
          return Object.assign({}, line);
        } catch (error) {
          return null;
        }
      },

      lastTurn(key, line) {
        const turns = load(key, line).turns;
        return turns.length ? turns[turns.length - 1] : null;
      },

      setAlternate(key, text, expectedId, line = current(key), generation) {
        if (typeof text !== 'string' || !text.trim()) {
          return false;
        }
        if (generation && !generationValid(key, line, generation)) {
          return false;
        }
        const data = load(key, line);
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
        save(key, data, line);
        return true;
      },

      appendReply(key, expected, extra, line = current(key), generation) {
        if (generation && !generationValid(key, line, generation)) {
          return null;
        }
        const data = load(key, line);
        const last = data.turns[data.turns.length - 1];
        if (!last || last.id !== expected.id || last.text !== expected.text || last.kind
            || last.role !== 'character' || bond(data).mode !== 'story') return null;
        last.text += '\n' + extra;
        return persist(key, data, line) ? last.text : null;
      },

      pickVersion(key, line) {
        const data = load(key, line);
        const last = data.turns[data.turns.length - 1];
        if (!last || last.role !== 'character' || last.kind || typeof last.alt !== 'string') {
          return null;
        }
        const previous = last.text;
        last.text = last.alt;
        last.alt = previous;
        last.ver = last.ver === 2 ? 1 : 2;
        save(key, data, line);
        return { text: last.text, ver: last.ver };
      },

      facts(key, line) {
        const data = load(key, line);
        if (ensureIds(data)) {
          save(key, data, line);
        }
        return data.facts;
      },

      list(key, line) {
        const data = load(key, line);
        if (ensureIds(data)) {
          save(key, data, line);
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
      own(key, line) {
        return load(key, line).own || [];
      },

      lore(key, line) {
        return load(key, line).lore;
      },

      diary(key, line) {
        return load(key, line).diary.slice().reverse();
      },

      milestones(key, line) {
        const saved = readMilestones(load(key, line));
        return { first: saved.first, stages: saved.stages.slice() };
      },

      generation(key, line) {
        if (key === undefined) {
          return epoch;
        }
        const target = line === undefined ? current(key) : line;
        return {
          key: key,
          line: target,
          cleared: cleared,
          clear: clearRevision(),
          rewound: rewound[slot(key, target)] || 0,
          revision: rewindRevision(key, target)
        };
      },

      validGeneration(key, line, generation) {
        return generationValid(key, line, generation);
      },

      greet(key, characterText, asked, generation, line = current(key)) {
        if (generation !== undefined && (typeof generation === 'number'
          ? generation !== epoch : !generationValid(key, line, generation))) {
          return null;
        }
        const data = load(key, line);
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
        save(key, data, line);
        return turn;
      },

      add(key, playerText, characterText, asked, lore, line = current(key), generation) {
        if (generation && !generationValid(key, line, generation)) {
          return null;
        }
        const data = load(key, line);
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
        data.rewindSnapshots = (Array.isArray(data.rewindSnapshots) ? data.rewindSnapshots : [])
          .concat(relationshipSnapshot(data, data.turns[data.turns.length - 1].id))
          .slice(-KEEP_TURNS / 2);
        save(key, data, line);
        return after > before ? STAGES[after - 1][0] : '';
      },

      love(key, line) {
        const love = bond(load(key, line));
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
      async settle(key, line = current(key)) {
        const id = slot(key, line);
        if (busy[id] || now().getTime() < (coolUntil[id] || 0)) {
          return;
        }
        busy[id] = true;
        try {
          if (!await tidy(key, line)) {
            coolUntil[id] = now().getTime() + COOL_MS;
          }
        } finally {
          busy[id] = false;
        }
      },

      clear() {
        epoch += 1;
        cleared += 1;
        Object.keys(chosen).forEach((key) => delete chosen[key]);
        Object.keys(fallback).forEach((key) => delete fallback[key]);
        Object.keys(pending).forEach((key) => delete pending[key]);
        const storage = options.storage();
        storageNames(storage).filter((name) => name.startsWith(PREFIX))
          .forEach((name) => storage.removeItem(name));
        try {
          storage.setItem(CLEAR_NAME, newRevision());
        } catch (error) {
          // 本分頁仍以 cleared 計數作廢，其他分頁會由索引消失偵測。
        }
      }
    };
  };
})(typeof window === 'undefined' ? globalThis : window);
