import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createGame, horrorLevel } from '../src/game.js';

const pad = '碼頭的木板在腳下吱呀作響，遠處的燈忽明忽暗。盲婆把花籃往懷裡收了收，什麼也沒有說。海面浮著一層油光，舢舨互相碰撞。有人在倉庫後面咳了兩聲，隨即安靜下來。潮水一寸一寸爬上石階，帶著腥味與鏽味。鐘樓的指針停在原地，像是忘了時間。';

function fixture() {
  let t = 1_800_000_000_000;
  let reply = {};
  const calls = [];
  const db = new DatabaseSync(':memory:');
  const sql = (q, ...p) => { const s = db.prepare(q); return s.columns().length ? s.all(...p) : (s.run(...p), []); };
  const fetch = async (_url, init) => {
    calls.push(init.body);
    const data = {
      kind: 'free', skill: 'persuasion', dc: 12, level: 'regular', adv: 'none', reason: '測試', enemies: [],
      baseClass: 'paladin', verdict: 'accept', narrative: pad + pad, updates: {}, ...reply,
    };
    await new Promise((r) => setTimeout(r, 2));
    return Response.json({ model: 'fake/x', choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(data) } }] });
  };
  const f = { calls, sql, set: (r) => { reply = r; } };
  f.boot = () => { f.game = createGame({ sql, fetch, now: () => t, rng: () => 0.6, adminCode: 'ADMINADMIN' }); };
  f.api = async (method, path, body, code) => {
    const res = await f.game.handle(new Request('http://t' + path, {
      method,
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': '127.0.0.2', ...(code ? { 'x-player': code } : {}) },
      body: body == null ? undefined : JSON.stringify(body),
    }));
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  f.open = async (world = 'dnd') => {
    f.p = (await f.api('POST', '/api/player', { name: '阿德' })).body.player;
    const opened = await f.api('POST', '/api/threads', { world }, f.p.code);
    f.path = '/api/threads/' + opened.body.thread.id;
    await f.game.idle();
  };
  f.char = (name = '鐵砧', job = '聖騎士') => f.api('POST', f.path + '/characters', { name, job, background: '失去教團', align: { law: 1, moral: 1 } }, f.p.code);
  f.turn = async (text, type = 'action') => {
    t += 120_000;
    const r = await f.api('POST', f.path + '/turns', { type, text }, f.p.code);
    await f.game.idle();
    return r;
  };
  f.view = async () => (await f.api('GET', f.path, null, f.p.code)).body.thread;
  f.last = async () => (await f.view()).turns.at(-1);
  f.user = () => JSON.parse(f.calls.at(-1)).messages.at(-1).content;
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

test('場景狀態會保存、轉繁體、同名取代、限量且只給模型', async () => {
  const f = fixture();
  await f.open();
  await f.char();
  f.set({ updates: { scene: [{ thing: '紙燈籠', state: '摔破熄滅' }, null, 3, { thing: '', state: 'x' }] } });
  await f.turn('走到碼頭');
  f.set({ updates: {} });
  await f.turn('坐下');
  assert.match(f.user(), /場景狀態/);
  assert.ok(f.user().includes('摔破熄滅'));
  assert.equal(JSON.stringify(await f.view()).includes('摔破熄滅'), false);
  assert.equal('scene' in (await f.view()).state, false);

  f.set({ updates: { scene: [{ thing: '紙 燈籠', state: '换上新燈芯' }] } });
  await f.turn('看海');
  f.set({ updates: {} });
  await f.turn('休息');
  assert.ok(f.user().includes('換上新燈芯'));
  assert.equal(f.user().includes('摔破熄滅'), false);

  f.set({ updates: { scene: Array.from({ length: 20 }, (_, i) => ({ thing: '箱子' + String.fromCharCode(65 + i), state: '打開' })) } });
  await f.turn('開箱');
  f.set({ updates: {} });
  await f.turn('清點物品');
  assert.equal(f.user().includes('箱子D'), false);
  assert.ok(f.user().includes('箱子E'));
  assert.ok(f.user().includes('箱子T'));

  f.set({ verdict: 'reject', reason: '不行', updates: { scene: [{ thing: '月亮', state: '碎成兩半' }] } });
  await f.turn('月亮碎掉', 'world');
  f.set({ updates: {} });
  await f.turn('抬頭');
  assert.equal(f.user().includes('碎成兩半'), false);

  f.edit((d) => { delete d.state.scene; });
  const res = await f.turn('舊團行動');
  assert.equal(res.status, 200);
  assert.equal((await f.last()).status, 'done');
});

test('舊團缺少狀態陣列時補空值，行動與 NPC 更新可完成', async () => {
  const f = fixture();
  await f.open();
  await f.char();
  f.edit((d) => {
    for (const key of ['npcs', 'factions', 'hooks', 'log', 'next', 'scene', 'spent']) delete d.state[key];
  });
  f.set({ updates: { npcs: [{ name: '村民', attitude: 1 }] } });
  const res = await f.turn('看看四周');
  assert.equal(res.status, 200);
  assert.equal((await f.last()).status, 'done');
  const state = (await f.view()).state;
  assert.ok(state.npcs.some((npc) => npc.name === '村民'));
  assert.ok(Array.isArray(state.hooks));
  assert.ok(Array.isArray(state.log));
});

test('新人物 who 只在第一次出現時補身分，world 也適用', async () => {
  const f = fixture();
  await f.open();
  await f.char();
  f.set({ narrative: '你推開門。羅岬站在櫃檯後擦杯子，羅岬抬頭看你。' + pad, updates: { npcs: [{ name: '羅岬', attitude: 0, note: '擦杯子', who: '渡船船長' }] } });
  await f.turn('推門');
  let turn = await f.last();
  assert.ok(turn.narrative.includes('羅岬（渡船船長）站在'));
  assert.equal(turn.narrative.split('渡船船長').length, 2);
  assert.equal(JSON.stringify((await f.view()).state).includes('"who"'), false);

  f.set({ narrative: '羅岬放下杯子走向窗邊。' + pad, updates: { npcs: [{ name: '羅岬', attitude: 0, who: '渡船船長' }] } });
  await f.turn('問好');
  assert.equal((await f.last()).narrative.includes('渡船船長'), false);

  f.set({ narrative: '門口的守夜人阿福打著呵欠，阿福讓開了路。' + pad, updates: { npcs: [{ name: '阿福', who: '守夜人' }] } });
  await f.turn('走出去');
  assert.equal((await f.last()).narrative.includes('（守夜人）'), false);

  f.set({ verdict: 'accept', reason: '好', narrative: '霧裡走出一個叫紅姨的人，朝眾人招手。' + pad, updates: { npcs: [{ name: '紅姨', who: '戲班班主' }] } });
  await f.turn('來個新角色', 'world');
  assert.ok((await f.last()).narrative.includes('紅姨（戲班班主）'));
});

test('隱藏人物不保存也不補 who', async () => {
  const f = fixture();
  await f.open();
  await f.char();
  f.edit((d) => {
    d.state.quest = { truth: ['阿土把風鈴埋在井底。', '沒有人作惡。'], plea: '井裡有哭聲。', giver: '阿桃', goal: '查明哭聲', stages: [], stage: 0, status: 'open' };
  });
  f.set({ narrative: '阿土站在井邊發抖。' + pad, updates: { npcs: [{ name: '阿土', who: '埋風鈴的人' }] } });
  await f.turn('走近水井');
  assert.equal(JSON.stringify(await f.view()).includes('埋風鈴的人'), false);
});

test('結局在故事後面補真相，回顧把結果與真相放最前', async () => {
  const f = fixture();
  await f.open();
  f.set({ updates: {} });
  await f.turn('下起紅雨', 'world');
  const truth = ['阿土把風鈴埋在井底，因為他怕鈴聲引來回音獸。', '井裡的哭聲只是地下水沖過風鈴造成的誤會。'];
  f.edit((d) => {
    d.state.quest = { truth, giver: '阿桃', plea: '井裡有哭聲。', goal: '查出井裡的哭聲', consequence: '水井會被封死。', stages: [], stage: 0, status: 'open' };
  });
  f.set({ narrative: '天亮以後，村子慢慢安靜下來。'.repeat(18) });
  await f.api('POST', f.path + '/manage', { op: 'end' }, f.p.code);
  await f.game.idle();
  const view = await f.view();
  const ending = view.turns.find((x) => x.type === 'ending');
  assert.ok(ending.narrative.includes('\n事情的真相：'));
  assert.ok(ending.narrative.indexOf('天亮以後') < ending.narrative.indexOf('事情的真相'));
  assert.ok(truth.every((x) => ending.narrative.includes(x)));
  assert.ok(view.epilogue.lines[0].startsWith('委託「查出井裡的哭聲」'));
  assert.ok(view.epilogue.lines[1].startsWith('真相：'));
});

test('horrorLevel 分辨親眼接觸的恐怖對象與例外', () => {
  for (const [source, expected] of [
    ['盯著海面上浮起來的巨大眼睛', 'major'],
    ['掀開白布檢查屍體', 'minor'],
    ['靠近那隻怪物', 'major'],
    ['看著觸手從門縫伸進來', 'major'],
    ['問醫生屍體在哪裡', 'none'],
    ['屍體在哪裡？', 'none'],
    ['不看那隻怪物，低頭快走', 'none'],
    ['看看書架上的舊書', 'none'],
    ['看著港口的燈', 'none'],
  ]) assert.equal(horrorLevel(source), expected, source);
});

test('coc 模型漏判恐怖時伺服器補理智檢定', async () => {
  const f = fixture();
  await f.open('coc');
  await f.char('阿哲', '私家偵探');
  f.set({ kind: 'free', horror: 'none', updates: {} });
  await f.turn('盯著海面上浮起來的巨大眼睛');
  assert.ok((await f.last()).rolls.some((x) => x.kind === 'san' && x.horror === 'major'));
});
