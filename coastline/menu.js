import { bindSettingsPanel } from './settings.js';
import { loadSeenArt } from './casebook.js';
import { ART, artPath, currentStoryId, storyList, titleArtKey } from './story-pack.js';
import { loadEndings, loadSave, loadSlot, writeSlot } from './save.js';

const GAME_TABS = [
  ['people', '人物'],
  ['clues', '線索'],
  ['save', '進度'],
  ['gallery', '收藏'],
  ['settings', '設定'],
];
const TITLE_TABS = [
  ['stories', '故事'],
  ['save', '進度'],
  ['gallery', '收藏'],
  ['settings', '設定'],
];
const $ = (id) => document.getElementById(id);
let toastTimer = null;
let aboutPromise = null;
let storageNoticeShown = false;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function applyArtFocus(img, artKey) {
  const focus = ART[artKey]?.focus ?? 0.45;
  img.style.objectPosition = `50% ${Math.round(focus * 100)}%`;
}

export function showToast(text) {
  const toast = $('toast');
  if (!toast) return;
  clearTimeout(toastTimer);
  toast.replaceChildren();
  toast.classList.add('plain');
  toast.removeAttribute('data-kind');
  toast.textContent = text;
  toast.hidden = false;
  toastTimer = setTimeout(() => {
    toast.hidden = true;
    toastTimer = null;
  }, 2000);
}

export function notifyStorageFailure() {
  if (storageNoticeShown) return;
  storageNoticeShown = true;
  showToast('進度存不進去，關掉就會不見。可以到設定匯出進度。');
}

export function showClueToast(clue) {
  const toast = $('toast');
  if (!toast || !clue) return;
  clearTimeout(toastTimer);
  toast.replaceChildren();
  toast.classList.remove('plain');
  toast.dataset.kind = 'clue';
  const img = document.createElement('img');
  img.src = artPath(clue.art);
  img.alt = '';
  applyArtFocus(img, clue.art);
  const text = el('div');
  text.append(el('small', '', '線索'), el('strong', '', clue.name));
  toast.append(img, text);
  toast.hidden = false;
  toastTimer = setTimeout(() => {
    toast.hidden = true;
    toastTimer = null;
  }, 2600);
}

function askConfirm(host, message, onYes, yesLabel = '好') {
  for (const oldBox of document.querySelectorAll('#menu .confirm')) oldBox.remove();
  for (const oldHost of document.querySelectorAll('#menu .asking')) oldHost.classList.remove('asking');
  const box = el('div', 'confirm');
  const text = el('p', '', message);
  const actionsRow = el('div', 'confirm-actions');
  const yes = el('button', '', yesLabel);
  const no = el('button', '', '不要');
  yes.type = 'button';
  no.type = 'button';
  yes.dataset.yes = '1';
  no.dataset.no = '1';
  const close = () => {
    box.remove();
    host.classList.remove('asking');
  };
  no.addEventListener('click', (event) => {
    event.stopPropagation();
    close();
  });
  yes.addEventListener('click', (event) => {
    event.stopPropagation();
    close();
    onYes();
  });
  box.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    close();
  });
  actionsRow.append(yes, no);
  box.append(text, actionsRow);
  host.classList.add('asking');
  host.append(box);
  no.focus();
}

function clockText(data) {
  if (!data?.hubSeen) return '抵達之前';
  const minutes = Number(data.minutes);
  if (!Number.isFinite(minutes)) return '抵達之前';
  const total = 720 - Math.max(0, minutes);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function dateText(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('zh-TW', { hour12: false });
}

function loadAbout() {
  if (!aboutPromise) {
    aboutPromise = fetch('about.json').then((res) => {
      if (!res.ok) throw new Error('missing about.json');
      return res.json();
    }).catch((error) => {
      aboutPromise = null;
      throw error;
    });
  }
  return aboutPromise;
}

function coastlineEntries() {
  const entries = [];
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key?.startsWith('coastline-')) entries.push([key, localStorage.getItem(key) ?? '']);
    }
  } catch {}
  return entries.sort(([a], [b]) => a.localeCompare(b));
}

function exportProgress() {
  const data = Object.fromEntries(coastlineEntries());
  const payload = JSON.stringify({ app: 'coastline', version: 1, data }, null, 2);
  const url = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `coastline-save-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function validateImport(text, size) {
  if (size > 5 * 1024 * 1024) return { error: '檔案超過 5 MB，沒有匯入。' };
  let packed = null;
  try {
    packed = JSON.parse(text);
  } catch {
    return { error: '檔案不是可以解析的 JSON，沒有匯入。' };
  }
  if (packed?.app !== 'coastline' || packed?.version !== 1 || !packed.data || typeof packed.data !== 'object' || Array.isArray(packed.data)) {
    return { error: '這不是海線的匯出檔，沒有匯入。' };
  }
  for (const [key, value] of Object.entries(packed.data)) {
    if (!key.startsWith('coastline-')) return { error: '檔案裡有不屬於海線的資料，沒有匯入。' };
    if (typeof value !== 'string') return { error: '檔案裡的資料格式不對，沒有匯入。' };
    try {
      JSON.parse(value);
    } catch {
      return { error: '檔案裡有損壞的進度資料，沒有匯入。' };
    }
  }
  return { data: packed.data };
}

function restoreCoastlineEntries(entries) {
  for (const [key] of coastlineEntries()) localStorage.removeItem(key);
  for (const [key, value] of entries) localStorage.setItem(key, value);
}

function replaceCoastlineData(data) {
  const before = coastlineEntries();
  const beforeText = JSON.stringify(before);
  try {
    for (const [key] of before) {
      if (!Object.prototype.hasOwnProperty.call(data, key)) localStorage.removeItem(key);
    }
    for (const [key, value] of Object.entries(data)) localStorage.setItem(key, value);
    return { ok: true, restored: false };
  } catch {
    let restored = false;
    try {
      restoreCoastlineEntries(before);
      restored = JSON.stringify(coastlineEntries()) === beforeText;
    } catch {}
    return { ok: false, restored };
  }
}

async function importProgress(file, host) {
  if (file.size > 5 * 1024 * 1024) {
    showToast('檔案超過 5 MB，沒有匯入。');
    return;
  }
  let text = '';
  try {
    text = await file.text();
  } catch {
    showToast('檔案讀取失敗，沒有匯入。');
    return;
  }
  const result = validateImport(text, file.size);
  if (result.error) {
    showToast(result.error);
    return;
  }
  askConfirm(host, '匯入會蓋掉現在的進度，要繼續嗎？', () => {
    const outcome = replaceCoastlineData(result.data);
    if (!outcome.ok) {
      showToast(outcome.restored ? '匯入失敗，已還原原本的資料。' : '匯入失敗，也無法還原原本的資料。');
      return;
    }
    location.reload();
  }, '匯入');
}

function quotesFor(personName, log) {
  const quotes = [];
  for (const entry of log || []) {
    if (entry?.kind !== 'line' || entry.who !== personName) continue;
    for (const match of String(entry.text || '').matchAll(/「([^」]*)」/g)) {
      if (match[1]) quotes.push(match[1]);
    }
  }
  return quotes.slice(-3);
}

export function createMenu(actions) {
  const root = $('menu');
  const body = $('menu-body');
  const tabsEl = $('menu-tabs');
  const footer = $('menu-actions');
  let open = false;
  let currentTab = 'people';
  let saveMode = 'save';
  let opener = null;
  let fromTitle = false;
  let syncSettings = null;

  function visibleTabs() {
    const list = fromTitle ? TITLE_TABS : GAME_TABS;
    return list.filter(([id]) => id !== 'stories' || storyList().length > 1);
  }

  function renderTabs() {
    tabsEl.replaceChildren();
    const list = visibleTabs();
    tabsEl.dataset.count = String(list.length);
    for (const [id, label] of list) {
      const button = el('button', '', label);
      button.type = 'button';
      button.dataset.tab = id;
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-selected', String(id === currentTab));
      button.classList.toggle('on', id === currentTab);
      button.addEventListener('click', () => showTab(id));
      tabsEl.append(button);
    }
  }

  function scrollTabIntoView() {
    tabsEl.querySelector(`[data-tab="${currentTab}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function showTab(id) {
    if (id !== 'stories' && !visibleTabs().some(([tab]) => tab === id)) return;
    currentTab = id;
    body.dataset.tab = id;
    renderTabs();
    renderBody();
    scrollTabIntoView();
  }

  function openMenu(tab = 'people') {
    if (open) {
      showTab(tab);
      return;
    }
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    fromTitle = document.body.dataset.state === 'title';
    currentTab = tab;
    if (tab !== 'stories' && !visibleTabs().some(([id]) => id === currentTab)) currentTab = visibleTabs()[0]?.[0] || 'save';
    saveMode = fromTitle ? 'load' : 'save';
    actions.onOpen?.();
    footer.hidden = fromTitle;
    root.hidden = false;
    root.classList.add('open');
    body.dataset.tab = currentTab;
    renderTabs();
    renderBody();
    scrollTabIntoView();
    open = true;
    requestAnimationFrame(() => $('menu-close')?.focus());
  }

  function closeMenu() {
    if (!open) return;
    open = false;
    root.hidden = true;
    root.classList.remove('open');
    actions.onClose?.();
    if (opener && document.contains(opener)) opener.focus();
    opener = null;
  }

  function focusables() {
    return [...root.querySelectorAll('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')]
      .filter((node) => node.checkVisibility() && !node.disabled);
  }

  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeMenu();
      return;
    }
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const list = visibleTabs();
      const index = list.findIndex(([id]) => id === currentTab);
      if (index >= 0) {
        const delta = event.key === 'ArrowRight' ? 1 : -1;
        showTab(list[(index + delta + list.length) % list.length][0]);
        event.preventDefault();
        return;
      }
    }
    if (event.key !== 'Tab') return;
    const list = focusables();
    if (!list.length) return;
    const first = list[0];
    const last = list[list.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  function showImage(src, alt) {
    const viewer = $('image-view');
    if (!viewer) return;
    const img = viewer.querySelector('img');
    img.src = src;
    img.alt = alt || '';
    viewer.hidden = false;
  }

  function renderPeople() {
    const snap = actions.snapshot();
    const sheet = snap.casebook.data.sheet;
    const hero = el('article', 'sheet hero');
    const portrait = el('button', 'hero-img');
    portrait.type = 'button';
    portrait.setAttribute('aria-label', `放大${sheet.name}的圖片`);
    const heroArt = (typeof sheet.art === 'string' && sheet.art) ? sheet.art : titleArtKey();
    const heroImg = document.createElement('img');
    heroImg.src = artPath(heroArt);
    heroImg.alt = '';
    applyArtFocus(heroImg, heroArt);
    portrait.append(heroImg);
    portrait.addEventListener('click', () => showImage(artPath(heroArt), sheet.name));
    const main = el('div', 'sheet-main');
    main.append(el('h3', '', sheet.name), el('p', 'sheet-role', sheet.role), el('p', 'sheet-about', sheet.about));
    hero.append(portrait, main);
    body.append(hero);
    if (Array.isArray(sheet.skills) && sheet.skills.length) {
      const skills = el('section', 'skills');
      skills.append(el('h4', '', '技能'));
      for (const skill of sheet.skills) {
        const row = el('div', 'skill-row');
        row.append(el('strong', '', skill.name), el('span', 'skill-value', `${skill.value}%`), el('p', '', skill.note));
        skills.append(row);
      }
      body.append(skills);
    }
    const known = snap.casebook.people();
    if (known.length) {
      const people = el('section', 'people-list');
      people.append(el('h3', '', '認識的人'));
      const trustLabels = Array.isArray(sheet.trust) ? sheet.trust : [];
      for (const person of known) {
        const article = el('article', 'person');
        article.dataset.id = person.id;
        const imgButton = el('button', 'person-img');
        imgButton.type = 'button';
        imgButton.setAttribute('aria-label', `放大${person.name}的圖片`);
        const img = document.createElement('img');
        img.src = artPath(person.art);
        img.alt = '';
        applyArtFocus(img, person.art);
        imgButton.append(img);
        imgButton.addEventListener('click', () => showImage(artPath(person.art), person.name));
        const text = el('div', 'person-text');
        text.append(el('h4', '', person.name));
        if (typeof person.trust === 'string') {
          const value = Math.max(0, Math.min(2, Number(snap.trust?.[person.trust]) || 0));
          const label = trustLabels[value];
          if (label) text.append(el('p', 'tr', label));
        }
        for (const fact of person.unlockedFacts) text.append(el('p', '', fact.text));
        const quotes = quotesFor(person.name, snap.log);
        if (quotes.length) {
          const quoteBox = el('div', 'person-quotes');
          for (const quote of quotes) quoteBox.append(el('p', 'person-quote', `「${quote}」`));
          text.append(quoteBox);
        }
        article.append(imgButton, text);
        people.append(article);
      }
      body.append(people);
    }
  }

  function renderClues() {
    const snap = actions.snapshot();
    const clues = snap.casebook.clues();
    const pane = el('section', 'clue-pane');
    pane.tabIndex = 0;
    pane.setAttribute('role', 'region');
    pane.setAttribute('aria-label', '線索');
    pane.append(el('h3', '', '線索'));
    const clueList = el('div', 'clue-list');
    if (!clues.length) clueList.append(el('p', 'empty', '還沒有線索'));
    for (const clue of clues) {
      const item = el('div', 'clue');
      item.dataset.id = clue.id;
      item.setAttribute('role', 'button');
      item.tabIndex = 0;
      if (snap.casebook.isForgotten(clue.id)) {
        item.dataset.forgotten = '1';
        item.classList.add('blank');
        item.setAttribute('aria-label', '這一頁是空的');
        item.append(el('span', 'clue-text', '這一頁是空的'));
      } else {
        const rewritten = snap.casebook.isRewritten(clue.id);
        const note = rewritten ? snap.casebook.rewrittenText(clue.id) : clue.note;
        if (rewritten) item.dataset.rewritten = '1';
        const top = el('div', 'clue-top');
        const thumb = document.createElement('img');
        thumb.src = artPath(clue.art);
        thumb.alt = '';
        applyArtFocus(thumb, clue.art);
        const text = el('span', 'clue-text');
        text.append(el('strong', '', clue.name), el('small', '', note));
        if (rewritten) text.append(el('small', 'clue-flag', '字跡和其他幾頁不太一樣'));
        top.append(thumb, text);
        const full = el('div', 'clue-full');
        full.hidden = true;
        const big = document.createElement('img');
        big.src = artPath(clue.art);
        big.alt = '';
        applyArtFocus(big, clue.art);
        full.append(big, el('p', '', note));
        item.append(top, full);
        const toggle = () => {
          const isOpen = item.classList.toggle('open');
          full.hidden = !isOpen;
          if (isOpen) item.setAttribute('aria-expanded', 'true');
          else item.removeAttribute('aria-expanded');
        };
        item.addEventListener('click', toggle);
        item.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            toggle();
          }
        });
      }
      clueList.append(item);
    }
    pane.append(clueList);
    body.append(pane);
    actions.onCluesShown?.();
  }

  function slotData(slot) {
    return slot === 'auto' ? loadSave() : loadSlot(slot);
  }

  function fillSlot(button, slot) {
    button.dataset.slot = String(slot);
    button.replaceChildren();
    const data = slotData(slot);
    if (!data) {
      button.append(el('span', 'slot-empty', '空的'));
      button.classList.add('empty');
      return;
    }
    button.classList.remove('empty');
    const img = document.createElement('img');
    img.src = artPath(data.artKey || titleArtKey());
    img.alt = '';
    const text = el('span', 'slot-text');
    const title = slot === 'auto' ? '自動存檔' : clockText(data);
    text.append(
      el('strong', '', title),
      el('small', '', dateText(data.savedAt)),
      el('span', 'slot-preview', String(data.line?.raw || '').replace(/^〔[^〕]+〕\s*/u, '').slice(0, 24)),
    );
    button.append(img, text);
  }

  function saveInto(slot) {
    const data = actions.captureSave();
    if (!data) return;
    if (!writeSlot(slot, data)) {
      notifyStorageFailure();
      return;
    }
    showToast('已存檔');
    renderBody();
  }

  function loadFrom(slot) {
    const data = slotData(slot);
    if (!data) return;
    closeMenu();
    actions.loadData(data);
  }

  function slotClicked(button, mode) {
    const slot = button.dataset.slot;
    if (mode === 'save') {
      if (slotData(slot)) {
        askConfirm(button, '這一格已經有存檔，要蓋過去嗎？', () => saveInto(slot), '蓋過去');
      } else {
        saveInto(slot);
      }
      return;
    }
    if (!slotData(slot)) return;
    if (fromTitle) loadFrom(slot);
    else askConfirm(button, '目前的進度會換成這一格，要讀取嗎？', () => loadFrom(slot), '讀取');
  }

  function renderSlots(mode) {
    const list = el('div', 'slots');
    if (mode === 'load') {
      const auto = el('div', 'slot auto');
      auto.tabIndex = 0;
      auto.setAttribute('role', 'button');
      fillSlot(auto, 'auto');
      auto.addEventListener('click', () => slotClicked(auto, mode));
      list.append(auto);
    }
    for (let slot = 1; slot <= 6; slot += 1) {
      const button = el('div', 'slot');
      button.tabIndex = 0;
      button.setAttribute('role', 'button');
      fillSlot(button, slot);
      button.addEventListener('click', () => slotClicked(button, mode));
      list.append(button);
    }
    return list;
  }

  function renderSavePage() {
    if (!fromTitle) {
      const modeBar = el('div', 'save-modes');
      const saveBtn = el('button', '', '存檔');
      saveBtn.type = 'button';
      saveBtn.dataset.mode = 'save';
      saveBtn.setAttribute('aria-pressed', String(saveMode === 'save'));
      const loadBtn = el('button', '', '讀檔');
      loadBtn.type = 'button';
      loadBtn.dataset.mode = 'load';
      loadBtn.setAttribute('aria-pressed', String(saveMode === 'load'));
      saveBtn.addEventListener('click', () => {
        saveMode = 'save';
        renderBody();
      });
      loadBtn.addEventListener('click', () => {
        saveMode = 'load';
        renderBody();
      });
      modeBar.append(saveBtn, loadBtn);
      body.append(modeBar);
    }
    body.append(renderSlots(fromTitle ? 'load' : saveMode));
    const saveTools = el('section', 'save-tools');
    const exportButton = el('button', 'save-action', '匯出進度');
    exportButton.id = 'save-export';
    exportButton.type = 'button';
    const importButton = el('button', 'save-action', '匯入進度');
    importButton.id = 'save-import';
    importButton.type = 'button';
    const fileInput = document.createElement('input');
    fileInput.id = 'save-file';
    fileInput.type = 'file';
    fileInput.accept = 'application/json,.json';
    fileInput.hidden = true;
    exportButton.addEventListener('click', exportProgress);
    importButton.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      fileInput.value = '';
      if (file) importProgress(file, saveTools);
    });
    saveTools.append(exportButton, importButton, fileInput);
    body.append(saveTools);
    if (!fromTitle) {
      const switchStory = el('button', 'save-switch', '換一個故事');
      switchStory.type = 'button';
      switchStory.dataset.open = 'stories';
      switchStory.addEventListener('click', () => showTab('stories'));
      body.append(switchStory);
    }
  }

  function renderGallery() {
    const snap = actions.snapshot();
    const seen = new Set(loadEndings());
    const endings = el('section', 'gallery-endings');
    const endingData = snap.casebook.data.endings || [];
    const seenCount = endingData.filter((ending) => seen.has(ending.name)).length;
    endings.append(el('h3', '', `結局　${seenCount}／${endingData.length}`));
    const cards = el('div', 'ending-grid');
    for (const ending of endingData) {
      const known = seen.has(ending.name);
      const card = el('article', 'ending-card');
      if (!known) card.classList.add('lock');
      card.dataset.name = known ? ending.name : '';
      card.append(el('h4', '', known ? ending.name : '尚未看過'), el('p', '', known ? '' : ending.hint));
      cards.append(card);
    }
    endings.append(cards);
    const scenes = el('section', 'gallery-scenes');
    scenes.append(el('h3', '', '場景'));
    const wall = el('div', 'scene-wall');
    for (const key of loadSeenArt()) {
      const button = el('button', 'scene-thumb');
      button.type = 'button';
      const img = document.createElement('img');
      img.src = artPath(key);
      img.alt = key;
      button.append(img);
      button.addEventListener('click', () => showImage(artPath(key), key));
      wall.append(button);
    }
    scenes.append(wall);
    body.append(endings, scenes);
  }

  function radioGroup(id, label, values, labels) {
    const row = el('section', 'setting-row');
    row.append(el('h4', '', label));
    const group = el('div', 'radio-row');
    group.id = id;
    group.setAttribute('role', 'radiogroup');
    values.forEach((value, index) => {
      const button = el('button', '', labels[index]);
      button.type = 'button';
      button.dataset.value = value;
      button.setAttribute('role', 'radio');
      button.setAttribute('aria-checked', 'false');
      group.append(button);
    });
    row.append(group);
    return row;
  }

  function renderStories() {
    const list = el('section', 'story-list');
    for (const item of storyList()) {
      const button = el('button', 'story-choice');
      button.type = 'button';
      button.dataset.story = item.id;
      if (item.id === currentStoryId()) button.setAttribute('aria-current', 'true');
      button.append(el('strong', '', item.title), el('small', '', item.chapter));
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        if (item.id === currentStoryId()) return;
        const url = new URL(location.href);
        url.searchParams.set('story', item.id);
        location.href = url.toString();
      });
      list.append(button);
    }
    body.append(list);
  }

  function fillAbout(details) {
    const pane = el('div', 'about-fill');
    details.replaceChildren(el('summary', '', '關於'));
    pane.append(el('p', 'empty', '載入中…'));
    details.append(pane);
    loadAbout().then((data) => {
      if (!details.isConnected || pane !== details.querySelector('.about-fill')) return;
      pane.replaceChildren();
      const sections = Array.isArray(data?.sections) ? data.sections : [];
      if (!sections.length) {
        pane.append(el('p', 'empty', '沒有關於資料。'));
        return;
      }
      for (const item of sections) {
        const section = el('section', 'about-section');
        section.append(el('h3', '', String(item?.title || '')));
        for (const line of String(item?.text || '').split('\n')) {
          if (line.trim()) section.append(el('p', '', line));
        }
        pane.append(section);
      }
    }).catch(() => {
      if (!details.isConnected || pane !== details.querySelector('.about-fill')) return;
      pane.replaceChildren(el('p', 'empty', '關於資料讀取失敗。'));
    });
  }

  function renderSettings() {
    body.append(
      radioGroup('set-speed', '文字速度', ['slow', 'normal', 'fast', 'instant'], ['慢', '普通', '快', '直接顯示']),
      radioGroup('set-size', '文字大小', ['m', 'l', 'xl'], ['標準', '大', '特大']),
      radioGroup('set-auto', '自動速度', ['slow', 'normal', 'fast'], ['慢', '普通', '快']),
    );
    const volumeRow = el('section', 'setting-row');
    volumeRow.append(el('h4', '', '配樂音量'));
    const volume = document.createElement('input');
    volume.id = 'set-volume';
    volume.type = 'range';
    volume.min = '0';
    volume.max = '100';
    volume.step = '1';
    volume.setAttribute('aria-label', '配樂音量');
    volumeRow.append(volume);
    const sfxRow = el('section', 'setting-row');
    sfxRow.append(el('h4', '', '環境音與音效'));
    const sfx = document.createElement('input');
    sfx.id = 'set-sfx';
    sfx.type = 'range';
    sfx.min = '0';
    sfx.max = '100';
    sfx.step = '1';
    sfx.setAttribute('aria-label', '環境音與音效');
    sfxRow.append(sfx);
    const motionRow = el('section', 'setting-row setting-switch');
    const motionLabel = el('h4', '', '減少動態');
    const motion = document.createElement('input');
    motion.id = 'set-motion';
    motion.type = 'checkbox';
    motion.setAttribute('aria-label', '減少動態');
    motionRow.append(motionLabel, motion);
    const contrastRow = el('section', 'setting-row setting-switch');
    const contrastLabel = el('h4', '', '高對比');
    const contrast = document.createElement('input');
    contrast.id = 'set-contrast';
    contrast.type = 'checkbox';
    contrast.setAttribute('aria-label', '高對比');
    contrastRow.append(contrastLabel, contrast);
    const reset = el('button', 'settings-reset', '回到預設值');
    reset.type = 'button';
    body.append(volumeRow, sfxRow, motionRow, contrastRow, reset);
    const snap = actions.snapshot();
    const help = el('details', 'help-fold');
    help.dataset.section = 'help';
    help.append(el('summary', '', '說明'));
    for (const item of snap.casebook.data.help || []) {
      const section = el('section', 'help-item');
      section.append(el('h3', '', item.title), el('p', '', item.text));
      help.append(section);
    }
    const about = el('details', 'about-fold');
    about.dataset.section = 'about';
    fillAbout(about);
    body.append(help, about);
    syncSettings = bindSettingsPanel(body);
  }

  function renderBody() {
    body.replaceChildren();
    body.scrollTop = 0;
    if (currentTab === 'people') renderPeople();
    else if (currentTab === 'stories') renderStories();
    else if (currentTab === 'clues') renderClues();
    else if (currentTab === 'save') renderSavePage();
    else if (currentTab === 'gallery') renderGallery();
    else if (currentTab === 'settings') renderSettings();
  }

  $('menu-close').addEventListener('click', closeMenu);
  $('to-title').addEventListener('click', () => {
    closeMenu();
    actions.toTitle?.();
  });
  $('menu-restart').addEventListener('click', () => {
    askConfirm(footer, '要從頭開始嗎？', () => {
      closeMenu();
      actions.restart?.();
    }, '從頭開始');
  });
  $('image-view')?.addEventListener('click', () => {
    $('image-view').hidden = true;
  });
  $('toast')?.addEventListener('click', (event) => {
    event.stopPropagation();
    if ($('toast').dataset.kind === 'clue') openMenu('clues');
  });
  loadAbout().catch(() => {});

  return {
    open: openMenu,
    close: closeMenu,
    isOpen: () => open,
    tab: showTab,
    refresh: renderBody,
  };
}