// 第三輪盲測：整段複製上一回合、不會法術的角色「施法」必敗。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as gm from '../src/gm.js';
import * as game from '../src/game.js';

const old = '深夜十一時五十分，臺南老夜市的阿嬤冬瓜茶攤前，七盞紅燈籠依序寫著「冬瓜茶守規矩得」。阿海手持手電筒，照著字順一盞盞點燈，竹骨與籠紙在夜風中微微顫動。第七盞「得」字燈籠亮起的瞬間，燈籠迷宮的入口浮現，井口緩緩張開，透出陰冷的光。阿伯放下鍋鏟，阿飄伯吐出一口煙霧。';
const copy = old.replace('夜市的阿嬤', '夜市，阿嬤的').replace('手持', '拿著');
const fresh = '阿海把冰糖攥在掌心，縱身躍下。井壁長滿青苔，冷風從腳底往上灌。他落在一條淺水道裡，前方有人咳嗽。「小冬？」阿嬤的聲音很啞，她的手腕被紅線綁在石柱上，黑斗笠客背對著他們數銅錢。七盞燈籠的光只照得到水面一半。';
const thread = { turns: [{ status: 'done', narrative: old }], state: {}, characters: [] };

test('幾乎照抄前幾回合算重複，寫新內容不算', () => {
  assert.equal(gm.isRepeatedNarrative(thread, copy), true);
  assert.equal(gm.isRepeatedNarrative(thread, fresh), false);
  assert.equal(gm.isRepeatedNarrative({ turns: [] }, copy), false);
});
const world = { name: '夜市', tone: '', skills: [], attrs: [], pitch: '' };
const run = async (answers) => {
  const asked = [];
  const g = gm.makeGM({ now: Date.now, fetch: async (_u, i) => {
    const b = JSON.parse(i.body); asked.push(JSON.stringify(b.messages));
    return Response.json({ model: b.model, choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ narrative: answers[Math.min(asked.length, answers.length) - 1] }) } }] });
  } });
  const out = await g.narrateAction({ world, thread, character: { name: '阿海' }, input: { text: '跳進井裡' }, results: { rolls: [], success: null } }).catch((e) => e);
  return { asked, out };
};
test('照抄就換模型；全部照抄才再問一次並講明原因', async () => {
  const a = await run([copy, fresh]);
  assert.equal(a.out.data?.narrative, fresh); assert.equal(a.asked.length, 2);
  // 一輪會問幾個模型由 ALIASES 決定；全部照抄後的下一問才帶說明。
  const all = await run([copy]);
  const round = all.asked.findIndex((x) => /上一次的答案照抄/.test(x));
  assert.ok(round >= 1); assert.equal(all.asked.length, round + 1); assert.equal(all.out.data?.narrative, copy); // 重問仍照抄就收下，不讓回合作廢
  const b = await run([...Array(round).fill(copy), fresh]);
  assert.equal(b.out.data?.narrative, fresh); assert.equal(b.asked.length, round + 1);
  assert.equal((await run([fresh])).asked.length, 1);
});
test('沒有法術位上限的角色不走施法', () => {
  assert.equal(game.judgedKindFor({ kind: 'cast' }, { slots: { now: 0, max: 0 } }), 'check');
  assert.equal(game.judgedKindFor({ kind: 'cast' }, {}), 'check');
  assert.equal(game.judgedKindFor({ kind: 'cast' }, { slots: { now: 0, max: 2 } }), 'cast');
  assert.equal(game.judgedKindFor({ kind: '亂填' }, {}), 'check');
});
