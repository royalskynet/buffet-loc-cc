import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createGame } from '../src/game.js';

function setup() {
  const db = new DatabaseSync(':memory:');
  const sql = (q, ...p) => { const s = db.prepare(q); return s.columns().length ? s.all(...p) : (s.run(...p), []); };
  const f = { t: 1_800_000_000_000, reply: {}, gate: null, fail: false, calls: 0, sql };
  const fetch = async (_url, init) => {
    f.calls++;
    const reply = f.reply;
    let system = '';
    try { system = JSON.parse(init?.body || '{}').messages?.[0]?.content || ''; } catch { system = ''; }
    const actionNarrative = system.includes('"narrative"') && system.includes('"self"');
    if (actionNarrative && f.gate) await f.gate;
    if (f.fail) return new Response('x', { status: 500 });
    const data = { kind: 'check', skill: 'persuasion', dc: 5, level: 'regular', adv: 'none', reason: '測試', enemies: [], baseClass: 'fighter', verdict: 'accept', narrative: '雨落在石階上，火光晃了一下。'.repeat(14), updates: {}, ...reply };
    return Response.json({ model: 'fake/x', choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(data) } }] });
  };
  f.rng = () => 0.6;
  // 重啟：舊實體從此碰不到資料庫，等同程序已死。
  let live = 0;
  f.boot = () => { const me = ++live; f.game = createGame({ sql: (...a) => { if (me !== live) throw new Error('舊實體已停止'); return sql(...a); }, fetch, now: () => f.t, rng: () => f.rng(), adminCode: '' }); };
  f.boot();
  f.api = async (m, p, b, code) => {
    const r = await f.game.handle(new Request('http://t' + p, { method: m, headers: { 'content-type': 'application/json', 'cf-connecting-ip': '127.0.0.1', ...(code ? { 'x-player': code } : {}) }, body: b ? JSON.stringify(b) : undefined }));
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  f.player = async (name) => (await f.api('POST', '/api/player', { name })).body.player.code;
  f.hold = () => { let open; f.gate = new Promise((r) => { open = r; }); return () => { f.gate = null; open(); }; };
  f.char = (code, name) => f.api('POST', f.path + '/characters', { name, job: f.job || '戰士', background: '退伍', align: { law: 0, moral: 0 } }, code);
  f.act = (code, text, type = 'action') => { f.t += 60_000; return f.api('POST', f.path + '/turns', { type, text }, code); };
  f.view = async () => (await f.api('GET', f.path)).body.thread;
  f.open = async () => { f.a = await f.player('阿德'); f.path = '/api/threads/' + (await f.api('POST', '/api/threads', { world: 'dnd' }, f.a)).body.thread.id; await f.char(f.a, '鐵砧'); };
  return f;
}
const tick = () => new Promise((r) => setTimeout(r, 20));

test('回合處理中刪團，模型回覆後不會復活', async () => {
  const f = setup(); await f.open();
  const go = f.hold(); await f.act(f.a, '推門'); await tick();
  assert.equal((await f.api('POST', f.path + '/manage', { op: 'delete' }, f.a)).status, 200);
  go(); await f.game.idle();
  assert.equal((await f.api('GET', f.path)).status, 404);
});

test('故事還在寫時不能結團，寫完才可以', async () => {
  const f = setup(); await f.open();
  const go = f.hold(); await f.act(f.a, '推門'); await tick();
  assert.equal((await f.api('POST', f.path + '/manage', { op: 'end' }, f.a)).status, 409);
  go(); await f.game.idle();
  assert.equal((await f.api('POST', f.path + '/manage', { op: 'end' }, f.a)).status, 200);
});

test('伏筆滿十條時，同回合了結一條就收得進新的', async () => {
  const f = setup(); await f.open();
  const ten = [...'甲乙丙丁戊己庚辛壬癸'].map((x) => `第${x}條線索`);
  f.reply = { updates: { hooksAdd: ten } }; await f.act(f.a, '下雨', 'world'); await f.game.idle();
  f.reply = { updates: { hooksDone: [ten[0]], hooksAdd: ['新的線索'] } }; await f.act(f.a, '放晴', 'world'); await f.game.idle();
  assert.ok((await f.view()).state.hooks.some((h) => h.text === '新的線索' && !h.done));
});

test('回合失敗不會抹掉期間加入的角色', async () => {
  const f = setup(); await f.open(); const b = await f.player('小美');
  const go = f.hold(); await f.act(f.a, '推門'); await tick();
  const joined = f.char(b, '白羽'); await tick(); f.fail = true; go(); await joined; await f.game.idle();
  const v = await f.view();
  assert.equal(v.turns.find((t) => t.text === '推門').status, 'failed');
  assert.ok(v.characters.some((c) => c.name === '白羽'));
});

test('生死未定的回合還原前，同玩家不能補創替身，其他玩家照常加入', async () => {
  const f = setup(); await f.open();
  const row = f.sql('SELECT id, data FROM threads')[0];
  const data = JSON.parse(row.data);
  Object.assign(data.characters[0], { status: 'down', hp: 0, death: { ok: 0, fail: 2 } });
  f.sql('UPDATE threads SET data = ? WHERE id = ?', JSON.stringify(data), row.id);
  f.boot();
  f.rng = () => 0;
  const go = gateNarration(f);
  await toNarrating(f, f.a, '求救');
  const mine = await f.char(f.a, '小明');
  assert.equal(mine.status, 409);
  assert.equal(mine.body.error.code, 'death_pending');
  const b = await f.player('小美');
  assert.equal((await f.char(b, '白羽')).status, 200);
  f.fail = true;
  go();
  await f.game.idle();
  const v = await f.view();
  assert.equal(v.turns.find((t) => t.text === '求救').status, 'failed');
  assert.equal(v.characters.some((c) => c.name === '小明'), false);
  assert.ok(v.characters.some((c) => c.name === '白羽'));
});

test('看門狗到 150 秒截止就釋放排隊，不等卡住的模型回來', async () => {
  const f = setup(); await f.open();
  const b = await f.player('小美');
  await f.char(b, '白羽');
  const go = f.hold();
  await f.act(f.a, '第一個人走走');
  await tick();
  f.gate = null; // 只卡住第一則敘事；後續排隊的模型可以正常完成。
  await f.act(b, '第二個人走走');
  f.t += 100_000;
  const during = await f.view();
  assert.equal(during.turns.find((t) => t.text === '第一個人走走').status, 'failed');
  await f.game.idle();
  const released = await f.view();
  assert.equal(released.turns.find((t) => t.text === '第二個人走走').status, 'done');
  go();
  await f.game.idle();
  const after = await f.view();
  assert.equal(after.turns.find((t) => t.text === '第一個人走走').status, 'failed');
});

test('連送兩個行動不會搶走隊友的戰鬥回合', async () => {
  const f = setup(); await f.open(); const b = await f.player('小美'); await f.char(b, '白羽');
  f.reply = { enemies: [{ name: '野狼', hp: 60, ac: 10, attack: { name: '咬', bonus: 0, damage: '1d4' } }] };
  await f.act(f.a, '挑釁野狼'); await f.game.idle(); f.reply = {};
  let v = await f.view(); assert.ok(v.state.combat, '要進入戰鬥');
  const codes = { [v.characters[0].id]: f.a, [v.characters[1].id]: b };
  const cur = () => v.state.combat.order[v.state.combat.idx];
  const now = codes[cur().id];
  const go = f.hold(); const r1 = await f.act(now, '第一擊'); const r2 = await f.act(now, '第二擊');
  assert.deepEqual([r1.status, r2.status], [200, 200]);
  go(); await f.game.idle(); v = await f.view();
  assert.equal(v.turns.find((t) => t.text === '第一擊').status, 'done');
  assert.equal(v.turns.find((t) => t.text === '第二擊').status, 'failed');
  assert.notEqual(codes[cur().id], now, '輪到隊友');
});

// 第一次模型呼叫（判定）放行，卡在第二次（敘事）：此時扣血、扣法術位已結算。
async function toNarrating(f, code, text) {
  await f.act(code, text);
  for (let i = 0; i < 50; i++) { await tick(); if ((await f.view()).turns.find((t) => t.text === text)?.status === 'narrating') return; }
  assert.fail('沒有進到敘事階段');
}
const quick = (f, code, body) => f.api('POST', f.path + '/quick', body, code);
const char = (v, name) => v.characters.find((c) => c.name === name);

function gateNarration(f) {
  let open; const wait = new Promise((r) => { open = r; });
  Object.defineProperty(f, 'gate', { configurable: true, get: () => wait, set: () => {} });
  return () => { Object.defineProperty(f, 'gate', { configurable: true, writable: true, value: null }); open(); };
}

test('回合失敗時，隊友與自己期間的買賣都保留，且不重複', async () => {
  const f = setup(); await f.open(); const b = await f.player('小美'); await f.char(b, '白羽');
  const shop = (await f.api('GET', '/api/worlds')).body.worlds.find((w) => w.key === 'dnd').shop;
  const item = shop.filter((x) => !['hit', 'ac'].includes(x.fx)).sort((x, y) => x.price - y.price)[0];
  const before = await f.view();
  const go = gateNarration(f); await toNarrating(f, f.a, '推門');
  assert.equal((await quick(f, b, { op: 'buy', item: item.name })).status, 200);
  assert.equal((await quick(f, f.a, { op: 'buy', item: item.name })).status, 200);
  f.fail = true; go(); await f.game.idle();
  const v = await f.view();
  assert.equal(v.turns.find((t) => t.text === '推門').status, 'failed');
  const qty = (c) => c.items.filter((x) => x.name === item.name).reduce((n, x) => n + (x.qty ?? x.n ?? x.count ?? 1), 0);
  for (const name of ['白羽', '鐵砧']) {
    assert.equal(char(v, name).gold, char(before, name).gold - item.price, name + '金幣');
    assert.equal(qty(char(v, name)), qty(char(before, name)) + 1, name + '物品');
  }
});

test('回合失敗時，本回合扣的法術位還原', async () => {
  const f = setup(); f.job = '法師'; f.reply = { baseClass: 'wizard' }; await f.open(); f.reply = { kind: 'cast' };
  const before = char(await f.view(), '鐵砧'); assert.ok(before.slots.now > 0);
  const go = gateNarration(f); await toNarrating(f, f.a, '施法');
  assert.equal(char(await f.view(), '鐵砧').slots.now, before.slots.now - 1);
  f.fail = true; go(); await f.game.idle();
  assert.equal(char(await f.view(), '鐵砧').slots.now, before.slots.now);
});

test('敘事中重啟：法術位還原、期間的買賣保留、回合標失敗、還能續玩', async () => {
  const f = setup(); f.job = '法師'; f.reply = { baseClass: 'wizard' }; await f.open(); f.reply = { kind: 'cast' };
  const before = char(await f.view(), '鐵砧');
  const item = (await f.api('GET', '/api/worlds')).body.worlds.find((w) => w.key === 'dnd').shop.filter((x) => !['hit', 'ac'].includes(x.fx)).sort((x, y) => x.price - y.price)[0];
  const go = gateNarration(f); await toNarrating(f, f.a, '施法');
  assert.equal(char(await f.view(), '鐵砧').slots.now, before.slots.now - 1, '重啟前要真的扣了');
  assert.equal((await quick(f, f.a, { op: 'buy', item: item.name })).status, 200);
  f.boot(); go();
  const v = await f.view();
  assert.equal(v.turns.find((t) => t.text === '施法').status, 'failed');
  assert.equal(char(v, '鐵砧').slots.now, before.slots.now);
  assert.equal(char(v, '鐵砧').gold, before.gold - item.price);
  assert.equal(JSON.stringify(v).includes('"undo"'), false);
  await f.act(f.a, '再試一次'); await f.game.idle();
  assert.equal((await f.view()).turns.at(-1).status, 'done');
});

test('期間使用藥水，還原後的結果用同一次擲骰', async () => {
  const f = setup(); await f.open();
  const shop = (await f.api('GET', '/api/worlds')).body.worlds.find((w) => w.key === 'dnd').shop;
  const potion = shop.find((x) => x.fx === 'heal');
  f.reply = { narrative: '他拿到一筆報酬，雨落在石階上，火光晃了一下。'.repeat(14), updates: { self: { gold: 40, hp: -8 } } }; await f.act(f.a, '受傷'); await f.game.idle(); f.reply = {};
  const bought = await quick(f, f.a, { op: 'buy', item: potion.name });
  assert.equal(bought.status, 200);
  const before = char(await f.view(), '鐵砧');
  const go = gateNarration(f); await toNarrating(f, f.a, '推門');
  let n = 0; f.rng = () => [0.1, 0.9, 0.3, 0.7][n++ % 4];
  assert.equal((await quick(f, f.a, { op: 'use', item: potion.name })).status, 200);
  const live = char(await f.view(), '鐵砧');
  f.fail = true; go(); await f.game.idle();
  const after = char(await f.view(), '鐵砧');
  assert.equal(after.hp, live.hp);
  assert.deepEqual(after.items, live.items);
  assert.notDeepEqual(after.items, before.items);
});

test('花掉被取消回合才賺到的錢，那筆購買失效並告知玩家', async () => {
  const f = setup(); await f.open();
  const item = (await f.api('GET', '/api/worlds')).body.worlds.find((w) => w.key === 'dnd').shop.filter((x) => !['hit', 'ac'].includes(x.fx)).sort((x, y) => x.price - y.price)[0];
  for (let i = 0; i < 200 && char(await f.view(), '鐵砧').gold >= item.price; i++) await quick(f, f.a, { op: 'buy', item: item.name });
  f.reply = { enemies: [{ name: '小鼠', hp: 1, ac: 1, attack: { name: '咬', bonus: 0, damage: '1d4' } }] };
  await f.act(f.a, '挑釁'); await f.game.idle();
  f.reply = { kind: 'attack', target: '小鼠' };
  const before = char(await f.view(), '鐵砧');
  const go = gateNarration(f); await toNarrating(f, f.a, '攻擊小鼠');
  assert.ok(char(await f.view(), '鐵砧').gold >= item.price, '勝利要給足金幣');
  assert.equal((await quick(f, f.a, { op: 'buy', item: item.name })).status, 200);
  f.fail = true; go(); await f.game.idle();
  const v = await f.view();
  assert.equal(char(v, '鐵砧').gold, before.gold);
  assert.deepEqual(char(v, '鐵砧').items, before.items);
  assert.ok(v.state.combat, '戰鬥要還原');
  assert.ok(v.turns.some((t) => t.notices?.some((n) => n.text.includes('購買') && n.text.includes('失效'))));
});

test('等待時用藥補回剛扣的法術位，回合取消後物品退回並告知', async () => {
  const f = setup(); f.job = '法師'; f.reply = { baseClass: 'wizard' }; await f.open();
  const item = (await f.api('GET', '/api/worlds')).body.worlds.find((w) => w.key === 'dnd').shop.find((x) => x.fx === 'slot');
  f.reply = { updates: { self: { gold: 50 } } };
  for (let i = 0; i < 9 && char(await f.view(), '鐵砧').gold < item.price; i++) { await f.act(f.a, '找錢'); await f.game.idle(); }
  assert.equal((await quick(f, f.a, { op: 'buy', item: item.name })).status, 200);
  f.reply = { kind: 'cast' }; const before = char(await f.view(), '鐵砧');
  assert.equal(before.slots.now, before.slots.max);
  const go = gateNarration(f); await toNarrating(f, f.a, '施法');
  assert.equal((await quick(f, f.a, { op: 'use', item: item.name })).status, 200);
  assert.equal(char(await f.view(), '鐵砧').slots.now, before.slots.max);
  f.fail = true; go(); await f.game.idle();
  const v = await f.view();
  assert.equal(char(v, '鐵砧').slots.now, before.slots.now);
  assert.deepEqual(char(v, '鐵砧').items, before.items);
  assert.ok(v.turns.some((t) => t.notices?.some((n) => n.text.includes('使用物品') && n.text.includes('失效'))));
});
