import { P, BACKTEST } from './core/params.js?v=9';
import { PoolSim, POOL } from './core/pools.js?v=9';
import { KEY, OLD, readSave, saveNote } from './save.js?v=9';
import { Feed } from './core/feed.js?v=9';
import { checkAddress, parseCsv, enrich } from './core/checker.js?v=9';
import { INTENT_URL, MACRO, MACRO_UNTIL } from './config.js';
import { SIDE, WHY, usd, signed, px, pct, blockReason, overlayOf, poolStat } from './view.js?v=9';
import { Market } from './market.js?v=9';
import { load as loadReplay, group, RULE } from './replay.js?v=9';
import { BRAND } from './brand.js?v=9';
import { createPhone } from './phone.js?v=9';
import { createDesk } from './desk.js?v=9';
import { createEarn, lpToast } from './earn.js?v=9';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
/** 建立元素；文字一律走 textContent，不插入 HTML。 */
const h = (tag, at = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(at)) k === 'on' ? Object.entries(v).forEach(([n, f]) => e.addEventListener(n, f)) : v !== null && v !== undefined && v !== false && e.setAttribute(k, v === true ? '' : v); e.append(...kids.flat(Infinity).filter((x) => x !== null && x !== undefined)); return e; };
const when = (t) => new Date(t).toLocaleString('zh-TW', { hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const still = matchMedia('(prefers-reduced-motion: reduce)'), wide = matchMedia('(min-width: 1000px)');
const set = (el, t) => { if (el.textContent !== t) el.textContent = t; };
/** 同一筆倉位（key）只更新同一則；手機一次只留一則。一般 4 秒，long 為 8 秒。 */
const toast = (m, key = '', long) => { const box = $('#toasts'), l = [...box.children]; let e = l.find((x) => x.dataset.key === key) ?? (wide.matches ? null : l[0]); if (!e) { e = h('div', { class: 'p-toast' }); box.append(e); } e.dataset.key = key; set(e, m); clearTimeout(e.timer); e.timer = setTimeout(() => e.remove(), long ? 8000 : 4000); };
const dl = (rows, cls = 'p-dl') => h('dl', { class: cls }, rows.flatMap(([a, b]) => [h('dt', {}, a), h('dd', {}, b)]));
const grid = (rows) => h('div', { class: 'p-grid' }, rows.map(([a, b]) => h('div', {}, h('small', {}, a), b)));

// ---- 分頁 ----
const NAMES = ['trade', 'assets', 'earn', 'check', 'log', 'risk', 'rules', 'more'], ALIAS = { pos: 'assets' }; let phone, desk, last = {}, tabNow = 'trade';
/** 目前這個寬度用的畫面：手機 phone.js，桌面 desk.js。 */
const ui = () => (wide.matches ? desk : phone);
/** 桌面與手機共用網址；手機的「更多」在桌面是交易頁；舊網址 #pos 開「我的資產」。own：畫面自己切的，不再通知它。 */
function show(n, push = true, own) {
  n = ALIAS[n] ?? n; const d = tabNow = n === 'more' ? 'trade' : n; for (const k of ['log', 'risk', 'rules']) $('#v-' + k).hidden = d !== k; if (push) history.replaceState(null, '', '#' + n); if (!push || d !== 'trade') scrollTo(0, 0); if (!own) ui().go(n);
  if (d !== 'check' && d !== 'rules') startLive(); if (chart) chart.active = d === 'trade'; if (d === 'trade') openChart(); if (d === 'risk') { mk.snapFile().then((s) => { snapData = s; render(); }); if (!$('#lp-out').firstChild) $('#lp-demo').click(); } render();
}

// ---- 頁內對話框（取代 confirm 與 prompt）；Esc 由瀏覽器原生處理 ----
/** 回傳 null 代表取消；check 回傳錯誤文字時留在對話框。 */
function dialog({ title, warn = '', ok = '確定', no = '返回', label, value = '', check }) {
  const d = $('#dlg'), i = $('#dlg-i'), k = document.activeElement?.dataset?.k; if (d.open) return Promise.resolve(null);
  $('#dlg-t').textContent = title; $('#dlg-w').textContent = warn; $('#dlg-w').hidden = !warn; $('#dlg-l').hidden = !label; $('#dlg-l span').textContent = label ?? ''; i.value = value; $('#dlg-e').textContent = ''; $('#dlg-ok').textContent = ok; $('#dlg-no').textContent = no;
  return new Promise((res) => { let out = null; $('form', d).onsubmit = (e) => { e.preventDefault(); const v = label ? i.value : true, bad = check?.(v); if (bad) { $('#dlg-e').textContent = bad; i.focus(); return; } out = v; d.close(); }; $('#dlg-no').onclick = () => d.close(); d.onclose = () => { if (k) $(`[data-k="${k}"]`)?.focus(); res(out); }; d.showModal(); if (label) i.select(); else $('#dlg-no').focus(); });
}

// ---- 意願紀錄 ----
const once = {}; let sid = null;
async function record(body) { const r = await fetch(INTENT_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error ?? '暫時無法送出'); return j; }

// ---- 檢查器 ----
function rowCard(x) {
  const head = h('div', { class: 'p-between' }, h('h3', {}, `${x.coin} ${SIDE[x.side]} · 止損 ${px(x.stop)}`), x.pending ? h('span', { class: 'p-badge' }, '未判定') : x.revived ? h('span', { class: 'p-badge ok' }, x.retouchAt ? '會復活，但後來再碰止損' : '會復活') : h('span', { class: 'p-badge' }, '不會復活'));
  const a = [['觸發時間', when(x.at)], ['入場價', x.entry ? px(x.entry) : '查不到']];
  if (x.pending) return h('div', { class: 'p-pos' }, head, grid(a), h('p', { class: 'p-small' }, x.pending));
  a.push([`判定價（${when(x.judgeAt)}）`, px(x.judgePx)], ['復活費率', pct(x.rate)]); if (x.size) a.push(['復活費', usd(x.size * (x.entry ?? x.stop) * x.rate)]); if (x.retouchAt) a.push(['再碰止損', when(x.retouchAt)]);
  return h('div', { class: 'p-pos' }, head, grid(a), x.notes.length ? h('p', { class: 'p-small' }, '注意：' + x.notes.join('；') + '。') : null);
}
function summary(rows, meta = []) {
  const d = rows.filter((r) => !r.pending), e = d.filter((r) => r.eligible), c = (l) => `${l.filter((r) => r.revived).length} / ${l.length}`;
  return h('div', { class: 'p-card' }, grid([['找到的 BTC、ETH 止損', String(rows.length)], ['15 分鐘後價格有回來', c(d)], ['其中符合插針復活條件', c(e)], ['回來後又碰止損', String(d.filter((r) => r.retouchAt).length)]]), ...meta.map((m) => h('p', { class: 'p-small' }, m)));
}
const APPROX = '判定價用 Binance USDC 永續與 Coinbase 的 1 分鐘開盤價平均，是近似值；你的止損是在 Hyperliquid 的價格觸發。';
let checking = false;
async function runCheck(a) {
  if (checking) return; checking = true; const out = $('#check-out'); out.dataset.used = 1; out.replaceChildren(h('p', {}, '正在讀取公開紀錄…')); let n = 0;
  try {
    const r = await checkAddress(a, () => { out.firstChild.textContent = `正在計算第 ${++n} 筆…`; });
    const m = []; if (r.records) m.push(`查到 ${r.records} 筆訂單狀態，範圍 ${when(r.from)} 至 ${when(r.to)}。${r.truncated ? '已達公開資料上限，更早的紀錄查不到。' : ''}`);
    for (const [k, v] of Object.entries(r.skipped)) m.push(`未計算 ${v} 筆：${k}。`); if (r.rows.length) m.push(APPROX);
    out.replaceChildren(r.records ? summary(r.rows, m) : h('p', {}, '這個地址沒有公開的訂單紀錄。'), ...r.rows.map(rowCard)); if (!r.rows.length && r.records) out.append(h('p', {}, '在可查範圍內，沒有能確認的 BTC 或 ETH 止損。'));
    if (r.records && !once.check) { once.check = 1; record({ kind: 'check', stops: r.rows.length > 0 }).catch(() => {}); }
  } catch (x) { out.replaceChildren(h('p', { class: 'p-msg bad' }, x.message)); } finally { checking = false; }
}
$('#csv').onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ''; const out = $('#check-out'); if (f) out.dataset.used = 1; if (!f) return; try { if (f.size > 1e6) throw new Error('檔案超過 1 MB'); const { stops, errors } = parseCsv(await f.text()); out.replaceChildren(h('p', {}, '計算中…')); const rows = []; for (const s of stops.slice(0, 50)) { try { rows.push(await enrich(s)); } catch (x) { rows.push({ ...s, pending: '價格資料讀取失敗：' + x.message }); } out.firstChild.textContent = `計算中 ${rows.length} / ${Math.min(50, stops.length)}`; }
    out.replaceChildren(summary(rows, [...errors.slice(0, 10), ...(stops.length > 50 ? ['一次只計算前 50 筆。'] : []), '止損由你提供，我們沒有核實。', APPROX]), ...rows.map(rowCard)); } catch (x) { out.replaceChildren(h('p', { class: 'p-msg bad' }, x.message)); }
};
const save = (n, t, ty) => { const u = URL.createObjectURL(new Blob([t], { type: ty })); h('a', { href: u, download: n }).click(); setTimeout(() => URL.revokeObjectURL(u), 1000); };
const template = () => save('stops-template.csv', 'coin,side,stop,triggered_at,entry,opened_at,size\nBTC,long,99000,2026-12-01 08:30,100000,2026-12-01 02:00,0.01\n', 'text/csv');

// ---- 模擬交易 ----
const ME = 'me'; let notice = '', net = {}, sim, feed, live = false, log = [], locked = false, dirty = false, seqId = 0;
const id = () => `${Date.now().toString(36)}-${++seqId}`, now = () => feed?.now() ?? Date.now();
const KEEP = ['triggered', 'revived', 'closed', 'opened', 'reduced', 'coverExpired', 'coverVoided', 'coverCancelled', 'funding', 'orderCancelled', 'alert', 'quote', 'shortfall', 'payout', 'tpSet', 'tpCancelled', 'orderAccepted', 'lpIssued', 'lpPaid', 'lpRefund', 'insSettle', 'coverOver', 'payoutCut'];
let msgTimer;
const msg = (t, bad, ms) => { const e = $('#order-msg'); clearTimeout(msgTimer); e.textContent = t; e.classList.toggle('bad', !!bad); if (ms) msgTimer = setTimeout(() => msg(''), ms); };
/** 桌面開倉只用按鈕下方那行；看不到那行時才跳通知。 */
const inline = () => wide.matches && tabNow === 'trade', ordOf = {};
function onEvent(e) {
  if (!KEEP.includes(e.type) || (e.type === 'orderAccepted' && !e.rest)) return; if (e.type === 'funding' && !sim?.e.open().length) return; log.push(e); if (log.length > 400) log.shift(); dirty = true; let m, key = e.pos, long = false, quiet = false;
  if (e.type === 'opened') { msg(`${e.limit ? '限價單' : ''}已用 ${px(e.px)} 成交`, false, 6000); m = (e.limit ? '限價單成交 ' : '模擬成交 ') + px(e.px); quiet = inline(); } if (e.type === 'tpSet') m = `${e.mkt} 止盈設在 ${px(e.tp)}。`; if (e.type === 'tpCancelled') m = `${e.mkt} 止盈已取消。`;
  if (e.type === 'orderCancelled' && e.rest) { key = e.id; m = e.why === 'user' ? '限價單已取消，保證金與預留費用已退回。' : e.why === 'expired' ? '限價單 24 小時沒成交，已自動取消，沒有收費。' : `限價單取消，沒有收費：${e.reason}`; long = e.why !== 'user'; }
  else if (e.type === 'orderCancelled') { m = '訂單取消：' + e.reason; key = ordOf[e.id] ?? e.id; long = true; if (!ordOf[e.id]) { msg(m, true); quiet = inline(); } }
  if (e.type === 'triggered') m = `${e.mkt} 碰到止損，虧損已鎖在 ${px(e.stop)}。${when(e.judgeAt)} 後判定。`;
  if (e.type === 'revived') m = `${e.mkt} 倉位已復活。仍可能再虧，請決定要不要處理。`; if (e.type === 'closed') m = `${e.mkt} ${WHY[e.why]}，損益 ${usd(e.pnl)}。`;
  const lp = lpToast(e); if (lp) { m = lp; key = e.id; long = true; } if (e.type === 'coverOver' && e.amt >= .005) { m = `${e.mkt} 賠付到達名目 10% 上限，超過的 ${usd(e.amt)} 由你的保證金承擔。`; long = true; } if (e.type === 'payoutCut') { m = `池子已沒有餘額，待付款少付 ${usd(e.amt)}。`; key = 'cut'; long = true; }
  if (e.type === 'reduced') m = `已減倉，損益 ${usd(e.pnl)}。`;
  if (e.type === 'triggered' || e.type === 'revived') focusId = e.pos; if (e.type === 'triggered' && !wide.matches && e.mkt === form.elements.mkt.value) { rp = null; setTf('1m'); }
  if (e.type === 'triggered' || e.type === 'revived' || (e.type === 'closed' && e.why !== 'user')) long = true;
  if (m) { if (!quiet) toast(m, key, long); if (notifyOn() && document.hidden) try { new Notification(BRAND.name + '（模擬）', { body: m }); } catch {} }
}
function newSim(saved) { sim = new PoolSim({ t: now(), on: onEvent, saved, macro: MACRO, macroUntil: MACRO_UNTIL }); if (saved) { sim.e.s.macro = MACRO; sim.e.s.macroUntil = MACRO_UNTIL; } else sim.do({ type: 'deposit', acct: ME, amt: 5000, t: now() }); }
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => localStorage.setItem(k, v) }; let savedAt = 0;
/** 有變動每 2 秒存一次；沒有變動也每分鐘存一次，池子的每日淨值才不會漏。 */
function persist() { if (sim && live && (dirty || Date.now() - savedAt > 60_000)) { dirty = false; savedAt = Date.now(); try { store.set(KEY, JSON.stringify({ sim: sim.save(), log })); } catch { notice = '瀏覽器空間不足，模擬紀錄無法保存。'; } } }
async function startLive() {
  if (live || locked) return; locked = true; const run = async () => {
    const z = readSave(store.get, store.set), note = saveNote(z.from); log = z.log;
    feed = new Feed({ onPair: (x) => { if (!sim) return; const { t, ...q } = x; sim.do({ type: 'pair', ...q, t }); if (sim.e.open().length || Object.keys(sim.e.s.orders).length) dirty = true; }, onVol: (x) => sim?.do({ type: 'vol', ...x }), onRate: (x) => sim?.do({ type: 'fundingRate', ...x }), onFunding: (x) => { if (sim && !sim.e.s.funding.done[x.mkt + x.time]) sim.do({ type: 'funding', ...x }); }, onStatus: (n, up) => { net[n] = up; } });
    newSim(z.sim ?? undefined); live = true; dirty = true; persist(); if (note) toast(note, 'save', true); if (sim.e.open((p) => p.acct === ME && p.status === 'waiting' && p.mkt === form.elements.mkt.value).length) { tf = '1m'; openChart(); } setInterval(render, 500); render(); setInterval(persist, 2000); addEventListener('pagehide', persist); await feed.start();
  };
  if (navigator.locks) navigator.locks.request('wick-sim', { ifAvailable: true }, async (l) => { if (!l) { notice = '模擬帳戶已在另一個分頁執行。請先關閉該分頁再重新整理。'; setInterval(render, 1000); render(); return; } await run(); return new Promise(() => {}); }); else run();
}

// ---- 展示用行情：幣安公開資料，只供看，和引擎用的價格分開 ----
const day = (t) => new Date(t).toLocaleString('zh-TW', { hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
let snapData = null; const mk = new Market({ onBar: (m, f, k) => { if (!demoOn && chart?.src === m + f) chart.live(k); } });

// ---- 真實行情回放：先用隨站附上的結果，再用最新行情重算 ----
let rpData = null, rp = null;
const rpEnd = (x) => (!x.revived ? '沒回來，以止損價結束' : x.retouchAt ? '復活，後來再碰止損' : rpData.at < x.openAt + P.cover.term ? '復活，24 小時內還沒再碰止損' : '復活，24 小時內沒有再碰止損');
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
  const d = rpData, head = h('h3', {}, '近期真實行情回放'); if (!d) return h('div', { class: 'p-replay' }, head, rpFail ? h('p', { class: 'p-small' }, '暫時讀不到歷史價格，5 分鐘內會再試。') : h('div', { class: 'p-skel', 'aria-label': '讀取中' }, Array.from({ length: 4 }, () => h('i'))));
  const short = (t) => when(t).slice(0, -3);
  const g = group(d.rows, rpEnd).slice(0, RULE.want), span = (l, k) => { const a = l.map((x) => x[k]), lo = Math.min(...a), hi = Math.max(...a); return lo === hi ? px(lo) : `${px(lo)} 至 ${px(hi)}`; }, num = (l, n, more) => h('span', {}, h('small', {}, l), ' ', h('b', {}, String(n)), more ? h('small', {}, more) : null);
  return h('div', { class: 'p-replay' }, h('div', { class: 'p-rh' }, head, h('b', {}, '真實行情回放，不是任何人的交易；以 1 分鐘價格近似')), h('p', { class: 'p-nums' }, num('碰到止損', d.total), num('復活', d.revived, `，其中 ${d.retouch} 筆又碰止損`), num('沒復活', d.total - d.revived)), h('p', { class: 'p-small' }, `每小時整點各開一筆 BTC、ETH 多空，止損 1.5%，不挑例子。統計 ${short(d.from)} 至 ${short(d.at)}；下面是最近 ${g.reduce((a, l) => a + l.length, 0)} 筆，同時觸發且結果相同的合併成一列。`),
    h('div', { class: 'p-scroll' }, h('table', { class: 'p-table p-rt' }, h('thead', {}, h('tr', {}, ['觸發時間', '市場', '入場價', '止損價', '判定時間', '判定價', '結果', ''].map((x) => h('th', { scope: 'col' }, x || h('span', { class: 'p-sr' }, '操作'))))), h('tbody', {}, g.map((l) => { const x = l[0]; return h('tr', { 'aria-current': l.some((y) => y.id === rp?.id) ? 'true' : null }, h('td', {}, short(x.trigAt)), h('td', {}, x.mkt + ' ', h('span', { class: x.side > 0 ? 'p-up' : 'p-down' }, SIDE[x.side]), l.length > 1 ? h('span', { class: 'p-badge p-n' }, l.length + ' 筆') : null), h('td', {}, span(l, 'entry')), h('td', {}, span(l, 'stop')), h('td', {}, short(x.judgeAt)), h('td', {}, px(x.judgePx)), h('td', {}, h('span', { class: 'p-badge' + (x.revived ? ' ok' : '') }, x.revived ? '復活' : '沒復活'), h('span', { class: 'p-res' }, x.revived ? rpEnd(x).slice(3) : '以止損價結束')), h('td', { class: 'p-act' }, h('button', { class: 'p-btn p-sm', type: 'button', 'data-k': 'rp' + x.id, 'aria-label': `在圖上看 ${x.mkt} ${SIDE[x.side]} ${short(x.trigAt)}${l.length > 1 ? '，' + l.length + ' 筆中的第一筆' : ''}`, on: { click: () => lookReplay(x) } }, '在圖上看'))); })))));
}
/** 帳戶在另一個分頁時：行情與回放照看，下單與帳戶停用。 */
function renderLocked() {
  ui()?.render(); if (!notice || wide.matches) return; const rk = `${rpData?.at}${rp?.id}`;
  if (!$('#v-log').hidden) paint($('#log-out'), rk, () => [h('p', {}, notice), replayView()]); if (!$('#v-risk').hidden) paint($('#risk-out'), String(!!snapData), () => [h('p', {}, notice), marketCard()]);
}
/** 風險頁的真實市場欄位；即時資料還沒到時用標了日期的快照。 */
function marketCard() {
  const s = sim?.e.s, t = now(); let snap = false; const rows = P.MARKETS.flatMap((m) => {
    const z = snapData?.markets[m].show, src = s?.src[m], live = src?.a && src?.b && t - Math.min(src.a.ts, src.b.ts) <= P.maxAge, dev = live ? s.dev[m] : z?.pair.dev, vr = s?.var[m] > 0 ? s.var[m] : z?.vol.v, f = s?.funding.rate[m] ?? z?.prem.rate; if (z && (!live || !(s?.var[m] > 0) || s?.funding.rate[m] === undefined)) snap = true;
    return [[`${m} 兩源價差`, dev], [`${m} 資金費率（8 小時）`, f, 4], [`${m} 近 24 小時波動率`, vr && Math.sqrt(vr * 1440), 2], [`${m} 當下復活費率`, vr && P.cover.mult * P.cover.k * Math.sqrt(vr * P.cover.waitMin)]].map(([a, x, d]) => [a, h('span', { class: 'sk' }, ...(x === undefined ? [] : [pct(x, d)]))]);
  });
  return h('div', { class: 'p-card' }, h('h2', {}, h('span', { class: 'p-badge ok' }, '真實行情'), ' 市場狀況'), grid(rows), h('p', { class: 'p-small' }, snap ? `部分數字還沒有即時資料，先顯示歷史快照（${day(snapData.at)}），不能用來下單。` : '來源：幣安 USDC 永續與 Coinbase 現貨。波動率是用 1 分鐘價格換算的一日標準差。'));
}

// ---- 下單面板 ----
const form = $('#order'); let focusId = null;
const num = (x) => +String(x ?? '').replace(/[,，\s]/g, '') || 0, cents = (x) => Math.round(x * 100) / 100;
/** base 是算止損、止盈的基準價：限價單用限價，市價單用現價。lim、tp 沒選是 null，選了但沒填是 0。 */
const val = () => {
  const f = new FormData(form), mkt = f.get('mkt'), side = +f.get('side'), p = sim?.e.px(mkt), dist = +f.get('dist') / 100, type = f.get('type'), lim = type === 'lim' ? cents(num(f.get('price'))) : null, base = type === 'lim' ? lim : p, k = f.get('tp');
  return { mkt, side, notional: +f.get('notional'), lev: +f.get('lev'), dist, px: p, type, lim, base, stop: base ? cents(base * (1 - side * dist)) : null, tpk: k, tp: k === 'c' ? cents(num(f.get('tpx'))) : +k ? (base ? cents(base * (1 + side * k / 100)) : null) : null };
};
const isCover = () => form.elements.method.value === 'cover';
const changed = () => render();
const pickMkt = (m) => { if (form.elements.mkt.value !== m) { form.elements.price.value = ''; form.elements.tpx.value = ''; if (form.elements.tp.value === 'c') form.elements.tp.value = '0'; } form.elements.mkt.value = m; focusId = null; msg(''); if (demoOn) stopDemo(); else openChart(); changed(); };
/** 切換市價／限價；第一次切到限價時先帶入現價，使用者再改。 */
const setType = (k) => { const f = form.elements; f.type.value = k; if (k === 'lim' && !f.price.value) { const p = sim?.e.px(f.mkt.value); if (p) f.price.value = p.toFixed(2); } msg(''); changed(); };
/** 止盈選「自訂」時先帶入原本的價格，沒有就用 2%。 */
const setTp = (k) => { const f = form.elements, v = val(); f.tp.value = k; if (k === 'c' && !(num(f.tpx.value) > 0)) { const x = v.tp || (v.base && v.base * (1 + v.side * .02)); if (x) f.tpx.value = x.toFixed(2); } msg(''); changed(); };
form.onsubmit = (e) => e.preventDefault();
function place(cover) {
  if (!live) return; const v = val(), t = now(), no = blockReason(sim.e, ME, v, cover); if (no) return render();
  if (Object.values(sim.e.s.orders).some((o) => o.acct === ME && o.type === 'open' && !o.rest)) return msg('上一張模擬單還在成交，請稍候。'); // 避免連按兩下變成兩筆
  const { mkt, side, notional, lev, stop } = v, base = { acct: ME, mkt, side, notional, lev, stop }, lim = v.type === 'lim';
  let quoteId; if (cover) { quoteId = id(); const q = sim.do({ type: 'quote', id: quoteId, ...base, t }); if (!q.ok) return msg(q.reason, true); }
  const oid = id(), r = sim.do({ type: 'open', id: oid, ...base, cover, quoteId, sentAt: t, t, ...(lim && { price: v.lim }), ...(v.tp && { tp: v.tp }) }); dirty = true; msg(!r.ok ? r.reason : lim ? '已掛單，等價格到就成交。' : '已收單，等待成交…', !r.ok, r.ok && lim ? 6000 : 0); if (r.ok) { focusId = null; if (demoOn) stopDemo(); rp = null; if (!inline()) toast(lim ? `已掛單，等價格到 ${px(v.lim)}。` : '已收單，等待成交。', oid); } render(); return r.ok;
}

// ---- K 線 ----
let chart, charts = {}, chartJob = {}, tries = 0, tf = '5m', demoOn = false;
const kState = (x) => ui()?.state(x);
/** 圖表另外載入：圖表庫壞掉時，下單與判定照常。 */
const spare = async (m, f) => (snapData = await mk.snapFile())?.markets[m].klines[f], getChart = () => {
  const d = wide.matches, k = d ? 'd' : 'p', st = (x) => { if (chart === charts[k]) kState(x); };
  return chartJob[k] ??= import((d ? './desk-chart.js?v=9' : './phone-chart.js?v=9') + (tries ? '&r=' + tries : '')).then((M) => {
    const u = d ? desk : phone; charts[k] = new (d ? M.DeskChart : M.PhoneChart)(u.plot, { onBar: () => u.bar(), onState: st, fallback: spare, ind: u.ind });
    if (wide.matches === d) { chart = charts[k]; u.setChart(chart); }
  }).catch((e) => { chartJob[k] = null; tries++; console.warn('圖表載入失敗', e.message); if (wide.matches === d) kState('error'); });
};
async function openChart(force) {
  if (demoOn) return; const m = form.elements.mkt.value ?? 'BTC'; mk.use(m, tf);
  if (!chart) { kState('loading'); await getChart(); if (!chart || demoOn) return; chart.active = tabNow === 'trade'; }
  const now = form.elements.mkt.value; if (force || chart.src !== now + tf) chart.load(now, tf);
}
const setTf = (x) => { tf = x; if (demoOn) stopDemo(); openChart(); render(); };
const flip = () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; try { localStorage.setItem('wick-theme', t); } catch {} Object.values(charts).forEach((x) => x.theme()); render(); };
function lookAt(x) { const p = typeof x === 'string' ? sim?.e.find(x) : x; if (!p) return; focusId = p.id; rp = null; if (p.status === 'waiting') tf = '1m'; form.elements.mkt.value = p.mkt; if (demoOn) stopDemo(); if (wide.matches) openChart(); else show('trade'); changed(); }

const act = (type, pos, x = {}) => { const i = id(); if (type === 'close') ordOf[i] = pos; const r = sim.do({ type, id: i, acct: ME, pos, ...x, t: now() }); dirty = true; if (!r.ok) toast(r.reason, pos, true); else if (type === 'close') toast('已收單，約 1 秒後成交。', pos); render(); };
const paint = (el, key, make) => { if (last[el.id] === key) return; last[el.id] = key; const f = el.contains(document.activeElement) ? document.activeElement.dataset?.k : null; el.replaceChildren(...[make()].flat()); if (f) el.querySelector(`[data-k="${f}"]`)?.focus(); };
function render() {
  if (!sim || !live) return renderLocked(); ui().render(); if (wide.matches) return; const t = now(), rk = `${rpData?.at}${rp?.id}`; // 桌面的紀錄與風險頁由 desk.js 自己畫
  if (!$('#v-log').hidden) paint($('#log-out'), String(log.at(-1)?.n) + log.length + rk, logView);
  if (!$('#v-risk').hidden) paint($('#risk-out'), Math.floor(t / 1000), () => riskView(t));
}

/** 倉位操作與確認文字，桌面與手機共用。 */
/** 止盈價不能用的原因，和引擎的檢查相同。 */
const tpWhy = (p, z) => { const m = sim.e.px(p.mkt), up = p.side > 0; return !(z > 0) ? '請輸入止盈價' : !m ? '等待價格，請稍候' : p.side * (z - p.entry) <= 0 || p.side * (z - m) <= 0 ? `止盈價須${up ? '高於' : '低於'}入場價與現價` : null; };
const cancelOrder = (oid) => { const r = sim.do({ type: 'cancelOrder', id: id(), acct: ME, order: oid, t: now() }); dirty = true; if (!r.ok) toast(r.reason, oid, true); render(); };
async function dropOrder(oid) {
  const o = sim?.e.s.orders[oid]; if (!o) return render(); const back = o.hold.margin + o.hold.feeMax + o.hold.res;
  if (await dialog({ title: `取消限價單：${o.mkt} ${SIDE[o.side]} ${usd(o.notional, 0)}`, warn: `還沒成交，取消不收費。退回保證金與預留費用 ${usd(back)}。`, ok: '取消這張單', no: '保留' }) !== null) cancelOrder(oid);
}
function ops(pid) {
  const p0 = sim.e.find(pid), name = `${p0.mkt} ${SIDE[p0.side]}`, sure = (o, f) => async () => { if (await dialog(o)) f(); };
  const mv = async () => { const x = await dialog({ title: `移動止損：${name}`, warn: ['active', 'revived'].includes(p0.cover?.status) ? '移動止損後，插針復活立即失效，之後只是一般止損。' : '', label: `新的止損價（目前 ${p0.stop ? px(p0.stop) : '未設定'}，現價 ${sim.e.px(p0.mkt) ? px(sim.e.px(p0.mkt)) : '等待價格'}）`, value: p0.stop ?? '', ok: '移動止損', check: (y) => { const z = +y, m = sim.e.px(p0.mkt); return !(z > 0) ? '請輸入大於 0 的價格' : z === p0.stop ? '和目前的止損價相同' : m && p0.side * (m - z) <= 0 ? `止損價須${p0.side > 0 ? '低於' : '高於'}現價` : null; } }); if (x !== null) act('moveStop', pid, { stop: +x }); };
  return { close: () => act('close', pid), half: () => act('close', pid, { frac: .5 }), mv, cancel: sure({ title: `取消插針復活：${name}`, warn: '取消後，這個倉位不能再加購，止損變成一般止損。', ok: '取消復活', no: '保留' }, () => act('cancelCover', pid)), giveUp: sure({ title: `放棄等待：${name}`, warn: '會立即以止損價結束，復活費不退。', ok: '放棄並結束', no: '繼續等' }, () => act('giveUp', pid)),
    tp: async () => { const x = await dialog({ title: `${p0.tp ? '修改' : '設定'}止盈：${name}`, label: `碰到就全部平倉，止損不變。止盈價（目前 ${p0.tp ? px(p0.tp) : '未設定'}，現價 ${sim.e.px(p0.mkt) ? px(sim.e.px(p0.mkt)) : '等待價格'}）`, value: p0.tp ?? cents(p0.entry * (1 + p0.side * .02)), ok: p0.tp ? '修改' : '設定', check: (y) => tpWhy(p0, num(y)) }); if (x !== null) act('setTp', pid, { tp: cents(num(x)) }); },
    tpx: sure({ title: `取消止盈：${name}`, warn: '倉位和止損不變，價格到止盈價時不會自動平倉。', ok: '取消止盈', no: '保留' }, () => act('setTp', pid, { tp: null })) };
}

function logView() {
  const j = log.filter((e) => ['triggered', 'revived', 'closed'].includes(e.type)).reverse(); if (!j.length) return [h('p', { class: 'p-empty' }, '你還沒有自己的判定紀錄。開一筆模擬單後，會排在最前面。'), replayView()];
  return [h('div', { class: 'p-scroll' }, h('table', { class: 'p-table p-jt' }, h('thead', {}, h('tr', {}, ...['時間', '事件', '止損價', '採用價', 'Binance', 'Coinbase', '損益／費用'].map((x) => h('th', { scope: 'col' }, x)))), h('tbody', {}, j.map((e) => { const p = sim.e.find(e.pos); return h('tr', {}, h('td', {}, when(e.judgedAt ?? e.t)), h('td', {}, `${e.mkt} ${e.type === 'triggered' ? '觸發，虧損鎖定' : e.type === 'revived' ? '復活' : WHY[e.why]}`), h('td', {}, p?.stop ? px(p.stop) : '未設定'), h('td', {}, px(e.type === 'closed' ? e.refPx ?? e.px : e.px)), h('td', {}, e.src ? px(e.src[0]) : '未記錄'), h('td', {}, e.src ? px(e.src[1]) : '未記錄'), h('td', {}, e.type === 'triggered' ? '復活費 ' + usd(e.fee) : e.type === 'closed' ? signed(e.pnl) : '不另收費')); })))), replayView()];
}
function riskView(t) {
  const tag = () => h('span', { class: 'p-badge' }, '模擬'), e = sim.e, u = e.coverUsage(), bar = (a, b) => `${usd(a, 0)} / ${usd(b, 0)}`;
  return [marketCard(), ...POOL.keys.map((k) => { const x = poolStat(e, k, ME); return h('div', { class: 'p-card' }, h('h2', {}, tag(), ' ' + x.name), grid([['狀態', x.state], ['池子淨值', usd(x.nav)], ['今日變化', pct(x.day)], ['鏈上金庫（模擬）', usd(x.cash)], ['對沖場所（模擬）', usd(x.hedge)], ...x.rows.map(([a, b, c]) => [a, bar(b, c)]), ...x.pos]), k === 'INS' ? h('p', { class: 'p-small' }, '每張保障最多賠名目的 10%，售出時先全額鎖住。鎖不住就停售，已售出的仍照原條件付。') : null); }), h('div', { class: 'p-card' }, h('h2', {}, tag(), ' 插針復活額度'), grid([['做多已售', bar(u.long, u.sideCap)], ['做空已售', bar(u.short, u.sideCap)], ['合計已售', bar(u.total, u.totalCap)], ['已鎖賠付款', bar(u.reserve, u.reserveCap)], ['等待判定', String(e.open((p) => p.status === 'waiting').length) + ' 筆'], ['今日損益', usd(e.s.coverDay)]])), h('p', { class: 'p-small' }, '三個池各自的錢不互相借用，只有插針復活的賠付從 INS 池付給市場池。這個模擬完全在你的瀏覽器執行。正式系統由營運方控制暫停與升級，並非去中心化，也不保本。')];
}
$('#export').onclick = () => save('wick-sim-log.json', JSON.stringify({ note: '模擬紀錄，非真實資金', formula: P.VERSION, log, positions: sim ? { ...sim.e.s.pos, ...sim.e.s.done } : {}, pools: sim ? Object.fromEntries(POOL.keys.map((k) => [k, { hist: sim.e.pool(k).s.hist, mine: sim.e.holding(ME, k) }])) : {} }, null, 1), 'application/json');
$('#reset').onclick = async () => { if (!live || !await dialog({ title: '重設模擬帳戶？', warn: '會清除這個瀏覽器的模擬倉位、SBLP 份額與紀錄，無法復原。', ok: '清除並重設' })) return; focusId = null; const old = sim; log = []; for (const k of [KEY, OLD]) try { localStorage.removeItem(k); } catch {} newSim();
  for (const k of POOL.keys) { const a = old.e.pool(k).s, b = sim.e.pool(k).s; for (const f of ['var', 'var15', 'varAt', 'qp', 'src', 'dev', 'min']) if (a[f]) b[f] = structuredClone(a[f]); Object.assign(b.funding.rate, a.funding.rate); } earn.reset(); dirty = true; msg(''); persist(); render(); };
const ask = () => { if (wide.matches) show('rules'); $('#intent').scrollIntoView({ block: 'nearest' }); $('#intent').focus(); };
const NK = 'wick-notify', pref = (v) => { try { if (v === undefined) return localStorage.getItem(NK); localStorage.setItem(NK, v); } catch { return null; } }; function notifyOn() { return window.Notification?.permission === 'granted' && pref() !== '0'; }
const notify = $('#notify').onclick = async () => { if (!window.Notification) return toast('這個瀏覽器不支援通知，頁面內仍會提示。'); const r = await Notification.requestPermission(); if (r === 'granted') pref('1'); toast(r === 'granted' ? '通知已開啟。頁面需保持開啟。' : '通知未開啟，頁面內仍會提示。'); render(); };

// ---- 意願表單 ----
let choice = null;
$$('[data-choice]').forEach((b) => { b.onclick = async () => { choice = b.dataset.choice; $$('[data-choice]').forEach((x) => x.setAttribute('aria-pressed', x === b)); const m = $('#intent-msg'); if (once.choice) { m.textContent = '這次已記錄過你的選擇。'; return; } const v = val(); m.textContent = '記錄中…'; try { const r = await record({ kind: 'choice', choice, mkt: v.mkt, side: v.side, bucket: v.notional <= 200 ? '<=200' : v.notional <= 500 ? '<=500' : '<=1000', checked: !!once.check }); sid = r.id; once.choice = 1; m.textContent = '已匿名記錄，謝謝。'; $('#contact').hidden = false; } catch (e) { m.textContent = '沒有記錄成功：' + e.message; } }; });
$('#contact').onsubmit = async (e) => { e.preventDefault(); const f = new FormData(e.target), m = $('#intent-msg'), c = f.get('contact').trim(); if (!c) return void (m.textContent = '沒有填寫聯絡方式，不需要送出。'); if (!f.get('consent')) return void (m.textContent = '請先勾選同意，或直接略過。'); const b = $('button', e.target); b.disabled = true; try { await record({ kind: 'contact', contact: c, consent: true, choice, ref: sid, checked: !!once.check, website: f.get('website') }); e.target.reset(); e.target.hidden = true; m.textContent = '已收到。只會用來通知測試進度。'; } catch (x) { m.textContent = x.message; b.disabled = false; } };

// ---- 示範劇本 ----
const DEMO = { back: [[0, 100000], [90, 99400], [100, 98500], [104, 98100], [108, 98900], [112, 99300], [115, 99600], [130, 100200], [200, 100600]], gone: [[0, 100000], [90, 99400], [100, 98500], [106, 98000], [115, 98300], [150, 97600], [200, 97200]], again: [[0, 100000], [90, 99400], [100, 98500], [108, 98900], [115, 99600], [140, 99700], [170, 98800], [200, 98200]] };
let demoTimer; const at = (p, m) => { const i = p.findIndex((x) => x[0] >= m); if (i <= 0) return p[0][1]; const [a, x] = p[i - 1], [b, y] = p[i]; return x + (y - x) * (m - a) / (b - a); };
let demoView = null; // 桌面圖上正在播放的示範：{ ov, lines }
function stopDemo() { clearInterval(demoTimer); demoOn = false; demoView = null; openChart(true); render(); }
async function runDemo(kind) {
  clearInterval(demoTimer); const path = DEMO[kind], T = Date.UTC(2026, 0, 5, 1), ev = [], d = new PoolSim({ t: T, on: (e) => ev.push(e) }), N = 400; const p = (m, s = 0) => { const t = T + m * 60_000 + s, x = at(path, m); d.do({ type: 'pair', mkt: 'BTC', a: { px: x, ts: t }, b: { px: x, ts: t }, t }); };
  const v = .0024 ** 2 / 15; d.do({ type: 'vol', mkt: 'BTC', v, v15: v, t: T }); d.do({ type: 'deposit', acct: 'd', amt: 1000, t: T }); p(0); const o = { acct: 'd', mkt: 'BTC', side: 1, notional: N, lev: 5, stop: 99000, t: T }; d.do({ type: 'quote', id: 'q', ...o }); d.do({ type: 'open', id: 'o', cover: true, quoteId: 'q', ...o }); p(0, 1000);
  const big_ = wide.matches; if (big_) { demoOn = true; rp = null; demoView = { ov: null, lines: [] }; if (!chart) await getChart(); if (chart) { ++chart.seq; clearTimeout(chart.timer); chart.src = null; } } const chart_ = big_ ? chart : null; // 手機的示範只有文字過程
  const off = -new Date().getTimezoneOffset() * 60, cd = (m) => { const a = at(path, m - 1), z = at(path, m); return { time: T / 1000 + (m - 1) * 60 + off, open: a, close: z, high: Math.max(a, z), low: Math.min(a, z) }; }; let m = 1; chart_?.demo([]);
  const draw = () => { if (!chart_) return; const z = d.e.find('o'), live = z.status !== 'closed'; demoView = { ov: overlayOf(z, d.e.s.t), lines: live ? [{ px: z.entry, title: '做多入場', color: 'secondary', loose: true }, { px: z.stop, title: '止損', color: 'accent' }] : [{ px: z.stop, title: '止損', color: 'accent' }] }; render(); };
  const list = h('ol', { class: 'p-list' }, h('li', {}, `以 100,000 做多 ${usd(N, 0)}，止損 99,000，復活費率鎖定 0.24%。`)); $('#demo-out').replaceChildren(list); let seen = ev.length; const say = (e) => ({ triggered: () => `碰到止損。虧損鎖在 ${usd(N * .01, 0)}，收復活費 ${usd(e.fee)}，開始等 15 分鐘。`, revived: () => `15 分鐘後價格 ${px(e.px)}，高於止損價。倉位還原，帳面 ${usd((e.px / 100000 - 1) * N)}。`, closed: () => `${WHY[e.why]}，虧損 ${usd(-e.pnl)}。` })[e.type]?.();
  const step = () => { for (let i = 0; i < 2 && m <= 200; i++, m++) { p(m, 2000); chart_?.push(cd(m)); } draw(); for (; seen < ev.length; seen++) { const x = say(ev[seen]); if (x) list.append(h('li', {}, `第 ${Math.round((ev[seen].t - T) / 60_000)} 分鐘：${x}`)); } if (m > 200) { clearInterval(demoTimer); const z = d.e.s.pos.o; if (z) list.append(h('li', {}, `示範結束：倉位還在，未實現損益 ${usd(d.e.upnl(z, d.e.px('BTC')))}。之後仍可能再碰止損。`)); return false; } return true; };
  if (still.matches) while (step()); else demoTimer = setInterval(step, 100);
}
$$('[data-demo]').forEach((b) => { b.onclick = () => runDemo(b.dataset.demo); });

// ---- SBLP 示範：排隊、下一個台北 08:00 按淨值成交、自有資金先賠、等 4 天、三池各算各的 ----
$('#lp-demo').onclick = () => {
  const D = P.DAY; let t = Date.UTC(2026, 0, 5, 1); const T0 = Math.floor(t / D), rows = [], day = () => Math.floor(t / D) - T0 + 1;
  const d = new PoolSim({ t, on: (e) => { const m = { lpIssued: () => `台北時間 08:00 成交，拿到 ${e.shares.toFixed(2)} 份，每份 ${usd(e.price, 4)}。`, lpPaid: () => `台北時間 08:00 付款 ${usd(e.amt)}${e.partial ? '，錢不夠，其餘繼續排隊。' : '，全部付清。'}` }[e.type]; if (m) rows.push([day(), m()]); } });
  const tick = () => { for (let i = 0; i < 3; i++) for (const [m, x] of [['BTC', 100000], ['ETH', 4000]]) d.do({ type: 'pair', mkt: m, a: { px: x, ts: t }, b: { px: x, ts: t }, t }); }, next = () => { t = (Math.floor(t / D) + 1) * D + 1000; tick(); }, c = (type, x) => d.do({ type, id: 'l' + type, acct: 'lp', t, ...x }), me = () => d.e.holding('lp', 'BTC'), nav = (k) => usd(d.e.pool(k).nav(), 0);
  tick(); c('deposit', { amt: 5000 }); c('lpBuy', { pool: 'BTC', amt: 5000 }); rows.push([1, '申請買 $5,000 的 SBLP-BTC。先排隊，不能挑價格。']); next();
  const [eth, ins] = [nav('ETH'), nav('INS')]; d.e.pool('BTC').s.pool.cash -= 500; next(); rows.push([day(), `假設 BTC 池虧 $500。營運方自有資金先賠，你的份額值 ${usd(me().value)}。ETH 池仍是 ${eth}，INS 池仍是 ${ins}。`]);
  c('lpSell', { pool: 'BTC', shares: me().shares }); rows.push([day(), '申請全部賣出。滿 4 天後的下一個 08:00 付款，等待期間仍承擔池子盈虧。']); for (let i = 0; i < 6; i++) next();
  $('#lp-out').replaceChildren(h('ol', { class: 'p-list' }, rows.map(([n, m]) => h('li', {}, `第 ${n} 天：${m}`))), h('p', { class: 'p-small' }, '自有資金賠完後，SBLP 持有人就會虧損。付款可能分批，不保本。'));
};

$('#bt').append(h('thead', {}, h('tr', {}, ...['組別', '24 小時觸發', '首次復活', '復活後又碰止損', '平均收費'].map((x) => h('th', { scope: 'col' }, x)))), h('tbody', {}, ...P.MARKETS.flatMap((m) => [1, 2].map((d) => { const b = BACKTEST[m][d]; return h('tr', {}, h('td', {}, `${m} ${d}%`), ...[b.trig, b.revive, b.retouch].map((x) => h('td', {}, pct(x, 1))), h('td', {}, pct(b.fee))); }))));

// ---- 畫面：手機在 phone.js、桌面在 desk.js，共用同一套狀態與操作 ----
const pages = { log: $('#v-log'), risk: $('#v-risk'), rules: $('#v-rules'), out: $('#check-out') }, slots = { out: pages.out, demo: $('#demo-out'), intent: $('#intent'), lp: $('#lp-card') };
/** 沒有顯示的共用區塊放回原位。 */
const home = (k, el) => $(`[data-home="${k}"]`).append(el);
let earn; const ctx = {
  form, mk, wide, ME, toasts: $('#toasts'), net, pages, slots, home, now, val, isCover, changed, act, place: () => place(isCover()), ops, tpWhy, run: (cmd) => { const r = sim.do({ id: id(), acct: ME, ...cmd, t: now() }); dirty = true; persist(); return r; }, cancelOrder, dropOrder, lookAt, lookReplay: (k) => { const x = rpData?.rows.find((r) => r.id === k); if (x) lookReplay(x); }, rpEnd: (x) => rpEnd(x), openChart, setTf, pickMkt, setType, setTp, notifyOn, tpl: template, checkAddr: runCheck, theme: flip, runDemo, stopDemo,
  get sim() { return live ? sim : null; }, get feed() { return feed; }, get log() { return log; }, get notice() { return notice; }, get focusId() { return focusId; }, get tf() { return tf; }, get rp() { return rp; }, get rpData() { return rpData; }, get rpFail() { return rpFail; }, get snapData() { return snapData; }, get demo() { return demoOn ? demoView : null; },
  get checked() { return !!pages.out.dataset.used; }, get asked() { return !!once.choice || !log.some((l) => l.type === 'opened'); },
  msg: () => ({ text: $('#order-msg').textContent, bad: $('#order-msg').classList.contains('bad') }), clear: () => msg(''), show: (n) => show(n, true, true), leaveReplay, unuse: () => { delete pages.out.dataset.used; pages.out.replaceChildren(); render(); },
  ask, notify: () => { if (notifyOn()) { pref('0'); render(); } else notify(); }, reset: () => $('#reset').click(), csv: () => $('#csv').click(), export: () => $('#export').click(),
};
earn = ctx.earn = createEarn(ctx); phone = createPhone(ctx); desk = createDesk(ctx);
const hash = () => { const n = location.hash.slice(1), k = ALIAS[n] ?? n; return NAMES.includes(k) ? k : null; };
/** 寬度跨過 1000px：停掉另一邊的圖表，把共用區塊搬回來。 */
const layout = () => { for (const [k, el] of Object.entries({ ...pages, ...slots })) home(k, el); };
wide.addEventListener('change', () => { if (demoOn) { clearInterval(demoTimer); demoOn = false; demoView = null; } const o = chart; if (o) { ++o.seq; clearTimeout(o.timer); o.src = null; } chart = charts[wide.matches ? 'd' : 'p']; if (chart) ui().setChart(chart); last = {}; layout(); show(hash() ?? 'trade', false); });
addEventListener('hashchange', () => { const n = hash(); if (n) show(n, false); });
replay();
show(hash() ?? 'trade', false);
