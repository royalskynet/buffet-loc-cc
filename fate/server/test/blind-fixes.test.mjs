import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createGame, isAttackText } from '../src/game.js';
import { toTW } from '../vendor/opencc.mjs';

function fixture(random = () => 0.6) {
  let t = 1_800_000_000_000;
  let reply = {};
  const calls = [];
  const db = new DatabaseSync(':memory:');
  const sql = (q, ...p) => { const s = db.prepare(q); return s.columns().length ? s.all(...p) : (s.run(...p), []); };
  const fetch = async (_url, init) => {
    calls.push(init.body);
    const data = {
      kind: 'check', skill: 'persuasion', dc: 12, level: 'regular', adv: 'none', reason: '測試', enemies: [],
      baseClass: 'paladin', verdict: 'accept', narrative: '雨落在石階上，火光晃了一下。'.repeat(14), updates: {}, ...reply,
    };
    await new Promise((r) => setTimeout(r, 2));
    return Response.json({ model: 'fake/x', choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(data) } }] });
  };
  const f = { calls, sql, set: (r) => { reply = r; } };
  f.boot = () => { f.game = createGame({ sql, fetch, now: () => t, rng: random, adminCode: 'ADMINADMIN' }); };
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
  };
  f.char = (name = '鐵砧') => f.api('POST', f.path + '/characters', { name, job: '聖騎士', background: '失去教團', align: { law: 1, moral: 1 } }, f.p.code);
  f.turn = async (text, type = 'action') => {
    t += 120_000;
    const r = await f.api('POST', f.path + '/turns', { type, text }, f.p.code);
    await f.game.idle();
    return r;
  };
  f.view = async () => (await f.api('GET', f.path, null, f.p.code)).body.thread;
  f.edit = (fn) => {
    const row = f.sql('SELECT id, data FROM threads')[0];
    const data = JSON.parse(row.data);
    fn(data);
    f.sql('UPDATE threads SET data = ? WHERE id = ?', JSON.stringify(data), row.id);
    f.boot();
  };
  f.boot();
  return f;
}

const mercenary = { enemies: [{ name: '傭兵', hp: 40, ac: 8, attack: { name: '刀', bonus: 0, damage: '1d4' } }] };

test('戰鬥中明確攻擊文字改以 attack 結算，保守句式不改', async () => {
  for (const x of ['再用縫合針刺他的左手', '揮劍砍向哥布林', '朝傭兵開槍', '一拳揍在他臉上']) assert.equal(isAttackText(x), true, x);
  for (const x of ['刺探守衛的口風', '打量四周', '向酒保打聽消息', '躲開他的攻擊', '不攻擊，先談談', '假裝要刺他', '你為什麼攻擊我？', '砍斷繩索', '阻止他攻擊村民', '我用力砸旁邊的木桌']) assert.equal(isAttackText(x), false, x);

  for (const kind of ['check', 'free', 'save']) {
    const f = fixture();
    await f.open();
    await f.char();
    f.set({ ...mercenary, kind, skill: 'stealth' });
    await f.turn('用戰鎚砸傭兵的左手');
    const view = await f.view();
    const own = view.turns.at(-1).rolls.filter((r) => r.actor === '鐵砧');
    assert.equal(own.length, 1, kind);
    assert.equal(own[0].kind, 'attack', kind);
    assert.equal(view.state.combat.foes[0].hp, 40 - (own[0].damage || 0), kind);
    assert.ok((own[0].damage || 0) > 0, kind);
  }

  const objectCase = fixture();
  await objectCase.open();
  await objectCase.char();
  objectCase.set({ ...mercenary, kind: 'check', skill: 'stealth' });
  await objectCase.turn('我用力砸旁邊的木桌');
  const objectView = await objectCase.view();
  const objectRolls = objectView.turns.at(-1).rolls.filter((r) => r.actor === '鐵砧');
  assert.equal(objectRolls.some((r) => r.kind === 'attack'), false);
  assert.equal(objectView.state.combat.foes[0].hp, 40);
});

test('格式範例文字被照抄時一律當成沒填', async () => {
  const f = fixture();
  await f.open();
  await f.char();
  const before = await f.view();
  f.set({
    memo: '這回合改變了什麼，40字內一句',
    next: ['動詞開頭的具體下一步，24字內', '再給第二個手段不同的下一步', '再給第三個扣住現場人或物的下一步'],
    enemies: [{ name: '敵人', hp: 9, ac: 9 }],
    updates: {
      location: '地點', time: '時間',
      npcs: [{ name: 'NPC', attitude: 1, note: '備註' }],
      hooksAdd: ['線索', '已完成線索'],
      factions: [{ name: '陣營', delta: 1 }],
      self: { addItem: '一件20字內物品', align: { law: -1, moral: -1, reason: '原因' } },
    },
  });
  await f.turn('推開門');
  const view = await f.view();
  for (const bad of ['一件20字內物品', '動詞開頭的具體下一步，24字內', '再給第二個手段不同的下一步', '這回合改變了什麼，40字內一句', '已完成線索']) {
    assert.equal(JSON.stringify(view).includes(bad), false, bad);
  }
  assert.equal(view.state.location, before.state.location);
  assert.equal(view.state.time, before.state.time);
  assert.equal(view.state.npcs.some((x) => x.name === 'NPC'), false);
  assert.equal(view.state.factions.some((x) => x.name === '陣營'), false);
  assert.equal(view.state.hooks.some((x) => x.text === '線索'), false);
  assert.equal(view.alignLog.some((x) => x.reason === '原因'), false);
  assert.equal((view.state.combat?.foes || []).some((x) => x.name === '敵人'), false);

  f.set({ updates: { self: { addItem: '銅鑰匙' } } });
  await f.turn('撿起鑰匙');
  assert.ok((await f.view()).characters[0].items.some((x) => x.name === '銅鑰匙'));
});

test('toTW 保留正確的干、丑、吁寫法', () => {
  for (const word of ['干擾', '干預', '丑時', '吁氣', '乾淨', '幹活', '樹幹', '餅乾', '呼籲', '醜陋']) assert.equal(toTW(word), word);
  assert.equal(toTW('干扰信号，饼干很干净，树干'), '干擾訊號，餅乾很乾淨，樹幹');
  assert.equal(toTW('呼吁气候行动'), '呼籲氣候行動');
  assert.equal(toTW('呼籲氣候行動'), '呼籲氣候行動');
});

test('使用物品寫出實際數值變化，沒有變化就明說', async () => {
  const f = fixture();
  await f.open();
  await f.char();
  f.edit((d) => {
    d.characters[0].hp = 1;
    d.characters[0].items = [{ name: '甲藥', qty: 2, fx: 'heal' }, { name: '石頭', qty: 1 }];
  });
  let res = await f.api('POST', f.path + '/quick', { op: 'use', item: '甲藥' }, f.p.code);
  assert.equal(res.status, 200);
  let view = await f.view();
  const hp = view.characters[0].hp;
  const notices = JSON.stringify(view.turns.at(-1).notices);
  assert.ok(hp > 1);
  assert.ok(notices.includes(String(hp - 1)) && notices.includes('HP') && notices.includes(`1 → ${hp}`), notices);

  res = await f.api('POST', f.path + '/quick', { op: 'use', item: '石頭' }, f.p.code);
  assert.equal(res.status, 200);
  view = await f.view();
  assert.ok(JSON.stringify(view.turns.at(-1)).includes('沒有產生效果'));
});

test('結局回顧引用完整行動並整理指令、近況與存活敵人', async () => {
  const f = fixture();
  await f.open();
  await f.char();
  const long = '說服守衛放行，並且把我在雨夜裡聽見的三聲鐘響、銀懷錶的來歷與教團的暗號全都告訴他，直到他點頭';
  f.set({ memo: '守衛終於點頭' });
  await f.turn(long);
  f.set({ verdict: 'partial', reason: '只停了一半', memo: '半座城陷入黑暗' });
  await f.turn('全城突然大停電', 'world');
  f.set({ verdict: 'reject', memo: '劍影散去' });
  await f.turn('給我一把神劍', 'world');
  f.set({ ...mercenary, kind: 'free' });
  await f.turn('看著傭兵走近');
  const callCount = f.calls.length;
  f.edit((d) => { d.status = 'ended'; d.state.hooks = []; });
  const epilogue = (await f.view()).epilogue;
  const text = epilogue.lines.join('\n');
  assert.ok(text.includes(long), text);
  assert.equal(text.includes('差距'), false, text);
  assert.match(text, /門檻/, text);
  assert.ok(text.includes('全城突然大停電') && text.includes('部分發生') && !text.includes('給我一把神劍'), text);
  assert.ok(text.includes('半座城陷入黑暗'), text);
  assert.match(text, /傭兵[^\n]*40/, text);
  assert.doesNotMatch(text, /伏筆：無/, text);
  assert.equal(f.calls.length, callCount);
});

test('d100 結局回顧的成功方向是低於門檻', async () => {
  const f = fixture(() => 0.01);
  await f.open('coc');
  await f.api('POST', f.path + '/characters', { name: 'C', job: '私家偵探', background: 'B', align: { law: 1, moral: 1 } }, f.p.code);
  f.set({ kind: 'check', skill: 'library', dc: 12, memo: '查到線索' });
  await f.turn('翻查圖書館的舊報紙');
  await f.api('POST', f.path + '/manage', { op: 'end' }, f.p.code);
  const view = await f.view();
  const roll = view.turns.find((x) => x.type === 'action')?.rolls?.[0];
  assert.equal(roll?.die, 'd100');
  assert.equal(roll.success, true);
  const text = view.epilogue.lines.join('\n');
  assert.ok(text.includes(`低於門檻 ${roll.dc - roll.used} 點`), text);
  assert.equal(text.includes('超過門檻'), false, text);
});

test('攻擊備援判斷：否定、名詞、閃避、物件都不算', () => {
  for (const x of ['敲門', '敲了敲隔板', '聽見刺耳的聲音，摀住耳朵', '看他手臂上的刺青', '觀察他的攻擊模式', '等他攻擊時從側面溜走', '趁他開槍的空檔衝向出口', '避開他的攻擊', '我不想攻擊他', '停止攻擊並舉起雙手', '掏出手術刀威脅要刺他', '用身體擋住砍向隊友的刀', '拔出刺進肩膀的針', '舉盾防禦攻擊', '用刀割下布條包紮', '打他的電話', '用椅子砸窗戶']) assert.equal(isAttackText(x), false, x);
  for (const x of ['用槍托敲他的頭', '我一刀刺進他義臂的接縫，讓他整條手臂報廢', '踢他的膝蓋', '用拳頭打他', '躲到桌子後面，朝他開槍', '用椅子砸他', '毫不猶豫砍他一刀', '打開保險，朝他開槍']) assert.equal(isAttackText(x), true, x);
});

test('字面抓不到時，以模型的 strike 為準；沒有戰鬥時不套用', async () => {
  const f = fixture();
  await f.open(); await f.char();
  f.set({ kind: 'check', strike: true });
  await f.turn('掐住傭兵的脖子不放');
  assert.equal((await f.view()).turns.at(-1).rolls[0].kind, 'check');
  f.set({ ...mercenary, kind: 'check', strike: true });
  await f.turn('掐住傭兵的脖子不放');
  const v = await f.view();
  const mine = v.turns.at(-1).rolls.find((r) => r.actor === '鐵砧');
  assert.equal(mine.kind, 'attack');
  assert.equal(v.state.combat.foes[0].hp, 40 - mine.damage);
});
