import { musicVolume, sfxVolume, subscribeSettings } from './settings.js';

const SAMPLE_RATE = 44100;

export const BEDS = Object.freeze({
  sea: {
    layers: [
      { type: 'noise', loop: 7, filter: { type: 'lowpass', freq: 430 }, gain: 0.22, lfo: { rate: 0.08, depth: 0.65 } },
      { type: 'noise', loop: 11, filter: { type: 'bandpass', freq: 980, q: 0.7 }, gain: 0.09, lfo: { rate: 0.13, depth: 0.75 } },
      { type: 'osc', wave: 'sine', freq: 47, gain: 0.018, lfo: { rate: 0.05, depth: 0.35 } },
    ],
  },
  room: {
    layers: [
      { type: 'noise', loop: 5, filter: { type: 'lowpass', freq: 180 }, gain: 0.075, lfo: { rate: 0.04, depth: 0.3 } },
      { type: 'noise', loop: 13, filter: { type: 'bandpass', freq: 520, q: 0.8 }, gain: 0.018, lfo: { rate: 0.09, depth: 0.5 } },
      { type: 'osc', wave: 'sine', freq: 58, gain: 0.026 },
      { type: 'osc', wave: 'sine', freq: 116, gain: 0.008 },
    ],
  },
  night: {
    layers: [
      { type: 'noise', loop: 9, filter: { type: 'lowpass', freq: 620 }, gain: 0.055, lfo: { rate: 0.06, depth: 0.5 } },
      { type: 'noise', loop: 17, filter: { type: 'highpass', freq: 2800 }, gain: 0.006, lfo: { rate: 0.21, depth: 0.7 } },
      { type: 'osc', wave: 'sine', freq: 4100, gain: 0.014, lfo: { rate: 6.7, depth: 0.92 } },
      { type: 'osc', wave: 'sine', freq: 5200, gain: 0.009, lfo: { rate: 9.3, depth: 0.9 } },
    ],
  },
  hall: {
    layers: [
      { type: 'noise', loop: 6, filter: { type: 'lowpass', freq: 320 }, gain: 0.04, lfo: { rate: 0.05, depth: 0.35 } },
      { type: 'noise', loop: 10, filter: { type: 'bandpass', freq: 1800, q: 2 }, gain: 0.012, lfo: { rate: 0.4, depth: 0.5 } },
      { type: 'osc', wave: 'sine', freq: 120, gain: 0.032 },
      { type: 'osc', wave: 'sine', freq: 240, gain: 0.01 },
      { type: 'osc', wave: 'sine', freq: 1560, gain: 0.006 },
    ],
  },
});

export const SFX = Object.freeze({
  choice: [
    { kind: 'noise', at: 0, peak: 0.07, dur: 0.06, freq: 1100, filter: 'bandpass', q: 1.8 },
    { kind: 'tone', at: 0.025, freq: 360, peak: 0.035, dur: 0.1, type: 'triangle', slide: -60 },
  ],
  clue: [
    { kind: 'noise', at: 0, peak: 0.04, dur: 0.12, freq: 2400, filter: 'highpass' },
    { kind: 'tone', at: 0.08, freq: 740, peak: 0.045, dur: 0.35, type: 'triangle' },
    { kind: 'tone', at: 0.22, freq: 980, peak: 0.032, dur: 0.3, type: 'sine' },
  ],
  message: [
    { kind: 'tone', at: 0, freq: 880, peak: 0.038, dur: 0.09, type: 'sine' },
    { kind: 'tone', at: 0.11, freq: 1174, peak: 0.034, dur: 0.13, type: 'sine' },
    { kind: 'noise', at: 0, peak: 0.018, dur: 0.05, freq: 1800, filter: 'bandpass', q: 3 },
  ],
  dice: [
    { kind: 'noise', at: 0, peak: 0.085, dur: 0.035, freq: 1600, filter: 'bandpass', q: 5 },
    { kind: 'noise', at: 0.085, peak: 0.075, dur: 0.03, freq: 2300, filter: 'bandpass', q: 5 },
    { kind: 'noise', at: 0.18, peak: 0.07, dur: 0.035, freq: 1900, filter: 'bandpass', q: 5 },
    { kind: 'noise', at: 0.31, peak: 0.06, dur: 0.04, freq: 2600, filter: 'bandpass', q: 5 },
  ],
  ending: [
    { kind: 'tone', at: 0, freq: 98, peak: 0.11, dur: 2.4, type: 'sine' },
    { kind: 'tone', at: 0.25, freq: 147, peak: 0.075, dur: 2.25, type: 'sine' },
    { kind: 'noise', at: 0.1, peak: 0.022, dur: 1.6, freq: 360, filter: 'lowpass' },
  ],
});

const ART_BEDS = Object.freeze({
  'alley-day': 'night',
  'arrive-stop': 'night',
  'back-seat': 'night',
  'call-taichung': 'room',
  'car-reverse': 'night',
  'car-ride': 'night',
  'contract-page': 'room',
  'contract-table': 'room',
  crash: 'night',
  'dinner-table': 'room',
  'end-four-lunch': 'night',
  'end-fourth-bowl': 'room',
  'end-lin': 'room',
  'end-lin-phone': 'room',
  'end-lin-sea': 'sea',
  'end-mom': 'room',
  'end-nineteen': 'room',
  'end-orange': 'sea',
  'end-run': 'night',
  'end-run-sea': 'sea',
  'end-seawall': 'sea',
  'end-self': 'night',
  'end-three': 'night',
  'end-three-morning': 'night',
  'end-twenty': 'night',
  'end-void': 'hall',
  'end-wen': 'room',
  grave: 'night',
  'grave-path': 'night',
  hospital: 'hall',
  'lane-night': 'night',
  'lin-blank': 'room',
  'lin-close': 'room',
  'lin-enter': 'room',
  'lin-sea': 'sea',
  'living-room': 'room',
  midnight: 'room',
  'mom-close': 'room',
  'mom-door': 'night',
  'mom-kitchen': 'room',
  'mom-stairs': 'hall',
  notebook: 'room',
  'pen-sign': 'room',
  'photo-wall': 'room',
  roof: 'night',
  'seawall-walk': 'sea',
  storeroom: 'room',
  'taichung-room': 'room',
  'ticket-three': 'room',
  'tide-1': 'sea',
  'tide-2': 'sea',
  'tide-3': 'sea',
  title: 'night',
  'vest-paper': 'room',
  'wen-close': 'room',
  'wen-room': 'room',
  'wen-stairs': 'hall',
  'yard-bike': 'night',
  'db-basement': 'hall',
  'db-bowls': 'room',
  'db-card': 'room',
  'db-counter': 'hall',
  'db-doorframe': 'hall',
  'db-drawer': 'room',
  'db-e01-off-shift': 'night',
  'db-e02-sunday': 'room',
  'db-e03-shaft': 'hall',
  'db-e04-notice': 'hall',
  'db-e05-court': 'hall',
  'db-e06-sixteen': 'room',
  'db-e07-two-bowls': 'room',
  'db-e08-replacement': 'hall',
  'db-e09-long-term': 'room',
  'db-e10-between-floors': 'hall',
  'db-e11-chiayi': 'night',
  'db-e12-recipient': 'room',
  'db-e13-outside': 'night',
  'db-fang': 'room',
  'db-footprint': 'hall',
  'db-frame': 'room',
  'db-hall8': 'hall',
  'db-handset': 'room',
  'db-hao': 'room',
  'db-he': 'room',
  'db-home8': 'room',
  'db-jia': 'room',
  'db-jia-check': 'room',
  'db-ledgers': 'room',
  'db-liao': 'room',
  'db-lift-car': 'hall',
  'db-lobby': 'hall',
  'db-mei': 'room',
  'db-mei-basement': 'hall',
  'db-mei-suit': 'room',
  'db-notebook': 'room',
  'db-notice': 'hall',
  'db-pan': 'room',
  'db-phone': 'room',
  'db-residents': 'hall',
  'db-rui': 'room',
  'db-rui-lock': 'room',
  'db-shelter': 'night',
  'db-shoes-box': 'room',
  'db-skates': 'room',
  'db-soymilk': 'room',
  'db-station': 'night',
  'db-taxi': 'night',
  'db-title': 'hall',
  'db-two-guards': 'hall',
  'db-xing': 'room',
  'db-xing-box': 'room',
  'db-xing-rui': 'room',
  'db-ya': 'room',
  'db-zhuo': 'room',
});

function seedFor(text) {
  let seed = 2166136261;
  for (const char of text) seed = ((seed ^ char.codePointAt(0)) * 16777619) >>> 0;
  return seed || 1;
}

function noiseBuffer(context, seconds, seed) {
  const length = Math.max(1, Math.floor(context.sampleRate * seconds));
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  let state = seed >>> 0 || 1;
  for (let i = 0; i < length; i += 1) {
    state = (state * 1664525 + 1013904223) >>> 0;
    data[i] = (state / 4294967296) * 2 - 1;
  }
  const fade = Math.min(128, Math.floor(length / 4));
  for (let i = 0; i < fade; i += 1) {
    const blend = i / fade;
    const end = length - fade + i;
    data[end] = data[end] * (1 - blend) + data[i] * blend;
  }
  return buffer;
}

function addGainLfo(context, param, layer, nodes) {
  if (!layer.lfo) return;
  const lfo = context.createOscillator();
  lfo.type = layer.lfo.wave || 'sine';
  lfo.frequency.value = layer.lfo.rate;
  const depth = context.createGain();
  depth.gain.value = layer.gain * (layer.lfo.depth ?? 0.5);
  lfo.connect(depth);
  depth.connect(param);
  lfo.start();
  nodes.push(lfo, depth);
}

function layerOutput(context, destination, layer, nodes) {
  const gain = context.createGain();
  gain.gain.value = layer.gain;
  gain.connect(destination);
  addGainLfo(context, gain.gain, layer, nodes);
  nodes.push(gain);
  return gain;
}

function buildNoiseLayer(context, destination, layer, nodes, seed) {
  const source = context.createBufferSource();
  source.buffer = noiseBuffer(context, layer.loop || 4, seed);
  source.loop = true;
  const output = layerOutput(context, destination, layer, nodes);
  if (layer.filter) {
    const filter = context.createBiquadFilter();
    filter.type = layer.filter.type;
    filter.frequency.value = layer.filter.freq;
    if (layer.filter.q) filter.Q.value = layer.filter.q;
    source.connect(filter);
    filter.connect(output);
    nodes.push(filter);
  } else {
    source.connect(output);
  }
  source.start();
  nodes.push(source);
}

function buildOscLayer(context, destination, layer, nodes) {
  const oscillator = context.createOscillator();
  oscillator.type = layer.wave || 'sine';
  oscillator.frequency.value = layer.freq;
  oscillator.connect(layerOutput(context, destination, layer, nodes));
  oscillator.start();
  nodes.push(oscillator);
}

function buildBed(context, destination, name) {
  const bed = BEDS[name] || BEDS.room;
  const nodes = [];
  bed.layers.forEach((layer, index) => {
    if (layer.type === 'noise') buildNoiseLayer(context, destination, layer, nodes, seedFor(`${name}:${index}`));
    else if (layer.type === 'osc') buildOscLayer(context, destination, layer, nodes);
  });
  return { nodes };
}

function envelope(param, at, attack, peak, duration) {
  param.setValueAtTime(0, at);
  param.linearRampToValueAtTime(peak, at + attack);
  param.exponentialRampToValueAtTime(0.0001, at + attack + duration);
}

function buildTone(context, destination, event, nodes) {
  const oscillator = context.createOscillator();
  oscillator.type = event.type || 'sine';
  oscillator.frequency.setValueAtTime(event.freq, event.at);
  if (event.slide) oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, event.freq + event.slide), event.at + event.dur);
  const gain = context.createGain();
  envelope(gain.gain, event.at, 0.012, event.peak, event.dur);
  oscillator.connect(gain);
  gain.connect(destination);
  oscillator.start(event.at);
  oscillator.stop(event.at + event.dur + 0.08);
  nodes.push(oscillator, gain);
}

function buildNoiseHit(context, destination, event, nodes) {
  const source = context.createBufferSource();
  source.buffer = noiseBuffer(context, Math.max(0.2, event.dur + 0.08), seedFor(`sfx:${event.at}:${event.freq}`));
  const filter = context.createBiquadFilter();
  filter.type = event.filter || 'bandpass';
  filter.frequency.value = event.freq;
  filter.Q.value = event.q || 1;
  const gain = context.createGain();
  envelope(gain.gain, event.at, 0.008, event.peak, event.dur);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(destination);
  source.start(event.at);
  source.stop(event.at + event.dur + 0.1);
  nodes.push(source, filter, gain);
}

function buildSfx(context, destination, name, startAt = 0) {
  const nodes = [];
  for (const event of SFX[name] || []) {
    const timed = { ...event, at: startAt + event.at };
    if (event.kind === 'tone') buildTone(context, destination, timed, nodes);
    else if (event.kind === 'noise') buildNoiseHit(context, destination, timed, nodes);
  }
  return { nodes };
}

function offlineContext(seconds) {
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!Offline) throw new Error('OfflineAudioContext unavailable');
  const length = Math.max(1, Math.round((Number.isFinite(seconds) ? seconds : 1) * SAMPLE_RATE));
  return new Offline(1, length, SAMPLE_RATE);
}

function renderedSamples(buffer) {
  return new Float32Array(buffer.getChannelData(0));
}

export async function renderBed(name, seconds = 4) {
  const context = offlineContext(seconds);
  buildBed(context, context.destination, BEDS[name] ? name : 'room');
  return renderedSamples(await context.startRendering());
}

export async function renderSfx(name, seconds = 3) {
  const context = offlineContext(seconds);
  buildSfx(context, context.destination, SFX[name] ? name : 'choice');
  return renderedSamples(await context.startRendering());
}

function bedForArt(key) {
  return ART_BEDS[key] || 'room';
}

function stopNodes(nodes) {
  for (const node of nodes) {
    try {
      if (node.stop) node.stop();
    } catch {}
    try {
      node.disconnect();
    } catch {}
  }
}

export function createAmbience() {
  let context = null;
  let bedBus = null;
  let sfxBus = null;
  let active = null;
  let desiredBed = 'room';
  let unlocked = false;
  let sfxLevel = sfxVolume();
  let musicAudible = musicVolume() > 0;

  function ensureContext() {
    if (context) return context;
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    try {
      context = new AudioCtor();
      bedBus = context.createGain();
      sfxBus = context.createGain();
      bedBus.connect(context.destination);
      sfxBus.connect(context.destination);
      updateVolumes();
    } catch {
      context = null;
      bedBus = null;
      sfxBus = null;
    }
    return context;
  }

  function outputScale() {
    return Math.max(0, Math.min(1, sfxLevel)) * (musicAudible ? 1 : 0);
  }

  function updateVolumes() {
    if (!context || !bedBus || !sfxBus) return;
    const scale = outputScale();
    const now = context.currentTime;
    try {
      bedBus.gain.setTargetAtTime(scale * 0.16, now, 0.12);
      sfxBus.gain.setTargetAtTime(scale * 0.42, now, 0.04);
    } catch {
      bedBus.gain.value = scale * 0.16;
      sfxBus.gain.value = scale * 0.42;
    }
  }

  subscribeSettings(() => {
    sfxLevel = sfxVolume();
    musicAudible = musicVolume() > 0;
    updateVolumes();
  });

  function fadeOut(old, now) {
    try {
      old.fade.gain.cancelScheduledValues(now);
      old.fade.gain.setValueAtTime(old.fade.gain.value, now);
      old.fade.gain.linearRampToValueAtTime(0, now + 1);
    } catch {}
    setTimeout(() => stopNodes(old.nodes), 1100);
  }

  function switchBed(name) {
    const current = ensureContext();
    if (!current || active?.name === name) return;
    const now = current.currentTime;
    if (active) fadeOut(active, now);
    const fade = current.createGain();
    fade.gain.setValueAtTime(0, now);
    fade.connect(bedBus);
    let built = null;
    try {
      built = buildBed(current, fade, name);
    } catch {
      try { fade.disconnect(); } catch {}
      return;
    }
    fade.gain.linearRampToValueAtTime(1, now + 1);
    active = { name, fade, nodes: [...built.nodes, fade] };
  }

  document.addEventListener('visibilitychange', () => {
    if (!context) return;
    try {
      if (document.hidden) context.suspend().catch(() => {});
      else if (unlocked) context.resume().catch(() => {});
    } catch {}
  });

  return {
    unlock() {
      unlocked = true;
      const current = ensureContext();
      if (!current) return;
      try {
        current.resume().catch(() => {});
      } catch {}
      updateVolumes();
      switchBed(desiredBed);
    },
    setArt(key) {
      try {
        desiredBed = bedForArt(key);
        document.body.dataset.bed = desiredBed;
        if (unlocked) switchBed(desiredBed);
      } catch {}
    },
    play(name) {
      try {
        if (!unlocked || !context || !sfxBus || document.hidden || !SFX[name]) return;
        if (context.state === 'suspended') context.resume().catch(() => {});
        buildSfx(context, sfxBus, name, context.currentTime + 0.01);
      } catch {}
    },
  };
}
