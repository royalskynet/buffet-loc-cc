import test from 'node:test';
import assert from 'node:assert/strict';
import { failLead, validateQuestData } from '../src/gm.js';
import { pickSkill } from '../src/game.js';
import { WORLDS } from '../src/worlds.js';

const roll = { kind: 'check', actor: '安德', label: '運動', success: false };
test('判定失敗的第一句由伺服器寫好', () => {
  assert.equal(failLead({ success: false, rolls: [roll], stakes: '若失敗，船被急流衝走或落水者難以救援' }), '安德的運動沒有成功：船被急流衝走。');
  assert.equal(failLead({ success: false, rolls: [roll], stakes: '無直接後果' }), '安德的運動沒有成功。');
  assert.equal(failLead({ success: true, rolls: [{ ...roll, success: true }], stakes: 'x' }), '');
  assert.equal(failLead({ success: false, rolls: [{ ...roll, kind: 'attack' }], stakes: '被反擊倒地' }), '');
});
test('不認得的技能不會漏出代號', () => {
  for (const w of Object.values(WORLDS)) {
    for (const said of ['偷偷爬上塔頂', '隨便']) assert.ok(w.skills.some((x) => x.key === pickSkill(w, 'none', said)), w.key);
    assert.equal(pickSkill(w, w.skills[1].key, ''), w.skills[1].key);
  }
  assert.equal(pickSkill(WORLDS.dnd, 'none', '放輕腳步偷偷爬上塔頂'), 'stealth');
});
test('委託期限不可用已經響過的鐘聲', () => {
  const ok = { truth: [`${'真'.repeat(40)}，${'實'.repeat(9)}。`, `${'相'.repeat(40)}，${'情'.repeat(9)}。`], problem: '昨夜鐘敲十三下後，客人全不見了。'.repeat(5), giver: '艾菈', goal: '找回客人', deadline: '天亮前', consequence: '客人回不來', endings: '成敗各有結果', stages: [1, 2].map((n) => ({ goal: `段${n}`, done: '完成', clues: ['甲', '乙', '丙'] })), npcs: [{ name: '甲某' }, { name: '乙某' }], starts: ['問艾菈', '看壁爐'] };
  assert.notEqual(validateQuestData(ok), 'deadline');
  for (const deadline of ['第十四下鐘聲', '第十四下鐘聲響起前', '鐘聲停止之前', '第十四下響起前']) assert.equal(validateQuestData({ ...ok, deadline }), 'deadline', deadline);
  for (const deadline of ['三十分鐘內', '兩個鐘頭前後', '渡船開走前']) assert.notEqual(validateQuestData({ ...ok, deadline }), 'deadline', deadline);
});
