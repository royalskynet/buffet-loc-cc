import test from 'node:test';
import assert from 'node:assert/strict';
import { horrorLevel, isRiskyText } from '../src/game.js';

test('大事字詞不誤抓日常動作與不想做的事', () => {
  for (const s of ['解除誤會', '談判桌上放著什麼', '拆掉信封', '我不想衝進火場', '我不敢逃離這裡']) assert.equal(isRiskyText(s), false, s);
  for (const s of ['解除炸彈', '跟船長談判借船', '拆掉炸彈的引線', '衝進火場救人', '不顧一切衝進火場']) assert.equal(isRiskyText(s), true, s);
});

test('看圖鑑或雕像不算親眼看到恐怖', () => {
  for (const s of ['看怪物圖鑑', '檢查屍體的照片', '看著怪物雕像']) assert.equal(horrorLevel(s), 'none', s);
  assert.equal(horrorLevel('翻找屍體的口袋'), 'minor');
  assert.equal(horrorLevel('看著怪物雕像，再看向門口的怪物'), 'major');
});
