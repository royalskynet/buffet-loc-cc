const KEY = 'coastline-dinner-settings-v1';
const DEFAULTS = Object.freeze({
  speed: 'normal',
  size: 'm',
  auto: 'normal',
  volume: 60,
  sfx: 45,
  motion: false,
  contrast: false,
});
const choices = {
  speed: ['slow', 'normal', 'fast', 'instant'],
  size: ['m', 'l', 'xl'],
  auto: ['slow', 'normal', 'fast'],
};
let current = { ...DEFAULTS };
const listeners = new Set();

function clean(data) {
  const next = { ...DEFAULTS };
  if (!data || typeof data !== 'object') return next;
  for (const key of ['speed', 'size', 'auto']) {
    if (choices[key].includes(data[key])) next[key] = data[key];
  }
  for (const key of ['volume', 'sfx']) {
    if (Number.isFinite(Number(data[key]))) {
      next[key] = Math.max(0, Math.min(100, Math.round(Number(data[key]))));
    }
  }
  next.motion = Boolean(data.motion);
  next.contrast = Boolean(data.contrast);
  return next;
}

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch {}
}

function notify() {
  for (const fn of listeners) fn(getSettings());
}

export function loadSettings() {
  try {
    current = clean(JSON.parse(localStorage.getItem(KEY) || 'null'));
  } catch {
    current = { ...DEFAULTS };
  }
  return getSettings();
}

export function getSettings() {
  return { ...current };
}

export function applySettings() {
  document.body.dataset.size = current.size;
  document.body.dataset.motion = current.motion ? 'off' : '';
  document.body.dataset.contrast = current.contrast ? 'on' : '';
}

export function updateSetting(key, value) {
  if (['speed', 'size', 'auto'].includes(key)) {
    if (!choices[key].includes(value)) return current[key];
  } else if (key === 'volume' || key === 'sfx') {
    value = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
  } else if (key === 'motion' || key === 'contrast') {
    value = Boolean(value);
  } else {
    return undefined;
  }
  current = { ...current, [key]: value };
  persist();
  applySettings();
  notify();
  return value;
}

export function resetSettings() {
  current = { ...DEFAULTS };
  persist();
  applySettings();
  notify();
}

export function subscribeSettings(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function prefersReducedMotion() {
  return Boolean(current.motion) || Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

export function typeTiming() {
  return { slow: 45, normal: 100, fast: 220, instant: Infinity }[current.speed] || 100;
}

export function autoTiming() {
  return {
    slow: { base: 2400, perChar: 75 },
    normal: { base: 1300, perChar: 40 },
    fast: { base: 700, perChar: 18 },
  }[current.auto] || { base: 1300, perChar: 40 };
}

export function musicVolume() {
  return (current.volume / 100) * 0.53;
}

export function sfxVolume() {
  return current.sfx / 100;
}

function syncPanel(root) {
  for (const key of ['speed', 'size', 'auto']) {
    const group = root.querySelector(`#set-${key}`);
    if (!group) continue;
    for (const button of group.querySelectorAll('[data-value]')) {
      const on = button.dataset.value === current[key];
      button.setAttribute('aria-checked', String(on));
      button.classList.toggle('on', on);
    }
  }
  for (const key of ['volume', 'sfx']) {
    const input = root.querySelector(`#set-${key}`);
    if (input && input.value !== String(current[key])) input.value = String(current[key]);
    input?.style.setProperty('--v', `${current[key]}%`);
  }
  for (const key of ['motion', 'contrast']) {
    const input = root.querySelector(`#set-${key}`);
    if (input) {
      input.checked = current[key];
      input.setAttribute('aria-checked', String(current[key]));
    }
  }
}

export function bindSettingsPanel(root) {
  for (const key of ['speed', 'size', 'auto']) {
    const group = root.querySelector(`#set-${key}`);
    if (!group || group.dataset.bound) continue;
    group.dataset.bound = '1';
    group.addEventListener('click', (event) => {
      const button = event.target.closest('[data-value]');
      if (button) updateSetting(key, button.dataset.value);
    });
  }
  for (const key of ['volume', 'sfx']) {
    const input = root.querySelector(`#set-${key}`);
    if (input && !input.dataset.bound) {
      input.dataset.bound = '1';
      input.addEventListener('input', () => {
        input.style.setProperty('--v', `${input.value}%`);
        updateSetting(key, input.value);
      });
    }
  }
  for (const key of ['motion', 'contrast']) {
    const input = root.querySelector(`#set-${key}`);
    if (input && !input.dataset.bound) {
      input.dataset.bound = '1';
      input.addEventListener('change', () => updateSetting(key, input.checked));
    }
  }
  const reset = root.querySelector('.settings-reset');
  if (reset && !reset.dataset.bound) {
    reset.dataset.bound = '1';
    reset.addEventListener('click', () => {
      resetSettings();
      syncPanel(root);
    });
  }
  syncPanel(root);
  return () => syncPanel(root);
}

loadSettings();
