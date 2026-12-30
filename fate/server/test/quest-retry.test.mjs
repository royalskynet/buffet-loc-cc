import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createGame } from '../src/game.js';

test('開團時委託沒寫成，有人加入就再補抽，退件原因會告訴模型', async () => {
  const db = new DatabaseSync(':memory:');
  const sql = (q, ...p) => { const s = db.prepare(q); return s.columns().length ? s.all(...p) : (s.run(...p), []); };
  const asks = [];
  const fetch = async (_url, init) => {
    const { messages } = JSON.parse(init.body);
    if (messages[0].content.includes('劇本設計師')) asks.push(messages.map((m) => m.content).join('\n'));
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: '{"truth":["太短"]}' } }] });
  };
  const game = createGame({ sql, fetch, now: () => 1_800_000_000_000, rng: () => 0.6 });
  let code = '';
  const api = async (p, b) => (await game.handle(new Request('http://t' + p, { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '127.0.0.1', ...(code ? { 'x-player': code } : {}) }, body: JSON.stringify(b) }))).json();
  code = (await api('/api/player', { name: '阿德' })).player.code;
  const { thread } = await api('/api/threads', { world: 'dnd' });
  await game.idle();
  const before = asks.length;
  assert.ok(before > 1);
  assert.match(asks[1], /被退件，原因：.*合計至少 100 字/);
  await api(`/api/threads/${thread.id}/characters`, { name: '鐵砧', job: '戰士', background: '退伍', align: { law: 0, moral: 0 } });
  await game.idle();
  assert.ok(asks.length > before);
});
