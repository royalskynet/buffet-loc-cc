import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createGame } from '../src/game.js';

function setup() {
  const db = new DatabaseSync(':memory:');
  const sql = (q, ...p) => { const s = db.prepare(q); return s.columns().length ? s.all(...p) : (s.run(...p), []); };
  const f = { t: 1_800_000_000_000, reply: {}, gate: null, fail: false, calls: 0 };
  const fetch = async () => {
    f.calls++;
    const reply = f.reply;
    if (f.gate) await f.gate;
    if (f.fail) return new Response('x', { status: 500 });
    const data = { kind: 'check', skill: 'persuasion', dc: 5, level: 'regular', adv: 'none', reason: '測試', enemies: [], baseClass: 'fighter', verdict: 'accept', narrative: '雨落在石階上，火光晃了一下。'.repeat(14), updates: {}, ...reply };
    return Response.json({ model: 'fake/x', choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(data) } }] });
  };
  f.game = createGame({ sql, fetch, now: () => f.t, rng: () => 0.6, adminCode: '' });
  f.api = async (m, p, b, code) => {
    const r = await f.game.handle(new Request('http://t' + p, { method: m, headers: { 'content-type': 'application/json', 'cf-connecting-ip': '127.0.0.1', ...(code ? { 'x-player': code } : {}) }, body: b ? JSON.stringify(b) : undefined }));
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  f.player = async (name) => (await f.api('POST', '/api/player', { name })).body.player.code;
  f.hold = () => { let open; f.gate = new Promise((r) => { open = r; }); return () => { f.gate = null; open(); }; };
  f.char = (code, name) => f.api('POST', f.path + '/characters', { name, job: '戰士', background: '退伍', align: { law: 0, moral: 0 } }, code);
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
