import { storagePrefix } from './story-pack.js';

let failureHandler = null;

export function setStorageFailureHandler(handler) {
  failureHandler = typeof handler === 'function' ? handler : null;
}

function reportWriteFailure() {
  try { failureHandler?.(); } catch {}
}

function key(suffix) {
  return `${storagePrefix()}-${suffix}`;
}

function validSaveData(data) {
  try {
    if (!data || typeof data !== 'object' || typeof data.inkState !== 'string') return null;
    JSON.parse(data.inkState);
    return data;
  } catch {
    return null;
  }
}

export function loadSave() {
  try {
    return validSaveData(JSON.parse(localStorage.getItem(key('save-v1')) || 'null'));
  } catch {
    return null;
  }
}

export function writeSave(data) {
  try {
    localStorage.setItem(key('save-v1'), JSON.stringify(data));
    return true;
  } catch {
    reportWriteFailure();
    return false;
  }
}

export function clearSave() {
  try { localStorage.removeItem(key('save-v1')); } catch {}
}

export function loadLastChoice() {
  try {
    return validSaveData(JSON.parse(localStorage.getItem(key('last-choice-v1')) || 'null'));
  } catch {
    return null;
  }
}

export function writeLastChoice(data) {
  try {
    localStorage.setItem(key('last-choice-v1'), JSON.stringify(data));
    return true;
  } catch {
    reportWriteFailure();
    return false;
  }
}

export function clearLastChoice() {
  try { localStorage.removeItem(key('last-choice-v1')); } catch {}
}

export function loadSlot(slot) {
  try {
    return validSaveData(JSON.parse(localStorage.getItem(key(`slot-${slot}`)) || 'null'));
  } catch {
    return null;
  }
}

export function writeSlot(slot, data) {
  try {
    localStorage.setItem(key(`slot-${slot}`), JSON.stringify(data));
    return true;
  } catch {
    reportWriteFailure();
    return false;
  }
}

export function hasManualSlots() {
  for (let slot = 1; slot <= 6; slot += 1) {
    if (loadSlot(slot)) return true;
  }
  return false;
}

export function loadEndings() {
  try {
    const list = JSON.parse(localStorage.getItem(key('endings-v1')) || '[]');
    return Array.isArray(list) ? list.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function addEnding(name) {
  const seen = new Set(loadEndings());
  if (name) seen.add(name);
  const list = [...seen];
  try { localStorage.setItem(key('endings-v1'), JSON.stringify(list)); } catch { reportWriteFailure(); }
  return list;
}

export function seededRng(seed, state) {
  let a = (state ?? seed ?? 1) >>> 0 || 1;
  return {
    next() {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    state: () => a,
  };
}
