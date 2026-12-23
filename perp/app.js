import { P, BACKTEST } from './core/params.js';
import { Sim } from './core/sim.js';
import { Feed } from './core/feed.js';
import { worstCase } from './core/pricing.js';
import { checkAddress, parseCsv, enrich } from './core/checker.js';
import { INTENT_URL, MACRO, MACRO_UNTIL } from './config.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
/** 建立元素；文字一律走 textContent，不插入 HTML。 */
const h = (tag, at = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(at)) k === 'on' ? Object.entries(v).forEach(([n, f]) => e.addEventListener(n, f)) : v !== null && v !== undefined && v !== false && e.setAttribute(k, v === true ? '' : v); e.append(...kids.flat().filter((x) => x !== null && x !== undefined)); return e; };
const usd = (x, d = 2) => (x < 0 ? '-$' : '$') + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const px = (x) => x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), pct = (x, d = 3) => (x * 100).toFixed(d) + '%';
const when = (t) => new Date(t).toLocaleString('zh-TW', { hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const dur = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)), q = (n) => String(n).padStart(2, '0'); return s >= 3600 ? `${Math.floor(s / 3600)}:${q(Math.floor(s / 60) % 60)}:${q(s % 60)}` : `${q(Math.floor(s / 60))}:${q(s % 60)}`; };
const SIDE = { 1: '做多', '-1': '做空' }, WHY = { user: '主動平倉', stop: '一般止損', notRevived: '沒有回來，以止損價結束', gaveUp: '放棄，以止損價結束', secondStop: '復活後再碰止損，以止損價結束', liquidation: '清算', adl: '自動減倉' };
const toast = (m) => { const e = h('div', { class: 'p-toast' }, m); $('#toasts').append(e); setTimeout(() => e.remove(), 8000); };
const dl = (rows, cls = 'p-dl') => h('dl', { class: cls }, rows.flatMap(([a, b]) => [h('dt', {}, a), h('dd', {}, b)]));
const grid = (rows) => h('div', { class: 'p-grid' }, rows.map(([a, b]) => h('div', {}, h('small', {}, a), b)));

// ---- 分頁 ----
const tabs = $$('[data-tab]');
function show(n, push = true) { for (const b of tabs) { const on = b.dataset.tab === n; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; $('#v-' + b.dataset.tab).hidden = !on; } if (push) history.replaceState(null, '', '#' + n); if (n !== 'check' && n !== 'rules') startLive(); render(); }
tabs.forEach((b, i) => { b.onclick = () => show(b.dataset.tab); b.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { const n = tabs[(i + d + tabs.length) % tabs.length]; n.focus(); show(n.dataset.tab); } }; });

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
  return h('div', { class: 'p-card' }, grid([['找到的 BTC、ETH 止損', String(rows.length)], ['15 分鐘後價格有回來', c(d)], ['其中符合保障條件', c(e)], ['回來後又碰止損', String(d.filter((r) => r.retouchAt).length)]]), ...meta.map((m) => h('p', { class: 'p-small' }, m)));
}
const APPROX = '判定價用 Binance USDC 永續與 Coinbase 的 1 分鐘開盤價平均，是近似值；你的止損是在 Hyperliquid 的價格觸發。';
$('#addr-form').onsubmit = async (e) => {
  e.preventDefault(); const out = $('#check-out'), b = $('button', e.target), a = $('#addr').value.trim(); b.disabled = true; out.replaceChildren(h('p', {}, '正在讀取公開紀錄…')); let n = 0;
  try {
    const r = await checkAddress(a, () => { out.firstChild.textContent = `正在計算第 ${++n} 筆…`; });
    const m = []; if (r.records) m.push(`查到 ${r.records} 筆訂單狀態，範圍 ${when(r.from)} 至 ${when(r.to)}。${r.truncated ? '已達公開資料上限，更早的紀錄查不到。' : ''}`);
    for (const [k, v] of Object.entries(r.skipped)) m.push(`未計算 ${v} 筆：${k}。`); if (r.rows.length) m.push(APPROX);
    out.replaceChildren(r.records ? summary(r.rows, m) : h('p', {}, '這個地址沒有公開的訂單紀錄。'), ...r.rows.map(rowCard)); if (!r.rows.length && r.records) out.append(h('p', {}, '在可查範圍內，沒有能確認的 BTC 或 ETH 止損。'));
    if (r.records && !once.check) { once.check = 1; record({ kind: 'check', stops: r.rows.length > 0 }).catch(() => {}); }
  } catch (x) { out.replaceChildren(h('p', { class: 'p-msg bad' }, x.message)); } finally { b.disabled = false; }
};
$('#csv').onchange = async (e) => {
  const f = e.target.files[0], out = $('#check-out'); if (!f) return; try { if (f.size > 1e6) throw new Error('檔案超過 1 MB'); const { stops, errors } = parseCsv(await f.text()); out.replaceChildren(h('p', {}, '計算中…')); const rows = []; for (const s of stops.slice(0, 50)) { try { rows.push(await enrich(s)); } catch (x) { rows.push({ ...s, pending: '價格資料讀取失敗：' + x.message }); } out.firstChild.textContent = `計算中 ${rows.length} / ${Math.min(50, stops.length)}`; }
    out.replaceChildren(summary(rows, [...errors.slice(0, 10), ...(stops.length > 50 ? ['一次只計算前 50 筆。'] : []), '止損由你提供，我們沒有核實。', APPROX]), ...rows.map(rowCard)); } catch (x) { out.replaceChildren(h('p', { class: 'p-msg bad' }, x.message)); }
};
const save = (n, t, ty) => { const u = URL.createObjectURL(new Blob([t], { type: ty })); h('a', { href: u, download: n }).click(); setTimeout(() => URL.revokeObjectURL(u), 1000); };
$('#csv-tpl').onclick = () => save('stops-template.csv', 'coin,side,stop,triggered_at,entry,opened_at,size\nBTC,long,99000,2026-12-01 08:30,100000,2026-12-01 02:00,0.01\n', 'text/csv');

// ---- 模擬交易 ----
const KEY = 'wick-sim-v1', ME = 'me'; let sim, feed, live = false, log = [], locked = false, dirty = false, seqId = 0;
const id = () => `${Date.now().toString(36)}-${++seqId}`, now = () => feed?.now() ?? Date.now();
const KEEP = ['triggered', 'revived', 'closed', 'opened', 'reduced', 'coverExpired', 'coverVoided', 'coverCancelled', 'funding', 'orderCancelled', 'alert', 'quote', 'shortfall', 'payout'];
const msg = (t, bad) => { const e = $('#order-msg'); e.textContent = t; e.classList.toggle('bad', !!bad); };
function onEvent(e) {
  if (!KEEP.includes(e.type)) return; if (e.type === 'funding' && !sim?.e.open().length) return; log.push(e); if (log.length > 400) log.shift(); dirty = true; let m;
  if (e.type === 'opened') { msg(`已用 ${px(e.px)} 成交。`); m = '模擬成交 ' + px(e.px); } if (e.type === 'orderCancelled') msg('訂單取消：' + e.reason, true);
  if (e.type === 'triggered') m = `${e.mkt} 碰到止損，虧損已鎖在 ${px(e.stop)}。${when(e.judgeAt)} 後判定。`;
  if (e.type === 'revived') m = `${e.mkt} 倉位已復活。仍可能再虧，請決定要不要處理。`; if (e.type === 'closed') m = `${e.mkt} ${WHY[e.why]}，損益 ${usd(e.pnl)}。`;
  if (m) { toast(m); if (window.Notification?.permission === 'granted' && document.hidden) try { new Notification('插針復活（模擬）', { body: m }); } catch {} }
}
function newSim(saved) { sim = new Sim({ t: now(), on: onEvent, saved, macro: MACRO, macroUntil: MACRO_UNTIL }); sim.on = onEvent; if (saved) { sim.e.s.macro = MACRO; sim.e.s.macroUntil = MACRO_UNTIL; } else sim.do({ type: 'deposit', acct: ME, amt: 5000, t: now() }); }
function persist() { if (sim && live && dirty) { dirty = false; try { localStorage.setItem(KEY, JSON.stringify({ sim: sim.save(), log })); } catch { $('#feed-state').textContent = '瀏覽器空間不足，模擬紀錄無法保存。'; } } }
async function startLive() {
  if (live || locked) return; locked = true; const run = async () => {
    let z = null; try { z = JSON.parse(localStorage.getItem(KEY)); } catch {} log = z?.log ?? []; const st = {};
    feed = new Feed({ onPair: (x) => { if (!sim) return; const { t, ...q } = x; sim.do({ type: 'pair', ...q, t }); if (sim.e.open().length) dirty = true; }, onVol: (x) => sim?.do({ type: 'vol', ...x }), onRate: (x) => sim?.do({ type: 'fundingRate', ...x }), onFunding: (x) => { if (sim && !sim.e.s.funding.done[x.mkt + x.time]) sim.do({ type: 'funding', ...x }); }, onStatus: (n, up) => { st[n] = up; const d = Object.keys(st).filter((k) => !st[k]); $('#feed-state').textContent = d.length ? `${d.join('、')} 未連線。沒有兩個合格來源時不能開倉。` : '行情已連線。'; } });
    try { newSim(z?.sim); } catch { newSim(); log = []; } live = true; await feed.start(); setInterval(render, 500); setInterval(persist, 2000); addEventListener('pagehide', persist);
  };
  if (navigator.locks) navigator.locks.request('wick-sim', { ifAvailable: true }, async (l) => { if (!l) { $('#feed-state').textContent = '模擬帳戶已在另一個分頁執行。請先關閉該分頁再重新整理。'; return; } await run(); return new Promise(() => {}); }); else run();
}
const form = $('#order'); const val = () => { const f = new FormData(form), mkt = f.get('mkt'), side = +f.get('side'), p = sim?.e.px(mkt), dist = +f.get('dist') / 100; return { mkt, side, notional: +f.get('notional'), lev: +f.get('lev'), dist, px: p, stop: p ? Math.round(p * (1 - side * dist) * 100) / 100 : null }; };
form.onsubmit = (e) => e.preventDefault(); form.oninput = () => { $('#lev-o').textContent = form.lev.value + ' 倍'; $('#dist-o').textContent = (+form.dist.value).toFixed(1) + '%'; render(); };
function place(cover) {
  if (!live) return; const v = val(), t = now(); if (!v.px) return msg('還沒有合格價格，請稍候。', true); let quoteId; if (!form.reportValidity()) return;
  if (cover) { quoteId = id(); const q = sim.do({ type: 'quote', id: quoteId, acct: ME, ...v, t }); if (!q.ok) return msg(q.reason, true); }
  const r = sim.do({ type: 'open', id: id(), acct: ME, ...v, cover, quoteId, sentAt: t, t }); dirty = true; msg(r.ok ? '已收單，滿 1 秒後用第一個合格價格成交…' : r.reason, !r.ok); render();
}
const act = (type, pos, x = {}) => { const r = sim.do({ type, id: id(), acct: ME, pos, ...x, t: now() }); dirty = true; if (!r.ok) toast(r.reason); render(); };
const ask = (m, f) => () => { if (confirm(m)) f(); };

let last = {};
const paint = (el, key, node) => { if (last[el.id] === key) return; last[el.id] = key; const f = el.contains(document.activeElement) ? document.activeElement.dataset?.k : null; el.replaceChildren(...[node].flat()); if (f) el.querySelector(`[data-k="${f}"]`)?.focus(); };
function render() {
  if (!sim || !live) return; const e = sim.e, s = e.s, t = now();
  if (!$('#v-trade').hidden) {
    paint($('#prices'), Math.floor(t / 500), P.MARKETS.map((m) => { const q = s.qp[m], ok = q && t - q.t <= P.maxAge; return h('div', { class: 'p-price' }, `${m} 合格價格`, h('b', {}, q ? px(q.px) : '—'), h('span', {}, ok ? `Binance ${px(q.a)} · Coinbase ${px(q.b)}` : '目前沒有合格價格')); }));
    const v = val(), rate = s.var[v.mkt] ? P.cover.mult * P.cover.k * Math.sqrt(s.var[v.mkt] * P.cover.waitMin) : null, f = s.funding.rate[v.mkt]; $('#order-info').replaceWith(Object.assign(dl([['預估入場價', v.px ? px(v.px) : '—'], ['止損價', v.stop ? px(v.stop) : '—'], ['所需保證金', usd(v.notional / v.lev)], ['預估資金費率（8 小時）', f === undefined ? '—' : pct(f, 4)]]), { id: 'order-info' }));
    const w0 = worstCase({ side: 1, notional: v.notional, entry: 1, stop: 1 - v.dist }), w1 = rate && worstCase({ side: 1, notional: v.notional, entry: 1, stop: 1 - v.dist, rate, cover: true }), no = e.whyNoOpen(v.mkt, v.side), nc = no ?? e.whyNoCover(v.mkt) ?? e.whyCoverLimits(ME, v.side, v.notional);
    paint($('#cmp'), JSON.stringify([v.notional, v.dist, rate, no, nc]), [
      h('div', { class: 'p-opt' }, h('h3', {}, '一般止損'), dl([['止損虧損', usd(w0.stopLoss) + ' 起'], ['復活費', '無'], ['開倉費，最多', usd(w0.openFee)], ['平倉費，最多', usd(w0.closeFee)]]), h('p', { class: 'p-total' }, usd(w0.total) + ' 起'), h('p', { class: 'p-small' }, '用下一個合格價格成交，滑價時會更多。碰到就出場。'), h('button', { class: 'p-btn', type: 'button', 'data-k': 'plain', disabled: !!no, title: no, on: { click: () => place(false) } }, '模擬下單')),
      h('div', { class: 'p-opt' }, h('h3', {}, '插針復活'), dl(w1 ? [['止損虧損', usd(w1.stopLoss)], [`復活費 ${pct(rate)}`, usd(w1.reviveFee)], ['開倉費，最多', usd(w1.openFee)], ['平倉費，最多', usd(w1.closeFee)]] : [['費率', '計算中']]), h('p', { class: 'p-total' }, w1 ? usd(w1.total) : '—'), h('p', { class: 'p-small' }, `按止損價鎖定。碰到止損才收復活費。保障至 ${when(t + P.cover.term).slice(0, -3)}`), h('button', { class: 'p-btn p-main', type: 'button', 'data-k': 'cover', disabled: !!nc, title: nc, on: { click: () => place(true) } }, '鎖定費率並模擬下單')),
      ...(nc ? [h('p', { class: 'p-small', style: 'grid-column:1/-1;margin:0' }, '目前不能購買插針復活：' + nc)] : [])]);
    const a = e.account(ME); $('#bal').textContent = `可用 ${usd(a.free)} 模擬 USDC` + (a.reserved ? `，預留復活費 ${usd(a.reserved)}` : '');
    const ps = e.open((p) => p.acct === ME); if (ps.length) paint($('#positions'), Math.floor(t / 500), ps.map((p) => posCard(p, t))); else paint($('#positions'), 'none', h('p', { class: 'p-small' }, '目前沒有倉位。'));
  }
  if (!$('#v-log').hidden) paint($('#log-out'), String(log.at(-1)?.n) + log.length, logView());
  if (!$('#v-risk').hidden) paint($('#risk-out'), Math.floor(t / 1000), riskView(t));
}
function posCard(p, t) {
  const c = p.cover, cur = sim.e.px(p.mkt), u = sim.e.upnl(p, cur ?? p.entry), wait = p.status === 'waiting', b = (l, k, f) => h('button', { class: 'p-btn', type: 'button', 'data-k': p.id + k, on: { click: f } }, l);
  const st = wait ? ['等待判定', 'wait'] : c?.status === 'revived' ? ['已復活', 'ok'] : c?.status === 'active' ? ['保障中', 'ok'] : ['一般倉位', ''], left = c ? c.trigAt + P.cover.wait - t : 0, cov = c?.status === 'active';
  const mv = () => { const x = prompt((cov || c?.status === 'revived' ? '警告：移動止損後，插針復活保障立即失效，之後只是一般止損。\n\n' : '') + '新的止損價：', p.stop ?? ''); if (x === null) return; const n = +x; if (!(n > 0)) return toast('止損價格式不正確'); act('moveStop', p.id, { stop: n }); };
  return h('div', { class: 'p-pos' }, h('div', { class: 'p-between' }, h('h3', {}, `${p.mkt} ${SIDE[p.side]} ${usd(p.qty * p.entry, 0)} · ${p.lev} 倍`), h('span', { class: 'p-badge ' + st[1] }, st[0])),
    wait ? [h('p', { class: 'p-count', role: 'timer' }, left > 0 ? dur(left) : '等待第一個合格價格'), h('p', { class: 'p-small' }, `虧損已鎖在止損價。判定時${p.side > 0 ? '高於' : '低於'} ${px(p.stop)} 就復活；現在是 ${cur ? px(cur) : '—'}。`)] : null,
    c?.status === 'revived' ? h('p', { class: 'p-warn' }, '倉位已還你，但止損仍在原價。再碰到就結束，不會再復活。') : null,
    grid([['入場價', px(p.entry)], ['止損價', p.stop ? px(p.stop) : '未設定'], [wait ? '鎖定損益' : '未實現損益', usd(u)], ['已付手續費', usd(p.fees + (c?.feePaid ?? 0))], ...(c && ['active', 'revived', 'waiting'].includes(c.status) ? [['保障到期', when(c.expires)], ['剩餘保障', dur(c.expires - t)], ['鎖定費率', pct(c.rate)]] : [])]),
    h('div', { class: 'p-row' }, wait ? b('放棄，以止損價結束', 'g', ask('放棄後會立即以止損價結束，復活費不退。', () => act('giveUp', p.id))) : [b('平倉', 'c', () => act('close', p.id)), b('減倉一半', 'h', () => act('close', p.id, { frac: .5 })), b('移動止損', 'm', mv), cov ? b('取消保障', 'x', ask('取消後，這個倉位不能再購買保障。', () => act('cancelCover', p.id))) : null]));
}
function logView() {
  const j = log.filter((e) => ['triggered', 'revived', 'closed'].includes(e.type)).reverse(); if (!j.length) return h('p', {}, '還沒有紀錄。先在「報價與模擬下單」開一筆，或看示範。');
  return h('div', { class: 'p-scroll' }, h('table', { class: 'p-table' }, h('thead', {}, h('tr', {}, ...['時間', '事件', '止損價', '採用價', 'Binance', 'Coinbase', '損益／費用'].map((x) => h('th', { scope: 'col' }, x)))), h('tbody', {}, j.map((e) => { const p = sim.e.find(e.pos); return h('tr', {}, h('td', {}, when(e.judgedAt ?? e.t)), h('td', {}, `${e.mkt} ${e.type === 'triggered' ? '觸發，虧損鎖定' : e.type === 'revived' ? '復活' : WHY[e.why]}`), h('td', {}, p?.stop ? px(p.stop) : '—'), h('td', {}, px(e.type === 'closed' ? e.refPx ?? e.px : e.px)), h('td', {}, e.src ? px(e.src[0]) : '—'), h('td', {}, e.src ? px(e.src[1]) : '—'), h('td', {}, e.type === 'triggered' ? '復活費 ' + usd(e.fee) : e.type === 'closed' ? usd(e.pnl) : '—')); }))));
}
function riskView(t) {
  const e = sim.e, s = e.s, u = e.coverUsage(), nav = e.nav(), q = s.qp.BTC, he = e.hedgeEquity(), bar = (a, b) => `${usd(a, 0)} / ${usd(b, 0)}`;
  return [h('div', { class: 'p-card' }, grid([['池子淨值 NAV', usd(nav)], ['今日變化', pct(nav / s.dayStart - 1)], ['鏈上金庫（模擬）', `${usd(s.pool.cash)}，${pct(s.pool.cash / (s.pool.cash + he), 1)}`], ['對沖場所（模擬）', `${usd(he)}，${pct(he / (s.pool.cash + he), 1)}`], ...P.MARKETS.map((m) => [`${m} 使用者淨部位`, usd(e.userNet(m) * (e.px(m) ?? 0))]), ...P.MARKETS.map((m) => [`${m} 對沖部位`, usd(s.hedge.pos[m].qty * (e.px(m) ?? 0))]), ['資料時間', q ? when(q.t) : '—']])), h('div', { class: 'p-card' }, h('h2', {}, '插針復活額度'), grid([['做多已售', bar(u.long, u.sideCap)], ['做空已售', bar(u.short, u.sideCap)], ['合計已售', bar(u.total, u.totalCap)], ['準備金', bar(u.reserve, u.reserveCap)], ['等待判定', String(e.open((p) => p.status === 'waiting').length) + ' 筆'], ['今日損益', usd(s.coverDay)]])), h('p', { class: 'p-small' }, '控制權：這個模擬完全在你的瀏覽器執行。正式系統由營運方控制暫停與升級，並非去中心化，也不保本。')];
}
$('#export').onclick = () => save('wick-sim-log.json', JSON.stringify({ note: '模擬紀錄，非真實資金', formula: P.VERSION, log, positions: sim ? { ...sim.e.s.pos, ...sim.e.s.done } : {} }, null, 1), 'application/json');
$('#reset').onclick = ask('清除這個瀏覽器的模擬倉位與紀錄？', () => { if (!live) return; localStorage.removeItem(KEY); const { var: v, var15, varAt, qp, src, funding } = sim.e.s; log = []; newSim(); Object.assign(sim.e.s, { var: v, var15, varAt, qp, src }); sim.e.s.funding.rate = funding.rate; dirty = true; msg(''); render(); });
$('#notify').onclick = async () => { if (!window.Notification) return toast('這個瀏覽器不支援通知，頁面內仍會提示。'); const r = await Notification.requestPermission(); toast(r === 'granted' ? '通知已開啟。頁面需保持開啟。' : '通知未開啟，頁面內仍會提示。'); };

// ---- 意願表單 ----
let choice = null;
$$('[data-choice]').forEach((b) => { b.onclick = async () => { choice = b.dataset.choice; $$('[data-choice]').forEach((x) => x.setAttribute('aria-pressed', x === b)); const m = $('#intent-msg'); if (once.choice) { m.textContent = '這次已記錄過你的選擇。'; return; } const v = val(); m.textContent = '記錄中…'; try { const r = await record({ kind: 'choice', choice, mkt: v.mkt, side: v.side, bucket: v.notional <= 200 ? '<=200' : v.notional <= 500 ? '<=500' : '<=1000', checked: !!once.check }); sid = r.id; once.choice = 1; m.textContent = '已匿名記錄，謝謝。'; $('#contact').hidden = false; } catch (e) { m.textContent = '沒有記錄成功：' + e.message; } }; });
$('#contact').onsubmit = async (e) => { e.preventDefault(); const f = new FormData(e.target), m = $('#intent-msg'), c = f.get('contact').trim(); if (!c) return void (m.textContent = '沒有填寫聯絡方式，不需要送出。'); if (!f.get('consent')) return void (m.textContent = '請先勾選同意，或直接略過。'); const b = $('button', e.target); b.disabled = true; try { await record({ kind: 'contact', contact: c, consent: true, choice, ref: sid, checked: !!once.check, website: f.get('website') }); e.target.reset(); e.target.hidden = true; m.textContent = '已收到。只會用來通知測試進度。'; } catch (x) { m.textContent = x.message; b.disabled = false; } };

// ---- 示範劇本 ----
const DEMO = { back: [[0, 100000], [90, 99400], [100, 98500], [104, 98100], [108, 98900], [112, 99300], [115, 99600], [130, 100200], [200, 100600]], gone: [[0, 100000], [90, 99400], [100, 98500], [106, 98000], [115, 98300], [150, 97600], [200, 97200]], again: [[0, 100000], [90, 99400], [100, 98500], [108, 98900], [115, 99600], [140, 99700], [170, 98800], [200, 98200]] };
let demoTimer; const at = (p, m) => { const i = p.findIndex((x) => x[0] >= m); if (i <= 0) return p[0][1]; const [a, x] = p[i - 1], [b, y] = p[i]; return x + (y - x) * (m - a) / (b - a); };
$$('[data-demo]').forEach((b) => { b.onclick = () => {
  clearInterval(demoTimer); const path = DEMO[b.dataset.demo], T = Date.UTC(2026, 0, 5, 1), ev = [], d = new Sim({ t: T, on: (e) => ev.push(e) }), out = $('#demo-out'); const p = (m, s = 0) => { const t = T + m * 60_000 + s, x = at(path, m); d.do({ type: 'pair', mkt: 'BTC', a: { px: x, ts: t }, b: { px: x, ts: t }, t }); };
  const v = .0024 ** 2 / 15; d.do({ type: 'vol', mkt: 'BTC', v, v15: v, t: T }); d.do({ type: 'deposit', acct: 'd', amt: 1000, t: T }); p(0); const o = { acct: 'd', mkt: 'BTC', side: 1, notional: 1000, lev: 5, stop: 99000, t: T }; d.do({ type: 'quote', id: 'q', ...o }); d.do({ type: 'open', id: 'o', cover: true, quoteId: 'q', ...o }); p(0, 1000);
  const pts = []; let m = 0; const X = (z) => 40 + z / 200 * 540, Y = (z) => 170 - (z - 97000) / 4000 * 150, ns = 'http://www.w3.org/2000/svg', g = (n, a, t) => { const e = document.createElementNS(ns, n); for (const k in a) e.setAttribute(k, a[k]); if (t) e.textContent = t; return e; };
  const svg = g('svg', { viewBox: '0 0 600 190', class: 'p-chart', role: 'img', 'aria-label': '示範價格走勢與止損線' }), line = g('polyline', { fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2.5 }); svg.append(g('line', { x1: 40, x2: 580, y1: Y(99000), y2: Y(99000), stroke: 'var(--muted)', 'stroke-dasharray': '5 5' }), g('text', { x: 42, y: Y(99000) - 6, 'font-size': 13, fill: 'var(--muted)' }, '止損 99,000'), line);
  const list = h('ol', { class: 'p-list' }, h('li', {}, '以 100,000 做多 $1,000，止損 99,000，復活費率鎖定 0.24%。')); out.replaceChildren(svg, list); let seen = ev.length; const say = (e) => ({ triggered: () => `碰到止損。虧損鎖在 $10，收復活費 ${usd(e.fee)}，開始等 15 分鐘。`, revived: () => `15 分鐘後價格 ${px(e.px)}，高於止損價。倉位還原，帳面 ${usd((e.px - 100000) * .01)}。`, closed: () => `${WHY[e.why]}，虧損 ${usd(-e.pnl)}。` })[e.type]?.();
  const step = () => { for (let i = 0; i < 2 && m <= 200; i++, m++) { p(m, 2000); pts.push(`${X(m)},${Y(at(path, m))}`); } line.setAttribute('points', pts.join(' ')); for (; seen < ev.length; seen++) { const x = say(ev[seen]); if (x) list.append(h('li', {}, `第 ${Math.round((ev[seen].t - T) / 60_000)} 分鐘：${x}`)); } if (m > 200) { clearInterval(demoTimer); const z = d.e.s.pos.o; if (z) list.append(h('li', {}, `示範結束：倉位還在，未實現損益 ${usd(d.e.upnl(z, d.e.px('BTC')))}。之後仍可能再碰止損。`)); } }; demoTimer = setInterval(step, 100);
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
addEventListener('hashchange', () => { const n = location.hash.slice(1); if (tabs.some((b) => b.dataset.tab === n)) show(n, false); });
show(tabs.some((b) => b.dataset.tab === location.hash.slice(1)) ? location.hash.slice(1) : 'check', false);
