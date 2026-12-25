import * as view from './view.js';
import { createAudio } from './audio.js';
import { createAmbience } from './ambience.js';
import { createTalkUI } from './talk-ui.js';
import * as store from './save.js';
import { createMenu, notifyStorageFailure, showClueToast, showToast } from './menu.js';
import {
  createCasebook,
  hashLine,
  loadSeenHashes,
  markSeenArt,
  markSeenLine,
} from './casebook.js';
import {
  applySettings,
  autoTiming,
  subscribeSettings,
  typeTiming,
} from './settings.js';
import {
  artManifestPath,
  casebookPath,
  loadStoryPack,
  meta as storyMeta,
  storyJsonPath,
  storyList,
  titleArtKey,
} from './story-pack.js';

const $ = (id) => document.getElementById(id);
const audio = createAudio();
const ambience = createAmbience();
const params = new URLSearchParams(location.search);
const seed = params.has('seed') ? Number(params.get('seed')) >>> 0 : null;

let inkJson = '';
let artKeys = new Set();
let story = null;
let rng = null;
let current = null;
let targetEl = null;
let targetMirrorEl = null;
let casebook = null;
let menu = null;
let gameDataPromise = null;
let startWaiting = false;

let logEntries = [];
let chatEntries = [];
let docEntries = [];
let visibleChoices = [];
let san = 60;
let minutes = 80;
let hubSeen = false;
let talkWho = null;
let endInfo = null;
let lastRoll = null;
let musicKey = null;

let typing = false;
let typeTimer = null;
let typePos = 0;
let checkShowing = false;
let checkTimer = null;
let checkRemaining = 0;
let checkEndsAt = 0;
let choosing = false;
let choiceLock = false;
let choicesLocked = false;
let choiceShownAt = 0;
let choiceUnlockTimer = null;
let lastInputAt = 0;

let autoOn = false;
let autoTimer = null;
let skipping = false;
let skipTimer = null;
let seenHashes = loadSeenHashes();
const pendingClueToasts = [];
const clueToastQueue = [];
let clueToastPlaying = false;
let clueToastToken = 0;

store.setStorageFailureHandler(notifyStorageFailure);

const NOTICE_KEY = 'coastline-notice-v1';
let noticeAction = null;

function noteInput() {
  lastInputAt = performance.now();
}

function updateChoiceLock() {
  clearTimeout(choiceUnlockTimer);
  choiceUnlockTimer = null;
  if (!choicesLocked) return;
  const now = performance.now();
  const wait = Math.max(choiceShownAt + 500, lastInputAt + 350) - now;
  if (wait <= 0) {
    choicesLocked = false;
    view.unlockChoices();
    return;
  }
  choiceUnlockTimer = setTimeout(updateChoiceLock, wait + 8);
}

function armChoices() {
  choicesLocked = true;
  choiceShownAt = performance.now();
  updateChoiceLock();
}

function disarmChoices() {
  choicesLocked = false;
  clearTimeout(choiceUnlockTimer);
  choiceUnlockTimer = null;
}

function setSceneArt(key) {
  const changed = view.setArt(key, artKeys);
  if (changed) ambience.setArt(key);
  return changed;
}

function unlockAudio() {
  audio.unlock();
  ambience.unlock();
}

function noticeSeen() {
  try {
    return Boolean(localStorage.getItem(NOTICE_KEY));
  } catch {
    return false;
  }
}

function withNotice(action) {
  if (noticeSeen()) {
    action();
    return;
  }
  noticeAction = action;
  $('notice').hidden = false;
  requestAnimationFrame(() => $('notice-ok').focus());
}

function acceptNotice() {
  try { localStorage.setItem(NOTICE_KEY, '1'); } catch {}
  $('notice').hidden = true;
  const action = noticeAction;
  noticeAction = null;
  action?.();
}

const talkUI = createTalkUI({
  getWho: () => talkWho,
  onLog: (entry) => {
    logEntries.push(entry);
    writeSave();
  },
});

function randomSeed() {
  if (crypto.getRandomValues) {
    const data = new Uint32Array(1);
    crypto.getRandomValues(data);
    return data[0] || 1;
  }
  return (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1;
}

function makeRng(state) {
  return store.seededRng(seed ?? randomSeed(), state);
}

function makeStory(rngState) {
  rng = makeRng(rngState);
  const next = new window.inkjs.Story(inkJson);
  next.BindExternalFunction('roll', (name, target) => {
    const roll = 1 + Math.floor(rng.next() * 100);
    lastRoll = { name, target, roll };
    ambience.play('dice');
    return roll <= target;
  });
  return next;
}

function minuteCardText(value) {
  return { 60: '十一點整', 40: '十一點二十分', 20: '十一點四十分', 0: '十二點' }[value] || '';
}

function readMinutes(allowCard = true) {
  const before = minutes;
  const nextMinutes = Number(story?.variablesState?.minutes ?? minutes);
  if (!Number.isFinite(nextMinutes)) return;
  minutes = nextMinutes;
  if (hubSeen) view.setClock(minutes, true);
  if (allowCard && !skipping && hubSeen && minutes < before) view.showTimecard(minuteCardText(minutes));
}

function isDark() {
  return $('frame').classList.contains('dark');
}

function playNextClueToast(token) {
  const clue = clueToastQueue.shift();
  if (!clue) {
    clueToastPlaying = false;
    return;
  }
  clueToastPlaying = true;
  showClueToast(clue);
  const nextToken = ++clueToastToken;
  setTimeout(() => {
    if (nextToken === clueToastToken) playNextClueToast(nextToken);
  }, 2700);
}

function queueClueToasts(clues, preempt = true) {
  if (!clues.length) return;
  clueToastToken += 1;
  clueToastQueue.length = 0;
  clueToastQueue.push(...clues.slice(1));
  if (clues[0]) {
    clueToastPlaying = true;
    showClueToast(clues[0]);
    const token = ++clueToastToken;
    setTimeout(() => {
      if (token === clueToastToken) playNextClueToast(token);
    }, 2700);
  }
}

function clearClueToasts() {
  clueToastToken += 1;
  clueToastQueue.length = 0;
  clueToastPlaying = false;
  pendingClueToasts.length = 0;
}

function flushClueToasts() {
  if (!pendingClueToasts.length) return;
  const clues = [...pendingClueToasts];
  pendingClueToasts.length = 0;
  queueClueToasts(clues);
}

function setDarkMode(on) {
  view.setDark(on);
  audio.setDuck(on);
  if (!on) flushClueToasts();
}

function displaySan() {
  const grasp = Number(story?.variablesState?.grasp ?? NaN);
  return Number.isFinite(grasp) ? Math.max(0, 60 - grasp * 6) : san;
}

function refreshSan() {
  view.setSan(displaySan());
}

function setClueDot(on) {
  const dot = $('btn-clues')?.querySelector('.dot');
  if (dot) dot.hidden = !on;
}

function clearAutoTimer() {
  clearTimeout(autoTimer);
  autoTimer = null;
}

function setAuto(on) {
  autoOn = Boolean(on);
  $('btn-auto')?.setAttribute('aria-pressed', String(autoOn));
  if (!autoOn) clearAutoTimer();
  else scheduleAuto();
}

function stopSkip() {
  skipping = false;
  clearInterval(skipTimer);
  skipTimer = null;
}

function resetVisuals() {
  san = 60;
  minutes = 80;
  hubSeen = false;
  talkWho = null;
  endInfo = null;
  lastRoll = null;
  logEntries = [];
  chatEntries = [];
  docEntries = [];
  current = null;
  targetMirrorEl = null;
  choosing = false;
  visibleChoices = [];
  typing = false;
  typePos = 0;
  clearInterval(typeTimer);
  typeTimer = null;
  clearTimeout(checkTimer);
  checkTimer = null;
  checkShowing = false;
  setAuto(false);
  stopSkip();
  clearClueToasts();
  disarmChoices();
  setClueDot(false);
  casebook?.reset();
  setDarkMode(false);
  view.hideRoll();
  view.hideEnding();
  view.hideTimecard();
  view.closeLog();
  view.clearChoices();
  view.clearChat();
  view.clearDoc();
  view.clearLine();
  view.setTrail([]);
  view.setWho('', '');
  view.setTalkVisible(false);
  talkUI.clear();
  view.setSan(60);
  view.setClock(80, false);
  view.showDrop(false);
}

function captureSave() {
  if (!story || !current) return null;
  return {
    v: 1,
    inkState: story.state.ToJson(),
    line: current,
    log: logEntries,
    chat: chatEntries,
    san,
    minutes,
    hubSeen,
    talkWho,
    endInfo,
    doc: docEntries,
    rngState: rng.state(),
    music: musicKey,
    artKey: $('art').dataset.key || titleArtKey(),
    who: { name: $('who-name').textContent, role: $('who-role').textContent },
    clues: casebook?.serialize(),
    savedAt: new Date().toISOString(),
  };
}

function writeSave() {
  const data = captureSave();
  if (data) store.writeSave(data);
}

function applyTags(tags) {
  const meta = {};
  for (const tag of tags) {
    const at = tag.indexOf(':');
    const key = at < 0 ? tag : tag.slice(0, at);
    const value = at < 0 ? '' : tag.slice(at + 1);
    if (key === 'art') {
      meta.art = value;
      setSceneArt(value, artKeys);
      markSeenArt(value);
    } else if (key === 'music') {
      musicKey = value;
      audio.setMusic(value);
    } else if (key === 'who') {
      const parts = value.split('／');
      meta.who = parts[0] || '';
      view.setWho(parts[0] || '', parts.slice(1).join('／') || '');
    } else if (key === 'san') {
      san = Math.max(0, Math.min(60, san + Number(value || 0)));
    } else if (key === 'forget') {
      if (casebook?.forgetClue(value)) meta.noteChange = true;
    } else if (key === 'rewrite') {
      if (casebook?.rewriteClue(value)) meta.noteChange = true;
    } else if (key === 'fx') {
      if (value === 'dark') meta.dark = true;
      else view.fx(value);
    } else if (key === 'hub') {
      hubSeen = true;
      readMinutes();
    } else if (key === 'talk') {
      talkWho = value;
      view.setTalkVisible(true);
      talkUI.clear();
    } else if (key === 'end') {
      const parts = value.split('／');
      endInfo = { name: parts[0] || '結局', desc: parts.slice(1).join('／') || '' };
    } else if (key === 'chat') {
      meta.chat = value;
    } else if (key === 'doc') {
      meta.doc = true;
    } else if (key === 'check') {
      meta.check = value;
    }
  }
  refreshSan();
  return meta;
}

const fullText = () => (current ? current.raw : '');

function renderTarget(text) {
  if (targetEl) view.writeStyled(targetEl, text);
  if (targetMirrorEl) view.writeStyled(targetMirrorEl, text);
}

function unlockCurrentLine() {
  if (!current || !casebook) return;
  const unlocked = casebook.unlockLine(current.raw);
  if (!unlocked.length) return;
  ambience.play('clue');
  setClueDot(true);
  for (const clue of unlocked) view.markText?.(clue.when);
  if (isDark()) pendingClueToasts.push(...unlocked);
  else queueClueToasts(unlocked);
}

function refreshTrail() {
  const lines = logEntries.filter((entry) => entry.kind === 'line').map((entry) => entry.text);
  view.setTrail(lines.slice(0, -1));
}

function finishTyping() {
  if (!typing) return;
  typing = false;
  clearInterval(typeTimer);
  typeTimer = null;
  renderTarget(fullText());
  if (current) {
    const hash = markSeenLine(current.raw);
    seenHashes.add(hash);
    logEntries.push({ kind: 'line', text: current.raw, who: current.who || '' });
    refreshTrail();
    if (current.tags?.includes('doc')) docEntries.push(current.raw);
    unlockCurrentLine();
  }
  writeSave();
  afterLine();
  scheduleAuto();
  view.refreshTextMore?.();
}

function startTypeTimer() {
  clearInterval(typeTimer);
  const speed = typeTiming();
  const step = Math.max(1, Math.ceil(speed * 0.02));
  typeTimer = setInterval(() => {
    typePos = Math.min(fullText().length, typePos + step);
    renderTarget(fullText().slice(0, typePos));
    if (typePos >= fullText().length) finishTyping();
  }, 20);
}

function beginType() {
  const text = fullText();
  typing = true;
  typePos = 0;
  view.setState('reading');
  renderTarget('');
  if (view.reduced() || !text || typeTiming() === Infinity) {
    finishTyping();
    return;
  }
  startTypeTimer();
}

function startCheckTimer() {
  clearTimeout(checkTimer);
  checkEndsAt = performance.now() + checkRemaining;
  checkTimer = setTimeout(finishCheck, checkRemaining);
}

function finishCheck() {
  if (!checkShowing) return;
  checkShowing = false;
  clearTimeout(checkTimer);
  checkTimer = null;
  view.hideRoll();
  beginType();
}

function presentCheck(kind) {
  const card = lastRoll || { name: '檢定', target: 0, roll: 0 };
  checkShowing = true;
  checkRemaining = 1200;
  view.showRoll(card, kind === 'success');
  startCheckTimer();
}

function nextLine() {
  if (!story || view.logIsOpen() || menu?.isOpen()) return;
  choosing = false;
  view.clearChoices();
  view.showDrop(false);
  let raw = '';
  const tags = [];
  while (story.canContinue) {
    const part = String(story.Continue() ?? '');
    tags.push(...(Array.isArray(story.currentTags) ? story.currentTags : []));
    if (part.trim()) {
      raw = part.trim();
      break;
    }
  }
  readMinutes();
  if (!raw) {
    afterLine();
    return;
  }
  const meta = applyTags(tags);
  current = { raw, tags, who: meta.who || '' };
  if (meta.noteChange) setClueDot(true);
  targetMirrorEl = null;
  setDarkMode(Boolean(meta.dark));
  if (meta.chat) {
    if (meta.chat === 'in') ambience.play('message');
    targetEl = view.addChat(meta.chat, '');
    chatEntries.push({ direction: meta.chat, text: raw });
    chatEntries = chatEntries.slice(-8);
    view.clearLine();
  } else {
    if (meta.art) {
      view.clearChat();
      chatEntries = [];
    }
    if (meta.doc) {
      targetEl = view.addDocLine();
      view.clearLine();
    } else {
      view.clearDoc();
      docEntries = [];
      targetEl = $('text');
      if (!$('phone').hidden) {
        targetMirrorEl = view.addChat('note', '');
        chatEntries.push({ direction: 'note', text: raw });
        chatEntries = chatEntries.slice(-8);
      }
    }
  }
  updateUndoButton();
  if (meta.check) presentCheck(meta.check);
  else beginType();
}

function parseChoice(choice) {
  const raw = String(choice.text || '').trim();
  const match = raw.match(/^〔([^〕]+)〕\s*/u);
  return {
    index: choice.index,
    raw,
    text: match ? raw.slice(match[0].length) : raw,
    label: match ? match[1] : null,
  };
}

function showChoices() {
  if (!story || !story.currentChoices.length) return;
  choosing = true;
  stopSkip();
  visibleChoices = story.currentChoices.map(parseChoice);
  setDarkMode(false);
  view.setState('choosing');
  view.renderChoices(visibleChoices, pickChoice);
  armChoices();
  writeSave();
  updateUndoButton();
  view.refreshTextMore?.();
}

function showEnding() {
  if (!endInfo) return;
  ambience.play('ending');
  setAuto(false);
  stopSkip();
  setDarkMode(false);
  view.hideTimecard();
  view.setState('ended');
  view.clearChoices();
  view.setTalkVisible(false);
  view.showDrop(false);
  const endingData = casebook?.data.endings || [];
  const seen = new Set(store.addEnding(endInfo.name));
  const seenCount = endingData.filter((ending) => seen.has(ending.name)).length;
  view.showEnding(endInfo, seenCount, endingData.length, startNew, toTitle, backToLastChoice, Boolean(loadUsableLastChoice()));
  writeSave();
  updateUndoButton();
}

function afterLine() {
  if (endInfo) {
    view.setState('reading');
    view.showDrop(true);
  } else if (story && story.currentChoices.length) {
    showChoices();
  } else if (story && story.canContinue) {
    view.setState('reading');
    view.showDrop(true);
  }
}

function pickChoice(choice) {
  if (choicesLocked || choiceLock || view.logIsOpen() || menu?.isOpen() || !story) return;
  choiceLock = true;
  disarmChoices();
  ambience.play('choice');
  if (visibleChoices.length >= 2) {
    const lastChoice = captureSave();
    if (lastChoice) store.writeLastChoice(lastChoice);
  }
  logEntries.push({ kind: 'chosen', text: choice.raw });
  talkWho = null;
  view.setTalkVisible(false);
  talkUI.clear();
  view.clearChoices();
  story.ChooseChoiceIndex(choice.index);
  view.setState('reading');
  choiceLock = false;
  nextLine();
  updateUndoButton();
}

function advance(fromAuto = false) {
  if (view.logIsOpen() || menu?.isOpen() || !$('image-view').hidden) return;
  if (!fromAuto) clearAutoTimer();
  if (checkShowing) {
    finishCheck();
    return;
  }
  if (typing) {
    finishTyping();
    return;
  }
  const state = document.body.dataset.state;
  if (state === 'reading' && endInfo && story && !story.canContinue && !story.currentChoices.length) {
    showEnding();
    return;
  }
  if (state === 'reading' && story?.canContinue) nextLine();
}

function startNew() {
  store.clearSave();
  store.clearLastChoice();
  resetVisuals();
  story = makeStory(null);
  refreshSan();
  view.showGame();
  view.setState('reading');
  nextLine();
}

function restoreChat() {
  view.clearChat();
  for (const item of chatEntries.slice(-8)) view.addChat(item.direction, item.text);
}

function restoreGame(data) {
  if (!data) {
    startNew();
    return false;
  }
  resetVisuals();
  story = makeStory(data.rngState);
  try {
    story.state.LoadJson(data.inkState);
  } catch {
    startNew();
    return false;
  }

  logEntries = Array.isArray(data.log) ? data.log : [];
  chatEntries = Array.isArray(data.chat) ? data.chat : [];
  const savedSan = Number(data.san);
  san = Number.isFinite(savedSan) ? savedSan : 60;
  const savedMinutes = Number(data.minutes);
  if (Number.isFinite(savedMinutes)) minutes = savedMinutes;
  hubSeen = Boolean(data.hubSeen);
  talkWho = data.talkWho || null;
  endInfo = data.endInfo || null;
  if (typeof data.music === 'string') {
    musicKey = data.music;
    audio.setMusic(musicKey);
  }
  current = data.line || null;
  docEntries = Array.isArray(data.doc) ? data.doc : [];
  casebook?.restore(data.clues, logEntries);
  refreshTrail();

  setSceneArt(data.artKey || titleArtKey(), artKeys);
  view.setWho(data.who?.name || '', data.who?.role || '');
  refreshSan();
  readMinutes(false);
  if (current) {
    if (chatEntries.length) restoreChat();
    if (!current.tags?.some((tag) => tag.startsWith('chat:'))) {
      if (current.tags?.includes('doc')) view.restoreDoc(docEntries.length ? docEntries : [current.raw]);
      else view.setLine(current.raw);
    }
  }
  setDarkMode(Boolean(current?.tags?.includes('fx:dark')));
  if (talkWho) view.setTalkVisible(true);
  view.showGame();
  if (story.currentChoices.length) {
    showChoices();
  } else {
    const atEnd = Boolean(endInfo && !story.canContinue);
    view.setState('reading');
    view.showDrop(Boolean(story.canContinue || atEnd));
  }
  updateUndoButton();
  view.refreshTextMore?.();
  return true;
}

function resumeGame() {
  restoreGame(store.loadSave());
}

function loadUsableLastChoice() {
  const data = store.loadLastChoice();
  if (!data) return null;
  try {
    const probe = new window.inkjs.Story(inkJson);
    probe.BindExternalFunction('roll', () => true);
    probe.state.LoadJson(data.inkState);
    return data;
  } catch {
    return null;
  }
}

function updateUndoButton() {
  const button = $('btn-undo');
  if (!button) return;
  const state = document.body.dataset.state;
  const inTalk = Boolean(talkWho) || !$('talkzone').hidden;
  const inDoc = Boolean(current?.tags?.includes('doc')) || !$('doc').hidden;
  const canUndo = Boolean(store.loadLastChoice()) && ['reading', 'choosing'].includes(state) && !inTalk && !inDoc;
  button.hidden = !canUndo;
}

function undoLastChoice() {
  const data = loadUsableLastChoice();
  if (!data) {
    store.clearLastChoice();
    updateUndoButton();
    return;
  }
  store.clearLastChoice();
  restoreGame(data);
  updateUndoButton();
}

function backToLastChoice() {
  undoLastChoice();
}

function loadData(data) {
  restoreGame(data);
}

function toTitle() {
  writeSave();
  setAuto(false);
  stopSkip();
  setSceneArt(titleArtKey(), artKeys);
  view.showTitle(Boolean(store.loadSave()), store.hasManualSlots());
  updateUndoButton();
}

function trustSnapshot() {
  const trust = {};
  for (const person of casebook?.data.people || []) {
    if (typeof person.trust === 'string') trust[person.trust] = Number(story?.variablesState?.[person.trust] || 0);
  }
  return trust;
}

function scheduleAuto() {
  clearAutoTimer();
  if (!autoOn || skipping || typing || checkShowing || menu?.isOpen() || view.logIsOpen() || document.hidden) return;
  if (document.body.dataset.state !== 'reading') return;
  if (!endInfo && !story?.canContinue) return;
  const timing = autoTiming();
  const wait = timing.base + timing.perChar * fullText().length;
  autoTimer = setTimeout(() => {
    autoTimer = null;
    if (!autoOn || menu?.isOpen() || view.logIsOpen() || document.hidden) return;
    advance(true);
  }, wait);
}

function pauseTypeTimer() {
  clearInterval(typeTimer);
  typeTimer = null;
}

function resumeTypeTimer() {
  if (typing && !typeTimer) startTypeTimer();
}

function pauseCheckTimer() {
  if (!checkShowing || !checkTimer) return;
  checkRemaining = Math.max(0, checkEndsAt - performance.now());
  clearTimeout(checkTimer);
  checkTimer = null;
}

function resumeCheckTimer() {
  if (checkShowing && !checkTimer) startCheckTimer();
}

function pausePlayback() {
  clearAutoTimer();
  pauseTypeTimer();
  pauseCheckTimer();
}

function resumePlayback() {
  resumeTypeTimer();
  resumeCheckTimer();
  scheduleAuto();
}

function probeRng() {
  return store.seededRng(seed ?? 1, rng?.state?.() ?? null);
}

function peekNextLine() {
  if (!story?.canContinue) return null;
  try {
    const probe = new window.inkjs.Story(inkJson);
    const rollRng = probeRng();
    probe.BindExternalFunction('roll', (name, target) => {
      const roll = 1 + Math.floor(rollRng.next() * 100);
      return roll <= target;
    });
    probe.state.LoadJson(story.state.ToJson());
    let raw = '';
    const tags = [];
    while (probe.canContinue) {
      const part = String(probe.Continue() ?? '');
      tags.push(...(Array.isArray(probe.currentTags) ? probe.currentTags : []));
      if (part.trim()) {
        raw = part.trim();
        break;
      }
    }
    return raw ? { raw, tags } : null;
  } catch {
    return null;
  }
}

function skipStep() {
  if (!skipping) return;
  if (menu?.isOpen() || view.logIsOpen() || document.hidden) return;
  if (checkShowing) finishCheck();
  if (typing) finishTyping();
  const state = document.body.dataset.state;
  if (state === 'choosing' || state === 'ended') {
    stopSkip();
    return;
  }
  if (endInfo && !story?.canContinue) {
    stopSkip();
    return;
  }
  if (state !== 'reading' || !story?.canContinue) {
    stopSkip();
    return;
  }
  const peek = peekNextLine();
  if (!peek || !seenHashes.has(hashLine(peek.raw))) {
    stopSkip();
    showToast('接下來是還沒讀過的內容');
    return;
  }
  nextLine();
  if (checkShowing) finishCheck();
  if (typing) finishTyping();
  view.hideTimecard();
}

function startSkip() {
  if (skipping) {
    stopSkip();
    return;
  }
  if (menu?.isOpen() || view.logIsOpen() || document.body.dataset.state !== 'reading') return;
  if (checkShowing) finishCheck();
  if (typing) finishTyping();
  const peek = peekNextLine();
  if (!peek || !seenHashes.has(hashLine(peek.raw))) {
    showToast('接下來是還沒讀過的內容');
    return;
  }
  skipping = true;
  skipTimer = setInterval(skipStep, 60);
  skipStep();
}

function openMenu(tab) {
  if (!casebook) {
    ensureGameData()
      .then(() => menu?.open(tab))
      .catch((error) => console.error(error));
    return;
  }
  menu?.open(tab);
}

function loadInkjs() {
  if (window.inkjs) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'ink.js';
    script.async = true;
    script.addEventListener('load', resolve, { once: true });
    script.addEventListener('error', () => reject(new Error('missing ink.js')), { once: true });
    document.head.append(script);
  });
}

async function fetchGameData() {
  const [storyRes, artRes, caseRes] = await Promise.all([
    fetch(storyJsonPath()),
    fetch(artManifestPath()),
    fetch(casebookPath()),
  ]);
  if (!storyRes.ok || !artRes.ok || !caseRes.ok) throw new Error('missing game data');
  inkJson = await storyRes.text();
  artKeys = new Set(await artRes.json());
  casebook = createCasebook(await caseRes.json());
  seenHashes = loadSeenHashes();
}

function ensureGameData() {
  if (!gameDataPromise) {
    const loading = Promise.all([loadInkjs(), fetchGameData()]);
    gameDataPromise = loading.catch((error) => {
      gameDataPromise = null;
      throw error;
    });
  }
  return gameDataPromise;
}

function runWhenReady(action) {
  if (startWaiting) return;
  startWaiting = true;
  ensureGameData()
    .then(() => action())
    .catch((error) => console.error(error))
    .finally(() => {
      startWaiting = false;
    });
}

function bindMenu() {
  menu = createMenu({
    snapshot: () => ({
      casebook,
      san,
      trust: trustSnapshot(),
      log: logEntries,
    }),
    captureSave,
    loadData,
    toTitle,
    restart: startNew,
    onOpen: pausePlayback,
    onClose: resumePlayback,
    onCluesShown: () => setClueDot(false),
  });
}

function bind() {
  window.__coastlineAppBound = true;
  for (const type of ['pointerdown', 'touchstart', 'click', 'keydown']) {
    document.addEventListener(type, noteInput, { capture: true, passive: true });
  }
  document.addEventListener('pointerdown', unlockAudio, { once: true });
  document.addEventListener('keydown', unlockAudio, { once: true });
  $('notice-ok').addEventListener('click', acceptNotice);
  $('notice').addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      return;
    }
    if (event.key === 'Tab') {
      event.preventDefault();
      $('notice-ok').focus();
    }
  });
  $('start').addEventListener('click', () => withNotice(() => runWhenReady(startNew)));
  $('title-stories').addEventListener('click', () => openMenu('stories'));
  $('resume').addEventListener('click', () => withNotice(() => runWhenReady(resumeGame)));
  $('title-load').addEventListener('click', () => openMenu('save'));
  $('title-gallery').addEventListener('click', () => openMenu('gallery'));
  $('title-settings').addEventListener('click', () => openMenu('settings'));
  $('title-help').addEventListener('click', () => openMenu('settings'));
  $('btn-undo').addEventListener('click', (event) => {
    event.stopPropagation();
    undoLastChoice();
  });
  $('btn-log').addEventListener('click', () => {
    if (view.logIsOpen()) {
      view.closeLog();
      scheduleAuto();
    } else {
      clearAutoTimer();
      view.openLog(logEntries);
    }
  });
  $('log-close').addEventListener('click', () => {
    view.closeLog();
    scheduleAuto();
  });
  $('btn-auto').addEventListener('click', () => setAuto(!autoOn));
  $('btn-skip').addEventListener('click', startSkip);
  $('btn-clues').addEventListener('click', () => openMenu('clues'));
  $('btn-menu').addEventListener('click', () => openMenu('people'));
  $('timecard').addEventListener('click', (event) => {
    event.stopPropagation();
    view.hideTimecard();
  });
  $('doc-next').addEventListener('click', (event) => {
    event.stopPropagation();
    advance();
  });
  $('talk-end').addEventListener('click', (event) => {
    event.stopPropagation();
    const leave = visibleChoices.find((choice) => /不問了|不等了/.test(choice.text));
    if (leave) pickChoice(leave);
  });
  $('image-close').addEventListener('click', (event) => {
    event.stopPropagation();
    $('image-view').hidden = true;
  });
  $('frame').addEventListener('click', (event) => {
    if (!event.target.closest('button,input,form,#log,#ending,#timecard,#menu,#image-view')) advance();
  });
  window.addEventListener('keydown', (event) => {
    if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
    const interactive = document.activeElement?.closest?.('button,a[href],input,select,textarea,[contenteditable="true"]');
    if ((event.key === ' ' || event.key === 'Enter') && interactive) return;
    if ((event.key === 'm' || event.key === 'M') && document.body.dataset.state !== 'title') {
      event.preventDefault();
      if (menu?.isOpen()) menu.close();
      else openMenu('people');
      return;
    }
    if (menu?.isOpen()) {
      if (event.key === 'Escape') menu.close();
      if (event.key === ' ' || event.key === 'Enter' || /^[1-9]$/.test(event.key)) event.preventDefault();
      return;
    }
    if (event.key === 'Escape' && view.logIsOpen()) {
      view.closeLog();
      scheduleAuto();
      return;
    }
    if (view.logIsOpen()) {
      if ((event.key === ' ' || event.key === 'Enter') && document.activeElement?.id !== 'log-close') event.preventDefault();
      return;
    }
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      advance();
    } else if (choosing && /^[1-9]$/.test(event.key)) {
      const choice = visibleChoices[Number(event.key) - 1];
      if (choice) pickChoice(choice);
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearAutoTimer();
    else scheduleAuto();
  });
}

function applyStoryMeta() {
  if (!storyMeta) return;
  document.title = `海線：${storyMeta.title}`;
  $('frame').setAttribute('aria-label', `海線${storyMeta.chapter}`);
  document.querySelector('#title-screen .eyebrow').textContent = `${storyMeta.chapter}　${storyMeta.title}`;
  const phoneHead = document.querySelector('#phone .phone-head');
  phoneHead.querySelector('strong').textContent = storyMeta.phone?.name || '';
  phoneHead.querySelector('small').textContent = storyMeta.phone?.note || '';
  const docTitle = document.querySelector('#doc h2');
  docTitle.textContent = storyMeta.doc || '';
  $('doc').setAttribute('aria-label', storyMeta.doc || '');
  for (const [key, value] of Object.entries(storyMeta.theme || {})) {
    if (/^--[A-Za-z0-9-]+$/.test(key)) $('frame').style.setProperty(key, String(value));
  }
}

async function init() {
  try {
    applySettings();
    subscribeSettings(() => view.refreshTextMore?.());
    await loadStoryPack();
    applyStoryMeta();
    view.setArt(titleArtKey(), new Set([titleArtKey()]));
    $('title-stories').hidden = storyList().length < 2;
    bindMenu();
    bind();
    view.showTitle(Boolean(store.loadSave()), store.hasManualSlots());
    requestAnimationFrame(() => {
      setTimeout(() => {
        ensureGameData().catch((error) => console.error(error));
      }, 0);
    });
    const bootClick = window.__coastlineBootClick;
    window.__coastlineBootClick = null;
    if (bootClick === 'start') withNotice(() => runWhenReady(startNew));
    else if (bootClick === 'resume') withNotice(() => runWhenReady(resumeGame));
  } catch (error) {
    console.error(error);
    document.body.dataset.state = 'title';
  }
}

init();
