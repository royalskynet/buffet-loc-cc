const host = location.hostname;
const API = host === 'buffet.loc.cc' || host === 'www.buffet.loc.cc'
  ? 'https://fate-relay.royalskynet.workers.dev'
  : '';

const app = document.getElementById('app');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v, fallback = 0) => Number.isFinite(Number(v)) ? Number(v) : fallback;

const state = {
  player: null,
  code: localStorage.getItem('fate:code') || '',
  worlds: [],
  cards: [],
  stats: null,
  view: null,
  route: { name: 'board', id: null },
  mode: 'action',
  drafts: { action: '', world: '' },
  error: '',
  boardError: '',
  help: false,
  showCreate: false,
  selectedWorld: 'dnd',
  threadForm: { title: '', customName: '', customTone: '', customLore: '', customOpening: '' },
  creating: false,
  charForm: { name: '', job: '', background: '', race: '', law: '0', moral: '0' },
  panel: null,
  menuOpen: false,
  menuTab: 'character',
  modeMenuOpen: false,
  sending: false,
  charSubmitting: false,
  restoreCode: '',
  notice: '',
  composerCollapsed: false
};

let pollTimer = 0;
let skipTimer = 0;
let polling = false;
let composing = 0;
let renderDeferred = false;
let composerSpacingObserver = null;
let turnInputBlur = null;
let lastScrollY = window.scrollY;

async function api(path, options = {}) {
  const headers = { 'content-type': 'application/json' };
  if (state.code) headers['x-player'] = state.code;
  const res = await fetch(API + path, {
    method: options.method || 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  if (!res.ok) {
    const info = data && data.error ? data.error : { message: '連線不穩，請稍後再試。' };
    const err = new Error(info.message || '連線不穩，請稍後再試。');
    err.info = info;
    err.status = res.status;
    throw err;
  }
  return data;
}

async function ensurePlayer() {
  if (state.code) {
    state.player = { code: state.code, name: '' };
    // 取回暱稱；失敗就沿用代碼，不丟掉身分。
    try { state.player = (await api('/api/player', { method: 'POST', body: { code: state.code } })).player; } catch { /* 之後的請求會顯示錯誤 */ }
    return;
  }
  const data = await api('/api/player', { method: 'POST', body: {} });
  state.player = data.player;
  state.code = data.player.code;
  localStorage.setItem('fate:code', state.code);
}

async function loadWorlds() {
  const data = await api('/api/worlds');
  state.worlds = data.worlds || [];
  if (!state.worlds.some((w) => w.key === state.selectedWorld)) state.selectedWorld = state.worlds[0]?.key || 'dnd';
}

async function loadBoard() {
  const data = await api('/api/threads?sort=hot');
  state.cards = data.threads || [];
  state.stats = data.stats || null;
}

async function loadThread(id) {
  const data = await api(`/api/threads/${encodeURIComponent(id)}`);
  state.view = data.thread;
  rememberRolls(data.thread);
}

function currentWorld() {
  const key = state.view?.world || state.selectedWorld;
  return state.worlds.find((w) => w.key === key) || null;
}

function mineChar() {
  const id = state.view?.mine?.characterId;
  return state.view?.characters?.find((c) => c.id === id) || null;
}

function alignName(a) {
  const law = num(a?.law);
  const moral = num(a?.moral);
  if (law === 0 && moral === 0) return '絕對中立';
  const l = law === 1 ? '守序' : law === -1 ? '混亂' : '中立';
  const m = moral === 1 ? '善良' : moral === -1 ? '邪惡' : '中立';
  return l + m;
}

function fmtTime(at) {
  if (!at) return '';
  try { return new Date(at).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  catch { return ''; }
}

function verdictText(v) {
  return { accept: '接受', partial: '部分接受', twist: '意外成真', reject: '拒絕' }[v] || v || '結果';
}

function processingTurns() {
  return !!state.view?.turns?.some((t) => t.status === 'judging' || t.status === 'narrating');
}

function schedulePoll() {
  clearTimeout(pollTimer);
  if (document.hidden || state.route.name !== 'thread' || !state.view?.id) return;
  pollTimer = setTimeout(pollThread, processingTurns() ? 2000 : 6000);
}

async function pollThread() {
  if (polling || document.hidden || state.route.name !== 'thread' || !state.view?.id) return;
  polling = true;
  try {
    const data = await api(`/api/threads/${encodeURIComponent(state.view.id)}?rev=${encodeURIComponent(state.view.rev ?? 0)}`);
    if (!data.unchanged && data.thread) {
      const keys = detectNewRollKeys(data.thread);
      state.view = data.thread;
      rememberRolls(data.thread);
      if (keys.length) state.newRollKeys = [...new Set([...(state.newRollKeys || []), ...keys])];
      render();
    } else if (data.unchanged && state.view) {
      state.view.watching = data.watching ?? state.view.watching;
    }
  } catch {
    // 輪詢失敗不覆蓋使用者正在輸入的內容。
  } finally {
    polling = false;
    schedulePoll();
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) clearTimeout(pollTimer);
  else {
    pollThread();
    schedulePoll();
  }
});

function attrSel(name, value) {
  return `[${name}="${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`;
}

function captureInputFocus() {
  const el = document.activeElement;
  if (!el || !app.contains(el)) return null;
  if (!(el instanceof HTMLInputElement) && !(el instanceof HTMLTextAreaElement) && !(el instanceof HTMLSelectElement)) return null;
  let selector = '';
  if (el.dataset.charField) selector = attrSel('data-char-field', el.dataset.charField);
  else if (el.dataset.threadField) selector = attrSel('data-thread-field', el.dataset.threadField);
  else if (el.dataset.field) selector = attrSel('data-field', el.dataset.field);
  else if (el.dataset.testid) selector = attrSel('data-testid', el.dataset.testid);
  if (!selector) return null;
  return { selector, start: el.selectionStart, end: el.selectionEnd };
}

function restoreInputFocus(saved) {
  if (!saved) return;
  const el = app.querySelector(saved.selector);
  if (!el) return;
  el.focus({ preventScroll: true });
  if (typeof el.setSelectionRange === 'function' && saved.start !== null && saved.start !== undefined) {
    try { el.setSelectionRange(Math.min(saved.start, el.value.length), Math.min(saved.end, el.value.length)); } catch { /* select 等元件沒有游標 */ }
  }
}

function skipRemainingMs(waitingSince) {
  const asNumber = Number(waitingSince);
  const since = typeof waitingSince === 'number' || (waitingSince !== '' && waitingSince != null && Number.isFinite(asNumber)) ? asNumber : Date.parse(waitingSince || '');
  if (!Number.isFinite(since)) return 0;
  return Math.max(0, 90000 - (Date.now() - since));
}

function skipLabel(name, remaining) {
  return `${name} 沒回應，跳過${remaining > 0 ? `（${Math.ceil(remaining / 1000)} 秒）` : ''}`;
}

function syncSkipButtons() {
  const buttons = app.querySelectorAll('button[data-op="skip"][data-waiting-since]');
  buttons.forEach((button) => {
    const remaining = skipRemainingMs(button.dataset.waitingSince);
    button.disabled = remaining > 0;
    button.textContent = skipLabel(button.dataset.name || '隊友', remaining);
  });
  if (buttons.length && !skipTimer) skipTimer = setInterval(syncSkipButtons, 1000);
}

function syncThreadSpacing() {
  const shell = app.querySelector('.thread-shell');
  if (composerSpacingObserver) {
    composerSpacingObserver.disconnect();
    composerSpacingObserver = null;
  }
  if (!shell) return;
  const composerEl = app.querySelector('.composer');
  const apply = () => {
    const h = composerEl && !composerEl.classList.contains('epilogue-composer') ? Math.ceil(composerEl.getBoundingClientRect().height) : 0;
    shell.style.paddingBottom = window.matchMedia('(min-width: 1100px)').matches ? '0px' : `${Math.max(80, h + 14)}px`;
  };
  apply();
  if (composerEl && typeof ResizeObserver === 'function') {
    composerSpacingObserver = new ResizeObserver(apply);
    composerSpacingObserver.observe(composerEl);
  }
}

function syncTurnInputSize(input = app.querySelector('[data-testid="turn-input"]')) {
  if (!input) return;
  const limit = input.closest('.composer')?.classList.contains('collapsed') ? 54 : 96;
  input.style.height = 'auto';
  input.style.height = `${Math.min(Math.max(input.scrollHeight, 38), limit)}px`;
}

function render() {
  if (composing > 0) {
    renderDeferred = true;
    return;
  }
  renderDeferred = false;
  const focused = captureInputFocus();
  const wasNearBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 80;
  const oldScroll = window.scrollY;
  activeRollPlayKeys = new Set(state.newRollKeys || []);
  state.newRollKeys = [];
  let content = '';
  try {
    content = state.creating ? '' : (state.route.name === 'thread' ? threadPage() : boardPage());
  } finally {
    activeRollPlayKeys = null;
  }
  app.innerHTML = content + helpOverlay() + characterModal();
  syncThreadSpacing();
  restoreInputFocus(focused);
  syncTurnInputSize();
  syncSkipButtons();
  syncTypingState();
  if (state.route.name === 'thread') {
    const last = state.view?.turns?.at(-1);
    const sig = last ? `${state.view.id}:${last.id}:${last.status}:${last.rolls?.length || 0}` : '';
    const changed = sig !== state.lastSig;
    const entering = changed && !String(state.lastSig || '').startsWith(`${state.view?.id}:`);
    state.lastSig = sig;
    const joining = !mineChar() && state.view?.status !== 'ended';
    const follow = !joining && last && changed && (entering ? state.view.turns.length > 1 : state.follow || wasNearBottom);
    if (last && (last.status === 'done' || last.status === 'failed') && !state.sending) state.follow = false;
    requestAnimationFrame(() => {
      const lastTurn = app.querySelector('.story-flow > .turn:last-of-type');
      const el = follow && (lastTurn?.querySelector('[data-testid="roll"]') || lastTurn);
      if (el) {
        el.scrollIntoView({ block: 'start' });
        window.scrollTo(0, Math.max(0, window.scrollY - 4));
      }
      else window.scrollTo(0, oldScroll);
    });
  }
}

function syncTypingState() {
  const play = app.querySelector('.x-play');
  const input = app.querySelector('[data-testid="turn-input"]');
  const viewportHeight = Math.min(window.innerHeight, window.visualViewport?.height ?? window.innerHeight);
  const typing = !!input && document.activeElement === input && viewportHeight < 520;
  play?.classList.toggle('typing', typing);
  const composer = play?.querySelector('.play-composer');
  if (composer) {
    const viewport = window.visualViewport;
    const keyboardInset = typing && viewport ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0;
    composer.style.bottom = `${keyboardInset}px`;
  }
}


const XICONS = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.4 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>'
};
const xIco = (name) => `<svg class="x-ico" viewBox="0 0 24 24" aria-hidden="true">${XICONS[name] || ''}</svg>`;

function artForWorld(key) {
  return ['dnd', 'cyber', 'coc', 'custom'].includes(key) ? key : 'custom';
}

const DIE_COLORS = {
  red: ['#8c1f19', '#a82b21', '#6b1510', '#e88a76'],
  green: ['#275332', '#2f6b3b', '#204728', '#a7dcae'],
  gold: ['#a97a24', '#dcab4c', '#7d5613', '#fff0c4'],
  dark: ['#2b0f0c', '#4b1813', '#170705', '#c25a49']
};
const D20 = (n, tone = 'red', cls = '') => {
  const c = DIE_COLORS[tone] || DIE_COLORS.red;
  const label = cls.includes('spare') ? `骰面 ${n}，未採用` : `骰面 ${n}`;
  return `<svg class="x-die ${cls}" viewBox="0 0 120 120" role="img" aria-label="${label}"><g data-tone="${tone}" stroke="${c[3]}" stroke-width="1.6" stroke-linejoin="round"><path fill="${c[0]}" d="M60 4l49 28v56l-49 28-49-28V32z"/><path fill="${c[2]}" d="M11 88l49 28 49-28-20-6H31zM11 32v56l20-6L60 26 60 4zM109 32v56l-20-6L60 26 60 4z"/><path fill="${c[0]}" d="M60 4L11 32l49-6 49 6z"/><path fill="${c[1]}" d="M60 26l31 56H29z"/></g><text x="60" y="${String(n).length > 1 ? 74 : 75}" font-size="${String(n).length > 1 ? 30 : 34}">${n}</text></svg>`;
};
const D10 = (n, tone = 'red', cls = '') => {
  const c = DIE_COLORS[tone] || DIE_COLORS.red;
  const label = cls.includes('spare') ? `骰面 ${n}，未採用` : `骰面 ${n}`;
  return `<svg class="x-die d10 ${cls}" viewBox="0 0 120 120" role="img" aria-label="${label}"><g data-tone="${tone}" stroke="${c[3]}" stroke-width="1.6" stroke-linejoin="round"><path fill="${c[2]}" d="M60 5l52 50-6 16-46 44L14 71 8 55z"/><path fill="${c[0]}" d="M60 5l52 50-24 17zM60 5L8 55l24 17z"/><path fill="${c[1]}" d="M60 5l28 67-28 18-28-18z"/></g><text x="60" y="68" font-size="33">${n}</text></svg>`;
};

function rollSnapshot(v) {
  const snap = new Map();
  (v?.turns || []).forEach((t) => {
    snap.set(t.id, (t.rolls || []).map((r) => JSON.stringify(r || {})));
  });
  return snap;
}

function rememberRolls(v) {
  state.rollSnapshotId = v?.id || '';
  state.rollSnapshot = rollSnapshot(v);
}

function detectNewRollKeys(next) {
  if (!next?.id || state.rollSnapshotId !== next.id) return [];
  const keys = [];
  (next.turns || []).forEach((t) => {
    const before = state.rollSnapshot?.get(t.id) || [];
    (t.rolls || []).forEach((r, i) => {
      if (r && r.used !== undefined && JSON.stringify(r || {}) !== before[i]) keys.push(`${t.id}:${i}`);
    });
  });
  return keys;
}

let activeRollPlayKeys = null;

function boardPage() {
  if (state.showCreate) return createPanel();
  const cards = state.cards.map((c) => {
    const art = artForWorld(c.world);
    const ended = c.status === 'ended';
    return `
    <article class="x-paper x-table thread-card${ended ? ' ended' : ''}" data-testid="thread-card" data-action="open-thread" data-id="${esc(c.id)}" role="button" tabindex="0">
      <div class="x-table-art"><img src="./art/${art}.webp" alt=""><b>${esc(c.worldName)}</b><i>${ended ? '已完結' : '進行中'}</i></div>
      <div class="x-table-body">
        <h3>${esc(c.title)}</h3>
        <p>${esc(c.pitch)}</p>
        <div class="x-table-foot">
          <span>團主 ${esc(c.owner)}・${num(c.players)} 人・${num(c.turns)} 回合<br>${c.open ? '開放加入' : '限角色發言'}・圍觀 ${num(c.watching)}・${esc(fmtTime(c.updatedAt))}</span>
          <button type="button" class="x-btn x-like like-button${c.liked ? ' liked' : ''}" data-testid="like" data-action="like" data-id="${esc(c.id)}" aria-label="喜歡，目前 ${num(c.likes)}">${xIco('heart')}${num(c.likes)}</button>
        </div>
      </div>
    </article>`;
  }).join('');
  return `
    <div class="x x-home">
      <header class="x-top">
        <span class="seal">命</span>
        <strong class="brand">命運接龍</strong>
        <button type="button" class="x-btn quiet" data-action="help" data-testid="help">怎麼玩</button>
      </header>
      <section class="x-hero">
        <h1>夜裡的木桌，攤開一頁共同的劇本。</h1>
        <p>寫一句「我想做什麼」，AI 主持人擲骰，接著把故事說下去。</p>
        <div class="x-hero-act">
          <button type="button" class="x-btn primary" data-action="create-thread" data-testid="create-thread">開始一團新故事</button>
          <button type="button" class="x-btn quiet" data-action="browse-board">看看別人的團</button>
        </div>
      </section>
      ${state.boardError ? `<div class="error-box" data-testid="error">${esc(state.boardError)}</div>` : ''}
      ${state.notice ? `<div class="notice-strip">${esc(state.notice)}</div>` : ''}
      <main class="x-board" id="board">
        <div class="x-board-head"><h2>招募板</h2><span>已完成 ${num(state.stats?.free)} 回合</span></div>
        <div class="x-tables">${cards || '<div class="x-paper empty-note x-empty-table">還沒有人開桌，你來開第一團。</div>'}</div>
        <details class="x-player">
          <summary><span>暱稱與玩家代碼（換手機時用來找回角色）</span>${xIco('down')}</summary>
          <div class="x-player-grid">
            <div>你的玩家代碼<br><code data-testid="player-code">${esc(state.code)}</code></div>
            <label>用代碼還原<span class="x-field-row"><input data-testid="restore-code" data-field="restoreCode" value="${esc(state.restoreCode)}" maxlength="10" placeholder="輸入代碼" aria-label="還原玩家代碼"><button type="button" class="x-btn" data-action="restore">還原</button></span></label>
            <label>暱稱<span class="x-field-row"><input data-testid="nickname" data-field="nickname" value="${esc(state.nickname ?? state.player?.name ?? '')}" maxlength="16" placeholder="你的暱稱" aria-label="暱稱"><button type="button" class="x-btn" data-action="rename" data-testid="rename">改暱稱</button></span></label>
          </div>
        </details>
      </main>
    </div>`;
}

function createPanel() {
  const ws = state.worlds.map((w) => {
    const art = artForWorld(w.key);
    const selected = state.selectedWorld === w.key;
    const short = w.tone || w.pitch || '自己寫世界與開場';
    return `
    <button type="button" class="x-world${selected ? ' on' : ''}" role="radio" aria-checked="${selected ? 'true' : 'false'}" data-action="select-world" data-key="${esc(w.key)}" data-testid="world-${esc(w.key)}">
      <img src="./art/${art}.webp" alt=""><span><strong>${esc(w.name)}</strong>${esc(short)}</span>
    </button>`;
  }).join('');
  const w = state.worlds.find((x) => x.key === state.selectedWorld) || state.worlds[0] || { name: '自訂世界', system: 'free', pitch: '' };
  const intro = w.pitch || '名稱、基調、背景和開場都由你寫，AI 主持人會照著說下去。';
  const diceRule = w.system === 'coc' ? '擲百分骰，越低越好' : '擲 d20，越高越好';
  const custom = state.selectedWorld === 'custom' ? `
        <label>世界名稱<input data-thread-field="customName" value="${esc(state.threadForm.customName)}" maxlength="600" placeholder="例如：山海旅社"></label>
        <label>基調<input data-thread-field="customTone" value="${esc(state.threadForm.customTone)}" maxlength="600" placeholder="例如：溫柔、奇幻、帶點懸疑"></label>
        <label>世界背景<textarea data-thread-field="customLore" maxlength="600" placeholder="這裡是什麼地方？有什麼規矩？">${esc(state.threadForm.customLore)}</textarea></label>
        <label>開場<textarea data-thread-field="customOpening" maxlength="600" placeholder="故事從哪一刻開始？">${esc(state.threadForm.customOpening)}</textarea></label>` : '';
  return `
    <div class="x x-world-page">
      <header class="x-top">
        <button type="button" class="x-btn quiet" data-action="cancel-create" aria-label="返回">${xIco('back')}返回</button>
        <strong class="brand">命運接龍</strong>
        <button type="button" class="x-btn quiet" data-action="help" data-testid="help">怎麼玩</button>
      </header>
      <main class="x-page create-panel x-create-panel">
        <h1>今晚去哪個世界？</h1>
        <div class="x-worlds" role="radiogroup" aria-label="世界">${ws}</div>
        <section class="x-paper x-chosen">
          <div><h2>${esc(w.name)}</h2><p>${esc(intro)}</p><p class="rule">${esc(diceRule)}</p></div>
          <div class="x-form">
            <label>團名<small>可以留空，會用世界名稱</small><input data-thread-field="title" value="${esc(state.threadForm.title)}" maxlength="40" placeholder="例如：第十三下鐘聲"></label>
            ${custom}
          </div>
        </section>
        ${state.boardError ? `<div class="error-box" data-testid="error">${esc(state.boardError)}</div>` : ''}
      </main>
      <div class="x-cta"><button type="button" class="x-btn primary" data-action="submit-thread" data-testid="submit-thread">用這個世界開始</button></div>
    </div>`;
}

function threadPage() {
  const v = state.view;
  if (!v) {
    return `<div class="app-shell thread-shell"><header class="topbar"><button type="button" data-action="back">返回</button><h1 class="brand">命運接龍</h1></header><main class="loading-page">正在翻開劇本……</main></div>`;
  }
  const turns = (v.turns || []).map(renderTurn).join('');
  const scene = `<section class="thread-head x-cover" style="background-image:url('./art/${artForWorld(v.world)}.webp')">
    <h1>${esc(v.title)}</h1>
    <p class="x-meta"><span>${esc(v.worldName)}</span><span>${esc(v.state?.location || '未知地點')}</span><span>${esc(v.state?.time || '時間未定')}</span></p>
    <p class="x-meta"><span>玩家 ${num(v.players)}</span><span>圍觀 ${num(v.watching)}</span><span>每分鐘還能送 ${num(v.limits?.minute)} 次</span></p>
  </section>`;
  const left = `<aside class="x-side x-only-wide">${scene}${joinCard(v)}${questCard(v)}</aside>`;
  const mobileContext = `<div class="x-only-narrow">${scene}${joinCard(v)}${questCard(v)}</div>`;
  const story = `<div class="x-story">${mobileContext}<main class="story-flow">${turns || '<div class="turn"><div class="narrative">劇本還在等第一行字。</div></div>'}</main></div>`;
  const right = `<aside class="x-side x-menu-side x-only-wide">${menuPanel(false)}</aside>`;
  const mobileMenu = state.menuOpen
    ? `<div class="x-scrim x-only-narrow" data-action="close-menu" aria-hidden="true"></div>${menuPanel(true)}`
    : '';
  return `
    <div class="app-shell thread-shell x x-play">
      <header class="x-top">
        <button type="button" class="x-btn quiet icon" data-action="back" aria-label="回招募板">${xIco('back')}</button>
        <div class="x-top-title">${esc(v.title)}<small>${esc(v.state?.location || '未知地點')}・${esc(v.state?.time || '時間未定')}</small></div>
        <button type="button" class="x-btn quiet x-only-wide" data-action="help" data-testid="help">怎麼玩</button>
        <button type="button" class="x-btn quiet" data-action="share" data-testid="invite">邀請朋友</button>
        <button type="button" class="x-btn quiet x-only-narrow" data-action="toggle-menu" data-testid="menu" aria-haspopup="dialog" aria-expanded="${state.menuOpen ? 'true' : 'false'}">選單</button>
      </header>
      ${state.notice ? `<div class="notice-strip">${esc(state.notice)}</div>` : ''}
      <div class="x-cols">
        ${left}
        <main class="x-main">${story}${v.status === 'ended' ? epiloguePanel(v) : composer(v)}</main>
        ${right}
      </div>
      ${mobileMenu}
    </div>`;
}

function menuPanel(close) {
  const tabs = [
    ['character', '角色', 'open-character'],
    ['align', '陣營', 'open-align'],
    ['world', state.view?.mine?.owner && state.view?.status !== 'ended' ? '世界／結團' : '世界', 'open-world'],
    ['shop', '商店', 'open-shop']
  ];
  const active = tabs.find(([key]) => key === state.menuTab) ? state.menuTab : 'character';
  const content = active === 'character' ? characterPanel()
    : active === 'align' ? alignPanel()
      : active === 'world' ? worldPanel() : shopPanel();
  return `<aside class="x-paper x-sheet drawer${close ? ' x-menu-mobile' : ''}" aria-label="選單" role="${close ? 'dialog' : 'complementary'}"${close ? ' aria-modal="true"' : ''} data-testid="menu-panel">
    ${close ? `<div class="x-sheet-head"><h2>選單</h2><button type="button" class="x-fold" data-action="close-menu" aria-label="關閉選單" style="color:var(--ink)">${xIco('close')}</button></div>` : ''}
    <div class="x-tabs" role="tablist" aria-label="遊戲選單">${tabs.map(([key, label, action]) => `<button type="button" class="x-tab${active === key ? ' on' : ''}" id="menu-tab-${key}" role="tab" data-action="${action}" data-testid="${action}" aria-selected="${active === key}" aria-controls="menu-panel-content" tabindex="${active === key ? '0' : '-1'}">${label}</button>`).join('')}</div>
    <div class="x-sheet-body" id="menu-panel-content" role="tabpanel" aria-labelledby="menu-tab-${active}">${content}</div>
    <div class="x-sheet-foot"><button type="button" class="x-btn" data-action="help" data-testid="help" style="width:100%">怎麼玩</button></div>
  </aside>`;
}

function joinCard(v) {
  if (mineChar() || v.status === 'ended') return '';
  const log = (v.state?.log || []).slice(-3).reverse().map((x) => `<li><strong>${esc(x.by || '旅人')}</strong>：${esc(x.text)}</li>`).join('');
  return `
    <section class="join-card" data-testid="join-card">
      <button type="button" data-action="create-character" data-testid="join-thread">加入這一團</button>
      <div class="join-copy">
        <h2>新朋友，先看最近前情</h2>
        ${log ? `<ul>${log}</ul>` : '<p>故事才剛開始，現在加入正好。</p>'}
      </div>
    </section>`;
}

function questCard(v) {
  const q = v.quest;
  if (!q) return '';
  const key = q.status === 'done' ? 'done' : q.status === 'declined' ? 'declined' : 'open';
  const status = { open: '進行中', declined: '你們沒接下', done: '已完成' }[key];
  const stampClass = { open: '', declined: 'off', done: 'good' }[key];
  const currency = currentWorld()?.currency || '金幣';
  const whoNote = key === 'open' ? '委託人・來求你們幫忙' : '委託人';
  return `<article class="quest-card x-paper x-quest ${key}" data-testid="quest-card">
    <div class="x-quest-art"><img src="./art/quest.webp" alt="提燈的村民站在旅店門口求助"><b class="x-stamp ${stampClass}">${esc(status)}</b><p class="x-quest-who">${esc(q.giver)}<small>${whoNote}</small></p></div>
    <dl class="x-ask"><dt>要做的事</dt><dd>${esc(q.goal)}</dd></dl>
    <dl class="x-terms"><div><dt>期限</dt><dd>${esc(q.deadline)}</dd></div><div><dt>報酬</dt><dd>每人 ${num(q.reward)} ${esc(currency)}</dd></div><div class="else"><dt>不管的話</dt><dd>${esc(q.consequence)}</dd></div></dl>
  </article>`;
}

function renderTurn(t) {
  const cls = t.type === 'world' ? ' world-turn' : '';
  const failed = t.status === 'failed' ? ' failed-turn' : '';
  const who = t.type === 'opening' ? '開場' : t.type === 'system' ? '系統' : esc(t.by || '旅人');
  const typeName = t.step ? '指定行動' : { world: '世界指令', action: '角色行動', quest: '求助', ending: '收尾' }[t.type] || '';
  const original = t.text && ['action', 'world', 'quest'].includes(t.type) ? `<div class="turn-text">${esc(t.text)}</div>` : '';
  const waiting = t.type === 'quest'
    ? '<div class="status-line">有人正趕來求助……</div>'
    : t.type === 'ending'
      ? '<div class="status-line">說書人正在寫收尾……</div>'
      : '';
  const status = waiting && (t.status === 'judging' || t.status === 'narrating') ? waiting : t.status === 'judging' ? '<div class="status-line">判定中，骰子正在桌上轉……</div>' : t.status === 'narrating' ? '<div class="status-line">結果已定，說書人正在落筆……</div>' : '';
  const failure = t.status === 'failed' ? `<div class="failed-note">這回合沒有跑完，數值沒有改變。</div><button type="button" data-action="resend" data-type="${esc(t.type)}" data-text="${esc(t.text)}" data-step="${t.step ? 'true' : 'false'}">再送一次</button>` : '';
  const narrative = t.narrative ? `<div class="narrative">${esc(t.narrative)}</div>` : '';
  const rolls = (t.rolls || []).map((r, i) => renderRoll(r, t, i)).join('');
  const verdict = t.verdict ? `<div><span class="verdict-badge verdict-${esc(t.verdict.result)}" data-testid="verdict">${esc(verdictText(t.verdict.result))}</span><div class="verdict-reason">${esc(t.verdict.reason)}</div></div>` : '';
  const notices = (t.notices || []).map((n) => `<div class="notice${n.kind === 'align' ? ' notice-align' : ''}"${n.kind === 'align' ? ' data-testid="notice-align"' : ''}>${esc(String(n.text ?? '').replace(/(\d+)\s*點靈感/g, '$1 次重擲機會'))}</div>`).join('');
  return `
    <article class="turn${cls}${failed}">
      <div class="turn-by"><strong>${who}</strong>${t.type === 'action' && pcName(t) ? `<span>${esc(pcName(t))}</span>` : ''}${typeName ? `<span>${typeName}</span>` : ''}<span>${esc(fmtTime(t.at))}</span></div>
      ${original}${status}${failure}${rolls}${verdict}${narrative}${notices ? `<div class="notice-list">${notices}</div>` : ''}
    </article>`;
}

function renderRoll(r, turn = null, index = 0) {
  const coc = r.die === 'd100';
  const used = num(r.used);
  const bonus = num(r.bonus);
  const total = num(r.total, used + bonus);
  const hasDc = r.dc !== undefined && r.dc !== null && r.dc !== '';
  const dc = num(r.dc);
  const attack = r.kind === 'attack';
  const isPlayer = (state.view?.characters || []).some((c) => c.name === r.actor);
  const critHit = coc ? used === 1 : r.crit === 'hit';
  const critMiss = coc ? (used === 100 || (hasDc && dc < 50 && used >= 96)) : r.crit === 'miss';
  let goodForPlayers = !!r.success;
  let resultText = r.success ? '成功' : '失敗';
  if (attack) {
    if (isPlayer) {
      resultText = r.success ? '打中了' : '沒打中';
      goodForPlayers = !!r.success;
    } else {
      resultText = r.success ? '你們被打中' : '躲過了';
      goodForPlayers = !r.success;
    }
  } else {
    resultText = critHit ? '大成功' : critMiss ? '大失敗' : r.success ? '成功' : '失敗';
  }
  const tone = attack
    ? goodForPlayers ? 'green' : 'red'
    : critHit ? 'gold' : critMiss ? 'dark' : goodForPlayers ? 'green' : 'red';
  let dice = '';
  if (coc) {
    const tens = Math.floor((used % 100) / 10);
    dice = D10(`${tens}0`, tone) + D10(used % 10, tone);
  } else {
    const values = (r.dice || []).length ? r.dice : [used];
    let usedIndex = values.findIndex((d) => num(d) === used);
    if (usedIndex < 0) usedIndex = 0;
    dice = values.map((d, i) => D20(num(d), tone, i === usedIndex ? '' : 'spare')).join('');
  }
  const signedBonus = `${bonus >= 0 ? '+' : ''}${bonus}`;
  const two = (n) => coc ? String(n).padStart(2, '0') : n;
  let eq = '';
  if (coc) {
    eq = `<div class="tot"><small>擲出</small><b>${two(used)}</b></div>${hasDc ? `<em>${used <= dc ? '≤' : '＞'}</em><div class="goal"><small>門檻</small><b>${dc}</b></div>` : ''}`;
  } else {
    eq = `<div><small>擲出</small><b>${used}</b></div><em>＋</em><div><small>加值</small><b>${signedBonus}</b></div><em>＝</em><div class="tot"><small>總和</small><b>${total}</b></div>${hasDc ? `<em>${total >= dc ? '≥' : '＜'}</em><div class="goal"><small>門檻</small><b>${dc}</b></div>` : ''}`;
  }
  let track = '';
  let ends = '';
  if (hasDc) {
    const max = coc ? 100 : Math.max(20 + bonus, dc + 2);
    const at = (v) => `${Math.max(0, Math.min(100, (num(v) - 1) / Math.max(1, max - 1) * 100)).toFixed(1)}%`;
    track = `<div class="x-track" style="--from:0%"><i class="ok" style="${coc ? `left:0;width:${at(dc)}` : `left:${at(dc)};right:0`}"></i><i class="gate" data-t="門檻 ${dc}" style="left:${at(dc)}"></i><i class="pin" style="left:${at(coc ? used : total)}"></i></div>`;
    ends = `<div class="x-ends"><span>${coc ? '1 最好' : '低'}</span><span>${coc ? '100 最差' : '高'}</span></div>`;
  }
  const sentence = hasDc
    ? coc
      ? `擲出 ${two(used)}；門檻是 ${dc}，越低越好。`
      : `擲出 ${used}，加上 ${signedBonus}，總和 ${total}；門檻是 ${dc}。`
    : coc
      ? `擲出 ${two(used)}。`
      : `擲出 ${used}，加上 ${signedBonus}，總和 ${total}。`;
  const adv = r.adv === 'adv' ? '優勢：擲兩次取較好的' : r.adv === 'dis' ? '劣勢：擲兩次取較差的' : '';
  const parts = (r.parts || []).map((part) => {
    const value = num(part.value);
    const sign = coc ? '' : value >= 0 ? '+' : '';
    return `${String(part.name ?? '').replace(/配點/g, '技能加值')} ${sign}${value}`;
  }).filter((x) => x.trim()).join(coc ? ' ＋ ' : '、');
  const extra = attack ? '' : critHit
    ? (coc ? '擲出 1，一定成功。' : '自然 20，一定成功。')
    : critMiss
      ? (coc ? '擲出 96 以上，一定失敗。' : '自然 1，一定失敗。')
      : '';
  const lines = [sentence];
  if (r.reason) lines.push(String(r.reason));
  if (r.damage) lines.push(`傷害 ${num(r.damage)}`);
  if (r.inspired) lines.push('用掉 1 次重擲機會，已重擲');
  const harder = coc && r.level === 'hard' ? '這次比較難，合計只取一半' : coc && r.level === 'extreme' ? '這次極難，合計只取五分之一' : '';
  const small = [extra, parts ? `${coc ? '門檻' : '加值'}：${parts}${harder ? `；${harder}` : ''}` : '', adv].filter(Boolean);
  const play = turn && activeRollPlayKeys?.has(`${turn.id}:${index}`) ? ' play' : '';
  const label = `${resultText}${r.pushed ? '，推骰' : ''}`;
  const head = [r.actor, r.label].filter((x) => x !== undefined && x !== null && String(x) !== '').map((x) => esc(x)).join('・');
  return `<section class="roll x-roll ${goodForPlayers ? 'win' : 'lose'} ${!attack && critHit ? 'crit' : ''} ${!attack && critMiss ? 'fumble' : ''}${play}" data-testid="roll" aria-label="擲骰結果：${esc(label)}">
    ${!attack && critMiss ? '<svg class="x-crack" viewBox="0 0 360 320" preserveAspectRatio="none" aria-hidden="true"><path pathLength="100" d="M112 214l-40 22 6 26-50 18-28 40"/><path pathLength="100" d="M246 150l34-34 16 14 34-46 30-10"/><path pathLength="100" d="M248 226l36 18-4 22 44 22 36 6"/></svg>' : ''}
    <div class="x-roll-head"><strong>${head || '擲骰'}${r.pushed ? ' <span class="push-badge">推骰</span>' : ''}</strong><span>${coc ? '百分骰，越低越好' : 'd20，越高越好'}${adv ? `・${esc(adv)}` : ''}</span></div>
    <div class="x-dice">${dice}<b class="x-verdict">${esc(resultText)}</b></div>
    <div class="x-sum">${eq}</div>
    ${track}
    ${ends}
    <p class="x-roll-why">${lines.map((x) => esc(x)).join('<br>')}${small.length ? `<small>${small.map((x) => esc(x)).join('<br>')}</small>` : ''}</p></section>`;
}

function dock() {
  return `
    <nav class="dock" aria-label="角色與世界面板">
      <button type="button" data-action="open-character" data-testid="open-character">角色</button>
      <button type="button" data-action="open-align" data-testid="open-align">陣營</button>
      <button type="button" data-action="open-world">${state.view?.mine?.owner && state.view?.status !== 'ended' && !state.view?.state?.combat ? '<span class="nb">世界／</span><wbr><span class="nb">結團</span>' : '世界'}</button>
      <button type="button" data-action="open-shop">商店</button>
    </nav>`;
}

function pcName(t) {
  return state.view?.characters?.find((c) => c.id === t.characterId)?.name || '';
}

function helpers(v, ch) {
  const actions = [];
  let status = '';
  const combat = v?.state?.combat;
  if (combat) {
    const current = combat.order?.[combat.idx];
    const foes = (combat.foes || []).filter((f) => f.hp > 0).map((f) => `${esc(f.name)} ${num(f.hp)}/${num(f.maxHp)}`).join('、');
    const mine = ch ? `<span class="my-hp${num(ch.maxHp) > 0 && num(ch.hp) <= num(ch.maxHp) / 3 ? ' low' : ''}" data-testid="my-hp">你 ${num(ch.hp)}/${num(ch.maxHp)}</span>` : '';
    status = `<div class="fight-line"><strong>第 ${num(combat.round)} 輪，輪到${esc(current?.name || '下一位')}</strong>${mine}<span>${foes}</span></div>`;
    if (current?.side === 'pc') {
      if (current.id === ch?.id) {
        actions.push({ priority: 1, html: '<button type="button" class="x-now plain" data-action="quick" data-op="skip">讓出這回合</button>' });
      } else {
        const remaining = skipRemainingMs(combat.waitingSince);
        actions.push({ priority: 1, html: `<button type="button" class="x-now plain" data-action="quick" data-op="skip" data-waiting-since="${esc(combat.waitingSince ?? '')}" data-name="${esc(current.name || '隊友')}"${remaining > 0 ? ' disabled' : ''}>${esc(skipLabel(current.name || '隊友', remaining))}</button>` });
      }
    }
  }
  if (ch?.status === 'down' && state.mode === 'action') {
    actions.push({ priority: 0, html: '<button type="button" class="x-now go" data-action="quick" data-op="death">擲骰撐住</button>' });
  } else if (ch?.status === 'alive' && state.mode === 'action') {
    (v?.characters || []).filter((x) => x.status === 'down' && x.id !== ch.id).forEach((x) => {
      actions.push({ priority: 2, html: `<button type="button" class="x-now go" data-action="quick" data-op="aid" data-target="${esc(x.id)}">救援 ${esc(x.name)}</button>` });
    });
    if (v?.push) actions.push({ priority: 3, html: `<button type="button" class="x-now go push-button" data-action="push" data-testid="push" title="再失敗會受傷" ${state.sending ? 'disabled' : ''}>再拚一次：再試〈${esc(v.push.skill)}〉，再失敗會受傷</button>` });
    const quest = v?.quest;
    if (quest?.status === 'open' && typeof quest.step === 'string' && quest.step) {
      actions.push({ priority: 4, html: `<button type="button" class="x-now go quest-step" data-action="quest-step" data-testid="quest-step" ${state.sending ? 'disabled' : ''}>直接去做：${esc(quest.step)}</button>` });
    }
  }
  actions.sort((a, b) => a.priority - b.priority);
  return { status: status ? `<div class="helpers x-status">${status}</div>` : '', actions };
}

function composer(v) {
  const ch = mineChar();
  const collapsed = !!state.composerCollapsed;
  const actionNeedsChar = state.mode === 'action' && !ch;
  const down = ch && ch.status === 'down';
  const draft = state.drafts[state.mode] || '';
  const hook = [...(v.state?.hooks || [])].reverse().find((h) => h && !h.done && h.text);
  const q = v.quest;
  let goal = '';
  if (q) {
    const text = q.status === 'declined'
      ? `沒接下委託：${q.goal || ''}`
      : q.status === 'done'
        ? `委託完成：${q.goal || ''}`
        : `任務 ${num(q.stage)}/${num(q.total)}：${q.stageGoal || ''}`;
    const split = text.indexOf('：');
    goal = `<div class="x-goal"><button type="button" class="x-goal-b quest-goal" data-testid="goal" data-action="quest-goal" title="${esc(text)}"><b>${esc(split > 0 ? text.slice(0, split) : '任務')}</b><span>${esc(split > 0 ? text.slice(split + 1).trim() : text)}</span></button><button type="button" class="x-fold composer-toggle" data-action="toggle-composer" data-testid="composer-toggle" aria-label="${collapsed ? '展開' : '收合'}建議行動" aria-expanded="${collapsed ? 'false' : 'true'}">${xIco(collapsed ? 'up' : 'down')}</button></div>`;
  } else if (hook) {
    goal = `<div class="x-goal"><div class="x-goal-b" data-testid="goal" title="${esc(hook.text)}"><b>目標</b><span>${esc(hook.text)}</span></div><button type="button" class="x-fold composer-toggle" data-action="toggle-composer" data-testid="composer-toggle" aria-label="${collapsed ? '展開' : '收合'}建議行動" aria-expanded="${collapsed ? 'false' : 'true'}">${xIco(collapsed ? 'up' : 'down')}</button></div>`;
  }
  const canAct = state.mode === 'action' && ch && ch.status === 'alive' && !actionNeedsChar && !down;
  const available = state.mode === 'action' ? helpers(v, ch).actions : [];
  const now = available.shift();
  const suggestions = [
    ...available.map((item) => item.html.replace('class="x-now', 'class="x-suggestion')),
    ...(canAct ? (v.state?.next || []).filter(Boolean).map((text, i) => `<button type="button" class="x-suggestion" data-action="suggest" data-index="${i}" data-testid="suggest">${esc(text)}</button>`) : [])
  ].slice(0, 3).join('');
  const inputRow = (placeholder) => `<div class="input-row"><textarea data-testid="turn-input" rows="1" maxlength="300" placeholder="${esc(placeholder)}" aria-label="回合輸入">${esc(draft)}</textarea><button type="button" class="x-btn primary x-send" data-action="send" data-testid="send" ${state.sending ? 'disabled' : ''}>送出</button></div>`;
  let body = '';
  if (actionNeedsChar) {
    body = '<button type="button" class="x-btn primary x-join" data-action="create-character" data-testid="create-character">加入這一團</button>';
  } else if (down && state.mode === 'action') {
    const lastStandInput = v.lastStand === true ? inputRow('倒在地上，你還想做什麼？例如：求他放過我') : '';
    body = lastStandInput || '<p class="x-down-note">倒下了；擲骰撐住，3 次成功就活下來，3 次失敗就會死。</p>';
  } else {
    body = inputRow(state.mode === 'action' ? '寫你的角色想做什麼，AI 會擲骰接著說' : '寫你提議的世界變化，AI 可能接受或讓意外成真');
  }
  const inspire = state.mode === 'action' && num(ch?.inspiration) > 0
    ? `<label class="inspire"><input type="checkbox" data-inspire ${state.inspire ? 'checked' : ''}>失敗時自動重擲一次（剩 ${num(ch.inspiration)} 次機會）</label>`
    : '';
  const modeMenu = state.modeMenuOpen ? `<div class="x-paper x-pop" role="menu" aria-label="輸入模式">
    <button type="button" class="${state.mode === 'action' ? 'on' : ''}" role="menuitemradio" aria-checked="${state.mode === 'action'}" data-action="mode-action" data-testid="mode-action"><strong>角色行動</strong>你的角色要做的事，會擲骰。</button>
    <button type="button" class="${state.mode === 'world' ? 'on' : ''}" role="menuitemradio" aria-checked="${state.mode === 'world'}" data-action="mode-world" data-testid="mode-world"><strong>世界指令</strong>直接改變世界，主持人判斷接不接受。</button>${inspire}
  </div>` : '';
  const status = helpers(v, ch).status;
  const foldButton = `<button type="button" class="x-fold composer-toggle" data-action="toggle-composer" data-testid="composer-toggle" aria-label="${collapsed ? '展開' : '收合'}建議行動" aria-expanded="${collapsed ? 'false' : 'true'}">${xIco(collapsed ? 'up' : 'down')}</button>`;
  const taskRow = v.state?.combat
    ? status.replace('</div></div>', `${foldButton}</div></div>`)
    : !actionNeedsChar && !down ? goal : '';
  const modeToggle = `<button type="button" class="x-mode${state.mode === 'action' && state.inspire ? ' has' : ''}" data-action="toggle-mode-menu" data-testid="mode-toggle" aria-haspopup="menu" aria-expanded="${state.modeMenuOpen ? 'true' : 'false'}" aria-label="${state.mode === 'action' ? '角色行動' : '世界指令'}，切換輸入模式"><span>${state.mode === 'action' ? '角色<br>行動' : '世界<br>指令'}</span></button>`;
  return `
    <footer class="composer play-composer${v.state?.combat ? ' combat-mode' : ''}${collapsed ? ' collapsed' : ''}">
      <div class="composer-inner">
        <div class="x-dock">
          <div class="x-dock-in">
            ${modeMenu}${taskRow}${now && !actionNeedsChar ? now.html : ''}
            ${!collapsed && suggestions ? `<div class="x-sug" aria-label="建議行動">${suggestions}</div>` : ''}
            ${!v.state?.combat && state.mode === 'action' && ch ? status : ''}
            ${state.error ? `<div class="error-box" data-testid="error">${esc(state.error)}</div>` : ''}
            <div class="x-input${state.mode === 'world' ? ' world' : ''}">${!(down && state.mode === 'action' && v.lastStand !== true) ? modeToggle : ''}${body}</div>
            ${!actionNeedsChar && draft ? `<p class="x-count">${draft.length} / 300</p>` : ''}
          </div>
        </div>
      </div>
    </footer>`;
}

function epiloguePanel(v) {
  const e = v.epilogue;
  const lines = (e?.lines || []).map((line) => `<p>${esc(line)}</p>`).join('');
  const meta = `${v.worldName || currentWorld()?.name || '文字冒險'}・${num(v.turns?.length ?? v.turns)} 回合・${num(v.players)} 位玩家`;
  return `
    <footer class="composer epilogue-composer">
      <div class="composer-inner">
        ${dock()}
        <section class="epilogue x-end" data-testid="epilogue">
          <b class="seal fin" aria-label="完">完</b>
          <div class="x-end-in">
            <p class="x-end-kicker">${esc(meta)}</p>
            <h1>${esc(e?.title || v.title || '故事落幕')}</h1>
            <div class="x-end-lines">${lines || '<p>這團已經結束，故事留在這頁。</p>'}</div>
            <div class="x-end-sign"><span class="seal">命</span><span>命運接龍・buffet.loc.cc/fate</span></div>
          </div>
        </section>
        <div class="x-end-act epilogue-actions">
          <button type="button" class="x-btn primary" data-action="share">邀請朋友來看</button>
          <button type="button" class="x-btn quiet" data-action="back">回招募板</button>
        </div>
      </div>
    </footer>`;
}

function drawer() {
  if (!state.panel) return '';
  const titles = { character: '角色卡', align: '陣營九宮格', world: '世界狀態', shop: '商店' };
  const content = state.panel === 'character' ? characterPanel() : state.panel === 'align' ? alignPanel() : state.panel === 'world' ? worldPanel() : shopPanel();
  return `
    <div class="scrim" data-action="close-panel"></div>
    <aside class="drawer" role="dialog" aria-modal="true">
      <div class="drawer-head"><h2>${titles[state.panel] || '面板'}</h2><button type="button" data-action="close-panel">關閉</button></div>
      ${state.error ? `<div class="paper-box drawer-error">${esc(state.error)}</div>` : ''}
      ${content}
    </aside>`;
}

function bar(now, max, good = false) {
  const pct = max > 0 ? Math.max(0, Math.min(100, Math.round(num(now) / num(max) * 100))) : 0;
  return `<div class="bar${good ? ' good' : ''}"><span style="width:${pct}%"></span></div>`;
}

function characterPanel() {
  const all = state.view?.characters || [];
  const ch = all.find((c) => c.id === state.viewChar) || mineChar() || all[0];
  const own = ch && ch.id === mineChar()?.id;
  const tabs = all.length > 1 ? `<div class="quick-row">${all.map((c) => `<button type="button" data-action="view-char" data-id="${esc(c.id)}" ${c.id === ch.id ? 'disabled' : ''}>${esc(c.name)}</button>`).join('')}</div>` : '';
  if (!ch) return `<div class="paper-box empty-note">你還沒有角色。</div><button type="button" data-action="create-character" data-testid="create-character">創角</button>`;
  const world = currentWorld();
  const attrTotal = Object.values(ch.attrs || {}).reduce((sum, value) => sum + num(value), 0);
  const attrs = Object.entries(ch.attrs || {}).map(([key, value]) => {
    const label = world?.attrs?.find((a) => a.key === key)?.name || key;
    return `<div class="attr-cell"><strong>${esc(label)}</strong><br>${num(value)}</div>`;
  }).join('');
  const skillNames = Object.entries(ch.skills || {}).map(([key, value]) => {
    const s = world?.skills?.find((x) => x.key === key);
    const shown = typeof value === 'number'
      ? world?.system === 'coc' ? Math.min(90, num(s?.base) + num(value)) : num(value)
      : '';
    return `${esc(s?.name || key)} ${shown}`;
  }).join('、');
  const slots = Array.from({ length: Math.max(0, num(ch.slots?.max)) }, (_, i) => `<span class="slot${i < num(ch.slots?.now) ? ' full' : ''}"></span>`).join('');
  const items = (ch.items || []).map((it) => `<div class="stat-line"><span>${esc(it.name)} × ${num(it.qty, 1)}</span><span${own ? '' : ' hidden'}><button type="button" data-action="quick" data-op="use" data-item="${esc(it.name)}">使用</button> <button type="button" data-action="quick" data-op="sell" data-item="${esc(it.name)}">賣出</button></span></div>`).join('');
  const combat = combatPanel();
  return `
    ${tabs}<section class="paper-box">
      <h3>${esc(ch.name)}</h3>
      <p>${esc(ch.race || '')}${ch.race ? '・' : ''}${esc(ch.job)}</p>
      <p>${esc(ch.background)}</p>
      <div class="stat-line"><span>陣營</span><strong>${esc(alignName(ch.align))}</strong></div>
      <div class="stat-line"><span>等級</span><strong>${num(ch.level)}</strong></div>
      <div class="stat-line"><span>XP</span><strong>${num(ch.xp)} / ${num(ch.xpNext)}</strong></div>${bar(ch.xp, ch.xpNext, true)}
      <div class="stat-line"><span>生命（HP）</span><strong>${num(ch.hp)} / ${num(ch.maxHp)}</strong></div>${bar(ch.hp, ch.maxHp)}
      ${ch.san !== null && ch.san !== undefined ? `<div class="stat-line"><span>理智（SAN）</span><strong>${num(ch.san)} / ${num(ch.maxSan)}</strong></div>${bar(ch.san, ch.maxSan, true)}` : ''}
      <div class="stat-line"><span>防禦（AC）</span><strong>${num(ch.ac)}</strong></div><p class="ac-note">防禦越高，越不容易被打中。</p>
      ${num(ch.slots?.max) > 0 ? `<div class="stat-line"><span>法術位</span><strong>${num(ch.slots?.now)} / ${num(ch.slots?.max)}</strong></div><div class="slot-grid">${slots}</div>` : ''}
    </section>
    ${combat}
    <section class="paper-box"><h3>屬性</h3><div class="attr-grid">${attrs}</div><p><strong>屬性合計：</strong>${attrTotal}</p><p><strong>技能：</strong>${skillNames || '無'}</p></section>
    <section class="paper-box"><h3>攻擊與裝備</h3><p>${esc(ch.attack?.name)}，命中 ${num(ch.attack?.bonus) >= 0 ? '+' : ''}${num(ch.attack?.bonus)}，傷害 ${esc(ch.attack?.damage)}</p><p>${esc(world?.currency || '金幣')} ${num(ch.gold)}・重擲機會 ${num(ch.inspiration)}</p>${items || '<p class="empty-note">背包空空。</p>'}</section>
    <section class="paper-box"><h3>狀態與特性</h3><p><strong>狀態：</strong>${(ch.conditions || []).map(esc).join('、') || '無'}</p><p><strong>特性：</strong>${(ch.features || []).map(esc).join('、') || '無'}</p><p><strong>生死：</strong>${{ alive: '活著', down: '倒地', dead: '死亡', insane: '永久瘋狂' }[ch.status] || ''}${ch.afterlife ? `（${esc(ch.afterlife)}）` : ''}</p></section>
    ${own ? '<div class="quick-row"><button type="button" data-action="quick" data-op="short">短休</button><button type="button" data-action="quick" data-op="long">長休</button></div>' : ''}`;
}

function combatPanel() {
  const c = state.view?.state?.combat;
  if (!c || state.view?.status === 'ended') return '';
  const order = (c.order || []).map((o, i) => `<div class="stat-line"><span>${i + 1}. ${esc(o.name)}${o.side === 'foe' ? '（敵）' : ''}</span><strong>${num(o.init)}</strong></div>`).join('');
  const foes = (c.foes || []).map((f) => `<div class="stat-line"><span>${esc(f.name)}</span><strong>${num(f.hp)} / ${num(f.maxHp)}</strong></div>${bar(f.hp, f.maxHp)}`).join('');
  return `<section class="paper-box combat-box"><h3>戰鬥：第 ${num(c.round)} 輪</h3><h4>先攻順序</h4>${order}<h4>敵人 HP</h4>${foes}</section>`;
}

function alignPanel() {
  const chars = state.view?.characters || [];
  const rows = [1, 0, -1];
  const cols = [1, 0, -1];
  const cells = [];
  for (const moral of rows) {
    for (const law of cols) {
      const here = chars.filter((c) => num(c.align?.law) === law && num(c.align?.moral) === moral);
      cells.push(`<div class="align-cell${here.length ? ' occupied' : ''}"><strong>${esc(alignName({ law, moral }))}</strong><span class="align-names">${here.map((c) => esc(c.name)).join('、')}</span></div>`);
    }
  }
  const log = (state.view?.alignLog || []).map((x) => `<div class="paper-box"><strong>${esc(x.name)}</strong>：${esc(x.from)} → ${esc(x.to)}<br><span>${esc(x.reason)}</span><br><small>${esc(fmtTime(x.at))}</small></div>`).join('');
  return `<div class="align-grid" data-testid="align-grid">${cells.join('')}</div><h3>變化軌跡</h3>${log || '<div class="paper-box empty-note">尚未有陣營變化。</div>'}`;
}

function worldPanel() {
  const s = state.view?.state || {};
  const npcs = (s.npcs || []).map((n) => `<div class="stat-line"><span>${esc(n.name)}</span><strong>${num(n.attitude)}</strong></div><p>${esc(n.note)}</p>`).join('');
  const factions = (s.factions || []).map((f) => `<div class="stat-line"><span>${esc(f.name)}</span><strong>${num(f.score) >= 0 ? '+' : ''}${num(f.score)}</strong></div>`).join('');
  const hooks = (s.hooks || []).map((h) => `<div class="stat-line"><span>${esc(h.text)}</span><strong class="hook-state">${h.done ? '已了' : '未了'}</strong></div>`).join('');
  const logItems = [...(s.log || [])].reverse().map((x) => `<div class="log-item"><div class="stat-line"><strong>${esc(x.by || '旅人')}</strong><small>${esc(fmtTime(x.at))}</small></div><p>${esc(x.text)}</p></div>`).join('');
  return `
    ${managePanel()}
    <section class="paper-box"><div class="stat-line"><span>地點</span><strong>${esc(s.location)}</strong></div><div class="stat-line"><span>時間</span><strong>${esc(s.time)}</strong></div></section>
    ${combatPanel()}
    <section class="paper-box"><h3>前情</h3>${logItems || '<p class="empty-note">還沒有前情。</p>'}</section>
    <section class="paper-box"><h3>人物</h3>${npcs || '<p class="empty-note">尚未出現重要人物。</p>'}</section>
    <section class="paper-box"><h3>陣營勢力</h3>${factions || '<p class="empty-note">尚無勢力消長。</p>'}</section>
    <section class="paper-box"><h3>線索</h3>${hooks || '<p class="empty-note">桌上還沒有伏筆。</p>'}</section>`;
}

function shopPanel() {
  const w = currentWorld();
  const shop = (w?.shop || []).map((it) => `<div class="paper-box"><div class="stat-line"><strong>${esc(it.name)}</strong><span>${num(it.price)} ${esc(w.currency || '金幣')}</span></div><p>${esc(it.desc)}</p><button type="button" data-action="quick" data-op="buy" data-item="${esc(it.name)}">購買</button></div>`).join('');
  return shop || '<div class="paper-box empty-note">這個世界沒有商店清單。</div>';
}

function helpOverlay() {
  if (!state.help) return '';
  return `
    <div class="help-overlay">
      <article class="help-paper">
        <button type="button" data-action="close-help">關閉</button>
        <h1>怎麼玩</h1>
        <p>這是一個和朋友一起寫故事的網站。挑一桌加入，或自己開一桌；你寫角色想做什麼，AI 主持人接著說故事、擲骰子並算結果。行動範例：「我舉起油燈，檢查門縫裡的刮痕。」</p>
        <h2>開團</h2>
        <p>在首頁點開始，選一個世界就能開一桌。用團頁右上的「邀請朋友」，大家都能圍觀或加入。</p>
        <h2>創角</h2>
        <p>填角色名、職業，再用一句話寫背景。職業與背景只要一句話即可；總能力點數固定，系統會依規則配好，而且創角一次定案，送出後不能反覆重捏。</p>
        <h2>兩種輸入</h2>
        <p>「角色行動」是你的角色實際做一件事，可能擲骰、扣血、拿經驗或進入戰鬥。「世界指令」是向 AI 主持人提議世界怎麼變，可能被接受、部分接受、意外成真或拒絕，不會直接改你的角色數值。</p>
        <h2>看懂骰子</h2>
        <p>一般世界（D&D 式）：擲一顆二十面骰，加上加值，總和達到難度就成功。數字越高越好。</p>
        <p>克蘇魯世界（霧港來信）：擲百分骰，擲出的數字不超過技能值就成功。數字越低越好；只有戰鬥仍是越高越好。</p>
        <p>白話說：SAN（理智值，遇到恐怖場面會下降）、1d4+1（擲一顆四面骰再加 1）、技能加值（角色受過訓練後加上的數字）。</p>
        <p>熟練代表角色受過這件事的訓練，所以這類骰子會多加一點。</p>
        <p>優勢是同一件事擲兩次，挑比較好的那次用；劣勢則挑比較差的。</p>
        <p>靈感就是重擲機會：失敗時可以自動再擲一次。</p>
        <p>推骰是失敗後換個做法硬再試，成功機會多一次，但再失敗會付出代價。</p>
        <p>陣營是角色行事偏向守序或混亂、善良或邪惡的位置，會隨選擇慢慢移動。</p>
        <h2>陣營</h2>
        <p>角色放在守序到混亂、善良到邪惡的九宮格裡。行為會讓陣營慢慢移動，九宮格下面會留下每次變化的理由。</p>
        <h2>節流</h2>
        <p>為了讓故事產生得穩定，每位玩家每分鐘最多送 3 次行動或世界變化、每小時最多 40 次；創角也算在內。被限制時等倒數結束再送。</p>
        <h2>玩家代碼與還原</h2>
        <p>第一次進來會自動發給你一組玩家代碼，存在這台裝置上。換手機或清除資料後，在首頁輸入代碼就能還原身分。請自己收好，不要公開貼出。</p>
        <h2>隱私提醒</h2>
        <p>故事由第三方免費 AI 產生，你送出的行動、世界指令與角色描述會送到對方伺服器。不要填真實姓名、電話、地址、帳號、密碼，也不要填任何真實個資。</p>
      </article>
    </div>`;
}

function characterModal() {
  if (!state.creating) return '';
  const w = currentWorld();
  const selectedRace = state.charForm.race;
  const raceTrait = (w?.races || []).find((r) => r.name === selectedRace)?.trait || '';
  const races = [{ name: '', label: '由規則決定' }, ...(w?.races || []).map((r) => ({ ...r, label: r.name }))].map((r) => {
    const on = selectedRace === r.name;
    return `<button type="button" class="x-chip${on ? ' on' : ''}" data-action="select-race" data-value="${esc(r.name)}" aria-pressed="${on ? 'true' : 'false'}">${esc(r.label)}</button>`;
  }).join('');
  const archetypes = (w?.archetypes || []).map((a, i) => {
    const on = state.charForm.job === (a.job || '') && state.charForm.background === (a.background || '');
    return `<button type="button" class="archetype x-type${on ? ' on' : ''}" data-action="archetype" data-index="${i}" data-testid="archetype"><strong>${esc(a.job)}</strong><small>${esc(a.background)}</small></button>`;
  }).join('');
  const alignments = [];
  for (const moral of [1, 0, -1]) {
    for (const law of [1, 0, -1]) {
      const on = num(state.charForm.law) === law && num(state.charForm.moral) === moral;
      alignments.push(`<button type="button" class="x-al${on ? ' on' : ''}" data-action="select-align" data-law="${law}" data-moral="${moral}" aria-pressed="${on ? 'true' : 'false'}">${esc(alignName({ law, moral }))}</button>`);
    }
  }
  const invalid = (name) => state.error && !String(state.charForm[name] || '').trim() ? ' aria-invalid="true"' : '';
  const worldName = state.view?.worldName || w?.name || '';
  return `
    <div class="x x-character-page">
      <header class="x-top">
        <button type="button" class="x-btn quiet icon" data-action="close-character" aria-label="返回故事">${xIco('back')}</button>
        <div class="x-top-title">加入這一團<small>${esc(state.view?.title || '')}${worldName ? `・${esc(worldName)}` : ''}</small></div>
      </header>
      <main class="x-page">
        <h1>你是誰？</h1>
        <div class="x-create">
          <section class="x-paper x-step">
            <h2>挑一個，直接用</h2>
            <div class="x-types">${archetypes || '<p class="empty-note">這個世界沒有預設職業，直接填右邊。</p>'}</div>
          </section>
          <section class="x-paper x-step x-form">
            <h2>再改成你的</h2>
            ${state.error ? `<p class="error" data-testid="error">${esc(state.error)}</p>` : ''}
            <p class="empty-note">${state.charSubmitting ? '正在創角，請稍候，不要重複送出。' : '職業與背景各一句話就夠。總能力固定，角色送出後一次定案。'}</p>
            <div class="x-two">
              <label>名字<input data-testid="char-name" data-char-field="name" value="${esc(state.charForm.name)}" maxlength="16" placeholder="同伴怎麼叫你？"${invalid('name')}></label>
              <label>職業<input data-testid="char-job" data-char-field="job" value="${esc(state.charForm.job)}" maxlength="30" placeholder="例如：聖騎士"${invalid('job')}></label>
            </div>
            <label>背景一句話<textarea data-testid="char-background" data-char-field="background" maxlength="120" placeholder="例如：失去教團後四處流浪"${invalid('background')}>${esc(state.charForm.background)}</textarea></label>
            <div class="lab">種族<div class="x-chips">${races}</div>${raceTrait ? `<small class="race-trait" data-testid="race-trait">${esc(raceTrait)}</small>` : ''}</div>
            <div class="lab">陣營<div class="x-al-grid" role="group" aria-label="陣營">${alignments.join('')}</div><small>你的行動會讓陣營慢慢改變，現在選個大概就好。</small></div>
          </section>
        </div>
      </main>
      <div class="x-cta">
        <button type="button" class="x-btn quiet" data-action="close-character">取消</button>
        <button type="button" class="x-btn primary" data-action="submit-character" data-testid="submit-character" ${state.charSubmitting ? 'disabled' : ''}>${state.charSubmitting ? '正在創角…' : '送出創角'}</button>
      </div>
    </div>`;
}

async function route() {
  clearTimeout(pollTimer);
  const m = location.hash.match(/^#\/t\/([^/?#]+)/);
  state.panel = null;
  state.menuOpen = false;
  state.modeMenuOpen = false;
  state.help = false;
  state.creating = false;
  state.showCreate = false;
  state.error = '';
  state.boardError = '';
  try {
    if (m) {
      const id = decodeURIComponent(m[1]);
      state.route = { name: 'thread', id };
      state.view = null;
      rememberRolls(null);
      render();
      await loadThread(id);
    } else {
      state.route = { name: 'board', id: null };
      state.view = null;
      rememberRolls(null);
      await loadBoard();
    }
  } catch (e) {
    if (state.route.name === 'thread') state.error = e.message;
    else state.boardError = e.message;
  }
  render();
  schedulePoll();
}

async function createThread() {
  const world = state.selectedWorld;
  const body = { world, open: true };
  if (state.threadForm.title.trim()) body.title = state.threadForm.title.trim();
  if (world === 'custom') {
    body.custom = {
      name: state.threadForm.customName.trim(),
      tone: state.threadForm.customTone.trim(),
      lore: state.threadForm.customLore.trim(),
      opening: state.threadForm.customOpening.trim()
    };
  }
  state.boardError = '';
  try {
    const data = await api('/api/threads', { method: 'POST', body });
    state.view = data.thread;
    rememberRolls(data.thread);
    location.hash = `#/t/${encodeURIComponent(data.thread.id)}`;
    if (!location.hash.includes(data.thread.id)) render();
  } catch (e) {
    state.boardError = e.message;
    render();
  }
}

async function submitCharacter() {
  if (!state.view?.id || state.charSubmitting) return;
  const body = {
    name: state.charForm.name.trim(),
    job: state.charForm.job.trim(),
    background: state.charForm.background.trim(),
    align: { law: num(state.charForm.law), moral: num(state.charForm.moral) }
  };
  if (state.charForm.race) body.race = state.charForm.race;
  if (!body.name || !body.job || !body.background) {
    state.error = '角色名、職業與背景都要填。';
    render();
    return;
  }
  state.error = '';
  state.charSubmitting = true;
  render();
  try {
    const data = await api(`/api/threads/${encodeURIComponent(state.view.id)}/characters`, { method: 'POST', body });
    state.view = data.thread;
    rememberRolls(data.thread);
    state.creating = false;
  } catch (e) {
    state.error = e.message;
  } finally {
    state.charSubmitting = false;
    render();
    schedulePoll();
  }
}

async function sendTurn(textOverride = null, typeOverride = null, push = false, questStep = false) {
  if (!state.view?.id) return;
  const type = push ? 'action' : typeOverride || state.mode;
  const text = (textOverride ?? state.drafts[type] ?? '').trim();
  if (!text) {
    state.error = push ? '先寫下你要換什麼做法，再按推骰。' : '請先寫一點內容再送出。';
    render();
    return;
  }
  state.sending = true;
  state.follow = true;
  state.error = '';
  render();
  try {
    const body = { type, text: text.slice(0, 300) };
    if (push) body.push = true;
    if (questStep) body.step = true;
    if (!push && type === 'action' && state.inspire && mineChar()?.status !== 'down') body.inspire = true;
    const data = await api(`/api/threads/${encodeURIComponent(state.view.id)}/turns`, {
      method: 'POST',
      body
    });
    state.view = data.thread;
    rememberRolls(data.thread);
    if (!textOverride) state.drafts[type] = '';
    if (!push) state.inspire = false;
  } catch (e) {
    state.error = e.info?.wait ? `${e.message}` : e.message;
  } finally {
    state.sending = false;
    render();
    schedulePoll();
  }
}

async function manage(op) {
  if (!state.view?.id) return;
  if (op === 'delete' && !confirm('刪除後整團的故事與角色都會消失，無法復原。確定刪除？')) return;
  if (op === 'end' && !confirm('結團後大家只能閱讀，不能再送出回合。確定結團？')) return;
  state.error = '';
  try {
    const data = await api(`/api/threads/${encodeURIComponent(state.view.id)}/manage`, { method: 'POST', body: { op } });
    if (data.deleted) { state.panel = ''; location.hash = ''; return; }
    state.view = data.thread;
    rememberRolls(data.thread);
  } catch (e) {
    state.error = e.message;
  }
  render();
  schedulePoll();
}

function managePanel() {
  const v = state.view;
  if (!v?.mine?.owner) return '';
  const b = (op, label) => `<button type="button" data-action="manage" data-op="${op}" data-testid="manage-${op}">${label}</button>`;
  const questPending = (v.turns || []).some((t) => t.type === 'quest' && (t.status === 'judging' || t.status === 'narrating'));
  const questButton = v.status !== 'ended' && !v.quest && !questPending ? b('quest', '請人上門求助') : '';
  return `<section class="paper-box"><h3>團主管理</h3><p>圍觀亂入目前${v.open ? '開放：沒有角色的人也能下世界指令。' : '關閉：只有創角的人能下世界指令。'}</p><div class="quick-row">${v.status === 'ended' ? '' : b(v.open ? 'close' : 'open', v.open ? '關閉圍觀亂入' : '開放圍觀亂入') + b('end', '結團')}${questButton}${b('delete', '刪團')}</div></section>`;
}

async function quick(op, item = '', target = '') {
  if (!state.view?.id) return;
  const body = { op };
  if (item) body.item = item;
  if (target) body.target = target;
  state.error = '';
  try {
    const data = await api(`/api/threads/${encodeURIComponent(state.view.id)}/quick`, { method: 'POST', body });
    state.view = data.thread;
    rememberRolls(data.thread);
  } catch (e) {
    state.error = e.message;
  }
  render();
  schedulePoll();
}

async function likeThread(id) {
  try {
    const data = await api(`/api/threads/${encodeURIComponent(id)}/like`, { method: 'POST', body: {} });
    const card = state.cards.find((c) => c.id === id);
    if (card) {
      card.likes = data.likes;
      card.liked = data.liked;
    }
    if (state.view?.id === id) {
      state.view.likes = data.likes;
      state.view.liked = data.liked;
    }
    render();
  } catch (e) {
    state.boardError = e.message;
    render();
  }
}

async function renamePlayer() {
  const name = String(state.nickname ?? '').trim();
  if (!name) return;
  try {
    const data = await api('/api/player/name', { method: 'POST', body: { name } });
    state.player = data.player;
    state.nickname = data.player.name;
    state.notice = `之後大家會看到你叫「${data.player.name}」。`;
    state.boardError = '';
  } catch (e) {
    state.boardError = e.message;
  }
  render();
}

async function restorePlayer() {
  const code = state.restoreCode.trim();
  if (!code) {
    state.boardError = '請輸入要還原的玩家代碼。';
    render();
    return;
  }
  try {
    const data = await api('/api/player', { method: 'POST', body: { code } });
    state.player = data.player;
    state.code = data.player.code;
    localStorage.setItem('fate:code', state.code);
    state.restoreCode = '';
    state.notice = '玩家身分已還原。';
    await route();
  } catch (e) {
    state.boardError = e.message;
    render();
  }
}

async function copyShare() {
  const v = state.view;
  if (!v?.id) return;
  const url = `${location.origin}${location.pathname}#/t/${encodeURIComponent(v.id)}`;
  const title = `命運接龍：${v.title || '文字冒險'}`;
  const goal = v.quest?.goal ? `目前委託：${v.quest.goal}` : '';
  const text = `一起來玩「${v.title || '這一團'}」！AI 主持、免註冊，朋友也能加入的文字冒險。${goal}`;
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text, url });
      return;
    } catch (e) {
      if (e?.name === 'AbortError') return;
    }
  }
  const copyText = `${text}\n${url}`;
  try {
    await navigator.clipboard.writeText(copyText);
    state.notice = '已複製邀請文案與網址。';
  } catch {
    state.notice = copyText;
  }
  render();
}

function handleAction(el, ev) {
  const a = el.dataset.action;
  if (a === 'help') { state.help = true; render(); }
  else if (a === 'close-help') { state.help = false; render(); }
  else if (a === 'toggle-menu') {
    state.menuOpen = !state.menuOpen;
    state.modeMenuOpen = false;
    render();
    if (state.menuOpen) requestAnimationFrame(() => app.querySelector('.x-menu-mobile')?.querySelector(`#menu-tab-${state.menuTab}`)?.focus());
    else requestAnimationFrame(() => app.querySelector('[data-testid="menu"]')?.focus());
  }
  else if (a === 'close-menu') {
    state.menuOpen = false;
    render();
    requestAnimationFrame(() => app.querySelector('[data-testid="menu"]')?.focus());
  }
  else if (a === 'toggle-mode-menu') {
    state.modeMenuOpen = !state.modeMenuOpen;
    state.menuOpen = false;
    render();
    if (state.modeMenuOpen) requestAnimationFrame(() => app.querySelector(`[data-testid="mode-${state.mode}"]`)?.focus());
    else requestAnimationFrame(() => app.querySelector('[data-testid="mode-toggle"]')?.focus());
  }
  else if (a === 'create-thread') {
    state.showCreate = true;
    render();
    requestAnimationFrame(() => app.querySelector('.create-panel')?.scrollIntoView({ block: 'start' }));
  }
  else if (a === 'browse-board') app.querySelector('#board')?.scrollIntoView({ block: 'start' });
  else if (a === 'cancel-create') { state.showCreate = false; render(); }
  else if (a === 'select-world') { state.selectedWorld = el.dataset.key || 'dnd'; render(); }
  else if (a === 'submit-thread') return createThread();
  else if (a === 'open-thread') { location.hash = `#/t/${encodeURIComponent(el.dataset.id)}`; }
  else if (a === 'back') { location.hash = ''; }
  else if (a === 'share') return copyShare();
  else if (a === 'like') { ev.stopPropagation(); return likeThread(el.dataset.id); }
  else if (a === 'restore') return restorePlayer();
  else if (a === 'rename') return renamePlayer();
  else if (a === 'mode-action' || a === 'mode-world') {
    state.mode = a === 'mode-action' ? 'action' : 'world';
    state.menuOpen = false;
    state.modeMenuOpen = false;
    render();
    requestAnimationFrame(() => app.querySelector('[data-testid="mode-toggle"]')?.focus());
  }
  else if (a === 'create-character') {
    state.creating = true;
    state.panel = null;
    state.error = '';
    render();
  }
  else if (a === 'archetype') {
    const picked = currentWorld()?.archetypes?.[num(el.dataset.index, -1)];
    if (picked) {
      state.charForm.job = picked.job || '';
      state.charForm.background = picked.background || '';
    }
    render();
  }
  else if (a === 'select-race') { state.charForm.race = el.dataset.value || ''; render(); }
  else if (a === 'select-align') { state.charForm.law = el.dataset.law || '0'; state.charForm.moral = el.dataset.moral || '0'; render(); }
  else if (a === 'close-character') { state.creating = false; state.error = ''; render(); }
  else if (a === 'submit-character') return submitCharacter();
  else if (a === 'toggle-composer') {
    const input = app.querySelector('[data-testid="turn-input"]');
    const active = input && document.activeElement === input;
    const recent = turnInputBlur && Date.now() - turnInputBlur.at < 1200;
    const selection = active
      ? { start: input.selectionStart, end: input.selectionEnd }
      : recent ? { start: turnInputBlur.start, end: turnInputBlur.end } : null;
    const refocus = !!input && !!(active || recent);
    state.composerCollapsed = !state.composerCollapsed;
    render();
    if (refocus) requestAnimationFrame(() => {
      const next = app.querySelector('[data-testid="turn-input"]');
      if (!next) return;
      next.focus({ preventScroll: true });
      if (selection && typeof next.setSelectionRange === 'function') {
        next.setSelectionRange(Math.min(selection.start, next.value.length), Math.min(selection.end, next.value.length));
      }
    });
  }
  else if (a === 'send') return sendTurn();
  else if (a === 'push') return sendTurn(null, 'action', true);
  else if (a === 'quest-step') {
    const step = state.view?.quest?.step;
    if (typeof step === 'string' && step) return sendTurn(step, 'action', false, true);
  }
  else if (a === 'suggest') {
    const text = state.view?.state?.next?.[num(el.dataset.index, -1)];
    if (text) {
      state.drafts.action = text;
      render();
      const box = app.querySelector('[data-testid="turn-input"]');
      if (box) {
        box.focus({ preventScroll: true });
        box.setSelectionRange(box.value.length, box.value.length);
      }
    }
  }
  else if (a === 'resend') return sendTurn(el.dataset.text || '', el.dataset.type || state.mode, false, el.dataset.step === 'true' || el.dataset.step === true);
  else if (a === 'quest-goal') {
    const card = [...app.querySelectorAll('[data-testid="quest-card"]')].find((item) => item.getClientRects().length);
    card?.scrollIntoView({ block: 'start' });
  }
  else if (a === 'open-character' || a === 'open-align' || a === 'open-world' || a === 'open-shop') {
    state.menuTab = { 'open-character': 'character', 'open-align': 'align', 'open-world': 'world', 'open-shop': 'shop' }[a];
    state.menuOpen = true;
    state.modeMenuOpen = false;
    render();
    requestAnimationFrame(() => {
      const panel = window.matchMedia('(max-width: 1099px)').matches ? app.querySelector('.x-menu-mobile') : null;
      (panel || app).querySelector(`#menu-tab-${state.menuTab}`)?.focus();
    });
  }
  else if (a === 'close-panel') { state.panel = null; render(); }
  else if (a === 'view-char') { state.viewChar = el.dataset.id; render(); }
  else if (a === 'manage') return manage(el.dataset.op);
  else if (a === 'quick') return quick(el.dataset.op, el.dataset.item || '', el.dataset.target || '');
}

app.addEventListener('compositionstart', (ev) => {
  if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement) composing += 1;
}, true);

app.addEventListener('compositionend', (ev) => {
  if (!(ev.target instanceof HTMLInputElement) && !(ev.target instanceof HTMLTextAreaElement)) return;
  composing = Math.max(0, composing - 1);
  if (!composing && renderDeferred) setTimeout(render, 0);
}, true);

app.addEventListener('change', (ev) => {
  if (!ev.target.matches('[data-inspire]')) return;
  state.inspire = ev.target.checked;
  app.querySelector('[data-testid="mode-toggle"]')?.classList.toggle('has', state.inspire && state.mode === 'action');
});

app.addEventListener('click', (ev) => {
  if (state.modeMenuOpen && !ev.target.closest('.x-pop, [data-testid="mode-toggle"]')) {
    state.modeMenuOpen = false;
    if (!ev.target.closest('[data-action]')) {
      render();
      return;
    }
  }
  const el = ev.target.closest('[data-action]');
  if (!el || !app.contains(el)) return;
  ev.preventDefault();
  Promise.resolve(handleAction(el, ev)).catch((e) => {
    state.error = e.message || '操作失敗。';
    render();
  });
});

document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape') return;
  if (state.menuOpen) {
    ev.preventDefault();
    ev.stopImmediatePropagation();
    state.menuOpen = false;
    render();
    requestAnimationFrame(() => app.querySelector('[data-testid="menu"]')?.focus());
  } else if (state.modeMenuOpen) {
    ev.preventDefault();
    ev.stopImmediatePropagation();
    state.modeMenuOpen = false;
    render();
    requestAnimationFrame(() => app.querySelector('[data-testid="mode-toggle"]')?.focus());
  }
}, true);

app.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && state.menuOpen) {
    ev.preventDefault();
    state.menuOpen = false;
    render();
    requestAnimationFrame(() => app.querySelector('[data-testid="menu"]')?.focus());
    return;
  }
  if (ev.key === 'Escape' && state.modeMenuOpen) {
    ev.preventDefault();
    state.modeMenuOpen = false;
    render();
    requestAnimationFrame(() => app.querySelector('[data-testid="mode-toggle"]')?.focus());
    return;
  }
  if (state.menuOpen && ev.key === 'Tab') {
    const panel = app.querySelector('.x-menu-mobile');
    const focusable = [...(panel?.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])') || [])];
    if (focusable.length) {
      const first = focusable[0], last = focusable.at(-1);
      if (panel?.contains && !panel.contains(document.activeElement)) { ev.preventDefault(); (ev.shiftKey ? last : first).focus(); }
      else if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
      else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
    }
  }
  if (ev.key !== 'Enter') return;
  const el = ev.target.closest('[data-action="open-thread"]');
  if (el) location.hash = `#/t/${encodeURIComponent(el.dataset.id)}`;
});

app.addEventListener('focusout', (ev) => {
  const t = ev.target;
  if ((t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) && t.dataset.testid === 'turn-input') {
    turnInputBlur = { at: Date.now(), start: t.selectionStart, end: t.selectionEnd };
    setTimeout(syncTypingState, 80);
  }
});

app.addEventListener('focusin', (ev) => {
  if (ev.target?.dataset?.testid === 'turn-input') syncTypingState();
});
document.addEventListener('focusin', (ev) => {
  if (ev.target?.dataset?.testid === 'turn-input') syncTypingState();
}, true);

app.addEventListener('input', (ev) => {
  const t = ev.target;
  if (!(t instanceof HTMLInputElement) && !(t instanceof HTMLTextAreaElement)) return;
  if (t.dataset.testid === 'turn-input') {
    state.drafts[state.mode] = t.value;
    syncTurnInputSize(t);
  }
  if (t.dataset.charField) state.charForm[t.dataset.charField] = t.value;
  if (t.dataset.threadField) state.threadForm[t.dataset.threadField] = t.value;
  if (t.dataset.field === 'restoreCode') state.restoreCode = t.value;
  if (t.dataset.field === 'nickname') state.nickname = t.value;
});

app.addEventListener('change', (ev) => {
  const t = ev.target;
  if (!(t instanceof HTMLSelectElement)) return;
  if (t.dataset.charField) {
    state.charForm[t.dataset.charField] = t.value;
    if (t.dataset.charField === 'race') render();
  }
});

window.addEventListener('hashchange', () => {
  route().catch((e) => {
    state.boardError = e.message || '載入失敗。';
    render();
  });
});
window.addEventListener('resize', () => {
  syncThreadSpacing();
  syncTypingState();
});
window.addEventListener('scroll', () => {
  const y = window.scrollY;
  if (lastScrollY - y > 8) state.follow = false;
  lastScrollY = y;
}, { passive: true });
window.visualViewport?.addEventListener('resize', syncTypingState);

(async function boot() {
  render();
  try {
    await ensurePlayer();
    await loadWorlds();
    // 載入期間就能點「開團」「怎麼玩」；route() 會重設它們，這裡保留已打開的。
    const { showCreate, help } = state;
    const routed = route();
    if (state.route.name === 'board') Object.assign(state, { showCreate, help });
    await routed;
  } catch (e) {
    state.boardError = e.message || '無法連上命運接龍伺服器。';
    app.innerHTML = `<div class="app-shell"><header class="topbar"><div class="seal">命</div><h1 class="brand">命運接龍</h1></header><div class="error-box" data-testid="error">${esc(state.boardError)}</div></div>`;
  }
})();
