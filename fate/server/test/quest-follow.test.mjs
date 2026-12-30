import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createGame } from '../src/game.js';

// 第六輪盲測的真實委託與行動：模型從頭到尾都沒回報過段。
const QUEST = {
  truth: ['老茶師傅阿福為了讓春茶多賣錢，私自在上游水圳隧道裡鑿了暗管，把山泉引到自家蓄水池。', '他沒算到隧道巖層脆弱，鑿開暗管時震裂了主水脈，導致全村山泉一夜斷流。', '水池底發亮的青苔，是隧道崩塌時混入的磷光菌與礦物質沉積。'],
  giver: '村長陳伯伯', problem: '春茶採收前三天山泉突然斷流，水池底只剩發亮青苔。若趕不上採收期，全村一年收入全泡湯，求你們幫忙查出斷水原因、想辦法恢復水源。',
  goal: '找出斷水原因並恢復山泉供水', deadline: '採收日清晨前', consequence: '全村春茶無法製成', location: '霧坑茶村',
  npcs: [{ name: '阿福', note: '老茶師傅' }, { name: '陳伯伯', note: '村長' }, { name: '阿美', note: '收購商' }],
  stages: [
    { goal: '檢查水池與上游水圳入口情況', done: '玩家確認水池無水、青苔發亮，且上游水圳入口乾涸無流水痕跡', clues: ['水池底青苔呈現不自然的藍綠磷光，用樹枝撥動會散開又聚攏', '水圳入口處石壁有新鑿痕跡，旁邊丟著半把生鏽鑿子', '往上走約兩百公尺，發現入口被新堆的碎石擋住'] },
    { goal: '進入廢棄水圳隧道尋找斷水點', done: '玩家清理隧道入口碎石，進入內部發現主水脈崩塌處與暗管痕跡', clues: ['隧道深處頂板大面積塌方，露出一條新鑿圓孔', '圓孔延伸方向通往後山', '隧道牆壁有鑿子敲擊的密集凹痕'] },
    { goal: '對質阿福並恢復山泉流向', done: '玩家帶著證據找到阿福，他承認鑿暗管並帶領玩家堵住暗管、疏通主水脈', clues: ['阿福家後山蓄水池滿滿清澈山泉', '阿福褲腳沾有紅褐色石粉，指甲縫卡著磷光苔渣', '用石塊泥土堵死之後，水流逐漸恢復'] },
  ],
  starts: ['查看水池', '問村長'], endings: '成功則山泉恢復；失敗則春茶枯萎。',
};

async function setup() {
  const db = new DatabaseSync(':memory:');
  const sql = (q, ...p) => { const s = db.prepare(q); return s.columns().length ? s.all(...p) : (s.run(...p), []); };
  let t = 1_800_000_000_000; let n = 0; let code = '';
  const f = { dc: 5, kind: 'check', story: '' };
  const fetch = async (_url, init) => {
    const system = JSON.parse(init.body).messages[0].content;
    n++;
    const story = `第${n}次，燈光在石縫間晃動，風聲${n}響，他把工具放下又拿起。`.repeat(1) + `腳邊的泥水漫過鞋底${n}寸，遠處有人喊了${n}聲，回音慢慢散掉，只剩下滴水的聲音，他擦了擦額頭的汗，接著把這件事一步步做下去，直到手臂發痠才停下來喘口氣。`;
    const data = system.includes('劇本設計師') ? QUEST
      : { kind: f.kind, skill: 'survival', dc: f.dc, adv: 'none', reason: '測試', enemies: [], baseClass: 'fighter', outcomes: { success: `第${n}件事順著他的手辦好了`, fail: `第${n}件事沒有辦好` }, narrative: f.story || story, updates: {}, quest: { stageDone: false } };
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(data) } }] });
  };
  const game = createGame({ sql, fetch, now: () => t, rng: () => 0.6 });
  const api = async (m, p, b) => (await game.handle(new Request('http://t' + p, { method: m, headers: { 'content-type': 'application/json', 'cf-connecting-ip': '127.0.0.1', ...(code ? { 'x-player': code } : {}) }, body: b && JSON.stringify(b) }))).json();
  code = (await api('POST', '/api/player', { name: '阿德' })).player.code;
  const path = `/api/threads/${(await api('POST', '/api/threads', { world: 'dnd' })).thread.id}`;
  await game.idle();
  await api('POST', `${path}/characters`, { name: '阿泰', job: '戰士', background: '修水管', align: { law: 0, moral: 0 } });
  f.act = async (text) => { t += 60_000; await api('POST', `${path}/turns`, { type: 'action', text }); await game.idle(); const th = (await api('GET', path)).thread; f.last = th.turns.at(-1); return th.quest; };
  return f;
}

test('任務跟著玩家做的事走，模型沒回報也會推進到完成', async () => {
  const f = await setup();
  assert.equal((await f.act('我拿手電筒照水池底的青苔，沿著水管往上游找水圳入口')).stage, 1);
  assert.equal((await f.act('我蹲在水圳入口檢查石壁上的鑿痕')).stage, 2);
  assert.equal((await f.act('我帶著證據去後山蓄水池，當面問阿福褲腳為什麼有石粉')).stage, 3);
  const half = await f.act('我和阿福一起用石塊跟泥土把暗管堵死，再疏通主水脈讓山泉流回村裡');
  assert.equal(half.status, 'open');
  assert.equal((await f.act('我帶著阿福清掉最後一段碎石，讓主水脈完全通暢')).status, 'done');
});

test('最後一段只問話，或做和委託無關的事，不會結案', async () => {
  const f = await setup();
  await f.act('我帶著證據去後山蓄水池，當面問阿福褲腳為什麼有石粉');
  for (const text of ['我問阿福是不是他鑿了暗管', '我坐下來喝茶休息一下', '我再問阿福為什麼要鑿暗管']) assert.equal((await f.act(text)).status, 'open');
});

test('行動失敗時任務不推進', async () => {
  const f = await setup(); f.dc = 25;
  assert.equal((await f.act('我帶著證據去後山蓄水池，當面問阿福褲腳為什麼有石粉')).stage, 1);
});

test('不必擲骰就辦成的事也會結案', async () => {
  const f = await setup();
  await f.act('我帶著證據去後山蓄水池，當面問阿福褲腳為什麼有石粉');
  f.kind = 'free';
  assert.equal((await f.act('我和阿福一起用石塊跟泥土把暗管堵死，再疏通主水脈讓山泉流回村裡')).status, 'open');
  assert.equal((await f.act('我帶著阿福清掉最後一段碎石，讓主水脈完全通暢')).status, 'done');
});

test('收尾行動失敗：故事不寫成辦成，也不把成果當線索發出去', async () => {
  const f = await setup();
  await f.act('我帶著證據去後山蓄水池，當面問阿福褲腳為什麼有石粉');
  f.dc = 25;
  f.story = '山泉順著水圳流回村裡，陳伯伯鬆了口氣，連聲道謝，說全村的春茶總算有救了。阿福低著頭站在一旁，手裡還抓著那半把生鏽的鑿子，水聲一路響到茶園邊，採茶的人都停下來看。天邊剛亮，霧氣散開，露出一整片翠綠的茶樹。';
  const quest = await f.act('我和阿福一起用石塊跟泥土把暗管堵死，再疏通主水脈讓山泉恢復流向村裡');
  assert.equal(quest.status, 'open');
  assert.equal(f.last.rolls[0].success, false);
  assert.doesNotMatch(f.last.narrative, /流回村裡|連聲道謝|水流逐漸恢復/);
  assert.match(f.last.narrative, /沒有成功|還沒有辦到/);
});
