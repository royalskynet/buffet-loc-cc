import { storagePrefix, titleArtKey } from './story-pack.js';

const SEEN_KEY = () => `${storagePrefix()}-seen-v1`;
const ART_KEY = () => `${storagePrefix()}-art-v1`;
const NOTES_KEY = () => `${storagePrefix()}-notes-v1`;

export function hashLine(text) {
  let hash = 2166136261;
  for (const char of String(text || '')) {
    hash ^= char.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function readList(key) {
  try {
    const list = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(list) ? list.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeList(key, list) {
  try { localStorage.setItem(key, JSON.stringify([...new Set(list)])); } catch {}
}

export function loadSeenHashes() {
  return new Set(readList(SEEN_KEY()));
}

export function markSeenLine(text) {
  const hash = hashLine(text);
  const list = readList(SEEN_KEY());
  if (!list.includes(hash)) {
    list.push(hash);
    writeList(SEEN_KEY(), list.slice(-1200));
  }
  return hash;
}

export function loadSeenArt() {
  return readList(ART_KEY());
}

export function markSeenArt(key) {
  if (!key || key === titleArtKey()) return;
  const list = readList(ART_KEY());
  if (!list.includes(key)) {
    list.push(key);
    writeList(ART_KEY(), list);
  }
}

// 解鎖句可以是一句或一組；回傳這行真的命中的那一句
function matchedPhrase(when, text) {
  return [when].flat().find((phrase) => phrase && text.includes(phrase)) || '';
}

export function createCasebook(data) {
  const clueIds = [];
  const factMap = {};
  const clueById = new Map((data.clues || []).map((clue) => [clue.id, clue]));
  const clueByName = new Map((data.clues || []).filter((clue) => typeof clue.name === 'string').map((clue) => [clue.name, clue]));
  const forgotten = new Set();
  const rewritten = new Map();

  function persistNotes() {
    try {
      localStorage.setItem(NOTES_KEY(), JSON.stringify({
        forgotten: [...forgotten],
        rewritten: Object.fromEntries(rewritten),
      }));
    } catch {}
  }

  function loadNotes() {
    try {
      const raw = JSON.parse(localStorage.getItem(NOTES_KEY()) || 'null');
      if (!raw || typeof raw !== 'object') return;
      if (Array.isArray(raw.forgotten)) {
        for (const id of raw.forgotten) {
          if (typeof id === 'string' && clueById.has(id)) forgotten.add(id);
        }
      }
      if (raw.rewritten && typeof raw.rewritten === 'object' && !Array.isArray(raw.rewritten)) {
        for (const [id, text] of Object.entries(raw.rewritten)) {
          if (clueById.has(id) && typeof text === 'string') rewritten.set(id, text);
        }
      }
    } catch {}
  }

  loadNotes();

  function unlockLine(line) {
    const text = String(line || '');
    const found = [];
    for (const clue of data.clues || []) {
      const phrase = clueIds.includes(clue.id) ? '' : matchedPhrase(clue.when, text);
      if (phrase) {
        clueIds.unshift(clue.id);
        if (!forgotten.has(clue.id)) found.push({ ...clue, when: phrase });
      }
    }
    for (const person of data.people || []) {
      const list = factMap[person.id] || [];
      (person.facts || []).forEach((fact, index) => {
        if (!list.includes(index) && matchedPhrase(fact.when, text)) list.push(index);
      });
      if (list.length) factMap[person.id] = list;
    }
    return found;
  }

  function forgetClue(name) {
    const clue = clueByName.get(name);
    if (!clue || !clueIds.includes(clue.id) || forgotten.has(clue.id)) return false;
    forgotten.add(clue.id);
    persistNotes();
    return true;
  }

  function rewriteClue(value) {
    const parts = String(value || '').split('／');
    const clue = clueByName.get(parts[0]);
    if (!clue || !clueIds.includes(clue.id) || forgotten.has(clue.id)) return false;
    rewritten.set(clue.id, parts.slice(1).join('／'));
    persistNotes();
    return true;
  }

  function serialize() {
    const facts = {};
    for (const [id, list] of Object.entries(factMap)) facts[id] = [...list];
    return {
      clues: [...clueIds],
      facts,
      notes: { forgotten: [...forgotten], rewritten: Object.fromEntries(rewritten) },
    };
  }

  function restore(saved, fallbackLog = []) {
    clueIds.length = 0;
    for (const key of Object.keys(factMap)) delete factMap[key];
    forgotten.clear();
    rewritten.clear();
    const validIds = new Set((data.clues || []).map((clue) => clue.id));
    const validPeople = new Map((data.people || []).map((person) => [person.id, (person.facts || []).length]));
    if (saved && typeof saved === 'object') {
      for (const id of Array.isArray(saved.clues) ? saved.clues : []) {
        if (validIds.has(id) && !clueIds.includes(id)) clueIds.push(id);
      }
      if (saved.facts && typeof saved.facts === 'object') {
        for (const [id, list] of Object.entries(saved.facts)) {
          const count = validPeople.get(id);
          if (!count || !Array.isArray(list)) continue;
          factMap[id] = [...new Set(list.filter((x) => Number.isInteger(x) && x >= 0 && x < count))];
        }
      }
      const notes = saved.notes;
      if (notes && typeof notes === 'object') {
        if (Array.isArray(notes.forgotten)) {
          for (const id of notes.forgotten) {
            if (validIds.has(id)) forgotten.add(id);
          }
        }
        if (notes.rewritten && typeof notes.rewritten === 'object' && !Array.isArray(notes.rewritten)) {
          for (const [id, text] of Object.entries(notes.rewritten)) {
            if (validIds.has(id) && typeof text === 'string') rewritten.set(id, text);
          }
        }
      }
    } else {
      for (const entry of fallbackLog) unlockLine(entry?.text || '');
    }
    persistNotes();
  }

  function reset() {
    clueIds.length = 0;
    for (const key of Object.keys(factMap)) delete factMap[key];
  }

  function clues() {
    return clueIds.map((id) => clueById.get(id)).filter(Boolean);
  }

  function people() {
    return (data.people || [])
      .filter((person) => (factMap[person.id] || []).length)
      .map((person) => ({
        ...person,
        unlockedFacts: (factMap[person.id] || []).map((index) => person.facts[index]).filter(Boolean),
      }));
  }

  return {
    data,
    unlockLine,
    forgetClue,
    rewriteClue,
    isForgotten: (id) => forgotten.has(id),
    isRewritten: (id) => rewritten.has(id),
    rewrittenText: (id) => rewritten.get(id),
    serialize,
    restore,
    reset,
    clues,
    people,
    isPersonUnlocked: (id) => Boolean((factMap[id] || []).length),
  };
}
