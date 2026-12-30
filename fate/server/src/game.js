import { WORLDS } from './worlds.js';
import * as R from './rules.js';
import { makeGM, failLead, hiddenQuestNames, validateQuestData, inventsCause, stripInventedCauses, revealsTruth, isQuestionText } from './gm.js';
import { toTW } from '../vendor/opencc.mjs';

const JSONH = { 'content-type': 'application/json; charset=utf-8' };
const ORIGINS = new Set(['https://buffet.loc.cc', 'https://www.buffet.loc.cc', 'http://127.0.0.1:8799']);
const MAX_BODY = 16 * 1024;
const MINUTE = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;
const VALID_CONDITIONS = new Set(['中毒', '倒地', '束縛', '恐慌', '魅惑', '目盲', '臨時瘋狂', '神術衰弱']);
const QUEST_KINDS = ['陰謀調查', '戰鬥', '解謎', '沒有陰謀'];

const clone = (x) => JSON.parse(JSON.stringify(x));
const text = (v, max = 0) => {
  const s = typeof v === 'string' ? v.trim() : '';
  return max > 0 ? s.slice(0, max) : s;
};
const num = (v, fallback = 0) => Number.isFinite(Number(v)) ? Number(v) : fallback;
const int = (v, fallback = 0) => Math.trunc(num(v, fallback));
const clamp = (v, lo, hi, fallback = lo) => Math.min(hi, Math.max(lo, num(v, fallback)));
const nlen = (s) => String(s || '').replace(/\s/g, '').length;
const cutChars = (value, max) => Array.from(String(value || '')).slice(0, max).join('');
const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
// id 的序號放模組層級：同一程序裡多次 createGame（測試重開、伺服器重建）也不會產生重複 id。
let idSerial = 0;

function firstSentence(value) {
  const s = String(value || '').replace(/\s+/g, ' ').trim();
  const match = s.match(/^[^。！？!?]*[。！？!?]/);
  return (match ? match[0] : s).trim();
}

function fnv1a(input) {
  let a = 0x811c9dc5;
  let b = 0x811c9dc5;
  const s = String(input);
  for (let i = 0; i < s.length; i++) {
    a ^= s.charCodeAt(i);
    a = Math.imul(a, 0x01000193) >>> 0;
    b ^= s.charCodeAt(s.length - 1 - i) + 0x9e3779b9;
    b = Math.imul(b, 0x01000193) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

function cutNarrative(value) {
  let s = R.cleanPunctuation(toTW(String(value || '').replace(/\r/g, '').trim()));
  if (!s) throw new Error('empty narrative');
  if (nlen(s) > 300) {
    let count = 0;
    let end = 0;
    for (let i = 0; i < s.length && count < 300; i++) {
      if (!/\s/.test(s[i])) count += 1;
      end = i + 1;
    }
    let cut = s.slice(0, end);
    const last = Math.max(cut.lastIndexOf('。'), cut.lastIndexOf('！'), cut.lastIndexOf('？'));
    if (last >= 0 && nlen(cut.slice(0, last + 1)) >= 150) cut = cut.slice(0, last + 1);
    s = cut;
  }
  return s;
}

function normalizeVerdict(raw) {
  const result = typeof raw?.verdict === 'string' ? raw.verdict : raw?.verdict?.result;
  const reason = text(typeof raw?.verdict === 'object' && raw.verdict?.reason ? raw.verdict.reason : raw?.reason, 120) || '世界沒有答應這個要求。';
  return {
    result: ['accept', 'partial', 'twist', 'reject'].includes(result) ? result : 'twist',
    reason: toTW(reason),
  };
}

function errorInfo(code, message, status = 400, extra = {}) {
  return { code, message, status, extra };
}

function throwErr(code, message, status = 400, extra = {}) {
  throw Object.assign(new Error(message), { api: { code, message, status, extra } });
}

function parsePath(url) {
  const u = new URL(url);
  return { path: u.pathname, search: u.searchParams };
}

function turnPublic(t) {
  return {
    id: t.id,
    type: t.type,
    by: t.by,
    characterId: t.characterId ?? null,
    step: t.input?.step === true,
    text: t.text,
    status: t.status,
    rolls: t.rolls || [],
    verdict: t.verdict ?? null,
    narrative: R.cleanPunctuation(t.narrative || ''),
    notices: (t.notices || []).map((notice) => ({ ...notice, text: R.cleanPunctuation(notice?.text || '') })),
    engine: t.engine || '',
    at: t.at,
  };
}

// 模型常把 key 寫成中文名或「persuasion（說服）」，統一換回 key。
export function keyOf(list, value) {
  const v = String(value || '').trim();
  const l = v.toLowerCase();
  const hit = (list || []).find((x) => x.key.toLowerCase() === l || x.name === v)
    || (list || []).find((x) => v.includes(x.name) || l.split(/[^a-z_]+/).includes(x.key.toLowerCase()));
  return hit ? hit.key : v.slice(0, 40);
}

// 模型給的技能不在這個世界時，從玩家的話挑一個，不讓代號漏到畫面。
export function pickSkill(world, value, said) {
  const skills = world?.skills || [];
  const key = keyOf(skills, value);
  if (skills.some((x) => x.key === key)) return key;
  const t = String(said || '');
  const named = skills.find((x) => t.includes(x.name));
  if (named) return named.key;
  const wants = [
    [/偷偷|悄悄|躲|潛|溜|放輕/, ['stealth']],
    [/說服|談|求|勸|商量/, ['persuasion', 'negotiation', 'persuade']],
    [/騙|假裝|謊/, ['deception', 'charm']],
    [/爬|攀|划|跳|推|搬|擋|跑|追|游/, ['athletics', 'dodge']],
  ];
  for (const [re, keys] of wants) {
    const hit = re.test(t) && skills.find((x) => keys.includes(x.key));
    if (hit) return hit.key;
  }
  return (skills.find((x) => ['investigation', 'perception'].includes(x.key)) || skills[0])?.key;
}

function skillForJudgment(world, value, said) {
  const picked = pickSkill(world, value, said);
  if (world?.system !== 'coc' || !/注射|打針|針劑|包紮|縫合|止血/.test(String(said || ''))) return picked;
  if (!['listen', 'investigation', 'spot'].includes(keyOf(world.skills, picked))) return picked;
  const medical = (world.skills || []).find((x) => x.key === 'medicine' || /醫/.test(x.name));
  return medical?.key || picked;
}

const QUICK_NAMES = { death: '死亡豁免', aid: '救援', short: '短休', long: '長休', buy: '購買', sell: '賣出', use: '使用物品' };

const PLACEHOLDER_VALUES = new Set([
  '一件20字內物品', '20字內物品', '物品名', '狀態', '敵人', '地點', '時間', '備註', '線索', '已完成線索',
  'NPC', '陣營', '原因', '他現在在哪裡，15字內', '他公開的身分，12字內', '物品或地點的名字', '現在的狀態', '這回合改變了什麼，40字內一句',
  '動詞開頭的具體下一步，24字內', '再給第二個手段不同的下一步', '再給第三個扣住現場人或物的下一步',
]);

export function isPlaceholderText(value) {
  const compact = String(value || '').trim().replace(/\s+/g, '');
  return PLACEHOLDER_VALUES.has(compact) || PLACEHOLDER_VALUES.has(compact.toUpperCase());
}

function modelText(value, max = 0) {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw || isPlaceholderText(raw)) return '';
  return text(raw, max);
}

function cleanStakes(value) {
  const clean = modelText(value);
  return clean ? toTW(cutChars(clean, 30)) : '';
}

// 備援：模型沒看出來時，只認字面上毫無疑問的攻擊。逐個短句看，拿不準就不算。
const NOT_STRIKE = /[不別勿沒躲避閃擋等趁]|停止|住手|阻止|防止|防禦|防備|假裝|佯裝|裝作|威脅|觀察|打量|打聽|打開|看|聽|問|說服|勸|叫|拔出|模式|空檔|刺[探耳眼青激繡客鼻]|(砍|切|割)斷|(門|桌|椅|窗|牆|鎖|繩|箱|櫃|板|柱|石頭|玻璃|機器|控制[台檯]|道具)[^的]{0,2}$/;
const STRIKE = /攻擊|襲擊|開槍|開火|射擊|射向|射殺|毆打|刺[下進向穿中他她牠它]|[刺砍劈斬捅揍砸踢踹][^，。]{0,8}[他她牠它]|(用|揮|舉|拿|掄)[^，。]{1,8}[刺砍劈斬捅揍砸打敲踢][^，。]{0,10}(他|她|牠|它|頭|臉|手|腳|腿|胸|背|肩|喉|膝)|[朝向對往][^，。]{1,10}(刺|砍|劈|斬|捅|揮拳|射)|揮[劍刀斧][砍劈斬刺向]|一[拳刀劍腳槍][^，。]{0,3}[揍打砍刺劈踢踹]/;
export function isAttackText(value) {
  const s = String(value || '').trim().replace(/毫不|不留情|不停/g, '');
  if (!s || /[?？]/.test(s)) return false;
  return s.split(/[，。；！、,.;!\s]+/).some((part) => STRIKE.test(part) && !NOT_STRIKE.test(part));
}

export function isThreatText(value) {
  return /威脅|恐嚇|恫嚇|逼問|逼迫|脅迫|拷問/.test(String(value || ''));
}

// 模型常把有代價的大事判成 free；只補很明確的動作，問句與否定不算。
export function isRiskyText(value) {
  const s = String(value || '');
  if (/[？?嗎呢]\s*$/.test(s) || /^(問|詢問|請教|打聽)/.test(s)) return false;
  return /(?<![不沒別])(?<!不[想敢要會願]|別再|沒有)(?:擋住|擋下|攔住|搶救|救出|救起|救回|去救|談條件|討價還價|說服|哄騙|欺騙|偷走|偷拿|潛入|溜進|溜過|闖進|闖過|撬開|追上|甩開|攀上|爬上|跳過|衝進|逃離|逃出|突圍|拆掉(?!信|包裝|封)|拆除|解除(?!誤會|疑慮)|撲滅|滅火|談判(?!桌)|交涉|搶下|搶走|搶回|引開)/.test(s);
}

export function horrorLevel(value) {
  const s = String(value || '').trim();
  if (!s || /[?？]/.test(s) || /[嗎呢]\s*$/.test(s) || /^(?:問|詢問|打聽)/.test(s)) return 'none';
  const contactRe = /凝視|直視|檢查|掀開|靠近|面對|盯|望|瞪|看|翻/g;
  const indirectRe = /聽說|聽|說起|說|講|問|詢問|打聽|提到|談起|告訴|描述|傳說|寫著|寫道/;
  const majorRe = /怪物|活屍|觸手|邪神|巨大[^，。；、\s]{0,8}(?:眼睛|眼|影子|影|生物|東西)/g;
  const depictionRe = /^的?(?:圖鑑|照片|畫像|雕像|圖畫|故事|傳說)/;
  const minorRe = /屍體|屍骸|遺體|血泊|斷肢|骷髏/g;
  const directlyContacted = (at) => {
    const before = s.slice(0, at).split(/[。！？!?；;\n]/).pop() || '';
    const contacts = [...before.matchAll(contactRe)];
    if (!contacts.length) return false;
    const contact = contacts.at(-1);
    const gap = at - (contact.index + contact[0].length);
    if (gap > 24) return false;
    const leading = before.slice(Math.max(0, contact.index - 5), contact.index);
    if (/(?:不|別|沒有|沒|未|勿|莫)(?:敢|要|去|再|曾)?$/.test(leading)) return false;
    return !indirectRe.test(before.slice(contact.index + contact[0].length));
  };
  const real = (match) => !depictionRe.test(s.slice(match.index + match[0].length));
  for (const match of s.matchAll(majorRe)) if (real(match) && directlyContacted(match.index)) return 'major';
  for (const match of s.matchAll(minorRe)) if (real(match) && directlyContacted(match.index)) return 'minor';
  return 'none';
}

function isUnarmedText(value, weaponName) {
  const s = String(value || '');
  if (!/拳|踢|踹|肘擊/.test(s)) return false;
  const weapon = String(weaponName || '').trim();
  return !weapon || !s.includes(weapon);
}

function mentionsMoney(values, currency) {
  const terms = [...new Set(['錢', '金幣', '銀元', '信用點', '報酬', '酬勞', '賞金', currency].filter(Boolean))];
  return (Array.isArray(values) ? values : [values]).some((value) => terms.some((term) => String(value || '').includes(term)));
}

function mentionsReward(value, currency) {
  const terms = [...new Set(['報酬', '酬勞', '賞金', '價錢', '價碼', '談價', '加價', '加錢', '多給', '錢', currency].filter(Boolean))];
  const source = String(value || '');
  return terms.some((term) => source.includes(term));
}

function itemMentionedIn(value, name) {
  const source = toTW(String(value || ''));
  const item = toTW(String(name || ''));
  if (!source || !item) return false;
  if (source.includes(item)) return true;
  const chars = Array.from(item);
  return chars.slice(1).some((_, i) => source.includes(chars.slice(i, i + 2).join('')));
}

function itemNamesOverlap(a, b) {
  const x = String(a || '');
  const y = String(b || '');
  return !!x && !!y && (x === y || x.includes(y) || y.includes(x));
}

const CONSUMABLE_NAME = /針劑|嗎啡|藥|繃帶|紗布|火把|火柴|香菸|子彈|炸藥|酒|油|乾糧|口糧/;
const CONSUMABLE_USE = /全數|整管|整瓶|注射|喝下|喝光|吞下|用完|用盡|耗盡|倒光|灑光|全灑|燒完|打碎|摔碎/;
const CONSUMABLE_NEGATION = /沒有|還沒|差點|險些/;
const ITEM_SPEND_EVENT = /用掉|用完|用盡|耗盡|注射|喝下|喝光|吞下|倒光|灑光|全灑|燒完|打碎|摔碎|送給|交給|遞給|給了|贈送|丟掉|扔掉|拋棄|弄丟|丟失|遺失/;

function npcNameParts(value) {
  const raw = String(value || '').trim();
  const match = raw.match(/[，,、（(：:]/);
  if (!match) return { name: raw, who: '' };
  return {
    name: raw.slice(0, match.index).trim(),
    who: raw.slice(match.index + 1).trim().replace(/[）)]+$/u, '').trim(),
  };
}

function punctuatedTruth(lines) {
  return (Array.isArray(lines) ? lines : []).map((line) => {
    const clean = String(line || '').trim().replace(/[，、；：,.;:]+$/u, '');
    return clean ? clean + (/[。！？!?]$/u.test(clean) ? '' : '。') : '';
  }).filter(Boolean).join('');
}

// 回顧與保底共用的委託結果格式化：缺目標時用「這份委託」，沒有真相就省略那一行。
function questResultLines(quest) {
  const goal = text(quest?.goal) || '這份委託';
  const consequence = punctuatedTruth([quest?.consequence].filter((x) => text(x)));
  const outcome = quest?.status === 'done'
    ? `委託「${goal}」完成了。`
    : `委託「${goal}」沒有完成${consequence ? `：${consequence}` : '。'}`;
  const truth = (Array.isArray(quest?.truth) ? quest.truth : []).filter((x) => text(x));
  return { outcome, truth: truth.length ? punctuatedTruth(truth) : '' };
}

// 真相揭露前要擋住的內容來源：前情、下一步與線索都不能說出真相。
function questTruthLines(thread) {
  const quest = thread?.state?.quest;
  if (!quest || quest.status === 'done') return [];
  return (Array.isArray(quest.truth) ? quest.truth : []).filter((x) => typeof x === 'string' && x.trim());
}

const ENDING_CAUSE_CLAIM = /來自|因為|所以|因此|由於|導致|造成|源自|緣於|歸因|起因|緣故|緣由|真相|其實|實際上|原來|無關|難怪|原因|怎麼回事|怎麼會|為何|為什麼|兇手|凶手|犯人|元兇|元凶|幕後|主使|黑手|內鬼/u;

// 結局的原因、責任人、成敗與後果由伺服器寫，模型只寫餘波與心情；
// 模型仍寫到原因或真相的句子不留，刪完不夠就整段用伺服器保底。
function stripEndingCauseClaims(thread, narrative) {
  const quest = thread?.state?.quest;
  if (!quest) return narrative;
  const truth = (Array.isArray(quest.truth) ? quest.truth : []).filter((x) => typeof x === 'string' && x.trim());
  return filterSentences(narrative, (sentence) => {
    if (truth.length && revealsTruth(sentence, truth)) return true;
    return ENDING_CAUSE_CLAIM.test(sentence);
  });
}

function proofMatches(proof, narrative) {
  const compact = (value) => Array.from(toTW(String(value || '')).replace(/[\p{P}\s]/gu, '')).join('');
  const quoted = compact(proof);
  return quoted.length >= 6 && compact(narrative).includes(quoted);
}

function fixUnclosedQuotes(value, names = []) {
  const wanted = (Array.isArray(names) ? names : []).map((x) => String(x || '')).filter(Boolean);
  const fixParagraph = (paragraph) => {
    let out = '';
    let depth = 0;
    for (const ch of String(paragraph || '')) {
      if (ch === '「') {
        depth += 1;
        out += ch;
      } else if (ch === '」') {
        if (depth > 0) {
          depth -= 1;
          out += ch;
        }
      } else out += ch;
    }
    for (;;) {
      const openStack = [];
      let openDepth = 0;
      for (let i = 0; i < out.length; i++) {
        if (out[i] === '「') {
          openStack.push(i);
          openDepth += 1;
        } else if (out[i] === '」' && openDepth > 0) {
          openStack.pop();
          openDepth -= 1;
        }
      }
      if (!openStack.length) return out;
      const openAt = openStack[0];
      let insertAt = -1;
      for (let i = openAt + 1; i < out.length; i++) {
        if (!'。！？!?'.includes(out[i])) continue;
        let end = out.length;
        for (let j = i + 1; j < out.length; j++) {
          if ('。！？!?'.includes(out[j])) {
            end = j;
            break;
          }
        }
        const nextSentence = out.slice(i + 1, end);
        if (nextSentence.includes('這回合') || wanted.some((name) => nextSentence.includes(name))) {
          insertAt = i + 1;
          break;
        }
      }
      if (insertAt < 0) insertAt = out.length;
      out = out.slice(0, insertAt) + '」' + out.slice(insertAt);
    }
  };
  return String(value || '').split('\n').map(fixParagraph).join('\n');
}

function splitSentences(value) {
  const s = String(value || '').replace(/\s+/g, ' ').trim();
  const out = [];
  let start = 0;
  let corner = 0;
  let book = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '「') corner += 1;
    else if (ch === '」') {
      corner = Math.max(0, corner - 1);
      if (corner === 0 && book === 0 && '。！？!?'.includes(s[i - 1] || '')) {
        const part = s.slice(start, i + 1).trim();
        if (part) out.push(part);
        start = i + 1;
      }
    } else if (ch === '『') book += 1;
    else if (ch === '』') {
      book = Math.max(0, book - 1);
      if (corner === 0 && book === 0 && '。！？!?'.includes(s[i - 1] || '')) {
        const part = s.slice(start, i + 1).trim();
        if (part) out.push(part);
        start = i + 1;
      }
    } else if ('。！？!?'.includes(ch) && corner === 0 && book === 0) {
      const part = s.slice(start, i + 1).trim();
      if (part) out.push(part);
      start = i + 1;
    }
  }
  const rest = s.slice(start).trim();
  if (rest) out.push(rest);
  return out;
}

// 沒有法術位上限的角色不會施法，AI 判成施法時改走一般判定，不讓他必定失敗。
export function judgedKindFor(judgment, char) {
  const kind = ['free', 'check', 'attack', 'cast', 'save'].includes(judgment?.kind) ? judgment.kind : 'check';
  return kind === 'cast' && int(char?.slots?.max, 0) <= 0 ? 'check' : kind;
}

function repeatChars(value) {
  return Array.from(String(value || '').replace(/[^\p{L}\p{N}]/gu, ''));
}

function repeatGrams(value) {
  const chars = repeatChars(value);
  return new Set(chars.slice(2).map((_, i) => chars.slice(i, i + 3).join('')));
}

function repeatCompact(value) {
  return repeatChars(value).join('');
}

function quotedLines(value) {
  const out = [];
  for (const match of String(value || '').matchAll(/「([^」]+)」/g)) {
    const inner = String(match[1] || '').trim();
    if (Array.from(inner.replace(/\s/g, '')).length >= 8) out.push(inner);
  }
  return out;
}

// 模型偶爾把後台的判斷寫進故事（「這回合的敘事已完成…符合完成條件」），整句拿掉；台詞不動。
const BACKSTAGE = /[這本]回合|敘事|完成條件|目前目標|這一段目標|stageDone|proof|JSON/;
export function stripBackstage(narrative) {
  const sentences = splitSentences(narrative);
  const kept = sentences.filter((sentence) => !BACKSTAGE.test(sentence.replace(/「[^」]*」/g, '')));
  return kept.length === sentences.length ? narrative : kept.join('');
}

function removeRepeatedSentences(thread, narrative) {
  const priorSentences = [];
  const priorText = [];
  for (const turn of (thread.turns || []).filter((t) => t.status === 'done' && t.narrative).slice(-6)) {
    priorText.push(repeatCompact(turn.narrative));
    for (const sentence of splitSentences(turn.narrative)) {
      if (Array.from(sentence.replace(/\s/g, '')).length >= 10) priorSentences.push(repeatGrams(sentence));
    }
  }
  const repeated = (sentence) => {
    if (quotedLines(sentence).some((quote) => {
      const compact = repeatCompact(quote);
      return compact && priorText.some((textValue) => textValue.includes(compact));
    })) return true;
    if (Array.from(sentence.replace(/\s/g, '')).length < 10) return false;
    const now = repeatGrams(sentence);
    if (!now.size) return false;
    for (const before of priorSentences) {
      let same = 0;
      for (const gram of now) if (before.has(gram)) same += 1;
      if (same / now.size >= 0.7) return true;
    }
    return false;
  };
  const sentences = splitSentences(narrative);
  const kept = sentences.filter((sentence) => !repeated(sentence));
  if (kept.length === sentences.length) return narrative;
  const joined = kept.join('');
  return nlen(joined) >= 80 ? joined : narrative;
}

const ATTACK_MISS_WRITTEN = /未能觸及|沒有任何反應|沒有命中|未命中|沒打中|沒被打中|並未擊中|沒有擊中|落空|撲空|毫髮無傷|毫髮未傷|擦過空氣|只劃過|只擦過|只擦破|只劃破|側身一閃|偏頭避|避開|閃開/;
const ATTACK_WOUND_WRITTEN = /刺進|刺入|砍中|劈中|擊中|命中|打中|鮮血|血流|受傷|傷口|打傷|重創|撕裂|骨折|踉蹌|倒下|倒地/;
const ATTACK_OUTCOME_VERB = /刺進|刺入|刺穿|砍中|劈中|擊中|命中|打中|打傷|砍傷|抓傷|咬住|撕裂/;
const ATTACK_ACT_VERB = /揮|砍|劈|斬|刺|捅|戳|揍|砸|打|敲|踢|踹|射|咬|抓|撕|撲|襲|擊|攻/;

function attackRollList(attackRolls) {
  return (Array.isArray(attackRolls) ? attackRolls : []).filter((roll) => roll?.kind === 'attack');
}

function mixedAttackContradictionIndexes(narrative, attackRolls) {
  const sentences = splitSentences(narrative);
  const joined = sentences.join('');
  const starts = [];
  let at = 0;
  for (const sentence of sentences) {
    starts.push(at);
    at += sentence.length;
  }
  const hitTargets = new Set(attackRolls.filter((roll) => roll.success === true).map((roll) => String(roll.target || '')).filter(Boolean));
  const missTargets = new Set(attackRolls.filter((roll) => roll.success !== true).map((roll) => String(roll.target || '')).filter(Boolean));
  const names = [...new Set(attackRolls.flatMap((roll) => [roll.actor, roll.target]).map((x) => String(x || '')).filter(Boolean))]
    .sort((a, b) => b.length - a.length);
  const bad = [];
  sentences.forEach((sentence, index) => {
    const missAtInSentence = sentence.search(ATTACK_MISS_WRITTEN);
    if (missAtInSentence < 0) return;
    const missAt = starts[index] + missAtInSentence;
    let person = '';
    let personAt = -1;
    for (const name of names) {
      const found = joined.lastIndexOf(name, Math.max(0, missAt - 1));
      if (found > personAt) {
        person = name;
        personAt = found;
      }
    }
    if (person && hitTargets.has(person) && !missTargets.has(person)) bad.push(index);
  });
  return bad;
}

function negatedAttackOutcome(sentence, index) {
  const before = sentence.slice(Math.max(0, index - 7), index);
  return /(?:沒有|沒被|並未|並不|未能|不曾|未曾|沒|未|不)[^，。；！？]{0,3}$/u.test(before);
}

function unnegatedWoundIn(sentence) {
  const re = new RegExp(ATTACK_WOUND_WRITTEN.source, 'g');
  for (const match of sentence.matchAll(re)) {
    if (!negatedAttackOutcome(sentence, match.index)) return true;
  }
  return false;
}

function attackParticipants(rolls) {
  return [...new Set(rolls.flatMap((roll) => [roll.actor, roll.target]).map((x) => String(x || '')).filter(Boolean))]
    .sort((a, b) => b.length - a.length);
}

function attackReferenceTokens(names) {
  return [...new Set([...names, '我', '你', '他', '她', '牠', '它'])].sort((a, b) => b.length - a.length);
}

function resolveAttackReference(token, primaryActor, lastFocus) {
  if (token === '我' || token === '你') return primaryActor || token;
  if (/^[他她牠它]$/u.test(token)) return lastFocus || token;
  return token;
}

function attackTargetOf(rolls, attacker, sentence = '') {
  const mine = (rolls || []).filter((roll) => roll?.actor === attacker);
  return mine.find((roll) => roll.target && sentence.includes(roll.target))?.target || mine[0]?.target || '';
}

function explicitAttackVictim(sentence, names, primaryActor, lastFocus) {
  const tokens = attackReferenceTokens(names);
  const resolve = (token) => resolveAttackReference(token, primaryActor, lastFocus);
  const outcome = new RegExp(ATTACK_OUTCOME_VERB.source, 'g');
  for (const match of sentence.matchAll(outcome)) {
    const rest = sentence.slice(match.index + match[0].length, match.index + match[0].length + 14).replace(/^了/u, '');
    for (const token of tokens) {
      if (rest.startsWith(token)) return resolve(token);
    }
  }
  for (const token of tokens) {
    let at = -1;
    while ((at = sentence.indexOf(token, at + 1)) >= 0) {
      const after = sentence.slice(at + token.length, at + token.length + 20);
      if (/^的(?:傷口|傷|手臂|胳膊|肩膀|肩|胸口|胸膛|背|腿|腳|脚|頭|頭部|臉|臉頰|喉嚨|脖子|頸|腹部|肚子|身體|翅膀|翼|血)/u.test(after)) return resolve(token);
      if (/^(?:受傷|被打傷|倒下|倒地|踉蹌|血流|鮮血|吐血)/u.test(after)) return resolve(token);
      if (/^(?:尖叫|後退|倒退|昏倒)/u.test(after) && unnegatedWoundIn(sentence)) return resolve(token);
    }
  }
  return '';
}

function explicitAttackAttacker(sentence, names, primaryActor, lastFocus) {
  const tokens = attackReferenceTokens(names);
  for (const token of tokens) {
    let at = -1;
    while ((at = sentence.indexOf(token, at + 1)) >= 0) {
      const after = sentence.slice(at + token.length, at + token.length + 14);
      if (/^的(?:傷口|手臂|肩膀|胸口|胸膛|背|腿|腳|脚|頭|臉|喉嚨|身體|翅膀|血)/u.test(after)) continue;
      if (/^(?:受傷|被打傷|倒下|倒地|踉蹌|血流|鮮血|吐血|尖叫|後退)/u.test(after)) continue;
      const act = new RegExp(`^.{0,5}(?:${ATTACK_ACT_VERB.source})`, 'u');
      if (act.test(after)) return resolveAttackReference(token, primaryActor, lastFocus);
    }
  }
  return '';
}

// 落空卻寫出傷勢時，先找受傷的是誰。受傷者必須是某個真的被命中的目標；
// 「我／你」或名字後面接揮砍刺等出手動詞時是攻擊者，不把攻擊者誤當受害者。
function woundAttackContradictionIndexes(narrative, attackRolls) {
  const rolls = attackRollList(attackRolls);
  if (!rolls.length) return [];
  const hitTargets = new Set(rolls.filter((roll) => roll.success === true).map((roll) => String(roll.target || '')).filter(Boolean));
  const missTargets = new Set(rolls.filter((roll) => roll.success !== true).map((roll) => String(roll.target || '')).filter(Boolean));
  if (!missTargets.size) return [];
  const allMiss = rolls.every((roll) => roll.success !== true);
  const names = attackParticipants(rolls);
  const primaryActor = String(rolls[0]?.actor || '');
  const sentences = splitSentences(narrative);
  const bad = [];
  let contextVictim = '';
  let contextAttacker = '';
  let lastFocus = '';
  sentences.forEach((sentence, index) => {
    const attacker = explicitAttackAttacker(sentence, names, primaryActor, lastFocus);
    const directedTarget = attacker ? attackTargetOf(rolls, attacker, sentence) : '';
    let victim = '';
    if (unnegatedWoundIn(sentence)) {
      victim = explicitAttackVictim(sentence, names, primaryActor, lastFocus)
        || directedTarget
        || contextVictim
        || (contextAttacker ? attackTargetOf(rolls, contextAttacker, sentence) : '')
        || lastFocus;
      if (victim && missTargets.has(victim) && !hitTargets.has(victim)) bad.push(index);
      else if (!victim && allMiss) bad.push(index);
    }
    if (attacker) {
      contextAttacker = attacker;
      if (directedTarget) contextVictim = directedTarget;
    }
    if (victim) contextVictim = victim;
    for (const name of names) if (sentence.includes(name)) lastFocus = name;
  });
  return [...new Set(bad)];
}

function attackContradictionIndexes(narrative, attackRolls) {
  const rolls = attackRollList(attackRolls);
  if (!rolls.length) return [];
  const allHit = rolls.every((roll) => roll.success === true);
  const allMiss = rolls.every((roll) => roll.success !== true);
  const sentences = splitSentences(narrative);
  if (allHit) return sentences.map((sentence, i) => ATTACK_MISS_WRITTEN.test(sentence) ? i : -1).filter((i) => i >= 0);
  if (allMiss) return woundAttackContradictionIndexes(narrative, rolls);
  return [...new Set([...mixedAttackContradictionIndexes(narrative, rolls), ...woundAttackContradictionIndexes(narrative, rolls)])].sort((a, b) => a - b);
}

export function contradictsAttack(narrative, attackRolls) {
  return attackContradictionIndexes(narrative, attackRolls).length > 0;
}

const MODEL_ATTACK_OUTCOME = /未能觸及|沒有任何反應|沒有命中|未命中|沒打中|沒被打中|並未擊中|沒有擊中|落空|撲空|毫髮無傷|毫髮未傷|擦過空氣|只劃過|只擦過|只擦破|只劃破|側身一閃|偏頭避|避開|閃開|刺進|刺入|刺穿|砍中|劈中|擊中|命中|打中|鮮血|血流|受傷|傷口|打傷|砍傷|咬傷|抓傷|重創|撕裂|骨折|踉蹌|打倒|擊倒|倒下|倒地|死亡|斃命|斷氣|(?:\d+|[零〇一二兩三四五六七八九十百千]+)\s*點(?:傷害|HP|生命)/u;

function filterSentences(narrative, drop) {
  const sentences = splitSentences(narrative);
  const kept = sentences.filter((sentence) => !drop(sentence));
  if (kept.length === sentences.length) return narrative;
  return kept.join('');
}

function stripAttackOutcomeSentences(narrative) {
  return filterSentences(narrative, (sentence) => MODEL_ATTACK_OUTCOME.test(sentence));
}

// 攻擊回合的命中、落空、傷勢與倒下都由伺服器另寫；模型稿中的這類整句一律拿掉，
// 不再猜主詞是誰。舊的 contradictsAttack 仍保留給相容測試直接呼叫。
export function pruneAttackContradictions(narrative, attackRolls) {
  if (!attackRollList(attackRolls).length) return narrative;
  return stripAttackOutcomeSentences(narrative);
}

function compactFact(value) {
  return Array.from(toTW(String(value || '')).replace(/[\p{P}\s]/gu, '')).join('');
}

function factEchoed(sentence, fact) {
  const a = compactFact(sentence);
  const b = compactFact(fact);
  if (a.length < 6 || b.length < 6) return false;
  if (a.includes(b) || b.includes(a)) return true;
  const grams = (value) => new Set(Array.from(value).slice(1).map((_, i) => value.slice(i, i + 2)));
  const ga = grams(a);
  const gb = grams(b);
  if (!ga.size || !gb.size) return false;
  let same = 0;
  for (const gram of ga) if (gb.has(gram)) same += 1;
  return same / Math.min(ga.size, gb.size) >= 0.65;
}

function outcomeFactText(value) {
  const raw = toTW(String(typeof value === 'string' ? value : '').trim().replace(/\s+/g, ' '));
  const len = Array.from(raw.replace(/\s/g, '')).length;
  if (len < 6 || len > 80 || isPlaceholderText(raw)) return '';
  if (/[?？]|如果|若|一旦|可能|也許|或許|說不定|成功|失敗|判定|骰子|擲骰|尚未|還沒|不明/.test(raw)) return '';
  const clean = R.cleanPunctuation(raw).replace(/[，、；：,.;:]+$/u, '');
  return clean ? clean + (/[。！？!?]$/u.test(clean) ? '' : '。') : '';
}

function chosenOutcomeFact(judgment, success) {
  if (success !== true && success !== false) return '';
  const outcomes = judgment?.outcomes && typeof judgment.outcomes === 'object' ? judgment.outcomes : {};
  return outcomeFactText(success ? outcomes.success : outcomes.fail);
}

const SUCCESS_CLAIM = /(?<!沒有)(?<!未能)(?<!沒)(?<!未)(?<!不)成功|(?<!不)順利|如願|做到了|辦到了|達成了|得手了|到手了|終於答應|答應了(?:他|她|你|我|大家|眾人)?/u;
const FAILURE_CLAIM = /沒有成功|未能成功|不成功|失敗|沒能做到|未能做到|做不到|沒做到|徒勞|無功而返/u;
const STEP_DENIAL = /仍然不明|仍舊不明|依舊不明|來源不明|真相不明|沒有查明|沒能查明|未能查明|沒有做到|沒做到|沒能完成|未能完成|無法完成|找不到|毫無線索|沒有線索|毫無頭緒|沒有結果/u;

function stripRollContradictions(narrative, result) {
  const outcomes = result?.judgment?.outcomes && typeof result.judgment.outcomes === 'object' ? result.judgment.outcomes : {};
  const successFact = outcomeFactText(outcomes.success);
  const failFact = outcomeFactText(outcomes.fail);
  return filterSentences(narrative, (sentence) => {
    if ((successFact && factEchoed(sentence, successFact)) || (failFact && factEchoed(sentence, failFact))) return true;
    if (result?.success === false && SUCCESS_CLAIM.test(sentence)) return true;
    if (result?.success === true && FAILURE_CLAIM.test(sentence)) return true;
    return false;
  });
}

function stripStepDenials(narrative, enabled) {
  if (!enabled) return narrative;
  return filterSentences(narrative, (sentence) => STEP_DENIAL.test(sentence) || FAILURE_CLAIM.test(sentence));
}

function stepFact(stepInfo) {
  const done = text(stepInfo?.done, 140);
  return stepInfo?.canPass && done ? `事情辦成了：${done.replace(/玩家/g, '隊伍').replace(/[。.]+$/, '')}。` : '';
}

function serverActionNarrative(turn, char, result, stepInfo) {
  const name = text(char?.name, 20) || text(turn?.by, 20) || '角色';
  const action = cutChars(text(turn?.text, 80) || '行動', 80);
  const attack = attackLead(result?.rolls);
  const resultText = attack
    || stepFact(stepInfo)
    || result?.outcomeFact
    || failLead({ rolls: result?.rolls, success: result?.success, stakes: result?.judgment?.stakes, lastStand: result?.lastStand })
    || (result?.success === true ? `${name}這次行動達到了目的。` : result?.success === false ? `${name}這次行動沒有達到目的。` : `${name}完成了這次行動。`);
  return R.cleanPunctuation(`${name}試著${action}。${resultText}現場的人物與痕跡沒有憑空改寫，局面停在眾人能看見、也能回應的地方，下一步仍由玩家決定。`);
}

function serverWorldNarrative(turn, verdict) {
  const command = cutChars(text(turn?.text, 80) || '世界指令', 80);
  const resultText = verdict?.result === 'reject'
    ? `世界沒有照「${command}」改寫，幻象像水汽一樣散開。`
    : `世界回應了「${command}」，${text(verdict?.reason, 60) || '異象照著指令出現'}`;
  return R.cleanPunctuation(`${resultText}在場的人停下動作，親眼看見這個結果留下清楚的變化；沒有人替旅人決定下一步，故事停在可以回應的地方。`);
}

function removeNumericDamageSentences(narrative) {
  const numericDamage = /(?:\d+|[零〇一二兩三四五六七八九十百千]+)\s*點(?:傷害|HP|生命)/;
  const sentences = splitSentences(narrative);
  const kept = sentences.filter((sentence) => !numericDamage.test(sentence));
  if (kept.length) return kept.join('');
  const fallback = String(sentences[0] || narrative || '')
    .replace(/[，,]?造成(?:\d+|[零〇一二兩三四五六七八九十百千]+)\s*點(?:傷害|HP|生命)/g, '')
    .replace(/(?:\d+|[零〇一二兩三四五六七八九十百千]+)\s*點(?:傷害|HP|生命)/g, '')
    .replace(/[，、]。/g, '。')
    .trim();
  return fallback || '現場一時安靜下來。';
}

function attackLead(rolls) {
  const attacks = (rolls || []).filter((roll) => roll?.kind === 'attack');
  if (!attacks.length) return '';
  const parts = attacks.map((roll) => {
    const actor = text(roll.actor, 20) || '攻擊者';
    const target = text(roll.target, 20) || '目標';
    if (roll.success) {
      const down = roll.defeated ? `，${target}被打倒` : '';
      return `${actor}命中${target}，造成 ${int(roll.damage, 0)} 點傷害${down}。`;
    }
    return `${actor}攻擊${target}落空，${target}沒有受傷。`;
  });
  let out = '';
  for (const part of parts) {
    if (Array.from(out + part).length <= 120) out += part;
    else break;
  }
  return out || cutChars(parts[0], 120);
}

export function createGame({ sql, fetch, now, rng: sourceRng, adminCode, ipSalt = '', turnMs = 150_000 }) {
  if (typeof sql !== 'function') throw new Error('createGame needs sql');
  if (typeof fetch !== 'function') throw new Error('createGame needs fetch');
  if (typeof now !== 'function') throw new Error('createGame needs now');
  if (typeof sourceRng !== 'function') throw new Error('createGame needs rng');

  const gm = makeGM({ fetch, now, contradictsAttack });
  const turnLimitMs = Math.max(1, int(turnMs, 150_000));
  const runningTurns = new Set();
  const cache = new Map();
  const queues = new Map();
  const queueEntries = new Map();
  const watchers = new Map();
  // 快速操作會錄下骰值；回合失敗還原後照原骰值重做，結果才會和玩家看到的一致。
  let recording = null;
  let replaying = null;
  const rng = () => {
    if (replaying?.length) return replaying.shift();
    const value = sourceRng();
    if (recording) recording.push(value);
    return value;
  };
  const characterLocks = new Set();
  let serial = 0;

  for (const q of [
    'CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, name TEXT NOT NULL, code TEXT UNIQUE NOT NULL, iphash TEXT, createdAt INTEGER NOT NULL)',
    'CREATE TABLE IF NOT EXISTS threads (id TEXT PRIMARY KEY, data TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS throttle (k TEXT NOT NULL, at INTEGER NOT NULL, batch TEXT)',
    'CREATE INDEX IF NOT EXISTS throttle_k_at ON throttle (k, at)',
    'CREATE INDEX IF NOT EXISTS throttle_batch ON throttle (batch)',
  ]) sql(q);

  const unit = () => Math.min(0.999999999, Math.max(0, num(rng(), 0.5)));
  const rollDie = (sides) => Math.floor(unit() * sides) + 1;
  // 計數器放在模組層級，重開遊戲實例（測試的 boot、伺服器重建）後仍不會和舊 id 撞號。
  const id = (prefix) => `${prefix}-${(++idSerial).toString(36)}-${Math.floor(unit() * 36 ** 6).toString(36).padStart(6, '0')}-${Math.floor(unit() * 36 ** 4).toString(36).padStart(4, '0')}`;
  const hashIp = (ip) => fnv1a(`${ipSalt || adminCode || 'fate-relay'}:${ip || 'unknown'}`);

  function rows(q, ...p) {
    try { return sql(q, ...p) || []; }
    catch (e) { throw e; }
  }
  const one = (q, ...p) => rows(q, ...p)[0] || null;
  const count = (key, since) => int(one('SELECT COUNT(*) AS c FROM throttle WHERE k = ? AND at >= ?', key, since)?.c, 0);
  const deleteUsage = (batch) => { if (batch) rows('DELETE FROM throttle WHERE batch = ?', batch); };

  const deletedThreads = new Set();

  function loadThread(threadId) {
    if (cache.has(threadId)) return cache.get(threadId);
    const row = one('SELECT data FROM threads WHERE id = ?', threadId);
    if (!row) return null;
    try {
      const thread = JSON.parse(row.data);
      ensureStoryState(thread);
      cache.set(threadId, thread);
      recoverOrphans(thread);
      return thread;
    } catch {
      return null;
    }
  }

  function persist(thread, { rev = true } = {}) {
    if (deletedThreads.has(thread.id)) return; // 等模型期間被刪的團，不得寫回復活
    if (rev) thread.rev = int(thread.rev, 0) + 1;
    thread.updatedAt = now();
    rows('INSERT OR REPLACE INTO threads (id, data) VALUES (?, ?)', thread.id, JSON.stringify(thread));
    cache.set(thread.id, thread);
  }

  function deleteThread(thread) {
    deletedThreads.add(thread.id);
    rows('DELETE FROM threads WHERE id = ?', thread.id);
    cache.delete(thread.id);
  }

  function allThreads() {
    const out = [];
    for (const row of rows('SELECT data FROM threads')) {
      try { out.push(JSON.parse(row.data)); } catch { /* ignore corrupt row */ }
    }
    return out;
  }

  function findPlayerByCode(code) {
    return one('SELECT * FROM players WHERE code = ?', String(code || ''));
  }
  function findPlayer(idValue) {
    return one('SELECT * FROM players WHERE id = ?', String(idValue || ''));
  }

  function makeCode() {
    for (let attempt = 0; attempt < 80; attempt++) {
      let s = '';
      for (let i = 0; i < 10; i++) s += alpha[Math.floor(unit() * alpha.length)];
      // 測試常給固定 rng；把嘗試次數混入尾碼，仍保留隨機來源主體且避免撞碼死結。
      const tail = attempt.toString(36).toUpperCase().padStart(2, '0').slice(-2);
      const code = (s.slice(0, 8) + tail).replace(/[^A-Z0-9]/g, '0');
      if (!findPlayerByCode(code)) return code;
    }
    return `Z${(++serial).toString(36).toUpperCase()}`.replace(/[^A-Z0-9]/g, '0').slice(-10).padStart(10, '0');
  }

  function ipOf(request) {
    return request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local';
  }

  function waitFor(key, limit, windowMs) {
    const since = now() - windowMs;
    if (count(key, since) < limit) return 0;
    const oldest = one('SELECT at FROM throttle WHERE k = ? AND at >= ? ORDER BY at ASC LIMIT 1', key, since);
    return Math.max(1, Math.ceil((int(oldest?.at, now()) + windowMs - now()) / 1000));
  }

  function throttleHit(keys) {
    let wait = 0;
    for (const item of keys) wait = Math.max(wait, waitFor(item.key, item.limit, item.window));
    return wait;
  }

  function checkGmThrottle({ player, thread, iphash }) {
    const keys = [
      { key: `gm:player:${player.id}`, limit: 3, window: MINUTE },
      { key: `gm:player:${player.id}`, limit: 40, window: HOUR },
      { key: `gm:thread:${thread.id}`, limit: 6, window: MINUTE },
      { key: 'gm:site', limit: 30, window: MINUTE },
      { key: `gm:ip:${iphash}`, limit: 12, window: MINUTE },
    ];
    const wait = throttleHit(keys);
    if (wait > 0) throwErr('throttled', `命運還在翻頁，請等 ${wait} 秒再試。`, 429, { wait });
  }

  function recordGmUsage({ player, thread, iphash, batch }) {
    const at = now();
    for (const key of [`gm:player:${player.id}`, `gm:thread:${thread.id}`, 'gm:site', `gm:ip:${iphash}`]) {
      rows('INSERT INTO throttle (k, at, batch) VALUES (?, ?, ?)', key, at, batch);
    }
  }

  function checkSimpleThrottle(key, limit, windowMs, message) {
    const wait = waitFor(key, limit, windowMs);
    if (wait > 0) throwErr('throttled', message.replace('{wait}', String(wait)), 429, { wait });
  }

  function playerRemaining(player) {
    if (!player) return { minute: 3, hour: 40 };
    return {
      minute: Math.max(0, 3 - count(`gm:player:${player.id}`, now() - MINUTE)),
      hour: Math.max(0, 40 - count(`gm:player:${player.id}`, now() - HOUR)),
    };
  }

  function worldFor(thread) {
    const base = WORLDS[thread.world] || WORLDS.custom;
    if (thread.world !== 'custom') return base;
    const c = thread.custom || {};
    return {
      ...base,
      name: c.name || '自訂世界',
      pitch: c.lore || c.name || '自訂世界',
      tone: c.tone || '自由',
      opening: c.opening || c.lore || '故事從一陣沉默開始。',
    };
  }

  function questStageIndex(quest) {
    if (!quest || !Array.isArray(quest.stages) || !quest.stages.length) return 0;
    return Math.min(Math.max(int(quest.stage, 0), 0), quest.stages.length - 1);
  }

  function questKnownFacts(thread) {
    const quest = thread.state?.quest;
    if (!quest) return [];
    return [
      quest.plea,
      ...(Array.isArray(quest.truth) ? quest.truth : []),
      ...(Array.isArray(quest.stages) ? quest.stages.flatMap((stage) => Array.isArray(stage?.clues) ? stage.clues : []) : []),
    ].filter((x) => typeof x === 'string' && x.trim());
  }

  function stripQuestCauseInventions(thread, value) {
    const known = questKnownFacts(thread);
    return known.length ? stripInventedCauses(value, known) : String(value || '');
  }

  function questStepGoal(thread) {
    const quest = thread.state?.quest;
    if (!quest || quest.status !== 'open' || !Array.isArray(quest.stages) || !quest.stages.length) return null;
    if (int(quest.stageActs, 0) < 2) return null;
    return text(quest.stages[questStageIndex(quest)]?.goal, 60) || null;
  }

  function nextQuestClue(thread) {
    const quest = thread.state?.quest;
    if (!quest || quest.status !== 'open' || !Array.isArray(quest.stages) || !quest.stages.length) return '';
    const secret = questTruthLines(thread);
    const clues = (quest.stages[questStageIndex(quest)]?.clues || []).map((x) => text(x, 120)).filter((clue) => clue && !revealsTruth(clue, secret));
    if (!clues.length) return '';
    const known = new Set((Array.isArray(quest.known) ? quest.known : []).map((k) => k?.text).filter(Boolean));
    const appeared = (thread.turns || []).filter((turn) => turn.status === 'done' && turn.narrative).slice(-6).map((turn) => turn.narrative).join('\n');
    return clues.find((clue) => !known.has(clue) && !appeared.includes(clue)) || '';
  }

  // 事實登記簿：伺服器核准的 confirmed 由伺服器寫；claim 是 NPC 說法，guess 是玩家猜測。
  // 最多留 40 筆，滿了先丟舊的 guess 與 claim；不放進公開資料。
  function addFact(thread, { kind, text: factText, by = '', turn = 0 }) {
    const clean = text(factText, 200);
    if (!clean || !['confirmed', 'claim', 'guess'].includes(kind)) return;
    const state = thread.state;
    if (!Array.isArray(state.facts)) state.facts = [];
    if (state.facts.some((x) => x?.kind === kind && x?.text === clean)) return;
    state.facts.push({ kind, text: clean, by: text(by, 20), turn: int(turn, 0) });
    while (state.facts.length > 40) {
      const evict = state.facts.findIndex((x) => x?.kind === 'guess' || x?.kind === 'claim');
      if (evict < 0) break;
      state.facts.splice(evict, 1);
    }
    while (state.facts.length > 40) state.facts.shift();
  }

  function hasSceneStatement(value, thing, status) {
    const normalized = String(value || '').replace(/\s/g, '');
    const cleanThing = String(thing || '').replace(/\s/g, '');
    const cleanStatus = String(status || '').replace(/\s/g, '');
    return Boolean(cleanThing && cleanStatus && normalized.includes(cleanThing) && normalized.includes(cleanStatus));
  }

  function dialogueMatches(narrative) {
    return [...String(narrative || '').matchAll(/「([^」]*)」/g)];
  }

  // 場景的主體與狀態都只出現在對話裡，才視為未經證實的說法。
  function stateInDialogue(thing, status, narrative) {
    const dialogue = dialogueMatches(narrative);
    if (!dialogue.some((match) => hasSceneStatement(match[1], thing, status))) return false;
    const outside = String(narrative || '').replace(/「[^」]*」/g, '。');
    return !outside.split(/[。！？!?；;\n]/).some((part) => hasSceneStatement(part, thing, status));
  }

  function dialogueSpeaker(narrative, thing, status, npcs) {
    for (const match of dialogueMatches(narrative)) {
      if (!hasSceneStatement(match[1], thing, status)) continue;
      const prefix = String(narrative || '').slice(0, match.index);
      const boundaries = ['。', '！', '？', '!', '?', '\n', '」'].map((mark) => prefix.lastIndexOf(mark));
      const lead = prefix.slice(Math.max(...boundaries) + 1).trim();
      for (const npc of [...(Array.isArray(npcs) ? npcs : [])].sort((a, b) => String(b?.name || '').length - String(a?.name || '').length)) {
        const name = String(npc?.name || '');
        if (!name) continue;
        const at = lead.lastIndexOf(name);
        if (at >= 0 && /(?:說|道|問|喊|回答|回應|告訴|提醒|低語|嘀咕|抱怨|質問|開口)[：:]?$/.test(lead.slice(at + name.length).trim())) return name;
      }
    }
    return '';
  }

  function markClueKnown(thread, stage, clue) {
    const quest = thread.state?.quest;
    if (!quest) return;
    if (!Array.isArray(quest.known)) quest.known = [];
    if (quest.known.some((k) => k?.text === clue)) return;
    quest.known.push({ stage: int(stage, 0), text: clue, turn: now() });
    addFact(thread, { kind: 'confirmed', text: `發現線索：${clue}`, turn: now() });
  }

  // 逐字出現，或這回合的故事含有線索六成以上的相鄰雙字組，都算講過，不再補一次。
  function clueTold(narrative, clue) {
    const source = String(narrative || '');
    if (source.includes(clue)) return true;
    const pairs = [...wordPairs(clue)];
    return pairs.length >= 8 && pairs.filter((x) => source.includes(x)).length >= pairs.length * 0.6;
  }

  // 線索一旦出現在故事裡就記成已知；回傳這回合有沒有揭露新線索。
  function recordQuestClues(thread, narrative) {
    const quest = thread.state?.quest;
    if (!quest || quest.status !== 'open' || !Array.isArray(quest.stages)) return false;
    let revealed = false;
    quest.stages.forEach((stage, index) => {
      for (const raw of Array.isArray(stage?.clues) ? stage.clues : []) {
        const clue = text(raw, 120);
        if (!clue || (quest.known || []).some((k) => k?.text === clue)) continue;
        if (!clueTold(narrative, clue)) continue;
        markClueKnown(thread, index, clue);
        revealed = true;
      }
    });
    return revealed;
  }

  // 每回合把下一條還沒揭露的線索交給模型帶進故事；連續兩個完成行動都沒新線索，
  // 就由伺服器補上一句（成功失敗都一樣、同一條不重複），戰鬥中不補。
  function settleQuestClues(thread, turn, narrativeText) {
    const quest = thread.state?.quest;
    if (!quest || quest.status !== 'open' || !Array.isArray(quest.stages) || !quest.stages.length) return narrativeText;
    if (recordQuestClues(thread, narrativeText)) {
      quest.silentStreak = 0;
      return narrativeText;
    }
    if (thread.state.combat) return narrativeText;
    quest.silentStreak = int(quest.silentStreak, 0) + 1;
    if (quest.silentStreak < 2) return narrativeText;
    const clue = nextQuestClue(thread);
    if (!clue) return narrativeText;
    markClueKnown(thread, questStageIndex(quest), clue);
    quest.silentStreak = 0;
    const char = (thread.characters || []).find((c) => c.id === turn.characterId);
    const who = text(char?.name, 20) || '你';
    const base = String(narrativeText || '').trim();
    const joined = base && !/[。！？!?][」』]?$/.test(base) ? `${base}。` : base;
    return `${joined}${who}回想一路上的情形，想起一條線索：${clue}。`;
  }

  function ownActionRolls(thread, turn, rolls) {
    const actor = thread.characters.find((c) => c.id === turn.characterId);
    return (Array.isArray(rolls) ? rolls : []).filter((roll) => (!actor || roll.actor === actor.name) && roll.kind !== 'san' && !roll.sideEffect);
  }

  function activeCharacter(thread, playerId) {
    return (thread.characters || []).find((c) => c.playerId === playerId && c.status !== 'dead' && c.status !== 'insane') || null;
  }

  function deathPendingFor(thread, playerId) {
    return (thread.turns || []).some((turn) => {
      if (turn.type !== 'action' || turn.playerId !== playerId) return false;
      if (turn.status !== 'judging' && turn.status !== 'narrating') return false;
      const char = (thread.characters || []).find((c) => c.id === turn.characterId);
      return turn.input?.lastStand === true || char?.status === 'dead';
    });
  }

  function cleanNextItem(raw) {
    if (typeof raw !== 'string') return '';
    let cleaned = raw.replace(/\s+/g, ' ').trim();
    if (!cleaned || isPlaceholderText(cleaned)) return '';
    if ((cleaned.match(/「/g) || []).length !== (cleaned.match(/」/g) || []).length) return '';
    if ((cleaned.match(/『/g) || []).length !== (cleaned.match(/』/g) || []).length) return '';
    if (Array.from(cleaned).length > 24) {
      const chars = Array.from(cleaned);
      let at = -1;
      for (let i = 0; i < Math.min(24, chars.length); i++) if (/[，。！？；、,.!?;:]/.test(chars[i])) at = i;
      if (at < 0) return '';
      cleaned = chars.slice(0, at).join('').trim();
    }
    cleaned = cleaned.replace(/[，。！？；、,.!?;:]+$/u, '').trim();
    return Array.from(cleaned).length <= 24 ? toTW(cleaned) : '';
  }

  function cleanNextValue(value) {
    if (!Array.isArray(value)) return [];
    const out = [];
    for (const raw of value) {
      const item = cleanNextItem(raw);
      if (item && !out.includes(item)) out.push(item);
      if (out.length >= 3) break;
    }
    return out;
  }

  function fallbackNext(thread, avoid = new Set()) {
    const state = thread.state || {};
    const out = [];
    const push = (value) => {
      const item = cutChars(toTW(String(value || '').replace(/\s+/g, ' ').trim()), 24);
      if (item && !out.includes(item) && !avoid.has(item)) out.push(item);
    };
    for (const hook of (Array.isArray(state.hooks) ? state.hooks : [])) {
      if (!hook?.done && text(hook?.text)) {
        const clue = text(hook.text);
        const candidate = /[「」『』]/.test(clue) ? `追查${clue}` : `追查「${clue}」`;
        if (Array.from(candidate).length <= 24) push(candidate);
      }
    }
    const verbs = ['探問', '觀察', '跟蹤', '盤查', '求助'];
    (Array.isArray(state.npcs) ? state.npcs : []).slice(0, verbs.length).forEach((npc, index) => {
      if (text(npc?.name)) push(`${verbs[index]}${cutChars(text(npc.name), 12)}`);
    });
    if (text(state.location)) push(`搜尋${cutChars(text(state.location), 12)}`);
    for (const item of ['檢查附近的痕跡', '整理已知的線索', '確認最近的退路', '布置簡單的警戒', '清點隨身的物品', '詢問在場者的見聞', '搜查剛才異動之處', '守住目前的位置', '追問剛出現的名字', '測試可疑的物品']) push(item);
    return out;
  }

  function completeNext(thread, value, avoidPrevious = true) {
    const provided = cleanNextValue(value);
    const previous = cleanNextValue(thread.state?.next);
    const avoid = new Set(avoidPrevious ? previous.filter((x) => !provided.includes(x)) : []);
    const out = [...provided];
    for (const item of fallbackNext(thread, avoid)) {
      if (out.length >= 3) break;
      if (!out.includes(item)) out.push(item);
    }
    return out.slice(0, 3);
  }

  function cleanLog(value) {
    if (!Array.isArray(value)) return [];
    return value.map((entry) => ({
      by: text(entry?.by, 16) || '旅人',
      text: R.cleanPunctuation(cutChars(text(entry?.text), 40)),
      at: int(entry?.at, 0),
    })).filter((entry) => entry.text).slice(-40);
  }

  function ensureStateShape(state) {
    const out = state && typeof state === 'object' && !Array.isArray(state) ? state : {};
    for (const key of ['npcs', 'factions', 'hooks', 'log', 'next', 'scene', 'spent', 'facts']) {
      if (!Array.isArray(out[key])) out[key] = [];
    }
    if (typeof out.location !== 'string') out.location = '';
    if (typeof out.time !== 'string') out.time = '';
    if (!out.combat || typeof out.combat !== 'object' || Array.isArray(out.combat)) out.combat = null;
    else {
      if (!Array.isArray(out.combat.order)) out.combat.order = [];
      if (!Array.isArray(out.combat.foes)) out.combat.foes = [];
    }
    if (!out.quest || typeof out.quest !== 'object' || Array.isArray(out.quest)) out.quest = null;
    else {
      if (!Array.isArray(out.quest.truth)) out.quest.truth = [];
      if (!Array.isArray(out.quest.stages)) out.quest.stages = [];
      if (!Array.isArray(out.quest.known)) out.quest.known = [];
    }
    return out;
  }

  function ensureStoryState(thread) {
    thread.state = ensureStateShape(thread.state);
    thread.state.log = cleanLog(thread.state.log);
    thread.state.next = completeNext(thread, thread.state.next, false);
    for (const char of thread.characters || []) {
      if (char?.san === null || char?.san === undefined || !char.attrs) continue;
      const pow = Math.min(99, int(char.attrs.pow, 0));
      const oldMax = pow * 5;
      if (pow > 0 && int(char.maxSan, 0) === oldMax && oldMax !== pow) {
        const oldSan = int(char.san, oldMax);
        const lost = Math.max(0, oldMax - oldSan);
        char.maxSan = pow;
        char.san = oldSan === 0 ? 0 : Math.max(1, pow - lost);
      } else if (pow > 0 && int(char.maxSan, 0) > 99) {
        char.maxSan = 99;
        char.san = Math.min(99, int(char.san, 0));
      }
    }
    if (thread.state?.combat && livePcs(thread).length === 0) thread.state.combat = null;
  }


  function drawQuestKind() {
    return QUEST_KINDS[Math.min(QUEST_KINDS.length - 1, Math.floor(unit() * QUEST_KINDS.length))];
  }

  function questString(value, max) {
    const clean = text(value, max);
    return clean ? R.cleanPunctuation(toTW(clean).replace(/迴音/g, '回音')) : '';
  }

  function prepareQuest(thread, raw, kind) {
    const invalid = validateQuestData(raw);
    if (invalid) throw new Error(`invalid quest: ${invalid}`);
    const hidden = hiddenQuestNames(raw).map((name) => questString(name, 30)).filter(Boolean);
    const mentionsHidden = (value) => hidden.some((name) => String(value || '').includes(name));
    const truth = raw.truth.map((x) => questString(x, 180)).filter(Boolean).slice(0, 4);
    const stages = raw.stages.map((stage) => ({
      goal: questString(stage.goal, 60),
      done: questString(stage.done, 140),
      clues: (Array.isArray(stage.clues) ? stage.clues : []).map((x) => questString(x, 120)).filter(Boolean).slice(0, 5),
    }));
    const npcs = raw.npcs.map((npc) => {
      const parts = npcNameParts(questString(npc.name, 30));
      return {
        name: questString(parts.name, 30),
        who: questString(parts.who, 12),
        note: questString(npc.note, 140),
      };
    }).filter((npc) => npc.name).slice(0, 6);
    const starts = (Array.isArray(raw.starts) ? raw.starts : [])
      .map((x) => questString(x, 24))
      .filter((x) => x && !mentionsHidden(x))
      .slice(0, 3);
    const consequence = questString(raw.consequence, 100);
    return {
      quest: {
        kind,
        truth,
        giver: questString(raw.giver, 50),
        plea: questString(raw.problem, 180),
        goal: questString(raw.goal, 40),
        deadline: questString(raw.deadline, 60).replace(/[，。！？；、,.!?;：:]+$/u, ''),
        consequence: mentionsHidden(consequence) ? '' : consequence,
        stages,
        endings: questString(raw.endings, 180),
        reward: thread.world === 'cyber' ? 120 : thread.world === 'coc' ? 40 : 60,
        stage: 0,
        stageActs: 0,
        silentStreak: 0,
        status: 'open',
        raised: false,
      },
      location: questString(raw.location, 100),
      npcs,
      starts,
      hidden,
    };
  }

  function sameNpcName(a, b) {
    const clean = (value) => npcNameParts(value).name.replace(/[\s·‧・•]/g, '');
    return clean(a) === clean(b);
  }

  function mergeNpcList(thread) {
    const state = thread.state;
    if (!Array.isArray(state?.npcs)) return;
    const hiddenNow = questHiddenNow(thread);
    const merged = [];
    for (const raw of state.npcs) {
      if (!raw || typeof raw !== 'object') continue;
      const parts = npcNameParts(raw.name);
      const npc = { ...raw, name: parts.name || raw.name };
      const suffixWho = cutChars(parts.who, 12);
      const hidden = hiddenNow.some((name) => sameNpcName(name, npc.name) || (suffixWho && suffixWho.includes(name)));
      if (!npc.who && suffixWho && !hidden) npc.who = suffixWho;
      const prior = merged.find((x) => sameNpcName(x.name, npc.name));
      if (!prior) {
        merged.push(npc);
        continue;
      }
      for (const key of ['note', 'place', 'who']) {
        if (!prior[key] && npc[key]) prior[key] = npc[key];
      }
      if ((prior.attitude === undefined || prior.attitude === null) && npc.attitude !== undefined) prior.attitude = npc.attitude;
    }
    state.npcs = merged.slice(0, 12);
  }

  function applyPreparedQuest(thread, prepared) {
    const state = thread.state;
    state.quest = prepared.quest;
    for (const incoming of prepared.npcs) {
      let npc = state.npcs.find((x) => sameNpcName(x.name, incoming.name));
      if (!npc && state.npcs.length < 12) {
        npc = { name: npcNameParts(incoming.name).name || incoming.name, attitude: 0, note: '' };
        state.npcs.push(npc);
      }
      if (npc && incoming.note) npc.note = incoming.note;
      if (npc && incoming.who && !npc.who && !prepared.hidden.some((name) => sameNpcName(name, npc.name) || incoming.who.includes(name))) npc.who = incoming.who;
    }
    const giverName = npcNameParts(prepared.quest.giver).name || prepared.quest.giver;
    if (!state.npcs.some((x) => sameNpcName(x.name, giverName)) && state.npcs.length < 12) {
      state.npcs.push({ name: giverName, attitude: 0, note: '' });
    }
    for (const npc of state.npcs) {
      if (!npc.note) continue;
      const isHidden = prepared.hidden.some((name) => sameNpcName(name, npc.name));
      if (isHidden || prepared.hidden.some((name) => npc.note.includes(name))) npc.note = '';
    }
    mergeNpcList(thread);
    if (!text(state.location) && prepared.location) state.location = prepared.location;
    if (prepared.starts.length) {
      const hiddenHit = (value) => prepared.hidden.some((name) => value.includes(name));
      const out = cleanNextValue(prepared.starts).filter((x) => !hiddenHit(x));
      for (const item of fallbackNext(thread)) {
        if (out.length >= 3) break;
        if (!out.includes(item) && !hiddenHit(item)) out.push(item);
      }
      state.next = out.slice(0, 3);
    }
  }

  function addQuestTurn(thread, player, kind) {
    const turn = {
      id: id('turn'), type: 'quest', by: '委託', playerId: player?.id || thread.ownerId, characterId: null,
      text: '有人上門求助', status: 'narrating', rolls: [], verdict: null, narrative: '', notices: [], engine: '', at: now(),
      questKind: kind,
    };
    thread.turns.push(turn);
    if (thread.turns.length > 240) thread.turns = thread.turns.slice(-240);
    return turn;
  }

  function removeQuestTurn(thread, turn) {
    thread.turns = (thread.turns || []).filter((x) => x.id !== turn.id);
    deleteUsage(turn.id);
  }

  function addEndingTurn(thread) {
    const turn = {
      id: id('turn'), type: 'ending', by: 'GM', playerId: null, characterId: null,
      text: '收尾', status: 'narrating', rolls: [], verdict: null, narrative: '', notices: [], engine: '', at: now(),
    };
    thread.turns.push(turn);
    if (thread.turns.length > 240) thread.turns = thread.turns.slice(-240);
    return turn;
  }

  function removeEndingTurn(thread, turn) {
    thread.turns = (thread.turns || []).filter((x) => x.id !== turn.id);
  }

  function hasPlayedTurns(thread) {
    return (thread.turns || []).some((t) => t.status === 'done' && (t.type === 'action' || t.type === 'world'));
  }

  function questInProgress(thread) {
    return (thread.turns || []).some((x) => x.type === 'quest' && (x.status === 'judging' || x.status === 'narrating'));
  }

  function requestQuest(thread, player, iphash, useThrottle) {
    if (thread.state?.quest) throwErr('has_quest', '這團已經有委託。', 409);
    if (questInProgress(thread)) throwErr('quest_busy', '委託正在產生，請等它寫完。', 409);
    if (useThrottle && player) checkGmThrottle({ player, thread, iphash });
    const turn = addQuestTurn(thread, player, drawQuestKind());
    if (useThrottle && player) recordGmUsage({ player, thread, iphash, batch: turn.id });
    persist(thread);
    scheduleTurn(thread.id, turn.id);
    return turn;
  }

  async function processQuestTurn(thread, turn, timing) {
    if (thread.state?.quest) throw new Error('quest already exists');
    const world = worldFor(thread);
    const out = await gm.createQuest({ world, thread, kind: turn.questKind || drawQuestKind() }, timing);
    assertTurnActive(thread, turn);
    turn.engine = out.engine;
    const prepared = prepareQuest(thread, out.data, turn.questKind || QUEST_KINDS[0]);
    applyPreparedQuest(thread, prepared);
    turn.by = prepared.quest.giver;
    turn.narrative = R.cleanPunctuation(`${prepared.quest.plea}\n每人報酬 ${prepared.quest.reward} ${world.currency}，期限：${prepared.quest.deadline}。`);
    turn.status = 'done';
  }

  function cleanMemo(value, narrative) {
    const cleanSource = (source) => {
      const compact = toTW(String(source || '').replace(/\s+/g, ' ').trim());
      const clauses = compact.match(/[^，。！？；、,.!?;：:]+[，。！？；、,.!?;：:]?/g) || [];
      let kept = clauses.filter((clause) => !/[A-Za-z]{3,}/.test(clause) && !/目標條件|完成條件|條件已達成/.test(clause)).join('').trim();
      kept = kept.replace(/[，、；：,;:]+$/u, '。');
      return kept;
    };
    const raw = typeof value === 'string' && value.trim() ? value.trim() : '';
    let source = raw && !isPlaceholderText(raw) ? cleanSource(raw) : '';
    if (!source) source = cleanSource(firstSentence(narrative));
    source = R.cleanPunctuation(source);
    const chars = Array.from(source);
    if (chars.length <= 40) return source;
    const within = chars.slice(0, 40);
    let lastPunctuation = -1;
    within.forEach((ch, i) => {
      if (/[，。！？；、,.!?;：:]/u.test(ch)) lastPunctuation = i;
    });
    if (lastPunctuation > 0) return within.slice(0, lastPunctuation).join('') + '。';
    return within.slice(0, 39).join('') + '…';
  }

  function recordRoundMemory(thread, turn, raw) {
    ensureStoryState(thread);
    const secret = questTruthLines(thread);
    const memoSource = typeof raw?.memo === 'string' ? stripQuestCauseInventions(thread, raw.memo) : raw?.memo;
    const memo = cleanMemo(memoSource, stripQuestCauseInventions(thread, turn.narrative));
    if (memo && !revealsTruth(memo, secret)) thread.state.log.push({ by: text(turn.by, 16) || '旅人', text: memo, at: now() });
    thread.state.log = thread.state.log.slice(-40);
    const known = questKnownFacts(thread);
    const next = Array.isArray(raw?.next) && known.length ? raw.next.filter((item) => !inventsCause(item, known) && !revealsTruth(item, secret)) : raw?.next;
    thread.state.next = completeNext(thread, next, true);
  }

  function rollCritical(roll) {
    const dice = Array.isArray(roll?.dice) ? roll.dice.map((x) => int(x, 0)) : [];
    const used = int(roll?.used, dice.at(-1) || 0);
    if (roll?.die === 'd20' && used === 20) return { rank: 0, label: '自然 20' };
    if (used === 1) return { rank: 1, label: '自然 1' };
    return { rank: 2, label: '' };
  }

  function buildEpilogue(thread) {
    const lines = [];
    const actionTurns = (thread.turns || []).filter((t) => t.type === 'action' && t.status === 'done' && t.characterId);
    const thresholdText = (roll, gap) => {
      if (!gap) return '剛好到門檻';
      if (roll.die === 'd100') return roll.success ? `低於門檻 ${gap} 點` : `超過門檻 ${gap} 點`;
      return roll.success ? `超過門檻 ${gap} 點` : `離門檻差 ${gap} 點`;
    };
    for (const char of thread.characters || []) {
      const ownTurns = actionTurns.filter((t) => t.characterId === char.id);
      if (!ownTurns.length) continue;
      let success = 0;
      let failure = 0;
      let best = null;
      for (const turn of ownTurns) {
        for (const roll of (turn.rolls || []).filter((x) => x && typeof x === 'object' && x.actor === char.name && x.kind !== 'san' && !x.sideEffect)) {
          if (roll.success === true) success += 1;
          if (roll.success === false) failure += 1;
          const critical = rollCritical(roll);
          const gap = Math.abs(num(roll.total, num(roll.used, 0)) - num(roll.dc, 0));
          if (!best || critical.rank < best.rank || (critical.rank === best.rank && gap < best.gap)) {
            best = { roll, turn, rank: critical.rank, gap, critical: critical.label };
          }
        }
      }
      const total = success + failure;
      const key = best
        ? `；最關鍵的是「${cutChars(best.turn.text, 300)}」中的${best.roll.label || '判定'}判定（${best.critical || thresholdText(best.roll, best.gap)}）`
        : '；沒有留下關鍵判定';
      const endState = char.status === 'dead' ? '死亡' : char.status === 'insane' ? '理智崩潰但仍活著' : char.status === 'down' ? '倒地但仍活著' : '活著';
      const startAlign = R.alignName(char.startAlign);
      const finalAlign = R.alignName(char.align);
      const alignPart = startAlign === finalAlign ? '' : `陣營從${startAlign}到${finalAlign}，`;
      lines.push(`${char.name}經歷 ${total} 次判定，${success} 次成功、${failure} 次失敗${key}。${alignPart}最後${endState}。`);
    }

    const worldResults = { accept: '照著發生', partial: '部分發生', twist: '意外成真' };
    const commands = (thread.turns || []).filter((t) => t.type === 'world' && t.status === 'done' && worldResults[t.verdict?.result]).slice(-3);
    if (commands.length) {
      lines.push(`世界指令：${commands.map((t) => `${text(t.by, 16) || '旅人'}下了「${cutChars(t.text, 300)}」，結果${worldResults[t.verdict.result]}`).join('；')}。`);
    }

    const memories = (Array.isArray(thread.state?.log) ? thread.state.log : []).filter((x) => text(x?.text)).slice(-3);
    if (memories.length) {
      const pieces = memories.map((x) => text(x.text).replace(/[，。！？；、,.!?;：:]+$/u, '')).filter(Boolean);
      if (pieces.length) lines.push(`最後發生的事：${pieces.join('；')}。`);
    }

    const standing = (thread.state?.combat?.foes || []).filter((f) => int(f?.hp, 0) > 0);
    if (standing.length) lines.push(`還站著的敵人：${standing.map((f) => `${f.name} HP ${int(f.hp, 0)}`).join('、')}。`);

    const hooks = Array.isArray(thread.state?.hooks) ? thread.state.hooks : [];
    const done = hooks.filter((x) => x?.done && text(x.text)).map((x) => x.text);
    const open = hooks.filter((x) => !x?.done && text(x.text)).map((x) => x.text);
    if (done.length) lines.push(`了結的伏筆：${done.join('、')}。`);
    if (open.length) lines.push(`未了的伏筆：${open.join('、')}。`);
    const quest = thread.state?.quest;
    if (quest) {
      const { outcome, truth } = questResultLines(quest);
      lines.unshift(outcome);
      if (truth) lines.splice(1, 0, `真相：${truth}`);
    }
    return { title: `${thread.title}：結局回顧`, lines: lines.map((line) => R.cleanPunctuation(line)) };
  }

  function noteWatch(thread, player, iphash) {
    let map = watchers.get(thread.id);
    if (!map) {
      map = new Map();
      watchers.set(thread.id, map);
    }
    map.set(player?.id || `ip:${iphash}`, now());
    const cutoff = now() - 60_000;
    for (const [key, at] of map) if (at < cutoff) map.delete(key);
    return map.size;
  }

  function card(thread, player) {
    const owner = findPlayer(thread.ownerId);
    const watching = (watchers.get(thread.id) || new Map()).size;
    const likes = thread.likes || {};
    return {
      id: thread.id,
      title: thread.title,
      world: thread.world,
      worldName: thread.worldName,
      pitch: thread.pitch,
      owner: owner?.name || '旅人',
      status: thread.status,
      open: !!thread.open,
      likes: Object.keys(likes).length,
      liked: !!(player && likes[player.id]),
      watching,
      players: new Set((thread.characters || []).map((c) => c.playerId)).size,
      turns: (thread.turns || []).length,
      updatedAt: thread.updatedAt,
    };
  }

  function publicQuest(thread) {
    const quest = thread.state?.quest;
    if (!quest || !Array.isArray(quest.stages) || !quest.stages.length) return null;
    const index = questStageIndex(quest);
    return {
      giver: quest.giver,
      plea: quest.plea,
      goal: quest.goal,
      deadline: quest.deadline,
      reward: int(quest.reward, 0),
      consequence: quest.consequence,
      status: quest.status,
      stage: index + 1,
      total: quest.stages.length,
      stageGoal: quest.stages[index]?.goal || '',
      step: questStepGoal(thread),
    };
  }

  function pushDetails(thread, char, excludeTurnId = '') {
    if (!char || worldFor(thread).system !== 'coc' || thread.state?.combat) return null;
    const last = [...(thread.turns || [])].reverse().find((t) => t.type === 'action' && t.characterId === char.id && t.status === 'done');
    if (!last || last.input?.push) return null;
    const pendingPush = (thread.turns || []).some((t) => t.type === 'action' && t.characterId === char.id && t.id !== excludeTurnId && t.input?.push?.turnId === last.id && (t.status === 'judging' || t.status === 'narrating' || t.status === 'done'));
    if (pendingPush) return null;
    const roll = (last.rolls || []).find((x) => x && x.kind === 'check' && x.die === 'd100' && !x.sideEffect && !x.pushed);
    if (!roll || roll.success !== false || int(roll.dc, 0) <= 0) return null;
    const world = worldFor(thread);
    const skillKey = text(roll.skill, 40) || keyOf(world.skills, roll.label);
    return {
      turnId: last.id,
      skill: text(roll.label, 40),
      skillKey,
      dc: int(roll.dc, 0),
      level: roll.level === 'hard' || roll.level === 'extreme' ? roll.level : 'regular',
      adv: roll.adv === 'adv' || roll.adv === 'dis' ? roll.adv : 'none',
    };
  }

  function pushOffer(thread, char) {
    const details = pushDetails(thread, char);
    return details ? { turnId: details.turnId, skill: details.skill } : null;
  }

  function lastStandFor(thread, char) {
    return !!char && char.status === 'down' && livePcs(thread).length === 0;
  }

  function view(thread, player, watching) {
    const mineChar = player ? activeCharacter(thread, player.id) : null;
    const publicState = clone(thread.state || {});
    delete publicState.quest;
    delete publicState.scene;
    delete publicState.spent;
    delete publicState.facts;
    if (Array.isArray(publicState.npcs)) {
      publicState.npcs = publicState.npcs.map((npc) => {
        const clean = { ...npc };
        delete clean.place;
        delete clean.who;
        return clean;
      });
    }
    return {
      ...card(thread, player),
      watching: watching ?? (watchers.get(thread.id) || new Map()).size,
      rev: int(thread.rev, 0),
      mine: {
        owner: !!(player && player.id === thread.ownerId),
        characterId: mineChar?.id || null,
      },
      custom: thread.custom || null,
      quest: publicQuest(thread),
      push: pushOffer(thread, mineChar),
      lastStand: lastStandFor(thread, mineChar),
      characters: clone(thread.characters || []),
      state: publicState,
      turns: clone((thread.turns || []).slice(-60).map(turnPublic)),
      alignLog: clone(thread.alignLog || []),
      epilogue: thread.status === 'ended' ? buildEpilogue(thread) : null,
      limits: playerRemaining(player),
    };
  }

  function systemTurn(thread, player, textValue, { rolls = [], notices = [], narrative = '' } = {}) {
    const t = {
      id: id('turn'), type: 'system', by: player?.name || '系統', characterId: null,
      text: textValue, status: 'done', rolls, verdict: null, narrative: toTW(narrative), notices,
      engine: '規則引擎', at: now(),
    };
    thread.turns.push(t);
    if (thread.turns.length > 240) thread.turns = thread.turns.slice(-240);
    return t;
  }

  function addNotice(turn, kind, noticeText) {
    if (!turn.notices) turn.notices = [];
    turn.notices.push({ kind, text: R.cleanPunctuation(toTW(noticeText)) });
  }

  function applyItem(items, name, delta, fx = undefined) {
    const clean = text(name, 20);
    if (!clean) return;
    const found = items.find((i) => i.name === clean);
    if (found) found.qty = Math.max(0, int(found.qty, 1) + delta);
    else if (delta > 0) items.push({ name: clean, qty: delta, ...(fx ? { fx } : {}) });
    for (let i = items.length - 1; i >= 0; i--) if (int(items[i].qty, 0) <= 0) items.splice(i, 1);
  }

  function rememberSpent(thread, name) {
    const clean = text(name, 20);
    if (!clean) return;
    if (!Array.isArray(thread.state.spent)) thread.state.spent = [];
    if (!thread.state.spent.includes(clean)) thread.state.spent.push(clean);
    while (thread.state.spent.length > 16) thread.state.spent.shift();
  }

  function forgetSpent(thread, name) {
    if (!Array.isArray(thread.state?.spent)) return;
    thread.state.spent = thread.state.spent.filter((spent) => spent !== name);
  }

  function spentMentionedFor(thread, char, textValue) {
    const owned = new Set((char?.items || []).map((item) => String(item?.name || item || '')));
    return (Array.isArray(thread.state?.spent) ? thread.state.spent : [])
      .filter((name) => name && !owned.has(name) && itemMentionedIn(textValue, name))
      .slice(0, 4);
  }

  function questHiddenNow(thread, extraNames = []) {
    const quest = thread.state?.quest;
    if (!quest || !Array.isArray(quest.truth) || !quest.truth.length) return [];
    const truth = quest.truth.join('');
    const plea = String(quest.plea || '');
    const giver = String(quest.giver || '');
    const names = new Set(extraNames.filter(Boolean));
    for (const npc of thread.state.npcs || []) if (npc.name) names.add(npc.name);
    return [...names].filter((name) => truth.includes(name) && !plea.includes(name) && !giver.includes(name));
  }

  function applyWorldUpdates(thread, updates, options = {}) {
    if (!updates || typeof updates !== 'object') return [];
    const state = thread.state;
    const knownQuestFacts = questKnownFacts(thread);
    const introduced = [];
    const location = modelText(updates.location, 100);
    const time = modelText(updates.time, 100);
    if (location) state.location = toTW(location);
    if (time) state.time = toTW(time);
    if (Array.isArray(updates.scene)) {
      if (!Array.isArray(state.scene)) state.scene = [];
      const keyOfThing = (x) => String(x || '').replace(/\s/g, '');
      for (const raw of updates.scene) {
        if (!raw || typeof raw !== 'object') continue;
        const thingRaw = modelText(raw.thing);
        const stateRaw = modelText(raw.state);
        if (!thingRaw || !stateRaw) continue;
        const thing = toTW(cutChars(thingRaw, 12));
        const status = toTW(cutChars(stateRaw, 24));
        if (!thing || !status) continue;
        // 帶 from，或狀態文字只出現在故事對話裡的，是 NPC 說法（claim）；
        // 玩家用「有沒有、是不是、會不會、是否、懷疑、猜」提出、模型順著寫的，是玩家猜測（guess）。
        // 這兩種都只進事實登記簿，不進場景帳本。
        const from = text(raw.from, 20);
        const inputText = String(options.inputText || '');
        if (from || stateInDialogue(thing, status, options.narrative)) {
          const by = from || dialogueSpeaker(options.narrative, thing, status, state.npcs);
          addFact(thread, { kind: 'claim', text: `「${thing}」${status}`, by, turn: now() });
          continue;
        }
        if (/有沒有|是不是|會不會|是否|懷疑|猜/.test(inputText) && (inputText.includes(thing) || inputText.includes(status))) {
          addFact(thread, { kind: 'guess', text: `「${thing}」${status}`, by: text(options.by, 16) || '', turn: now() });
          continue;
        }
        if (knownQuestFacts.length && (inventsCause(thing, knownQuestFacts) || inventsCause(status, knownQuestFacts))) continue;
        const old = state.scene.findIndex((x) => keyOfThing(x?.thing) === keyOfThing(thing));
        if (old >= 0) state.scene.splice(old, 1);
        state.scene.push({ thing, state: status });
      }
      while (state.scene.length > 16) state.scene.shift();
    }
    if (Array.isArray(updates.npcs)) {
      for (const raw of updates.npcs) {
        if (!raw || typeof raw !== 'object') continue;
        const rawName = toTW(modelText(raw.name, 30));
        const parts = npcNameParts(rawName);
        const name = parts.name;
        if (!name) continue;
        let npc = state.npcs.find((x) => sameNpcName(x.name, name));
        let added = false;
        if (!npc && state.npcs.length < 12) {
          npc = { name, attitude: 0, note: '' };
          state.npcs.push(npc);
          added = true;
        }
        if (npc) {
          npc.attitude = clamp(raw.attitude, -3, 3, npc.attitude || 0);
          const hiddenNow = questHiddenNow(thread, [name]);
          const isHidden = hiddenNow.some((h) => sameNpcName(h, name) || sameNpcName(h, toTW(name)));
          const who = toTW(cutChars(parts.who || modelText(raw.who), 12));
          const whoInvented = knownQuestFacts.length && inventsCause(who, knownQuestFacts);
          if (who && !whoInvented && !npc.who && !isHidden && !hiddenNow.some((h) => who.includes(h))) {
            npc.who = who;
            if (added) introduced.push({ name: npc.name, who });
          }
          const note = modelText(raw.note, 140);
          if (note) {
            const noteTW = toTW(note);
            if (!isHidden && !hiddenNow.some((h) => noteTW.includes(h)) && !(knownQuestFacts.length && inventsCause(noteTW, knownQuestFacts))) npc.note = noteTW;
          }
          const place = modelText(raw.place, 15);
          if (place && !(knownQuestFacts.length && inventsCause(place, knownQuestFacts))) npc.place = toTW(cutChars(place, 15));
        }
      }
      mergeNpcList(thread);
    }
    if (Array.isArray(updates.hooksDone)) {
      for (const raw of updates.hooksDone) {
        const value = modelText(raw, 120);
        if (!value) continue;
        for (const hook of state.hooks) if (hook.text === value || hook.text.includes(value)) hook.done = true;
      }
    }
    if (Array.isArray(updates.hooksAdd)) {
      const keyOfSentence = (value) => String(value || '').replace(/[\p{P}\s]/gu, '');
      const nextKeys = new Set((Array.isArray(options.next) ? options.next : []).map(keyOfSentence).filter(Boolean));
      for (const raw of updates.hooksAdd) {
        const clean = modelText(raw, 120);
        const value = toTW(clean);
        if (!value || nextKeys.has(keyOfSentence(value)) || state.hooks.some((h) => h.text === value)) continue;
        if (knownQuestFacts.length && inventsCause(value, knownQuestFacts)) continue;
        if (state.hooks.filter((h) => !h.done).length >= 10) continue;
        while (state.hooks.length >= 10) {
          const oldestDone = state.hooks.findIndex((h) => h.done);
          if (oldestDone < 0) break;
          state.hooks.splice(oldestDone, 1);
        }
        if (state.hooks.length < 10) state.hooks.push({ text: value, done: false });
      }
    }
    if (Array.isArray(updates.factions)) {
      for (const raw of updates.factions) {
        const name = modelText(raw?.name, 50);
        if (!name) continue;
        let faction = state.factions.find((x) => x.name === name);
        if (!faction) {
          faction = { name, score: 0 };
          state.factions.push(faction);
        }
        faction.score = clamp(int(faction.score, 0) + clamp(raw.delta, -1, 1, 0), -3, 3, 0);
      }
    }
    return introduced;
  }

  function introduceNewNpcs(narrative, introduced) {
    let out = String(narrative || '');
    for (const npc of Array.isArray(introduced) ? introduced : []) {
      if (!npc?.name || !npc?.who || out.includes(npc.who) || !out.includes(npc.name)) continue;
      out = out.replace(npc.name, () => `${npc.name}（${npc.who}）`);
    }
    return out;
  }

  function applySelfUpdates(thread, turn, char, updates, rollSuccess, options = {}) {
    if (!char) return;
    const self = updates?.self && typeof updates.self === 'object' ? updates.self : {};
    char.items = Array.isArray(char.items) ? char.items : [];
    char.conditions = Array.isArray(char.conditions) ? char.conditions : [];
    const beforeItems = new Map(char.items.map((item) => [item.name, int(item.qty, 0)]));
    const beforeGold = int(char.gold, 0);
    const beforeHp = int(char.hp, 0);
    const beforeSan = char.san === null ? null : int(char.san, 0);
    const beforeConditions = [...char.conditions];
    const beforeInspiration = int(char.inspiration, 0);

    if (self.hp !== undefined && rollSuccess === false && options.ignoreHp !== true) {
      const amount = clamp(self.hp, -8, 0, 0);
      if (amount < 0) {
        const loss = Math.min(-amount, Math.max(0, beforeHp - 1));
        if (loss > 0) char.hp = Math.max(1, beforeHp - loss);
      }
    }
    const failed = rollSuccess === false;
    const ignoreItemsMoney = options.ignoreItemsMoney === true;
    const rawAddItem = failed || ignoreItemsMoney ? '' : modelText(self.addItem, 20);
    const blockedSpent = Array.isArray(options.spentItems) ? options.spentItems : [];
    const addItem = rawAddItem && !blockedSpent.some((name) => itemNamesOverlap(name, rawAddItem)) ? rawAddItem : '';
    const removeItem = ignoreItemsMoney ? '' : modelText(self.removeItem, 20);
    let inferredUses = [];
    if (!removeItem && !ignoreItemsMoney) {
      const clauses = splitSentences(options.narrative || '').flatMap((sentence) => sentence.split(/[，,、；;：:]/u));
      inferredUses = char.items.filter((item) => {
        const name = String(item?.name || '');
        if (!name || item.fx) return false;
        if (!itemMentionedIn(options.playerText, name)) return false;
        return clauses.some((clause) => !CONSUMABLE_NEGATION.test(clause) && itemMentionedIn(clause, name) && ITEM_SPEND_EVENT.test(clause));
      }).map((item) => item.name);
    }
    if (addItem) {
      applyItem(char.items, addItem, 1);
      forgetSpent(thread, addItem);
    }
    if (removeItem) applyItem(char.items, removeItem, -1);
    for (const inferredUse of inferredUses) applyItem(char.items, inferredUse, -1);
    if (self.gold !== undefined && !ignoreItemsMoney) {
      const goldDelta = clamp(self.gold, -25, 25, 0);
      const mayGain = goldDelta < 0 || (!failed && options.moneyMentioned === true);
      if (mayGain) char.gold = Math.max(0, int(char.gold, 0) + goldDelta);
    }
    if (Array.isArray(self.conditionsAdd)) {
      for (const c of self.conditionsAdd) if (VALID_CONDITIONS.has(c) && !char.conditions.includes(c)) char.conditions.push(c);
    }
    if (Array.isArray(self.conditionsRemove)) {
      const remove = new Set(self.conditionsRemove);
      char.conditions = char.conditions.filter((c) => !remove.has(c));
    }
    if (self.inspiration !== undefined) {
      const inspirationDelta = self.inspiration === true ? 1 : int(self.inspiration, 0);
      if (!failed || inspirationDelta < 0) char.inspiration = clamp(int(char.inspiration, 0) + inspirationDelta, 0, 3, 0);
    }
    if (self.align && typeof self.align === 'object') {
      const shift = R.shiftAlign(char, self.align);
      if (shift) {
        const reason = toTW(modelText(self.align.reason, 100) || '行動改變了道路');
        thread.alignLog.push({ name: char.name, from: shift.from, to: shift.to, reason, at: now() });
        addNotice(turn, 'align', `陣營變化：〈${char.name}〉${shift.from} → ${shift.to}（${reason}）`);
        if (thread.world === 'coc' && num(self.align.moral, 0) < 0) R.sanLoss(char, 1);
      }
    }

    const afterItems = new Map(char.items.map((item) => [item.name, int(item.qty, 0)]));
    for (const [name, beforeQty] of beforeItems) {
      if (beforeQty > 0 && int(afterItems.get(name), 0) <= 0) rememberSpent(thread, name);
    }
    const itemNames = [...new Set([...beforeItems.keys(), ...afterItems.keys()])];
    for (const name of itemNames) {
      const delta = int(afterItems.get(name), 0) - int(beforeItems.get(name), 0);
      if (!delta) continue;
      const amount = Math.abs(delta) === 1 ? '' : `×${Math.abs(delta)}`;
      addNotice(turn, delta > 0 ? 'gain' : 'warn', `〈${char.name}〉${delta > 0 ? '得到' : '失去'}「${name}」${amount}。`);
    }
    const goldDelta = int(char.gold, 0) - beforeGold;
    if (goldDelta) addNotice(turn, goldDelta > 0 ? 'gain' : 'warn', `〈${char.name}〉${goldDelta > 0 ? '得到' : '失去'} ${Math.abs(goldDelta)} ${worldFor(thread).currency}。`);
    const hpDelta = int(char.hp, 0) - beforeHp;
    if (hpDelta) {
      const plain = `〈${char.name}〉${hpDelta > 0 ? '得到' : '失去'} ${Math.abs(hpDelta)} 點 HP。`;
      const explained = hpDelta < 0 && options.hpCause ? `〈${char.name}〉失去 ${Math.abs(hpDelta)} 點 HP（${options.hpCause}）。` : plain;
      addNotice(turn, hpDelta > 0 ? 'gain' : 'warn', explained);
    }
    if (beforeSan !== null) {
      const sanDelta = int(char.san, 0) - beforeSan;
      if (sanDelta) addNotice(turn, sanDelta > 0 ? 'gain' : 'warn', `〈${char.name}〉${sanDelta > 0 ? '得到' : '失去'} ${Math.abs(sanDelta)} 點 SAN。`);
    }
    for (const condition of char.conditions) {
      if (!beforeConditions.includes(condition)) addNotice(turn, 'warn', `〈${char.name}〉得到狀態「${condition}」。`);
    }
    for (const condition of beforeConditions) {
      if (!char.conditions.includes(condition)) addNotice(turn, 'gain', `〈${char.name}〉失去狀態「${condition}」。`);
    }
    const inspirationDelta = int(char.inspiration, 0) - beforeInspiration;
    if (inspirationDelta) addNotice(turn, inspirationDelta > 0 ? 'gain' : 'warn', `〈${char.name}〉${inspirationDelta > 0 ? '得到' : '失去'} ${Math.abs(inspirationDelta)} 點靈感。`);
  }

  function liveFoes(combat) {
    return (combat?.foes || []).filter((f) => int(f.hp, 0) > 0);
  }

  function livePcs(thread) {
    return (thread.characters || []).filter((c) => c.status === 'alive' && int(c.hp, 0) > 0);
  }

  function finishCombatIfNeeded(thread, turn, rolls, notices) {
    const combat = thread.state.combat;
    if (!combat) return true;
    if (liveFoes(combat).length === 0) {
      thread.state.combat = null;
      const pcs = livePcs(thread);
      for (const pc of pcs) {
        const levelText = R.gainXp(worldFor(thread), pc, 25);
        pc.gold = int(pc.gold, 0) + 10;
        if (levelText) addNotice(turn, 'level', levelText);
      }
      const message = `戰鬥結束，隊伍獲勝，得到經驗與 10 ${worldFor(thread).currency}。`;
      notices.push({ kind: 'combat', text: message });
      return true;
    }
    if (livePcs(thread).length === 0) {
      thread.state.combat = null;
      notices.push({ kind: 'combat', text: '戰鬥結束，隊伍倒下了。' });
      return true;
    }
    return false;
  }

  function advanceCombat(thread, turn, rolls, notices, initial = false) {
    const combat = thread.state.combat;
    if (!combat || finishCombatIfNeeded(thread, turn, rolls, notices)) return;
    const order = combat.order || [];
    if (!order.length) return;
    let steps = 0;
    let firstStep = true;
    while (steps++ < order.length + 2) {
      combat.idx = (int(combat.idx, 0) + 1) % order.length;
      if (combat.idx === 0 && !(initial && firstStep)) combat.round = int(combat.round, 1) + 1;
      firstStep = false;
      const entry = order[combat.idx];
      if (entry.side === 'pc') {
        const pc = thread.characters.find((c) => c.id === entry.id);
        if (pc && pc.status === 'alive' && int(pc.hp, 0) > 0) {
          combat.waitingSince = now();
          return;
        }
        continue;
      }
      const foe = combat.foes.find((f) => f.id === entry.id);
      if (!foe || int(foe.hp, 0) <= 0) continue;
      const targets = livePcs(thread);
      if (!targets.length) break;
      const target = targets[Math.floor(unit() * targets.length)];
      const roll = R.attack(worldFor(thread), foe, target, { rng });
      if (int(target.hp, 0) <= 0) roll.defeated = true;
      rolls.push(roll);
      if (target.status === 'down') notices.push({ kind: 'death', text: `${target.name}倒下了，需要救援或死亡豁免。` });
      if (finishCombatIfNeeded(thread, turn, rolls, notices)) return;
    }
  }

  function startCombatFor(thread, actor, enemies, turn, notices) {
    const pcs = livePcs(thread);
    const combat = R.startCombat(pcs, enemies, rng, worldFor(thread).system);
    combat.idx = -1;
    combat.waitingSince = now();
    thread.state.combat = combat;
    notices.push({ kind: 'combat', text: `遭遇戰開始：${combat.foes.map((f) => f.name).join('、')}。` });
  }

  function pickAttackTarget(combat, judgment, sourceText) {
    const live = liveFoes(combat);
    if (!live.length) return null;
    const source = String(sourceText || '');
    const mentioned = live
      .filter((f) => (f.name && source.includes(f.name)) || (f.id && source.includes(f.id)))
      .sort((a, b) => String(b.name || '').length - String(a.name || '').length)[0];
    if (mentioned) return mentioned;
    const wanted = text(judgment.target, 40);
    if (wanted) {
      const judged = live.find((f) => f.name === wanted || f.id === wanted)
        || live.find((f) => f.name && (wanted.includes(f.name) || f.name.includes(wanted)));
      if (judged) return judged;
    }
    return live[0];
  }

  function resolveSanity(thread, turn, char, judgment, rolls) {
    if (worldFor(thread).system !== 'coc' || !char || char.san === null) return;
    const horror = judgment?.horror === 'minor' || judgment?.horror === 'major' ? judgment.horror : 'none';
    if (horror === 'none' || rolls.some((x) => x?.kind === 'san')) return;
    const beforeSan = Math.max(0, int(char.san, 0));
    const used = rollDie(100);
    const success = used <= beforeSan;
    const loss = horror === 'major' ? (success ? 1 : rollDie(8)) : (success ? 0 : rollDie(4));
    rolls.push({
      kind: 'san', actor: char.name, label: '理智檢定', die: 'd100', dice: [used], used,
      adv: 'none', parts: [], bonus: 0, total: used, dc: beforeSan, success, crit: null,
      horror, loss,
    });
    R.loseSan(char, loss);
    addNotice(turn, loss ? 'warn' : 'event', `〈${char.name}〉理智檢定${success ? '成功' : '失敗'}${loss ? `，失去 ${loss} 點 SAN` : '，沒有失去 SAN'}。`);
    if (loss >= 5) {
      const intTarget = clamp(char.attrs?.int, 1, 99, 0);
      const intUsed = rollDie(100);
      const intSuccess = intTarget > 0 && intUsed <= intTarget;
      rolls.push({
        kind: 'check', sideEffect: 'sanity-int', actor: char.name, label: '智力檢定（臨時瘋狂）', die: 'd100', dice: [intUsed], used: intUsed,
        adv: 'none', parts: [{ name: '智力', value: intTarget }], bonus: 0, total: intUsed, dc: intTarget, success: intSuccess, crit: null,
      });
      char.conditions = Array.isArray(char.conditions) ? char.conditions : [];
      if (intSuccess) {
        if (!char.conditions.includes('臨時瘋狂')) char.conditions.push('臨時瘋狂');
        addNotice(turn, 'warn', `〈${char.name}〉智力檢定成功，陷入「臨時瘋狂」。`);
      } else {
        addNotice(turn, 'event', `〈${char.name}〉智力檢定失敗，沒有陷入「臨時瘋狂」。`);
      }
    }
    if (int(char.san, 0) === 0) addNotice(turn, 'warn', `〈${char.name}〉理智歸零，陷入瘋狂。`);
  }

  function resolveActionRolls(thread, turn, char, judgment, input, { lastStand = false } = {}) {
    const world = worldFor(thread);
    const rolls = [];
    const notices = [];
    const push = input?.push && typeof input.push === 'object' ? input.push : null;
    const judgedKind = judgedKindFor(judgment, char);
    let kind = push ? 'check' : judgedKind;
    if (!push && judgedKind === 'free' && (judgment.risky === true || isRiskyText(turn?.text))) kind = 'check';
    const modelHorror = judgment.horror === 'minor' || judgment.horror === 'major' ? judgment.horror : 'none';
    const horror = modelHorror !== 'none' ? modelHorror : (!push && world.system === 'coc' ? horrorLevel(turn?.text) : 'none');
    judgment = { ...judgment, horror };
    if (lastStand) {
      kind = 'check';
      judgment = { ...judgment, kind: 'check', strike: false, enemies: [], dc: clamp(judgment.dc, 5, 25, 10) };
    }
    const explicitAttack = !lastStand && isAttackText(turn?.text);
    const threatOnly = !push && isThreatText(turn?.text) && !explicitAttack;
    if (threatOnly) {
      kind = 'check';
      judgment = {
        ...judgment,
        kind: 'check',
        strike: false,
        enemies: [],
        skill: (world.skills || []).some((x) => x.key === 'intimidate') ? 'intimidate' : judgment.skill,
      };
    }
    const enemies = push ? [] : (Array.isArray(judgment.enemies) ? judgment.enemies.filter((x) => x && typeof x === 'object') : []);
    const cleanEnemies = enemies
      .map((enemy) => isPlaceholderText(enemy.name) ? { ...enemy, name: '' } : enemy)
      .filter((enemy) => text(enemy.name));
    const hadCombat = !!thread.state.combat;
    const partyHadLive = livePcs(thread).length > 0;
    if (cleanEnemies.length && !thread.state.combat) startCombatFor(thread, char, cleanEnemies, turn, notices);
    const startedCombat = !hadCombat && !!thread.state.combat;
    const involvedFoes = [...(thread.state.combat?.foes || [])];

    const attackIntent = !push && !threatOnly && !!thread.state.combat && (judgment.strike === true || explicitAttack);
    if (attackIntent && ['free', 'check', 'save'].includes(kind)) kind = 'attack';

    let success = null;
    let pushFailed = false;
    let pushDamage = 0;
    if (push) {
      const roll = R.check(world, char, {
        skill: text(push.skillKey, 40) || keyOf(world.skills, push.skill),
        level: push.level,
        targetDc: push.dc,
        adv: push.adv,
        inspire: false,
        rng,
      });
      roll.pushed = true;
      rolls.push(roll);
      success = roll.success;
      if (!success) {
        pushFailed = true;
        pushDamage = rollDie(3);
        R.damage(char, pushDamage);
        notices.push({ kind: 'warn', text: `${char.name}推骰失敗，失去 ${pushDamage} 點 HP。` });
        if (char.status === 'down') notices.push({ kind: 'death', text: `${char.name}倒下了，需要救援或死亡豁免。` });
      }
    } else if (judgedKind === 'cast' && !lastStand) {
      // 最後一搏已改成一般檢定，不是施法：不扣法術位，沒有法術位也照樣擲骰。
      if (int(char.slots?.now, 0) <= 0) {
        const roll = {
          kind: 'check', actor: char.name, label: '施法', die: 'd20', dice: [], used: 0, adv: 'none', parts: [],
          bonus: 0, total: 0, dc: clamp(judgment.dc, 5, 25, 10), success: false, crit: null,
          reason: '沒有可用的法術位',
        };
        rolls.push(roll);
        success = false;
      } else {
        char.slots.now = Math.max(0, int(char.slots.now, 0) - 1);
        if (attackIntent) kind = 'attack';
      }
    }

    if (!push && success !== false && (kind === 'check' || kind === 'cast')) {
      const roll = R.check(world, char, {
        skill: skillForJudgment(world, judgment.skill, turn?.text),
        dc: judgment.dc,
        level: judgment.level,
        adv: judgment.adv,
        inspire: !!input.inspire,
        rng,
      });
      rolls.push(roll);
      success = roll.success;
    } else if (!push && success !== false && kind === 'save') {
      const roll = R.save(world, char, { attr: keyOf(world.attrs, judgment.attr), dc: judgment.dc, adv: judgment.adv, rng });
      rolls.push(roll);
      success = roll.success;
    } else if (!push && success !== false && kind === 'attack') {
      const target = pickAttackTarget(thread.state.combat, judgment, turn?.text);
      if (target) {
        const roll = R.attack(world, char, target, { rng, adv: judgment.adv });
        if (isUnarmedText(turn?.text, char.attack?.name)) roll.label = '徒手';
        if (int(target.hp, 0) <= 0) roll.defeated = true;
        rolls.push(roll);
        success = roll.success;
      } else {
        success = false;
        rolls.push({
          kind: 'attack', actor: char.name, target: text(judgment.target, 40) || '目標', label: char.attack?.name || '攻擊',
          die: 'd20', dice: [], used: 0, adv: 'none', parts: [], bonus: int(char.attack?.bonus, 0), total: 0,
          dc: 10, success: false, crit: null, reason: '沒有可攻擊的目標',
        });
      }
    }

    resolveSanity(thread, turn, char, judgment, rolls);
    if (success !== null) {
      const xp = success ? 15 : 5;
      const levelText = R.gainXp(world, char, xp);
      notices.push({ kind: 'gain', text: `${char.name}獲得 ${xp} 點經驗。` });
      if (levelText) notices.push({ kind: 'level', text: levelText });
    }
    let lastStandResult = null;
    if (lastStand && success !== null) {
      char.death = char.death && typeof char.death === 'object' ? char.death : { ok: 0, fail: 0 };
      if (success) {
        char.hp = 1;
        char.status = 'alive';
        char.death = { ok: 0, fail: 0 };
        notices.push({ kind: 'gain', text: `〈${char.name}〉撐過來了，剩 1 HP。` });
      } else {
        char.death.fail = int(char.death.fail, 0) + 1;
        if (char.death.fail >= 3) {
          char.hp = 0;
          char.status = 'dead';
          char.afterlife = R.afterlife(char.align);
          notices.push({ kind: 'death', text: `${char.name}死亡，靈魂前往${char.afterlife}。` });
        } else {
          notices.push({ kind: 'event', text: `${char.name}沒有撐過來，仍倒在地上。` });
        }
      }
      lastStandResult = { actor: char.name, success, dead: char.status === 'dead' };
    }
    if (thread.state.combat) advanceCombat(thread, turn, rolls, notices, startedCombat);
    finishCombatIfNeeded(thread, turn, rolls, notices);
    for (const notice of notices) addNotice(turn, notice.kind, notice.text);
    const defeatedFoes = [...new Set(involvedFoes.filter((foe) => int(foe.hp, 0) <= 0).map((foe) => foe.name).filter(Boolean))];
    const downedCharacters = (thread.characters || []).filter((c) => c.status === 'down').map((c) => c.name).filter(Boolean);
    const teamDefeated = (hadCombat || startedCombat) && partyHadLive && livePcs(thread).length === 0;
    const outcomeFact = rolls.some((roll) => roll?.kind === 'attack') ? '' : chosenOutcomeFact(judgment, success);
    return { rolls, success, judgment: { ...judgment, kind }, combat: clone(thread.state.combat), combatTouched: hadCombat || startedCombat || !!thread.state.combat, defeatedFoes, downedCharacters, pushFailed, pushDamage, lastStand: lastStandResult, teamDefeated, outcomeFact };
  }

  function normalizeNarrativeResult(raw) {
    return {
      narrative: stripBackstage(cutNarrative(raw.narrative)),
      updates: raw.updates && typeof raw.updates === 'object' ? raw.updates : {},
      quest: raw.quest && typeof raw.quest === 'object' ? raw.quest : null,
    };
  }

  function advanceQuestStage(thread, turn, { teamDefeated = false } = {}) {
    const quest = thread.state?.quest;
    if (!quest || quest.status !== 'open' || !Array.isArray(quest.stages) || !quest.stages.length) return false;
    const index = questStageIndex(quest);
    const finalStage = index >= quest.stages.length - 1;
    if (finalStage && (teamDefeated || liveFoes(thread.state.combat).length)) return false;
    quest.stageActs = 0;
    quest.silentStreak = 0;
    if (!finalStage) {
      quest.stage = index + 1;
      addNotice(turn, 'event', `委託推進：現在要${quest.stages[quest.stage].goal}。`);
      addFact(thread, { kind: 'confirmed', text: `委託推進：現在要${quest.stages[quest.stage].goal}。`, turn: now() });
      return true;
    }
    quest.status = 'done';
    addFact(thread, { kind: 'confirmed', text: `委託「${quest.goal}」完成了。`, turn: now() });
    for (const char of thread.characters || []) {
      if (char.status === 'dead') continue;
      char.gold = int(char.gold, 0) + int(quest.reward, 0);
      const levelText = R.gainXp(worldFor(thread), char, 50);
      addNotice(turn, 'gain', `〈${char.name}〉完成委託，得到 ${quest.reward} ${worldFor(thread).currency} 與 50 點經驗。`);
      if (levelText) addNotice(turn, 'level', levelText);
    }
    return true;
  }

  function stepAdvanceInfo(thread, turn, rolls, input, { teamDefeated = false } = {}) {
    if (!input?.step) return null;
    const quest = thread.state?.quest;
    if (!quest || quest.status !== 'open' || !Array.isArray(quest.stages) || !quest.stages.length) return null;
    const index = questStageIndex(quest);
    if (int(input.stepStage, index) !== index) return null;
    const stage = quest.stages[index] || {};
    const ownRolls = ownActionRolls(thread, turn, rolls);
    const finalStage = index >= quest.stages.length - 1;
    const canPass = !ownRolls.some((roll) => roll.success === false) && !(finalStage && (teamDefeated || liveFoes(thread.state.combat).length));
    return { index, done: text(stage.done, 140), canPass };
  }

  // 模型常忘了回報過段，任務會落後故事。伺服器拿玩家寫的行動，比對每一段獨有的字詞：
  // 已經在做後面那一段的事，就跟到那一段；在這一段做了兩次以上又對得上，就算走完。
  // 只決定「現在做到哪一段」，最後一段的完成與發獎不走這條路。回傳要到的段號，沒有就 -1。
  function stageReached(quest, turn) {
    const index = questStageIndex(quest);
    const last = quest.stages.length - 1;
    if (index >= last) return -1;
    const words = quest.stages.map((stage) => wordPairs([stage?.goal, stage?.done, ...(Array.isArray(stage?.clues) ? stage.clues : [])].join('。')));
    const said = wordPairs(turn.text);
    const hits = words.map((own, k) => [...own].filter((x) => said.has(x) && !words.some((other, m) => m !== k && other.has(x))).length);
    for (let k = last; k > index; k--) if (hits[k] >= (k === index + 1 ? 3 : 4) && hits[k] > hits[index]) return k;
    return int(quest.stageActs, 0) >= 2 && hits[index] >= 2 ? index + 1 : -1;
  }

  // 相鄰兩字的組合，用來比對兩段中文講的是不是同一件事。
  function wordPairs(value) {
    return new Set((String(value || '').match(/[\u4e00-\u9fff]+/g) || [])
      .flatMap((run) => [...run].slice(0, -1).map((ch, i) => ch + run[i + 1])));
  }

  // 最後一段：這一段成功做過的事合起來，已涵蓋目標與完成條件的關鍵字詞，
  // 就由伺服器在寫故事之前認定完成，故事照著寫，不等模型回報。只問話或只做一部分湊不到。
  const finishNeed = (goal) => Math.max(4, Math.min(6, Math.ceil(goal.length * 0.35)));

  // 最後一段的判定失敗：這段的線索寫的多半就是成果，不能發；attempt 代表這次就是想把整件事做完。
  function lastStageMiss(thread, turn, result, input) {
    const quest = thread.state?.quest;
    if (result.success !== false || result.lastStand || thread.state?.combat || result.combatTouched) return null;
    if ((result.rolls || []).some((roll) => roll?.kind === 'attack')) return null;
    if (!quest || quest.status !== 'open' || !Array.isArray(quest.stages) || !quest.stages.length) return null;
    const stage = quest.stages[questStageIndex(quest)];
    if (questStageIndex(quest) < quest.stages.length - 1) return null;
    const goal = [...wordPairs(`${stage?.goal || ''}。${stage?.done || ''}`)];
    const said = wordPairs(turn.text);
    return {
      goal: text(stage?.goal, 60),
      done: text(stage?.done, 140),
      attempt: input?.step === true || (!isQuestionText(turn.text) && goal.filter((x) => said.has(x)).length >= finishNeed(goal)),
    };
  }

  function lastMissNarrative(thread, turn, char, miss) {
    const name = text(char?.name, 20) || text(turn.by, 20) || '角色';
    const giver = text(thread.state?.quest?.giver, 40) || '委託人';
    const action = cutChars(text(turn.text, 80), 80).replace(/^我(?:要|想|來|去)?/, '').replace(/[。.！!]+$/, '');
    return `${name}試著${action}，沒有成功。「${miss.goal}」還沒有辦到，眼前的麻煩仍在原地。${giver}還在等消息，得換個辦法，或找人幫忙再試一次。`;
  }

  function finishInfo(thread, turn, result) {
    const quest = thread.state?.quest;
    if (!quest || quest.status !== 'open' || !Array.isArray(quest.stages) || !quest.stages.length) return null;
    const index = questStageIndex(quest);
    const acts = int(quest.stageActs, 0);
    if (index < quest.stages.length - 1 || acts < 1) return null;
    // 不必擲骰就成立的行動也算做到；只是問話不算。
    const succeeded = (x, rolls) => {
      const own = ownActionRolls(thread, x, rolls);
      return own.length ? own.some((roll) => roll.success === true) : !isQuestionText(x.text);
    };
    if (!succeeded(turn, result.rolls)) return null;
    const before = (thread.turns || []).filter((x) => x.type === 'action' && x.status === 'done').slice(-acts).filter((x) => succeeded(x, x.rolls));
    const said = wordPairs([...before, turn].map((x) => x.text).join('。'));
    const goal = [...wordPairs(`${quest.stages[index]?.goal || ''}。${quest.stages[index]?.done || ''}`)];
    if (goal.filter((x) => said.has(x)).length < finishNeed(goal)) return null;
    const info = stepAdvanceInfo(thread, turn, result.rolls, { step: true }, { teamDefeated: result.teamDefeated });
    return info?.canPass ? { ...info, judged: true } : null;
  }

  function applyQuestOutcome(thread, turn, rawQuest, { action, rolls, proofNarrative = '', step = false, teamDefeated = false }) {
    const quest = thread.state?.quest;
    if (!quest || quest.status === 'done') return;
    if (action && quest.status === 'open') quest.stageActs = int(quest.stageActs, 0) + 1;
    if (!rawQuest || typeof rawQuest !== 'object') rawQuest = {};
    if (typeof rawQuest.declined === 'boolean') {
      const nextStatus = rawQuest.declined ? 'declined' : 'open';
      if (quest.status !== nextStatus) {
        quest.status = nextStatus;
        addNotice(turn, 'event', rawQuest.declined ? '隊伍拒絕了這份委託。' : '隊伍重新接下這份委託。');
      }
    }
    const ownRolls = ownActionRolls(thread, turn, rolls);
    if (rawQuest.raise === true && !quest.raised && ownRolls.some((roll) => roll.success === true) && mentionsReward(turn.text, worldFor(thread).currency)) {
      quest.reward = Math.floor(int(quest.reward, 0) * 1.5);
      quest.raised = true;
      addNotice(turn, 'gain', `委託報酬提高為 ${quest.reward} ${worldFor(thread).currency}。`);
    }
    if (!action || step || quest.status !== 'open') return;
    if (ownRolls.some((roll) => roll.success === false)) return;
    const reached = stageReached(quest, turn);
    if (reached > 0) {
      quest.stage = reached - 1;
      advanceQuestStage(thread, turn, { teamDefeated });
      return;
    }
    if (rawQuest.stageDone !== true || int(quest.stageActs, 0) < 2) return;
    if (!proofMatches(rawQuest.proof, proofNarrative || turn.narrative)) return;
    advanceQuestStage(thread, turn, { teamDefeated });
  }

  function serverEndingNarrative(thread) {
    const quest = thread.state?.quest;
    if (!quest) return '';
    const { outcome, truth } = questResultLines(quest);
    const stateText = (char) => {
      const state = char.status === 'dead' ? '死亡' : char.status === 'insane' ? '理智崩潰，仍活著' : char.status === 'down' ? '倒在地上，仍活著' : '活著';
      return `${char.name}${state}`;
    };
    const chars = (thread.characters || []).filter((char) => char?.name).map(stateText);
    const charLine = chars.length ? `角色最後的狀態：${chars.join('；')}。` : '角色最後的狀態：沒有角色留下紀錄。';
    let narrative = `${outcome}${charLine}這段旅程到此結束，眾人帶著已經發生的事離開。`;
    if (truth) narrative += `\n事情的真相：${truth}`;
    return narrative;
  }

  function finishEndingFallback(thread, turn) {
    const narrative = serverEndingNarrative(thread);
    if (!narrative) return false;
    turn.narrative = R.cleanPunctuation(narrative);
    turn.engine = '規則引擎';
    turn.status = 'done';
    return true;
  }

  async function processEndingTurn(thread, turn, timing) {
    if (!hasPlayedTurns(thread) && thread.state?.quest) {
      finishEndingFallback(thread, turn);
      return;
    }
    const out = await gm.writeEnding({ world: worldFor(thread), thread }, timing);
    assertTurnActive(thread, turn);
    turn.engine = out.engine;
    let narrative = toTW(String(out.data?.narrative || '').replace(/\r/g, '').trim());
    if (!narrative) {
      finishEndingFallback(thread, turn);
      return;
    }
    if (Array.from(narrative).length > 500) {
      const chars = Array.from(narrative).slice(0, 500).join('');
      const last = Math.max(chars.lastIndexOf('。'), chars.lastIndexOf('！'), chars.lastIndexOf('？'));
      narrative = last >= 199 ? chars.slice(0, last + 1) : chars;
    }
    narrative = stripQuestCauseInventions(thread, narrative);
    narrative = stripEndingCauseClaims(thread, narrative);
    if (!narrative.trim() || nlen(narrative) < 80) {
      finishEndingFallback(thread, turn);
      return;
    }
    const quest = thread.state?.quest;
    const truth = Array.isArray(quest?.truth) ? quest.truth.filter((x) => text(x)) : [];
    if (truth.length) narrative += `\n事情的真相：${punctuatedTruth(truth)}`;
    turn.narrative = R.cleanPunctuation(narrative);
    turn.status = 'done';
  }

  function assertStepEligible(thread, turn, char) {
    if (!char || char.status !== 'alive') throw new Error('step character unavailable');
    if (turn.input?.stepCharacterId && turn.input.stepCharacterId !== char.id) throw new Error('step character changed');
    const quest = thread.state?.quest;
    if (!quest || quest.status !== 'open' || !Array.isArray(quest.stages) || !quest.stages.length) throw new Error('step no longer available');
    const index = questStageIndex(quest);
    if (int(turn.input?.stepStage, -1) !== index || !questStepGoal(thread)) throw new Error('step no longer available');
  }

  function assertActionEligible(thread, turn, char, input, lastStand) {
    if (input?.step === true) {
      assertStepEligible(thread, turn, char);
      combatGate(thread, char);
      return;
    }
    if (!char || (char.status !== 'alive' && !lastStand)) throw new Error('character unavailable');
    if (lastStand && !lastStandFor(thread, char)) throw new Error('last stand no longer available');
    if (!lastStand) combatGate(thread, char); // 排隊期間先攻可能已輪到隊友
  }

  async function processWorldTurn(thread, turn, player, timing) {
    const out = await gm.worldTurn({ world: worldFor(thread), thread, input: { type: 'world', text: turn.text } }, timing);
    assertTurnActive(thread, turn);
    turn.engine = out.engine;
    beginUndo(thread, turn);
    const verdict = normalizeVerdict(out.data);
    const normalized = normalizeNarrativeResult(out.data);
    turn.verdict = verdict;
    let narrativeText = fixUnclosedQuotes(normalized.narrative, [...(thread.characters || []).map((c) => c.name), ...(thread.state?.npcs || []).map((npc) => npc.name)]);
    narrativeText = removeRepeatedSentences(thread, narrativeText);
    narrativeText = stripQuestCauseInventions(thread, narrativeText);
    if (nlen(narrativeText) < 80) narrativeText = serverWorldNarrative(turn, verdict);
    const introduced = verdict.result !== 'reject' ? applyWorldUpdates(thread, normalized.updates, { next: out.data?.next, inputText: turn.text, narrative: narrativeText, by: turn.by }) : [];
    if (verdict.result !== 'reject') narrativeText = introduceNewNpcs(narrativeText, introduced);
    turn.narrative = R.cleanPunctuation(narrativeText);
    recordQuestClues(thread, turn.narrative);
    if (verdict.result !== 'reject') applyQuestOutcome(thread, turn, normalized.quest, { action: false, rolls: [] });
    turn.status = 'done';
    recordRoundMemory(thread, turn, out.data);
  }

  async function processActionTurn(thread, turn, player, input, timing) {
    const char = thread.characters.find((c) => c.id === turn.characterId);
    const spentBefore = spentMentionedFor(thread, char, turn.text);
    const lastStand = input.lastStand === true;
    assertActionEligible(thread, turn, char, input, lastStand);
    if (input.push && typeof input.push === 'object') {
      if (lastStand) throw new Error('push no longer available');
      const available = pushDetails(thread, char, turn.id);
      if (!available || available.turnId !== input.push.turnId) throw new Error('push no longer available');
    }
    const judgmentOut = await gm.judgeAction({ world: worldFor(thread), thread, character: char, input: { type: 'action', text: turn.text } }, timing);
    assertTurnActive(thread, turn);
    assertActionEligible(thread, turn, char, input, lastStand);
    turn.engine = judgmentOut.engine;
    beginUndo(thread, turn);
    const judgmentInput = { ...judgmentOut.data, stakes: cleanStakes(judgmentOut.data?.stakes) };
    const result = resolveActionRolls(thread, turn, char, judgmentInput, input, { lastStand });
    const stepInfo = stepAdvanceInfo(thread, turn, result.rolls, input, { teamDefeated: result.teamDefeated })
      || finishInfo(thread, turn, result);
    const lastMiss = lastStageMiss(thread, turn, result, input);
    if (result.outcomeFact) addFact(thread, { kind: 'confirmed', text: result.outcomeFact, turn: now() });
    if (stepInfo?.canPass && stepInfo.done) addFact(thread, { kind: 'confirmed', text: stepFact(stepInfo), turn: now() });
    turn.rolls = result.rolls;
    turn.status = 'narrating';
    assertTurnWithinDeadline(turn);
    persist(thread);

    const narrativeOut = await gm.narrateAction({
      world: worldFor(thread), thread, character: char,
      input: { type: 'action', text: turn.text },
      results: { rolls: result.rolls, success: result.success, reason: judgmentOut.data.reason || '', stakes: result.judgment.stakes || '', outcomeFact: result.outcomeFact, combat: result.combat, defeatedFoes: result.defeatedFoes, downedCharacters: result.downedCharacters, pushFailed: result.pushFailed, pushDamage: result.pushDamage, lastStand: result.lastStand, availableClue: lastMiss ? '' : nextQuestClue(thread), stepDone: stepInfo?.canPass ? stepInfo.done : '', notDone: lastMiss?.done || '' },
    }, timing);
    assertTurnActive(thread, turn);
    turn.engine = narrativeOut.engine;
    // 收尾的行動失敗了：模型常照著完成條件寫成辦成，字詞比對分不出來，所以整篇由伺服器寫，模型稿的更新也不收。
    const normalized = normalizeNarrativeResult(lastMiss?.attempt
      ? { narrative: lastMissNarrative(thread, turn, char, lastMiss) }
      : narrativeOut.data);
    let narrativeText = fixUnclosedQuotes(normalized.narrative, [...(thread.characters || []).map((c) => c.name), ...(thread.state?.npcs || []).map((npc) => npc.name)]);
    if (!lastMiss?.attempt) narrativeText = removeRepeatedSentences(thread, narrativeText);
    narrativeText = pruneAttackContradictions(narrativeText, result.rolls.filter((roll) => roll?.kind === 'attack'));
    narrativeText = stripRollContradictions(narrativeText, result);
    narrativeText = stripStepDenials(narrativeText, stepInfo?.canPass);
    narrativeText = stripQuestCauseInventions(thread, narrativeText);
    const lead = attackLead(result.rolls) || (stepInfo?.judged && result.outcomeFact) || stepFact(stepInfo) || result.outcomeFact;
    if (lead) narrativeText = lead + narrativeText;
    const missed = lead ? '' : failLead({ rolls: result.rolls, success: result.success, stakes: result.judgment.stakes, lastStand: result.lastStand });
    if (missed && !narrativeText.includes(missed)) narrativeText = missed + narrativeText;
    if (nlen(narrativeText) < 80 && !lastMiss?.attempt) narrativeText = serverActionNarrative(turn, char, result, stepInfo);
    const causeRoll = result.rolls.find((roll) => roll.actor === char.name && roll.kind !== 'san' && !roll.sideEffect);
    const hpCause = result.judgment.stakes || `${causeRoll?.label || '判定'}失敗`;
    const proofNarrative = narrativeText;
    const introduced = applyWorldUpdates(thread, normalized.updates, { next: lastMiss?.attempt ? [] : narrativeOut.data?.next, inputText: turn.text, narrative: narrativeText, by: turn.by });
    narrativeText = introduceNewNpcs(narrativeText, introduced);
    turn.narrative = R.cleanPunctuation(narrativeText);
    applySelfUpdates(thread, turn, char, normalized.updates, result.success, {
      ignoreHp: lastStand || result.combatTouched || result.rolls.some((roll) => roll?.kind === 'attack'),
      ignoreItemsMoney: result.rolls.some((roll) => roll?.kind === 'attack'),
      hpCause,
      moneyMentioned: mentionsMoney([narrativeText, turn.text], worldFor(thread).currency),
      narrative: narrativeText,
      playerText: turn.text,
      spentItems: spentBefore,
    });
    applyQuestOutcome(thread, turn, normalized.quest, { action: true, rolls: result.rolls, proofNarrative, step: input.step === true, teamDefeated: result.teamDefeated });
    if (stepInfo?.canPass && thread.state?.quest?.status === 'open' && questStageIndex(thread.state.quest) === stepInfo.index) {
      advanceQuestStage(thread, turn, { teamDefeated: result.teamDefeated });
    }
    const settled = lastMiss ? narrativeText : settleQuestClues(thread, turn, narrativeText);
    if (settled !== narrativeText) turn.narrative = R.cleanPunctuation(settled);
    turn.status = 'done';
    recordRoundMemory(thread, turn, narrativeOut.data);
  }

  const vitalsOf = (c) => JSON.stringify([c?.hp, c?.san, c?.slots?.now, c?.status, c?.conditions]);

  // 只在回合真的要改動角色前呼叫。存進團裡，伺服器重啟後仍能還原。
  function beginUndo(thread, turn) {
    thread.undo = clone({ turnId: turn.id, characters: thread.characters, state: thread.state, alignLog: thread.alignLog, ops: [] });
  }

  function rollbackTurn(thread, turn) {
    const undo = thread.undo;
    if (undo?.turnId !== turn.id) return;
    delete thread.undo;
    thread.characters = undo.characters;
    thread.state = ensureStateShape(undo.state);
    thread.alignLog = undo.alignLog;
    for (const entry of undo.ops) {
      const char = thread.characters.find((c) => c.id === entry.characterId);
      const before = clone({ characters: thread.characters, state: thread.state });
      try {
        replaying = [...entry.dice];
        const vitals = vitalsOf(char);
        applyQuick(thread, char, entry.op, entry.body);
        if (entry.op === 'use' && entry.effective && vitalsOf(char) === vitals) throw new Error('用藥已無作用，退回物品');
      } catch {
        // 這步依賴被取消的回合（例如花掉那回合才賺到的錢），只能一起失效，但要讓玩家知道。
        thread.characters = before.characters;
        thread.state = before.state;
        systemTurn(thread, null, '還原行動', { notices: [{ kind: 'event', text: `${char?.name || '角色'}的「${QUICK_NAMES[entry.op]}」因為回合取消而失效。` }] });
      } finally {
        replaying = null;
      }
    }
  }

  function failTurn(thread, turn) {
    rollbackTurn(thread, turn);
    turn.status = 'failed';
    turn.narrative = '';
    turn.notices = [];
    turn.verdict = turn.type === 'world' ? turn.verdict : null;
    deleteUsage(turn.id);
  }

  // 從資料庫冷載入時還在進行的回合，執行它的伺服器已經不在，不會再寫完。
  function recoverOrphans(thread) {
    const orphans = (thread.turns || []).filter((t) => t.status === 'judging' || t.status === 'narrating');
    if (!orphans.length) return;
    for (const turn of orphans) {
      if (turn.type === 'quest') removeQuestTurn(thread, turn);
      else if (turn.type === 'ending') {
        if (!finishEndingFallback(thread, turn)) removeEndingTurn(thread, turn);
      } else failTurn(thread, turn);
    }
    persist(thread);
  }

  function assertTurnWithinDeadline(turn) {
    const startedAt = int(turn.startedAt, 0);
    if (!startedAt || now() - startedAt < turnLimitMs) return;
    const error = new Error('turn deadline exceeded');
    error.turnTimeout = true;
    throw error;
  }

  function assertTurnActive(thread, turn) {
    const current = (thread.turns || []).find((x) => x.id === turn.id);
    if (deletedThreads.has(thread.id) || !current || current.status === 'done' || current.status === 'failed') {
      const error = new Error('turn no longer active');
      error.turnStopped = true;
      throw error;
    }
    assertTurnWithinDeadline(turn);
  }

  async function processTurn(threadId, turnId) {
    const thread = loadThread(threadId);
    if (!thread) return;
    const turn = (thread.turns || []).find((t) => t.id === turnId);
    if (!turn || turn.status === 'done' || turn.status === 'failed') return;
    const player = findPlayer(turn.playerId);
    const input = turn.input || {};
    turn.startedAt = now();
    const timing = { deadlineAt: int(turn.startedAt, 0) + turnLimitMs };
    const runningKey = `${threadId}:${turnId}`;
    runningTurns.add(runningKey);
    try {
      if (turn.type === 'world') await processWorldTurn(thread, turn, player, timing);
      else if (turn.type === 'quest') await processQuestTurn(thread, turn, timing);
      else if (turn.type === 'ending') await processEndingTurn(thread, turn, timing);
      else await processActionTurn(thread, turn, player, input, timing);
      assertTurnWithinDeadline(turn);
      delete thread.undo;
    } catch (e) {
      if (!e?.turnStopped) console.error('turn failed', turn.type, e?.message || e);
      if (turn.type === 'quest') removeQuestTurn(thread, turn);
      else if (turn.type === 'ending') {
        // 有委託的團，模型空白、太短、逾時或出錯都一定有收尾；不看錯誤訊息的字決定。
        if (!e?.turnStopped) finishEndingFallback(thread, turn);
        if (turn.status !== 'done') removeEndingTurn(thread, turn);
      } else failTurn(thread, turn);
    } finally {
      runningTurns.delete(runningKey);
    }
    persist(thread);
  }

  function settleQueueEntry(entry) {
    if (!entry || entry.settled) return;
    entry.settled = true;
    for (const resolve of entry.waiters) resolve();
    entry.waiters.clear();
  }

  function waitForQueueEntry(entry) {
    if (!entry || entry.settled) return Promise.resolve();
    return new Promise((resolve) => entry.waiters.add(resolve));
  }

  function abandonQueueTurn(threadId, turnId) {
    const entry = queueEntries.get(`${threadId}:${turnId}`);
    if (!entry || entry.abandoned) return;
    entry.abandoned = true;
    settleQueueEntry(entry);
    if (queues.get(threadId) === entry) queues.delete(threadId);
  }

  function scheduleTurn(threadId, turnId) {
    const previous = queues.get(threadId) || null;
    const entry = { key: `${threadId}:${turnId}`, waiters: new Set(), settled: false, abandoned: false, promise: null };
    queueEntries.set(entry.key, entry);
    const run = waitForQueueEntry(previous)
      .then(() => new Promise((resolve) => setTimeout(resolve, 0)))
      .then(() => processTurn(threadId, turnId))
      .catch(() => {});
    entry.promise = run;
    queues.set(threadId, entry);
    run.finally(() => {
      settleQueueEntry(entry);
      queueEntries.delete(entry.key);
      if (queues.get(threadId) === entry) queues.delete(threadId);
    });
  }

  function sweepStuck(thread) {
    let changed = false;
    for (const turn of thread.turns || []) {
      if (turn.status !== 'judging' && turn.status !== 'narrating') continue;
      // 仍在記憶體佇列等待的回合還沒開始執行，不得用送出的時間誤判逾時。
      if (!runningTurns.has(`${thread.id}:${turn.id}`)) continue;
      const startedAt = int(turn.startedAt, 0);
      if (startedAt && now() - startedAt >= turnLimitMs) {
        if (turn.type === 'quest') removeQuestTurn(thread, turn);
        else if (turn.type === 'ending') {
          if (!finishEndingFallback(thread, turn)) removeEndingTurn(thread, turn);
        } else failTurn(thread, turn);
        abandonQueueTurn(thread.id, turn.id);
        changed = true;
      }
    }
    if (changed) persist(thread);
  }

  function requirePlayer(request) {
    const code = text(request.headers.get('x-player'), 32);
    const player = findPlayerByCode(code);
    if (!player) throwErr('unauthorized', '請先建立或還原玩家身分。', 401);
    return player;
  }

  function ensureWritable(thread) {
    if (thread.status === 'ended') throwErr('ended', '這團已經結束，只能回顧故事。', 409);
  }

  function jsonResponse(data, status = 200, request = null) {
    const headers = { ...JSONH, vary: 'Origin' };
    const origin = request?.headers.get('origin');
    if (origin && ORIGINS.has(origin)) headers['access-control-allow-origin'] = origin;
    return new Response(JSON.stringify(data), { status, headers });
  }

  function errorResponse(e, request) {
    if (!e?.api) console.error('internal', e?.stack || e);
    const api = e?.api || errorInfo('internal', '命運之線打了結，請稍後再試。', 500);
    return jsonResponse({ error: { code: api.code, message: api.message, ...(api.extra || {}) } }, api.status, request);
  }

  async function readBody(request) {
    if (int(request.headers.get('content-length'), 0) > MAX_BODY) throwErr('too_large', '內容太長，請精簡後再送。', 413);
    const raw = await request.text();
    if (raw.length > MAX_BODY) throwErr('too_large', '內容太長，請精簡後再送。', 413);
    if (!raw.trim()) return {};
    try { return JSON.parse(raw); }
    catch { throwErr('bad_json', '送出的格式不是有效 JSON。', 400); }
  }

  async function createPlayer(body, iphash) {
    if (text(body.code, 20)) {
      const player = findPlayerByCode(text(body.code, 20));
      if (!player) throwErr('bad_code', '找不到這組玩家代碼。', 404);
      return player;
    }
    checkSimpleThrottle(`newplayer:${iphash}`, 10, HOUR, '這個連線建立玩家太頻繁，請等 {wait} 秒。');
    let playerId = id('player');
    while (findPlayer(playerId)) playerId = id('player');
    const player = { id: playerId, name: toTW(text(body.name, 16) || '旅人'), code: makeCode(), iphash, createdAt: now() };
    rows('INSERT INTO players (id, name, code, iphash, createdAt) VALUES (?, ?, ?, ?, ?)', player.id, player.name, player.code, player.iphash, player.createdAt);
    rows('INSERT INTO throttle (k, at, batch) VALUES (?, ?, ?)', `newplayer:${iphash}`, now(), null);
    return player;
  }

  function makeThread(body, player) {
    const key = text(body.world, 20);
    if (!WORLDS[key]) throwErr('bad_world', '找不到這個世界。', 400);
    checkSimpleThrottle(`openthread:${player.id}`, 8, DAY, '今天開的團已經夠多了，請等 {wait} 秒。');
    const custom = key === 'custom' ? {
      name: toTW(text(body.custom?.name, 600) || '自訂世界'),
      tone: toTW(text(body.custom?.tone, 600)),
      lore: toTW(text(body.custom?.lore, 600)),
      opening: toTW(text(body.custom?.opening, 600)),
    } : null;
    const base = WORLDS[key];
    const worldName = custom?.name || base.name;
    const opening = custom ? (custom.opening || custom.lore || '故事從一陣沉默開始。') : base.opening;
    const thread = {
      id: id('thread'),
      title: toTW(text(body.title, 40) || worldName),
      world: key,
      worldName,
      pitch: custom ? (custom.lore || custom.name) : base.pitch,
      ownerId: player.id,
      status: 'active',
      open: body.open !== false,
      custom,
      rev: 0,
      createdAt: now(),
      updatedAt: now(),
      characters: [],
      state: {
        location: custom ? '' : base.location,
        time: custom ? '' : base.time,
        npcs: clone(base.npcs || []),
        factions: clone(base.factions || []),
        hooks: [],
        combat: null,
        log: [],
        next: clone(base.starts || []).slice(0, 3),
      },
      turns: [],
      alignLog: [],
      likes: {},
    };
    ensureStoryState(thread);
    thread.turns.push({
      id: id('turn'), type: 'opening', by: 'GM', characterId: null, text: '開場', status: 'done', rolls: [],
      verdict: null, narrative: toTW(opening), notices: [], engine: '規則引擎', at: now(),
    });
    rows('INSERT INTO throttle (k, at, batch) VALUES (?, ?, ?)', `openthread:${player.id}`, now(), null);
    persist(thread);
    requestQuest(thread, player, null, false);
    return thread;
  }

  async function createCharacter(thread, body, player, iphash) {
    ensureWritable(thread);
    const lockKey = `${thread.id}:${player.id}`;
    if (deathPendingFor(thread, player.id)) throwErr('death_pending', '角色的生死還沒有定案，等這回合結束再創新角色。', 409);
    if (activeCharacter(thread, player.id) || characterLocks.has(lockKey)) throwErr('has_character', '你已經有還在旅途中的角色。', 409);
    characterLocks.add(lockKey);
    try {
      const input = {
        name: toTW(text(body.name, 16)),
        job: toTW(text(body.job, 30)),
        background: toTW(text(body.background, 120)),
        race: toTW(text(body.race, 30)),
        align: { law: clamp(body.align?.law, -1, 1, 0), moral: clamp(body.align?.moral, -1, 1, 0) },
      };
      if (!input.name || !input.job || !input.background) throwErr('bad_input', '角色名、職業與背景都要填。', 400);
      const nameKey = input.name.replace(/\s/g, '').toLowerCase();
      if ((thread.characters || []).some((c) => c.status !== 'dead' && String(c.name || '').replace(/\s/g, '').toLowerCase() === nameKey)) {
        throwErr('duplicate_name', '這個名字已經有還活著的角色使用。', 409);
      }
      checkGmThrottle({ player, thread, iphash });
      const batch = id('gm');
      recordGmUsage({ player, thread, iphash, batch });
      let plan = null;
      let engine = '規則引擎';
      try {
        const out = await gm.createCharacter({ world: worldFor(thread), thread, input });
        plan = out.data;
        engine = out.engine;
      } catch {
        plan = null;
        engine = '規則引擎';
      }
      const c = R.buildCharacter({ world: worldFor(thread), ...input, plan, rng });
      c.id = id('char');
      c.playerId = player.id;
      thread.characters.push(c);
      if (thread.undo) thread.undo.characters.push(clone(c));
      systemTurn(thread, player, `${player.name}創建了${c.name}`, { notices: [{ kind: 'manage', text: `${c.name}加入隊伍。` }] }).engine = engine;
      persist(thread);
      // 開團時委託沒寫成，有人加入就再補一次，免得整團沒有任務。
      if (!thread.state?.quest && !questInProgress(thread) && !hasPlayedTurns(thread)) requestQuest(thread, player, null, false);
      return c;
    } finally {
      characterLocks.delete(lockKey);
    }
  }

  function combatGate(thread, char) {
    const combat = thread.state.combat;
    if (!combat || !char) return;
    const entry = combat.order?.[int(combat.idx, 0)];
    if (entry?.side === 'pc' && entry.id !== char.id) throwErr('not_your_turn', '現在輪到另一位角色行動。', 409);
  }

  function postTurn(thread, body, player, iphash) {
    ensureWritable(thread);
    const type = body.type;
    if (!['action', 'world'].includes(type)) throwErr('bad_input', '回合類型不正確。', 400);
    const wantsStep = body.step === true;
    if (wantsStep && body.push === true) throwErr('step_push', '指定行動不能同時推骰。', 409);
    let content = toTW(text(body.text, 300));
    let stepInput = null;
    const char = activeCharacter(thread, player.id);
    const lastStand = type === 'action' && lastStandFor(thread, char);
    if (wantsStep) {
      if (type !== 'action') throwErr('bad_input', '指定行動只能是角色行動。', 400);
      if (!char || char.status !== 'alive') throwErr('need_character', '指定行動需要一位活著的角色。', 409);
      const quest = thread.state?.quest;
      const index = quest ? questStageIndex(quest) : 0;
      content = questStepGoal(thread) || '';
      if (!content) throwErr('step_unavailable', '現在還沒有指定行動。', 409);
      const pending = (thread.turns || []).some((turn) => turn.type === 'action'
        && turn.input?.step === true
        && int(turn.input.stepStage, -1) === index
        && (turn.status === 'judging' || turn.status === 'narrating'));
      if (pending) throwErr('step_pending', '這一段已經有指定行動在處理。', 409);
      stepInput = { step: true, stepStage: index, stepCharacterId: char.id };
    } else if (!content) {
      throwErr('bad_input', '請先寫一點內容再送出。', 400);
    }
    if (type === 'action') {
      if (!char || (char.status !== 'alive' && !lastStand)) throwErr('need_character', '你需要一位仍能行動的角色。', 409);
      if (!lastStand) combatGate(thread, char);
    } else if (!thread.open && !char) {
      throwErr('spectators_closed', '這團已關閉圍觀指令，先加入角色才能參與。', 403);
    }
    let pushInput = null;
    if (body.push === true) {
      if (lastStand) throwErr('no_push', '現在不能推骰。', 409);
      const details = type === 'action' ? pushDetails(thread, char) : null;
      if (!details) throwErr('no_push', '現在不能推骰。', 409);
      pushInput = {
        turnId: details.turnId,
        skill: details.skill,
        skillKey: details.skillKey,
        dc: details.dc,
        level: details.level,
        adv: details.adv,
      };
    }
    checkGmThrottle({ player, thread, iphash });
    const turn = {
      id: id('turn'), type, by: player.name, playerId: player.id, characterId: type === 'action' ? char.id : null,
      text: content, input: { inspire: !!body.inspire, lastStand, ...(pushInput ? { push: pushInput } : {}), ...(stepInput || {}) }, status: 'judging', rolls: [], verdict: null, narrative: '',
      notices: [], engine: '', at: now(),
    };
    thread.turns.push(turn);
    if (thread.turns.length > 240) thread.turns = thread.turns.slice(-240);
    recordGmUsage({ player, thread, iphash, batch: turn.id });
    persist(thread);
    scheduleTurn(thread.id, turn.id);
    return turn;
  }

  function applyBoughtEffect(char, item) {
    if (item.fx === 'hit') char.attack.bonus = int(char.attack.bonus, 0) + 1;
    if (item.fx === 'ac') char.ac = int(char.ac, 10) + 1;
  }

  function applyQuick(thread, char, op, body) {
    const world = worldFor(thread);
    const rolls = [];
    const notices = [];
    let narrative = '';

    if ((op === 'short' || op === 'long') && thread.state.combat) throwErr('in_combat', '戰鬥中無法休息。', 409);
    if (op === 'death') {
      if (char.status !== 'down') throwErr('not_down', '只有倒地的角色需要死亡豁免。', 409);
      const roll = R.deathSave(char, rng);
      rolls.push(roll);
      narrative = roll.success ? `${char.name}的呼吸穩了一點。` : `${char.name}的生命正從指縫流失。`;
      if (char.status === 'dead') notices.push({ kind: 'death', text: `${char.name}死亡，靈魂前往${char.afterlife}。` });
    } else if (op === 'aid') {
      const target = thread.characters.find((c) => c.id === text(body.target, 80) && c.status === 'down');
      if (!target) throwErr('bad_target', '找不到需要救援的倒地角色。', 404);
      if (target.id === char.id) throwErr('bad_target', '倒地的角色不能救自己。', 409);
      target.hp = 1;
      target.status = 'alive';
      target.death = { ok: 0, fail: 0 };
      narrative = `${char.name}穩住了${target.name}的傷勢。`;
      notices.push({ kind: 'death', text: `${target.name}脫離瀕死狀態。` });
    } else if (op === 'short' || op === 'long') {
      narrative = R.rest(world, char, op, rng);
      const event = narrative.match(/途中發生事件：([^。]+)/);
      if (event) notices.push({ kind: 'event', text: `休息事件：${event[1]}。` });
    } else if (op === 'buy') {
      const item = (world.shop || []).find((x) => x.name === text(body.item, 40));
      if (!item) throwErr('bad_item', '商店裡沒有這件東西。', 404);
      if ((item.fx === 'hit' || item.fx === 'ac') && char.items.some((x) => x.name === item.name)) throwErr('bad_item', '這件永久強化只能買一次。', 409);
      if (item.fx === 'slot' && int(char.slots?.max, 0) <= 0) throwErr('no_slots', '這個角色沒有法術位，這類道具派不上用場。', 409);
      if (int(char.gold, 0) < int(item.price, 0)) throwErr('no_gold', '身上的錢不夠。', 409);
      char.gold -= int(item.price, 0);
      applyItem(char.items, item.name, 1, item.fx);
      forgetSpent(thread, item.name);
      applyBoughtEffect(char, item);
      narrative = `${char.name}買下了${item.name}。`;
      notices.push({ kind: 'gain', text: `${char.name}付出 ${item.price} ${world.currency}。` });
    } else if (op === 'sell') {
      const owned = char.items.find((x) => x.name === text(body.item, 40));
      if (!owned) throwErr('bad_item', '你沒有這件物品。', 404);
      const shopItem = (world.shop || []).find((x) => x.name === owned.name);
      const gain = Math.max(1, Math.floor(int(shopItem?.price, 10) / 2));
      applyItem(char.items, owned.name, -1);
      char.gold += gain;
      narrative = `${char.name}賣掉了${owned.name}。`;
    } else if (op === 'use') {
      const owned = char.items.find((x) => x.name === text(body.item, 40));
      if (!owned) throwErr('bad_item', '你沒有這件物品。', 404);
      const beforeUse = {
        hp: int(char.hp, 0),
        san: char.san === null ? null : int(char.san, 0),
        slots: int(char.slots?.now, 0),
        conditions: [...(char.conditions || [])],
      };
      const fx = owned.name === '艾草安神包' && world.key === 'coc'
        ? 'calm'
        : owned.fx || (world.shop || []).find((x) => x.name === owned.name)?.fx || 'none';
      if (fx === 'slot' && int(char.slots?.max, 0) <= 0) throwErr('no_slots', '這個角色沒有法術位，這類道具派不上用場。', 409);
      if (fx === 'heal') R.heal(char, rollDie(4) + rollDie(4) + 2);
      else if (fx === 'cure') char.conditions = char.conditions.filter((c) => c !== '中毒' && c !== '束縛');
      else if (fx === 'calm' && char.san !== null) char.san = Math.min(int(char.maxSan, 0), int(char.san, 0) + rollDie(4));
      else if (fx === 'slot' && char.slots?.max > 0) char.slots.now = Math.min(char.slots.max, int(char.slots.now, 0) + 1);
      else if (fx === 'hit' || fx === 'ac') throwErr('bad_item', '這件物品的強化已經生效，不需要使用。', 409);
      if (['heal', 'cure', 'calm', 'slot'].includes(fx)) {
        applyItem(char.items, owned.name, -1);
        if (!char.items.some((item) => item.name === owned.name && int(item.qty, 0) > 0)) rememberSpent(thread, owned.name);
      }
      narrative = `${char.name}使用了${owned.name}。`;

      const changes = [];
      const hpAfter = int(char.hp, 0);
      if (hpAfter !== beforeUse.hp) {
        const delta = hpAfter - beforeUse.hp;
        changes.push(`〈${char.name}〉${delta > 0 ? '回復' : '失去'} ${Math.abs(delta)} 點 HP（${beforeUse.hp} → ${hpAfter}）。`);
      }
      if (beforeUse.san !== null) {
        const sanAfter = int(char.san, 0);
        if (sanAfter !== beforeUse.san) {
          const delta = sanAfter - beforeUse.san;
          changes.push(`〈${char.name}〉${delta > 0 ? '回復' : '失去'} ${Math.abs(delta)} 點 SAN（${beforeUse.san} → ${sanAfter}）。`);
        }
      }
      const slotsAfter = int(char.slots?.now, 0);
      if (slotsAfter !== beforeUse.slots) {
        const delta = slotsAfter - beforeUse.slots;
        changes.push(`〈${char.name}〉${delta > 0 ? '回復' : '失去'} ${Math.abs(delta)} 格法術位（${beforeUse.slots} → ${slotsAfter}）。`);
      }
      for (const condition of beforeUse.conditions) {
        if (!char.conditions.includes(condition)) changes.push(`〈${char.name}〉解除狀態「${condition}」。`);
      }
      if (!changes.length) changes.push(`〈${char.name}〉使用「${owned.name}」沒有產生效果。`);
      for (const change of changes) notices.push({ kind: change.includes('沒有產生效果') ? 'event' : 'gain', text: change });
    } else if (op === 'skip') {
      if (!thread.state.combat) throwErr('no_combat', '現在沒有戰鬥可以跳過。', 409);
      const entry = thread.state.combat.order?.[int(thread.state.combat.idx, 0)];
      if (entry?.side === 'pc' && entry.id !== char.id) {
        const waited = now() - int(thread.state.combat.waitingSince, now());
        if (waited < 90_000) throwErr('not_your_turn', '現在輪到另一位角色行動。', 409);
      }
      advanceCombat(thread, { notices: [] }, rolls, notices);
      narrative = `${char.name}把主動權讓給命運。`;
    } else {
      throwErr('bad_input', '不認得這個快速操作。', 400);
    }

    return { rolls, notices, narrative };
  }

  function quick(thread, body, player) {
    ensureWritable(thread);
    const char = activeCharacter(thread, player.id);
    if (!char) throwErr('need_character', '你需要一位角色才能做這件事。', 409);
    const op = text(body.op, 20);
    if (char.status === 'down' && op !== 'death') throwErr('down', '倒地的角色只能做死亡豁免。', 409);
    const dice = [];
    let result;
    const vitals = vitalsOf(char);
    recording = dice;
    try { result = applyQuick(thread, char, op, body); } finally { recording = null; }
    // 跳過先攻屬於被取消的那段戰況，不重做。
    if (thread.undo && op !== 'skip') {
      thread.undo.ops.push({ characterId: char.id, op, dice, effective: vitalsOf(char) !== vitals, body: { item: text(body.item, 40), target: text(body.target, 80) } });
    }
    systemTurn(thread, player, `${player.name}使用快速行動 ${op}`, result);
    persist(thread);
  }

  function manage(thread, body, player, code, iphash) {
    const admin = !!adminCode && code === adminCode;
    if (!admin && player?.id !== thread.ownerId) throwErr('forbidden', '只有團主能管理這團。', 403);
    const op = text(body.op, 20);
    if (!['open', 'close', 'end', 'delete', 'quest'].includes(op)) throwErr('bad_input', '不認得這個管理操作。', 400);
    if (op !== 'delete') ensureWritable(thread);
    if (op === 'delete') {
      deleteThread(thread);
      return { deleted: true };
    }
    if (op === 'quest') {
      requestQuest(thread, player, iphash, true);
      return null;
    }
    if (op === 'open') thread.open = true;
    if (op === 'close') thread.open = false;
    if (op === 'end') {
      const busy = (thread.turns || []).some((t) => t.status === 'judging' || t.status === 'narrating')
        || [...characterLocks].some((key) => key.startsWith(`${thread.id}:`));
      if (busy) throwErr('busy', '還有回合或創角在進行，等它寫完再落幕。', 409);
      thread.status = 'ended';
    }
    const message = op === 'open' ? '團主重新開放圍觀指令。' : op === 'close' ? '團主關閉了圍觀指令。' : '團主為這段命運落下了帷幕。';
    systemTurn(thread, player || { name: '管理者' }, `管理操作 ${op}`, { notices: [{ kind: 'manage', text: message }] });
    if (op === 'end' && (hasPlayedTurns(thread) || thread.state?.quest)) {
      const ending = addEndingTurn(thread);
      persist(thread);
      scheduleTurn(thread.id, ending.id);
      return null;
    }
    persist(thread);
    return null;
  }

  async function route(request) {
    const { path, search } = parsePath(request.url);
    const method = request.method.toUpperCase();
    const iphash = hashIp(ipOf(request));
    const playerCode = text(request.headers.get('x-player'), 32);
    const maybePlayer = playerCode ? findPlayerByCode(playerCode) : null;

    if (method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(request) });
    if (path === '/api/player' && method === 'POST') {
      const player = await createPlayer(await readBody(request), iphash);
      return jsonResponse({ player: { id: player.id, name: player.name, code: player.code } }, 200, request);
    }
    if (path === '/api/player/name' && method === 'POST') {
      const player = requirePlayer(request);
      const body = await readBody(request);
      const name = toTW(text(body.name, 16));
      if (!name) throwErr('bad_input', '名字不能是空白。', 400);
      rows('UPDATE players SET name = ? WHERE id = ?', name, player.id);
      player.name = name;
      return jsonResponse({ player: { id: player.id, name: player.name, code: player.code } }, 200, request);
    }
    if (path === '/api/worlds' && method === 'GET') return jsonResponse({ worlds: Object.values(WORLDS) }, 200, request);
    if (path === '/api/threads' && method === 'GET') {
      const threads = allThreads();
      const sorted = threads.sort((a, b) => search.get('sort') === 'hot'
        ? (Object.keys(b.likes || {}).length + (b.turns || []).length) - (Object.keys(a.likes || {}).length + (a.turns || []).length)
        : int(b.createdAt, 0) - int(a.createdAt, 0));
      const failed = threads.reduce((sum, t) => sum + (t.turns || []).filter((x) => x.status === 'failed').length, 0);
      return jsonResponse({
        threads: sorted.map((t) => card(t, maybePlayer)),
        stats: { free: threads.reduce((sum, t) => sum + (t.turns || []).filter((x) => x.status === 'done' && (x.type === 'action' || x.type === 'world')).length, 0), failed },
      }, 200, request);
    }
    if (path === '/api/threads' && method === 'POST') {
      const player = requirePlayer(request);
      const thread = makeThread(await readBody(request), player);
      return jsonResponse({ thread: view(thread, player) }, 200, request);
    }

    const m = path.match(/^\/api\/threads\/([^/]+)(?:\/([^/]+))?$/);
    if (!m) throwErr('not_found', '找不到這條路。', 404);
    const thread = loadThread(decodeURIComponent(m[1]));
    if (!thread) throwErr('not_found', '找不到這團故事。', 404);
    const sub = m[2] || '';

    if (!sub && method === 'GET') {
      sweepStuck(thread);
      const watching = noteWatch(thread, maybePlayer, iphash);
      const rev = int(search.get('rev'), -1);
      if (rev >= 0 && rev === int(thread.rev, 0)) return jsonResponse({ unchanged: true, rev: thread.rev, watching }, 200, request);
      return jsonResponse({ thread: view(thread, maybePlayer, watching) }, 200, request);
    }

    if (sub === 'characters' && method === 'POST') {
      const player = requirePlayer(request);
      await createCharacter(thread, await readBody(request), player, iphash);
      return jsonResponse({ thread: view(thread, player) }, 200, request);
    }
    if (sub === 'turns' && method === 'POST') {
      const player = requirePlayer(request);
      postTurn(thread, await readBody(request), player, iphash);
      return jsonResponse({ thread: view(thread, player) }, 200, request);
    }
    if (sub === 'quick' && method === 'POST') {
      const player = requirePlayer(request);
      quick(thread, await readBody(request), player);
      return jsonResponse({ thread: view(thread, player) }, 200, request);
    }
    if (sub === 'like' && method === 'POST') {
      const player = requirePlayer(request);
      thread.likes = thread.likes && typeof thread.likes === 'object' ? thread.likes : {};
      let liked;
      if (thread.likes[player.id]) {
        delete thread.likes[player.id];
        liked = false;
      } else {
        thread.likes[player.id] = true;
        liked = true;
      }
      persist(thread);
      return jsonResponse({ likes: Object.keys(thread.likes).length, liked }, 200, request);
    }
    if (sub === 'manage' && method === 'POST') {
      const result = manage(thread, await readBody(request), maybePlayer, playerCode, iphash);
      if (result?.deleted) return jsonResponse({ deleted: true }, 200, request);
      return jsonResponse({ thread: view(thread, maybePlayer) }, 200, request);
    }
    throwErr('not_found', '找不到這條路。', 404);
  }

  function corsHeaders(request) {
    const headers = { vary: 'Origin', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type,x-player' };
    const origin = request?.headers.get('origin');
    if (origin && ORIGINS.has(origin)) headers['access-control-allow-origin'] = origin;
    return headers;
  }

  return {
    async handle(request) {
      try {
        if (request.method.toUpperCase() === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(request) });
        return await route(request);
      } catch (e) {
        return errorResponse(e, request);
      }
    },
    async idle() {
      for (;;) {
        const pending = [...queues.values()].filter((entry) => !entry.abandoned).map((entry) => entry.promise);
        if (!pending.length) return;
        await Promise.allSettled(pending);
      }
    },
  };
}
