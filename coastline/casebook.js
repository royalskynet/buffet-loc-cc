import { storagePrefix, titleArtKey } from './story-pack.js';

const SEEN_KEY = () => `${storagePrefix()}-seen-v1`;
const ART_KEY = () => `${storagePrefix()}-art-v1`;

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

export function createCasebook(data) {
  const clueIds = [];
  const factMap = {};

  function unlockLine(line) {
    const text = String(line || '');
    const found = [];
    for (const clue of data.clues || []) {
      if (!clueIds.includes(clue.id) && clue.when && text.includes(clue.when)) {
        clueIds.unshift(clue.id);
        found.push(clue);
      }
    }
    for (const person of data.people || []) {
      const list = factMap[person.id] || [];
      (person.facts || []).forEach((fact, index) => {
        if (!list.includes(index) && fact.when && text.includes(fact.when)) list.push(index);
      });
      if (list.length) factMap[person.id] = list;
    }
    return found;
  }

  function serialize() {
    const facts = {};
    for (const [id, list] of Object.entries(factMap)) facts[id] = [...list];
    return { clues: [...clueIds], facts };
  }

  function restore(saved, fallbackLog = []) {
    clueIds.length = 0;
    for (const key of Object.keys(factMap)) delete factMap[key];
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
      return;
    }
    for (const entry of fallbackLog) unlockLine(entry?.text || '');
  }

  function reset() {
    clueIds.length = 0;
    for (const key of Object.keys(factMap)) delete factMap[key];
  }

  function clues() {
    return clueIds.map((id) => (data.clues || []).find((clue) => clue.id === id)).filter(Boolean);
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
    serialize,
    restore,
    reset,
    clues,
    people,
    isPersonUnlocked: (id) => Boolean((factMap[id] || []).length),
  };
}
