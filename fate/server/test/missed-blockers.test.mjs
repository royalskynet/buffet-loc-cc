// 2026-12-29～30 三次審查（blind2-server、r6-server-a、r6-server-b）退件的 7 項，一項一個測試。
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createGame, pruneAttackContradictions } from '../src/game.js';
import { inventsCause, stripInventedCauses } from '../src/gm.js';

const QUEST = {
  truth: ['磨坊主人阿土把祖傳的風鈴埋在井底，因為他怕鈴聲引來山上的回音獸，這件事他從來沒有告訴任何人。', '回音獸其實早已離開，井裡的怪聲是地下水沖過風鈴造成的，沒有人受傷，也沒有人存心作惡，只是一場誤會。'],
  giver: '賣豆腐的阿桃',
  problem: '井裡每天半夜都有人在哭，村裡的孩子嚇得不敢睡覺，已經有三戶人家連夜搬走了。明天村長就要把井封起來，那是全村唯一的水源啊。求你們今晚下去看一看，到底是什麼東西在哭。',
  goal: '查出井裡的哭聲', deadline: '明天天亮前', consequence: '水井會被封死，全村沒有水喝。', location: '豆腐攤前',
  npcs: [{ name: '賣豆腐的阿桃', note: '眼睛哭腫了' }, { name: '阿土', note: '不敢靠近井邊' }, { name: '村長', note: '急著封井' }],
  stages: [
    { goal: '找出哭聲從哪裡來', done: '玩家得知聲音來自井底的金屬物', clues: ['哭聲只在水位上升時出現', '井壁有新的繩索磨痕', '聲音帶著金屬的顫音'] },
    { goal: '讓村民願意留下水井', done: '村民看見真正的聲音來源', clues: ['風鈴上刻著磨坊的記號', '取出風鈴後哭聲就停', '孩子認得那個鈴聲'] },
  ],
  starts: ['趴在井邊仔細聽', '問阿土為什麼躲著井', '看看井壁的痕跡'],
  endings: '成功則水井保住；失敗則全村遷走。',
};
const STORY = '雨落在石階上，火光晃了一下。'.repeat(14);

// respond(第幾次呼叫) 回傳假模型這次要給的 JSON；不連任何真模型。
function fixture(respond, { turnMs, delayMs = 0, realClock = false } = {}) {
  let t = 1_800_000_000_000;
  let n = 0;
  const db = new DatabaseSync(':memory:');
  const sql = (q, ...p) => { const s = db.prepare(q); return s.columns().length ? s.all(...p) : (s.run(...p), []); };
  const fetch = async () => {
    n += 1;
    const data = respond(n);
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    return Response.json({ model: 'fake/x', choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(data) } }] });
  };
  const f = { sql };
  f.boot = () => { f.game = createGame({ sql, fetch, now: realClock ? Date.now : () => t, rng: () => 0.6, adminCode: 'ADMINADMIN', ...(turnMs ? { turnMs } : {}) }); };
  f.api = async (method, path, body, code) => {
    const res = await f.game.handle(new Request('http://t' + path, {
      method,
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': '127.0.0.9', ...(code ? { 'x-player': code } : {}) },
      body: body == null ? undefined : JSON.stringify(body),
    }));
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  f.open = async () => {
    f.p = (await f.api('POST', '/api/player', { name: '阿德' })).body.player;
    f.path = '/api/threads/' + (await f.api('POST', '/api/threads', { world: 'dnd' }, f.p.code)).body.thread.id;
    await f.game.idle();
  };
  f.char = async (job = '聖騎士') => {
    await f.api('POST', f.path + '/characters', { name: '鐵砧', job, background: '失去教團', align: { law: 1, moral: 1 } }, f.p.code);
    await f.game.idle();
  };
  f.turn = async (text, type = 'action') => {
    t += 120_000;
    const r = await f.api('POST', f.path + '/turns', { type, text }, f.p.code);
    await f.game.idle();
    return r;
  };
  f.view = async () => (await f.api('GET', f.path, null, f.p.code)).body.thread;
  f.edit = (fn) => {
    const row = sql('SELECT id, data FROM threads')[0];
    const data = JSON.parse(row.data);
    fn(data);
    sql('UPDATE threads SET data = ? WHERE id = ?', JSON.stringify(data), row.id);
    f.boot();
  };
  f.boot();
  return f;
}

const judge = (extra = {}) => ({
  kind: 'check', skill: 'persuasion', dc: 5, level: 'regular', adv: 'none', reason: '測試', enemies: [],
  baseClass: 'paladin', verdict: 'accept', narrative: STORY, updates: {}, ...extra,
});

test('1 故事和玩家都沒提到錢時，附帶物品也不發錢', async () => {
  const run = async (narrative) => {
    let reply = judge();
    const f = fixture(() => reply);
    await f.open();
    await f.char();
    reply = judge({ narrative, updates: { self: { gold: 10, addItem: '銅鑰匙' } } });
    assert.equal((await f.turn('翻找抽屜')).status, 200);
    const v = await f.view();
    assert.equal(v.turns.at(-1).status, 'done');
    return v.characters[0];
  };
  const silent = await run(STORY);
  assert.ok(silent.items.some((item) => item.name === '銅鑰匙'), '物品照給');
  assert.equal(silent.gold, 30, '沒提到錢就不發');
  const paid = await run('抽屜裡滾出幾枚金幣。' + STORY);
  assert.equal(paid.gold, 40, '對照：故事提到錢才發');
});

test('2 最後一搏被模型判成施法時不扣法術位，沒有法術位也照樣擲骰', async () => {
  for (const slotsNow of [2, 0]) {
    let reply = judge({ baseClass: 'wizard' });
    const f = fixture(() => reply);
    await f.open();
    await f.char('法師');
    f.edit((data) => {
      Object.assign(data.characters[0], { hp: 0, status: 'down', slots: { now: slotsNow, max: 2 } });
      data.state.combat = null;
    });
    reply = judge({ baseClass: 'wizard', kind: 'cast' });
    assert.equal((await f.turn('撐著爬走')).status, 200);
    const v = await f.view();
    const turn = v.turns.at(-1);
    assert.equal(turn.status, 'done');
    assert.equal(turn.rolls[0].kind, 'check');
    assert.notEqual(turn.rolls[0].reason, '沒有可用的法術位');
    assert.equal(v.characters[0].slots.now, slotsNow, '法術位不變');
    assert.equal(v.characters[0].status, 'alive', '擲骰成功就撐過來');
  }
});

test('3 落空的一方被寫成「被砍中」的句子不會留在故事裡', () => {
  const rolls = [
    { kind: 'attack', actor: '阿哲', target: '乘客', success: true, damage: 3 },
    { kind: 'attack', actor: '乘客', target: '阿哲', success: false },
  ];
  assert.equal(pruneAttackContradictions('雨還在下。乘客揮刀砍向阿哲，阿哲被砍中，鮮血直流。', rolls), '雨還在下。');
});

test('4 全部落空時，把攻擊者寫成受傷的句子不會留在故事裡', () => {
  const rolls = [{ kind: 'attack', actor: '阿哲', target: '狼', success: false }];
  assert.equal(pruneAttackContradictions('雨還在下。阿哲揮劍落空，阿哲受傷了。', rolls), '雨還在下。');
});

test('5 委託回合也受回合期限限制', async () => {
  const questDone = async (turnMs) => {
    const f = fixture(() => QUEST, { turnMs, delayMs: 120, realClock: true });
    const errors = [];
    const original = console.error;
    console.error = (...args) => errors.push(args.join(' '));
    try { await f.open(); } finally { console.error = original; }
    return { done: (await f.view()).turns.some((x) => x.type === 'quest' && x.status === 'done'), errors };
  };
  assert.equal((await questDone(5000)).done, true, '對照：期限內寫得出委託');
  const late = await questDone(40);
  assert.equal(late.done, false, '超過期限不寫成 done');
  assert.ok(late.errors.some((line) => line.includes('timeout')), late.errors.join('\n'));
});

test('6 收尾模型沒給 narrative 時，仍由伺服器寫收尾', async () => {
  const f = fixture((n) => (n === 1 ? QUEST : n === 2 ? { verdict: 'accept', reason: '發生了', narrative: '雨。'.repeat(100), updates: {} } : {}));
  const original = console.error;
  console.error = () => {};
  try {
    await f.open();
    assert.equal((await f.turn('下起紅雨', 'world')).status, 200);
    await f.api('POST', f.path + '/manage', { op: 'end' }, f.p.code);
    await f.game.idle();
  } finally { console.error = original; }
  const ending = (await f.view()).turns.find((x) => x.type === 'ending');
  assert.equal(ending?.status, 'done');
  assert.ok(ending.narrative.includes('事情的真相'));
  assert.ok(ending.narrative.includes(QUEST.truth[0]));
});

test('7 猜測語氣只蓋住自己那一段，轉折後的斷言仍算捏造', () => {
  const known = ['老舊線路受潮短路。'];
  assert.equal(inventsCause('可能是線路老化，但兇手確實進過倉庫。', known), true);
  assert.equal(inventsCause('也許只是意外；不過這是有人故意剪的。', known), true);
  assert.equal(stripInventedCauses('燈滅了。可能是線路老化，但兇手確實進過倉庫。', known), '燈滅了。');
  // 仍然不算捏造的：整句猜測、逗號後才講內容的猜測、轉折後自己也是疑問、詞中的「卻」。
  for (const s of ['這可能是有人故意剪的。', '也許，有人故意剪了繩子。', '可能是線路老化，但兇手真的進過倉庫嗎？', '可能是冷卻水管被人故意破壞。', '「會不會是有人剪的？」阿海問。']) {
    assert.equal(inventsCause(s, known), false, s);
  }
  assert.equal(inventsCause('兇手確實進過倉庫。', known), true, '對照：單純斷言');
});
