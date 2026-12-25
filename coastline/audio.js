import { musicVolume, prefersReducedMotion, subscribeSettings } from './settings.js';
const musicMap = {
  archive: 'm2-investigate-day', clinic: 'm2-investigate-day',
  harbor: 'm3-investigate-night', tense: 'm4-confront',
  crisis: 'm5-expose', theme: 'm6-protect',
};
function reduced() {
  return prefersReducedMotion();
}

function fade(el, to, ms, done) {
  const token = (el.__fadeToken || 0) + 1;
  el.__fadeToken = token;
  const finish = () => {
    if (el.__fadeToken === token && done) done();
  };
  const from = el.volume;
  if (reduced() || ms <= 0) {
    el.volume = to;
    finish();
    return;
  }
  const start = performance.now();
  const tick = (now) => {
    if (el.__fadeToken !== token) return;
    const t = Math.min(1, (now - start) / ms);
    el.volume = Math.max(0, Math.min(1, from + (to - from) * t));
    if (t < 1) requestAnimationFrame(tick);
    else finish();
  };
  requestAnimationFrame(tick);
}

export function createAudio() {
  let key = null;
  let el = null;
  let unlocked = false;
  let muted = false;
  let ducked = false;
  let volume = musicVolume();
  const targetVolume = () => (ducked ? 0 : volume);
  subscribeSettings(() => {
    volume = musicVolume();
    if (el && !muted) fade(el, targetVolume(), 250);
  });

  function stop() {
    const old = el;
    el = null;
    if (!old) return;
    fade(old, 0, 500, () => old.pause());
  }

  function play() {
    if (!unlocked || muted || !key || key === 'none') return;
    const file = musicMap[key];
    if (!file) return;
    const src = `audio/${file}.mp3`;
    if (el && el.dataset.src === src) {
      el.play().catch(() => {});
      return;
    }
    stop();
    el = new Audio(src);
    el.dataset.src = src;
    el.loop = true;
    el.volume = 0;
    el.play().catch(() => {});
    fade(el, targetVolume(), 700);
  }

  return {
    setMusic(next) {
      if (key === next) return;
      key = next;
      if (!next || next === 'none') stop();
      else play();
    },
    unlock() {
      unlocked = true;
      play();
    },
    setDuck(next) {
      ducked = Boolean(next);
      if (el) fade(el, targetVolume(), 600);
    },
    toggleMute() {
      muted = !muted;
      if (muted) stop();
      else {
        unlocked = true;
        play();
      }
      return muted;
    },
    isMuted: () => muted,
  };
}
