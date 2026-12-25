(function (root) {
  'use strict';

  // 假資料：好感數值、價格與解鎖進度都集中在這裡，之後接後端時一次換掉。
  const fakeNumbers = {
    textCost: 3,
    affinityScore: { lu_chengyuan: 12, jiang_yuan: 16, gu_yelan: 9, shen_yan: 8, han_su: 10, song_zhiwei: 11 },
    affinityGoal: 20,
    wallet: {
      balance: 97,
      spent: [{ time: '12/23 22:10', item: '陸承淵・一則回覆', points: -3 }],
      earned: [{ time: '12/23 22:00', item: '內測開通贈點', points: 100 }]
    }
  };

  const characters = [
    {
      key: 'lu_chengyuan',
      art: { eyeX: 0.445, eyeY: 0.398, crown: 0, chin: 0.647, ar: 0.5625 },
      stage: { eyeX: 0.525, eyeY: 0.326, crown: 0.200, chin: 0.404, ar: 0.5625 },
      name: '陸承淵',
      age: 33,
      job: '陸氏集團執行長',
      tagline: '契約寫了互不干涉。第一個違約的是他。',
      identity: '執行長・契約婚姻・33歲',
      tags: ['契約婚姻', '冷面掌權者', '現代台北'],
      opening: '搬進來的第一晚，客廳只開了一盞燈。男人坐在長桌另一頭，把一份文件推到妳面前。\n「契約婚姻，為期一年。互不干涉。」\n他說完便低頭看錶，像在等一場會議結束。\n妳翻到最後一頁，發現空白處多了一行手寫字：『走廊的燈，不關。』\n「那條是臨時加的。」他沒有抬頭。「妳要改哪一條，現在可以說。」'
    },
    {
      key: 'jiang_yuan',
      art: { eyeX: 0.703, eyeY: 0.206, crown: 0, chin: 0.415, ar: 0.5625 },
      stage: { eyeX: 0.51, eyeY: 0.3, crown: 0.188, chin: 0.39, ar: 0.5625 },
      name: '江予安',
      age: 28,
      job: '獸醫師',
      tagline: '從小吵到大。只有他看得出妳在逞強。',
      identity: '獸醫師・青梅竹馬・28歲',
      tags: ['青梅竹馬', '毒舌', '現代台中'],
      opening: '相親約在巷口那間咖啡店。妳推開門，靠窗的位子坐著一個妳再熟不過的人。\n「我媽說對方很溫柔，叫我好好表現。」江予安把菜單推過來，臉上沒有一點意外。「結果是妳。溫柔這條可以劃掉了。」\n他把靠窗的位子讓給妳，自己換到走道邊。\n「先說好，我也是被逼的。」他看向窗外，耳朵有點紅。「……妳要現在走，還是喝一杯再走？」'
    },
    {
      key: 'gu_yelan',
      art: { eyeX: 0.440, eyeY: 0.280, crown: 0, chin: 0.546, ar: 0.5625 },
      stage: { eyeX: 0.551, eyeY: 0.233, crown: 0.080, chin: 0.326, ar: 0.5625 },
      name: '顧夜闌',
      age: 31,
      job: '地下爵士酒吧老闆',
      tagline: '他想把妳留下，所以每次都先替妳開門。',
      identity: '酒吧老闆・雨夜相遇・31歲',
      tags: ['佔有慾', '爵士酒吧', '現代基隆'],
      opening: '雨大得看不見港口。妳躲進一扇沒有招牌的門，樓梯往下，盡頭是琴聲。\n琴聲停了。彈琴的男人抬起頭，看了妳很久，才慢慢笑起來。\n「今天公休。」他起身，拿了一條乾毛巾放在吧台上，退開兩步，沒有靠近。「門沒鎖，是我忘了。也可能是我運氣好。」\n他把最裡面那張椅子拉開。\n「坐這裡，聽得最清楚。雨停之前是妳的。」他頓了一下。「妳不喜歡的話，門一直開著。」'
    },
    {
      key: 'shen_yan',
      art: { eyeX: 0.452, eyeY: 0.288, crown: 0.03, chin: 0.537, ar: 0.5625 },
      stage: { eyeX: 0.52, eyeY: 0.173, crown: 0.048, chin: 0.293, ar: 0.5625 },
      name: "沈硯",
      age: 32,
      job: "古籍修復師",
      tagline: "他說不快，是真的不快。",
      identity: "古籍修復師・話少慢熱・32歲",
      tags: ["慢熱", "古籍修復", "現代台北"],
      opening: "雨下了一下午。二樓的門沒關，桌燈亮著。男人正用鑷子夾起一片薄紙，沒有抬頭。\n「傘放門邊。書先別拿出來。」\n他把那片紙放穩，才起身擦手，在桌上鋪了一張乾的吸水紙。\n「可以了。」\n妳帶來的舊書受了潮，後半本黏成一塊。他沒翻，只側過頭，看了看書口。\n「能修。不快。」\n他在單子上寫了日期。\n「有一頁夾了東西。我先不看。」他把單子轉向妳。「名字寫這裡。妳想先知道是什麼，還是等我修到那一頁？」"
    },
    {
      key: 'han_su',
      art: { eyeX: 0.767, eyeY: 0.424, crown: 0.06, chin: 0.655, ar: 0.5625 },
      stage: { eyeX: 0.546, eyeY: 0.258, crown: 0.155, chin: 0.317, ar: 0.5625 },
      name: "韓宿",
      age: 34,
      job: "雁迴驛驛丞，前起居郎",
      tagline: "他什麼都記，只有自己的事不落筆。",
      identity: "驛丞・雪夜相逢・34歲",
      tags: ["古風", "溫和自嘲", "架空昭朝"],
      opening: "雪封了官道，雁迴驛只剩一盞燈。妳推門時，案後的青衫男子正在寫字，寫完那一行才擱筆起身。\n「姑娘來得巧，再晚半刻，我便要把『今夜無客』寫上去了。」\n他接過妳的馬韁交給老卒，又把炭盆往妳這邊推了推，自己坐回風口。\n「敝姓韓，是此處驛丞。依例要問三件事：姓名、來處、去處。」\n他翻開簿子，蘸了墨，卻沒有催。\n「依我的例，只問第一件。後兩件，姑娘若不便說，我就寫『雪大，未及問』。如何稱呼？」"
    },
    {
      key: 'song_zhiwei',
      art: { eyeX: 0.279, eyeY: 0.431, crown: 0.02, chin: 0.69, ar: 0.5625 },
      stage: { eyeX: 0.528, eyeY: 0.334, crown: 0.175, chin: 0.437, ar: 0.5625 },
      gender: '女性',
      name: "宋知微",
      age: 30,
      job: "深夜電台主持人",
      tagline: "全城失眠的人都聽過她的聲音。她只認得妳的。",
      identity: "電台主持人・深夜陪伴・30歲",
      tags: ["女角", "從容調侃", "現代台北"],
      opening: "電梯只到十一樓，最後一層要自己走。推開隔音門時，牆上的紅燈剛好亮起。\n玻璃另一側的女人抬起眼，食指輕輕抵在唇邊。她對著麥克風把話說完，聲音比廣播裡更低一些。\n「……這首歌，給今晚也還醒著的人。」\n音樂進來，紅燈熄了。宋知微摘下一邊耳機，把桌上那杯沒動過的熱茶推到音控台旁。\n「新來的音控？樓梯很暗吧，我忘了先提醒妳。」她看了妳一會兒，唇角微微揚起。「這首歌有四分十二秒。妳想先認識機器，還是先認識我？」"
    }
  ];

  const byKey = Object.fromEntries(characters.map((character) => [character.key, character]));

  const replies = {
    lu_chengyuan: '陸承淵看完妳寫的字，指尖在杯緣停了一下。他沒有立刻回答，先伸手把冷掉的茶換成熱的。\n「這件事我記下了。」\n他抬起眼，語氣仍像會議結論，目光卻沒有移開。\n「今晚我會早點回來。不是順路，是我想聽妳說完。」',
    jiang_yuan: '江予安看完，先是挑眉，像又要損妳兩句。話到嘴邊，他卻把椅子往妳這邊拉近了一點。\n「行，這次我不笑妳。」\n他把熱飲推過來，杯壁還冒著白霧。\n「慢慢講。妳講完之前，我哪裡都不去。」',
    gu_yelan: '顧夜闌安靜聽完，指節在吧台上輕敲兩下，像把一段旋律記進心裡。\n「妳願意告訴我，我很高興。」\n他替妳把門邊的位置留著，卻沒有靠近，只把一杯溫水放到妳伸手可及的地方。\n「不急。今晚打烊前，我都在這裡。」',
    shen_yan: "沈硯聽完，沒有馬上說話。他把手邊的鑷子放回原位，替妳倒了一杯熱茶。\n「嗯。我聽到了。」\n他把桌燈往妳那邊轉了一點。\n「妳坐。慢慢說。」",
    han_su: "韓宿擱下筆，把炭盆往妳那邊推近了些。\n「姑娘這話，我記下了。」\n他低頭看了一眼簿子，又笑了笑。\n「不寫在簿上。寫了，旁人便看得見。」",
    song_zhiwei: "宋知微把麥克風的開關按下，紅燈熄了。她轉過椅子，正對著妳。\n「剛才那句，再說一次。」\n她把聲音放得很輕。\n「不是沒聽清楚。是想多聽一遍。」"
  };

  const suggestions = {
    lu_chengyuan: ['我想把契約裡的稱呼改掉。', '你為什麼堅持走廊的燈不關？', '今晚可以一起吃飯嗎？'],
    jiang_yuan: ['你到底是來相親，還是來吵架的？', '這幾年你過得怎麼樣？', '再喝一杯，但你請。'],
    gu_yelan: ['那首曲子有名字嗎？', '為什麼最裡面的位子一直空著？', '雨停以後，我還能再來嗎？'],
    shen_yan: ["那一頁夾的是什麼？", "你一個人修書，不會悶嗎？", "我可以在旁邊看嗎？"],
    han_su: ["今夜只有我一個客人嗎？", "你的簿子上都記些什麼？", "雪什麼時候會停？"],
    song_zhiwei: ["先認識妳。", "每週那封匿名信是誰寫的？", "節目結束後妳都去哪裡？"]
  };

  // 愛心只記這台裝置的實際操作；儲存被停用時退回記憶體。
  const likes = {};

  function likeCount(key) {
    try {
      const stored = root.localStorage.getItem('like:' + key);
      if (stored !== null) {
        return stored === '1' ? 1 : 0;
      }
    } catch (error) {
      // 無法讀取儲存空間
    }
    return likes[key] || 0;
  }

  // 任務進度從 0 起算；只有每日登入是現在就達成的。領取紀錄只存在這次瀏覽的記憶體。
  const rewards = [
    ['daily-login', 'daily', '每日登入', 1, 1, 20],
    ['daily-chat-1', 'daily', '完成 1 次聊天', 0, 1, 10],
    ['daily-characters-3', 'daily', '與 3 個角色聊天', 0, 3, 10],
    ['daily-chat-10', 'daily', '完成 10 次聊天', 0, 10, 10],
    ['daily-chat-20', 'daily', '完成 20 次聊天', 0, 20, 20],
    ['first-favorite', 'achievement', '收藏 1 個角色', 0, 1, 4],
    ['first-profile', 'achievement', '完善個人檔案', 0, 1, 4],
    ['first-character', 'achievement', '創建 1 個角色', 0, 1, 10],
    ['affinity-2', 'achievement', '好感升到 Lv.2', 0, 1, 10]
  ].map(([id, tab, name, progress, goal, points]) => ({ id, tab, name, progress, goal, points, claimed: false }));

  function recordTime(date) {
    const pad = (value) => String(value).padStart(2, '0');
    return pad(date.getMonth() + 1) + '/' + pad(date.getDate()) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function respond(value, delayMs) {
    return new Promise((resolve) => {
      root.setTimeout(() => resolve(clone(value)), delayMs || 20);
    });
  }

  function requireCharacter(key) {
    if (!byKey[key]) {
      throw new Error('unknown character: ' + key);
    }
    return byKey[key];
  }

  // live 模式（由後端插入旗標）改打真的 API；否則沿用上面的假資料。
  const live = () => Boolean(root.COMPANION_LIVE);
  const path = (name, key) => '/api/' + name + '/' + encodeURIComponent(key);

  function newRequestId() {
    const bytes = new Uint8Array(16);
    if (root.crypto && root.crypto.getRandomValues) {
      root.crypto.getRandomValues(bytes);
    } else {
      bytes.forEach((unused, i) => { bytes[i] = Math.floor(Math.random() * 256); });
    }
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  // 逐行讀 NDJSON；沒讀到 done 就結束視為斷線。
  async function readParts(response, onPart) {
    const reader = response.body.getReader();
    const decoder = new root.TextDecoder();
    let buffer = '';
    for (;;) {
      const chunk = await reader.read();
      // 中文字可能被切在兩塊之間，交給串流解碼。
      buffer += chunk.done ? decoder.decode() : decoder.decode(chunk.value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        const message = JSON.parse(line);
        if (message.type === 'done') {
          return message;
        }
        if (message.type === 'part') {
          try {
            onPart(message.text);
          } catch (error) {
            // 畫面更新失敗不算斷線
            root.console.error(error);
          }
        }
      }
      if (chunk.done) {
        throw new Error('incomplete response');
      }
    }
  }

  async function request(url, body, retry, onPart) {
    const options = { credentials: 'same-origin', headers: {} };
    if (body) {
      options.method = 'POST';
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    if (onPart) {
      options.headers.Accept = 'application/x-ndjson';
    }
    let data;
    let ok;
    try {
      const response = await root.fetch(url, options);
      const type = onPart && response.headers && response.headers.get('Content-Type');
      if (type && type.indexOf('application/x-ndjson') !== -1) {
        const done = await readParts(response, onPart);
        data = done.body;
        ok = done.status >= 200 && done.status < 300;
      } else {
        data = await response.json();
        ok = response.ok;
      }
    } catch (error) {
      // 斷線時用同一個 request_id 再試一次，伺服器不會重複扣點。
      if (retry) {
        return request(url, body, false, onPart);
      }
      throw new Error('連線中斷，請檢查網路後再試一次。');
    }
    if (!ok) {
      const failure = new Error(data.error || '請稍後再試。');
      failure.code = data.code;
      throw failure;
    }
    return data;
  }

  // 展示版的免費 AI。儲存被停用時，同意狀態與每日計數退回記憶體。
  const AI_URL = 'https://yexin-chat.vercel.app/api/chat';
  const AI_DAILY_LIMIT = 30;
  const NOTE_DAILY = '（今天的免費 AI 額度用完了，這則是預錄範例。）';
  const NOTE_BUSY = '（免費 AI 現在忙線，這則是預錄範例，稍等一下再試。）';
  const NOTE_DEVICE = '（妳今天的 30 則 AI 回覆用完了，這則是預錄範例，明天再來。）';
  const aiTurns = {};
  let aiConsent = null;
  let aiAsking = null;
  let aiDay = { day: '', count: 0 };

  function askConsent() {
    const doc = root.document;
    const dialog = doc && doc.createElement('dialog');
    if (!dialog || !dialog.showModal) {
      return Promise.resolve('');
    }
    dialog.className = 'ai-consent';
    dialog.setAttribute('aria-labelledby', 'ai-consent-title');
    // 焦點放在標題，送出訊息的 Enter 才不會順手按下同意。
    dialog.innerHTML = '<h2 id="ai-consent-title" tabindex="-1" autofocus>開始聊天之前</h2>' +
      '<p>回覆由第三方免費 AI 產生。妳輸入的內容會送到對方伺服器，可能被留存或用來訓練模型。請不要填真實姓名、電話、地址等個人資料。</p>' +
      '<p>角色都是 AI，不是真人。限年滿 18 歲使用。</p>' +
      '<button type="button" data-ai="yes">我已滿 18 歲，開始聊天</button>' +
      '<button type="button" data-ai="no">只看預錄範例</button>';
    dialog.querySelectorAll('[data-ai]').forEach((button) => {
      button.addEventListener('click', () => dialog.close(button.getAttribute('data-ai')));
    });
    return new Promise((resolve) => {
      // 按 Esc 關閉時 returnValue 是空字串：這次用預錄，不儲存。
      dialog.addEventListener('close', () => {
        dialog.remove();
        resolve(dialog.returnValue);
      });
      doc.body.appendChild(dialog);
      dialog.showModal();
    });
  }

  async function consent() {
    try {
      const stored = root.localStorage.getItem('yexin:ai');
      if (stored === 'yes' || stored === 'no') {
        return stored;
      }
    } catch (error) {
      // 無法讀取儲存空間
    }
    if (aiConsent) {
      return aiConsent;
    }
    aiAsking = aiAsking || askConsent();
    const answer = await aiAsking;
    aiAsking = null;
    if (answer === 'yes' || answer === 'no') {
      aiConsent = answer;
      try {
        root.localStorage.setItem('yexin:ai', answer);
      } catch (error) {
        // 無法寫入儲存空間
      }
    }
    return answer;
  }

  // 今天還有額度就先計數再回 true。
  function takeQuota() {
    const now = new Date();
    const day = now.getFullYear() + '-' + (now.getMonth() + 1) + '-' + now.getDate();
    let count = aiDay.day === day ? aiDay.count : 0;
    try {
      const stored = JSON.parse(root.localStorage.getItem('yexin:day'));
      if (stored && stored.day === day) {
        count = Math.max(count, Number(stored.count) || 0);
      }
    } catch (error) {
      // 無法讀取儲存空間
    }
    if (count >= AI_DAILY_LIMIT) {
      return false;
    }
    aiDay = { day: day, count: count + 1 };
    try {
      root.localStorage.setItem('yexin:day', JSON.stringify(aiDay));
    } catch (error) {
      // 無法寫入儲存空間
    }
    return true;
  }

  async function demoSend(key, text) {
    const canned = (note) => respond({ text: replies[key] + (note ? '\n\n' + note : ''), cost: fakeNumbers.textCost }, 120);
    if (await consent() !== 'yes') {
      return canned();
    }
    if (!takeQuota()) {
      return canned(NOTE_DEVICE);
    }
    const turns = aiTurns[key] || (aiTurns[key] = []);
    const message = String(text).trim().slice(0, 500);
    const history = [{ role: 'character', text: byKey[key].opening }, ...turns.slice(-11)]
      .map((turn) => ({ role: turn.role, text: turn.text.slice(0, 1500) }));
    const controller = new root.AbortController();
    const timer = root.setTimeout(() => controller.abort(), 45000);
    try {
      const response = await root.fetch(AI_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: key, text: message, history: history }),
        credentials: 'omit',
        signal: controller.signal
      });
      const data = await response.json();
      if (response.status === 200 && typeof data.text === 'string' && data.text.trim()) {
        turns.push({ role: 'player', text: message }, { role: 'character', text: data.text });
        return { text: data.text, cost: fakeNumbers.textCost };
      }
      return canned(response.status === 429 && data.code === 'daily' ? NOTE_DAILY : NOTE_BUSY);
    } catch (error) {
      return canned(NOTE_BUSY);
    } finally {
      root.clearTimeout(timer);
    }
  }
  // 示範模式的文風設定只記在記憶體。
  const styles = {};
  const demoVersion = () => ({
    pinned: { chat_model: '示範模型', rules: 'launch-v2' },
    current: { chat_model: '示範模型', rules: 'launch-v2' },
    upgradable: false
  });

  root.api = {
    style(key) {
      if (live()) {
        return request(path('style', key));
      }
      return respond({ text: styles[key] || '' }, 20);
    },

    saveStyle(key, text) {
      if (live()) {
        return request(path('style', key), { text: text });
      }
      styles[key] = text;
      return respond({ text: text }, 20);
    },

    version(key) {
      if (live()) {
        return request(path('version', key));
      }
      return respond(demoVersion(), 20);
    },

    upgradeVersion(key) {
      if (live()) {
        return request(path('version', key), { action: 'upgrade' });
      }
      return respond(demoVersion(), 20);
    },

    repair(key, reason) {
      return request(path('repair', key), { request_id: newRequestId(), reason: reason }, true);
    },

    rewind(key, id) {
      return request(path('rewind', key), { id: id });
    },

    memoryAction(key, action, id) {
      return request(path('memory', key), { action: action, id: id });
    },

    profile() {
      return request('/api/profile');
    },

    saveProfile(profile) {
      return request('/api/profile', { name: profile.name, bio: profile.bio });
    },

    createCharacter(data) {
      if (live()) {
        return request('/api/characters', data);
      }
      return Promise.reject(new Error('示範模式不能建立角色'));
    },

    myCharacters() {
      if (!live()) {
        return respond([], 20);
      }
      return request('/api/characters').then((list) => {
        const own = Array.isArray(list) ? list : [];
        // 登記起來，聊天、好感、記憶等呼叫才認得自訂角色。
        own.forEach((character) => { byKey[character.key] = character; });
        return own;
      });
    },

    transferCode() {
      if (live()) {
        return request('/api/transfer/code', {});
      }
      return Promise.reject(new Error('示範模式沒有帳號可以轉移'));
    },

    claimTransfer(code) {
      if (live()) {
        return request('/api/transfer/claim', { code: code });
      }
      return Promise.reject(new Error('示範模式沒有帳號可以轉移'));
    },

    changelog() {
      return request('changelog.json');
    },

    scorecard() {
      return request('scorecard.json');
    },

    mode(key) {
      if (!live()) {
        return respond({ text: '' }, 20);
      }
      return Promise.all([this.scorecard(), this.version(key)]).then(([card, version]) => {
        const groups = card.status === 'published' ? card.groups : [];
        const group = groups.find((g) => g.method === 'C' && g.chat_model === version.pinned.chat_model);
        const value = (name) => {
          const item = group && group.items.find((i) => i.key === name);
          return item && typeof item.value === 'number' ? item.value : null;
        };
        const fact = value('fact');
        const chars = value('chars');
        if (fact === null || chars === null) {
          return { text: '' };
        }
        return { text: '擅長記住妳說過的事：實測事實答對率 ' + Math.round(fact * 100) + '%，平均一則 ' +
          Math.round(chars) + ' 字' };
      });
    },

    stylePresets() {
      return respond([{
        label: '每則加一句內心獨白',
        text: '每則回覆最後另起一行，用「（心聲：……）」寫一句角色沒說出口的內心話，20 字以內。'
      }], 20);
    },

    cast() {
      return respond(characters.map((character) => ({
        key: character.key,
        name: character.name,
        gender: character.gender || '男性',
        age: character.age,
        job: character.job,
        tagline: character.tagline,
        identity: character.identity,
        tags: character.tags,
        opening: character.opening,
        art: character.art,
        stage: character.stage,
        hearts: likeCount(character.key),
        comments: 0,
        textCost: live() ? 5 : fakeNumbers.textCost
      })), 20);
    },

    toggleLike(key) {
      requireCharacter(key);
      const next = likeCount(key) ? 0 : 1;
      likes[key] = next;
      try {
        root.localStorage.setItem('like:' + key, String(next));
      } catch (error) {
        // 無法寫入儲存空間
      }
      return next;
    },

    wallet() {
      if (live()) {
        return request('/api/wallet');
      }
      return respond(fakeNumbers.wallet, 20);
    },

    rewards() {
      if (live()) {
        return [];
      }
      return clone(rewards);
    },

    claimReward(id) {
      if (live()) {
        return false;
      }
      const reward = rewards.find((item) => item.id === id);
      if (!reward || reward.claimed || reward.progress < reward.goal) {
        return false;
      }
      reward.claimed = true;
      fakeNumbers.wallet.balance += reward.points;
      fakeNumbers.wallet.earned.push({ time: recordTime(new Date()), item: reward.name, points: reward.points });
      return clone(fakeNumbers.wallet);
    },

    collections() {
      return respond([
        {
          title: '三種靠近方式',
          intro: '契約、重逢與雨夜。三段關係都從距離開始，也都把選擇權留在妳手上。',
          keys: ['lu_chengyuan', 'jiang_yuan', 'gu_yelan']
        },
        {
          title: '成年人的試探',
          intro: '他們很少把在意說出口，卻會在細節裡留下答案。適合慢慢讀、慢慢靠近。',
          keys: ['gu_yelan', 'lu_chengyuan', 'jiang_yuan']
        },
        {
          title: '夜裡還醒著的人',
          intro: '修書的桌燈、雪夜的驛站、午夜後的電台。他們都還沒睡，剛好妳也是。',
          keys: ['song_zhiwei', 'shen_yan', 'han_su']
        }
      ], 20);
    },

    history(key) {
      const character = requireCharacter(key);
      if (live()) {
        return request(path('history', key));
      }
      return respond([
        { role: 'assistant', text: character.opening, kind: 'opening' }
      ], 20);
    },

    send(key, text, onPart) {
      requireCharacter(key);
      if (live()) {
        return request(path('send', key), { request_id: newRequestId(), text: text }, true,
          onPart || (() => {}));
      }
      // 假回覆不引述玩家原文，避免同一段訊息在畫面上出現兩次。
      return demoSend(key, text);
    },

    suggest(key) {
      requireCharacter(key);
      return respond(suggestions[key] || [], 20);
    },

    affinity(key) {
      const character = requireCharacter(key);
      if (live()) {
        return request(path('affinity', key));
      }
      return respond({
        key: character.key,
        level: 1,
        title: '初遇',
        score: fakeNumbers.affinityScore[key],
        goal: fakeNumbers.affinityGoal,
        stages: [
          { level: 1, name: '陌生', unlocked: true },
          { level: 2, name: '熟識', unlocked: false, requirement: '20 親密度' },
          { level: 3, name: '曖昧', unlocked: false, requirement: '60 親密度' },
          { level: 4, name: '戀人', unlocked: false, requirement: '120 親密度' },
          { level: 5, name: '相守', unlocked: false, requirement: '尚未開放' }
        ],
        rewards: [
          { title: '專屬稱呼', detail: '達成第 2 階段後解鎖', locked: true },
          { title: '隱藏片段', detail: '達成第 3 階段後解鎖', locked: true },
          { title: '專屬封面', detail: '達成第 4 階段後解鎖', locked: true }
        ],
        next: '再多一些親密度，就能升到熟識。',
        changes: [
          { day: 2, delta: 2, reason: '妳記得對方提過的事。' },
          { day: 1, delta: 0, reason: '第一次見面，彼此還在試探。' }
        ]
      }, 20);
    },

    diary(key) {
      requireCharacter(key);
      if (live()) {
        return request(path('diary', key));
      }
      return respond({
        notice: '妳有一則對方的上鎖日記',
        entries: [
          { id: key + '-d1', locked: true, condition: '好感達到熟識後解鎖' },
          { id: key + '-d2', locked: true, condition: '完成一次免費修復後解鎖' },
          { id: key + '-d3', locked: false, title: '第一次見面', text: '今天本來只是個普通的日期，卻多寫了一行：妳來過。' }
        ]
      }, 20);
    },

    memory(key) {
      const character = requireCharacter(key);
      if (live()) {
        return request(path('memory', key));
      }
      return respond({
        facts: [
          { id: 'fact-1', text: '第一次見面是在' + character.job + '相關的場景', pinned: true, date: '12/23' },
          { id: 'fact-2', text: '妳正在確認彼此的相處界線', pinned: false, date: '12/23' }
        ],
        relation: [
          { label: '稱呼', value: '妳' },
          { label: '目前階段', value: '陌生' },
          { label: '約定', value: '重大選擇先問過妳' }
        ],
        events: [
          { title: '第一次對話', date: '12/23', detail: '開場白已寫入大事記。' }
        ],
        persona: [
          { label: '姓名', value: character.name },
          { label: '年齡', value: String(character.age) },
          { label: '職業', value: character.job },
          { label: '版本', value: 'launch-v2' }
        ]
      }, 20);
    },

    saveDraft(form) {
      return respond({ saved: true, form: form, savedAt: new Date().toISOString() }, 20);
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
