import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createGame } from '../src/game.js';
import { makeGM } from '../src/gm.js';
import { WORLDS } from '../src/worlds.js';
import { toTW } from '../vendor/opencc.mjs';

function makeSql() {
  const db = new DatabaseSync(':memory:');
  return (query, ...params) => {
    const stmt = db.prepare(query);
    return stmt.columns().length ? stmt.all(...params) : (stmt.run(...params), []);
  };
}

function narrative(n = 190) {
  const unit = '雨落在石階上，火光晃了一下。';
  return unit.repeat(Math.ceil(n / unit.length)).slice(0, n - 1) + '。';
}

function fixture() {
  let t = 1_800_000_000_000;
  let fail = false;
  let reply = null;
  const calls = [];
  const fetchFake = async (_url, init) => {
    calls.push(JSON.parse(init.body));
    if (fail) return Response.json({ error: 'x' }, { status: 429 });
    const data = typeof reply === 'function' ? reply(calls.length) : reply;
    return Response.json({
      model: 'fake/test-free',
      choices: [{ finish_reason: 'stop', message: { content: '說明\n```json\n' + JSON.stringify(data) + '\n```' } }],
    });
  };
  const game = createGame({ sql: makeSql(), fetch: fetchFake, now: () => t, rng: () => 0.6, adminCode: 'ADMINADMIN' });
  const api = async (method, path, body, code) => {
    const res = await game.handle(new Request('http://test' + path, {
      method,
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': '127.0.0.2', ...(code ? { 'x-player': code } : {}) },
      body: body == null ? undefined : JSON.stringify(body),
    }));
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  const answer = (extra = {}) => ({
    kind: 'check', skill: 'persuasion', dc: 12, level: 'regular', adv: 'none', reason: '測試', enemies: [],
    baseClass: 'paladin', attrOrder: ['str', 'cha'], attrs: {}, skills: [], gear: [], features: [], weapon: '戰鎚',
    verdict: 'accept', narrative: narrative(), updates: {}, ...extra,
  });
  return { game, api, calls, answer, setFail: (v) => { fail = v; }, setReply: (v) => { reply = v; }, mins: (n) => { t += n * 60_000; } };
}

test('HTTP 建玩家、開團、創角與行動可完成', async () => {
  const f = fixture();
  const p = (await f.api('POST', '/api/player', { name: '阿德' })).body.player;
  assert.match(p.code, /^[A-Z0-9]{10}$/);
  const opened = await f.api('POST', '/api/threads', { world: 'dnd', title: '雨夜' }, p.code);
  assert.equal(opened.status, 200);
  const path = '/api/threads/' + opened.body.thread.id;
  f.setReply(f.answer());
  const made = await f.api('POST', path + '/characters', { name: '鐵砧', job: '聖騎士', background: '失去教團', race: '矮人', align: { law: 1, moral: 1 } }, p.code);
  assert.equal(made.status, 200);
  assert.equal(made.body.thread.mine.characterId, made.body.thread.characters[0].id);
  f.mins(2);
  const sent = await f.api('POST', path + '/turns', { type: 'action', text: '說服守衛' }, p.code);
  assert.equal(sent.status, 200);
  assert.ok(['judging', 'narrating'].includes(sent.body.thread.turns.at(-1).status));
  await f.game.idle();
  const view = (await f.api('GET', path, null, p.code)).body.thread;
  const turn = view.turns.at(-1);
  assert.equal(turn.status, 'done');
  assert.equal(turn.engine, 'fake/test-free');
  assert.equal(turn.rolls[0].kind, 'check');
  assert.ok(turn.narrative.replace(/\s/g, '').length >= 150);
  assert.equal(JSON.stringify(view).includes(p.code), false);
});

test('模型失敗還原數值且不扣節流；快速長休不呼叫模型', async () => {
  const f = fixture();
  const p = (await f.api('POST', '/api/player', { name: '阿德' })).body.player;
  const opened = await f.api('POST', '/api/threads', { world: 'dnd', title: '雨夜' }, p.code);
  const path = '/api/threads/' + opened.body.thread.id;
  f.setReply(f.answer());
  await f.api('POST', path + '/characters', { name: '鐵砧', job: '聖騎士', background: '失去教團', align: { law: 1, moral: 1 } }, p.code);
  f.mins(2);
  const before = (await f.api('GET', path, null, p.code)).body.thread;
  const beforeChar = JSON.stringify(before.characters[0]);
  f.setFail(true);
  await f.api('POST', path + '/turns', { type: 'action', text: '祈禱' }, p.code);
  await f.game.idle();
  f.setFail(false);
  let view = (await f.api('GET', path, null, p.code)).body.thread;
  assert.equal(view.turns.at(-1).status, 'failed');
  assert.equal(JSON.stringify(view.characters[0]), beforeChar);
  assert.equal(view.limits.minute, 3);

  f.mins(2);
  const calls = f.calls.length;
  const rested = await f.api('POST', path + '/quick', { op: 'long' }, p.code);
  assert.equal(rested.status, 200);
  assert.equal(f.calls.length, calls);
  assert.equal(rested.body.thread.characters[0].hp, rested.body.thread.characters[0].maxHp);
});

test('權限、世界指令忽略角色更新與結團唯讀', async () => {
  const f = fixture();
  const a = (await f.api('POST', '/api/player', { name: '阿德' })).body.player;
  const b = (await f.api('POST', '/api/player', { name: '小美' })).body.player;
  const opened = await f.api('POST', '/api/threads', { world: 'dnd', open: true }, a.code);
  const path = '/api/threads/' + opened.body.thread.id;
  f.setReply(f.answer({ updates: { self: { gold: 25, addItem: '神劍' }, location: '橋上' } }));
  const world = await f.api('POST', path + '/turns', { type: 'world', text: '給我神器' }, b.code);
  assert.equal(world.status, 200);
  await f.game.idle();
  let view = (await f.api('GET', path, null, b.code)).body.thread;
  assert.equal(view.state.location, '橋上');
  assert.equal(view.characters.length, 0);

  assert.equal((await f.api('POST', path + '/manage', { op: 'end' }, b.code)).status, 403);
  assert.equal((await f.api('POST', path + '/manage', { op: 'end' }, a.code)).status, 200);
  const blocked = await f.api('POST', path + '/turns', { type: 'world', text: '再變' }, b.code);
  assert.equal(blocked.body.error.code, 'ended');
});

test('同時創角只跑第一次，第二個回 409 且不扣節流', async () => {
  const f = fixture();
  const p = (await f.api('POST', '/api/player', { name: '阿德' })).body.player;
  const opened = await f.api('POST', '/api/threads', { world: 'dnd', title: '雨夜' }, p.code);
  const path = '/api/threads/' + opened.body.thread.id;
  f.setReply(f.answer());
  const input = { name: '鐵砧', job: '聖騎士', background: '失去教團', align: { law: 1, moral: 1 } };
  const results = await Promise.all([
    f.api('POST', path + '/characters', input, p.code),
    f.api('POST', path + '/characters', input, p.code),
  ]);
  assert.deepEqual(results.map((x) => x.status).sort(), [200, 409]);
  const view = (await f.api('GET', path, null, p.code)).body.thread;
  assert.equal(view.characters.length, 1);
  assert.equal(f.calls.length, 1);
  assert.equal(view.limits.minute, 2);
});

test('已了伏筆先被新伏筆擠掉，未了滿十條則不收', async () => {
  const f = fixture();
  const p = (await f.api('POST', '/api/player', { name: '阿德' })).body.player;
  const opened = await f.api('POST', '/api/threads', { world: 'dnd', title: '雨夜' }, p.code);
  const path = '/api/threads/' + opened.body.thread.id;
  const ten = [...'甲乙丙丁戊己庚辛壬癸'].map((x) => `第${x}條線索`);
  const worldTurn = async (text) => {
    f.mins(2);
    const res = await f.api('POST', path + '/turns', { type: 'world', text }, p.code);
    assert.equal(res.status, 200);
    await f.game.idle();
  };

  f.setReply(f.answer({ updates: { hooksAdd: ten } }));
  await worldTurn('下雨');
  f.setReply(f.answer({ updates: { hooksAdd: ['多出來的線索'] } }));
  await worldTurn('颳風');
  let hooks = (await f.api('GET', path, null, p.code)).body.thread.state.hooks;
  assert.equal(hooks.length, 10);
  assert.ok(ten.every((x) => hooks.some((h) => h.text === x)));

  f.setReply(f.answer({ updates: { hooksDone: ten } }));
  await worldTurn('放晴');
  f.setReply(f.answer({ updates: { hooksAdd: ['全新的線索'] } }));
  await worldTurn('起霧');
  hooks = (await f.api('GET', path, null, p.code)).body.thread.state.hooks;
  assert.equal(hooks.length, 10);
  assert.ok(hooks.some((h) => h.text === '全新的線索' && !h.done));
  assert.equal(hooks.some((h) => h.text === '第甲條線索'), false);
});

test('自我更新只在實際改變時寫通知', async () => {
  const f = fixture();
  const p = (await f.api('POST', '/api/player', { name: '阿德' })).body.player;
  const opened = await f.api('POST', '/api/threads', { world: 'dnd', title: '雨夜' }, p.code);
  const path = '/api/threads/' + opened.body.thread.id;
  f.setReply(f.answer());
  await f.api('POST', path + '/characters', { name: '鐵砧', job: '聖騎士', background: '失去教團', align: { law: 1, moral: 1 } }, p.code);

  f.mins(2);
  f.setReply(f.answer({ updates: { self: { addItem: '銅鑰匙', gold: -5, conditionsAdd: ['中毒'], inspiration: 1 } } }));
  await f.api('POST', path + '/turns', { type: 'action', text: '翻找抽屜' }, p.code);
  await f.game.idle();
  const notices = (await f.api('GET', path, null, p.code)).body.thread.turns.at(-1).notices;
  const textAll = notices.map((x) => x.text).join('｜');
  assert.ok(textAll.includes('銅鑰匙'));
  assert.match(textAll, /失去 5 金幣/);
  assert.ok(textAll.includes('中毒'));
  assert.match(textAll, /得到 1 點靈感/);
  assert.equal(notices.find((x) => x.text.includes('銅鑰匙'))?.kind, 'gain');
  assert.equal(notices.find((x) => x.text.includes('金幣'))?.kind, 'warn');
  assert.equal(notices.find((x) => x.text.includes('中毒'))?.kind, 'warn');

  f.mins(2);
  f.setReply(f.answer({ updates: { self: { removeItem: '不存在的劍', gold: 0, conditionsAdd: ['中毒'], inspiration: 0 } } }));
  await f.api('POST', path + '/turns', { type: 'action', text: '等一下' }, p.code);
  await f.game.idle();
  const next = (await f.api('GET', path, null, p.code)).body.thread.turns.at(-1).notices;
  assert.deepEqual(next.map((x) => x.text), ['鐵砧獲得 15 點經驗。']);
});

async function endedView(reply) {
  const f = fixture();
  const p = (await f.api('POST', '/api/player', { name: '阿德' })).body.player;
  const opened = await f.api('POST', '/api/threads', { world: 'dnd' }, p.code);
  const path = '/api/threads/' + opened.body.thread.id;
  f.setReply(f.answer());
  await f.api('POST', path + '/turns', { type: 'world', text: '下起紅雨' }, p.code);
  await f.game.idle();
  const before = f.calls.length;
  f.setReply((n) => reply(n - before));
  assert.equal((await f.api('POST', path + '/manage', { op: 'end' }, p.code)).status, 200);
  await f.game.idle();
  const view = (await f.api('GET', path, null, p.code)).body.thread;
  return { view, ending: view.turns.find((x) => x.type === 'ending'), calls: f.calls.slice(before) };
}

test('收尾故事太短就換模型重寫，伺服器不補字', async () => {
  const good = narrative(260);
  const { ending, calls } = await endedView((n) => ({ narrative: n === 1 ? '太短了。' : good }));
  assert.equal(ending.status, 'done');
  assert.equal(ending.narrative, good);
  assert.equal(calls.length, 2);
});

test('收尾故事一直太短就不顯示，團仍結束並有回顧', async () => {
  const { view, ending } = await endedView(() => ({ narrative: '太短了。' }));
  assert.equal(ending, undefined);
  assert.equal(view.status, 'ended');
  assert.ok(view.epilogue);
});

test('收尾故事不得和委託結果相反', async () => {
  const base = narrative(230);
  for (const [status, wrong, right] of [
    ['open', '委託圓滿完成。', '委託沒有完成。'],
    ['done', '委託最後失敗了。', '委託順利完成。'],
  ]) {
    let n = 0;
    const gm = makeGM({ now: Date.now, fetch: async () => Response.json({
      model: 'fake', choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ narrative: base + (++n === 1 ? wrong : right) }) } }],
    }) });
    const out = await gm.writeEnding({ world: WORLDS.dnd, thread: { id: 't', characters: [], turns: [], state: {
      npcs: [], hooks: [], log: [], quest: { goal: '查出井水變紅的原因', consequence: '全村遷走', endings: '', truth: [], stages: [], stage: 0, status },
    } } });
    assert.ok(out.data.narrative.endsWith(right), status);
    assert.equal(n, 2);
  }
});

test('常用的「了」不會被轉成「瞭」', () => {
  for (const x of ['為了解決問題', '學會了如何生存', '他做了解釋', '瞭如指掌', '上游的鐵礦', '牆角發霉', '跳上遊覽車']) assert.equal(toTW(x), x);
});
