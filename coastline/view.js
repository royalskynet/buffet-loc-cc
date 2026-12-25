import { prefersReducedMotion } from './settings.js';
import { createWater } from './water.js';
import { artPath, meta as storyMeta } from './story-pack.js';

const $ = (id) => document.getElementById(id);
const frame = $('frame');
const art = $('art');
const oldArt = $('art-old');
const mirror = $('art-mirror');
const textEl = $('text');
const chatEl = $('chat');
const choicesEl = $('choices');
const docEl = $('doc');
const docBody = $('doc-body');
const phoneEl = $('phone');
const timecardEl = $('timecard');
const water = createWater();
let artTimer = null;
let artRequest = 0;
let timeTimer = null;
let moreFrame = 0;

function syncBrokenImage(img) {
  if (!(img instanceof HTMLImageElement)) return;
  if (img.getAttribute('src') && img.complete && !img.naturalWidth) img.classList.add('img-missing');
}

document.addEventListener('error', (event) => {
  if (event.target instanceof HTMLImageElement) syncBrokenImage(event.target);
}, true);
document.addEventListener('load', (event) => {
  if (event.target instanceof HTMLImageElement) event.target.classList.remove('img-missing');
}, true);
for (const img of [art, oldArt, mirror]) syncBrokenImage(img);

function updateTextMore() {
  const wrap = $('text-wrap');
  if (!wrap) return;
  const overflow = wrap.scrollHeight - wrap.clientHeight > 2;
  if (overflow) wrap.dataset.more = '1';
  else wrap.removeAttribute('data-more');
}

export function refreshTextMore() {
  cancelAnimationFrame(moreFrame);
  moreFrame = requestAnimationFrame(() => {
    updateTextMore();
    water.request();
  });
}

const scrollChat = () => {
  chatEl.scrollTop = chatEl.scrollHeight;
  const last = chatEl.lastElementChild;
  if (!last) return;
  const box = chatEl.getBoundingClientRect();
  const bubble = last.getBoundingClientRect();
  if (bubble.height < box.height && bubble.top < box.top) {
    chatEl.scrollTop += bubble.top - box.top - 1;
  }
};

let chatWatched = null;
const chatObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
  scrollChat();
  refreshTextMore();
}) : null;
if (chatObserver) {
  chatObserver.observe(chatEl);
  chatObserver.observe(phoneEl);
  chatObserver.observe($('bottom-ui'));
}

function watchChatBubble() {
  if (!chatObserver) return;
  if (chatWatched) chatObserver.unobserve(chatWatched);
  chatWatched = chatEl.lastElementChild;
  if (chatWatched) chatObserver.observe(chatWatched);
}

export const reduced = () => prefersReducedMotion();
export const setState = (name) => {
  document.body.dataset.state = name;
  refreshTextMore();
};

export const setDark = (on) => {
  frame.classList.toggle('dark', Boolean(on));
  document.body.classList.toggle('scene-dark', Boolean(on));
  water.request();
};

function appendStyled(el, text) {
  el.replaceChildren();
  let at = 0;
  for (const match of text.matchAll(/「[^」]*」/g)) {
    if (match.index > at) el.append(document.createTextNode(text.slice(at, match.index)));
    const quote = document.createElement('span');
    quote.className = 'q';
    quote.textContent = match[0];
    el.append(quote);
    at = match.index + match[0].length;
  }
  if (at < text.length) el.append(document.createTextNode(text.slice(at)));
}

function appendDrop() {
  $('drop')?.classList.add('inline-cue');
}

function styleDocLine(el, text) {
  const row = el.closest('.row');
  if (!row) return text;
  const label = row.querySelector('b');
  const clean = String(text || '').replace(/^「|」$/g, '');
  const match = clean.match(/^([^：:]{1,12})[：:]\s*(.*)$/);
  if (!match) {
    label.textContent = '';
    return clean;
  }
  label.textContent = match[1];
  return match[2];
}

export function writeStyled(el, text) {
  const content = el.closest?.('#doc-body') ? styleDocLine(el, text) : (text || '');
  appendStyled(el, content);
  appendDrop(el);
  if (el === textEl) refreshTextMore();
}

export function markText(needle) {
  if (!needle || !textEl.textContent.includes(needle)) return;
  const walker = document.createTreeWalker(textEl, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const at = node.nodeValue.indexOf(needle);
    if (at < 0) continue;
    const target = node.splitText(at);
    target.splitText(needle.length);
    const mark = document.createElement('mark');
    mark.textContent = needle;
    target.parentNode.replaceChild(mark, target);
    return;
  }
}

export function setLine(text) {
  writeStyled(textEl, text);
}

export function clearLine() {
  textEl.replaceChildren();
  refreshTextMore();
}

export function showDrop(show) {
  $('drop').hidden = !show;
}

export function setWho(name, role) {
  $('who').hidden = !name;
  $('who-name').textContent = name || '';
  $('who-role').textContent = role || '';
  refreshTextMore();
}

export function setTrail(lines) {
  const trail = $('trail');
  const items = (lines || []).filter(Boolean).slice(-4);
  trail.replaceChildren(...items.map((line) => {
    const p = document.createElement('p');
    p.textContent = line;
    return p;
  }));
  trail.hidden = !items.length;
  refreshTextMore();
}

export function setArt(key, available) {
  if (!available.has(key)) return false;
  const src = artPath(key);
  if (art.dataset.key === key && art.src === new URL(src, location.href).href) {
    syncBrokenImage(art);
    water.request();
    return true;
  }
  const request = ++artRequest;
  const probe = new Image();
  probe.addEventListener('load', () => {
    if (request !== artRequest) return;
    clearTimeout(artTimer);
    mirror.classList.remove('img-missing');
    mirror.src = src;
    if (art.getAttribute('src') && !art.classList.contains('img-missing') && art.naturalWidth) {
      oldArt.classList.remove('img-missing');
      oldArt.src = art.src;
      oldArt.hidden = false;
    } else {
      oldArt.hidden = true;
      oldArt.removeAttribute('src');
    }
    art.classList.remove('img-missing');
    art.style.opacity = '0';
    art.src = src;
    art.dataset.key = key;
    requestAnimationFrame(() => {
      art.style.opacity = '1';
      water.request();
    });
    artTimer = setTimeout(() => {
      oldArt.hidden = true;
      art.style.opacity = '';
    }, reduced() ? 0 : 650);
    water.request();
  }, { once: true });
  probe.addEventListener('error', () => {
    if (request === artRequest) water.request();
  }, { once: true });
  probe.src = src;
  return true;
}

export function addChat(direction, text) {
  const bubble = document.createElement('div');
  bubble.className = direction === 'note' ? 'note' : `bubble ${direction}`;
  appendStyled(bubble, text || '');
  phoneEl.hidden = false;
  document.body.classList.add('phone-open');
  chatEl.append(bubble);
  while (chatEl.children.length > 8) chatEl.firstElementChild.remove();
  watchChatBubble();
  scrollChat();
  refreshTextMore();
  return bubble;
}

export function clearChat() {
  if (chatObserver && chatWatched) chatObserver.unobserve(chatWatched);
  chatWatched = null;
  chatEl.replaceChildren();
  phoneEl.hidden = true;
  document.body.classList.remove('phone-open');
  refreshTextMore();
}

export function addDocLine() {
  docEl.hidden = false;
  document.querySelector('.doc-foot').hidden = false;
  const row = document.createElement('div');
  row.className = 'row new';
  const label = document.createElement('b');
  const line = document.createElement('p');
  row.append(label, line);
  docBody.append(row);
  refreshTextMore();
  return line;
}

export function clearDoc() {
  docBody.replaceChildren();
  docEl.hidden = true;
  document.querySelector('.doc-foot').hidden = true;
  refreshTextMore();
}

export function restoreDoc(lines) {
  clearDoc();
  for (const text of lines) writeStyled(addDocLine(), text);
  docEl.hidden = !lines.length;
  document.querySelector('.doc-foot').hidden = !lines.length;
  refreshTextMore();
}

export function setClock(minutes, visible) {
  const clock = $('clock');
  clock.hidden = !visible;
  const leftMinutes = Math.max(0, minutes);
  const total = 720 - leftMinutes;
  const time = `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  const cells = Math.ceil(leftMinutes / 20);
  clock.innerHTML = `${time}<i role="img" aria-label="離十二點還有${leftMinutes}分鐘">${[0, 1, 2, 3].map((i) => `<b class="${i < 4 - cells ? 'off' : ''}"></b>`).join('')}</i>`;
  water.request();
}

export function setSan(value) {
  water.setSan(value);
  frame.classList.toggle('san-low', value < 40);
  frame.classList.toggle('san-critical', value < 25);
  water.request();
}

export function fx(kind) {
  if (reduced() || kind === 'dark') return;
  if (kind === 'shake') {
    frame.animate([
      { transform: 'translateX(0)' },
      { transform: 'translateX(-7px)' },
      { transform: 'translateX(6px)' },
      { transform: 'translateX(0)' },
    ], { duration: 260, iterations: 1 });
    return;
  }
  const flash = document.createElement('div');
  flash.className = 'flash';
  frame.append(flash);
  setTimeout(() => flash.remove(), 220);
}

export function renderChoices(choices, onPick) {
  choicesEl.replaceChildren();
  choicesEl.dataset.n = String(choices.length);
  choicesEl.dataset.count = String(choices.length);
  choicesEl.classList.remove('done');
  choicesEl.classList.add('locked');
  choices.forEach((choice, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'choice';
    const mad = choice.label === '失常';
    if (mad) button.dataset.mad = '1';
    const no = document.createElement('span');
    no.className = 'no';
    no.setAttribute('aria-hidden', 'true');
    no.textContent = String(index + 1);
    const label = document.createElement('span');
    label.className = 'choice-text';
    label.append(document.createTextNode(choice.text));
    button.append(no, label);
    if (choice.label && !mad) {
      const small = document.createElement('small');
      small.textContent = /\d$/.test(choice.label) ? `${choice.label}%` : choice.label;
      button.append(small);
    }
    button.disabled = true;
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      if (choicesEl.classList.contains('done')) return;
      button.classList.add('picked');
      choicesEl.classList.add('done');
      for (const item of choicesEl.children) item.disabled = true;
      onPick(choice);
    });
    choicesEl.append(button);
  });
  requestAnimationFrame(() => {
    scrollChat();
    refreshTextMore();
  });
}

export function unlockChoices() {
  choicesEl.classList.remove('locked');
  for (const item of choicesEl.children) item.disabled = false;
  refreshTextMore();
}

export function clearChoices() {
  choicesEl.replaceChildren();
  choicesEl.classList.remove('done');
  choicesEl.classList.remove('locked');
  delete choicesEl.dataset.n;
  delete choicesEl.dataset.count;
  refreshTextMore();
}

export function showRoll(card, success) {
  const roll = $('roll');
  roll.className = success ? 'success' : 'fail';
  roll.replaceChildren();
  const slip = document.createElement('div');
  slip.className = 'slip';
  const skill = document.createElement('span');
  skill.textContent = card.name;
  const detail = document.createElement('em');
  detail.textContent = `擲出 ${card.roll}，要 ${card.target} 以下`;
  const result = document.createElement('b');
  result.textContent = success ? '成功' : '失敗';
  slip.append(skill, detail, result);
  roll.append(slip);
  roll.hidden = false;
  water.request();
}

export function hideRoll() {
  $('roll').hidden = true;
}

function timecardParts(label) {
  const left = { 十一點整: '六十分鐘', 十一點二十分: '四十分鐘', 十一點四十分: '二十分鐘', 十二點: '零分鐘' }[label] || '';
  return [label, left ? `離十二點還有${left}` : ''];
}

export function showTimecard(label) {
  if (reduced() || !label) return;
  clearTimeout(timeTimer);
  const [big, was] = timecardParts(label);
  $('timecard-text').innerHTML = `<span class="big">${big}</span><span class="was">${was}</span>`;
  timecardEl.hidden = false;
  timeTimer = setTimeout(hideTimecard, 900);
  water.request();
}

export function hideTimecard() {
  clearTimeout(timeTimer);
  timeTimer = null;
  timecardEl.hidden = true;
  water.request();
}

export function setTalkVisible(show) {
  $('talkzone').hidden = !show;
  refreshTextMore();
}

export function openLog(entries) {
  const body = $('log-body');
  body.replaceChildren();
  let ticket = 0;
  for (const entry of entries) {
    if (entry.kind === 'chosen') {
      ticket += 1;
      const stub = document.createElement('div');
      stub.className = 'stub';
      const no = document.createElement('b');
      no.textContent = String(ticket);
      const text = document.createElement('span');
      text.textContent = String(entry.text || '').replace(/^〔[^〕]+〕\s*/u, '');
      stub.append(no, text);
      body.append(stub);
    } else {
      const line = document.createElement('p');
      line.className = entry.kind || '';
      line.textContent = entry.text;
      body.append(line);
    }
  }
  $('log').hidden = false;
  $('log').classList.add('open');
  body.scrollTop = body.scrollHeight;
}

export function closeLog() {
  $('log').hidden = true;
  $('log').classList.remove('open');
}

export const logIsOpen = () => !$('log').hidden;

export function showEnding(info, count, total, onRestart, onTitle, onBack, hasBack) {
  const root = $('ending');
  root.dataset.name = info.name;
  root.replaceChildren();
  const card = document.createElement('article');
  card.className = 'end-card';
  const heading = document.createElement('h2');
  heading.textContent = info.name;
  const desc = document.createElement('p');
  desc.textContent = info.desc;
  const seen = document.createElement('p');
  seen.className = 'count';
  seen.textContent = `${storyMeta?.you || '妳'}看過 ${count} 種結局，一共 ${total} 種`;
  card.append(heading, desc, seen);
  const actions = document.createElement('div');
  actions.className = 'end-acts';
  const again = document.createElement('button');
  again.type = 'button';
  again.textContent = '再玩一次';
  again.addEventListener('click', (event) => {
    event.stopPropagation();
    onRestart();
  });
  actions.append(again);
  if (hasBack) {
    const back = document.createElement('button');
    back.id = 'ending-back';
    back.type = 'button';
    back.textContent = '回到最後一個選擇';
    back.addEventListener('click', (event) => {
      event.stopPropagation();
      onBack?.();
    });
    actions.append(back);
  }
  const title = document.createElement('button');
  title.id = 'ending-title';
  title.type = 'button';
  title.textContent = '回到標題';
  title.addEventListener('click', (event) => {
    event.stopPropagation();
    onTitle();
  });
  actions.append(title);
  root.append(card, actions);
  root.hidden = false;
  water.request();
}

export function hideEnding() {
  $('ending').hidden = true;
  $('ending').removeAttribute('data-name');
  $('ending').replaceChildren();
  water.request();
}

export function showTitle(hasSave, hasManual = false) {
  $('title-screen').hidden = false;
  $('bottom-ui').hidden = true;
  $('resume').hidden = !hasSave;
  $('start').textContent = hasSave ? '從頭開始' : '開始';
  $('start').classList.toggle('second', Boolean(hasSave));
  $('title-load').disabled = !hasManual;
  setState('title');
}

export function showGame() {
  $('title-screen').hidden = true;
  $('bottom-ui').hidden = false;
  refreshTextMore();
}
