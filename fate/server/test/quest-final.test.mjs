import test from 'node:test';
import assert from 'node:assert/strict';
import { stripBackstage } from '../src/game.js';
import * as gm from '../src/gm.js';

test('故事裡的後台用語整句拿掉，正常句子與台詞不動', () => {
  const good = '小雨將維修標籤撕下，鐘錶周圍沒有鏽跡。';
  assert.equal(stripBackstage(`${good}這回合的敘事已完成發現鐘面時間停滯的目標，狀態已符合完成條件。`), good);
  const talk = '盲婆說：「這回合輪到你了。」霧更濃了。';
  assert.equal(stripBackstage(talk), talk);
});

test('最後一段只寫發現辦法，沒做到總目標，就退件', () => {
  assert.equal(gm.onlyFindsWay('讓第三班渡船離開碼頭', '發現渡船繫纜被一把生鏽的鎖鎖住。'), true);
  assert.equal(gm.onlyFindsWay('讓第三班渡船離開碼頭', '鐵鎖打開，渡船離開碼頭。'), false);
  assert.equal(gm.onlyFindsWay('找出溪水變紅的原因', '發現埋在石縫的染料包。'), false);
});

test('克蘇魯角色升級只加 1 點生命', async () => {
  const { gainXp } = await import('../src/rules.js');
  const char = { name: '小雨', level: 1, xp: 0, hp: 13, maxHp: 13, attrs: { con: 70 } };
  gainXp({ system: 'coc' }, char, 100);
  assert.deepEqual([char.level, char.hp, char.maxHp], [2, 14, 14]);
});
