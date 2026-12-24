import { P, BACKTEST } from './core/params.js';
import { Sim } from './core/sim.js';
import { Feed } from './core/feed.js';
import { checkAddress, parseCsv, enrich } from './core/checker.js';
import { INTENT_URL, MACRO, MACRO_UNTIL } from './config.js';
import { SIDE, WHY, usd, signed, px, pct, dur, ctaText, coverRate, compare, blockReason, gapOf, overlayOf, focusOf, draft, liqQuote, liqText, retouchNote } from './view.js?v=5';
import { Market, ladder, spreadOf, big } from './market.js?v=5';
import { load as loadReplay, overlay as replayOverlay, group } from './replay.js?v=5';
import { BRAND, logo } from './brand.js?v=5';
import { createPhone } from './phone.js?v=5';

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
/** 方向鍵、Home、End 可切換；一次只有選中的分頁在 Tab 順序內。 */
const tablist = (bs, pick) => bs.forEach((b, i) => { b.onclick = () => pick(b); b.onkeydown = (e) => { const j = { ArrowRight: i + 1, ArrowLeft: i - 1 + bs.length, Home: 0, End: bs.length - 1 }[e.key]; if (j === undefined) return; e.preventDefault(); const n = bs[j % bs.length]; n.focus(); pick(n); }; });
const select = (bs, on, pre, k) => { for (const b of bs) { const y = b === on; b.setAttribute('aria-selected', y); b.tabIndex = y ? 0 : -1; $(pre + b.dataset[k]).hidden = !y; } };
const tabs = $$('[data-tab]'), btabs = $$('[data-btab]'), ktabs = $$('[data-ktab]'); let last = {};
const NAMES = [...tabs.map((b) => b.dataset.tab), 'pos', 'more']; let phone;
/** 桌面分頁與手機頁面共用網址；手機的「倉位」「更多」在桌面都是交易頁。own：手機版自己切的，不再通知它。 */
function show(n, push = true, own) { const d = n === 'pos' || n === 'more' ? 'trade' : n, b = tabs.find((x) => x.dataset.tab === d); select(tabs, b, '#v-', 'tab'); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); $('#app').classList.toggle('trade', d === 'trade'); if (push) history.replaceState(null, '', '#' + n); if (!push || d !== 'trade') scrollTo(0, 0); if (!own && !wide.matches) phone.go(n); if (d !== 'check' && d !== 'rules') { $('#app').classList.add('on'); startLive(); } if (d === 'trade') openChart(); if (chart) chart.active = d === 'trade'; if (d === 'risk') { mk.snapFile().then((s) => { snapData = s; render(); }); if (!$('#lp-out').firstChild) $('#lp-demo').click(); } render(); }
const showB = (n) => { select(btabs, btabs.find((x) => x.dataset.btab === n), '#b-', 'btab'); if (!wide.matches) $('#b-demo').hidden = false; render(); };
tablist(tabs, (b) => show(b.dataset.tab)); tablist(btabs, (b) => showB(b.dataset.btab));
const showK = (n) => { select(ktabs, ktabs.find((x) => x.dataset.ktab === n), '#k-', 'ktab'); paintMkt(); }; tablist(ktabs, (b) => showK(b.dataset.ktab));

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
$('#addr-form').onsubmit = (e) => { e.preventDefault(); runCheck($('#addr').value.trim()); }; let checking = false;
async function runCheck(a) {
  if (checking) return; checking = true; const out = $('#check-out'), b = $('#addr-form button'); out.dataset.used = 1; b.disabled = true; out.replaceChildren(h('p', {}, '正在讀取公開紀錄…')); let n = 0;
  try {
    const r = await checkAddress(a, () => { out.firstChild.textContent = `正在計算第 ${++n} 筆…`; });
    const m = []; if (r.records) m.push(`查到 ${r.records} 筆訂單狀態，範圍 ${when(r.from)} 至 ${when(r.to)}。${r.truncated ? '已達公開資料上限，更早的紀錄查不到。' : ''}`);
    for (const [k, v] of Object.entries(r.skipped)) m.push(`未計算 ${v} 筆：${k}。`); if (r.rows.length) m.push(APPROX);
    out.replaceChildren(r.records ? summary(r.rows, m) : h('p', {}, '這個地址沒有公開的訂單紀錄。'), ...r.rows.map(rowCard)); if (!r.rows.length && r.records) out.append(h('p', {}, '在可查範圍內，沒有能確認的 BTC 或 ETH 止損。'));
    if (r.records && !once.check) { once.check = 1; record({ kind: 'check', stops: r.rows.length > 0 }).catch(() => {}); }
  } catch (x) { out.replaceChildren(h('p', { class: 'p-msg bad' }, x.message)); } finally { b.disabled = false; checking = false; }
}
$('#csv').onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ''; const out = $('#check-out'); if (f) out.dataset.used = 1; if (!f) return; try { if (f.size > 1e6) throw new Error('檔案超過 1 MB'); const { stops, errors } = parseCsv(await f.text()); out.replaceChildren(h('p', {}, '計算中…')); const rows = []; for (const s of stops.slice(0, 50)) { try { rows.push(await enrich(s)); } catch (x) { rows.push({ ...s, pending: '價格資料讀取失敗：' + x.message }); } out.firstChild.textContent = `計算中 ${rows.length} / ${Math.min(50, stops.length)}`; }
    out.replaceChildren(summary(rows, [...errors.slice(0, 10), ...(stops.length > 50 ? ['一次只計算前 50 筆。'] : []), '止損由你提供，我們沒有核實。', APPROX]), ...rows.map(rowCard)); } catch (x) { out.replaceChildren(h('p', { class: 'p-msg bad' }, x.message)); }
};
const save = (n, t, ty) => { const u = URL.createObjectURL(new Blob([t], { type: ty })); h('a', { href: u, download: n }).click(); setTimeout(() => URL.revokeObjectURL(u), 1000); };
const template = () => save('stops-template.csv', 'coin,side,stop,triggered_at,entry,opened_at,size\nBTC,long,99000,2026-12-01 08:30,100000,2026-12-01 02:00,0.01\n', 'text/csv'); $('#csv-tpl').onclick = template;

// ---- 模擬交易 ----
const KEY = 'wick-sim-v1', ME = 'me'; let notice = '', net = {}, sim, feed, live = false, log = [], locked = false, dirty = false, seqId = 0;
const id = () => `${Date.now().toString(36)}-${++seqId}`, now = () => feed?.now() ?? Date.now();
const KEEP = ['triggered', 'revived', 'closed', 'opened', 'reduced', 'coverExpired', 'coverVoided', 'coverCancelled', 'funding', 'orderCancelled', 'alert', 'quote', 'shortfall', 'payout'];
let msgKeep = false, msgTimer; // keep：下單進行中或剛成交，不被「不能下單」的提示清掉
const msg = (t, bad, keep, ms) => { const e = $('#order-msg'); clearTimeout(msgTimer); msgKeep = !!keep; e.textContent = t; e.classList.toggle('bad', !!bad); if (ms) msgTimer = setTimeout(() => msg(''), ms); };
/** 桌面開倉只用按鈕下方那行；看不到那行時才跳通知。 */
const inline = () => wide.matches && !$('#v-trade').hidden, ordOf = {};
function onEvent(e) {
  if (!KEEP.includes(e.type)) return; if (e.type === 'funding' && !sim?.e.open().length) return; log.push(e); if (log.length > 400) log.shift(); dirty = true; let m, key = e.pos, long = false, quiet = false;
  if (e.type === 'opened') { msg(`已用 ${px(e.px)} 成交`, false, true, 6000); m = '模擬成交 ' + px(e.px); quiet = inline(); } if (e.type === 'orderCancelled') { m = '訂單取消：' + e.reason; key = ordOf[e.id] ?? e.id; long = true; if (!ordOf[e.id]) { msg(m, true, true); quiet = inline(); } }
  if (e.type === 'triggered') m = `${e.mkt} 碰到止損，虧損已鎖在 ${px(e.stop)}。${when(e.judgeAt)} 後判定。`;
  if (e.type === 'revived') m = `${e.mkt} 倉位已復活。仍可能再虧，請決定要不要處理。`; if (e.type === 'closed') m = `${e.mkt} ${WHY[e.why]}，損益 ${usd(e.pnl)}。`;
  if (e.type === 'reduced') m = `已減倉，損益 ${usd(e.pnl)}。`;
  if (e.type === 'triggered' || e.type === 'revived') focusId = e.pos; if (e.type === 'triggered' && !wide.matches && e.mkt === form.elements.mkt.value) { rp = null; setTf('1m'); }
  if (e.type === 'triggered' || e.type === 'revived' || (e.type === 'closed' && e.why !== 'user')) long = true;
  if (m) { if (!quiet) toast(m, key, long); if (notifyOn() && document.hidden) try { new Notification(BRAND.name + '（模擬）', { body: m }); } catch {} }
}
function newSim(saved) { sim = new Sim({ t: now(), on: onEvent, saved, macro: MACRO, macroUntil: MACRO_UNTIL }); sim.on = onEvent; if (saved) { sim.e.s.macro = MACRO; sim.e.s.macroUntil = MACRO_UNTIL; } else sim.do({ type: 'deposit', acct: ME, amt: 5000, t: now() }); }
function persist() { if (sim && live && dirty) { dirty = false; try { localStorage.setItem(KEY, JSON.stringify({ sim: sim.save(), log })); } catch { notice = '瀏覽器空間不足，模擬紀錄無法保存。'; } } }
async function startLive() {
  if (live || locked) return; locked = true; const run = async () => {
    let z = null; try { z = JSON.parse(localStorage.getItem(KEY)); } catch {} log = z?.log ?? []; 
    feed = new Feed({ onPair: (x) => { if (!sim) return; const { t, ...q } = x; sim.do({ type: 'pair', ...q, t }); if (sim.e.open().length) dirty = true; }, onVol: (x) => sim?.do({ type: 'vol', ...x }), onRate: (x) => sim?.do({ type: 'fundingRate', ...x }), onFunding: (x) => { if (sim && !sim.e.s.funding.done[x.mkt + x.time]) sim.do({ type: 'funding', ...x }); }, onStatus: (n, up) => { net[n] = up; } });
    try { newSim(z?.sim); } catch { newSim(); log = []; } live = true; if (sim.e.open((p) => p.acct === ME && p.status === 'waiting' && p.mkt === form.elements.mkt.value).length) { tf = '1m'; openChart(); } setInterval(render, 500); render(); setInterval(persist, 2000); addEventListener('pagehide', persist); await feed.start();
  };
  if (navigator.locks) navigator.locks.request('wick-sim', { ifAvailable: true }, async (l) => { if (!l) { notice = '模擬帳戶已在另一個分頁執行。請先關閉該分頁再重新整理。'; set($('#why'), notice); $('#cta').setAttribute('aria-disabled', true); set($('#s-a'), '此分頁未連接價格'); $('#s-b').hidden = true; $('#s-t').hidden = true; set($('#bal'), '在另一分頁'); $('#order-info').hidden = true; $('#positions').replaceChildren(h('p', { class: 'p-empty' }, notice)); setInterval(render, 1000); render(); return; } await run(); return new Promise(() => {}); }); else run();
}

// ---- 展示用行情：幣安公開資料，只供看，和引擎用的價格分開 ----
const day = (t) => new Date(t).toLocaleString('zh-TW', { hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }), hms = (t) => new Date(t).toLocaleTimeString('zh-TW', { hour12: false });
let snapData = null; const mk = new Market({ onBar: (m, f, k) => { if (!demoOn && chart?.src === m + f) chart.live(k); } });
const fx = (x, d) => x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }), cells = (cls, n) => h('div', { class: 'p-lv ' + cls, role: 'row' }, Array.from({ length: n }, () => h('span', { role: 'cell', class: 'sk' })));
const DEEP = 10, heads = (...l) => h('div', { class: 'p-lv p-lh', role: 'row' }, l.map((x) => h('span', { role: 'columnheader' }, x))), asks = Array.from({ length: DEEP }, () => cells('down', 3)), bids = Array.from({ length: DEEP }, () => cells('up', 3)), prints = Array.from({ length: 40 }, () => cells('', 3)), mid = h('p', { class: 'p-mid sk' });
$('#k-book').append(h('div', { class: 'p-asks', role: 'table', 'aria-label': '賣單，由近到遠' }, heads('賣價', '數量', '累計'), h('div', { class: 'p-lvs', role: 'rowgroup' }, asks)), mid, h('div', { class: 'p-bids', role: 'table', 'aria-label': '買單，由近到遠' }, heads('買價', '數量', '累計'), h('div', { class: 'p-lvs', role: 'rowgroup' }, bids)));
$('#k-trades').append(h('div', { role: 'table', 'aria-label': '最新成交' }, heads('成交價', '數量', '時間'), h('div', { class: 'p-lvs', role: 'rowgroup' }, prints)));
/** 來源標示：即時只寫來源；延遲寫最後更新時間；快照寫日期。 */
function source(el, m, keys, name) {
  const l = keys.filter((k) => mk.d[m][k]).map((k) => ({ st: mk.state(m, k), at: mk.d[m][k].at })), w = (s) => l.filter((x) => x.st === s), n = w('snap')[0], late = w('late').sort((a, b) => a.at - b.at)[0], some = (s) => (w(s).length < l.length ? '部分' : ''); el.dataset.st = n ? 'snap' : late ? 'late' : l.length ? 'live' : 'load';
  set(el, n ? (name === '幣安' ? `快照 ${day(n.at).slice(5, 10)}` : `${some('snap')}歷史快照 ${day(n.at)}`) : late ? name === '幣安' ? `延遲 ${hms(late.at)}` : `${name}・${some('late')}已延遲 ${hms(late.at)}` : l.length ? `${name}・即時` : `${name}・讀取中`);
}
function paintMkt() {
  if (!wide.matches || $('#v-trade').hidden) return; const m = form.elements.mkt.value, d = mk.d[m], u = m === 'BTC' ? 1 : 2, put = (id, k, t, cls = '') => { const e = $(id); if (d[k]) { set(e, t(d[k].v)); e.className = 'sk ' + (typeof cls === 'function' ? cls(d[k].v) : cls); e.dataset.st = mk.state(m, k); } else set(e, ''); };
  source($('#m-src'), m, ['tick', 'prem', 'oi', 'ratio'], '幣安行情'); const tab = $('#k-book').hidden ? 'trades' : 'book'; source($('#b-src'), m, [tab], '幣安');
  put('#m-chg', 'tick', (x) => (x.chg > 0 ? '+' : '') + pct(x.chg, 2), (x) => (x.chg > 0 ? 'p-up' : x.chg < 0 ? 'p-down' : '')); put('#m-high', 'tick', (x) => fx(x.high, u)); put('#m-low', 'tick', (x) => fx(x.low, u)); put('#m-vol', 'tick', (x) => big(x.vol));
  put('#m-mark', 'prem', (x) => fx(x.mark, u)); put('#m-index', 'prem', (x) => fx(x.index, u)); put('#m-fund', 'prem', (x) => pct(x.rate, 4) + (x.next > Date.now() ? '／' + dur(x.next - Date.now()) : '')); if (d.prem) put('#m-oi', 'oi', (x) => big(x.qty * d.prem.v.mark)); put('#m-ratio', 'ratio', (x) => `${pct(x.long, 1)}／${pct(x.short, 1)}`);
  if (tab === 'book' && d.book) {
    const a = ladder(d.book.v.asks, DEEP), b = ladder(d.book.v.bids, DEEP), top = Math.max(a.at(-1)?.sum ?? 0, b.at(-1)?.sum ?? 0) || 1, sp = spreadOf(d.book.v);
    for (const [els, l] of [[asks, a], [bids, b]]) els.forEach((e, i) => { const x = l[i]; e.hidden = !x; if (!x) return; set(e.children[0], fx(x.px, u)); set(e.children[1], fx(x.q, 3)); set(e.children[2], fx(x.sum, 3)); e.style.setProperty('--d', (x.sum / top).toFixed(3)); });
    set(mid, sp ? `價差 ${fx(sp.abs, u)}（${pct(sp.pct, 4)}）` : '');
  }
  if (tab === 'trades' && d.trades) prints.forEach((e, i) => { const x = d.trades.v[i]; e.hidden = !x; if (!x) return; e.className = 'p-lv ' + (x.sell ? 'down' : 'up'); set(e.children[0], fx(x.px, u)); set(e.children[1], fx(x.q, 3)); set(e.children[2], hms(x.t)); });
}

// ---- 真實行情回放：先用隨站附上的結果，再用最新行情重算 ----
let rpData = null, rp = null, rpOff = false; try { rpOff = localStorage.getItem('wick-replay-off') === '1'; } catch {}
const rpEnd = (x) => (!x.revived ? '沒回來，以止損價結束' : x.retouchAt ? '復活，後來再碰止損' : rpData.at < x.openAt + P.cover.term ? '復活，24 小時內還沒再碰止損' : '復活，24 小時內沒有再碰止損');
async function replay() {
  const box = $('#check-out'), put = (d) => { if (d && !(rpData?.at > d.at)) { rpData = d; if (rp) rp = d.rows.find((x) => x.id === rp.id) ?? rp; } if (rpData && !box.dataset.used) box.replaceChildren(h('p', { class: 'p-small' }, '還沒輸入地址？先看近期真實行情裡的止損會怎樣：'), replayView()); render(); };
  if (!rpData) { box.replaceChildren(replayView()); try { put(await (await fetch('/perp/replay.json')).json()); } catch {} }
  try { const c = JSON.parse(sessionStorage.getItem('wick-replay2')); if (c && Date.now() - c.at < 1_800_000) return put(c); } catch {}
  try { const d = await loadReplay(); put(d); try { sessionStorage.setItem('wick-replay2', JSON.stringify(d)); } catch {} } catch (e) { console.warn('回放重算失敗，沿用較早的結果', e.message); if (!rpData) { rpFail = true; render(); } }
}
let rpFail = false; setInterval(() => { if (!document.hidden && !(Date.now() - rpData?.at < 1_800_000)) replay(); }, 300_000);
function lookReplay(x) { rp = x; focusId = null; const ago = Date.now() - x.trigAt; tf = ago < 25_000_000 ? '1m' : ago < 130_000_000 ? '5m' : ago < 390_000_000 ? '15m' : '1h'; form.elements.mkt.value = x.mkt; if (demoOn) stopDemo(); if ($('#v-trade').hidden || !wide.matches) show('trade'); else openChart(); changed(); }
$('#rp-go').onclick = () => { const x = rpData?.latest[form.elements.mkt.value]; if (x) lookReplay(x); };
$('#rp-x').onclick = () => { rp = null; rpOff = true; try { localStorage.setItem('wick-replay-off', '1'); } catch {} render(); if (!chart) return; chart.framed = null; chart.chart.timeScale().scrollToRealTime(); };
function replayView() {
  const d = rpData, head = h('h3', {}, '近期真實行情回放'); if (!d) return h('div', { class: 'p-replay' }, head, rpFail ? h('p', { class: 'p-small' }, '暫時讀不到歷史價格，5 分鐘內會再試。') : h('div', { class: 'p-skel', 'aria-label': '讀取中' }, Array.from({ length: 4 }, () => h('i'))));
  const short = (t) => when(t).slice(0, -3);
  const g = group(d.rows, rpEnd), span = (l, k) => { const a = l.map((x) => x[k]), lo = Math.min(...a), hi = Math.max(...a); return lo === hi ? px(lo) : `${px(lo)} 至 ${px(hi)}`; }, num = (l, n, more) => h('span', {}, h('small', {}, l), ' ', h('b', {}, String(n)), more ? h('small', {}, more) : null);
  return h('div', { class: 'p-replay' }, h('div', { class: 'p-rh' }, head, h('b', {}, '真實行情回放，不是任何人的交易；以 1 分鐘價格近似')), h('p', { class: 'p-nums' }, num('碰到止損', d.total), num('復活', d.revived, `，其中 ${d.retouch} 筆又碰止損`), num('沒復活', d.total - d.revived)), h('p', { class: 'p-small' }, `每小時整點各開一筆 BTC、ETH 多空，止損 1.5%，不挑例子。統計 ${short(d.from)} 至 ${short(d.at)}；下面是最近 ${d.rows.length} 筆，同時觸發且結果相同的合併成一列。`),
    h('div', { class: 'p-scroll' }, h('table', { class: 'p-table p-rt' }, h('thead', {}, h('tr', {}, ['觸發時間', '市場', '入場價', '止損價', '判定時間', '判定價', '結果', ''].map((x) => h('th', { scope: 'col' }, x || h('span', { class: 'p-sr' }, '操作'))))), h('tbody', {}, g.map((l) => { const x = l[0]; return h('tr', { 'aria-current': l.some((y) => y.id === rp?.id) ? 'true' : null }, h('td', {}, short(x.trigAt)), h('td', {}, x.mkt + ' ', h('span', { class: x.side > 0 ? 'p-up' : 'p-down' }, SIDE[x.side]), l.length > 1 ? h('span', { class: 'p-badge p-n' }, l.length + ' 筆') : null), h('td', {}, span(l, 'entry')), h('td', {}, span(l, 'stop')), h('td', {}, short(x.judgeAt)), h('td', {}, px(x.judgePx)), h('td', {}, h('span', { class: 'p-badge' + (x.revived ? ' ok' : '') }, x.revived ? '復活' : '沒復活'), h('span', { class: 'p-res' }, x.revived ? rpEnd(x).slice(3) : '以止損價結束')), h('td', { class: 'p-act' }, h('button', { class: 'p-btn p-sm', type: 'button', 'data-k': 'rp' + x.id, 'aria-label': `在圖上看 ${x.mkt} ${SIDE[x.side]} ${short(x.trigAt)}${l.length > 1 ? '，' + l.length + ' 筆中的第一筆' : ''}`, on: { click: () => lookReplay(x) } }, '在圖上看'))); })))));
}
/** 帳戶在另一個分頁時：行情與回放照看，下單與帳戶停用。 */
function renderLocked() {
  if (!wide.matches) phone?.render(); if (!notice) return; const v = val(), w = compare(v, null), rk = `${rpData?.at}${rp?.id}`, q = mk.d[v.mkt].book?.v; if (wide.matches && !$('#v-trade').hidden) { set($('#w-plain'), usd(w.plain.total) + ' 起'); set($('#w-cover'), '此分頁停用'); set($('#extra'), '這個分頁只能看行情。'); set($('#m-dev'), '幣安中間價'); set($('#m-px'), q ? px(spreadOf(q).mid) : ''); paint($('#replay-pos'), rk, () => replayView()); paint($('#log-mini'), rk, () => replayView()); drawLive(v, Date.now()); }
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
const val = () => { const f = new FormData(form), mkt = f.get('mkt'), side = +f.get('side'), p = sim?.e.px(mkt), dist = +f.get('dist') / 100; return { mkt, side, notional: +f.get('notional'), lev: +f.get('lev'), dist, px: p, stop: p ? Math.round(p * (1 - side * dist) * 100) / 100 : null }; };
const isCover = () => form.elements.method.value === 'cover';
const changed = () => { const s = +form.elements.side.value; set($('#lev-o'), form.elements.lev.value + ' 倍'); form.elements.lev.setAttribute('aria-valuetext', form.elements.lev.value + ' 倍'); form.elements.dist.setAttribute('aria-valuetext', (+form.elements.dist.value).toFixed(1) + '%'); $('#cta').className = 'p-cta ' + (s > 0 ? 'up' : 'down'); set($('#cta'), ctaText(s, isCover())); $('#warn').hidden = !isCover(); $$('[data-amt]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.amt === +form.elements.notional.value)); render(); };
form.oninput = () => { msg(''); changed(); };
$$('[data-amt]').forEach((b) => { b.onclick = () => { form.elements.notional.value = b.dataset.amt; msg(''); changed(); }; });
const pickMkt = (m) => { form.elements.mkt.value = m; focusId = null; msg(''); if (demoOn) stopDemo(); else openChart(); changed(); }; $$('input[name=mkt]').forEach((r) => { r.onchange = () => pickMkt(r.value); });
form.onsubmit = (e) => { e.preventDefault(); place(isCover()); };
function place(cover) {
  if (!live) return; const v = val(), t = now(), no = blockReason(sim.e, ME, v, cover); if (no) return render();
  if (Object.values(sim.e.s.orders).some((o) => o.acct === ME && o.type === 'open')) return msg('上一張模擬單還在成交，請稍候。'); // 避免連按兩下變成兩筆
  let quoteId; if (cover) { quoteId = id(); const q = sim.do({ type: 'quote', id: quoteId, acct: ME, ...v, t }); if (!q.ok) return msg(q.reason, true); }
  const oid = id(), r = sim.do({ type: 'open', id: oid, acct: ME, ...v, cover, quoteId, sentAt: t, t }); dirty = true; msg(r.ok ? '已收單，等待成交…' : r.reason, !r.ok, r.ok); if (r.ok) { focusId = null; if (demoOn) stopDemo(); showB('pos'); if (!wide.matches) rp = null; if (!inline()) toast('已收單，等待成交。', oid); } render(); return r.ok;
}
/** 下單明細：列固定、只改文字，說明按鈕才不會在點擊途中被換掉。 */
const info = Object.fromEntries([['entry', '預估入場價'], ['liq', '預估強平價', '有設止損時，會先碰到止損。'], ['margin', '所需保證金'], ['loss', '止損價差虧損'], ['fee', '手續費，最多', '不到 3 分鐘就平倉，費率較高；這裡以較高的算。'], ['rev', '復活費'], ['till', '插針復活到期'], ['fund', '資金費']].map(([k, name, tip]) => {
  const dd = h('dd'), note = tip && h('dd', { class: 'p-tip', id: 'tip-' + k, hidden: true }, tip), b = tip && h('button', { type: 'button', class: 'p-hint', 'aria-expanded': 'false', 'aria-controls': 'tip-' + k }, name), dt = h('dt', {}, b ?? name);
  if (b) b.onclick = () => { note.hidden = !note.hidden; b.setAttribute('aria-expanded', !note.hidden); }; $('#order-info').append(dt, dd, ...(note ? [note] : [])); return [k, { dt, dd }];
}));
function orderInfo(v, w, cov, rate, t) {
  const put = (k, x) => set(info[k].dd, x), { openFee: a, closeFee: b } = w.plain; for (const k of ['rev', 'till']) info[k].dt.hidden = info[k].dd.hidden = !cov;
  put('entry', v.px ? px(v.px) : '等待合格價格'); put('liq', v.px ? liqQuote(draft(v), v.mkt) : '等待合格價格'); put('margin', usd(v.notional / v.lev)); put('loss', usd(w.plain.stopLoss) + (cov ? '' : ' 起')); put('fee', `${usd(a + b)}（開 ${a.toFixed(2)}＋平 ${b.toFixed(2)}）`); put('fund', '另計，每 8 小時');
  if (cov) { set(info.rev.dt, '復活費' + (rate ? ' ' + pct(rate) : '')); put('rev', w.cover ? usd(w.cover.reviveFee) : '等待費率'); put('till', when(t + P.cover.term).slice(0, -3)); }
}
$('#how').onclick = () => { const o = $('#how-out'); o.hidden = !o.hidden; $('#how').setAttribute('aria-expanded', !o.hidden); };

// ---- K 線 ----
let chart, charts = {}, chartJob = {}, tries = 0, tf = '5m', demoOn = false;
const kState = (x) => { phone?.state(x); const e = $('#k-state'); e.hidden = x === 'ok'; e.classList.toggle('soft', x === 'stale' || x === 'snap'); set($('p', e), { loading: '正在讀取 K 線…', error: 'K 線讀取失敗。下單不受影響。', stale: `K 線已延遲，最後更新 ${when(chart?.liveAt ?? Date.now())}，重新連線中…`, snap: `歷史快照 ${snapData ? day(snapData.at) : ''}，不是即時行情，不能用來下單` }[x] ?? ''); $('#k-retry').hidden = x !== 'error'; };
/** 圖表另外載入：圖表庫壞掉時，下單與判定照常。 */
const spare = async (m, f) => (snapData = await mk.snapFile())?.markets[m].klines[f], getChart = () => {
  const d = wide.matches, k = d ? 'd' : 'p', st = (x) => { if (chart === charts[k]) kState(x); };
  return chartJob[k] ??= import((d ? './chart.js?v=5' : './phone-chart.js?v=5') + (tries ? '&r=' + tries : '')).then((M) => {
    charts[k] = d ? new M.Chart($('#chart'), { onBar: (b) => set($('#ohlc'), b?.open ? `開 ${px(b.open)} 高 ${px(b.high)} 低 ${px(b.low)} 收 ${px(b.close)}${b.vol === undefined ? '' : ` 量 ${b.vol.toFixed(2)}`}` : ''), onState: st, fallback: spare }) : new M.PhoneChart(phone.plot, { onBar: () => phone.bar(), onState: st, fallback: spare, ind: phone.ind });
    if (wide.matches === d) { chart = charts[k]; if (!d) phone.setChart(chart); }
  }).catch((e) => { chartJob[k] = null; tries++; console.warn('圖表載入失敗', e.message); if (wide.matches === d) kState('error'); });
};
async function openChart(force) {
  if (demoOn) return; const m = form.elements.mkt.value ?? 'BTC'; mk.use(m, tf); paintMkt(); $$('[data-tf]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tf === tf)); set($('#k-src'), `K 線：幣安 ${m}USDC｜判定：兩源價格`);
  if (!chart) { kState('loading'); await getChart(); if (!chart || demoOn) return; chart.active = !$('#v-trade').hidden; }
  const now = form.elements.mkt.value; if (force || chart.src !== now + tf) chart.load(now, tf);
}
const setTf = (x) => { tf = x; if (demoOn) stopDemo(); openChart(); render(); }; $$('[data-tf]').forEach((b) => { b.onclick = () => setTf(b.dataset.tf); }); $('#k-retry').onclick = () => openChart(true);
const flip = $('#theme').onclick = () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; try { localStorage.setItem('wick-theme', t); } catch {} Object.values(charts).forEach((x) => x.theme()); render(); };
function lookAt(p) { focusId = p.id; rp = null; if (p.status === 'waiting') tf = '1m'; form.elements.mkt.value = p.mkt; if (demoOn) stopDemo(); if (wide.matches) openChart(); else show('trade'); changed(); }
/** 圖上的線：聚焦倉位的入場與止損（實線），以及目前表單的止損預覽（虛線）。 */
function drawLive(v, t) {
  const own = sim ? focusOf(sim.e, ME, v.mkt, focusId) : null, r = demoOn ? null : rp?.mkt === v.mkt ? rp : own || rpOff ? null : rpData?.latest[v.mkt], bar = $('#k-replay'); bar.hidden = !r; if (r) set($('span', bar), `真實行情回放｜${r.mkt} ${SIDE[r.side]} ${when(r.trigAt).slice(0, -3)}：${rpEnd(r)}`); $('#rp-go').hidden = r === rp;
  if (!chart || demoOn) return; const p = r ? null : own, ov = r ? replayOverlay(r) : p ? overlayOf(p, t) : null, lines = [], open = p && p.status !== 'closed';
  if (r) { const near = r === rp || chart.barsAgo(r.trigAt) + 12 <= chart.room(), key = chart.src + r.id + (r === rp); lines.push({ id: 'entry', px: r.entry, title: `回放入場 ${SIDE[r.side]}`, color: 'muted', loose: !near }, { id: 'stop', px: r.stop, title: '回放止損', color: 'accent', loose: !near }); if (r === rp) chart.frame(key, r.trigAt - 40 * chart.step, r.judgeAt + 40 * chart.step); else if (near) chart.frame(key, r.trigAt - 12 * chart.step); }
  if (open) lines.push({ id: 'entry', px: p.entry, title: `入場 ${SIDE[p.side]}`, color: 'muted' }, ...(p.stop ? [{ id: 'stop', px: p.stop, title: '持倉止損', color: p.cover && ['active', 'waiting', 'revived'].includes(p.cover.status) ? 'accent' : 'down' }] : []));
  if (v.stop && (!open || form.contains(document.activeElement)) && p?.status !== 'waiting' && !(r && rp)) lines.push({ id: 'pre', px: Math.round(v.stop), title: '新單止損', color: 'secondary', dash: true });
  chart.pad(!!r); chart.overlay(ov, lines); const a = `K 線圖，${v.mkt} ${tf}，` + (r ? `真實行情回放，${SIDE[r.side]}，入場 ${px(r.entry)}，止損 ${px(r.stop)}` : open ? `${SIDE[p.side]}，入場 ${px(p.entry)}，止損 ${p.stop ? px(p.stop) : '未設定'}` : '沒有倉位') + (ov?.zone ? '，' + ov.marks.map((m) => `${m.text} ${px(m.px)}`).join('，') : ''); if ($('#chart').ariaLabel !== a) $('#chart').ariaLabel = a;
}

const act = (type, pos, x = {}) => { const i = id(); if (type === 'close') ordOf[i] = pos; const r = sim.do({ type, id: i, acct: ME, pos, ...x, t: now() }); dirty = true; if (!r.ok) toast(r.reason, pos, true); else if (type === 'close') toast('已收單，約 1 秒後成交。', pos); render(); };
const paint = (el, key, make) => { if (last[el.id] === key) return; last[el.id] = key; const f = el.contains(document.activeElement) ? document.activeElement.dataset?.k : null; el.replaceChildren(...[make()].flat()); if (f) el.querySelector(`[data-k="${f}"]`)?.focus(); };
function render() {
  if (!sim || !live) return renderLocked(); const e = sim.e, s = e.s, t = now(), v = val(), rk = `${rpData?.at}${rp?.id}`; set($('#bal'), usd(e.account(ME).free)); if (!wide.matches) phone.render();
  if (wide.matches && !$('#v-trade').hidden) {
    const q = s.qp[v.mkt], ok = q && t - q.t <= P.maxAge, src = s.src[v.mkt], sp = mk.d[v.mkt].pair?.v, lp = $('#m-px');
    // 合格價格：即時 → 保留最後一筆並標時間 → 隨站快照。後兩者只供看，引擎不收。
    lp.classList.toggle('old', !ok); set(lp, q ? px(q.px) : sp ? px(sp.px) : ''); set($('#m-dev'), ok ? `合格價格・兩源差 ${pct(s.dev[v.mkt] ?? 0)}` : q ? `合格價格・已延遲 ${hms(q.t)}` : sp ? `歷史快照 ${day(mk.d[v.mkt].pair.at)}` : '合格價格・讀取中');
    const cov = isCover(), rate = coverRate(e, v.mkt), w = compare(v, rate), why = blockReason(e, ME, v, cov), nc = e.whyNoCover(v.mkt);
    set($('#dist-o'), `${(v.dist * 100).toFixed(1)}%｜${v.stop ? px(v.stop) : '等待價格'}`); set($('#w-plain'), usd(w.plain.total) + ' 起'); set($('#w-cover'), w.cover ? usd(w.cover.total) : '等待費率');
    set($('#extra'), nc ? `插針復活：${nc}` : `多付 ${usd(w.extra)}，碰到止損才收；有效 24 小時。`);
    $('#cta').setAttribute('aria-disabled', !!why); set($('#why'), why ? '不能下單：' + why : ''); if (why && !msgKeep) msg('');
    orderInfo(v, w, cov, rate, t); set($('#warn'), `復活後仍可能再虧。${retouchNote(rpData)}。`);
    const ps = e.open((p) => p.acct === ME).sort((a, b) => (b.status === 'waiting') - (a.status === 'waiting') || b.openedAt - a.openedAt); set($('#n-pos'), String(ps.length)); positions(ps, t); paint($('#replay-pos'), rk, () => replayView()); drawLive(v, t);
    $('#ask-intent').hidden = !!once.choice || !log.some((l) => l.type === 'opened'); if (!$('#b-log').hidden) paint($('#log-mini'), String(log.at(-1)?.n) + log.length + rk, logView);
    for (const [k, n, y] of [['a', 'Binance', 's-a'], ['b', 'Coinbase', 's-b']]) { const at = feed.last[k][v.mkt]?.ts, age = at ? t - at : null, fresh = net[n] && age !== null && age <= P.maxAge, el = $('#' + y), ap = feed.last[k][v.mkt]?.px; el.dataset.s = fresh ? 'ok' : net[n] === false ? 'bad' : 'wait'; set(el, `${n} ${ap ? px(ap) + ' ' : ''}${fresh ? '已連線' : net[n] === false ? '未連線' : age === null ? '連線中' : '超過 3 秒未更新'}`); }
    set($('#s-t'), notice || (q ? `最後合格價格 ${when(q.t)}` : '等待合格價格'));
  }
  if (!$('#v-log').hidden) paint($('#log-out'), String(log.at(-1)?.n) + log.length + rk, logView);
  if (!$('#v-risk').hidden) paint($('#risk-out'), Math.floor(t / 1000), () => riskView(t));
}

/** 倉位操作與確認文字，桌面與手機共用。 */
function ops(pid) {
  const p0 = sim.e.find(pid), name = `${p0.mkt} ${SIDE[p0.side]}`, sure = (o, f) => async () => { if (await dialog(o)) f(); };
  const mv = async () => { const x = await dialog({ title: `移動止損：${name}`, warn: ['active', 'revived'].includes(p0.cover?.status) ? '移動止損後，插針復活立即失效，之後只是一般止損。' : '', label: `新的止損價（目前 ${p0.stop ? px(p0.stop) : '未設定'}，現價 ${sim.e.px(p0.mkt) ? px(sim.e.px(p0.mkt)) : '等待價格'}）`, value: p0.stop ?? '', ok: '移動止損', check: (y) => { const z = +y, m = sim.e.px(p0.mkt); return !(z > 0) ? '請輸入大於 0 的價格' : z === p0.stop ? '和目前的止損價相同' : m && p0.side * (m - z) <= 0 ? `止損價須${p0.side > 0 ? '低於' : '高於'}現價` : null; } }); if (x !== null) act('moveStop', pid, { stop: +x }); };
  return { close: () => act('close', pid), half: () => act('close', pid, { frac: .5 }), mv, cancel: sure({ title: `取消插針復活：${name}`, warn: '取消後，這個倉位不能再加購，止損變成一般止損。', ok: '取消復活', no: '保留' }, () => act('cancelCover', pid)), giveUp: sure({ title: `放棄等待：${name}`, warn: '會立即以止損價結束，復活費不退。', ok: '放棄並結束', no: '繼續等' }, () => act('giveUp', pid)) };
}

// ---- 倉位表格：只有狀態改變才重建，價格只改文字，按鈕不會在點擊途中被換掉 ----
let rows = [];
function positions(ps, t) {
  paint($('#positions'), ps.length ? JSON.stringify(ps.map((p) => [p.id, p.status, p.cover?.status, p.qty, p.stop])) : 'none', () => { rows = ps.map(posRow); return ps.length ? h('div', { class: 'p-scroll' }, h('table', { class: 'p-table p-pt' }, h('thead', {}, h('tr', {}, ['市場', '部位', '入場價', '現價', '止損價', '未實現損益', '保證金／已付費用', '插針復活'].map((x) => h('th', { scope: 'col' }, x)), h('th', { scope: 'col', class: 'p-act' }, '操作'))), h('tbody', {}, rows.map((r) => r.nodes)))) : h('p', { class: 'p-empty' }, '你還沒有模擬倉位。選好方向、金額與止損就能開一筆。'); });
  rows.forEach((r) => r.tick(t));
}
function posRow(p0) {
  const pid = p0.id, wait = p0.status === 'waiting', c = p0.cover, cov = c?.status === 'active', back = c?.status === 'revived', b = (l, k, f, at = {}) => h('button', { class: 'p-btn p-sm', type: 'button', 'data-k': pid + k, on: { click: f }, ...at }, l), td = (l, ...k) => h('td', { 'data-l': l }, ...k);
  const cur = h('span'), pnl = h('span'), left = h('small'), fee = h('small'), liq = h('small'), n = h('b', { class: 'p-count', role: 'timer' }), gap = h('span'), P0 = () => sim.e.find(pid), name = `${p0.mkt} ${SIDE[p0.side]}`;
  const op = ops(pid);
  const see = b('在圖上看', 's', () => lookAt(P0()));
  const badge = wait ? ['等待判定', 'wait'] : back ? ['已復活', 'ok'] : cov ? ['已加插針復活', 'ok'] : [{ cancelled: '已取消', voided: '已失效', expired: '已到期' }[c?.status] ?? '沒有', ''];
  const main = h('tr', {}, td('市場', h('button', { class: 'p-pick', type: 'button', 'data-k': pid + 'p', title: '在圖上看', on: { click: () => lookAt(P0()) } }, p0.mkt + ' ', h('span', { class: p0.side > 0 ? 'p-up' : 'p-down' }, SIDE[p0.side])), h('small', {}, p0.lev + ' 倍')), td('部位', usd(p0.qty * p0.entry, 0), h('small', {}, `${p0.qty.toFixed(p0.mkt === 'BTC' ? 5 : 4)} ${p0.mkt}`)), td('入場價', px(p0.entry)), td('現價', cur), td('止損價', p0.stop ? px(p0.stop) : '未設定', liq), td(wait ? '鎖定損益' : '未實現損益', pnl, wait ? h('small', {}, '已鎖定') : null), td('保證金／已付費用', usd(p0.margin), fee), td('插針復活', h('span', { class: 'p-badge ' + badge[1] }, badge[0]), left),
    h('td', { class: 'p-act' }, wait ? null : [b('平倉', 'c', op.close, { 'aria-label': `平倉 ${name}` }), b('減半', 'h', op.half, { 'aria-label': `減倉一半 ${name}` }), b('移動止損', 'm', op.mv), cov ? b('取消復活', 'x', op.cancel) : null]));
  const sub = wait ? h('tr', { class: 'p-sub' }, h('td', { colspan: 9 }, h('div', {}, n, gap, h('span', { class: 'p-btns' }, see, b('放棄，以止損價結束', 'g', op.giveUp))))) : back ? h('tr', { class: 'p-sub' }, h('td', { colspan: 9 }, h('div', {}, h('span', {}, '倉位已還你，但止損仍在原價。再碰到就結束，不會再復活。'), h('span', { class: 'p-btns' }, see)))) : null;
  return { nodes: [main, sub].filter(Boolean), tick(t) {
    const p = P0(), q = sim.e.px(p.mkt), u = sim.e.upnl(p, q ?? p.entry); set(cur, q ? px(q) : '等待價格'); set(pnl, signed(u)); pnl.className = u >= .005 ? 'p-up' : u <= -.005 ? 'p-down' : ''; set(liq, liqText(p)); set(fee, '費用 ' + usd(p.fees + (c?.feePaid ?? 0))); if (cov || back || wait) set(left, `剩 ${dur(p.cover.expires - t)}・${pct(p.cover.rate)}`);
    if (wait) { const l = p.cover.trigAt + P.cover.wait - t, g = q ? gapOf(p, q) : null, side = p.side > 0 ? '高於' : '低於'; set(n, l > 0 ? dur(l) : '00:00'); set(gap, `${l > 0 ? '' : '等待第一個合格價格。'}判定時${side} ${px(p.stop)} 就復活。${q ? `現價 ${px(q)}，` : ''}` + (!g ? '等待價格。' : g.ok ? `目前在有利側 ${px(g.abs)}（${pct(g.pct, 2)}）。` : `還差 ${px(g.abs)}（${pct(g.pct, 2)}）才會復活。`)); }
  } };
}
function logView() {
  const j = log.filter((e) => ['triggered', 'revived', 'closed'].includes(e.type)).reverse(); if (!j.length) return [h('p', { class: 'p-empty' }, '你還沒有自己的判定紀錄。開一筆模擬單後，會排在最前面。'), replayView()];
  return [h('div', { class: 'p-scroll' }, h('table', { class: 'p-table p-jt' }, h('thead', {}, h('tr', {}, ...['時間', '事件', '止損價', '採用價', 'Binance', 'Coinbase', '損益／費用'].map((x) => h('th', { scope: 'col' }, x)))), h('tbody', {}, j.map((e) => { const p = sim.e.find(e.pos); return h('tr', {}, h('td', {}, when(e.judgedAt ?? e.t)), h('td', {}, `${e.mkt} ${e.type === 'triggered' ? '觸發，虧損鎖定' : e.type === 'revived' ? '復活' : WHY[e.why]}`), h('td', {}, p?.stop ? px(p.stop) : '未設定'), h('td', {}, px(e.type === 'closed' ? e.refPx ?? e.px : e.px)), h('td', {}, e.src ? px(e.src[0]) : '未記錄'), h('td', {}, e.src ? px(e.src[1]) : '未記錄'), h('td', {}, e.type === 'triggered' ? '復活費 ' + usd(e.fee) : e.type === 'closed' ? signed(e.pnl) : '不另收費')); })))), replayView()];
}
function riskView(t) {
  const sim_ = h('span', { class: 'p-badge' }, '模擬'), e = sim.e, s = e.s, u = e.coverUsage(), nav = e.nav(), q = s.qp.BTC, he = e.hedgeEquity(), bar = (a, b) => `${usd(a, 0)} / ${usd(b, 0)}`;
  return [marketCard(), h('div', { class: 'p-card' }, h('h2', {}, sim_, ' 池子'), grid([['池子淨值 NAV', usd(nav)], ['今日變化', pct(nav / s.dayStart - 1)], ['鏈上金庫（模擬）', `${usd(s.pool.cash)}，${pct(s.pool.cash / (s.pool.cash + he), 1)}`], ['對沖場所（模擬）', `${usd(he)}，${pct(he / (s.pool.cash + he), 1)}`], ...P.MARKETS.map((m) => [`${m} 使用者淨部位`, usd(e.userNet(m) * (e.px(m) ?? 0))]), ...P.MARKETS.map((m) => [`${m} 對沖部位`, usd(s.hedge.pos[m].qty * (e.px(m) ?? 0))]), ['資料時間', q ? when(q.t) : '等待合格價格']])), h('div', { class: 'p-card' }, h('h2', {}, h('span', { class: 'p-badge' }, '模擬'), ' 插針復活額度'), grid([['做多已售', bar(u.long, u.sideCap)], ['做空已售', bar(u.short, u.sideCap)], ['合計已售', bar(u.total, u.totalCap)], ['準備金', bar(u.reserve, u.reserveCap)], ['等待判定', String(e.open((p) => p.status === 'waiting').length) + ' 筆'], ['今日損益', usd(s.coverDay)]])), h('p', { class: 'p-small' }, '控制權：這個模擬完全在你的瀏覽器執行。正式系統由營運方控制暫停與升級，並非去中心化，也不保本。')];
}
$('#export').onclick = () => save('wick-sim-log.json', JSON.stringify({ note: '模擬紀錄，非真實資金', formula: P.VERSION, log, positions: sim ? { ...sim.e.s.pos, ...sim.e.s.done } : {} }, null, 1), 'application/json');
$('#reset').onclick = async () => { if (!live || !await dialog({ title: '重設模擬帳戶？', warn: '會清除這個瀏覽器的模擬倉位與紀錄，無法復原。', ok: '清除並重設' })) return; focusId = null; localStorage.removeItem(KEY); const { var: v, var15, varAt, qp, src, funding } = sim.e.s; log = []; newSim(); Object.assign(sim.e.s, { var: v, var15, varAt, qp, src }); sim.e.s.funding.rate = funding.rate; dirty = true; msg(''); render(); };
const ask = $('#go-intent').onclick = () => { showB('demo'); $('#intent').scrollIntoView({ block: 'nearest' }); $('#intent').focus(); };
const NK = 'wick-notify', pref = (v) => { try { if (v === undefined) return localStorage.getItem(NK); localStorage.setItem(NK, v); } catch { return null; } }; function notifyOn() { return window.Notification?.permission === 'granted' && pref() !== '0'; }
const notify = $('#notify').onclick = async () => { if (!window.Notification) return toast('這個瀏覽器不支援通知，頁面內仍會提示。'); const r = await Notification.requestPermission(); if (r === 'granted') pref('1'); toast(r === 'granted' ? '通知已開啟。頁面需保持開啟。' : '通知未開啟，頁面內仍會提示。'); render(); };

// ---- 意願表單 ----
let choice = null;
$$('[data-choice]').forEach((b) => { b.onclick = async () => { choice = b.dataset.choice; $$('[data-choice]').forEach((x) => x.setAttribute('aria-pressed', x === b)); const m = $('#intent-msg'); if (once.choice) { m.textContent = '這次已記錄過你的選擇。'; return; } const v = val(); m.textContent = '記錄中…'; try { const r = await record({ kind: 'choice', choice, mkt: v.mkt, side: v.side, bucket: v.notional <= 200 ? '<=200' : v.notional <= 500 ? '<=500' : '<=1000', checked: !!once.check }); sid = r.id; once.choice = 1; m.textContent = '已匿名記錄，謝謝。'; $('#contact').hidden = false; } catch (e) { m.textContent = '沒有記錄成功：' + e.message; } }; });
$('#contact').onsubmit = async (e) => { e.preventDefault(); const f = new FormData(e.target), m = $('#intent-msg'), c = f.get('contact').trim(); if (!c) return void (m.textContent = '沒有填寫聯絡方式，不需要送出。'); if (!f.get('consent')) return void (m.textContent = '請先勾選同意，或直接略過。'); const b = $('button', e.target); b.disabled = true; try { await record({ kind: 'contact', contact: c, consent: true, choice, ref: sid, checked: !!once.check, website: f.get('website') }); e.target.reset(); e.target.hidden = true; m.textContent = '已收到。只會用來通知測試進度。'; } catch (x) { m.textContent = x.message; b.disabled = false; } };

// ---- 示範劇本 ----
const DEMO = { back: [[0, 100000], [90, 99400], [100, 98500], [104, 98100], [108, 98900], [112, 99300], [115, 99600], [130, 100200], [200, 100600]], gone: [[0, 100000], [90, 99400], [100, 98500], [106, 98000], [115, 98300], [150, 97600], [200, 97200]], again: [[0, 100000], [90, 99400], [100, 98500], [108, 98900], [115, 99600], [140, 99700], [170, 98800], [200, 98200]] };
let demoTimer; const at = (p, m) => { const i = p.findIndex((x) => x[0] >= m); if (i <= 0) return p[0][1]; const [a, x] = p[i - 1], [b, y] = p[i]; return x + (y - x) * (m - a) / (b - a); };
function stopDemo() { clearInterval(demoTimer); demoOn = false; $('#k-demo').hidden = true; openChart(true); render(); }
$('#demo-exit').onclick = stopDemo;
$$('[data-demo]').forEach((b) => { b.onclick = async () => {
  clearInterval(demoTimer); const path = DEMO[b.dataset.demo], T = Date.UTC(2026, 0, 5, 1), ev = [], d = new Sim({ t: T, on: (e) => ev.push(e) }); const p = (m, s = 0) => { const t = T + m * 60_000 + s, x = at(path, m); d.do({ type: 'pair', mkt: 'BTC', a: { px: x, ts: t }, b: { px: x, ts: t }, t }); };
  const v = .0024 ** 2 / 15; d.do({ type: 'vol', mkt: 'BTC', v, v15: v, t: T }); d.do({ type: 'deposit', acct: 'd', amt: 1000, t: T }); p(0); const o = { acct: 'd', mkt: 'BTC', side: 1, notional: 1000, lev: 5, stop: 99000, t: T }; d.do({ type: 'quote', id: 'q', ...o }); d.do({ type: 'open', id: 'o', cover: true, quoteId: 'q', ...o }); p(0, 1000);
  const big_ = wide.matches; if (big_) { demoOn = true; $('#k-replay').hidden = true; if (!chart) await getChart(); $('#k-demo').hidden = false; } const chart_ = big_ ? chart : null; // 手機的示範只有文字過程
  if (big_) { set($('#k-src'), '編好的示範價格，每根 1 分鐘'); $$('[data-tf]').forEach((x) => x.setAttribute('aria-pressed', false)); } const off = -new Date().getTimezoneOffset() * 60, cd = (m) => { const a = at(path, m - 1), z = at(path, m); return { time: T / 1000 + (m - 1) * 60 + off, open: a, close: z, high: Math.max(a, z), low: Math.min(a, z) }; }; let m = 1; chart_?.pad(true); chart_?.demo([]);
  const draw = () => { if (!chart_) return; const z = d.e.find('o'), live = z.status !== 'closed'; chart.overlay(overlayOf(z, d.e.s.t), live ? [{ id: 'entry', px: z.entry, title: '入場 做多', color: 'muted' }, { id: 'stop', px: z.stop, title: '止損', color: 'accent' }] : [{ id: 'stop', px: z.stop, title: '止損', color: 'muted', dash: true }]); $('#chart').ariaLabel = '示範 K 線圖，過程見下方文字'; };
  const list = h('ol', { class: 'p-list' }, h('li', {}, '以 100,000 做多 $1,000，止損 99,000，復活費率鎖定 0.24%。')); $('#demo-out').replaceChildren(list); let seen = ev.length; const say = (e) => ({ triggered: () => `碰到止損。虧損鎖在 $10，收復活費 ${usd(e.fee)}，開始等 15 分鐘。`, revived: () => `15 分鐘後價格 ${px(e.px)}，高於止損價。倉位還原，帳面 ${usd((e.px - 100000) * .01)}。`, closed: () => `${WHY[e.why]}，虧損 ${usd(-e.pnl)}。` })[e.type]?.();
  const step = () => { for (let i = 0; i < 2 && m <= 200; i++, m++) { p(m, 2000); chart_?.push(cd(m)); } draw(); for (; seen < ev.length; seen++) { const x = say(ev[seen]); if (x) list.append(h('li', {}, `第 ${Math.round((ev[seen].t - T) / 60_000)} 分鐘：${x}`)); } if (m > 200) { clearInterval(demoTimer); const z = d.e.s.pos.o; if (z) list.append(h('li', {}, `示範結束：倉位還在，未實現損益 ${usd(d.e.upnl(z, d.e.px('BTC')))}。之後仍可能再碰止損。`)); return false; } return true; };
  if (still.matches) while (step()); else demoTimer = setInterval(step, 100);
}; });

// ---- LP 示範：排隊、下一個每日淨值成交、自有資金先賠、等 4 天、現金不足分批 ----
$('#lp-demo').onclick = () => {
  const D = P.DAY; let t = Date.UTC(2026, 0, 5, 1); const T0 = Math.floor(t / D), rows = [], d = new Sim({ t, on: (e) => { const n = Math.floor(t / D) - T0 + 1; const m = { lpIssued: () => `以當日淨值成交，拿到 ${e.shares.toFixed(2)} 份，每份 ${usd(e.price, 4)}。`, lpPaid: () => `付款 ${usd(e.amt)}${e.partial ? '（現金不足，先付一部分，其餘繼續排隊）' : '，全部付清'}。` }[e.type]; if (m) rows.push([n, m()]); } });
  const tick = () => { for (const [m, x] of [['BTC', 100000], ['ETH', 4000], ['BTC', 100000]]) d.do({ type: 'pair', mkt: m, a: { px: x, ts: t }, b: { px: x, ts: t }, t }); }, next = () => { t = (Math.floor(t / D) + 1) * D + 1000; tick(); }, day = () => Math.floor(t / D) - T0 + 1, l = () => d.e.s.lp, c = (type, x) => d.do({ type, id: 'l' + type + t, t, ...x });
  tick(); c('lpEnable', { who: '示範' }); c('lpDeposit', { acct: 'LP', amt: 5000 }); rows.push([1, '申請存入 $5,000。先排隊，不能挑價格。']); next();
  d.e.s.pool.cash -= 1000; next(); rows.push([day(), `池子虧 $1,000。營運方自有資金先賠，LP 仍有 ${usd(l().ext)}。`]);
  c('lpWithdraw', { acct: 'LP', shares: l().shares.LP }); rows.push([day(), '申請全部提出。要等 4 天，期間仍承擔池子盈虧。']); for (let i = 0; i < 5; i++) next();
  $('#lp-out').replaceChildren(h('ol', { class: 'p-list' }, rows.map(([n, m]) => h('li', {}, `第 ${n} 天：${m}`))), h('p', { class: 'p-small' }, '自有資金賠完後，LP 就會虧損。提款可能分批，不保本。'));
};

$('#bt').append(h('thead', {}, h('tr', {}, ...['組別', '24 小時觸發', '首次復活', '復活後又碰止損', '平均收費'].map((x) => h('th', { scope: 'col' }, x)))), h('tbody', {}, ...P.MARKETS.flatMap((m) => [1, 2].map((d) => { const b = BACKTEST[m][d]; return h('tr', {}, h('td', {}, `${m} ${d}%`), ...[b.trig, b.revive, b.retouch].map((x) => h('td', {}, pct(x, 1))), h('td', {}, pct(b.fee))); }))));
$('#brand').innerHTML = `${logo(20)}<span>${BRAND.name}</span>`; $('#brand').setAttribute('aria-label', `${BRAND.name}，回交易頁`); $('#brand').onclick = (e) => { e.preventDefault(); show('trade'); };

// ---- 手機版：同一套狀態與操作，畫面在 phone.js ----
const out = () => $('#check-out'), pages = { log: $('#v-log'), risk: $('#v-risk'), rules: $('#v-rules'), out: out() }, home = (k, el) => (k === 'out' ? $('#v-check') : $('#main')).append(el);
phone = createPhone({
  form, mk, wide, ME, toasts: $('#toasts'), net, pages, home, now, val, isCover, changed, place: () => place(isCover()), ops, lookAt, lookReplay: (k) => { const x = rpData?.rows.find((r) => r.id === k); if (x) lookReplay(x); }, rpEnd: (x) => rpEnd(x), openChart, setTf, pickMkt, notifyOn, tpl: template, checkAddr: runCheck, theme: flip,
  get sim() { return live ? sim : null; }, get feed() { return feed; }, get log() { return log; }, get notice() { return notice; }, get focusId() { return focusId; }, get tf() { return tf; }, get rp() { return rp; }, get rpData() { return rpData; }, get rpFail() { return rpFail; }, get snapData() { return snapData; },
  get checked() { return !!pages.out.dataset.used; }, get asked() { return !!once.choice || !log.some((l) => l.type === 'opened'); },
  msg: () => ({ text: $('#order-msg').textContent, bad: $('#order-msg').classList.contains('bad') }), clear: () => msg(''), show: (n) => show(n, true, true), leaveReplay: () => { rp = null; render(); }, unuse: () => { delete pages.out.dataset.used; pages.out.replaceChildren(); replay(); },
  ask, notify: () => { if (notifyOn()) { pref('0'); render(); } else notify(); }, reset: () => $('#reset').click(), csv: () => $('#csv').click(),
});
/** 寬度跨過 1000px：停掉另一邊的圖表，把共用區塊搬回來。 */
function layout() {
  const w = wide.matches; (w ? $('.p-bottom') : $('#v-rules')).append($('#b-demo')); $('#b-demo').hidden = w && $('#bt-demo').getAttribute('aria-selected') !== 'true'; for (const [k, el] of Object.entries(pages)) if (w && !$('.p-app').contains(el)) home(k, el);
}
wide.addEventListener('change', () => { if (demoOn) { clearInterval(demoTimer); demoOn = false; $('#k-demo').hidden = true; } const o = chart; if (o) { ++o.seq; clearTimeout(o.timer); o.src = null; } chart = charts[wide.matches ? 'd' : 'p']; if (chart && !wide.matches) phone.setChart(chart); last = {}; layout(); const n = location.hash.slice(1); show(NAMES.includes(n) ? n : 'trade', false); }); layout();
addEventListener('hashchange', () => { const n = location.hash.slice(1); if (NAMES.includes(n)) show(n, false); });
changed(); showB('pos'); showK('book'); setInterval(paintMkt, 500); replay();
show(NAMES.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'trade', false);
