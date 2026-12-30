const DND_VALUES = [15, 14, 13, 12, 10, 8];
const COC_VALUES = [80, 70, 60, 60, 55, 50, 35, 30];
const FREE_SKILL_VALUES = [80, 70, 60, 40, 30, 20];
const COC_SKILL_VALUES = [70, 65, 60, 55, 50, 45, 35, 20];
const XP_NEXT = [100, 300, 600, 1000, 1500];
const AUTO_DIS = new Set(['中毒', '恐慌', '束縛', '目盲']);
const CONDITIONS = new Set(['中毒', '倒地', '束縛', '恐慌', '魅惑', '目盲', '臨時瘋狂', '神術衰弱']);

const CLASSES = {
  barbarian: { label: '野蠻人', order: ['str', 'con', 'dex', 'wis', 'cha', 'int'], hitDie: 12, ac: 14, saves: ['str', 'con'], skills: ['athletics', 'perception', 'survival', 'intimidation'], slots: 0, weapon: { name: '巨斧', damage: '1d12+2', attr: 'str' } },
  bard: { label: '吟遊詩人', order: ['cha', 'dex', 'con', 'wis', 'int', 'str'], hitDie: 8, ac: 13, saves: ['dex', 'cha'], skills: ['performance', 'persuasion', 'deception', 'perception'], slots: 2, weapon: { name: '短劍', damage: '1d6+2', attr: 'dex' } },
  cleric: { label: '牧師', order: ['wis', 'str', 'con', 'cha', 'int', 'dex'], hitDie: 8, ac: 18, saves: ['wis', 'cha'], skills: ['religion', 'insight', 'medicine', 'persuasion'], slots: 2, weapon: { name: '硬頭鎚', damage: '1d6+2', attr: 'str' } },
  druid: { label: '德魯伊', order: ['wis', 'con', 'dex', 'int', 'cha', 'str'], hitDie: 8, ac: 13, saves: ['int', 'wis'], skills: ['nature', 'survival', 'perception', 'animalhandling'], slots: 2, weapon: { name: '橡木杖', damage: '1d6+2', attr: 'str' } },
  fighter: { label: '戰士', order: ['str', 'con', 'dex', 'wis', 'cha', 'int'], hitDie: 10, ac: 18, saves: ['str', 'con'], skills: ['athletics', 'perception', 'intimidation', 'survival'], slots: 0, weapon: { name: '長劍', damage: '1d8+2', attr: 'str' } },
  monk: { label: '武僧', order: ['dex', 'wis', 'con', 'str', 'cha', 'int'], hitDie: 8, ac: 15, saves: ['str', 'dex'], skills: ['acrobatics', 'athletics', 'stealth', 'perception'], slots: 0, weapon: { name: '短棍', damage: '1d6+2', attr: 'dex' } },
  paladin: { label: '聖騎士', order: ['str', 'cha', 'con', 'wis', 'int', 'dex'], hitDie: 10, ac: 18, saves: ['wis', 'cha'], skills: ['persuasion', 'religion', 'athletics', 'insight'], slots: 2, weapon: { name: '長劍', damage: '1d8+2', attr: 'str' } },
  ranger: { label: '遊俠', order: ['dex', 'wis', 'con', 'str', 'int', 'cha'], hitDie: 10, ac: 15, saves: ['str', 'dex'], skills: ['survival', 'perception', 'stealth', 'nature'], slots: 2, weapon: { name: '獵弓', damage: '1d8+2', attr: 'dex' } },
  rogue: { label: '盜賊', order: ['dex', 'int', 'cha', 'wis', 'con', 'str'], hitDie: 8, ac: 14, saves: ['dex', 'int'], skills: ['stealth', 'sleightofhand', 'perception', 'investigation'], slots: 0, weapon: { name: '匕首', damage: '1d4+2', attr: 'dex' } },
  sorcerer: { label: '術士', order: ['cha', 'con', 'dex', 'wis', 'int', 'str'], hitDie: 6, ac: 12, saves: ['con', 'cha'], skills: ['arcana', 'persuasion', 'deception', 'insight'], slots: 2, weapon: { name: '咒火杖', damage: '1d6+2', attr: 'cha' } },
  warlock: { label: '契術士', order: ['cha', 'con', 'dex', 'int', 'wis', 'str'], hitDie: 8, ac: 12, saves: ['wis', 'cha'], skills: ['arcana', 'investigation', 'deception', 'intimidation'], slots: 1, weapon: { name: '契印短杖', damage: '1d6+2', attr: 'cha' } },
  wizard: { label: '法師', order: ['int', 'dex', 'con', 'wis', 'cha', 'str'], hitDie: 6, ac: 12, saves: ['int', 'wis'], skills: ['arcana', 'investigation', 'history', 'insight'], slots: 2, weapon: { name: '法杖', damage: '1d6+2', attr: 'int' } },
};

const CLASS_KEYWORDS = [
  ['聖騎士', 'paladin'], ['聖武士', 'paladin'], ['paladin', 'paladin'],
  ['吟遊詩人', 'bard'], ['詩人', 'bard'], ['bard', 'bard'],
  ['牧師', 'cleric'], ['神官', 'cleric'], ['cleric', 'cleric'],
  ['德魯伊', 'druid'], ['druid', 'druid'],
  ['武僧', 'monk'], ['僧侶', 'monk'], ['monk', 'monk'],
  ['遊俠', 'ranger'], ['巡林客', 'ranger'], ['ranger', 'ranger'],
  ['刺客', 'rogue'], ['盜賊', 'rogue'], ['流氓', 'rogue'], ['rogue', 'rogue'],
  ['契術士', 'warlock'], ['邪術師', 'warlock'], ['warlock', 'warlock'],
  ['法師', 'wizard'], ['巫師', 'wizard'], ['wizard', 'wizard'],
  ['術士', 'sorcerer'], ['sorcerer', 'sorcerer'],
  ['野蠻人', 'barbarian'], ['barbarian', 'barbarian'],
  ['戰士', 'fighter'], ['鬥士', 'fighter'], ['fighter', 'fighter'],
];

const num = (v, fallback = 0) => Number.isFinite(Number(v)) ? Number(v) : fallback;
const int = (v, fallback = 0) => Math.trunc(num(v, fallback));
const clamp = (v, lo, hi, fallback = lo) => Math.min(hi, Math.max(lo, num(v, fallback)));
const alignAxis = (v) => {
  const n = clamp(v, -1, 1, 0);
  if (n >= 0.5) return 1;
  if (n <= -0.5) return -1;
  return 0;
};
const cleanText = (v, fallback = '') => typeof v === 'string' && v.trim() ? v.trim() : fallback;

// 清理模型文字常見的標點錯誤：句末標點連用只留第一個，並拿掉沒有開頭的閉引號。
export function cleanPunctuation(value) {
  const source = String(value ?? '');
  if (!source) return '';
  let collapsed = '';
  let i = 0;
  while (i < source.length) {
    if (source.startsWith('……', i)) {
      collapsed += '……';
      i += 2;
      continue;
    }
    if (source.startsWith('？！', i) || source.startsWith('！？', i)) {
      collapsed += source.slice(i, i + 2);
      i += 2;
      continue;
    }
    const ch = source[i];
    if ('。！？'.includes(ch)) {
      collapsed += ch;
      i += 1;
      while (i < source.length) {
        if (source.startsWith('……', i) || source.startsWith('？！', i) || source.startsWith('！？', i)) break;
        if (!'。！？、，'.includes(source[i])) break;
        i += 1;
      }
      continue;
    }
    collapsed += ch;
    i += 1;
  }
  let out = '';
  let corner = 0;
  let book = 0;
  for (const ch of collapsed) {
    if (ch === '「') corner += 1;
    else if (ch === '」') {
      if (corner > 0) corner -= 1;
      else continue;
    } else if (ch === '『') book += 1;
    else if (ch === '』') {
      if (book > 0) book -= 1;
      else continue;
    }
    out += ch;
  }
  return out;
}
const unit = (rng) => {
  const x = typeof rng === 'function' ? num(rng(), 0.5) : 0.5;
  return Math.min(0.999999999, Math.max(0, x));
};
const rollDie = (rng, sides) => Math.floor(unit(rng) * sides) + 1;

export function modifier(score) {
  return Math.floor((num(score, 10) - 10) / 2);
}

export function alignName(align = {}) {
  const law = alignAxis(align.law);
  const moral = alignAxis(align.moral);
  if (law === 0 && moral === 0) return '絕對中立';
  const lawName = law > 0 ? '守序' : law < 0 ? '混亂' : '中立';
  const moralName = moral > 0 ? '善良' : moral < 0 ? '邪惡' : '中立';
  return `${lawName}${moralName}`;
}

function parseDamage(text) {
  if (typeof text !== 'string') return null;
  const m = text.trim().match(/^(\d+)d(\d+)\s*(?:\+\s*(\d+))?$/i);
  if (!m) return null;
  const count = int(m[1], 0);
  const sides = int(m[2], 0);
  if (count < 1 || sides < 2 || count > 20 || sides > 100) return null;
  const plus = int(m[3], 0);
  return { count, sides, plus, text: `${count}d${sides}${plus ? `+${plus}` : ''}` };
}

function averageDamage(d) {
  return d.count * (d.sides + 1) / 2 + d.plus;
}

function validDamage(text, maxAverage = Infinity) {
  const d = parseDamage(text);
  return d && averageDamage(d) <= maxAverage ? d : null;
}

function uniqueValid(keys, valid) {
  const out = [];
  for (const key of keys || []) {
    if (valid.has(key) && !out.includes(key)) out.push(key);
  }
  return out;
}

function pickClass(job, plan) {
  const text = `${typeof job === 'string' ? job : ''}`.toLowerCase();
  for (const [word, key] of CLASS_KEYWORDS) {
    if (text.includes(word.toLowerCase())) return key;
  }
  const proposed = typeof plan?.baseClass === 'string' ? plan.baseClass.toLowerCase() : '';
  return CLASSES[proposed] ? proposed : 'fighter';
}

function attrOrder(world, plan, classInfo) {
  const attrs = world?.attrs || [];
  const keys = attrs.map((a) => a.key);
  const valid = new Set(keys);
  const preferred = [];
  if (Array.isArray(plan?.attrOrder)) {
    preferred.push(...uniqueValid(plan.attrOrder, valid));
  }
  if (plan?.attrs && typeof plan.attrs === 'object' && !Array.isArray(plan.attrs)) {
    const ranked = Object.entries(plan.attrs)
      .filter(([key, value]) => valid.has(key) && Number.isFinite(Number(value)))
      .sort((a, b) => Number(b[1]) - Number(a[1]))
      .map(([key]) => key);
    for (const key of ranked) if (!preferred.includes(key)) preferred.push(key);
  }
  const base = classInfo?.order || keys;
  const merged = [];
  for (const key of [...preferred, ...base, ...keys]) {
    if (valid.has(key) && !merged.includes(key)) merged.push(key);
  }
  if (!classInfo) return merged;
  const first = classInfo.order[0];
  const second = classInfo.order[1];
  const last = classInfo.order[classInfo.order.length - 1];
  const middle = merged.filter((key) => key !== first && key !== second && key !== last);
  return [first, second, ...middle, last].filter((key) => valid.has(key));
}

function assignAttrs(world, plan, classInfo) {
  const order = attrOrder(world, plan, classInfo);
  const values = world.system === 'coc' ? COC_VALUES : DND_VALUES;
  const out = {};
  order.forEach((key, i) => {
    out[key] = values[Math.min(i, values.length - 1)];
  });
  return out;
}

function skillOrder(world, plan) {
  const skills = world?.skills || [];
  const valid = new Set(skills.map((s) => s.key));
  const out = [];
  const source = plan?.skills;
  if (Array.isArray(source)) {
    for (const key of source) {
      if (valid.has(key) && !out.includes(key)) out.push(key);
    }
  } else if (source && typeof source === 'object') {
    const ranked = Object.entries(source)
      .filter(([key, value]) => valid.has(key) && Number.isFinite(Number(value)) && Number(value) > 0)
      .sort((a, b) => Number(b[1]) - Number(a[1]))
      .map(([key]) => key);
    for (const key of ranked) if (!out.includes(key)) out.push(key);
  }
  for (const skill of skills) if (!out.includes(skill.key)) out.push(skill.key);
  return out;
}

function allocateSkills(world, plan, values) {
  const order = skillOrder(world, plan);
  const out = {};
  for (let i = 0; i < Math.min(order.length, values.length); i++) {
    out[order[i]] = values[i];
  }
  return out;
}

function cleanAlign(input) {
  return { law: alignAxis(input?.law), moral: alignAxis(input?.moral) };
}

function raceFeature(world, race) {
  const wanted = cleanText(race);
  if (!wanted) return null;
  return (world.races || []).find((r) => r.name === wanted || wanted.includes(r.name)) || null;
}

function cleanList(value, maxLen = 60) {
  if (!Array.isArray(value)) return [];
  return value.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().slice(0, maxLen));
}

function makeWeapon(world, attrs, classInfo, plan) {
  const fallbackAttr = modifier(attrs.dex) > modifier(attrs.str) ? 'dex' : 'str';
  const base = classInfo?.weapon || { name: world.system === 'coc' ? '隨身短棍' : '隨手武器', damage: '1d6+1', attr: fallbackAttr };
  const computed = modifier(attrs[base.attr] ?? 10) + 2;
  if (world.system === 'dnd') {
    return { name: base.name, bonus: computed, damage: base.damage };
  }
  const source = plan?.weapon;
  const custom = typeof source === 'string' ? { name: source } : (source && typeof source === 'object' ? source : {});
  const damage = validDamage(custom.damage, 10)?.text || base.damage;
  return {
    name: cleanText(custom.name, base.name).slice(0, 30),
    bonus: clamp(custom.bonus, -2, 8, computed),
    damage,
  };
}

export function buildCharacter({ world, name, job, background, race, align, plan } = {}) {
  const W = world && typeof world === 'object' ? world : { system: 'free', attrs: [], skills: [], races: [] };
  const P = plan && typeof plan === 'object' && !Array.isArray(plan) ? plan : {};
  const baseClass = pickClass(job, P);
  const classInfo = W.system === 'dnd' ? CLASSES[baseClass] : null;
  const attrs = assignAttrs(W, P, classInfo);
  const conMod = modifier(attrs.con ?? 10);
  const hitDie = classInfo?.hitDie || (W.system === 'coc' ? 0 : 8);
  const maxHp = W.system === 'coc'
    ? Math.max(1, Math.floor((num(attrs.con, 40) + num(attrs.siz, 40)) / 10))
    : Math.max(1, hitDie + conMod);
  const aligned = cleanAlign(align);
  const skills = W.system === 'dnd'
    ? Object.fromEntries((classInfo?.skills || []).filter((key) => (W.skills || []).some((s) => s.key === key)).slice(0, 4).map((key) => [key, 1]))
    : allocateSkills(W, P, W.system === 'coc' ? COC_SKILL_VALUES : FREE_SKILL_VALUES);
  const maxSlots = classInfo?.slots || 0;
  const pow = num(attrs.pow, 0);
  const attack = makeWeapon(W, attrs, classInfo, P);
  const raceInfo = raceFeature(W, race);
  const features = cleanList(P.features).slice(0, 8);
  if (classInfo) features.unshift(`${classInfo.label}訓練`);
  if (raceInfo) features.push(`種族特性：${raceInfo.trait}`);
  const items = cleanList(P.gear, 30).slice(0, 8).map((item) => ({ name: item, qty: 1 }));
  const ac = classInfo ? classInfo.ac : clamp(10 + modifier(attrs.dex ?? 10), 8, 18, 10);

  return {
    name: cleanText(name, '無名旅人').slice(0, 16),
    job: cleanText(job, '浪人').slice(0, 30),
    background: cleanText(background).slice(0, 120),
    race: cleanText(race),
    baseClass,
    level: 1,
    xp: 0,
    xpNext: XP_NEXT[0],
    attrs,
    skills,
    budget: W.system === 'coc' ? { attrs: 440, skills: 400 } : W.system === 'dnd' ? { attrs: 72, skills: 0 } : { attrs: 72, skills: 300 },
    hp: maxHp,
    maxHp,
    san: W.system === 'coc' ? Math.min(99, pow) : null,
    maxSan: W.system === 'coc' ? Math.min(99, pow) : null,
    ac,
    attack,
    saves: classInfo ? [...classInfo.saves] : [],
    slots: { now: maxSlots, max: maxSlots },
    gold: W.system === 'coc' ? 25 : W.system === 'dnd' ? 30 : 80,
    inspiration: 0,
    items,
    features,
    conditions: [],
    align: aligned,
    startAlign: { ...aligned },
    death: { ok: 0, fail: 0 },
    status: 'alive',
    afterlife: null,
    marks: {},
  };
}

function findSkill(world, skillKey) {
  return (world?.skills || []).find((s) => s.key === skillKey) || { key: cleanText(skillKey, 'unknown'), name: cleanText(skillKey, '未知技能'), attr: 'str', base: 0 };
}

export function skillBonus(world, char, skillKey) {
  const skill = findSkill(world, skillKey);
  if (world?.system === 'coc') {
    const base = Math.max(0, int(skill.base, 0));
    const points = Math.max(0, int(char?.skills?.[skill.key], 0));
    return {
      label: skill.name,
      target: Math.min(90, base + points),
      parts: [
        { name: '基礎', value: base },
        { name: '配點', value: points },
      ],
    };
  }
  const attrMod = modifier(char?.attrs?.[skill.attr] ?? 10);
  const parts = [{ name: '屬性', value: attrMod }];
  if (world?.system === 'dnd') {
    if (char?.skills?.[skill.key]) parts.push({ name: '熟練', value: num(char?.level, 1) >= 5 ? 3 : 2 });
  } else {
    parts.push({ name: '配點', value: Math.round(Math.max(0, num(char?.skills?.[skill.key], 0)) / 20) });
  }
  return { label: skill.name, bonus: parts.reduce((a, p) => a + p.value, 0), parts };
}

function requestedAdv(value) {
  return value === 'adv' || value === 'dis' ? value : 'none';
}

function effectiveAdv(char, value) {
  const req = requestedAdv(value);
  const hindered = (char?.conditions || []).some((c) => AUTO_DIS.has(c));
  if (!hindered) return req;
  return req === 'adv' ? 'none' : 'dis';
}

function rollD20(rng, adv) {
  const first = rollDie(rng, 20);
  if (adv === 'none') return { dice: [first], used: first };
  const second = rollDie(rng, 20);
  return { dice: [first, second], used: adv === 'adv' ? Math.max(first, second) : Math.min(first, second) };
}

function rollD100(rng, adv) {
  const first = rollDie(rng, 100);
  if (adv === 'none') return { dice: [first], used: first };
  const second = rollDie(rng, 100);
  return { dice: [first, second], used: adv === 'adv' ? Math.min(first, second) : Math.max(first, second) };
}

function checkCoc(world, char, options, skillInfo) {
  const level = options?.level === 'hard' || options?.level === 'extreme' ? options.level : 'regular';
  const full = skillInfo.target;
  const forcedDc = Number.isFinite(Number(options?.targetDc)) ? clamp(options.targetDc, 1, 100, 0) : 0;
  const dc = forcedDc || (level === 'hard' ? Math.floor(full / 2) : level === 'extreme' ? Math.floor(full / 5) : full);
  const adv = effectiveAdv(char, options?.adv);
  const rolled = rollD100(options?.rng, adv);
  let used = rolled.used;
  const dice = [...rolled.dice];
  const judge = (natural) => {
    let success = natural <= dc;
    if (natural === 1) success = true;
    if (natural === 100 || (natural >= 96 && dc < 50)) success = false;
    return success;
  };
  let success = judge(used);
  let inspired = false;
  if (!success && options?.inspire && num(char?.inspiration, 0) > 0) {
    char.inspiration = Math.max(0, int(char.inspiration, 0) - 1);
    used = rollDie(options?.rng, 100);
    dice.push(used);
    success = judge(used);
    inspired = true;
  }
  if (success) {
    char.marks = char.marks && typeof char.marks === 'object' ? char.marks : {};
    char.marks[skillInfoKey(world, skillInfo)] = true;
  }
  return {
    kind: 'check', actor: cleanText(char?.name, '角色'), label: skillInfo.label, die: 'd100', dice,
    used, adv, parts: skillInfo.parts, bonus: 0, total: used, dc, success, crit: null,
    skill: skillInfoKey(world, skillInfo), level,
    ...(inspired ? { inspired: true } : {}),
  };
}

function skillInfoKey(world, skillInfo) {
  const found = (world?.skills || []).find((s) => s.name === skillInfo.label);
  return found?.key || skillInfo.key || 'unknown';
}

export function check(world, char, options = {}) {
  const skillKey = typeof options.skill === 'string' ? options.skill : (world?.skills?.[0]?.key || 'unknown');
  const info = skillBonus(world, char, skillKey);
  if (world?.system === 'coc') return checkCoc(world, char, options, { ...info, key: skillKey });

  const dc = clamp(options.dc, 5, 25, 10);
  const adv = effectiveAdv(char, options?.adv);
  let rolled = rollD20(options?.rng, adv);
  let used = rolled.used;
  let dice = [...rolled.dice];
  let inspired = false;

  const judge = (natural) => {
    const total = natural + info.bonus;
    return {
      total,
      success: natural === 20 ? true : natural === 1 ? false : total >= dc,
      crit: natural === 20 ? 'hit' : natural === 1 ? 'miss' : null,
    };
  };
  let result = judge(used);
  if (!result.success && options.inspire && num(char?.inspiration, 0) > 0) {
    char.inspiration = Math.max(0, int(char.inspiration, 0) - 1);
    used = rollDie(options?.rng, 20);
    dice.push(used);
    result = judge(used);
    inspired = true;
  }
  return {
    kind: 'check', actor: cleanText(char?.name, '角色'), label: info.label, die: 'd20', dice,
    used, adv, parts: info.parts, bonus: info.bonus, total: result.total, dc, success: result.success,
    crit: result.crit, skill: skillKey, ...(inspired ? { inspired: true } : {}),
  };
}

export function save(world, char, options = {}) {
  const attr = (world?.attrs || []).some((a) => a.key === options.attr) ? options.attr : (world?.attrs?.[0]?.key || 'str');
  const attrName = (world?.attrs || []).find((a) => a.key === attr)?.name || attr;
  const proficient = (char?.saves || []).includes(attr);
  const parts = [{ name: '屬性', value: modifier(char?.attrs?.[attr] ?? 10) }];
  if (proficient) parts.push({ name: '熟練', value: num(char?.level, 1) >= 5 ? 3 : 2 });
  const bonus = parts.reduce((a, p) => a + p.value, 0);
  const adv = effectiveAdv(char, options?.adv);
  const rolled = rollD20(options?.rng, adv);
  const total = rolled.used + bonus;
  const dc = clamp(options.dc, 5, 25, 10);
  const success = rolled.used === 20 ? true : rolled.used === 1 ? false : total >= dc;
  return {
    kind: 'save', actor: cleanText(char?.name, '角色'), label: `${attrName}豁免`, die: 'd20', dice: rolled.dice,
    used: rolled.used, adv, parts, bonus, total, dc, success,
    crit: rolled.used === 20 ? 'hit' : rolled.used === 1 ? 'miss' : null,
  };
}

function rollDamage(text, rng, critical) {
  const d = parseDamage(text) || { count: 1, sides: 6, plus: 0 };
  const count = Math.min(40, d.count * (critical ? 2 : 1));
  let total = d.plus;
  for (let i = 0; i < count; i++) total += rollDie(rng, d.sides);
  return Math.max(0, total);
}

export function attack(world, attacker, defender, options = {}) {
  const weapon = attacker?.attack && typeof attacker.attack === 'object' ? attacker.attack : { name: '攻擊', bonus: 0, damage: '1d6' };
  const bonus = int(weapon.bonus, 0);
  const ac = clamp(defender?.ac, 1, 30, 10);
  const adv = effectiveAdv(attacker, options?.adv);
  const rolled = rollD20(options?.rng, adv);
  const natural = rolled.used;
  const total = natural + bonus;
  const success = natural === 20 ? true : natural === 1 ? false : total >= ac;
  const crit = natural === 20 ? 'hit' : natural === 1 ? 'miss' : null;
  let damageDone = 0;
  if (success) {
    damageDone = rollDamage(weapon.damage, options?.rng, crit === 'hit');
    const hp = Math.max(0, num(defender?.hp, 0) - damageDone);
    if (defender && typeof defender === 'object') {
      defender.hp = hp;
      if (hp === 0 && 'status' in defender && defender.status !== 'dead') {
        defender.status = 'down';
        defender.death = { ok: 0, fail: 0 };
      }
    }
  }
  return {
    kind: 'attack', actor: cleanText(attacker?.name, '攻擊者'), target: cleanText(defender?.name, '目標'), label: cleanText(weapon.name, '攻擊'),
    die: 'd20', dice: rolled.dice, used: natural, adv, parts: [{ name: '命中', value: bonus }], bonus,
    total, dc: ac, success, crit, ...(success ? { damage: damageDone } : {}),
  };
}

function cleanFoe(raw, i) {
  const hp = clamp(raw?.hp, 4, 40, 10);
  const damage = validDamage(raw?.attack?.damage, 10)?.text || '1d6+0';
  return {
    id: cleanText(raw?.id, `foe-${i + 1}`),
    name: cleanText(raw?.name, `敵人${i + 1}`).slice(0, 30),
    hp,
    maxHp: hp,
    ac: clamp(raw?.ac, 8, 18, 10),
    dex: clamp(raw?.dex, 20, 90, 50),
    attack: {
      name: cleanText(raw?.attack?.name, '攻擊').slice(0, 30),
      bonus: clamp(raw?.attack?.bonus, 0, 7, 0),
      damage,
    },
  };
}

export function startCombat(party, foes, rng, system = 'dnd') {
  const pcs = Array.isArray(party) ? party.filter((p) => p && typeof p === 'object') : [];
  const cleanFoes = (Array.isArray(foes) ? foes : []).filter((f) => f && typeof f === 'object').slice(0, 4).map(cleanFoe);
  const coc = system === 'coc';
  const entries = [];
  pcs.forEach((pc, i) => entries.push({
    id: cleanText(pc.id, `pc-${i + 1}`), name: cleanText(pc.name, `隊員${i + 1}`), side: 'pc',
    init: coc ? int(pc.attrs?.dex, 50) : rollDie(rng, 20) + modifier(pc.attrs?.dex ?? 10),
  }));
  cleanFoes.forEach((foe) => entries.push({
    id: foe.id, name: foe.name, side: 'foe', init: coc ? foe.dex : rollDie(rng, 20),
  }));
  entries.sort((a, b) => b.init - a.init);
  return { round: 1, idx: 0, order: entries, foes: cleanFoes };
}

export function damage(char, n) {
  if (!char || typeof char !== 'object') return char;
  const amount = Math.max(0, int(n, 0));
  char.hp = Math.max(0, int(char.hp, 0) - amount);
  if (char.hp === 0 && char.status !== 'dead') {
    char.status = 'down';
    char.death = { ok: 0, fail: 0 };
  }
  return char;
}

export function heal(char, n) {
  if (!char || typeof char !== 'object') return char;
  const amount = Math.max(0, int(n, 0));
  if (amount > 0 && char.status !== 'dead' && char.status !== 'insane') {
    const wasZero = int(char.hp, 0) === 0;
    char.hp = Math.min(int(char.maxHp, 1), int(char.hp, 0) + amount);
    if (wasZero && char.hp > 0) {
      char.status = 'alive';
      char.death = { ok: 0, fail: 0 };
    }
  }
  return char;
}

export function loseSan(char, n) {
  if (!char || typeof char !== 'object' || char.san === null) return char;
  const amount = Math.max(0, int(n, 0));
  char.san = Math.max(0, int(char.san, 0) - amount);
  if (char.san === 0) char.status = 'insane';
  return char;
}

export function sanLoss(char, n) {
  if (!char || typeof char !== 'object' || char.san === null) return char;
  const amount = Math.max(0, int(n, 0));
  if (amount >= 5 && !char.conditions.includes('臨時瘋狂')) char.conditions.push('臨時瘋狂');
  return loseSan(char, amount);
}

export function deathSave(char, rng) {
  const natural = rollDie(rng, 20);
  char.death = char.death && typeof char.death === 'object' ? char.death : { ok: 0, fail: 0 };
  let success = natural >= 10;
  if (natural === 20) {
    char.hp = 1;
    char.status = 'alive';
    char.death = { ok: 0, fail: 0 };
    success = true;
  } else if (natural === 1) {
    char.death.fail += 2;
    success = false;
  } else if (success) {
    char.death.ok += 1;
  } else {
    char.death.fail += 1;
  }
  if (natural !== 20 && char.death.ok >= 3) {
    char.hp = 1;
    char.status = 'alive';
    char.death = { ok: 0, fail: 0 };
  } else if (char.death.fail >= 3) {
    char.hp = 0;
    char.status = 'dead';
    char.afterlife = afterlife(char.align);
  }
  return {
    kind: 'death', actor: cleanText(char?.name, '角色'), label: '死亡豁免', die: 'd20', dice: [natural], used: natural,
    adv: 'none', parts: [], bonus: 0, total: natural, dc: 10, success,
    crit: natural === 20 ? 'hit' : natural === 1 ? 'miss' : null,
  };
}

function growCocSkills(world, char, rng) {
  const marks = Object.keys(char.marks || {});
  let grown = 0;
  for (const key of marks) {
    const skill = findSkill(world, key);
    const base = Math.max(0, int(skill.base, 0));
    const points = Math.max(0, int(char.skills?.[key], 0));
    const target = Math.min(90, base + points);
    if (target < 90 && rollDie(rng, 100) > target) {
      const room = 90 - target;
      const gain = Math.min(room, rollDie(rng, 10));
      char.skills[key] = Math.min(70, points + gain);
      grown += gain;
    }
    delete char.marks[key];
  }
  return grown;
}

function syncDivinePenalty(char) {
  if (char?.baseClass !== 'cleric' && char?.baseClass !== 'paladin') return;
  char.conditions = Array.isArray(char.conditions) ? char.conditions : [];
  char.slots = char.slots && typeof char.slots === 'object' ? char.slots : { now: 0, max: 0 };
  const start = char.startAlign || char.align || {};
  const now = char.align || {};
  const distance = Math.abs(alignAxis(now.law) - alignAxis(start.law)) + Math.abs(alignAxis(now.moral) - alignAxis(start.moral));
  const weak = char.conditions.includes('神術衰弱');
  if (distance >= 2 && !weak) {
    char.conditions.push('神術衰弱');
    char.slots.max = Math.max(0, int(char.slots.max, 0) - 1);
    char.slots.now = Math.min(char.slots.max, int(char.slots.now, 0));
  } else if (distance <= 1 && weak) {
    char.conditions = char.conditions.filter((c) => c !== '神術衰弱');
    char.slots.max = Math.min(6, int(char.slots.max, 0) + 1);
    char.slots.now = Math.min(char.slots.max, int(char.slots.now, 0) + 1);
  }
}

export function rest(world, char, type, rng) {
  const isLong = type === 'long';
  let text;
  if (isLong) {
    char.hp = int(char.maxHp, char.hp || 1);
    char.slots.now = int(char.slots?.max, 0);
    char.conditions = (Array.isArray(char.conditions) ? char.conditions : []).filter((c) => c === '神術衰弱');
    syncDivinePenalty(char);
    if (char.status === 'down') char.status = 'alive';
    text = `${char.name}完成長休，生命與法術位完全恢復`;
    if (world?.system === 'coc') {
      const grown = growCocSkills(world, char, rng);
      if (grown > 0) text += `，磨練後的技能成長了 ${grown} 點`;
    }
  } else {
    heal(char, Math.ceil(int(char.maxHp, 1) / 2));
    if (char.slots && char.slots.max > 0) char.slots.now = Math.min(char.slots.max, int(char.slots.now, 0) + 1);
    text = `${char.name}完成短休，恢復部分生命與一個法術位`;
  }
  if (rollDie(rng, 20) >= 15 && Array.isArray(world?.events) && world.events.length) {
    const event = world.events[Math.floor(unit(rng) * world.events.length)];
    text += `。途中發生事件：${event}`;
  }
  return text;
}

function hitDieFor(world, char) {
  return world?.system === 'dnd' ? (CLASSES[char?.baseClass]?.hitDie || 8) : 8;
}

export function gainXp(world, char, n) {
  if (!char || typeof char !== 'object') return null;
  char.xp = Math.max(0, int(char.xp, 0) + Math.max(0, int(n, 0)));
  let leveled = false;
  while (char.level < 6 && char.xp >= XP_NEXT[char.level - 1]) {
    char.level += 1;
    leveled = true;
    // 克蘇魯的屬性是百分制，套 D&D 的體質加成會一次多出三十幾點；生命值約 10 出頭，每級加 1。
    const gain = world?.system === 'coc' ? 1 : Math.max(1, Math.ceil(hitDieFor(world, char) / 2) + modifier(char.attrs?.con ?? 10));
    char.maxHp += gain;
    char.hp += gain;
    if (char.slots?.max > 0) {
      char.slots.max = Math.min(6, char.slots.max + 1);
      char.slots.now = Math.min(char.slots.max, int(char.slots.now, 0) + 1);
    }
  }
  char.xpNext = char.level < 6 ? XP_NEXT[char.level - 1] : null;
  return leveled ? `${char.name}升到 ${char.level} 級，生命上限提高` : null;
}

export function shiftAlign(char, delta = {}) {
  if (!char || typeof char !== 'object') return null;
  const old = { law: alignAxis(char.align?.law), moral: alignAxis(char.align?.moral) };
  char.align = { ...old };
  const dl = alignAxis(delta.law);
  const dm = alignAxis(delta.moral);
  const next = {
    law: clamp(old.law + dl, -1, 1, 0),
    moral: clamp(old.moral + dm, -1, 1, 0),
  };
  if (next.law === old.law && next.moral === old.moral) return null;
  const from = alignName(old);
  const to = alignName(next);
  char.align = next;
  syncDivinePenalty(char);
  return { from, to };
}

export function afterlife(align = {}) {
  const law = alignAxis(align.law);
  const moral = alignAxis(align.moral);
  if (law === 1 && moral === 1) return '晨曦聖山';
  if (law === 0 && moral === 1) return '和風原野';
  if (law === -1 && moral === 1) return '星語林境';
  if (law === 1 && moral === 0) return '秩序鐘城';
  if (law === 0 && moral === 0) return '無垢中庭';
  if (law === -1 && moral === 0) return '迷霧荒野';
  if (law === 1 && moral === -1) return '暮鐘幽境';
  if (law === 0 && moral === -1) return '灰影深谷';
  return '裂焰深淵';
}

export { CONDITIONS };
