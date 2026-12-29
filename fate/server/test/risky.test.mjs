import test from 'node:test';
import assert from 'node:assert/strict';
import { isRiskyText } from '../src/game.js';

test('明確有代價的動作才補擲骰', () => {
  for (const s of ['跟守燈人談條件：放我們過河', '舉火把擋住逼近的霧影', '划船去救落水的三個人', '趁守衛不注意溜進地窖', '衝進火場把孩子抱出來', '逃離追兵', '拆掉炸彈的引線', '跟船長談判借船', '引開守衛', '撲滅倉庫的火']) assert.equal(isRiskyText(s), true, s);
  for (const s of ['問老闆娘誰能說服鎮長', '看看壁爐旁邊的椅子', '你救出過別人嗎？', '我沒說服他，先坐下喝茶', '翻閱登記簿']) assert.equal(isRiskyText(s), false, s);
});
