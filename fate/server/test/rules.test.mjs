import test from 'node:test';
import assert from 'node:assert/strict';
import { WORLDS } from '../src/worlds.js';
import * as R from '../src/rules.js';

const seq = (...values) => {
  let i = 0;
  return () => values[i++ % values.length];
};
const d20 = (n) => (n - 0.5) / 20;
const d100 = (n) => (n - 0.5) / 100;
const sum = (obj) => Object.values(obj).reduce((a, b) => a + b, 0);
const LG = { law: 1, moral: 1 };

function make(worldKey, job = '流浪廚師', plan = null, extra = {}) {
  return R.buildCharacter({
    world: WORLDS[worldKey], name: '測試者', job, background: '背景', race: '', align: { ...LG }, plan,
    rng: seq(0.3, 0.7, 0.5), ...extra,
  });
}

test('三個預設世界有足夠範本內容', () => {
  for (const key of ['dnd', 'cyber', 'coc']) {
    const world = WORLDS[key];
    const len = world.opening.replace(/\s/g, '').length;
    assert.ok(len >= 150 && len <= 300, `${key} opening ${len}`);
    assert.ok(world.npcs.length >= 3);
    assert.ok(world.factions.length >= 3);
    assert.ok(world.archetypes.length >= 4);
    assert.ok(world.events.length >= 6);
    assert.ok(world.shop.length >= 6);
  }
});

test('矮人聖騎士使用職業表數值', () => {
  const c = make('dnd', '聖騎士', null, { race: '矮人' });
  assert.equal(c.baseClass, 'paladin');
  assert.equal(c.attrs.str, 15);
  assert.equal(c.attrs.cha, 14);
  assert.equal(c.attrs.dex, 8);
  assert.equal(c.ac, 18);
  assert.deepEqual(c.slots, { now: 2, max: 2 });
  assert.ok(c.features.some((x) => x.includes('種族特性')));
  const key = WORLDS.dnd.skills.find((s) => s.name === '說服').key;
  assert.equal(R.skillBonus(WORLDS.dnd, c, key).bonus, 4);
});

test('三種系統接受空白與亂填 plan 且預算正確', () => {
  const junk = { baseClass: 7, attrOrder: ['bad'], attrs: { str: -99 }, skills: { bad: 999 }, gear: 'bad', weapon: {} };
  for (const key of ['dnd', 'cyber', 'custom', 'coc']) {
    for (const plan of [null, {}, junk, { skills: WORLDS[key].skills.slice(0, 5).map((s) => s.key) }]) {
      const c = make(key, '流浪廚師', plan);
      if (key === 'coc') {
        assert.equal(sum(c.attrs), 440);
        assert.equal(sum(c.skills), 400);
        assert.ok(Object.values(c.attrs).every((v) => v >= 30 && v <= 80 && v % 5 === 0));
        assert.ok(Object.values(c.skills).every((v) => v >= 0 && v <= 70));
        assert.ok(c.san > 0);
      } else {
        assert.equal(sum(c.attrs), 72);
        assert.deepEqual([...Object.values(c.attrs)].sort((a, b) => a - b), [8, 10, 12, 13, 14, 15]);
        assert.equal(c.san, null);
        if (key === 'dnd') assert.equal(Object.keys(c.skills).length, 4);
        else {
          assert.equal(sum(c.skills), 300);
          assert.ok(Object.values(c.skills).every((v) => v >= 0 && v <= 80));
        }
      }
    }
  }
});

test('d20 判定處理優劣勢、狀態與靈感重擲', () => {
  const c = make('dnd', '聖騎士');
  const skill = WORLDS.dnd.skills.find((s) => s.name === '說服').key;
  let r = R.check(WORLDS.dnd, c, { skill, dc: 15, adv: 'dis', rng: seq(d20(18), d20(3)) });
  assert.equal(r.used, 3);
  assert.equal(r.success, false);
  r = R.check(WORLDS.dnd, c, { skill, dc: 15, adv: 'adv', rng: seq(d20(3), d20(18)) });
  assert.equal(r.used, 18);
  assert.equal(r.success, true);
  c.inspiration = 1;
  r = R.check(WORLDS.dnd, c, { skill, dc: 15, inspire: true, rng: seq(d20(2), d20(17)) });
  assert.equal(r.inspired, true);
  assert.equal(r.success, true);
  assert.equal(c.inspiration, 0);
  c.conditions = ['中毒'];
  r = R.check(WORLDS.dnd, c, { skill, dc: 15, rng: seq(d20(18), d20(3)) });
  assert.equal(r.adv, 'dis');
  assert.equal(r.used, 3);
});

test('CoC 判定使用目標值、困難等級與大失敗規則', () => {
  const c = make('coc', '記者');
  const skill = WORLDS.coc.skills[0].key;
  const target = R.skillBonus(WORLDS.coc, c, skill).target;
  let r = R.check(WORLDS.coc, c, { skill, level: 'hard', rng: seq(d100(20)) });
  assert.equal(r.dc, Math.floor(target / 2));
  assert.equal(r.total, r.used);
  r = R.check(WORLDS.coc, c, { skill, level: 'extreme', rng: seq(d100(98)) });
  assert.equal(r.success, false);
  r = R.check(WORLDS.coc, c, { skill, level: 'regular', rng: seq(d100(1)) });
  assert.equal(r.success, true);
});

test('CoC 判定第一次失敗可用靈感重擲', () => {
  const c = make('coc', '記者');
  const skill = WORLDS.coc.skills[0].key;
  c.inspiration = 1;
  const r = R.check(WORLDS.coc, c, { skill, inspire: true, rng: seq(d100(99), d100(1)) });
  assert.deepEqual(r.dice, [99, 1]);
  assert.equal(r.used, 1);
  assert.equal(r.success, true);
  assert.equal(r.inspired, true);
  assert.equal(c.inspiration, 0);
  assert.equal(c.marks[skill], true);
});

test('攻擊結算暴擊、大失敗與扣血', () => {
  const c = make('dnd', '聖騎士');
  const foe = { name: '哥布林', hp: 30, maxHp: 30, ac: 13, attack: { name: '刀', bonus: 3, damage: '1d6+1' } };
  let r = R.attack(WORLDS.dnd, c, foe, { rng: seq(d20(20), 0.1) });
  assert.equal(r.crit, 'hit');
  assert.ok(foe.hp < 30);
  const hp = foe.hp;
  r = R.attack(WORLDS.dnd, c, foe, { rng: seq(d20(1)) });
  assert.equal(r.crit, 'miss');
  assert.equal(foe.hp, hp);
});

test('開戰複製並夾限敵人，先攻由高到低', () => {
  const c = { ...make('dnd', '聖騎士'), id: 'c1' };
  const combat = R.startCombat([c], Array(9).fill({ name: '巨龍', hp: 999, ac: 99, attack: { name: '噴吐', bonus: 99, damage: '50d50' } }), seq(0.2, 0.9));
  assert.equal(combat.round, 1);
  assert.equal(combat.foes.length, 4);
  assert.ok(combat.foes.every((f) => f.hp <= 40 && f.ac <= 18 && f.attack.bonus <= 7 && f.attack.damage !== '50d50'));
  assert.ok(combat.order.every((o, i, arr) => i === 0 || arr[i - 1].init >= o.init));
});

test('敵方傷害公式只接受加號', () => {
  const combat = R.startCombat([], [
    { name: '敵', hp: 10, ac: 10, attack: { name: '咬', bonus: 1, damage: '20d100-1000' } },
    { name: '敵', hp: 10, ac: 10, attack: { name: '咬', bonus: 1, damage: '2d4+2' } },
  ], seq(0.5));
  assert.doesNotMatch(combat.foes[0].attack.damage, /-/);
  assert.equal(combat.foes[1].attack.damage, '2d4+2');
});

test('死亡豁免可穩定或死亡並決定死後去處', () => {
  const c = make('dnd', '聖騎士');
  R.damage(c, 999);
  assert.equal(c.status, 'down');
  for (let i = 0; i < 3; i++) R.deathSave(c, seq(d20(12)));
  assert.equal(c.status, 'alive');
  assert.equal(c.hp, 1);
  R.damage(c, 999);
  for (let i = 0; i < 3; i++) R.deathSave(c, seq(d20(5)));
  assert.equal(c.status, 'dead');
  assert.equal(typeof c.afterlife, 'string');
});

test('陣營每次最多偏移一格並影響神術', () => {
  const c = make('dnd', '聖騎士');
  const before = c.slots.max;
  let shift = R.shiftAlign(c, { law: 0, moral: -9 });
  assert.deepEqual(shift, { from: '守序善良', to: '守序中立' });
  R.shiftAlign(c, { law: -1, moral: 0 });
  assert.ok(c.conditions.includes('神術衰弱'));
  assert.equal(c.slots.max, before - 1);
  R.shiftAlign(c, { law: 1, moral: 1 });
  assert.ok(!c.conditions.includes('神術衰弱'));
  assert.equal(c.slots.max, before);
});

test('陣營輸入與偏移量化為三格列舉', () => {
  const c = make('dnd', '戰士', null, { align: { law: 0.5, moral: 1 } });
  const d = make('dnd', '戰士', null, { align: { law: 0, moral: 0 } });
  R.shiftAlign(d, { law: 0.25, moral: -0.25 });
  assert.deepEqual(c.align, { law: 1, moral: 1 });
  assert.deepEqual(d.align, { law: 0, moral: 0 });
  for (const value of [c.align.law, c.align.moral, d.align.law, d.align.moral]) {
    assert.ok(Number.isInteger(value) && value >= -1 && value <= 1);
  }
});

test('長休不讓神術衰弱重複扣法術位', () => {
  const c = make('dnd', '聖騎士');
  R.shiftAlign(c, { law: 0, moral: -1 });
  R.shiftAlign(c, { law: 0, moral: -1 });
  assert.equal(c.slots.max, 1);
  R.rest(WORLDS.dnd, c, 'long', seq(0.1));
  R.shiftAlign(c, { law: -1, moral: 0 });
  assert.equal(c.slots.max, 1);
  assert.ok(c.conditions.includes('神術衰弱'));
});

test('經驗升級、理智損失與休息事件', () => {
  const c = make('dnd', '聖騎士');
  const hp = c.maxHp;
  assert.equal(typeof R.gainXp(WORLDS.dnd, c, 100), 'string');
  assert.equal(c.level, 2);
  assert.ok(c.maxHp > hp);

  const investigator = make('coc', '記者');
  R.sanLoss(investigator, 5);
  assert.ok(investigator.conditions.includes('臨時瘋狂'));
  R.sanLoss(investigator, 999);
  assert.equal(investigator.status, 'insane');

  const rested = make('dnd', '聖騎士');
  R.damage(rested, 5);
  const text = R.rest(WORLDS.dnd, rested, 'short', seq(d20(15), 0.1));
  assert.match(text, /短休/);
  assert.match(text, /事件/);
});
