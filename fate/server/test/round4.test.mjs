import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createGame, contradictsAttack, horrorLevel, isRiskyText } from '../src/game.js';
import { factLines, failLead, ignoresAction, strayEnglish, validateQuestData } from '../src/gm.js';

test('大事字詞不誤抓日常動作與不想做的事', () => {
  for (const s of ['解除誤會', '談判桌上放著什麼', '拆掉信封', '我不想衝進火場', '我不敢逃離這裡']) assert.equal(isRiskyText(s), false, s);
  for (const s of ['解除炸彈', '跟船長談判借船', '拆掉炸彈的引線', '衝進火場救人', '不顧一切衝進火場']) assert.equal(isRiskyText(s), true, s);
});

test('看圖鑑或雕像不算親眼看到恐怖', () => {
  for (const s of ['看怪物圖鑑', '檢查屍體的照片', '看著怪物雕像']) assert.equal(horrorLevel(s), 'none', s);
  assert.equal(horrorLevel('翻找屍體的口袋'), 'minor');
  assert.equal(horrorLevel('看著怪物雕像，再看向門口的怪物'), 'major');
});

const story = '雨落在石階上，火光晃了一下。'.repeat(14);
const pad = '碼頭的木板在腳下吱呀作響，遠處的燈忽明忽暗。盲婆把花籃往懷裡收了收，什麼也沒有說。海面浮著一層油光，舢舨互相碰撞。有人在倉庫後面咳了兩聲，隨即安靜下來。潮水一寸一寸爬上石階，帶著腥味與鏽味。鐘樓的指針停在原地，像是忘了時間。';
const PROOF = '火光晃了一下';
const GEN = {
  truth: ['磨坊主人阿土把祖傳的風鈴埋在井底，因為他怕鈴聲引來山上的回音獸，這件事他從來沒有告訴任何人。', '回音獸其實早已離開，井裡的怪聲是地下水沖過風鈴造成的，沒有人受傷，也沒有人存心作惡，只是一場誤會。'],
  giver: '賣豆腐的阿桃', problem: '井裡每天半夜都有人在哭，村裡的孩子嚇得不敢睡覺，已經有三戶人家連夜搬走了。明天村長就要把井封起來，那是全村唯一的水源啊。求你們今晚下去看一看，到底是什麼東西在哭。', goal: '查出井裡的哭聲', deadline: '明天天亮前', consequence: '水井會被封死，全村沒有水喝。', location: '豆腐攤前',
  npcs: [{ name: '賣豆腐的阿桃', note: '眼睛哭腫了' }, { name: '阿土', note: '不敢靠近井邊' }, { name: '村長', note: '急著封井' }],
  stages: [{ goal: '找出哭聲從哪裡來', done: '玩家得知聲音來自井底的金屬物', clues: ['哭聲只在水位上升時出現', '井壁有新的繩索磨痕', '聲音帶著金屬的顫音'] }, { goal: '讓村民願意留下水井', done: '村民看見真正的聲音來源', clues: ['風鈴上刻著磨坊的記號', '取出風鈴後哭聲就停', '孩子認得那個鈴聲'] }],
  starts: ['趴在井邊仔細聽', '問阿土為什麼躲著井', '看看井壁的痕跡'], endings: '成功則水井保住；失敗則全村遷走。',
};

function fixture(rnd = 0.6) {
  let t = 1_800_000_000_000;
  let reply = {};
  const calls = [];
  const db = new DatabaseSync(':memory:');
  const sql = (q, ...p) => { const s = db.prepare(q); return s.columns().length ? s.all(...p) : (s.run(...p), []); };
  const fetch = async (_u, i) => {
    calls.push(i.body);
    const data = { kind: 'check', skill: 'persuasion', dc: 12, level: 'regular', adv: 'none', reason: '測試', enemies: [], baseClass: 'paladin', verdict: 'accept', narrative: story, updates: {}, ...GEN, ...reply };
    await new Promise((r) => setTimeout(r, 2));
    return Response.json({ model: 'fake/x', choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(data) } }] });
  };
  const f = {
    rnd, calls, sql,
    tick: (ms) => { t += ms; },
    set: (r) => { reply = r; },
    boot: () => { f.game = createGame({ sql, fetch, now: () => t, rng: () => f.rnd, adminCode: 'ADMINADMIN' }); },
    api: async (m, p, b, code) => {
      const r = await f.game.handle(new Request('http://t' + p, { method: m, headers: { 'content-type': 'application/json', 'cf-connecting-ip': '127.0.0.2', ...(code ? { 'x-player': code } : {}) }, body: b == null ? undefined : JSON.stringify(b) }));
      return { status: r.status, body: await r.json().catch(() => null) };
    },
    open: async (world = 'dnd') => {
      f.p = (await f.api('POST', '/api/player', { name: '阿德' })).body.player;
      const o = await f.api('POST', '/api/threads', { world }, f.p.code);
      f.path = '/api/threads/' + o.body.thread.id;
      await f.game.idle();
      return f.view();
    },
    char: (name = '阿哲') => f.api('POST', f.path + '/characters', { name, job: '聖騎士', background: '流浪', align: { law: 1, moral: 1 } }, f.p.code),
    act: async (text) => { t += 120_000; const r = await f.api('POST', f.path + '/turns', { type: 'action', text }, f.p.code); await f.game.idle(); return r; },
    view: async () => (await f.api('GET', f.path, null, f.p.code)).body.thread,
    edit: (fn) => {
      const row = f.sql('SELECT id, data FROM threads')[0];
      const d = JSON.parse(row.data);
      fn(d);
      f.sql('UPDATE threads SET data = ? WHERE id = ?', JSON.stringify(d), row.id);
      f.boot();
    },
  };
  f.boot();
  return f;
}

async function start(world = 'dnd') {
  const f = fixture();
  await f.open(world);
  await f.char();
  return f;
}
const last = async (f) => (await f.view()).turns.at(-1);
const items = async (f) => (await f.view()).characters.find((c) => c.name === '阿哲').items.map((x) => x.name);
const chr = (d) => d.characters.find((c) => c.name === '阿哲');

test('敘事沒寫到行動或夾英文會退件，重問一次後收下', async () => {
  assert.equal(ignoresAction('把紙燈籠用力砸在石板地上摔碎', pad), true);
  assert.equal(ignoresAction('把紙燈籠用力砸在石板地上摔碎', '紙燈籠砸在地上，火苗滅了。' + pad), false);
  assert.equal(ignoresAction('看看四周', pad), false);
  assert.equal(strayEnglish('她 clutching sleeve 不放', []), true);
  assert.equal(strayEnglish('他打開 terminal 看', ['我打開 terminal']), false);
  assert.equal(strayEnglish('AI 主持的 NPC 點頭', []), false);
  const f = await start();
  f.set({ kind: 'free', narrative: pad });
  const n = f.calls.length;
  await f.act('把紙燈籠用力砸在石板地上摔碎');
  assert.equal(f.calls.length - n, 3);
  assert.equal((await last(f)).status, 'done');
});

test('攻擊結果寫反可逐次認出', () => {
  const rolls = [{ kind: 'attack', actor: '阿哲', target: '乘客', success: true, damage: 3 }, { kind: 'attack', actor: '乘客', target: '阿哲', success: false }];
  assert.equal(contradictsAttack('阿哲把針尖刺向乘客。針尖只劃過褲管。', rolls), true);
  assert.equal(contradictsAttack('針尖刺進手臂。乘客撲來，阿哲側身一閃。', rolls), false);
  assert.equal(contradictsAttack('阿哲揮棍，卻沒打中。', rolls.slice(0, 1)), true);
  assert.equal(contradictsAttack('他側身一閃。', []), false);
});

test('任務要兩個行動且 proof 引用本回合故事才推進', async () => {
  const f = await start();
  const stage = async () => (await f.view()).quest?.stage;
  const set = (o = {}) => f.set({ kind: 'free', quest: { stageDone: true, proof: PROOF, ...o } });
  set(); await f.act('趴著聽'); assert.equal(await stage(), 1);
  set({ proof: '' }); await f.act('再聽'); assert.equal(await stage(), 1);
  set({ proof: '井底撈出一只風鈴' }); await f.act('撈撈看'); assert.equal(await stage(), 1);
  set(); await f.act('看井壁'); assert.equal(await stage(), 2);
  assert.equal(/stageActs|"proof"|"spent"/.test(JSON.stringify(await f.view())), false);
  assert.ok(f.calls.some((body) => body.includes('proof')));
});

test('模型在 150 秒截止時回來，成功結果不寫回', async () => {
  const f = await start();
  const push = f.calls.push.bind(f.calls);
  let n = 0;
  f.calls.push = (...args) => {
    if (++n === 2) f.tick(150_000);
    return push(...args);
  };
  await f.act('看看四周');
  assert.equal((await last(f)).status, 'failed');
});

test('加價要玩家這回合真的談報酬', async () => {
  const f = await start();
  f.set({ kind: 'check', dc: 5, quest: { raise: true } });
  await f.act('聽井裡的聲音');
  assert.equal((await f.view()).quest.reward, 60);
  await f.act('跟阿桃說報酬太少，要多給一點');
  assert.equal((await f.view()).quest.reward, 90);
});

test('用盡消耗品會補扣，用完後不能撿回', async () => {
  const f = await start();
  f.edit((d) => { chr(d).items.push({ name: '嗎啡針劑', qty: 1 }, { name: '舊懷錶', qty: 1 }); });
  f.set({ kind: 'free', narrative: '你將整管嗎啡注射進乘客的手臂。' + pad });
  await f.act('把嗎啡針劑打進乘客的手臂');
  assert.deepEqual(await items(f), ['舊懷錶']);
  const n = f.calls.length;
  f.set({ kind: 'free', narrative: '你蹲下，從木板縫裡吸回嗎啡，針筒又滿了。' + story, updates: { self: { addItem: '嗎啡針劑' } } });
  await f.act('把灑掉的嗎啡針劑撿回來再打一次');
  assert.equal((await items(f)).includes('嗎啡針劑'), false);
  assert.ok(f.calls.slice(n).some((body) => body.includes('已經用完')));

  const h = await start();
  h.edit((d) => { chr(d).items.push({ name: '嗎啡針劑', qty: 1 }); });
  h.set({ kind: 'free', narrative: '你差點把嗎啡注射下去，還是收了回來。' + pad });
  await h.act('拿出嗎啡針劑比劃');
  assert.ok((await items(h)).includes('嗎啡針劑'));
});

test('NPC 名稱切開後同名只保留一人', async () => {
  const f = await start();
  f.set({ kind: 'free', updates: { npcs: [{ name: '沈秋瀾，報館記者', attitude: 0, note: '記名單' }] } });
  await f.act('走走');
  f.set({ kind: 'free', updates: { npcs: [{ name: '沈秋瀾', attitude: 1, note: '收起筆' }] } });
  await f.act('再走走');
  const ns = (await f.view()).state.npcs.map((x) => x.name);
  assert.equal(ns.filter((x) => x.includes('沈秋瀾')).length, 1);
  assert.ok(ns.includes('沈秋瀾'));
});

test('前情拿掉程式字眼並在完整句截斷', async () => {
  const f = await start();
  f.set({ kind: 'free', memo: '阿哲在碼頭找到帳冊，stageDone 目標條件已達成' });
  await f.act('走走');
  let memo = (await f.view()).state.log.at(-1).text;
  assert.equal(/stageDone|目標條件/.test(memo), false);
  assert.ok(memo.includes('帳冊'));
  f.set({ kind: 'free', memo: '阿哲在碼頭找到帳冊並交給沈秋瀾，兩人躲進倉庫裡面避風，外頭的乘客已經開始往跳板的方向聚集過去' });
  await f.act('再走');
  memo = (await f.view()).state.log.at(-1).text;
  assert.ok([...memo].length <= 40 && memo.endsWith('。') && memo.includes('避風'), memo);
});

test('失敗首句與事實清單不把若成功當代價', () => {
  const r = { success: false, stakes: '若成功，可判斷聲音的來源', rolls: [{ kind: 'check', actor: '阿哲', label: '聆聽', success: false }] };
  assert.equal(failLead(r), '阿哲的聆聽沒有成功。');
  assert.equal(JSON.stringify(factLines(r, {})).includes('可判斷'), false);
});

test('近六回合台詞不重播但保留新場景', async () => {
  const f = await start();
  const quote = '「第三班渡船靠岸之前，我就在貨棚看見他們上船。」';
  f.set({ kind: 'free', narrative: '沈秋瀾低聲說：' + quote + pad });
  await f.act('走走');
  f.set({ kind: 'free', narrative: '她又翻開名單，抬頭說：' + quote + '阿哲推開鐵門，冷風灌進來。屋裡堆滿發潮的麻袋，牆角有一盞還溫熱的油燈，旁邊放著半塊吃剩的麵餅。有人剛離開不久，地上的水印一路通往後門，門閂還在輕輕晃。遠方傳來狗叫，然後是木箱倒地的悶響，接著一片寂靜。' });
  await f.act('推開鐵門走走');
  const narrative = (await last(f)).narrative;
  assert.equal(narrative.includes('貨棚看見'), false);
  assert.ok(narrative.includes('麻袋'));
});

test('故事裡沒關的引號會補在角色名前', async () => {
  const f = await start();
  f.set({ kind: 'free', narrative: '盲婆說：「別靠近那艘船。阿哲停下腳步。' + pad });
  await f.act('走走');
  const narrative = (await last(f)).narrative;
  assert.equal(narrative.split('「').length - 1, 1);
  assert.equal(narrative.split('」').length - 1, 1);
  assert.ok(narrative.includes('船。」'));
});

test('每回合都把未出現線索交給敘事模型，兩回合沒揭露就由伺服器補上', async () => {
  const f = await start();
  f.set({ kind: 'check', dc: 25 });
  await f.act('查井');
  await f.act('再查井');
  assert.equal(f.calls.some((body) => body.includes('必須另外出現')), false);
  const d = () => JSON.parse(f.sql('SELECT data FROM threads')[0].data);
  const known = () => (d().state.quest.known || []).map((k) => k.text);
  // 連續兩個完成行動都沒揭露新線索，伺服器在故事補上第一條線索並記成已知
  assert.ok(known().includes(GEN.stages[0].clues[0]), JSON.stringify(known()));
  assert.ok((await last(f)).narrative.includes(GEN.stages[0].clues[0]));
  const n = f.calls.length;
  await f.act('又查井');
  // 每回合把下一條還沒揭露的線索交給模型，同一條不重複
  assert.ok(f.calls.slice(n).some((body) => body.includes('這次可以發現的線索') && body.includes(GEN.stages[0].clues[1])));
  assert.equal(known().filter((k) => k === GEN.stages[0].clues[0]).length, 1);
});

test('世界回合的故事揭露線索時立即記成已知事實', async () => {
  const f = await start();
  const clue = GEN.stages[0].clues[1];
  f.set({ verdict: 'accept', narrative: `${clue}。${pad}` });
  const response = await f.api('POST', `${f.path}/turns`, { type: 'world', text: '檢查井壁' }, f.p.code);
  assert.equal(response.status, 200);
  await f.game.idle();
  const data = JSON.parse(f.sql('SELECT data FROM threads')[0].data);
  assert.ok(data.state.quest.known.some((known) => known.stage === 0 && known.text === clue));
  assert.ok(data.state.facts.some((fact) => fact.kind === 'confirmed' && fact.text === `發現線索：${clue}`));
});

test('場景狀態只在完整敘述出現在對話時才記成說法', async () => {
  const f = await start();
  f.set({
    kind: 'free',
    narrative: `阿土說：「木門開著。」風鈴開著，眾人都看得見。${pad}`,
    updates: { scene: [{ thing: '風鈴', state: '開著' }] },
  });
  await f.act('查看風鈴');
  const data = JSON.parse(f.sql('SELECT data FROM threads')[0].data);
  assert.ok(data.state.scene.some((item) => item.thing === '風鈴' && item.state === '開著'));
  assert.equal(data.state.facts.some((fact) => fact.kind === 'claim' && fact.text === '「風鈴」開著'), false);
});

test('只在對話裡揭露的場景說法推定 NPC 說話者', async () => {
  const f = await start();
  f.set({
    kind: 'free',
    narrative: `阿土壓低聲音說：「風鈴一定被人動了手腳。」${pad}`,
    updates: { scene: [{ thing: '風鈴', state: '被人動了手腳' }] },
  });
  await f.act('問阿土風鈴怎麼了');
  const data = JSON.parse(f.sql('SELECT data FROM threads')[0].data);
  const fact = data.state.facts.find((item) => item.kind === 'claim' && item.text.includes('動了手腳'));
  assert.equal(fact?.by, '阿土');
});

test('真相退掉長句無標點，收尾與回顧補齊句號', async () => {
  const long = '有關島上自來水管被鏟除之後取代成舊式水桶裝水村長的兒子誤將鹽桶當成水桶裝水喝下肚導致全家中毒而且三艘漁船在暴風雨中失蹤';
  assert.equal(validateQuestData({ ...GEN, truth: [long, GEN.truth[1]] }), 'truth');
  assert.equal(validateQuestData(GEN), null);

  const f = await start();
  f.set({ kind: 'free' });
  await f.act('走走');
  const truth = ['第一句沒有標點', '第二句也沒有標點'];
  f.edit((d) => { d.state.quest.truth = truth; });
  f.set({ narrative: '天亮以後，村子慢慢安靜下來。'.repeat(18) });
  await f.api('POST', f.path + '/manage', { op: 'end' }, f.p.code);
  await f.game.idle();
  const view = await f.view();
  assert.ok(view.turns.find((x) => x.type === 'ending').narrative.includes('第一句沒有標點。第二句也沒有標點。'));
  assert.ok(view.epilogue.lines.join('\n').includes('第一句沒有標點。第二句也沒有標點。'));
});

test('coc 打針包紮改用醫療類技能', async () => {
  const f = await start('coc');
  f.set({ kind: 'check', skill: 'listen' });
  await f.act('替昏迷的乘客注射鎮定劑');
  const roll = (await last(f)).rolls.find((x) => x.kind === 'check');
  assert.match(roll.label, /醫/);
});
