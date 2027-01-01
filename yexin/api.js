(function (root) {
  'use strict';

  // 假資料：好感數值、價格與解鎖進度都集中在這裡，之後接後端時一次換掉。
  const fakeNumbers = {
    textCost: 3,
    wallet: {
      balance: 0,
      spent: [],
      earned: []
    }
  };

  const characters = [
    {
      key: 'lu_chengyuan',
      art: { eyeX: 0.272, eyeY: 0.262, crown: 0, chin: 0.469, ar: 0.5625 },
      stage: { eyeX: 0.435, eyeY: 0.255, crown: 0.131, chin: 0.364, ar: 0.5625 },
      name: '陸承淵',
      age: 33,
      job: '陸氏集團執行長',
      tagline: '契約寫了互不干涉。第一個違約的是他。',
      identity: '執行長・契約婚姻・33歲',
      tags: ['契約婚姻', '冷面掌權者', '現代台北'],
      opening: "他把一份文件推到妳面前。\n「契約婚姻，一年，互不干涉。」\n「走廊的燈不關，是我臨時加的。妳要改哪一條，現在說。」"
    },
    {
      key: 'jiang_yuan',
      art: { eyeX: 0.485, eyeY: 0.251, crown: 0.033, chin: 0.453, ar: 0.5625 },
      stage: { eyeX: 0.453, eyeY: 0.183, crown: 0.049, chin: 0.297, ar: 0.5625 },
      name: '江予安',
      age: 28,
      job: '獸醫師',
      tagline: '從小吵到大。只有他看得出妳在逞強。',
      identity: '獸醫師・青梅竹馬・28歲',
      tags: ['青梅竹馬', '毒舌', '現代台中'],
      opening: "「我媽說對方很溫柔。結果是妳，溫柔這條可以劃掉了。」\n「先說好，我也是被逼來相親的。」\n「……妳要現在走，還是喝一杯再走？」"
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
      opening: "琴聲停了，他遞來一條乾毛巾。\n「今天公休。門沒鎖，是我忘了，也可能是我運氣好。」\n「坐吧。雨停之前，這個位子是妳的。」"
    },
    {
      key: 'shen_yan',
      art: { eyeX: 0.353, eyeY: 0.278, crown: 0.01, chin: 0.518, ar: 0.5625 },
      stage: { eyeX: 0.645, eyeY: 0.252, crown: 0.129, chin: 0.404, ar: 0.5625 },
      name: "沈硯",
      age: 32,
      job: "古籍修復師",
      tagline: "他說不快，是真的不快。",
      identity: "古籍修復師・話少慢熱・32歲",
      tags: ["慢熱", "古籍修復", "現代台北"],
      opening: "「傘放門邊。書給我看。」\n「能修。不快。」\n「裡面夾了東西，我先不看。妳想先知道是什麼，還是等我修到那一頁？」"
    },
    {
      key: 'han_su',
      art: { eyeX: 0.674, eyeY: 0.385, crown: 0.131, chin: 0.593, ar: 0.5625 },
      stage: { eyeX: 0.532, eyeY: 0.311, crown: 0.158, chin: 0.423, ar: 0.5625 },
      name: "韓宿",
      age: 34,
      job: "雁迴驛驛丞，前起居郎",
      tagline: "他什麼都記，只有自己的事不落筆。",
      identity: "驛丞・雪夜相逢・34歲",
      tags: ["古風", "溫和自嘲", "架空昭朝"],
      opening: "他擱下筆，把炭盆往妳這邊推了推。\n「姑娘來得巧，再晚半刻，我便要寫『今夜無客』了。」\n「敝姓韓，是此處驛丞。如何稱呼？」"
    },
    {
      key: 'song_zhiwei',
      art: { eyeX: 0.414, eyeY: 0.32, crown: 0.066, chin: 0.551, ar: 0.5625 },
      stage: { eyeX: 0.367, eyeY: 0.283, crown: 0.12, chin: 0.402, ar: 0.5625 },
      gender: '女性',
      name: "宋知微",
      age: 30,
      job: "深夜電台主持人",
      tagline: "全城失眠的人都聽過她的聲音。她只認得妳的。",
      identity: "電台主持人・深夜陪伴・30歲",
      tags: ["女角", "從容調侃", "現代台北"],
      opening: "她摘下一邊耳機，把熱茶推過來。\n「新來的音控？樓梯很暗吧，我忘了先提醒妳。」\n「這首歌有四分十二秒。妳想先認識機器，還是先認識我？」"
    },
    {
      key: 'jian_boxun',
      art: { eyeX: 0.653, eyeY: 0.268, crown: 0.03, chin: 0.448, ar: 0.5625 },
      stage: { eyeX: 0.363, eyeY: 0.326, crown: 0.204, chin: 0.425, ar: 0.5625 },
      name: "簡柏勳",
      age: 30,
      job: "劇場舞台監督",
      tagline: "嘴上說沒空，人已經走過來了。",
      identity: "舞台監督・嘴硬心軟・30歲",
      tags: ["嘴硬心軟", "小劇場", "現代高雄"],
      opening: "「妳哪位？先別動，妳踩到我的線了。」\n「字幕組的代班？行，說明書在桌上，沒人看得懂，所以我寫了一份能看的。」\n「先問妳，按錯鍵的時候，妳會喊我，還是裝沒事？」"
    },
    {
      key: 'xu_cheng',
      art: { eyeX: 0.348, eyeY: 0.352, crown: 0.03, chin: 0.62, ar: 0.5625 },
      stage: { eyeX: 0.347, eyeY: 0.33, crown: 0.159, chin: 0.464, ar: 0.5625 },
      name: "許澄",
      age: 25,
      job: "衝浪教練",
      tagline: "他說浪會再來。他也會。",
      identity: "衝浪教練・年下直球・25歲",
      tags: ["年下", "直球", "現代台東"],
      opening: "「欸妳來了！我還以為妳會放我鴿子。」\n「今天浪很小，剛好適合妳。板子我幫妳上好蠟了。」\n「先說，妳會怕水嗎？會怕也沒關係，我們可以先坐在這邊看。」"
    },
    {
      key: 'xie_wuhui',
      art: { eyeX: 0.331, eyeY: 0.281, crown: 0, chin: 0.49, ar: 0.5625 },
      stage: { eyeX: 0.626, eyeY: 0.311, crown: 0.246, chin: 0.4, ar: 0.5625 },
      name: "謝無晦",
      age: 30,
      job: "陰司夜班文書",
      tagline: "他管了三百年的信，第一次想自己寫一封。",
      identity: "陰司文書・子夜來信・外表30歲",
      tags: ["非人類", "古風", "子夜"],
      opening: "「別怕，不是來找妳的。這封信寄錯了，收件人寫成了妳。」\n「我在此處值夜，姓謝。妳手上那杯會冒煙的，是什麼？」\n「妳若不急著睡，可否告訴我，信該怎麼退？」"
    },
    {
      key: 'fang_ling',
      art: { eyeX: 0.632, eyeY: 0.3, crown: 0, chin: 0.519, ar: 0.5625 },
      stage: { eyeX: 0.536, eyeY: 0.272, crown: 0.138, chin: 0.375, ar: 0.5625 },
      gender: '女性',
      name: "方凌",
      age: 29,
      job: "拳館教練",
      tagline: "她教人出拳，也教人喊停。",
      identity: "拳館教練・帥氣可靠・29歲",
      tags: ["女角", "可靠", "現代台南"],
      opening: "「第一次來？鞋子脫那邊，手伸出來，我幫妳纏。」\n「會太緊要說，不要忍。忍不是優點。」\n「妳今天是想變強，還是只是想找個地方打一打？兩個我都教。」"
    }
  ];

  const byKey = Object.fromEntries(characters.map((character) => [character.key, character]));

  const replies = {
    lu_chengyuan: "「這件事我記下了。」\n「今晚我會早點回來。不是順路，是想聽妳說完。」",
    jiang_yuan: "「行，這次我不笑妳。」\n「慢慢講，我又不會跑。」",
    gu_yelan: "「妳願意告訴我，我很高興。」\n「不急。打烊前我都在。」",
    shen_yan: "「嗯。我聽到了。」\n「妳坐。慢慢說。」",
    han_su: "「姑娘這話，我記下了。」\n「不寫在簿上。寫了，旁人便看得見。」",
    song_zhiwei: "「剛才那句，再說一次。」\n「不是沒聽清楚，是想多聽一遍。」",
    jian_boxun: "「好啦，我有在聽。」\n「妳繼續講，我手上這個等一下再弄。」",
    xu_cheng: "「好，我記得了！」\n「妳再多講一點，我想聽。」",
    xie_wuhui: "「此事已記下。」\n「妳繼續說，天亮之前我都在。」",
    fang_ling: "「嗯，我在聽。」\n「不急，把話講完比較重要。」"
  };

  const suggestions = {
    lu_chengyuan: ['我想把契約裡的稱呼改掉。', '你為什麼堅持走廊的燈不關？', '今晚可以一起吃飯嗎？'],
    jiang_yuan: ['你到底是來相親，還是來吵架的？', '這幾年你過得怎麼樣？', '再喝一杯，但你請。'],
    gu_yelan: ['那首曲子有名字嗎？', '為什麼最裡面的位子一直空著？', '雨停以後，我還能再來嗎？'],
    shen_yan: ["那一頁夾的是什麼？", "你一個人修書，不會悶嗎？", "我可以在旁邊看嗎？"],
    han_su: ["今夜只有我一個客人嗎？", "你的簿子上都記些什麼？", "雪什麼時候會停？"],
    song_zhiwei: ["先認識妳。", "每週那封匿名信是誰寫的？", "節目結束後妳都去哪裡？"],
    jian_boxun: ["你是在關心我嗎？", "那件外套可以借我嗎？", "按錯鍵的話你會罵人嗎？"],
    xu_cheng: ["我其實有點怕水。", "你平常幾點起床？", "你對每個學生都這樣嗎？"],
    xie_wuhui: ["那封信上寫了什麼？", "你們也要打卡嗎？", "三百年都不無聊嗎？"],
    fang_ling: ["我只是想找個地方發洩。", "妳眉毛上的疤是怎麼來的？", "下課後妳都在做什麼？"]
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
    ['daily-story', 'daily', '和一位角色聊滿 5 次', 0, 5, 10],
    ['first-favorite', 'achievement', '收藏 1 個角色', 0, 1, 4],
    ['first-profile', 'achievement', '選好自己的性別', 0, 1, 4],
    ['first-diary', 'achievement', '收到第 1 篇日記', 0, 1, 10],
    ['affinity-2', 'achievement', '好感升到 Lv.2', 0, 1, 10]
  ].map(([id, tab, name, progress, goal, points]) => ({ id, tab, name, progress, goal, points, claimed: false }));

  // 進度由真的聊天紀錄算出；領取紀錄存在瀏覽器，每日任務隔天重來。
  let claimed = null;
  function claims() {
    if (!claimed) {
      try {
        claimed = JSON.parse(root.localStorage.getItem('yexin:claims'));
      } catch (error) {
        // 無法讀取儲存空間
      }
      claimed = claimed && Array.isArray(claimed.list) ? claimed : { list: [] };
    }
    return claimed;
  }

  function rewardState() {
    const today = memory.today();
    const keys = characters.map((character) => character.key);
    const chats = keys.map((key) => memory.chatsToday(key));
    const total = chats.reduce((sum, count) => sum + count, 0);
    const some = (test) => (keys.some(test) ? 1 : 0);
    const progress = {
      'daily-login': 1,
      'daily-chat-1': total,
      'daily-characters-3': chats.filter(Boolean).length,
      'daily-chat-10': total,
      'daily-chat-20': total,
      'daily-story': Math.max(...chats),
      'first-favorite': some((key) => likeCount(key)),
      'first-profile': gender ? 1 : 0,
      'first-diary': some((key) => memory.diary(key).length),
      'affinity-2': some((key) => memory.love(key).stage > 1)
    };
    return rewards.map((item) => Object.assign({}, item, {
      progress: Math.min(item.goal, progress[item.id]),
      claimed: claims().list.some((done) => done.id === item.id && (item.tab !== 'daily' || done.day === today))
    }));
  }

  function wallet() {
    const list = claims().list;
    return {
      balance: list.reduce((sum, done) => sum + done.points, 0),
      spent: [],
      earned: list.slice(-50).map((done) => ({ time: done.time, item: done.item, points: done.points }))
    };
  }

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

  // 玩家性別：正式模式以伺服器為準，這裡留一份給畫面文字用；沒選過照「妳」。
  const genderKey = 'aic-web-ui.gender.v1';
  let gender = '';
  try {
    gender = root.localStorage.getItem(genderKey) || '';
  } catch (error) {
    // 無法讀取儲存空間
  }

  function keepGender(value) {
    gender = value === '男性' || value === '女性' ? value : '';
    try {
      root.localStorage.setItem(genderKey, gender);
    } catch (error) {
      // 無法寫入儲存空間
    }
  }

  // 把寫給玩家看的文字換成對應稱呼；物件與陣列逐層處理。
  // 展示版的角色日記：第一人稱，各自的口氣。
  const DEMO_DIARY = {
    gu_yelan: '打烊後才想起來，她那杯我忘了收錢。算了。她坐的那張椅子我沒推回去，明天再說。我平常不記客人的臉，今天倒是記得很清楚，有點煩。',
    lu_chengyuan: '會議紀錄看了三遍，一個字都沒看進去。我一直在想她走之前那句話，當時只回了一聲「嗯」，現在覺得太短了。下次我應該多說一句。',
    jiang_yuan: '今天診所很吵，橘貓又把紗布咬出來玩。她來的時候我袖子上全是毛，超糗。不過她笑了，所以我決定那件衣服先不洗。開玩笑的，已經洗了。',
    shen_yan: '那一頁補了一下午，她來了之後我就沒什麼進度。我沒有不高興。她問的問題我想了很久才回，不曉得她會不會覺得我冷淡。其實我是怕講錯。',
    han_su: '雪下了一整天，驛站沒幾個人，我本來打算早點睡。她來坐了一會兒，我把燈多留了半個時辰。馬都笑我。明天要是還下雪，我想先把火生好。',
    song_zhiwei: '下節目之後我又在錄音室坐了一下。每天對著麥克風講話，其實不太知道誰在聽。今天她在，我就講得比平常慢。這種事我當然不會在節目上承認。',
    jian_boxun: "今天字幕慢了兩秒，只有我聽出來。她演完跑來自首，我本來想唸兩句，結果講出口的是「吃飯沒」。後台的人都在笑。明天我要假裝很忙。",
    xu_cheng: "今天浪超小，可是我覺得是這禮拜最好的一天。她坐在沙灘上不敢下水，我就陪她坐著，結果屁股被曬到兩種顏色。明天要記得帶傘。給她的。",
    xie_wuhui: "今夜退信一封，未成。收件人問我咖啡是什麼，不對，是我問她。她說得很仔細，我抄了半頁，事後才想起那不是公文。這半頁我沒有歸檔。",
    fang_ling: "今天來了一個新的，手一直在抖，還說不緊張。我幫她纏綁帶纏得比平常慢。她打了十分鐘，後來笑了。關燈的時候我發現自己也在笑，好險沒人看到。"
  };

  function forPlayer(value) {
    if (gender !== '男性') {
      return value;
    }
    if (typeof value === 'string') {
      return value.replace(/妳/g, '你').replace(/姑娘/g, '公子');
    }
    if (Array.isArray(value)) {
      return value.map(forPlayer);
    }
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, forPlayer(item)]));
    }
    return value;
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
  const MOVABLE = /^(yexin:(?!day$)|like:|aic-web-ui\.gender\.)/;
  const CALL_NAME_KEY = 'yexin:name';
  const CALL_NAME_PATTERN = /^[\p{Script=Han}A-Za-z]{0,8}$/u;
  const NOTE_DAILY = '（今天的免費 AI 額度用完了，這則是預錄範例。）';
  const NOTE_BUSY = '（免費 AI 現在忙線，這則是預錄範例，稍等一下再試。）';
  const NOTE_DEVICE = '（妳今天的 30 則 AI 回覆用完了，這則是預錄範例，明天再來。）';
  const MODEL_OPTIONS = ['r', 'fp', 'cp', 'a'];
  const MODEL_DEFAULT = 'r';
  const MODEL_LOCKED = [
    { code: 'ch', note: '付費模型' },
    { code: 'cs5.6', note: '付費模型' },
    { code: 'd', note: '付費模型' },
    { code: '防禦龍', note: '付費模型' }
  ];
  const MODEL_KEY = 'yexin:model';
  const MODEL_CHARACTER_PREFIX = 'yexin:model:';
  const modelFallback = {};
  const SCORECARD_MODEL_CODES = MODEL_OPTIONS.concat(MODEL_LOCKED.map((item) => item.code));

  function scorecardModelCode(value) {
    if (SCORECARD_MODEL_CODES.includes(value)) {
      return value;
    }
    return value === 'haiku' ? 'ch' : null;
  }

  function validModel(code) {
    return MODEL_OPTIONS.includes(code);
  }

  function readModel(name) {
    let stored = null;
    try {
      stored = root.localStorage.getItem(name);
    } catch (error) {
      stored = null;
    }
    if (stored !== null) {
      return stored;
    }
    return Object.prototype.hasOwnProperty.call(modelFallback, name) ? modelFallback[name] : null;
  }

  function writeModel(name, value) {
    try {
      if (value === null) {
        root.localStorage.removeItem(name);
      } else {
        root.localStorage.setItem(name, value);
      }
      delete modelFallback[name];
    } catch (error) {
      if (value === null) {
        delete modelFallback[name];
      } else {
        modelFallback[name] = value;
      }
    }
  }

  function storedDefaultModel() {
    const stored = readModel(MODEL_KEY);
    return validModel(stored) ? stored : MODEL_DEFAULT;
  }

  function saveDefaultModel(code) {
    if (!validModel(code)) {
      return storedDefaultModel();
    }
    writeModel(MODEL_KEY, code);
    return code;
  }

  function storedCharacterModel(key) {
    const stored = readModel(MODEL_CHARACTER_PREFIX + key);
    return validModel(stored) ? stored : '';
  }

  function saveCharacterModel(key, code) {
    const name = MODEL_CHARACTER_PREFIX + key;
    if (code === '') {
      writeModel(name, null);
      return '';
    }
    if (!validModel(code)) {
      return storedCharacterModel(key);
    }
    writeModel(name, code);
    return code;
  }

  function modelForKey(key) {
    return storedCharacterModel(key) || storedDefaultModel();
  }
  function readCallName() {
    try {
      const saved = JSON.parse(root.localStorage.getItem(CALL_NAME_KEY));
      return saved && typeof saved.name === 'string' ? { name: saved.name } : null;
    } catch (error) {
      return null;
    }
  }

  function saveCallName(value) {
    const name = String(value == null ? '' : value).trim();
    if (!CALL_NAME_PATTERN.test(name)) {
      return false;
    }
    try {
      root.localStorage.setItem(CALL_NAME_KEY, JSON.stringify({ name: name }));
      return true;
    } catch (error) {
      return false;
    }
  }

  function callNameBody() {
    const saved = root.api && typeof root.api.callName === 'function' ? root.api.callName() : null;
    return saved && typeof saved.name === 'string' && saved.name ? { name: saved.name } : {};
  }

  function storageKeys(store) {
    if (typeof store.key !== 'function') {
      return Object.keys(store);
    }
    const names = [];
    for (let index = 0; index < store.length; index += 1) {
      const name = store.key(index);
      if (name !== null) {
        names.push(name);
      }
    }
    return names;
  }

  const memory = root.createYexinMemory({
    url: AI_URL,
    storage: () => root.localStorage,
    fetch: (url, options) => root.fetch(url, options),
    gender: () => root.api.playerGender(),
    onNotes: (key) => root.api.onNotes && root.api.onNotes(key),
    onDiary: (key) => root.api.onDiary && root.api.onDiary(key)
  });

  function recoverTimelineWhenAvailable(key) {
    const locks = root.navigator && root.navigator.locks;
    if (!locks || typeof locks.request !== 'function') {
      return;
    }
    try {
      const request = locks.request('yexin:timeline:' + key, { mode: 'exclusive', ifAvailable: true }, (lock) => {
        if (lock) {
          memory.recover(key);
        }
      });
      if (request && typeof request.catch === 'function') {
        request.catch(() => {});
      }
    } catch (error) {
      // 頁面仍可使用；無法取得鎖時略過清理。
    }
  }

  function memoryData(key) {
    requireCharacter(key);
    return {
      facts: memory.list(key).map((fact) => ({
        id: fact.id,
        text: fact.topic + '：' + fact.value,
        pinned: Boolean(fact.pinned),
        corrected: Boolean(fact.corrected),
        date: fact.day || ''
      })),
      relation: [],
      events: [],
      persona: []
    };
  }
  // 匿名統計與回報：只送選項代號，不含對話、名字或識別碼；沒同意 AI 說明前不送。
  function signal(body) {
    return root.fetch(AI_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body), credentials: 'omit', keepalive: true }).then((response) => response.ok, () => false);
  }

  // 每天一次：今天是第一次來之後的第幾天
  function countVisit() {
    try {
      const store = root.localStorage;
      const today = memory.today();
      if (live() || store.getItem('yexin:ai') !== 'yes') {
        return;
      }
      const seen = JSON.parse(store.getItem('yexin:visit')) || { first: today };
      if (seen.last === today) {
        return;
      }
      const day = Math.round((Date.parse(today) - Date.parse(seen.first)) / 86400000);
      store.setItem('yexin:visit', JSON.stringify({ first: seen.first, last: today }));
      signal({ task: 'visit', day: Math.max(0, Math.min(60, day)) });
    } catch (error) {
      // 儲存空間不能用就不統計
    }
  }

  const safety = root.yexinSafety;

  function markUnderage() {
    try {
      root.localStorage.setItem('yexin:underage', '1');
    } catch (error) {
      // 無法寫入儲存空間
    }
  }

  function underage(text) {
    let locked = false;
    try {
      locked = root.localStorage.getItem('yexin:underage') !== null;
    } catch (error) {
      // 無法讀取儲存空間
    }
    return locked || safety.minor(text);
  }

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
      '<p>回覆由第三方免費 AI 產生。輸入的內容會送到對方伺服器，可能被留存或用來訓練模型。請不要填真實姓名、電話、地址等個人資料。</p>' +
      '<p>對話與日記存在這個瀏覽器，我們的伺服器不留存。為了讓角色記得之前聊過的事，相關內容會隨之後的訊息再送出。可以在設定裡清除。</p>' +
      '<p>我們只統計匿名數字（回覆成功與否、等待時間、今天是第幾天來），不含對話內容，也不認得是誰。</p>' +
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
        countVisit();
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

  function turnText(turn) {
    return turn.text;
  }

  function openingFor(key) {
    const opening = forPlayer(requireCharacter(key).opening);
    const name = callNameBody().name;
    if (!name || !CALL_NAME_PATTERN.test(name)) return opening;
    if (key === 'han_su') return opening.replace(/如何稱呼？/, name + '，想喝杯熱茶嗎？');
    if (key === 'jian_boxun') return opening.replace(/^[「][妳你]哪位？/, '「' + name + '？');
    if (key === 'xu_cheng') return opening.replace(/欸[妳你]來了/, '欸，' + name + '來了');
    return opening.replace('「', '「' + name + '，');
  }

  async function reword(key, onward = false, expectedId) {
    requireCharacter(key);
    const line = memory.current(key);
    const memoryGeneration = memory.generation(key, line);
    const turns = memory.turns(key, line);
    const last = turns[turns.length - 1];
    const player = turns[turns.length - 2];
    if (!last || last.role !== 'character' || last.kind || !player || player.role !== 'player') {
      throw new Error('目前沒有可換說法的回覆。');
    }
    if (onward && (memory.love(key, line).mode !== 'story' || last.id !== expectedId)) {
      throw new Error('只能在劇情模式續寫最後一則。');
    }
    if (underage()) {
      markUnderage();
      throw new Error('未成年鎖定期間不能使用 AI。');
    }
    let agreed = aiConsent === 'yes';
    try {
      const stored = root.localStorage.getItem('yexin:ai');
      if (stored === 'yes' || stored === 'no') {
        agreed = stored === 'yes';
      }
    } catch (error) {
      // 儲存空間不可用時沿用本次瀏覽的同意狀態。
    }
    if (!agreed) {
      throw new Error('請先同意使用 AI，才能換個說法。');
    }
    if (!takeQuota()) {
      throw new Error(forPlayer(NOTE_DEVICE));
    }

    const bond = memory.love(key, line);
    const history = [
      { role: 'character', text: openingFor(key) },
      ...(onward ? turns : turns.slice(0, -2)).slice(-11)
    ].map((turn) => ({ role: turn.role, text: forPlayer(turnText(turn)).slice(0, 1500) }));
    const controller = new root.AbortController();
    const timer = root.setTimeout(() => controller.abort(), 45000);
    let response;
    let data;
    try {
      response = await root.fetch(AI_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({
          key: key,
          model: modelForKey(key),
          text: onward ? '接續你上一則的情節，只寫新內容，不重複原句，不代替玩家說話。' : player.text,
          history: history,
          gender: root.api.playerGender(),
          facts: memory.facts(key, line),
          today: memory.today(),
          own: memory.own(key, line),
          lore: memory.lore(key, line),
          score: bond.score,
          days: bond.days.length ? bond.days[bond.days.length - 1].n : 1,
          stage: bond.stage,
          mode: bond.mode,
          nickname: bond.stage > 1 ? bond.nickname : '',
          safe: 1
        }, callNameBody())),
        credentials: 'omit',
        signal: controller.signal
      });
      data = await response.json();
    } catch (error) {
      throw new Error('換個說法失敗，請稍後再試。');
    } finally {
      root.clearTimeout(timer);
    }
    if (response.status !== 200 || !data || data.kind === 'crisis' || data.kind === 'underage'
        || typeof data.text !== 'string' || !data.text.trim()) {
      if (data && data.kind === 'underage') {
        markUnderage();
      }
      throw new Error('換個說法失敗，請稍後再試。');
    }
    if (!memory.validGeneration(key, line, memoryGeneration)) {
      return null;
    }
    if (onward) {
      const extra = data.text.trim();
      if (extra.split(/[。！？\n]/).map(s => s.replace(/[「」]/g, '').trim()).some(s => s && last.text.includes(s))) {
        throw new Error('續寫重複了上一段，請再試一次。');
      }
      const text = memory.appendReply(key, last, extra, line, memoryGeneration);
      if (!text) throw new Error('無法儲存續寫，請重新整理。');
      return { text };
    }
    if (!memory.setAlternate(key, data.text, last.id, line, memoryGeneration)) {
      return null;
    }
    return { text: data.text };
  }

  async function demoSend(key, text) {
    const line = memory.current(key);
    const memoryGeneration = memory.generation(key, line);
    const canned = (note) => respond({
      text: forPlayer(replies[key]) + (note ? '\n\n' + note : ''),
      cost: fakeNumbers.textCost,
      kind: 'recorded'
    }, 120);
    if (underage(text)) {
      markUnderage();
      return { kind: 'underage', text: safety.MINOR_TEXT, cost: 0 };
    }
    if (safety.crisis(text)) {
      return { kind: 'crisis', text: safety.CRISIS_TEXT, cost: 0 };
    }
    if (await consent() !== 'yes') {
      return canned();
    }
    if (!takeQuota()) {
      return canned(forPlayer(NOTE_DEVICE));
    }
    const message = String(text).trim().slice(0, 500);
    const bond = memory.love(key, line);
    const history = [{ role: 'character', text: openingFor(key) }, ...memory.turns(key, line).slice(-11)]
      .map((turn) => ({ role: turn.role, text: forPlayer(turnText(turn)).slice(0, 1500) }));
    const controller = new root.AbortController();
    const timer = root.setTimeout(() => controller.abort(), 45000);
    try {
      const response = await root.fetch(AI_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({ key: key, model: modelForKey(key), text: message, history: history, gender: root.api.playerGender(),
          facts: memory.facts(key, line), today: memory.today(),
          own: memory.own(key, line), lore: memory.lore(key, line), score: bond.score,
          days: bond.days.length ? bond.days[bond.days.length - 1].n : 1,
          stage: bond.stage, mode: bond.mode, nickname: bond.stage > 1 ? bond.nickname : '', safe: 1 }, callNameBody())),
        credentials: 'omit',
        signal: controller.signal
      });
      const data = await response.json();
      if (response.status === 200 && typeof data.text === 'string' && data.text.trim()) {
        if (data.kind === 'crisis' || data.kind === 'underage') {
          if (data.kind === 'underage') {
            markUnderage();
          }
          return { kind: data.kind, text: data.text, cost: 0 };
        }
        if (!memory.validGeneration(key, line, memoryGeneration)) {
          return { text: data.text, cost: fakeNumbers.textCost };
        }
        const reached = memory.add(key, message, data.text, data.asked, data.lore, line, memoryGeneration);
        if (reached === null) {
          return { text: data.text, cost: fakeNumbers.textCost };
        }
        if (root.api.onLove && memory.current(key) === line) {
          root.api.onLove(key, reached);
        }
        memory.settle(key, line);
        const turns = memory.turns(key, line);
        return { id: turns[turns.length - 1].id, player_id: turns[turns.length - 2].id,
          text: data.text, cost: fakeNumbers.textCost };
      }
      return canned(response.status === 429 && data.code === 'daily' ? NOTE_DAILY : NOTE_BUSY);
    } catch (error) {
      return canned(NOTE_BUSY);
    } finally {
      root.clearTimeout(timer);
    }
  }

  async function greet(key) {
    try {
      const character = requireCharacter(key);
      const line = memory.current(key);
      const memoryGeneration = memory.generation(key, line);
      const store = root.localStorage;
      if (store.getItem('yexin:ai') !== 'yes' || store.getItem('yexin:underage') !== null) {
        return null;
      }
      let settings = {};
      try {
        settings = JSON.parse(store.getItem('aic-web-ui.settings.v1') || '{}') || {};
      } catch (error) {
        // 設定無法讀取時沿用預設開啟。
      }
      if (settings.greet === false) {
        return null;
      }

      const turns = memory.turns(key, line);
      const last = turns[turns.length - 1];
      const lastAt = last && typeof last.at === 'string' ? Date.parse(last.at) : NaN;
      const now = Date.now();
      if (!Number.isFinite(lastAt) || now - lastAt < 6 * 60 * 60 * 1000) {
        return null;
      }
      const today = new Date(now + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const lastDate = new Date(lastAt + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const gap = taipeiDay(today) - taipeiDay(lastDate);
      const hour = new Date(now + 8 * 60 * 60 * 1000).getUTCHours();
      const part = hour >= 5 && hour < 11 ? 'morning'
        : hour >= 11 && hour < 18 ? 'afternoon'
          : hour >= 18 && hour < 23 ? 'evening' : 'night';

      const markerKey = 'yexin:greet:' + key;
      const previous = store.getItem(markerKey);
      let previousDate = previous || '';
      try {
        const parsed = JSON.parse(previous || 'null');
        if (parsed && typeof parsed === 'object') {
          previousDate = parsed.date || '';
        }
      } catch (error) {
        previousDate = (previous || '').split('|')[0];
      }
      if (previousDate === today) {
        return null;
      }
      const token = newRequestId();
      const claim = JSON.stringify({ date: today, token: token });
      store.setItem(markerKey, claim);
      let confirmed;
      try {
        confirmed = JSON.parse(store.getItem(markerKey) || 'null');
      } catch (error) {
        return null;
      }
      if (!confirmed || confirmed.date !== today || confirmed.token !== token) {
        return null;
      }

      const bond = memory.love(key, line);
      const history = [{ role: 'character', text: forPlayer(character.opening) }, ...turns.slice(-11)]
        .map((turn) => ({ role: turn.role, text: turn.text.slice(0, 1500) }));
      const controller = new root.AbortController();
      const timer = root.setTimeout(() => controller.abort(), 45000);
      try {
        const response = await root.fetch(AI_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(Object.assign({
            task: 'greet',
            key: key,
            model: modelForKey(key),
            today: today,
            part: part,
            gap: gap,
            history: history,
            facts: memory.facts(key, line),
            own: memory.own(key, line),
            gender: root.api.playerGender(),
            stage: bond.stage,
            nickname: bond.stage > 1 ? bond.nickname : ''
          }, callNameBody())),
          credentials: 'omit',
          signal: controller.signal
        });
        if (response.status !== 200) {
          return null;
        }
        const data = await response.json();
        const text = typeof data.text === 'string' ? data.text.trim() : '';
        if (!text) {
          return null;
        }
        const turn = memory.greet(key, text, data.asked, memoryGeneration, line);
        if (!turn) {
          return null;
        }
        // 正式版的對話 id 由後端編號，本機 id 不能混用
        return Object.assign({ text: text, at: turn.at }, live() ? {} : { id: turn.id });
      } finally {
        root.clearTimeout(timer);
      }
    } catch (error) {
      return null;
    }
  }

  // 示範模式的文風設定只記在記憶體。
  const styles = {};
  const demoVersion = () => ({
    pinned: { chat_model: '示範模型', rules: 'launch-v2' },
    current: { chat_model: '示範模型', rules: 'launch-v2' },
    upgradable: false
  });

  function taipeiDay(date) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || '');
    return match ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / 86400000 : NaN;
  }

  function taipeiToday() {
    return new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
  }

  function relationshipDays(love, milestones) {
    const start = taipeiDay(milestones.first);
    if (!milestones.first || !Number.isFinite(start)) {
      return null;
    }
    const stageName = (level) => love.stages[level - 1] && love.stages[level - 1][0];
    const stages = milestones.stages.map((entry) => {
      const level = Number(entry.stage);
      const date = typeof entry.date === 'string' ? entry.date : '';
      const before = stageName(level - 1);
      const current = stageName(level) || entry.title || '';
      return {
        kind: 'stage',
        level: level,
        title: before && current ? '從' + before + '，到' + current : current,
        date: date,
        day: taipeiDay(date) - start + 1
      };
    }).filter((entry) => entry.level >= 2 && entry.title && Number.isFinite(entry.day))
      .sort((a, b) => a.day - b.day || a.level - b.level);
    return {
      count: taipeiDay(taipeiToday()) - start + 1,
      items: [{ kind: 'first', title: '第一次聊天', date: milestones.first, day: 1 }].concat(stages)
    };
  }

  function seenState(key, lineId) {
    const lines = memory.timelines(key);
    const first = lines[0];
    const active = lines.find((line) => line.active) || first;
    const line = lineId ? lines.find((item) => item.id === lineId) : active;
    const selectedId = line ? line.id : lineId;
    const legacyKey = 'yexin:seen:' + key;
    let legacy = null;
    if (first) {
      try {
        legacy = root.localStorage.getItem(legacyKey);
        if (legacy !== null) {
          const firstKey = 'yexin:seen:' + key + ':' + first.id;
          if (root.localStorage.getItem(firstKey) === null) {
            root.localStorage.setItem(firstKey, legacy);
          }
          root.localStorage.removeItem(legacyKey);
        }
      } catch (error) {
        // 寫入失敗時保留舊鍵，讓初始線仍可讀取。
      }
    }
    return {
      key: 'yexin:seen:' + key + ':' + selectedId,
      lineId: selectedId,
      firstId: first && first.id,
      legacy: legacy
    };
  }

  function seenValue(key, lineId) {
    const state = seenState(key, lineId);
    try {
      const value = root.localStorage.getItem(state.key);
      return value === null && state.lineId === state.firstId ? state.legacy : value;
    } catch (error) {
      return null;
    }
  }

  root.api = {
    deviceMemory: true,
    menuSummary: '十位角色已開放。配樂、語音與正式儲值尚未開放。',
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

    openingFor,

    annotations(key) {
      const turns = memory.turns(key);
      const notes = {};
      const facts = new Map(memory.list(key).map(f => [f.source, f]));
      turns.forEach((turn, i) => {
        if (turn.role !== 'character' || turn.kind || !i) return;
        const fact = facts.get(turns[i - 1].id);
        if (turn.stage) notes[turn.id] = { stage: turn.stage };
        if (fact) {
          notes[turn.id] ||= {};
          notes[turn.id].note = { id: fact.id, text: fact.topic + '：' + fact.value };
        }
      });
      return notes;
    },

    unread(key) {
      const last = memory.lastTurn(key);
      if (!last || last.kind !== 'greet') return false;
      try {
        const state = seenState(key);
        const value = root.localStorage.getItem(state.key);
        const seen = value === null && state.lineId === state.firstId ? state.legacy : value;
        return seen !== last.at + '/' + last.id;
      } catch (error) { return false; }
    },

    markRead(key) {
      const last = memory.lastTurn(key);
      if (last && last.kind === 'greet') {
        try { root.localStorage.setItem(seenState(key).key, last.at + '/' + last.id); } catch (error) {}
      }
    },

    onward(key, id) {
      return reword(key, true, id);
    },

    reword(key) {
      return reword(key);
    },

    pickVersion(key) {
      requireCharacter(key);
      const picked = memory.pickVersion(key);
      return picked ? Object.assign({}, picked, { text: forPlayer(picked.text) }) : null;
    },

    rewind(key, id) {
      requireCharacter(key);
    if (live()) {
      return request(path('rewind', key), { id: id });
    }
    const line = memory.current(key);
    return Promise.resolve().then(() => {
        if (!memory.rewind(key, id, line)) {
          throw new Error('回溯失敗，資料未變更。');
        }
        return { ok: true };
      });
    },

    memoryAction(key, action, id, value) {
      const body = { action: action, id: id };
      if (value !== undefined) {
        body.value = value;
      }
      if (live()) {
        return request(path('memory', key), body);
      }
      requireCharacter(key);
      let changed = false;
      if (action === 'delete') {
        changed = memory.remove(key, id);
      } else if (action === 'correct') {
        changed = memory.correct(key, id, value);
      } else {
        return Promise.reject(new Error('不支援這個記憶操作。'));
      }
      if (!changed) {
        return Promise.reject(new Error(action === 'delete' ? '刪除記憶失敗，請再試一次。' : '更正記憶失敗，請再試一次。'));
      }
      return root.api.memory(key);
    },

    recent() {
      try {
        return characters.map((character, index) => {
          const turn = memory.lastTurn(character.key);
          if (!turn) {
            return null;
          }
          const at = typeof turn.at === 'string' ? turn.at : '';
          const time = at ? Date.parse(at) : NaN;
          return { key: character.key, at: at, time: time, index: index };
        }).filter(Boolean).sort((a, b) => {
          const aTimed = Number.isFinite(a.time);
          const bTimed = Number.isFinite(b.time);
          if (aTimed !== bTimed) {
            return aTimed ? -1 : 1;
          }
          if (aTimed && a.time !== b.time) {
            return b.time - a.time;
          }
          return a.index - b.index;
        }).map((item) => ({ key: item.key, at: item.at }));
      } catch (error) {
        return [];
      }
    },

    forPlayer: forPlayer,

    models() {
      return {
        default: storedDefaultModel(),
        options: MODEL_OPTIONS.slice(),
        locked: MODEL_LOCKED.map((item) => ({ code: item.code, note: item.note }))
      };
    },

    setModel(code) {
      return saveDefaultModel(code);
    },

    characterModel(key) {
      return storedCharacterModel(key);
    },

    setCharacterModel(key, code) {
      return saveCharacterModel(key, code);
    },

    playerGender() {
      return gender || '女性';
    },

    callName() {
      return readCallName();
    },

    setCallName(value) {
      return saveCallName(value);
    },

    savePlayerGender(value) {
      return (live() ? request('/api/profile', { gender: value }) : respond({}, 20)).then(() => {
        keepGender(value);
      });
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
        return forPlayer(own);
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
        const pinnedModel = scorecardModelCode(version.pinned.chat_model);
        const group = pinnedModel && groups.find((g) =>
          g.method === 'C' && scorecardModelCode(g.chat_model) === pinnedModel);
        const value = (name) => {
          const item = group && group.items.find((i) => i.key === name);
          return item && typeof item.value === 'number' ? item.value : null;
        };
        const fact = value('fact');
        const chars = value('chars');
        if (fact === null || chars === null) {
          return { text: '' };
        }
        return { text: forPlayer('擅長記住妳') + '說過的事：實測事實答對率 ' + Math.round(fact * 100) + '%，平均一則 ' +
          Math.round(chars) + ' 字' };
      });
    },

    stylePresets() {
      return respond([{
        label: '每則加一句內心獨白',
        text: '每則回覆最後另起一行，用「（心聲：……）」寫一句角色沒說出口的內心話，20 字以內。'
      }], 20);
    },

    async cast() {
      if (live()) {
        // 讀不到就沿用這台裝置記得的性別
        await request('/api/profile').then((profile) => keepGender(profile.gender), () => {});
      }
      return respond(characters.map((character) => forPlayer({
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
      return respond(wallet(), 20);
    },

    rewards() {
      if (live()) {
        return [];
      }
      return clone(rewardState());
    },

    claimReward(id) {
      if (live()) {
        return false;
      }
      const reward = rewardState().find((item) => item.id === id);
      if (!reward || reward.claimed || reward.progress < reward.goal) {
        return false;
      }
      claims().list.push({ id: id, day: memory.today(), time: recordTime(new Date()), item: reward.name, points: reward.points });
      try {
        root.localStorage.setItem('yexin:claims', JSON.stringify(claims()));
      } catch (error) {
        // 無法寫入儲存空間：這次瀏覽內仍有效
      }
      return wallet();
    },

    collections() {
      return respond(forPlayer([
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
        },
        {
          title: '新來的四個人',
          intro: '後台、海邊、陰司的夜班、深夜的拳館。他們說話都不太一樣，先挑一個聊聊看。',
          keys: ['jian_boxun', 'xu_cheng', 'xie_wuhui', 'fang_ling']
        }
      ]), 20);
    },

    history(key) {
      const character = requireCharacter(key);
      if (live()) {
        return request(path('history', key)).then((messages) => {
          const result = Array.isArray(messages) ? messages.slice() : [];
          memory.turns(key).filter((turn) => turn.kind === 'greet').forEach((turn) => {
            if (result.some((message) => message.kind === 'greet' && message.at === turn.at)) {
              return;
            }
            const greeting = {
              role: 'assistant',
              text: turn.text,
              kind: 'greet',
              at: turn.at,
              date: turn.date
            };
            const at = Date.parse(turn.at);
            const index = result.findIndex((message) => message.at && Date.parse(message.at) > at);
            result.splice(index < 0 ? result.length : index, 0, greeting);
          });
          return result;
        });
      }
      // 上次聊完還沒整理的，回來時補上；只看預錄範例的人不會有存下的對話。
      const line = memory.current(key);
      memory.settle(key, line);
      const turns = memory.turns(key, line);
      return respond([
        { role: 'assistant', text: openingFor(key), kind: 'opening' },
        ...turns.map((turn, index) => Object.assign({
          id: turn.id,
          role: turn.role === 'player' ? 'player' : 'assistant',
          text: forPlayer(turnText(turn))
        }, turn.kind ? { kind: turn.kind } : {},
        index === turns.length - 1 && turn.role === 'character' && !turn.kind
          ? { versions: turn.alt ? 2 : 1, ver: turn.alt && turn.ver === 2 ? 2 : 1 } : {},
        turn.at ? { at: turn.at } : {}, turn.date ? { date: turn.date } : {}))
      ], 20);
    },

    greet(key) {
      return greet(key);
    },

    // 使用中的線由 memory 自己追蹤。
    timelines(key) {
      return Promise.resolve().then(() => {
        requireCharacter(key);
        return memory.timelines(key);
      });
    },

    branchPreview(key, at, parent) {
      return Promise.resolve().then(() => {
        requireCharacter(key);
        const restore = memory.branchPreview(key, at, parent);
        if (!restore) {
          throw new Error('找不到指定的訊息或父線。');
        }
        return { restore: restore };
      });
    },

    createBranch(key, at, options) {
      return Promise.resolve().then(() => {
        requireCharacter(key);
        const wanted = options || {};
        if (typeof wanted.name === 'string') {
          const name = wanted.name.trim();
          const minorWords = ['未成年', '國小', '國中', '高中生', '小學生', '中學生', '蘿莉', '正太', '幼女', '幼童'];
          if (Array.from(name).length > 20 || minorWords.some((word) => name.includes(word))) {
            throw new Error('線名不符合規範。');
          }
        }
        const locks = root.navigator && root.navigator.locks;
        if (!locks || typeof locks.request !== 'function') {
          throw new Error('此瀏覽器不支援跨分頁鎖定，無法建立分支。');
        }
        return locks.request('yexin:timeline:' + key, { mode: 'exclusive' }, () => {
          memory.recover(key);
          const lines = memory.timelines(key);
          const parent = wanted.parent === undefined
            ? lines.find((line) => line.active) || lines[0]
            : lines.find((line) => line.id === wanted.parent);
          const requestId = typeof wanted.requestId === 'string' ? wanted.requestId : '';
          const existing = requestId && lines.find((line) => line.requestId === requestId);
          const parentSeen = parent && seenValue(key, parent.id);
          const line = memory.createBranch(key, at, options);
          if (!line) {
            throw new Error('建立分支失敗，請再試一次。');
          }
          if (!existing && parentSeen !== null && parentSeen !== undefined) {
            const last = memory.lastTurn(key, line.id);
            const match = /\/(\d+)$/.exec(parentSeen);
            const seenId = match ? Number(match[1]) : NaN;
            if (last && last.kind === 'greet' && Number.isSafeInteger(seenId) && last.id <= seenId) {
              try {
                root.localStorage.setItem('yexin:seen:' + key + ':' + line.id, last.at + '/' + last.id);
              } catch (error) {}
            }
          }
          return line;
        });
      });
    },

    useTimeline(key, id) {
      return Promise.resolve().then(() => {
        requireCharacter(key);
        const locks = root.navigator && root.navigator.locks;
        if (!locks || typeof locks.request !== 'function') {
          return memory.useTimeline(key, id);
        }
        return locks.request('yexin:timeline:' + key, { mode: 'exclusive' }, () => memory.useTimeline(key, id));
      });
    },

    send(key, text, onPart) {
      requireCharacter(key);
      if (live()) {
        return request(path('send', key), Object.assign({ request_id: newRequestId(), text: text }, callNameBody()), true,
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
      const love = memory.love(key);
      const next = love.stages[love.stage];
      return respond({
        key: character.key,
        level: love.stage,
        title: love.title,
        score: love.score,
        goal: love.goal || 1,
        stages: love.stages.map((stage, index) => ({
          level: index + 1, name: stage[0], unlocked: index < love.stage, requirement: stage[1] + ' 好感'
        })),
        days: relationshipDays(love, memory.milestones(key)),
        rewards: [
          { title: '專屬稱呼', detail: '熟識後，可以決定要怎麼被叫', locked: love.stage < 2 },
          { title: '第一件心事', detail: '熟識後，問對了才會說', locked: love.stage < 2 },
          { title: '不太提的過去', detail: '曖昧後，願意談起', locked: love.stage < 3 },
          { title: '最後一個祕密', detail: '成為戀人後才會坦白', locked: love.stage < 4 }
        ],
        next: next ? '再 ' + (next[1] - love.score) + ' 點好感，就是「' + next[0] + '」。每聊一句都會增加。' : '',
        changes: love.days.slice(-7).reverse().map((entry) => ({
          day: entry.n, delta: entry.delta, reason: '聊了 ' + entry.chats + ' 句'
        }))
      }, 20);
    },

    diary(key) {
      requireCharacter(key);
      if (live()) {
        return request(path('diary', key));
      }
      const dateText = (day) => Number(day.slice(5, 7)) + ' 月 ' + Number(day.slice(8)) + ' 日';
      const pages = memory.diary(key);
      return respond({
        notice: pages.length ? '最近一篇寫於 ' + dateText(pages[0].day) : forPlayer('下一頁還空著，等妳多聊一會兒'),
        entries: [
          ...pages.map((page) => ({ id: key + '-p' + page.id, locked: false, title: dateText(page.day), text: page.text })),
          { id: key + '-d3', locked: false, title: '第一次見面', text: gender === '男性' ? DEMO_DIARY[key].replace(/她/g, '他') : DEMO_DIARY[key] }
        ]
      }, 20);
    },

    forgetAll() {
      memory.clear();
    },

    love(key) {
      const love = memory.love(key);
      return { level: love.stage, title: love.title, mode: love.mode, nickname: love.nickname };
    },

    setMode(key, mode) {
      memory.setLove(key, { mode: mode });
    },

    setNickname(key, name) {
      const value = String(name).trim();
      if (!/^[\p{Script=Han}A-Za-z]{0,8}$/u.test(value)) {
        return false;
      }
      memory.setLove(key, { nickname: value });
      return true;
    },

    countVisit: countVisit,

    feedback(kind, key) {
      return signal({ task: 'feedback', kind: kind, key: key });
    },

    // 搬家檔：這個瀏覽器裡夜信自己的資料
    exportData() {
      const store = root.localStorage;
      const items = {};
      storageKeys(store).filter((name) => MOVABLE.test(name)).forEach((name) => {
        items[name] = store.getItem(name);
      });
      return JSON.stringify({ app: 'yexin', version: 1, items: items });
    },

    importData(text) {
      let data = null;
      try {
        data = JSON.parse(text);
      } catch (error) {
        return false;
      }
      const items = data && data.app === 'yexin' && data.version === 1 && data.items;
      if (!items || typeof items !== 'object') {
        return false;
      }
      const names = Object.keys(items).filter((name) => MOVABLE.test(name) && typeof items[name] === 'string');
      if (!names.length) {
        return false;
      }
      const store = root.localStorage;
      const old = storageKeys(store).filter((name) => MOVABLE.test(name)).map((name) => [name, store.getItem(name)]);
      try {
        old.forEach((pair) => store.removeItem(pair[0]));
        names.forEach((name) => store.setItem(name, items[name]));
      } catch (error) {
        // 放不下就還原，不留半套資料
        names.forEach((name) => store.removeItem(name));
        old.forEach((pair) => store.setItem(pair[0], pair[1]));
        return false;
      }
      return true;
    },

    memory(key) {
      if (live()) {
        return request(path('memory', key));
      }
      return respond(memoryData(key), 20);
    },

    saveDraft(form) {
      return respond({ saved: true, form: form, savedAt: new Date().toISOString() }, 20);
    }
  };
  characters.forEach((character) => recoverTimelineWhenAvailable(character.key));
})(typeof window !== 'undefined' ? window : globalThis);
