// 真免費池實玩抓到的問題：缺結尾括號、中文技能名、第一個模型太慢。
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractJsonObject, factLines, makeFreePoolAdapter } from '../src/gm.js';
import { keyOf } from '../src/game.js';
import { WORLDS } from '../src/worlds.js';

test('補齊漏掉的結尾括號，但不救斷在字串中的答案', () => {
  assert.equal(extractJsonObject('{"narrative":"好","updates":{"self":{"hp":0}}').updates.self.hp, 0);
  assert.throws(() => extractJsonObject('{"narrative":"寫到一半'));
});
test('中文技能名對得到 key', () => {
  for (const v of ['說服', 'persuasion', 'persuasion（說服）']) assert.equal(keyOf(WORLDS.dnd.skills, v), 'persuasion');
  assert.equal(keyOf(WORLDS.dnd.attrs, '魅力'), 'cha');
});
test('第一個太慢就同時問第二個', async () => {
  const asked = [];
  const pool = makeFreePoolAdapter({ hedgeMs: 20, timeoutMs: 400, fetch: async (_u, i) => {
    const { model } = JSON.parse(i.body); asked.push(model);
    if (asked.length === 1) return new Promise(() => {});
    return Response.json({ model, choices: [{ finish_reason: 'stop', message: { content: '{"a":1}' } }] });
  } });
  assert.equal((await pool({ system: '', user: '' })).data.a, 1);
  assert.deepEqual(asked, ['openrouter/free', 'kilo-auto/free']);
});
test('失敗與存活的敵人寫成硬性事實', () => {
  const f = factLines([{ kind: 'check', actor: '鐵心', label: '說服', success: false }], { combat: { foes: [{ name: '怪物', hp: 2 }] } }).join('');
  assert.match(f, /說服.*失敗/); assert.match(f, /怪物還活著/);
});
