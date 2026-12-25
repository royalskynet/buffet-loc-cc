import { ART, titleArtKey } from './story-pack.js';

const R = 1926 / 1080;
const lerp = (a, b, t) => a + (b - a) * t;

export const level = (san) => (
  san >= 60 ? 0
    : san >= 40 ? lerp(0.019, 0.006, (san - 40) / 20)
      : san >= 25 ? lerp(0.24, 0.08, (san - 25) / 15)
        : lerp(0.56, 0.27, san / 25)
);

export function createWater() {
  const $ = (id) => document.getElementById(id);
  const frame = $('frame');
  const stage = $('stage');
  const art = $('art');
  const oldArt = $('art-old');
  const mirror = $('art-mirror');
  const tideline = $('tideline');
  const note = $('tide-note');
  let san = 60;
  let queued = 0;
  let noteTimer = null;

  const desk = () => innerWidth >= 900;
  const visible = (el) => Boolean(el && !el.hidden && el.getClientRects().length);

  function firstZoneChild(box) {
    return [...box.children].find((el) => visible(el) && el.offsetHeight);
  }

  function zoneFor(H) {
    if (desk()) return H;
    const state = document.body.dataset.state;
    const bottom = $('bottom-ui');
    const phone = $('phone');
    const ending = $('ending');
    let zone = H;
    if (state === 'ended' && visible(ending)) zone = ending.getBoundingClientRect().top;
    else if (visible(phone)) zone = Math.round(H * 0.3);
    else if (visible(bottom)) {
      const first = firstZoneChild(bottom);
      zone = first ? first.getBoundingClientRect().top : H;
    }
    const view = window.visualViewport;
    if (view && view.height < innerHeight - 80) zone = Math.min(zone, view.height + view.offsetTop - 8);
    return Math.max(0, zone);
  }

  function phoneClearance(H) {
    const phone = $('phone');
    const choices = $('choices');
    if (!visible(phone) || !choices?.children.length) {
      frame.style.setProperty('--phone-bottom', desk() ? '52px' : '0px');
      return;
    }
    const first = choices.children[0].getBoundingClientRect();
    const base = desk() ? 52 : 0;
    const clearance = H - first.top + 12;
    frame.style.setProperty('--phone-bottom', `${Math.max(base, clearance)}px`);
  }

  function place() {
    queued = 0;
    if (!stage || !art) return;
    const W = stage.clientWidth;
    const H = stage.clientHeight;
    if (!W || !H) return;
    const key = art.dataset.key || titleArtKey();
    const meta = ART[key] || { focus: 0.45 };
    const face = meta.face;
    const state = document.body.dataset.state || 'title';
    const zone = zoneFor(H);
    frame.style.setProperty('--zone', `${zone}px`);

    let h = Math.max(H, W * R);
    const limit = zone - 14;
    const head = desk() ? H : limit;
    if (face && (face[3] - face[1]) * h > limit - 44) {
      h = Math.max(W * R, (limit - 44) / (face[3] - face[1]));
    }
    const mid = (face ? (face[1] + face[3]) / 2 : meta.focus) * h;
    let y = desk() ? H * 0.4 - mid : (state === 'title' ? 0 : Math.min(0, head * 0.5 - mid));
    y = Math.min(0, desk() || state === 'title' ? Math.max(H - h, y) : y);
    if (face && !desk()) {
      if (y === 0 || y + face[3] * h < limit) y = Math.min(0, Math.max(y, Math.min(0, limit - face[3] * h)));
      if (y + face[3] * h > limit) y = limit - face[3] * h;
    }
    if (!face && !desk() && state !== 'title') y = Math.max(y, -h * 0.22);
    const w = h / R;
    const cx = face ? (face[0] + face[2]) / 2 : 0.5;
    const x = Math.max(W - w, Math.min(0, W / 2 - cx * w));
    for (const img of [art, oldArt]) {
      Object.assign(img.style, { width: `${w}px`, height: `${h}px`, left: `${x}px`, top: `${y}px` });
    }

    let lv = level(san);
    if (state === 'title') lv = desk() ? 0.44 : 0.42;
    if (face) {
      const cap = 1 - (y + face[3] * h + 10) / H;
      lv = Math.min(lv, Math.max(0.05, cap));
    }
    if (!desk() && ['reading', 'talk', 'choosing'].includes(state) && san < 40) {
      if (san < 25) lv = 1 - (zone - 9) / H;
      else if (state === 'choosing' && $('choices')?.children.length) {
        const choiceTop = $('choices').getBoundingClientRect().top;
        lv = Math.min(lv, 1 - (choiceTop + 12) / H);
      } else {
        const textBottom = (visible($('text-wrap')) ? $('text-wrap') : $('talkbar')).getBoundingClientRect().bottom;
        lv = Math.min(lv, 1 - (textBottom + 9) / H);
      }
    }
    if (state === 'ended' || state === 'timecard') lv = state === 'ended' ? 0 : level(san);
    lv = Math.max(0, Math.min(0.9, lv));
    frame.style.setProperty('--level', String(lv));
    tideline.toggleAttribute('data-off', lv < 0.01);

    const line = H * (1 - lv);
    Object.assign(mirror.style, {
      width: `${w}px`, height: `${h}px`, left: `${x}px`, top: `${line - y - h}px`,
    });
    phoneClearance(H);
  }

  function request() {
    if (queued) return;
    queued = requestAnimationFrame(place);
  }

  function showNote(text) {
    clearTimeout(noteTimer);
    note.textContent = text;
    note.hidden = false;
    noteTimer = setTimeout(() => {
      note.hidden = true;
      noteTimer = null;
    }, 2000);
  }

  function setSan(next) {
    const before = san;
    san = Math.max(0, Math.min(60, Number(next) || 0));
    if (san < before) showNote(`理智 −${before - san}`);
    request();
  }

  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(request);
    for (const id of ['stage', 'bottom-ui', 'text-wrap', 'choices', 'phone', 'ending', 'talkzone']) {
      const el = $(id);
      if (el) observer.observe(el);
    }
  }
  new MutationObserver(request).observe(document.body, { attributes: true, attributeFilter: ['data-state', 'data-size', 'data-motion'] });
  addEventListener('resize', request);
  addEventListener('orientationchange', request);
  window.visualViewport?.addEventListener('resize', request);
  window.visualViewport?.addEventListener('scroll', request);
  document.fonts?.ready.then(request);
  request();

  return { place, request, setSan, showNote };
}
