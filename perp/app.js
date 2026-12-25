import { CODES, hasRevive, loadSchedule } from './markets.js?v=18';
import { M, tr, $t, lang, setLang, first, onLang, LANGS } from './i18n.js?v=18';
import { P, BACKTEST, SPEC } from './core/params.js?v=18';
import { Sim } from './core/sim.js?v=18';
import { KEY, readSave, saveNote } from './save.js?v=18';
import { Feed } from './core/feed.js?v=18';
import { checkAddress, parseCsv, enrich } from './core/checker.js?v=18';
import { INTENT_URL, MACRO, MACRO_UNTIL } from './config.js';
import { SIDE, WHY, usd, signed, px, pct, blockReason, overlayOf, defAmt, closeInfo, closedPnl, ledger, focusOf } from './view.js?v=18';
import { Market } from './market.js?v=18';
import { load as loadReplay, group, RULE } from './replay.js?v=18';
import { BRAND } from './brand.js?v=18';
import { createPhone } from './phone.js?v=18';
import { createDesk } from './desk.js?v=18';
import { createEarn, lpToast } from './earn.js?v=18';
import { createModel } from './model.js?v=18';
import { createMenu } from './menu.js?v=18';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
/** 會一直留在畫面上的文字：記住代碼，換語言時原地重寫。 */
const kept = (n, m) => { n._m = m; n.data = tr(m); return n; }, txt = (m) => kept(document.createTextNode(''), m), at_ = (e, k, v) => { if (k === 'aria-label' || k === 'title') (e._a ??= {})[k] = v; e.setAttribute(k, typeof v === 'string' ? tr(v) : v); };
/** 整塊只有一段文字的元素。 */
const put = (el, m) => { const n = el.firstChild; if (n?._m === m && n.data === tr(m)) return; el.replaceChildren(...(m === '' ? [] : [txt(m)])); };
/** 建立元素；文字一律走 textContent，不插入 HTML。 */
const h = (tag, at = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(at)) k === 'on' ? Object.entries(v).forEach(([n, f]) => e.addEventListener(n, f)) : v !== null && v !== undefined && v !== false && at_(e, k, v === true ? '' : v); e.append(...kids.flat(Infinity).filter((x) => x !== null && x !== undefined).map((x) => (typeof x === 'string' ? txt(x) : x))); return e; };
const when = (t) => new Date(t).toLocaleString('zh-TW', { hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const still = matchMedia('(prefers-reduced-motion: reduce)'), wide = matchMedia('(min-width: 1000px)');
/** 同一筆倉位（key）只更新同一則；手機一次只留一則。一般 4 秒，long 為 8 秒。 */
const toast = (m, key = '', long) => { const box = $('#toasts'), l = [...box.children]; let e = l.find((x) => x.dataset.key === key) ?? (wide.matches ? null : l[0]); if (!e) { e = h('div', { class: 'p-toast' }); box.append(e); } e.dataset.key = key; put(e, m); clearTimeout(e.timer); e.timer = setTimeout(() => e.remove(), long ? 8000 : 4000); };
const dl = (rows, cls = 'p-dl') => h('dl', { class: cls }, rows.flatMap(([a, b]) => [h('dt', {}, a), h('dd', {}, b)]));
const grid = (rows) => h('div', { class: 'p-grid' }, rows.map(([a, b]) => h('div', {}, h('small', {}, a), b)));

// ---- 分頁 ----
const NAMES = ['trade', 'assets', 'earn', 'check', 'more'], ALIAS = { agent: 'pg:agent', 'earn:agent': 'pg:agent', pos: 'assets', log: 'pg:log', risk: 'pg:risk', rules: 'pg:rules' }; let phone, desk, last = {}, tabNow = 'trade';
/** 目前這個寬度用的畫面：手機 phone.js，桌面 desk.js。 */
const ui = () => (wide.matches ? desk : phone);
/** 桌面與手機共用網址；手機的「更多」在桌面是交易頁；舊網址 #pos 開「我的資產」。own：畫面自己切的，不再通知它。 */
function show(n, push = true, own) {
  n = ALIAS[n] ?? n; const deep = /^(trade|earn|assets):(\w+)$/.exec(n); if (deep) { n = deep[1]; if (n === 'trade') { rp = null; if (deep[2] === 'all') setTimeout(() => dispatchEvent(new Event('pickmkt')), 60); else form.elements.mkt.value = deep[2]; } else earn.X[n === 'earn' ? 'view' : 'tab'] = deep[2]; }
  const d = tabNow = n === 'more' ? 'trade' : n; for (const k of ['log', 'rules']) $('#v-' + k).hidden = d !== 'pg:' + k; if (push && location.hash !== '#' + n) history.pushState(null, '', '#' + n); if (!push || d !== 'trade') scrollTo(0, 0); if (!own) ui().go(n);
  if (d !== 'check') startLive(); if (chart) chart.active = d === 'trade'; if (d === 'trade') openChart(); if (d === 'pg:risk') mk.snapFile().then((s) => { snapData = s; render(); }); if (d === 'pg:rules' && !$('#lp-out').firstChild) $('#lp-demo').click(); render();
}

// ---- 頁內對話框（取代 confirm 與 prompt）；Esc 由瀏覽器原生處理 ----
/** 回傳 null 代表取消；check 回傳錯誤文字時留在對話框。 */
function dialog({ title, rows = [], warn = '', ok = M('確定'), no = M('返回'), label, value = '', check }) {
  const d = $('#dlg'), i = $('#dlg-i'), k = document.activeElement?.dataset?.k; if (d.open) return Promise.resolve(null);
  put($('#dlg-t'), title); put($('#dlg-w'), warn); $('#dlg-r').replaceChildren(...rows.flatMap(([a, b, k]) => [h('dt', {}, a), h('dd', { class: k }, b)])); $('#dlg-r').hidden = !rows.length; $('#dlg-w').hidden = !warn; $('#dlg-l').hidden = !label; put($('#dlg-l span'), label ?? ''); i.value = value; put($('#dlg-e'), ''); put($('#dlg-ok'), ok); put($('#dlg-no'), no);
  return new Promise((res) => { let out = null; $('form', d).onsubmit = (e) => { e.preventDefault(); const v = label ? i.value : true, bad = check?.(v); if (bad) { put($('#dlg-e'), bad); i.focus(); return; } out = v; d.close(); }; $('#dlg-no').onclick = () => d.close(); d.onclose = () => { if (k) $(`[data-k="${k}"]`)?.focus(); res(out); }; d.showModal(); if (label) i.select(); else $('#dlg-no').focus(); });
}

// ---- 意願紀錄 ----
const once = {}; let sid = null;
async function record(body) { const r = await fetch(INTENT_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error ?? M('暫時無法送出')); return j; }

// ---- 檢查器 ----
function rowCard(x) {
  const head = h('div', { class: 'p-between' }, h('h3', {}, M('{0} {1} · 止損 {2}', x.coin, SIDE[x.side], px(x.stop))), x.pending ? h('span', { class: 'p-badge' }, M('未判定')) : x.revived ? h('span', { class: 'p-badge ok' }, x.retouchAt ? M('會復活，但後來再碰止損') : M('會復活')) : h('span', { class: 'p-badge' }, M('不會復活')));
  const a = [[M('觸發時間'), when(x.at)], [M('入場價'), x.entry ? px(x.entry) : M('查不到')]];
  if (x.pending) return h('div', { class: 'p-pos' }, head, grid(a), h('p', { class: 'p-small' }, x.pending));
  a.push([M('判定價（{0}）', when(x.judgeAt)), px(x.judgePx)], [M('復活費率'), pct(x.rate)]); if (x.size) a.push([M('復活費'), usd(x.size * (x.entry ?? x.stop) * x.rate)]); if (x.retouchAt) a.push([M('再碰止損'), when(x.retouchAt)]);
  return h('div', { class: 'p-pos' }, head, grid(a), x.notes.length ? h('p', { class: 'p-small' }, M('注意：{0}。', x.notes)) : null);
}
function summary(rows, meta = []) {
  const d = rows.filter((r) => !r.pending), e = d.filter((r) => r.eligible), c = (l) => `${l.filter((r) => r.revived).length} / ${l.length}`;
  return h('div', { class: 'p-card' }, grid([[M('找到的 BTC、ETH 止損'), String(rows.length)], [M('15 分鐘後價格有回來'), c(d)], [M('其中符合插針復活條件'), c(e)], [M('回來後又碰止損'), String(d.filter((r) => r.retouchAt).length)]]), ...meta.map((m) => h('p', { class: 'p-small' }, m)));
}
const APPROX = M('判定價用 Binance USDC 永續與 Coinbase 的 1 分鐘開盤價平均，是近似值；你的止損是在 Hyperliquid 的價格觸發。');
let checking = false;
async function runCheck(a) {
  if (checking) return; checking = true; const out = $('#check-out'); out.dataset.used = 1; out.replaceChildren(h('p', {}, M('正在讀取公開紀錄…'))); let n = 0;
  try {
    const r = await checkAddress(a, () => { put(out.firstChild, M('正在計算第 {0} 筆…', ++n)); });
    const m = []; if (r.records) m.push(M('查到 {0} 筆訂單狀態，範圍 {1} 至 {2}。{3}', r.records, when(r.from), when(r.to), r.truncated ? M('已達公開資料上限，更早的紀錄查不到。') : ''));
    for (const [k, v] of Object.entries(r.skipped)) m.push(M('未計算 {0} 筆：{1}。', v, k)); if (r.rows.length) m.push(APPROX);
    out.replaceChildren(r.records ? summary(r.rows, m) : h('p', {}, M('這個地址沒有公開的訂單紀錄。')), ...r.rows.map(rowCard)); if (!r.rows.length && r.records) out.append(h('p', {}, M('在可查範圍內，沒有能確認的 BTC 或 ETH 止損。')));
    if (r.records && !once.check) { once.check = 1; record({ kind: 'check', stops: r.rows.length > 0 }).catch(() => {}); }
  } catch (x) { out.replaceChildren(h('p', { class: 'p-msg bad' }, x.message)); } finally { checking = false; }
}
$('#csv').onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ''; const out = $('#check-out'); if (f) out.dataset.used = 1; if (!f) return; try { if (f.size > 1e6) throw new Error(M('檔案超過 1 MB')); const { stops, errors } = parseCsv(await f.text()); out.replaceChildren(h('p', {}, M('計算中…'))); const rows = []; for (const s of stops.slice(0, 50)) { try { rows.push(await enrich(s)); } catch (x) { rows.push({ ...s, pending: M('價格資料讀取失敗：{0}', x.message) }); } put(out.firstChild, M('計算中 {0} / {1}', rows.length, Math.min(50, stops.length))); }
    out.replaceChildren(summary(rows, [...errors.slice(0, 10), ...(stops.length > 50 ? [M('一次只計算前 50 筆。')] : []), M('止損由你提供，我們沒有核實。'), APPROX]), ...rows.map(rowCard)); } catch (x) { out.replaceChildren(h('p', { class: 'p-msg bad' }, x.message)); }
};
const save = (n, t, ty) => { const u = URL.createObjectURL(new Blob([t], { type: ty })); h('a', { href: u, download: n }).click(); setTimeout(() => URL.revokeObjectURL(u), 1000); };
const template = () => save('stops-template.csv', 'coin,side,stop,triggered_at,entry,opened_at,size\nBTC,long,99000,2026-12-01 08:30,100000,2026-12-01 02:00,0.01\n', 'text/csv');

// ---- 模擬交易 ----
const ME = 'me'; let notice = '', net = {}, sim, feed, live = false, log = [], locked = false, dirty = false, seqId = 0;
const id = () => `${Date.now().toString(36)}-${++seqId}`, now = () => feed?.now() ?? Date.now();
const KEEP = ['triggered', 'revived', 'closed', 'opened', 'reduced', 'coverExpired', 'coverVoided', 'coverCancelled', 'funding', 'orderCancelled', 'alert', 'quote', 'shortfall', 'payout', 'tpSet', 'tpCancelled', 'orderAccepted', 'lpIssued', 'lpPaid', 'lpWait', 'lpLate', 'lpCancelled', 'lpRefund', 'staked', 'unstaking', 'claimed', 'stakeReward', 'coverOver', 'payoutCut'];
let msgTimer;
const msg = (t, bad, ms) => { const e = $('#order-msg'); clearTimeout(msgTimer); put(e, t); e.classList.toggle('bad', !!bad); if (ms) msgTimer = setTimeout(() => msg(''), ms); };
/** 桌面開倉只用按鈕下方那行；看不到那行時才跳通知。 */
const inline = () => wide.matches && tabNow === 'trade', ordOf = {};
/** 結束事件的損益：和倉位、判定紀錄同一本顯示帳，含手續費與復活費。 */
const booked = (e, by = sim ? ledger(sim.e, ME, log).by : {}) => (e.pos in by ? -by[e.pos].total : e.net);
function onEvent(e) {
  if (!KEEP.includes(e.type) || (e.type === 'orderAccepted' && !e.rest)) return; if (e.type === 'funding' && !sim?.e.open().length) return; log.push(e); if (log.length > 400) log.shift(); dirty = true; let m, key = e.pos, long = false, quiet = false;
  if (e.type === 'opened') { msg(e.limit ? M('限價單已用 {0} 成交', px(e.px)) : M('已用 {0} 成交', px(e.px)), false, 6000); m = e.limit ? M('限價單成交 {0}', px(e.px)) : M('模擬成交 {0}', px(e.px)); quiet = inline(); } if (e.type === 'tpSet') m = M('{0} 止盈設在 {1}。', e.mkt, px(e.tp)); if (e.type === 'tpCancelled') m = M('{0} 止盈已取消。', e.mkt);
  if (e.type === 'orderCancelled' && e.rest) { key = e.id; m = e.why === 'user' ? M('限價單已取消，保證金與預留費用已退回。') : e.why === 'expired' ? M('限價單 24 小時沒成交，已自動取消，沒有收費。') : M('限價單取消，沒有收費：{0}', e.reason); long = e.why !== 'user'; }
  else if (e.type === 'orderCancelled') { m = M('訂單取消：{0}', e.reason); key = ordOf[e.id] ?? e.id; long = true; if (!ordOf[e.id]) { msg(m, true); quiet = inline(); } }
  if (e.type === 'triggered') m = M('{0} 碰到止損，虧損已鎖在 {1}。{2} 後判定。', e.mkt, px(e.stop), when(e.judgeAt));
  if (e.type === 'revived') m = M('{0} 倉位已復活。仍可能再虧，請決定要不要處理。', e.mkt); if (e.type === 'closed') m = M('{0} {1}，淨損益 {2}（已扣全部費用；扣費前 {3}）。', e.mkt, WHY[e.why], signed(booked(e)), signed(e.gross));
  const lp = lpToast(e); if (lp) { m = lp; key = e.id; long = true; quiet = e.id === earn?.X.sent?.id && !!document.querySelector('#m [role=dialog], #d [role=dialog]'); /* 成交視窗已寫同一件事，不再疊一條提示 */ } if (e.type === 'coverOver' && e.amt >= .005) { m = M('{0} 賠付到達名目 10% 上限，超過的 {1} 由你的保證金承擔。', e.mkt, usd(e.amt)); long = true; } if (e.type === 'payoutCut') { m = M('池子已沒有餘額，待付款少付 {0}。', usd(e.amt)); key = 'cut'; long = true; }
  if (e.type === 'reduced') m = M('已減倉，這次淨損益 {0}（已扣平倉手續費；扣費前 {1}）。', signed(e.net), signed(e.pnl));
  if (e.type === 'triggered' || e.type === 'revived') focusId = e.pos; if (e.type === 'triggered' && e.mkt === form.elements.mkt.value) { rp = null; setTf('1m'); }
  if (e.type === 'triggered' || e.type === 'revived' || (e.type === 'closed' && e.why !== 'user')) long = true;
  if (m) { if (!quiet) toast(m, key, long); if (notifyOn() && document.hidden) try { new Notification(tr(M('{0}（模擬）', BRAND.name)), { body: tr(m) }); } catch {} }
}
function newSim(saved) { sim = new Sim({ t: now(), on: onEvent, saved, macro: MACRO, macroUntil: MACRO_UNTIL }); if (saved) { sim.e.s.macro = MACRO; sim.e.s.macroUntil = MACRO_UNTIL; } else sim.do({ type: 'deposit', acct: ME, amt: 5000, t: now() }); }
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => localStorage.setItem(k, v) }; let savedAt = 0;
/** 有變動每 2 秒存一次；沒有變動也每分鐘存一次，池子的每日淨值才不會漏。 */
function persist() { if (sim && live && (dirty || Date.now() - savedAt > 60_000)) { dirty = false; savedAt = Date.now(); try { store.set(KEY, JSON.stringify({ sim: sim.save(), log })); } catch { notice = M('瀏覽器空間不足，模擬紀錄無法保存。'); } } }
async function startLive() {
  if (live || locked) return; locked = true; const run = async () => {
    const z = readSave(store.get, store.set), note = saveNote(z.from); log = z.log;
    feed = new Feed({ onPair: (x) => { if (!sim) return; const { t, ...q } = x; sim.do({ type: 'pair', ...q, t }); if (sim.e.open().length || Object.keys(sim.e.s.orders).length) dirty = true; }, onVol: (x) => sim?.do({ type: 'vol', ...x }), onRate: (x) => sim?.do({ type: 'fundingRate', ...x }), onFunding: (x) => { if (sim && !sim.e.s.funding.done[x.mkt + x.time]) sim.do({ type: 'funding', ...x }); }, onStatus: (n, up) => { net[n] = up; } });
    newSim(z.sim ?? undefined); live = true; { const f = form.elements.notional, cap = sim.e.room(ME, form.elements.mkt.value).cap; if (+f.value > cap) f.value = defAmt(cap); } dirty = true; persist(); if (note) toast(note, 'save', true); if (fine(focusOf(sim.e, ME, form.elements.mkt.value, focusId))) { tf = '1m'; openChart(); } mk.peek(); loadSchedule(); setInterval(() => mk.peek(), 60_000); setInterval(loadSchedule, 3_600_000); setInterval(render, 500); render(); setInterval(persist, 2000); addEventListener('pagehide', persist); await feed.start();
  };
  if (navigator.locks) navigator.locks.request('wick-sim', { ifAvailable: true }, async (l) => { if (!l) { notice = M('模擬帳戶已在另一個分頁執行。請先關閉該分頁再重新整理。'); setInterval(render, 1000); render(); return; } await run(); return new Promise(() => {}); }); else run();
}

// ---- 展示用行情：幣安公開資料，只供看，和引擎用的價格分開 ----
const day = (t) => new Date(t).toLocaleString('zh-TW', { hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
let snapData = null; const mk = new Market({ onBar: (m, f, k) => { if (!demoOn && chart?.src === m + f) chart.live(k); } });

// ---- 真實行情回放：先用隨站附上的結果，再用最新行情重算 ----
let rpData = null, rp = null;
const rpEnd = (x) => (!x.revived ? M('沒回來，以止損價結束') : x.retouchAt ? M('復活，後來再碰止損') : rpData.at < x.openAt + P.cover.term ? M('復活，24 小時內還沒再碰止損') : M('復活，24 小時內沒有再碰止損'));
async function replay() {
  const put = (d) => { if (d && !(rpData?.at > d.at)) { rpData = d; if (rp) rp = d.rows.find((x) => x.id === rp.id) ?? rp; } render(); };
  if (!rpData) { try { put(await (await fetch('/perp/replay.json')).json()); } catch {} }
  try { const c = JSON.parse(sessionStorage.getItem('wick-replay3')); if (c && Date.now() - c.at < 1_800_000) return put(c); } catch {}
  try { const d = await loadReplay(); put(d); try { sessionStorage.setItem('wick-replay3', JSON.stringify(d)); } catch {} } catch (e) { console.warn('回放重算失敗，沿用較早的結果', e.message); if (!rpData) { rpFail = true; render(); } }
}
let rpFail = false; setInterval(() => { if (!document.hidden && !(Date.now() - rpData?.at < 1_800_000)) replay(); }, 300_000);
function lookReplay(x) { rp = x; focusId = null; const ago = Date.now() - x.trigAt; tf = ago < 25_000_000 ? '1m' : ago < 130_000_000 ? '5m' : ago < 390_000_000 ? '15m' : '1h'; form.elements.mkt.value = x.mkt; if (demoOn) stopDemo(); if (tabNow !== 'trade' || !wide.matches) show('trade'); else openChart(); changed(); }
/** 離開回放：圖表回到現在。 */
function leaveReplay() { rp = null; if (chart) { chart.framed = null; if (!demoOn) chart.chart.timeScale().scrollToRealTime(); } render(); }
function replayView() {
  const d = rpData, head = h('h3', {}, M('近期真實行情回放')); if (!d) return h('div', { class: 'p-replay' }, head, rpFail ? h('p', { class: 'p-small' }, M('暫時讀不到歷史價格，5 分鐘內會再試。')) : h('div', { class: 'p-skel', 'aria-label': M('讀取中') }, Array.from({ length: 4 }, () => h('i'))));
  const short = (t) => when(t).slice(0, -3);
  const g = group(d.rows, rpEnd).slice(0, RULE.want), span = (l, k) => { const a = l.map((x) => x[k]), lo = Math.min(...a), hi = Math.max(...a); return lo === hi ? px(lo) : M('{0} 至 {1}', px(lo), px(hi)); }, num = (l, n, more) => h('span', {}, h('small', {}, l), ' ', h('b', {}, String(n)), more ? h('small', {}, more) : null);
  return h('div', { class: 'p-replay' }, h('div', { class: 'p-rh' }, head, h('b', {}, M('真實行情回放，不是任何人的交易；以 1 分鐘價格近似'))), h('p', { class: 'p-nums' }, num(M('碰到止損'), d.total), num(M('復活'), d.revived, M('，其中 {0} 筆又碰止損', d.retouch)), num(M('沒復活'), d.total - d.revived)), h('p', { class: 'p-small' }, M('每小時整點各開一筆 BTC、ETH 多空，止損 1.5%，不挑例子。統計 {0} 至 {1}；下面是最近 {2} 筆，同時觸發且結果相同的合併成一列。', short(d.from), short(d.at), g.reduce((a, l) => a + l.length, 0))),
    h('div', { class: 'p-scroll' }, h('table', { class: 'p-table p-rt' }, h('thead', {}, h('tr', {}, [M('觸發時間'), M('市場'), M('入場價'), M('止損價'), M('判定時間'), M('判定價'), M('結果'), ''].map((x) => h('th', { scope: 'col' }, x || h('span', { class: 'p-sr' }, M('操作')))))), h('tbody', {}, g.map((l) => { const x = l[0]; return h('tr', { 'aria-current': l.some((y) => y.id === rp?.id) ? 'true' : null }, h('td', {}, short(x.trigAt)), h('td', {}, x.mkt + ' ', h('span', { class: x.side > 0 ? 'p-up' : 'p-down' }, SIDE[x.side]), l.length > 1 ? h('span', { class: 'p-badge p-n' }, M('{0} 筆', l.length)) : null), h('td', {}, span(l, 'entry')), h('td', {}, span(l, 'stop')), h('td', {}, short(x.judgeAt)), h('td', {}, px(x.judgePx)), h('td', {}, h('span', { class: 'p-badge' + (x.revived ? ' ok' : '') }, x.revived ? M('復活') : M('沒復活')), h('span', { class: 'p-res' }, x.revived ? x.retouchAt ? M('後來再碰止損') : rpData.at < x.openAt + P.cover.term ? M('24 小時內還沒再碰止損') : M('24 小時內沒有再碰止損') : M('以止損價結束'))), h('td', { class: 'p-act' }, h('button', { class: 'p-btn p-sm', type: 'button', 'data-k': 'rp' + x.id, 'aria-label': M('在圖上看 {0} {1} {2}{3}', x.mkt, SIDE[x.side], short(x.trigAt), l.length > 1 ? M('，{0} 筆中的第一筆', l.length) : ''), on: { click: () => lookReplay(x) } }, M('在圖上看')))); })))));
}
/** 帳戶在另一個分頁時：行情與回放照看，下單與帳戶停用。 */
function renderLocked() {
  ui()?.render(); if (!notice || wide.matches) return; const rk = `${rpData?.at}${rp?.id}`;
  if (!$('#v-log').hidden) paint($('#log-out'), rk, () => [h('p', {}, notice), replayView()]);
}
// ---- 下單面板 ----
const form = $('#order'); let focusId = null;
const num = (x) => +String(x ?? '').replace(/[,，\s]/g, '') || 0, cents = (x) => Math.round(x * 100) / 100;
/** base 是算止損、止盈的基準價：限價單用限價，市價單用現價。lim、tp 沒選是 null，選了但沒填是 0。 */
const val = () => {
  const f = new FormData(form), mkt = f.get('mkt'), side = +f.get('side'), p = sim?.e.px(mkt), dist = +f.get('dist') / 100, type = f.get('type'), lim = type === 'lim' ? cents(num(f.get('price'))) : null, base = type === 'lim' ? lim : p, k = f.get('tp');
  return { mkt, side, notional: +f.get('notional'), lev: +f.get('lev'), dist, px: p, type, lim, base, stop: base ? cents(base * (1 - side * dist)) : null, tpk: k, tp: k === 'c' ? cents(num(f.get('tpx'))) : +k ? (base ? cents(base * (1 + side * k / 100)) : null) : null };
};
const isCover = () => form.elements.method.value === 'cover' && hasRevive(form.elements.mkt.value);
const changed = () => render();
const pickMkt = (m) => { if (form.elements.mkt.value !== m) { form.elements.price.value = ''; form.elements.tpx.value = ''; if (form.elements.tp.value === 'c') form.elements.tp.value = '0'; } form.elements.mkt.value = m; const f = form.elements, cap = sim ? sim.e.room(ME, m).cap : Infinity; if (+f.lev.value > SPEC[m].maxLev) f.lev.value = SPEC[m].maxLev; if (+f.notional.value > cap) f.notional.value = defAmt(cap); focusId = null; msg(''); if (demoOn) stopDemo(); else openChart(); history.replaceState(null, '', '#trade:' + m); changed(); };
/** 切換市價／限價；第一次切到限價時先帶入現價，使用者再改。 */
const setType = (k) => { const f = form.elements; f.type.value = k; if (k === 'lim' && !f.price.value) { const p = sim?.e.px(f.mkt.value); if (p) f.price.value = p.toFixed(2); } msg(''); changed(); };
/** 止盈選「自訂」時先帶入原本的價格，沒有就用 2%。 */
const setTp = (k) => { const f = form.elements, v = val(); f.tp.value = k; if (k === 'c' && !(num(f.tpx.value) > 0)) { const x = v.tp || (v.base && v.base * (1 + v.side * .02)); if (x) f.tpx.value = x.toFixed(2); } msg(''); changed(); };
form.onsubmit = (e) => e.preventDefault();
function place(cover) {
  if (!live) return; const v = val(), t = now(), no = blockReason(sim.e, ME, v, cover); if (no) return render();
  if (Object.values(sim.e.s.orders).some((o) => o.acct === ME && o.type === 'open' && !o.rest)) return msg(M('上一張模擬單還在成交，請稍候。')); // 避免連按兩下變成兩筆
  const { mkt, side, notional, lev, stop } = v, base = { acct: ME, mkt, side, notional, lev, stop }, lim = v.type === 'lim';
  let quoteId; if (cover) { quoteId = id(); const q = sim.do({ type: 'quote', id: quoteId, ...base, t }); if (!q.ok) return msg(q.reason, true); }
  const oid = id(), r = sim.do({ type: 'open', id: oid, ...base, cover, quoteId, sentAt: t, t, ...(lim && { price: v.lim }), ...(v.tp && { tp: v.tp }) }); dirty = true; msg(!r.ok ? r.reason : lim ? M('已掛單，等價格到就成交。') : M('已收單，等待成交…'), !r.ok, r.ok && lim ? 6000 : 0); if (r.ok) { focusId = null; if (demoOn) stopDemo(); rp = null; if (!inline()) toast(lim ? M('已掛單，等價格到 {0}。', px(v.lim)) : M('已收單，等待成交。'), oid); } render(); return r.ok;
}

// ---- K 線 ----
let chart, charts = {}, chartJob = {}, tries = 0, tf = '5m', demoOn = false;
const kState = (x) => ui()?.state(x);
/** 圖表另外載入：圖表庫壞掉時，下單與判定照常。 */
const spare = async (m, f) => (snapData = await mk.snapFile())?.markets?.[m]?.klines?.[f], getChart = () => {
  const d = wide.matches, k = d ? 'd' : 'p', st = (x) => { if (chart === charts[k]) kState(x); };
  return chartJob[k] ??= import((d ? './desk-chart.js?v=18' : './phone-chart.js?v=18') + (tries ? '&r=' + tries : '')).then((X) => {
    const u = d ? desk : phone; charts[k] = new (d ? X.DeskChart : X.PhoneChart)(u.plot, { onBar: () => u.bar(), onState: st, fallback: spare, ind: u.ind });
    if (wide.matches === d) { chart = charts[k]; u.setChart(chart); }
  }).catch((e) => { chartJob[k] = null; tries++; console.warn('圖表載入失敗', e.message); if (wide.matches === d) kState('error'); });
};
async function openChart(force) {
  if (demoOn) return; const m = form.elements.mkt.value ?? 'BTC'; mk.use(m, tf);
  if (!chart) { kState('loading'); await getChart(); if (!chart || demoOn) return; chart.active = tabNow === 'trade'; }
  const now = form.elements.mkt.value; if (force || chart.src !== now + tf) chart.load(now, tf);
}
/** 15 分鐘的等待在 5 分圖上只有 3 根：等待中與判定後 7 小時內都用 1 分圖，直到使用者自己切換。 */
const fine = (p) => p?.status === 'waiting' || (!!p?.cover?.trigAt && now() - p.cover.trigAt < 25_000_000);
const setTf = (x) => { tf = x; if (demoOn) stopDemo(); openChart(); render(); };
const flip = () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; try { localStorage.setItem('wick-theme', t); } catch {} Object.values(charts).forEach((x) => x.theme()); render(); };
function lookAt(x) { const p = typeof x === 'string' ? sim?.e.find(x) : x; if (!p) return; focusId = p.id; rp = null; if (fine(p)) tf = '1m'; form.elements.mkt.value = p.mkt; if (demoOn) stopDemo(); if (wide.matches) openChart(); else show('trade'); changed(); }

const act = (type, pos, x = {}) => { const i = id(); if (type === 'close') ordOf[i] = pos; const r = sim.do({ type, id: i, acct: ME, pos, ...x, t: now() }); dirty = true; if (!r.ok) toast(r.reason, pos, true); else if (type === 'close') toast(M('已收單，約 1 秒後成交。'), pos); render(); };
const paint = (el, key, make) => { if (last[el.id] === key) return; last[el.id] = key; const f = el.contains(document.activeElement) ? document.activeElement.dataset?.k : null; el.replaceChildren(...[make()].flat()); if (f) el.querySelector(`[data-k="${f}"]`)?.focus(); };
function render() {
  if (!sim || !live) return renderLocked(); ui().render(); if (wide.matches) return; const t = now(), rk = `${rpData?.at}${rp?.id}`; // 桌面的紀錄與風險頁由 desk.js 自己畫
  if (!$('#v-log').hidden) paint($('#log-out'), String(log.at(-1)?.n) + log.length + rk, logView);
}

/** 倉位操作與確認文字，桌面與手機共用。 */
/** 止盈價不能用的原因，和引擎的檢查相同。 */
const tpWhy = (p, z) => { const m = sim.e.px(p.mkt), up = p.side > 0; return !(z > 0) ? M('請輸入止盈價') : !m ? M('等待價格，請稍候') : p.side * (z - p.entry) <= 0 || p.side * (z - m) <= 0 ? M('止盈價須{0}入場價與現價', up ? M('高於') : M('低於')) : null; };
const cancelOrder = (oid) => { const r = sim.do({ type: 'cancelOrder', id: id(), acct: ME, order: oid, t: now() }); dirty = true; if (!r.ok) toast(r.reason, oid, true); render(); };
async function dropOrder(oid) {
  const o = sim?.e.s.orders[oid]; if (!o) return render(); const back = o.hold.margin + o.hold.feeMax + o.hold.res;
  if (await dialog({ title: M('取消限價單：{0} {1} {2}', o.mkt, SIDE[o.side], usd(o.notional, 0)), warn: M('還沒成交，取消不收費。退回保證金與預留費用 {0}。', usd(back)), ok: M('取消這張單'), no: M('保留') }) !== null) cancelOrder(oid);
}
function ops(pid) {
  const p0 = sim.e.find(pid), name = M('{0} {1}', p0.mkt, SIDE[p0.side]), sure = (o, f) => async () => { if (await dialog(o)) f(); };
  /** 平倉前的確認，內容和桌面相同：金額、預估損益、手續費上限、不滿 3 分鐘 0.12%。 */
  const shut = (f) => async () => { const x = closeInfo(sim.e, p0, f, now()); if (await dialog({ title: x.title, rows: x.rows, warn: x.early, ok: x.ok }) !== null) act('close', pid, f < 1 ? { frac: f } : {}); };
  const mv = async () => { const x = await dialog({ title: M('移動止損：{0}', name), warn: ['active', 'revived'].includes(p0.cover?.status) ? M('移動止損後，插針復活立即失效，之後只是一般止損。') : '', label: M('新的止損價（目前 {0}，現價 {1}）', p0.stop ? px(p0.stop) : M('未設定'), sim.e.px(p0.mkt) ? px(sim.e.px(p0.mkt)) : M('等待價格')), value: p0.stop ?? '', ok: M('移動止損'), check: (y) => { const z = +y, m = sim.e.px(p0.mkt); return !(z > 0) ? M('請輸入大於 0 的價格') : z === p0.stop ? M('和目前的止損價相同') : m && p0.side * (m - z) <= 0 ? M('止損價須{0}現價', p0.side > 0 ? M('低於') : M('高於')) : null; } }); if (x !== null) act('moveStop', pid, { stop: +x }); };
  return { close: shut(1), half: shut(.5), mv, cancel: sure({ title: M('取消插針復活：{0}', name), warn: M('取消後，這個倉位不能再加購，止損變成一般止損。'), ok: M('取消復活'), no: M('保留') }, () => act('cancelCover', pid)), giveUp: sure({ title: M('放棄等待：{0}', name), warn: M('會立即以止損價結束，復活費不退。'), ok: M('放棄並結束'), no: M('繼續等') }, () => act('giveUp', pid)),
    tp: async () => { const x = await dialog({ title: M('{0}止盈：{1}', p0.tp ? M('修改') : M('設定'), name), label: M('碰到就全部平倉，止損不變。止盈價（目前 {0}，現價 {1}）', p0.tp ? px(p0.tp) : M('未設定'), sim.e.px(p0.mkt) ? px(sim.e.px(p0.mkt)) : M('等待價格')), value: p0.tp ?? cents(p0.entry * (1 + p0.side * .02)), ok: p0.tp ? M('修改') : M('設定'), check: (y) => tpWhy(p0, num(y)) }); if (x !== null) act('setTp', pid, { tp: cents(num(x)) }); },
    tpx: sure({ title: M('取消止盈：{0}', name), warn: M('倉位和止損不變，價格到止盈價時不會自動平倉。'), ok: M('取消止盈'), no: M('保留') }, () => act('setTp', pid, { tp: null })) };
}

function logView() {
  const j = log.filter((e) => ['triggered', 'revived', 'closed'].includes(e.type)).reverse(); if (!j.length) return [h('p', { class: 'p-empty' }, M('你還沒有自己的判定紀錄。開一筆模擬單後，會排在最前面。')), replayView()];
  const by = sim ? ledger(sim.e, ME, log).by : {};
  return [h('div', { class: 'p-scroll' }, h('table', { class: 'p-table p-jt' }, h('thead', {}, h('tr', {}, ...[M('時間'), M('事件'), M('止損價'), M('採用價'), 'Binance', 'Coinbase', M('損益／費用')].map((x) => h('th', { scope: 'col' }, x)))), h('tbody', {}, j.map((e) => { const p = sim.e.find(e.pos); return h('tr', {}, h('td', {}, when(e.judgedAt ?? e.t)), h('td', {}, `${e.mkt} `, e.type === 'triggered' ? M('觸發，虧損鎖定') : e.type === 'revived' ? M('復活') : WHY[e.why]), h('td', {}, p?.stop ? px(p.stop) : M('未設定')), h('td', {}, px(e.type === 'closed' ? e.refPx ?? e.px : e.px)), h('td', {}, e.src ? px(e.src[0]) : M('未記錄')), h('td', {}, e.src ? px(e.src[1]) : M('未記錄')), h('td', {}, e.type === 'triggered' ? M('復活費 {0}', usd(e.fee)) : e.type === 'closed' ? closedPnl(e, by) : M('不另收費'))); })))), replayView()];
}
$('#export').onclick = () => save('wick-sim-log.json', JSON.stringify({ note: $t('模擬紀錄，非真實資金'), formula: P.VERSION, log, positions: sim ? { ...sim.e.s.pos, ...sim.e.s.done } : {}, pool: sim ? { hist: sim.e.s.hist, mine: sim.e.holding(ME) } : {} }, null, 1), 'application/json');
$('#reset').onclick = async () => { if (!live || !await dialog({ title: M('重設模擬帳戶？'), warn: M('會清除這個瀏覽器的模擬倉位、SBLP、stSBLP 與紀錄，不能復原。'), ok: M('清除並重設') })) return; focusId = null; const old = sim; log = []; try { store.set(KEY, JSON.stringify({ reset: true })); } catch {} newSim(); /* 舊版存檔留著當備份，不再匯入 */
  const a = old.e.s, b = sim.e.s; for (const f of ['var', 'var15', 'varAt', 'qp', 'src', 'dev', 'min']) if (a[f]) b[f] = structuredClone(a[f]); Object.assign(b.funding.rate, a.funding.rate); earn.reset(); dirty = true; msg(''); persist(); render(); };
const ask = () => { if (wide.matches) show('rules'); $('#intent').scrollIntoView({ block: 'nearest' }); $('#intent').focus(); };
const NK = 'wick-notify', pref = (v) => { try { if (v === undefined) return localStorage.getItem(NK); localStorage.setItem(NK, v); } catch { return null; } }; function notifyOn() { return window.Notification?.permission === 'granted' && pref() !== '0'; }
const notify = $('#notify').onclick = async () => { if (!window.Notification) return toast(M('這個瀏覽器不支援通知，頁面內仍會提示。')); const r = await Notification.requestPermission(); if (r === 'granted') pref('1'); toast(r === 'granted' ? M('通知已開啟。頁面需保持開啟。') : M('通知未開啟，頁面內仍會提示。')); render(); };

// ---- 意願表單 ----
let choice = null;
$$('[data-choice]').forEach((b) => { b.onclick = async () => { choice = b.dataset.choice; $$('[data-choice]').forEach((x) => x.setAttribute('aria-pressed', x === b)); const m = $('#intent-msg'); if (once.choice) { put(m, M('這次已記錄過你的選擇。')); return; } const v = val(); put(m, M('記錄中…')); try { const r = await record({ kind: 'choice', choice, mkt: v.mkt, side: v.side, bucket: v.notional <= 200 ? '<=200' : v.notional <= 500 ? '<=500' : '<=1000', checked: !!once.check }); sid = r.id; once.choice = 1; put(m, M('已匿名記錄，謝謝。')); $('#contact').hidden = false; } catch (e) { put(m, M('沒有記錄成功：{0}', e.message)); } }; });
$('#contact').onsubmit = async (e) => { e.preventDefault(); const f = new FormData(e.target), m = $('#intent-msg'), c = f.get('contact').trim(); if (!c) return void (put(m, M('沒有填寫聯絡方式，不需要送出。'))); if (!f.get('consent')) return void (put(m, M('請先勾選同意，或直接略過。'))); const b = $('button', e.target); b.disabled = true; try { await record({ kind: 'contact', contact: c, consent: true, choice, ref: sid, checked: !!once.check, website: f.get('website') }); e.target.reset(); e.target.hidden = true; put(m, M('已收到。只會用來通知測試進度。')); } catch (x) { put(m, x.message); b.disabled = false; } };

// ---- 示範劇本 ----
const DEMO = { back: [[0, 100000], [90, 99400], [100, 98500], [104, 98100], [108, 98900], [112, 99300], [115, 99600], [130, 100200], [200, 100600]], gone: [[0, 100000], [90, 99400], [100, 98500], [106, 98000], [115, 98300], [150, 97600], [200, 97200]], again: [[0, 100000], [90, 99400], [100, 98500], [108, 98900], [115, 99600], [140, 99700], [170, 98800], [200, 98200]] };
let demoTimer; const at = (p, m) => { const i = p.findIndex((x) => x[0] >= m); if (i <= 0) return p[0][1]; const [a, x] = p[i - 1], [b, y] = p[i]; return x + (y - x) * (m - a) / (b - a); };
let demoView = null; // 桌面圖上正在播放的示範：{ ov, lines }
function stopDemo() { clearInterval(demoTimer); demoOn = false; demoView = null; openChart(true); render(); }
async function runDemo(kind) {
  clearInterval(demoTimer); const path = DEMO[kind], T = Date.UTC(2026, 0, 5, 1), ev = [], d = new Sim({ t: T, on: (e) => ev.push(e) }), N = 400; const p = (m, s = 0) => { const t = T + m * 60_000 + s, x = at(path, m); d.do({ type: 'pair', mkt: 'BTC', a: { px: x, ts: t }, b: { px: x, ts: t }, t }); };
  const v = .0024 ** 2 / 15; d.do({ type: 'vol', mkt: 'BTC', v, v15: v, t: T }); d.do({ type: 'deposit', acct: 'd', amt: 1000, t: T }); p(0); const o = { acct: 'd', mkt: 'BTC', side: 1, notional: N, lev: 5, stop: 99000, t: T }; d.do({ type: 'quote', id: 'q', ...o }); d.do({ type: 'open', id: 'o', cover: true, quoteId: 'q', ...o }); p(0, 1000);
  const big_ = wide.matches; if (big_) { demoOn = true; rp = null; demoView = { ov: null, lines: [] }; if (!chart) await getChart(); if (chart) { ++chart.seq; clearTimeout(chart.timer); chart.src = null; } } const chart_ = big_ ? chart : null; // 手機的示範只有文字過程
  const off = -new Date().getTimezoneOffset() * 60, cd = (m) => { const a = at(path, m - 1), z = at(path, m); return { time: T / 1000 + (m - 1) * 60 + off, open: a, close: z, high: Math.max(a, z), low: Math.min(a, z) }; }; let m = 1; chart_?.demo([]);
  const draw = () => { if (!chart_) return; const z = d.e.find('o'), live = z.status !== 'closed'; demoView = { ov: overlayOf(z, d.e.s.t), lines: live ? [{ px: z.entry, title: M('做多入場'), color: 'secondary', loose: true }, { px: z.stop, title: M('止損'), color: 'accent' }] : [{ px: z.stop, title: M('止損'), color: 'accent' }] }; render(); };
  const list = h('ol', { class: 'p-list' }, h('li', {}, M('以 100,000 做多 {0}，止損 99,000，復活費率鎖定 0.24%。', usd(N, 0)))); $('#demo-out').replaceChildren(list); let seen = ev.length; const say = (e) => ({ triggered: () => M('碰到止損。虧損鎖在 {0}，收復活費 {1}，開始等 15 分鐘。', usd(N * .01, 0), usd(e.fee)), revived: () => M('15 分鐘後價格 {0}，高於止損價。倉位還原，帳面 {1}。', px(e.px), usd((e.px / 100000 - 1) * N)), closed: () => M('{0}，淨損益 {1}（扣費前 {2}）。', WHY[e.why], signed(e.net), signed(e.gross)) })[e.type]?.();
  const step = () => { for (let i = 0; i < 2 && m <= 200; i++, m++) { p(m, 2000); chart_?.push(cd(m)); } draw(); for (; seen < ev.length; seen++) { const x = say(ev[seen]); if (x) list.append(h('li', {}, M('第 {0} 分鐘：{1}', Math.round((ev[seen].t - T) / 60_000), x))); } if (m > 200) { clearInterval(demoTimer); const z = d.e.s.pos.o; if (z) list.append(h('li', {}, M('示範結束：倉位還在，未實現損益 {0}。之後仍可能再碰止損。', usd(d.e.upnl(z, d.e.px('BTC')))))); return false; } return true; };
  if (still.matches) while (step()); else demoTimer = setInterval(step, 100);
}
$$('[data-demo]').forEach((b) => { b.onclick = () => runDemo(b.dataset.demo); });

// ---- SBLP 示範：立即買賣、超額排隊、虧損緩衝金先付虧損 ----
$('#lp-demo').onclick = () => {
  const D = P.DAY; let t = Date.UTC(2026, 0, 5, 1); const T0 = t, rows = [], day = () => Math.floor((t - T0) / D) + 1, say = (m) => rows.push([day(), m]);
  const d = new Sim({ t, on: (e) => { const m = { lpIssued: () => M('用送出後第一個合格價格成交，拿到 {0} 份，每份 {1}。0.20% 費用 {2} 留在池內。', e.shares.toFixed(2), usd(e.price, 4), usd(e.fee)), lpPaid: () => (e.queued ? M('排隊到期，自動付款 {0}。', usd(e.amt)) : M('額度內立即付款 {0}，已扣 0.20% 費用。', usd(e.amt))), lpWait: () => M('超過即時額度的 {0} 份開始排隊，等 {1} 小時，付款前可以免費取消。', e.shares.toFixed(2), e.hours) }[e.type]; if (m) say(m()); } });
  const tick = () => { t += 1000; for (const [m, x] of [['BTC', 100000], ['ETH', 4000]]) d.do({ type: 'pair', mkt: m, a: { px: x, ts: t }, b: { px: x, ts: t }, t }); }, c = (type, x) => { d.do({ type, id: 'l' + type, acct: 'lp', t, ...x }); for (let i = 0; i < 3; i++) tick(); }, me = () => d.e.holding('lp');
  for (let i = 0; i < 3; i++) tick(); c('deposit', { amt: 5000 }); say(M('買 $5,000 的 SBLP，不用等 08:00。')); c('lpBuy', { amt: 5000 });
  const b = d.e.bufferNow().bal; say(M('虧損緩衝金有 {0}，和池子分開。經營虧損先從這裡付，再扣自有資金，最後才是 SBLP 持有人。', usd(b, 0)));
  say(M('全部賣出。即時額度是全池 {0}，每天台北時間 08:00 補回。', usd(P.payMax, 0))); c('lpSell', { shares: me().shares });
  for (let i = 0; i < 4 && me().waits?.length !== 0; i++) { t += D; for (let k = 0; k < 3; k++) tick(); if (rows.at(-1)[0] > 1) break; }
  $('#lp-out').replaceChildren(h('ol', { class: 'p-list' }, rows.map(([n, m]) => h('li', {}, M('第 {0} 天：{1}', n, m)))), h('p', { class: 'p-small' }, M('示範價格固定，實際上每份價格會隨 BTC、ETH 漲跌。虧損緩衝金和自有資金都用完後，SBLP 持有人就會虧損，不保本。')));
};

$('#bt').append(h('thead', {}, h('tr', {}, ...[M('組別'), M('24 小時觸發'), M('首次復活'), M('復活後又碰止損'), M('平均收費')].map((x) => h('th', { scope: 'col' }, x)))), h('tbody', {}, ...P.MARKETS.filter((m) => BACKTEST[m]).flatMap((m) => [1, 2].map((d) => { const b = BACKTEST[m][d]; return h('tr', {}, h('td', {}, `${m} ${d}%`), ...[b.trig, b.revive, b.retouch].map((x) => h('td', {}, pct(x, 1))), h('td', {}, pct(b.fee))); }))));

// ---- 畫面：手機在 phone.js、桌面在 desk.js，共用同一套狀態與操作 ----
const pages = { log: $('#v-log'), rules: $('#v-rules'), out: $('#check-out') }, slots = { out: pages.out, demo: $('#demo-out'), intent: $('#intent'), lp: $('#lp-card') };
/** 沒有顯示的共用區塊放回原位。 */
const home = (k, el) => $(`[data-home="${k}"]`).append(el);
let earn; const ctx = {
  form, mk, wide, ME, toasts: $('#toasts'), net, pages, slots, home, now, val, isCover, changed, act, place: (cover) => place(cover ?? isCover()), ops, tpWhy, run: (cmd) => { const r = sim.do({ id: id(), acct: ME, ...cmd, t: now() }); dirty = true; persist(); return r; }, cancelOrder, dropOrder, lookAt, lookReplay: (k) => { const x = rpData?.rows.find((r) => r.id === k); if (x) lookReplay(x); }, rpEnd: (x) => rpEnd(x), openChart, setTf, pickMkt, setType, setTp, notifyOn, tpl: template, checkAddr: runCheck, theme: flip, runDemo, stopDemo,
  get sim() { return live ? sim : null; }, get feed() { return feed; }, get log() { return log; }, get notice() { return tr(notice); }, get focusId() { return focusId; }, get tf() { return tf; }, get rp() { return rp; }, get rpData() { return rpData; }, get rpFail() { return rpFail; }, get snapData() { return snapData; }, get demo() { return demoOn ? demoView : null; },
  get checked() { return !!pages.out.dataset.used; }, get asked() { return !!once.choice || !log.some((l) => l.type === 'opened'); },
  msg: () => ({ text: tr($('#order-msg').firstChild?._m ?? ''), bad: $('#order-msg').classList.contains('bad') }), clear: () => msg(''), show: (n) => show(n, true, true), leaveReplay, unuse: () => { delete pages.out.dataset.used; pages.out.replaceChildren(); render(); },
  doc: (n) => show('doc:' + n), goto: (n) => show(n), host: () => ui(), render: () => render(), ask, notify: () => { if (notifyOn()) { pref('0'); render(); } else notify(); }, reset: () => $('#reset').click(), csv: () => $('#csv').click(), export: () => $('#export').click(),
};
/** 頁面本身寫好的文字也記住代碼；換語言時，把記住的文字重寫，其他畫面整個重畫。 */
const each = (f) => { const w = document.createTreeWalker(document.body, 5); let n; while ((n = w.nextNode())) f(n); }, CJK = /[\u4e00-\u9fff]/;
each((n) => { if (n.nodeType === 3) { if (CJK.test(n.data) && !n.parentElement.closest('#m,#d')) n._m = n.data.trim(); } else for (const k of ['aria-label', 'title']) { const v = n.getAttribute(k); if (v && CJK.test(v)) (n._a ??= {})[k] = v; } });
const speak = () => { each((n) => { if (n._m !== undefined) n.data = tr(n._m); if (n._a) for (const [k, v] of Object.entries(n._a)) n.setAttribute(k, tr(v)); }); document.title = `${BRAND.name}｜${$t(BRAND.title)}`; };
ctx.setLang = async (k) => { if (!await setLang(k)) toast(M('語言檔沒有載入，請確認網路後再試一次。'), 'lang', true); };
onLang(() => { last = {}; speak(); for (const u of [phone, desk]) u?.relang?.(); for (const x of Object.values(charts)) x.relang?.(); if (tabNow === 'trade' || !live) ui()?.render(); render(); });
ctx.EM = createModel(ctx); ctx.menu = createMenu(ctx); earn = ctx.earn = createEarn(ctx); phone = createPhone(ctx); desk = createDesk(ctx);
const hash = () => { const n = location.hash.slice(1), k = ALIAS[n] ?? n, t = /^trade:(\w+)$/.exec(n); if (t && CODES.includes(t[1])) { form.elements.mkt.value = t[1]; return 'trade'; } return NAMES.includes(k) || ctx.menu.has(k) ? k : null; };
/** 寬度跨過 1000px：停掉另一邊的圖表，把共用區塊搬回來。 */
const layout = () => { for (const [k, el] of Object.entries({ ...pages, ...slots })) home(k, el); };
wide.addEventListener('change', () => { if (demoOn) { clearInterval(demoTimer); demoOn = false; demoView = null; } const o = chart; if (o) { ++o.seq; clearTimeout(o.timer); o.src = null; } chart = charts[wide.matches ? 'd' : 'p']; if (chart) ui().setChart(chart); last = {}; layout(); show(hash() ?? 'trade', false); });
addEventListener('hashchange', () => { const n = hash() ?? (location.hash ? null : 'trade'); if (n) show(n, false); });
if (first() !== 'zh-Hant') await setLang(first(), false);
replay();
show(hash() ?? 'trade', false);
