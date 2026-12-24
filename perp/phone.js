// 手機版畫面（寬度 999px 以下）。只負責顯示與操作；規則、金額與判定都來自引擎，桌面版另在 index.html。
// 每 0.5 秒用樣板產生整頁 HTML，再只改有變動的節點；所有外來文字都先經過 esc()。
import { BRAND, logo } from './brand.js?v=10';
import { P } from './core/params.js?v=10';
import { SIDE, WHY, usd, signed, px, pct, dur, ctaText, coverRate, compare, blockReason, gapOf, overlayOf, focusOf, draft, liqPrice, retouchNote, lossOf, stateOf, gauge, feeCap, tpBad, tpGain, orderRows, amts, maxPay } from './view.js?v=10';
import { ladder, spreadOf, big } from './market.js?v=10';
import { overlay as replayOverlay, group } from './replay.js?v=10';
import { clean, restore } from './indicators.js?v=10';

export const I = {assets:'<path d="M5 7.5h13A1.5 1.5 0 0 1 19.5 9v8.5A1.5 1.5 0 0 1 18 19H6a1.5 1.5 0 0 1-1.5-1.5V6.5A1.5 1.5 0 0 1 6 5h10"/><path d="M15.5 13.2h.1"/>',earn:'<circle cx="12" cy="12" r="8"/><path d="M12 12V4M12 12l6.9 4"/>',fork:'<path d="M3 7c5 0 5 8 9 8s4-9 9-9"/><path d="M14 14c2 3 4 4 7 4"/>',theme:'<circle cx="12" cy="12" r="8"/><path d="M12 4v16M15 5v14M18 8v8"/>',back:'<path d="M19 12H5M11 6l-6 6 6 6"/>',dn:'<path d="m6 9 6 6 6-6"/>',x:'<path d="M6 6l12 12M18 6 6 18"/>',info:'<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 7.8v.1"/>',fx:'<path d="M4 19h16"/><path d="m4.5 14 4-5 4 3.5L19.5 5"/><circle cx="8.5" cy="9" r="1.2"/><circle cx="12.5" cy="12.5" r="1.2"/>',full:'<path d="M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15"/>',exit:'<path d="M9 4.5V9H4.5M19.5 9H15V4.5M15 19.5V15h4.5M4.5 15H9v4.5"/>',trade:'<path d="M8 4v3M8 16v4M16 4v4M16 15v5"/><rect x="5.5" y="7" width="5" height="9" rx="1"/><rect x="13.5" y="8" width="5" height="7" rx="1"/>',pos:'<path d="M4 8.5 12 4.5l8 4-8 4z"/><path d="m4 12.5 8 4 8-4M4 16.3l8 4 8-4"/>',check:'<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5M8 10.7l1.9 1.9 3.3-3.7"/>',more:'<path d="M4.5 7h15M4.5 12h15M4.5 17h15"/>',minus:'<path d="M6 12h12"/>',plus:'<path d="M6 12h12M12 6v12"/>',ok:'<path d="m5.5 12.5 4.2 4.2 8.8-9.4"/>',next:'<path d="m9 6 6 6-6 6"/>',up:'<path d="M12 16V5M7.5 9 12 4.5 16.5 9M5 19.5h14"/>'};
const coin = (m,s=28)=>m==='BTC'?`<svg width="${s}" height="${s}" viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="14" fill="#f7931a"/><path d="M11 8.2h4.2a2.7 2.7 0 0 1 0 5.5H11zm0 5.5h4.9a3 3 0 0 1 0 6H11zM9 8.2h2M9 19.7h2M12.3 6v2.2M15 6v2.2M12.3 19.7V22M15 19.7V22" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`:`<svg width="${s}" height="${s}" viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="14" fill="#627eea"/><path d="M14 4.5 8.3 14.2 14 17.5l5.7-3.3z" fill="#fff"/><path d="M8.3 15.7 14 23.5l5.7-7.8-5.7 3.3z" fill="#fff" opacity=".75"/></svg>`;

export const i = (n, c = '') => `<svg class="i ${c}" viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const fx = (x, d = 2) => x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }), z2 = (n) => String(n).padStart(2, '0'), hm = (t) => { const d = new Date(t); return `${z2(d.getHours())}:${z2(d.getMinutes())}`; }, hms = (t) => `${hm(t)}:${z2(new Date(t).getSeconds())}`, md = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; }, mdhm = (t) => `${md(t)} ${hm(t)}`;
export const tone = (x) => (x >= .005 ? 'up' : x <= -.005 ? 'down' : ''), chgOf = (x) => (x >= 5e-5 ? '+' : x <= -5e-5 ? '−' : '') + fx(Math.abs(x * 100)) + '%', cv = (n) => `var(--${n})`;
const TFS = [['1m', '1分'], ['5m', '5分'], ['15m', '15分'], ['1h', '1時']];

// ---- 只改有變動的節點：保留焦點、捲動位置與 data-keep 裡的外部元件 ----
const keyOf = (n) => (n.nodeType === 1 ? `${n.tagName}|${n.dataset?.v ?? n.id ?? ''}` : '#');
export function morph(a, b) {
  let x = a.firstChild;
  for (const y of [...b.childNodes]) { let m = x; const k = keyOf(y); while (m && keyOf(m) !== k) m = m.nextSibling; if (!m) { a.insertBefore(y, x); continue; } if (m === x) x = x.nextSibling; else a.insertBefore(m, x); sync(m, y); }
  while (x) { const n = x.nextSibling; x.remove(); x = n; }
}
function sync(a, b) {
  if (a.nodeType !== 1) { if (a.data !== b.data) a.data = b.data; return; } if (a.isEqualNode(b)) return; const live = a === document.activeElement && a.tagName === 'INPUT';
  for (const { name: n } of [...a.attributes]) if (!b.hasAttribute(n) && n !== 'inert' && !(n === 'style' && a.dataset.own)) a.removeAttribute(n);
  for (const { name: n, value: v } of b.attributes) if (a.getAttribute(n) !== v && !(live && n === 'value')) { a.setAttribute(n, v); if (n === 'value') a.value = v; }
  if (a.tagName === 'INPUT' && !live && a.value !== (b.getAttribute('value') ?? '')) a.value = b.getAttribute('value') ?? '';
  if (!a.hasAttribute('data-keep')) morph(a, b);
}

export function createPhone(c) {
  const root = document.getElementById('m'), $ = (s) => root.querySelector(s), store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };
  let ind; try { ind = restore(JSON.parse(store('wick-ind'))); } catch { ind = restore(); }
  const S = { nav: 'trade', sub: null, v: 'chart', o: null, pt: 'pos', ind, k: 'loading', from: null, seen: store('wick-seen') }, plot = Object.assign(document.createElement('div'), { className: 'plot' }); plot.setAttribute('role', 'img');
  let chart = null, html = '', opened = null;
  const mkt = () => c.form.elements.mkt.value, dp = (m = mkt()) => (m === 'BTC' ? 1 : 2), D = (m = mkt()) => c.mk.d[m], eng = () => c.sim?.e, open = () => eng()?.open((p) => p.acct === c.ME).sort((a, b) => (b.status === 'waiting') - (a.status === 'waiting') || b.openedAt - a.openedAt) ?? [];
  const mine = (m = mkt()) => (eng() ? focusOf(eng(), c.ME, m, c.focusId) : null);
  /** 顯示用價格：合格價格 → 標明時間的最後一筆 → 隨站快照 → 另一分頁鎖住時的幣安中間價。只有第一種能成交。 */
  const price = (m = mkt()) => { const q = eng()?.s.qp[m], t = c.now(), pair = D(m).pair, b = D(m).book; if (q) return { px: q.px, ok: t - q.t <= P.maxAge, tag: t - q.t <= P.maxAge ? '' : `延遲 ${hms(q.t)}` }; if (c.notice && b && !b.snap) { const s = spreadOf(b.v); if (s) return { px: s.mid, ok: false, tag: '幣安中間價' }; } return pair ? { px: pair.v.px, ok: false, tag: `${pair.snap ? '快照 ' : ''}${mdhm(pair.at)}` } : null; };
  const srcNote = (m, keys) => { const l = keys.filter((k) => D(m)[k]).map((k) => [c.mk.state(m, k), D(m)[k].at]), s = l.find((x) => x[0] === 'snap'), late = l.find((x) => x[0] === 'late'); return !l.length ? '幣安行情讀取中' : s ? `歷史快照 ${mdhm(s[1])}，不是即時行情` : late ? `幣安行情延遲，最後更新 ${hms(late[1])}` : '幣安行情'; };
  const sk = (w, h, x = '') => `<span class="sk" style="display:block;width:${w};height:${h}px;${x}"></span>`;

  // ---- 共用區塊 ----
  const top = () => `<header class="top" data-v="top"><h1><button class="brand" data-a="nav:trade" aria-label="${BRAND.name}，回交易頁">${logo(22)}<span>${BRAND.name}</span></button></h1><button class="simtag" data-a="o:sim">模擬／測試，非真實資金${i('info', 's')}</button></header>`;
  function mktBar() {
    const m = mkt(), p = price(), t = D().tick;
    return `<section class="mkt" data-v="mkt" aria-label="市場"><button class="mk-l" data-a="o:market" aria-label="切換市場，目前 ${m}/USDC">${coin(m)}<span><span class="mk-n">${m}/USDC${i('dn', 's')}</span><span class="mk-s">永續合約，最高 5 倍</span></span></button><button class="mk-r" data-a="o:stats" aria-expanded="${S.o === 'stats'}" aria-label="展開行情"><span><span class="mk-p${p && !p.ok ? ' old' : ''}">${p ? px(p.px) : sk('104px', 20, 'margin:0 0 4px auto')}</span>${p?.tag ? `<span class="mk-c mut">${esc(p.tag)}</span>` : t ? `<span class="mk-c ${t.v.chg > 0 ? 'up' : t.v.chg < 0 ? 'down' : ''}">${chgOf(t.v.chg)}</span>` : sk('56px', 12, 'margin-left:auto')}</span>${i('dn')}</button></section>`;
  }
  const tablist = (l, key, on, cls = '', label = '') => `<div class="tabs ${cls}" data-v="${key}" role="tablist"${label ? ` aria-label="${label}"` : ''}>${l.map(([k, n, x]) => `<button role="tab" aria-selected="${on === k}" tabindex="${on === k ? 0 : -1}" data-a="${key}:${k}">${n}${x === undefined ? '' : `<span class="n">${x}</span>`}</button>`).join('')}</div>`;
  const tools = (full) => `<div class="tools" data-v="tools"><div class="tf" role="radiogroup" aria-label="時間週期">${TFS.map(([k, n]) => `<button role="radio" aria-checked="${c.tf === k}" data-a="tf:${k}"><span>${n}</span></button>`).join('')}</div><span class="sp"></span><button class="t2" data-a="o:ind">${i('fx')}指標</button>${full ? '' : `<button class="t2" data-a="o:full" aria-label="全螢幕圖表">${i('full')}</button>`}</div>`;
  function canvas() {
    const b = chart?.hover ?? chart?.last, col = b && (b.close >= b.open ? 'up' : 'down'), g = (x) => fx(x, dp()), v = b ? chart.values() : {}, bare = !!overlayNow().ov && S.nav === 'trade', kv = (n, x) => `${n} <b class="${col}">${g(x)}</b>`;
    const load = S.k === 'loading' && !b, state = { stale: `K 線延遲，最後更新 ${hms(chart?.liveAt ?? Date.now())}，重新連線中`, snap: `歷史快照${c.snapData ? ' ' + mdhm(c.snapData.at) : ''}，不是即時行情`, error: 'K 線讀取失敗，下單不受影響' }[S.k];
    return `<div class="cv" data-v="cv"><div class="fill" data-v="plot" data-keep="plot"></div>${load ? `<div class="skel" data-v="sk">${[38, 46, 41, 52, 60, 55, 66, 61, 70, 58, 49, 54, 63, 72, 68, 59, 64, 73, 78, 69].map((h) => `<span class="sk" style="flex:1;height:${8 + h % 13}%;margin-bottom:${h * .8}%"></span>`).join('')}</div><span class="sr" role="status">正在載入行情</span>` : ''}${b ? `<div class="lg" data-v="lg"><div>${kv('開', b.open)} ${kv('高', b.high)} ${kv('低', b.low)} ${kv('收', b.close)}</div>${S.ind.ma && !bare && v.ma ? `<div>${v.ma.map((x, k) => (x === null ? '' : `<i style="color:var(--ma${k + 1})">均線${k ? S.ind.slow : S.ind.fast} ${g(x)}</i>`)).join('')}</div>` : ''}${S.ind.bb && !bare && v.bb ? `<div style="color:var(--bb)">布林${S.ind.len},${S.ind.mult} ${g(v.bb[0])} ${g(v.bb[2])}</div>` : ''}</div>` : ''}${state ? `<div class="kst${S.k === 'error' ? ' mid' : ''}" data-v="kst" role="status"><span>${state}</span>${S.k === 'error' ? '<button class="btn" data-a="retry">重試</button>' : ''}</div>` : ''}</div>`;
  }
  const rowsFit = (h, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(((root.clientHeight || innerHeight) - h) / 22 )));
  const wait = (t) => `<div class="blk" data-v="blk"><div class="empty">${t}</div></div>`;
  function book() {
    const m = mkt(), b = D().book?.v; if (!b) return wait('訂單簿讀取中'); const n = rowsFit(44 + 52 + 44 + 32 + 40 + 38 + 89 + 104, 12, 40) / 2 | 0, a = ladder(b.asks, n), d = ladder(b.bids, n), sa = a.at(-1)?.sum ?? 0, sd = d.at(-1)?.sum ?? 0, top = Math.max(sa, sd) || 1, sp = spreadOf(b), w = sd / (sa + sd || 1);
    const r = (x, k) => `<div class="lv ${k}" style="--d:${(x.sum / top).toFixed(3)}"><b>${fx(x.px, dp())}</b><span>${fx(x.q, 3)}</span><span>${fx(x.sum, 3)}</span></div>`;
    return `<div class="blk" data-v="blk"><div class="bh"><span>價格 USDC</span><span>數量 ${m}</span><span>累計 ${m}</span></div><div class="bk">${[...a].reverse().map((x) => r(x, 'down')).join('')}</div><div class="md">${sp ? `<b>${px(sp.mid)}</b>中間價<span class="sp"></span>價差 ${fx(sp.abs, dp())}` : ''}</div><div class="bk">${d.map((x) => r(x, 'up')).join('')}</div><div class="ib"><div class="ls"><i style="width:${(w * 100).toFixed(1)}%;background:var(--up)"></i><i style="flex:1;background:var(--down)"></i></div><div><span class="up">買 ${fx(w * 100, 0)}%</span><span class="mut">前 ${n} 檔，${esc(srcNote(m, ['book']))}</span><span class="down">賣 ${fx(100 - w * 100, 0)}%</span></div></div></div>`;
  }
  function trades() {
    const m = mkt(), l = D().trades?.v; if (!l) return wait('成交讀取中'); const n = Math.max(6, Math.min(30, Math.floor(((root.clientHeight || innerHeight) - 390) / 25)));
    return `<div class="blk" data-v="blk"><div class="bh"><span>價格 USDC</span><span>數量 ${m}</span><span>時間</span></div><div class="bk">${l.slice(0, n).map((t) => `<div class="lv ${t.sell ? 'down' : 'up'}" style="--d:0"><b>${fx(t.px, dp())}</b><span>${fx(t.q, 3)}</span><span>${hms(t.t)}</span></div>`).join('')}</div><p class="fn1">${esc(srcNote(m, ['trades']))}，綠色為主動買，紅色為主動賣</p></div>`;
  }
  function fund() {
    const p = D().prem?.v, f = D().fund?.v, n = +c.form.elements.notional.value || 500; if (!p) return wait('資金費讀取中'); const m = f && Math.max(...f.map((x) => Math.abs(x.rate)), 1e-9);
    return `<div class="blk pad" data-v="blk"><div class="dl"><span>目前費率</span><b>${fx(p.rate * 100, 4)}%</b></div><div class="dl"><span>下次結算</span><b>${hm(p.next)}</b></div><div class="dl"><span>$${fx(n, 0)} 倉位每次約</span><b>${p.rate >= 0 ? '多方付' : '空方付'} $${fx(Math.abs(n * p.rate), 3)}</b></div><div class="cv" style="min-height:96px;margin-top:8px">${f ? `<svg class="ch" width="100%" height="100%" viewBox="0 0 362 200" preserveAspectRatio="none" role="img" aria-label="近 7 天資金費率"><line x1="0" x2="362" y1="120" y2="120" stroke="var(--line)"/>${f.map((x, k) => { const h = Math.max(1.5, Math.abs(x.rate) / m * (x.rate > 0 ? 100 : 60)); return `<rect x="${(k * 17.3 + 3).toFixed(1)}" y="${(x.rate > 0 ? 120 - h : 120).toFixed(1)}" width="11" height="${h.toFixed(1)}" fill="${cv(x.rate > 0 ? 'up' : 'down')}"/>`; }).join('')}</svg>` : '<div class="empty">歷史費率讀取中</div>'}</div>${f ? `<p class="fn2"><span>${md(f[0].t)}</span><span>近 7 天，每 8 小時一次，${esc(srcNote(mkt(), ['fund']))}</span><span>${md(f.at(-1).t)}</span></p>` : ''}</div>`;
  }

  // ---- 倉位 ----
  const cov = (p) => p.cover?.status, side = (p) => `<span class="side ${p.side > 0 ? 'l' : 's'}">${SIDE[p.side]}</span><b>${p.mkt}</b><span class="sec sz">${p.lev} 倍，${usd(p.qty * p.entry, 0)}</span>`;
  const badge = (p) => ({ active: '<span class="bd">已加插針復活</span>', cancelled: '<span class="bd end">復活已取消</span>', voided: '<span class="bd end">復活已失效</span>', expired: '<span class="bd end">復活已到期</span>', revived: `<span class="bd">${i('ok', 's')}已復活</span>` })[cov(p)] ?? '';
  const btns = (p) => { const b = (k, n) => `<button class="btn" data-k="${p.id}${k}" data-a="${k}:${p.id}">${n}</button>`; return `<div class="btns">${b('close', '平倉')}${b('half', '減半')}${b('mv', '移動止損')}${cov(p) === 'active' ? b('cancel', '取消復活') : ''}</div>`; };
  function card(p, full) {
    const q = eng().px(p.mkt), u = eng().upnl(p, q ?? p.entry), l = liqPrice(p);
    return `<div class="card" data-v="c${p.id}"><div class="ph">${side(p)}${badge(p)}<span class="sp"></span><b class="${tone(u)}">${signed(u)}</b></div><div class="kv"><div>開倉價<b>${px(p.entry)}</b></div><div>止損<b class="${cov(p) === 'active' || cov(p) === 'revived' ? 'acc' : ''}">${p.stop ? px(p.stop) : '未設定'}</b></div><div>預估強平<b>${l ? px(l) : '無'}</b></div><div>報酬率<b class="${tone(u)}">${chgOf(u / p.margin)}</b></div></div>${full ? btns(p) : ''}</div>`;
  }
  function state(p) {
    const e = eng(), q = e.px(p.mkt), k = p.cover, st = stateOf(p, S.seen), head = (b) => `<div class="ph">${side(p)}<span class="sp"></span>${b}</div>`;
    if (st === 'wait') {
      const due = k.trigAt + P.cover.wait, left = due - c.now(), g = q ? gapOf(p, q) : null, up = p.side > 0, at = q ? gauge(p, q) : 50;
      return `<section class="pos stt" data-v="s${p.id}">${head('<span class="bd solid">等待判定</span>')}<div class="big"><div class="c" role="timer">${left > 0 ? dur(left) : '00:00'}</div><div class="g">${left <= 0 ? '等第一個合格價格' : !g ? '等待價格' : g.ok ? '目前在復活側' : `還差 <span class="acc">${usd(g.abs)}</span> 才會復活`}</div><small>${hm(due)} 判定</small><small>到時價格要${up ? '高於' : '低於'}止損價 ${px(p.stop)}</small></div>
<div class="ga" role="img" aria-label="目前價格在止損價的${g?.ok ? '復活側' : '不利側'}"><span class="${up ? 'mut' : 'acc'}" style="left:0">${up ? '等於或低於，以止損價結束' : '低於止損，復活'}</span><span class="${up ? 'acc' : 'mut'}" style="right:0">${up ? '高於止損，復活' : '等於或高於，以止損價結束'}</span><div class="tr"><i class="${up ? '' : 'w'}"></i><i class="${up ? 'w' : ''}"></i></div><div class="m" style="left:${at.toFixed(1)}%"></div></div><div class="ft"><span>等待中不強平。復活費 ${usd(k.feePaid)} 已收，不退。</span><span class="sp"></span><button class="btn" data-k="${p.id}giveUp" data-a="giveUp:${p.id}">放棄等待</button></div></section>`;
    }
    if (st === 'revived') { const u = e.upnl(p, q ?? p.entry); return `<section class="pos stt" data-v="s${p.id}">${head(badge(p))}<p class="hl">倉位已還你，但止損仍在原價</p><p class="sub">再碰到就結束，不會再復活。<span class="acc">${esc(retouchNote(c.rpData))}。</span></p><div class="kv"><div>未實現損益<b class="${tone(u)}">${signed(u)}</b></div><div>判定價<b>${px(k.judge.px)}</b></div><div>止損<b class="acc">${px(p.stop)}</b></div><div>已收復活費<b>${usd(k.feePaid)}</b></div></div>${btns(p)}</section>`; }
    const l = lossOf(p), again = p.why === 'secondStop', gave = p.why === 'gaveUp', dot = (cls, n, t) => `<div class="${cls}">${n}<b>${hm(t)}</b></div>`;
    return `<section class="pos stt" data-v="s${p.id}">${head('<span class="bd end">已結束</span>')}<p class="hl">${again ? '再碰止損' : gave ? '放棄等待' : '沒有復活'}，共損失 <span class="down">${usd(l.total)}</span></p><p class="sub">${again ? '' : gave ? '' : '15 分鐘後價格沒有回到有利側。'}以止損價 ${px(p.stop)} 結束。${again ? '這次復活沒有改變結果。' : '復活費不退。'}</p><div class="tl${again ? '' : ' two2'}">${dot('d', '碰到止損', k.trigAt)}${again ? dot('a', '復活', k.revivedAt) + dot('d', '再碰止損', p.closedAt) : dot('', gave ? '放棄' : '判定', p.closedAt)}</div><div class="kv k3"><div>止損損失<b>${usd(l.move)}</b></div><div>開平倉費<b>${usd(l.fees)}</b></div><div>復活費<b class="acc">${usd(l.revive)}</b></div></div><div class="btns"><button class="btn" data-a="nav:log">看判定紀錄</button><button class="btn" data-a="seen:${p.id}">知道了</button></div></section>`;
  }
  const events = () => c.log.filter((e) => ['triggered', 'revived', 'closed'].includes(e.type));
  const ords = () => (eng() ? orderRows(eng(), c.ME) : []);
  const ordRow = (o) => { const lim = o.kind === 'lim', kv = (n, x, k = '') => `<div>${n}<b class="${k}">${x}</b></div>`;
    return `<div class="card od" data-v="o${o.id}"><div class="ph"><b>${o.mkt} <span class="${o.side > 0 ? 'up' : 'down'}">${SIDE[o.side]}</span> ${usd(o.notional, 0)}</b><span class="bd">${lim ? '限價單' : '止盈'}</span><span class="sp"></span><button class="btn" data-k="${o.id}drop" data-a="${lim ? 'drop' : 'tpx'}:${o.id}" aria-label="取消${lim ? '限價單' : '止盈'} ${o.mkt}">取消</button></div><div class="kv">${kv(lim ? '限價' : '止盈價', px(o.px))}${kv('離現價', o.gap === null ? '等待價格' : `${o.gap > 0 ? '+' : ''}${pct(o.gap, 2)}`)}${lim ? kv(o.cover ? '復活費上限' : '插針復活', o.cover ? usd(o.cap) : '沒加', o.cover ? 'acc' : '') + kv('到期', mdhm(o.until)) : kv('碰到約賺', usd(tpGain(o, o.p.entry, o.px)), 'up') + kv('成交', '全部平倉')}</div></div>`; };
  function posBox() {
    if (c.notice && !eng()) return `<section class="pos" data-v="pos"><div class="empty tall">${esc(c.notice)}</div></section>`;
    const p = mine(), st = stateOf(p, S.seen), all = open(), rp = c.rp?.mkt === mkt() ? c.rp : null;
    if (rp) return `<section class="pos" data-v="pos"><div class="empty tall"><span>真實行情回放：${rp.mkt} ${SIDE[rp.side]}，${mdhm(rp.trigAt)} 碰到止損，${esc(c.rpEnd(rp))}</span><button class="btn" data-a="norp">離開回放</button></div></section>`;
    if (['wait', 'revived', 'ended'].includes(st)) return state(p) + (all.length > (st === 'ended' ? 0 : 1) ? `<button class="empty lnk" data-v="oth" data-a="nav:pos"><span>另有 ${all.length - (st === 'ended' ? 0 : 1)} 筆模擬倉位</span>${i('next', 's')}</button>` : '');
    const ev = events(), last = ev.at(-1), here = all.filter((x) => x.mkt === mkt());
    return `<section class="pos" data-v="pos">${tablist([['pos', '倉位', all.length], ['ord', '委託', ords().length], ['log', '判定紀錄', ev.length]], 'pt', S.pt, '', '倉位')}${!eng() ? `<div class="empty">${sk('60%', 14)}</div>` : S.pt === 'ord' ? (ords().length ? ordRow(ords()[0]) + (ords().length > 1 ? `<button class="empty lnk" data-a="ords"><span>共 ${ords().length} 筆委託</span>${i('next', 's')}</button>` : '') : '<div class="empty">沒有委託。限價單和止盈會列在這裡</div>') : S.pt === 'log' ? (last ? `<button class="empty lnk" data-a="nav:log"><span>${hm(last.judgedAt ?? last.t)} ${last.mkt} ${last.type === 'triggered' ? '碰到止損' : last.type === 'revived' ? '復活' : esc(WHY[last.why])}</span>${i('next', 's')}</button>` : '<div class="empty">還沒有判定紀錄</div>') : p && st === 'hold' ? card(p) + (all.length > 1 ? `<button class="empty lnk" data-a="nav:pos"><span>共 ${all.length} 筆模擬倉位</span>${i('next', 's')}</button>` : '') : all.length && !here.length ? `<button class="empty lnk" data-a="nav:pos"><span>${all[0].mkt} 有 ${all.length} 筆模擬倉位</span>${i('next', 's')}</button>` : '<div class="empty">還沒有模擬倉位，選方向就能開始</div>'}</section>`;
  }
  const act = () => `<div class="act" data-v="act"><button class="l-btn" data-a="buy:1">做多</button><button class="s-btn" data-a="buy:-1">做空</button></div>`;
  /** 主選單。加項目時在這裡加一列；欄數跟著項目數走。 */
  const NAV = [['trade', '交易'], ['assets', '資產'], ['earn', 'Earn'], ['check', '檢查'], ['more', '更多']], hasQ = () => c.earn.waits();
  const nav = () => `<nav class="nav n${NAV.length}" data-v="nav" aria-label="主選單">${NAV.map(([k, n]) => `<button data-a="nav:${k}"${S.nav === k ? ' aria-current="page"' : ''}><span class="ic">${i(k)}${k === 'assets' && (open().length || hasQ()) ? '<i class="dot"></i><span class="sr">有倉位或排隊</span>' : ''}</span>${n}</button>`).join('')}</nav>`;
  /** 我的資產裡的「永續合約」：持倉、委託、歷史。 */
  function posPage() {
    const all = open(), tab = `<div class="tf sb0" data-v="pt" role="radiogroup" aria-label="永續合約">${[['pos', `持倉 ${all.length}`], ['ord', `委託 ${ords().length}`], ['log', `歷史 ${events().length}`]].map(([k, n]) => `<button role="radio" aria-checked="${S.pt === k}" data-a="pt:${k}"><span>${n}</span></button>`).join('')}</div>`;
    if (S.pt === 'log') return tab + slot('log');
    if (S.pt === 'ord') return tab + `<div class="page flat" data-v="po">${ords().length ? ords().map((o) => ordRow(o)).join('') : '<div class="empty">沒有委託。限價單和止盈會列在這裡，可以隨時取消。</div>'}<div class="in"><p class="src">限價單 24 小時沒成交就取消。成交當下復活費若高過上限，整張單取消、不收費。止盈在等待判定期間不觸發。網頁要開著，委託才會動作。</p></div></div>`;
    const one = (p) => { const k = p.cover, st = stateOf(p), q = eng().px(p.mkt); return `<div class="one" data-v="${p.id}">${st === 'wait' || st === 'revived' ? state(p) : card(p, true)}<button class="lk in" data-a="look:${p.id}">${i('trade', 's')}在圖上看</button><div class="in"><div class="dl tpr"><span>止盈${st === 'wait' ? '<small>等待判定時不觸發</small>' : ''}</span><b>${p.tp ? px(p.tp) : '未設定'}</b><button class="btn" data-k="${p.id}tp" data-a="tp:${p.id}">${p.tp ? '修改' : '設定'}</button>${p.tp ? `<button class="btn" data-k="${p.id}tpx" data-a="tpx:${p.id}">取消</button>` : ''}</div></div>${cov(p) === 'active' ? `<div class="in"><h3>插針復活</h3><div class="dl"><span>有效到</span><b>${mdhm(k.expires)}</b></div><div class="dl"><span>碰到止損時收</span><b>${usd(k.reserved)}</b></div>${q ? `<div class="dl"><span>離止損還有</span><b>${fx(Math.max(0, p.side * (q - p.stop) / q * 100))}%</b></div>` : ''}<p class="src">復活後仍可能再虧，${esc(retouchNote(c.rpData))}。取消後，碰到止損就直接結束。</p></div>` : ''}</div>`; };
    return tab + `<div class="page flat" data-v="pp">${all.length ? all.map(one).join('') : c.earn.none('還沒有倉位', '開倉後，倉位、止損與判定倒數會列在這裡。', '去交易', 'nav:trade')}<div class="in"><p class="src">模擬帳戶只存在這個瀏覽器。關閉頁面期間不收價格；重新開啟後，等待中的倉位用恢復後第一個合格價格判定。</p>${c.asked ? '' : `<button class="row" data-a="ask"><span class="sp"><span class="t">真的上線時，你會選哪一種？</span><span class="d">花 5 秒回答，匿名</span></span>${i('next', 's')}</button>`}</div></div>`;
  }

  // ---- 檢查、更多與子頁 ----
  const slot = (k) => `<div class="page old" data-v="slot-${k}" data-keep="${k}"></div>`;
  const mini = (x) => { if (!x.path?.length) return '<span></span>'; const w = 84, h = 36, v = [...x.path, x.stop], hi = Math.max(...v), lo = Math.min(...v), n = x.path.length, X = (k) => k / (n - 1) * w, Y = (p) => 3 + (hi - p) / (hi - lo || 1) * (h - 6), a = X(Math.min(x.pre, n - 1)), b = X(Math.min(x.pre + 15, n - 1)); return `<svg width="${w}" height="${h}" aria-hidden="true"><rect x="${a.toFixed(1)}" width="${(b - a).toFixed(1)}" height="${h}" fill="var(--accent-bg)"/><line x2="${w}" y1="${Y(x.stop).toFixed(1)}" y2="${Y(x.stop).toFixed(1)}" stroke="var(--accent-text)" stroke-dasharray="3 3"/><polyline fill="none" stroke="var(--secondary)" stroke-width="1.4" stroke-linejoin="round" points="${x.path.map((p, k) => `${X(k).toFixed(1)},${Y(p).toFixed(1)}`).join(' ')}"/></svg>`; };
  function sample() {
    const r = c.rpData; if (!r) return `<h3>近期真實行情</h3>${c.rpFail ? '<p class="src">暫時讀不到歷史價格，5 分鐘內會再試。</p>' : sk('100%', 132, 'margin-top:10px')}`; const f = (l, n, a = '') => `<div class="fr ${a}" style="--w:${r.total ? (n / r.total).toFixed(3) : 0}"><span>${l}</span><b>${n}</b></div>`;
    return `<h3>範例：近 ${Math.round((r.at - r.from) / P.HOUR)} 小時行情</h3><p class="src t0">假設每小時各開多單與空單，止損 1.5%。不是真實交易，價格用 1 分鐘資料近似。</p><div class="fn">${f('碰到止損', r.total)}${f('15 分鐘後復活', r.revived, 'a')}${f('復活後又碰止損', r.retouch)}</div><h3>最近幾次</h3>${group(r.rows, c.rpEnd).slice(0, 6).map((l) => { const x = l[0]; return `<button class="ev" data-v="${x.id}" data-a="rp:${x.id}"><span><b>${x.mkt} ${SIDE[x.side]}${l.length > 1 ? `，${l.length} 筆` : ''}</b><small>${mdhm(x.trigAt)} 碰到 ${px(x.stop)}</small></span>${mini(x)}<span class="o ${x.revived && !x.retouchAt ? 'acc' : ''}">${x.revived ? '復活' : '沒復活'}<small>${!x.revived ? '止損價結束' : x.retouchAt ? '又碰止損' : r.at < x.openAt + P.cover.term ? '還沒再碰' : '未再碰'}</small></span></button>`; }).join('')}<p class="src">近期 ${r.total} 次碰到止損，${r.revived} 次復活，其中 ${r.retouch} 次又碰止損。</p>`;
  }
  const check = () => `<div class="page" data-v="check"><h2>你以前的止損，如果有插針復活會怎樣？</h2><p class="lead">貼上 Hyperliquid 地址，看碰過的止損在 15 分鐘後有沒有回來。只讀公開紀錄，不需要連錢包。</p><form class="fld" data-f="addr"><input id="m-addr" placeholder="0x 開頭的地址" maxlength="42" aria-label="Hyperliquid 地址" autocomplete="off" spellcheck="false"><button type="submit">查詢</button></form><button class="lk" data-a="o:csv">${i('up', 's')}改用 CSV 檔</button><p class="src t0">地址只從你的瀏覽器送到 Hyperliquid，我們不會收到。查詢成功會匿名記一次「有人用過」，不含地址。</p>${c.checked ? '<div data-v="out" data-keep="out"></div><button class="lk" data-a="sample">清除結果，看近期範例</button>' : sample()}</div>`;

  // ---- 抽屜 ----
  const sheet = (k, t, b, cls = '') => `<div class="scrim ${cls}" data-v="scr-${k}" data-a="o:"></div><section class="sheet ${cls}" data-v="o-${k}" role="dialog" aria-modal="true" aria-label="${t}" tabindex="-1"><div class="sh"><h2>${t}</h2><button class="x" data-a="o:" aria-label="關閉">${i('x')}</button></div>${b}</section>`;
  const spark = (v, w, h) => { const a = Math.max(...v), b = Math.min(...v); return `<svg width="${w}" height="${h}" aria-hidden="true"><polyline fill="none" stroke="${cv(v.at(-1) >= v[0] ? 'up' : 'down')}" stroke-width="1.5" stroke-linejoin="round" points="${v.map((p, k) => `${(k / (v.length - 1) * w).toFixed(1)},${(2 + (a - p) / (a - b || 1) * (h - 4)).toFixed(1)}`).join(' ')}"/></svg>`; };
  const O = {
    market: () => sheet('market', '選擇市場', `<div role="radiogroup" aria-label="市場">${P.MARKETS.map((m) => { const p = price(m), t = D(m).tick?.v, s = D(m).spark?.v; return `<button class="mrow" role="radio" aria-checked="${mkt() === m}" data-a="m:${m}">${coin(m, 32)}<span class="n">${m}/USDC<small>${t ? `24 時額 ${big(t.vol)}` : '讀取中'}</small></span>${s ? spark(s, 72, 30) : '<span></span>'}<span class="p">${p ? px(p.px) : ''}${t ? `<small class="${t.chg > 0 ? 'up' : 'down'}">${chgOf(t.chg)}</small>` : ''}</span></button>`; }).join('')}</div><p class="src">走勢是近 24 小時。${P.MARKETS.some((m) => D(m).tick?.snap || D(m).spark?.snap) ? '部分是歷史快照。' : ''}價格是幣安與 Coinbase 的平均，兩邊相差 0.1% 以內才會用來成交。</p>`),
    stats() {
      const m = mkt(), d = D(), t = d.tick?.v, p = d.prem?.v, o = d.oi?.v, r = d.ratio?.v, q = eng()?.s.src[m], pr = price(), dash = '讀取中', at = t && pr ? Math.max(0, Math.min(100, (pr.px - t.low) / (t.high - t.low || 1) * 100)) : 50;
      return `<div class="scrim u" data-v="scr-stats" data-a="o:"></div><section class="drop" data-v="o-stats" role="dialog" aria-label="行情" tabindex="-1"><div class="rng"><div>24 時最低<b>${t ? px(t.low) : dash}</b></div><div class="bar"><i style="left:${at.toFixed(1)}%"></i></div><div>24 時最高<b>${t ? px(t.high) : dash}</b></div></div><div class="two">${[['標記價', p && px(p.mark)], ['指數價', p && px(p.index)], ['成交額', t && big(t.vol)], ['未平倉量', p && o && big(o.qty * p.mark)], ['資金費率', p && fx(p.rate * 100, 4) + '%'], ['下次結算', p && hm(p.next)]].map(([a, b]) => `<div class="dl"><span>${a}</span><b>${b || dash}</b></div>`).join('')}</div>${r ? `<div class="dl bt"><span>多空帳戶比</span><b><span class="up">多 ${fx(r.long * 100, 1)}%</span>　<span class="down">空 ${fx(100 - +(r.long * 100).toFixed(1), 1)}%</span></b></div><div class="ls"><i style="width:${(r.long * 100).toFixed(1)}%;background:var(--up)"></i><i style="flex:1;background:var(--down)"></i></div>` : ''}<p class="src">以上是${esc(srcNote(m, ['tick', 'prem', 'oi', 'ratio']))}。${q?.a && q?.b ? `成交參考價：幣安 ${px(q.a.px)}，Coinbase ${px(q.b.px)}，相差 ${pct(Math.abs(q.a.px - q.b.px) / ((q.a.px + q.b.px) / 2))}。` : ''}</p></section>`;
    },
    ind() {
      const r = (k, n, d, cs, p) => `<div class="row"><span class="sp"><span class="t ln2">${n}${cs.map((x) => `<i class="ln" style="background:var(--${x})"></i>`).join('')}</span><span class="d">${d}</span></span>${p && S.ind[k] ? `<span class="prm">${p}</span>` : ''}<button class="sw" role="switch" aria-checked="${S.ind[k]}" aria-label="${n}" data-a="ind:${k}"><i></i></button></div>`, f = (l, k) => `<label>${l}<input id="p-${k}" data-p="${k}" inputmode="${k === 'mult' ? 'decimal' : 'numeric'}" value="${S.ind[k]}" aria-label="${l}"></label>`;
      return sheet('ind', '指標', r('ma', '均線', '最近幾根的平均價', ['ma1', 'ma2'], f('快', 'fast') + f('慢', 'slow')) + r('bb', '布林帶', '價格常見的波動範圍', ['bb'], f('根數', 'len') + f('倍數', 'mult')) + r('vol', '成交量', '每根 K 線的成交多寡', ['up', 'down']));
    },
    sim: () => sheet('sim', '這是模擬', `<p class="sec big1">模擬／測試，非真實資金。不接受入金，也不會送出任何真實訂單。</p><div class="dl" style="margin-top:10px"><span>價格、訂單簿、成交</span><b>真實行情（幣安、Coinbase）</b></div><div class="dl"><span>池子、倉位、損益</span><b>模擬</b></div><div class="dl"><span>紀錄存放</span><b>只在這個瀏覽器</b></div><button class="btn wide" data-a="o:">知道了</button>`),
    csv: () => sheet('csv', '改用 CSV 檔', `<p class="sec">Hyperliquid 只公開每個地址最近約 2,000 筆訂單狀態。更早的可以自己整理，檔案只在你的瀏覽器內計算。</p><div class="dl" style="margin-top:8px"><span>必要欄位</span><b>coin, side, stop, triggered_at</b></div><div class="dl"><span>選填</span><b>entry, opened_at, size</b></div><p class="src">時間未註明時區時當作 UTC。</p><div class="btns"><button class="btn" data-a="tpl">下載範本</button><button class="btn main" data-a="csv">選擇檔案</button></div>`),
    tp() {
      const v = c.val(), bad = v.tp !== null && tpBad(v);
      return sheet('tp', '止盈', `<div class="chips c5" role="radiogroup" aria-label="止盈">${[['0', '不設'], ['1', '1%'], ['2', '2%'], ['3', '3%'], ['c', '自訂']].map(([k, n]) => `<button role="radio" aria-checked="${v.tpk === k}" aria-pressed="${v.tpk === k}" data-a="tps:${k}"><span>${n}</span></button>`).join('')}</div>${v.tpk === 'c' ? `<div class="fld"><label for="m-tpx">止盈價</label><input id="m-tpx" inputmode="decimal" autocomplete="off" value="${esc(c.form.elements.tpx.value)}"><span>USDC</span></div>` : ''}<p class="${bad ? 'down' : 'sec'} tps" role="status">${esc(tpSay(v))}</p><button class="btn wide" data-a="o:">好</button>`, 'over');
    },
    fee() {
      const v = c.val(), e = eng(), rate = e ? coverRate(e, v.mkt) : null, w = compare(v, feeCap(v, rate)), cover = c.isCover(), l = v.base ? liqPrice(draft(v)) : null, { openFee: a, closeFee: b } = w.plain, r = (n, x, h) => `<div class="dl"><span>${n}${h ? `<small>${h}</small>` : ''}</span><b>${x}</b></div>`, no = '等待合格價格';
      return sheet('fee', '強平價與費用', r(v.type === 'lim' ? '限價' : '預估開倉價', v.base ? px(v.base) : no) + r('預估強平價', v.base ? (l ? px(l) : '無') : no, '有設止損時，會先碰到止損') + r('保證金', usd(v.notional / v.lev)) + r('止損價差虧損', usd(w.plain.stopLoss) + (cover ? '' : ' 起'), cover ? '' : '跳空時可能更多') + r('開平倉費，最多', usd(a + b), `開 ${usd(a)}，平 ${usd(b)}`) + (cover ? r(v.type === 'lim' ? '復活費，上限' : '復活費', w.cover ? usd(w.cover.reviveFee) : '等待費率', rate ? (v.type === 'lim' ? `費率 ${pct(rate)}，上限 ${pct(feeCap(v, rate))}` : `費率 ${pct(rate)}`) + '，碰到止損才收，不退' : '') + r('插針復活有效到', v.type === 'lim' ? '成交後 24 小時' : mdhm(c.now() + P.cover.term)) : '') + r('資金費', '另計，每 8 小時'), 'over');
    },
  };
  const usdNum = (x) => (x >= 1000 ? fx(x, 0) : fx(x, 0));
  /** 止盈：分段、自訂與結果說明。 */
  const tpSay = (v) => (v.tp === null ? '不設止盈，要自己平倉，或等碰到止損。' : tpBad(v) ?? `${v.side > 0 ? '漲' : '跌'}到 ${px(v.tp)} 就全部平倉，約賺 ${usd(tpGain(v, v.base, v.tp))}（已扣手續費）。等待判定時不會觸發。`);
  function order() {
    const v = c.val(), e = eng(), cover = c.isCover(), rate = e ? coverRate(e, v.mkt) : null, w = compare(v, feeCap(v, rate)), why = c.notice && !e ? c.notice : e ? blockReason(e, c.ME, v, cover) : '還沒有合格價格，請稍候', nc = cover && e?.whyNoCover(v.mkt), l = v.base ? liqPrice(draft(v)) : null, m = c.msg(), on = (y) => `aria-checked="${y}"`, ok = Number.isFinite(v.notional) && v.notional > 0, lim = v.type === 'lim', cap = w.cover && ok ? usd(w.cover.reviveFee) : '';
    const note = why ? `不能下單：${why}` : m.text;
    return `<section class="sheet ord" data-v="ord" role="dialog" aria-label="模擬下單" tabindex="-1"><div class="r1"><div class="seg" role="radiogroup" aria-label="方向"><button role="radio" ${on(v.side > 0)} class="${v.side > 0 ? 'on1' : ''}" data-a="side:1">做多</button><button role="radio" ${on(v.side < 0)} class="${v.side < 0 ? 'on-1' : ''}" data-a="side:-1">做空</button></div><button class="typ" data-a="typ" aria-label="下單方式，目前${lim ? '限價' : '市價'}，點擊切換">${lim ? '限價' : '市價'}${i('dn', 's')}</button><button class="x" data-a="o:" aria-label="關閉下單">${i('x')}</button></div>
${lim ? `<div class="fld"><label for="m-lim">限價</label><input id="m-lim" inputmode="decimal" autocomplete="off" value="${esc(c.form.elements.price.value)}"><span>USDC</span></div>` : ''}<div class="fld"><label for="m-amt">金額</label><input id="m-amt" inputmode="decimal" autocomplete="off" value="${esc(c.form.elements.notional.value)}"><span>USDC</span></div><div class="chips">${amts(eng()?.room(c.ME, mkt()).cap ?? 1000).map((a) => `<button aria-pressed="${v.notional === a}" data-a="amt:${a}"><span>$${usdNum(a)}</span></button>`).join('')}</div>
<div class="g2 sts">${[['lev', '槓桿', `${v.lev} 倍`, ok ? `保證金 ${usd(v.notional / v.lev)}` : '', v.lev <= 1, v.lev >= P.maxLev], ['dist', '止損距離', `${(v.dist * 100).toFixed(1)}%`, v.stop ? px(v.stop) : '等待價格', v.dist <= P.cover.minDist + 1e-9, v.dist >= P.cover.maxDist - 1e-9]].map(([k, n, x, d, a, b]) => `<div class="st"><div class="lb"><span>${n}</span><span class="sec">${d}</span></div><div class="stp"><button data-a="${k}:-1" aria-label="減少${n}"${a ? ' disabled' : ''}>${i('minus')}</button><b>${x}</b><button data-a="${k}:1" aria-label="增加${n}"${b ? ' disabled' : ''}>${i('plus')}</button></div></div>`).join('')}</div>
<div class="g2 meth" role="radiogroup" aria-label="碰到止損時"><button role="radio" ${on(!cover)} data-a="meth:plain"><span class="h"><i class="rd"></i>一般止損</span><span class="v">${ok ? usd(w.plain.total) : ''}<small>約虧，跳空會更多</small></span></button><button class="rv" role="radio" ${on(cover)} data-a="meth:cover"><span class="h"><i class="rd"></i>插針復活</span><span class="v">${w.cover && ok ? `${usd(w.cover.total)}<small>多 ${usd(w.extra)}</small>` : '<small>等待費率</small>'}</span></button></div>
<div class="say wl"><p>${nc ? `<b>現在不能加插針復活</b>${esc(nc)}` : cover ? `<b>復活後仍可能再虧；${esc(retouchNote(c.rpData))}</b>${lim ? (cap ? `復活費目前約 ${usd(v.notional * rate)}，上限 ${cap}。成交時超過就取消整張單，不收費。` : '等待費率') : `碰到止損就收復活費${cap && ` ${cap}`}，沒復活也不退。有效 24 小時。`}${ok ? `<br>${maxPay(v.notional)}` : ''}` : lim ? '到這個價才開倉，24 小時沒成交就自動取消。<br>約虧已含開平倉費，不含資金費。' : '碰到止損價就平倉，這筆交易結束。<br>約虧已含開平倉費，不含資金費。'}</p>${c.menu.riskLink()}</div>
<div class="g2 opt"><button data-a="tp" aria-label="設定止盈">止盈<b class="${v.tp !== null && tpBad(v) ? 'down' : v.tp ? 'up' : ''}">${v.tp === null ? '不設' : v.tp ? fx(v.tp, dp()) : '待輸入'}</b>${i('next', 's')}</button><button data-a="fee" aria-label="預估強平價與費用明細">強平<b>${!v.base ? '等待價格' : l ? fx(l, dp()) : '無'}</b>${i('next', 's')}</button></div>${note ? `<p class="why${why || m.bad ? ' bad' : ''}" role="status">${esc(note)}</p>` : ''}<button class="cta ${v.side > 0 ? 'l-btn' : 's-btn'}" data-a="place" aria-disabled="${!!why}">${ctaText(v.side, cover, lim).replace(SIDE[v.side], `${SIDE[v.side]} ${v.mkt}`)}</button></section>`;
  }
  const full = () => { const p = price(), t = D().tick?.v; return `<div class="fs-h" data-v="fsh">${coin(mkt(), 24)}<b class="f16 mg">${mkt()}/USDC</b><b class="f16${p && !p.ok ? ' old' : ''}">${p ? px(p.px) : ''}</b><span class="fsc ${p?.tag ? 'mut' : t?.chg > 0 ? 'up' : 'down'}">${p?.tag ? esc(p.tag) : t ? chgOf(t.chg) : ''}</span><span class="sp"></span><button class="x" data-a="o:" aria-label="離開全螢幕">${i('exit')}</button></div>`; };

  // ---- 圖表 ----
  /** 目前要畫在圖上的判定過程與價位線。 */
  const tpLine = (p) => (p.tp && p.status !== 'closed' ? [{ px: p.tp, title: '止盈', color: 'up' }] : []);
  function overlayNow() {
    const m = mkt(), rp = c.rp?.mkt === m ? c.rp : null, p = mine(), st = stateOf(p, S.seen);
    if (rp) return { key: rp.id, ov: replayOverlay(rp), end: rp.retouchAt ?? rp.judgeAt, extra: rp.retouchAt ? { t: rp.retouchAt, px: rp.stop, text: '再碰止損', kind: 'end' } : null, lines: [{ px: rp.stop, title: '止損', color: 'accent' }] };
    if (['wait', 'revived', 'ended'].includes(st)) { const ov = overlayOf(p, c.now()); return { key: p.id + st, ov, lines: [{ px: p.stop, title: '止損', color: 'accent' }, ...tpLine(p)] }; }
    return { key: '', ov: null, lines: st === 'hold' ? [{ px: p.entry, title: `${SIDE[p.side]} ${usd(p.qty * p.entry, 0)}`, color: 'secondary' }, ...(p.stop ? [{ px: p.stop, title: cov(p) === 'active' ? '止損，可復活' : '止損', color: cov(p) === 'active' ? 'accent' : 'down' }] : []), ...tpLine(p)] : S.pt === 'ord' && eng() ? orderRows(eng(), c.ME).filter((o) => o.kind === 'lim' && o.mkt === m).slice(0, 2).map((o) => ({ px: o.px, title: `限價${SIDE[o.side]} ${usd(o.notional, 0)}`, color: 'text' })) : [] };
  }
  function draw() {
    if (!chart || !plot.isConnected) return; const strip = inOrd(), o = overlayNow(), lg = strip ? 0 : 1 + (o.ov ? 0 : +S.ind.ma + +S.ind.bb); chart.setMode(strip ? 'strip' : S.o === 'full' || S.from === 'full' ? 'full' : 'normal', lg);
    if (strip) { const v = c.val(); chart.overlay(null, [...(v.stop ? [{ px: v.stop, title: c.isCover() ? '止損，可復活' : '止損', color: c.isCover() ? 'accent' : 'down' }] : []), ...(v.lim ? [{ px: v.lim, title: '限價', color: 'text' }] : []), ...(v.tp ? [{ px: v.tp, title: '止盈', color: 'up' }] : [])], price()?.px); chart.fit('strip'); return; }
    if (o.extra) o.ov.marks.push(o.extra); chart.ma.forEach((s) => s.applyOptions({ visible: S.ind.ma && !o.ov })); chart.overlay(o.ov, o.lines, c.sim ? eng().px(mkt()) ?? undefined : undefined);
    const z = o.ov?.zone; if (z?.waiting) { const left = Math.ceil((z.to - chart.liveT()) / chart.step); chart.fit(o.key, z.from, null, Math.max(8, Math.min(20, left + 5))); } else if (z) chart.fit(o.key, z.from, o.end, 5); else chart.fit('plain');
    const a = `K 線圖，${mkt()} ${c.tf}` + o.lines.map((l) => `，${l.title} ${px(l.px)}`).join(''); if (plot.ariaLabel !== a) plot.ariaLabel = a;
  }

  // ---- 組版 ----
  const MODAL = ['market', 'stats', 'ind', 'sim', 'csv', 'fee', 'tp', ...c.earn.OV], isMenu = () => /^(soon:|toc$|notice$)/.test(S.o ?? ''), inOrd = () => ['order', 'fee', 'tp'].includes(S.o);
  function build() {
    if (S.nav === 'pg') return top() + c.menu.page() + nav();
    if (S.nav === 'check') return top() + check() + nav(); if (S.nav === 'more') return top() + c.menu.more() + nav(); if (S.nav === 'assets') return top() + c.earn.assets(false, open().length, posPage) + nav(); if (S.nav === 'earn') return top() + c.earn.earn(false) + nav();
    if (S.o === 'full' || S.from === 'full') return full() + tools(1) + canvas() + act();
    if (inOrd()) return top() + mktBar() + '<div class="strip" data-v="strip"><div class="fill" data-v="plot" data-keep="plot"></div></div><div id="gap" data-own="1"></div>' + order();
    return top() + mktBar() + tablist([['chart', '圖表'], ['book', '訂單簿'], ['trades', '成交'], ['fund', '資金費']], 'v', S.v, 'even', '行情') + (S.v === 'chart' ? tools() + canvas() : S.v === 'book' ? book() : S.v === 'trades' ? trades() : fund()) + posBox() + act() + nav();
  }
  const KEEP = { plot: () => plot, log: () => c.pages.log, rules: () => c.pages.rules, out: () => c.pages.out }, tpl = document.createElement('template');
  let busy = false, opener = null; // 圖表更新時會同步回呼 bar()/state()，避免一圈圈重畫
  function render() { if (busy || c.wide.matches) return; busy = true; try { paint(); } finally { busy = false; } }
  function paint() {
    const h = build() + (c.earn.OV.includes(S.o) ? c.earn.dialog(S.o, false) : MODAL.includes(S.o) ? O[S.o]() : isMenu() ? c.menu.ov(S.o) : '');
    if (h !== html) { html = h; tpl.innerHTML = h; morph(root, tpl.content); }
    for (const [k, f] of Object.entries(KEEP)) { const s = $(`[data-keep="${k}"]`), el = f(); if (s && el.parentNode !== s) s.replaceChildren(el); else if (!s && k !== 'plot' && root !== el && !el.isConnected) c.home(k, el); }
    const modal = MODAL.includes(S.o) || isMenu(), box = isMenu() ? $('[data-v="menu-ov"]') : modal ? $(`[data-v="o-${S.o}"]`) : S.o === 'order' ? $('[data-v="ord"]') : null; for (const n of root.children) n.inert = modal && n !== box && !n.classList.contains('scrim');
    root.classList.toggle('has-ev', S.nav === 'trade' && !!overlayNow().ov);
    if (opened !== S.o) { const back = opened; opened = S.o; if (box) box.focus({ preventScroll: true }); else if (back) { ((opener && $(opener)) || $(`[data-a="o:${back}"]`) || $('[data-a^="buy"]'))?.focus({ preventScroll: true }); opener = null; } }
    const g = $('#gap'), sh = $('.ord'); if (g && sh) { const y = Math.max(0, sh.offsetHeight - 16) + 'px'; if (g.style.height !== y) g.style.height = y; plot.hidden = $('.strip').clientHeight < 84; } else plot.hidden = false; c.menu.after();
    const ps = S.nav === 'trade' && S.v === 'chart' && !modal && $('.pos'), tb = c.toasts.style, up = ps ? `${Math.max(112, Math.round(root.getBoundingClientRect().bottom - ps.getBoundingClientRect().top + 8))}px` : ''; if (tb.getPropertyValue('--toast') !== up) tb.setProperty('--toast', up); // 提示放在倉位區上方，不蓋按鈕
    draw();
  }

  // ---- 操作 ----
  const set = (k, v) => { c.form.elements[k].value = v; c.clear(); c.changed(); }, close = () => { S.o = S.o === 'fee' || S.o === 'tp' ? 'order' : S.from; S.from = null; };
  const host = { get o() { return S.o; }, set o(k) { S.o = k; }, nav: (k) => pick.nav(k) };
  const pick = {
    e: (v) => c.earn.act(v, host),
    nav: (k) => { if (!NAV.some(([n]) => n === k)) return c.goto(k); S.nav = k; S.o = null; S.from = null; if (k === 'assets') S.pt = 'pos'; c.show(k); scrollTo(0, 0); },
    v: (k) => { S.v = k; }, pt: (k) => { S.pt = k; if (k === 'log') c.pages.log.hidden = false; }, tf: (k) => c.setTf(k),
    o: (k) => { if (!k || k === S.o) return close(); if (S.o === 'full') S.from = 'full'; S.o = k; if (k === 'market') c.mk.peek(); }, fee: () => { S.o = 'fee'; }, typ: () => c.setType(c.val().type === 'lim' ? 'mkt' : 'lim'), tps: (k) => c.setTp(k), tp: (p) => { if (p) c.ops(p).tp(); else S.o = 'tp'; }, tpx: (p) => c.ops(p).tpx(), drop: (o) => c.dropOrder(o), ords: () => { pick.nav('assets'); c.earn.X.tab = 'perp'; S.pt = 'ord'; }, retry: () => c.openChart(true),
    m: (k) => { S.o = null; c.pickMkt(k); }, ind: (k) => { S.ind[k] = !S.ind[k]; saveInd(); }, buy: (k) => { S.o = 'order'; S.from = null; S.nav = 'trade'; set('side', k); }, side: (k) => set('side', k), amt: (k) => set('notional', k), meth: (k) => set('method', k),
    lev: (k) => set('lev', Math.max(1, Math.min(P.maxLev, +c.form.elements.lev.value + +k))), dist: (k) => set('dist', Math.max(1, Math.min(2, +c.form.elements.dist.value + k * .1)).toFixed(1)), place: () => { document.activeElement?.blur(); const lim = c.val().type === 'lim'; if (c.place()) { S.o = null; S.pt = lim ? 'ord' : 'pos'; } },
    close: (p) => c.ops(p).close(), half: (p) => c.ops(p).half(), mv: (p) => c.ops(p).mv(), cancel: (p) => c.ops(p).cancel(), giveUp: (p) => c.ops(p).giveUp(), look: (p) => c.lookAt(p), seen: (p) => { S.seen = p; store('wick-seen', p); }, norp: () => c.leaveReplay(), rp: (k) => c.lookReplay(k), sample: () => c.unuse(),
    ask: () => { c.goto('rules'); render(); c.ask(); }, theme: () => { c.theme(); chart?.theme(); }, notify: () => c.notify(), reset: () => c.reset(), tpl: () => c.tpl(), csv: () => { S.o = null; c.csv(); },
  };
  /** 金額超過單戶上限時收回到上限。 */
  const capAmt = () => { const f = c.form.elements.notional, cap = Math.floor(eng()?.room(c.ME, mkt()).cap ?? Infinity); if (+f.value > cap) { set('notional', String(cap)); const t = $('#m-amt'); if (t) t.value = cap; } };
  const saveInd = () => { store('wick-ind', JSON.stringify(S.ind)); chart?.setInd(S.ind); };
  root.addEventListener('click', (e) => { const b = e.target.closest('[data-a],[data-e],[data-g]'); if (b && (!S.o || S.o === 'order') && !b.closest('.sheet,.drop')) opener = ['a', 'e', 'g'].filter((k) => b.dataset[k]).map((k) => `[data-${k}="${b.dataset[k]}"]`)[0]; }, true);
  root.addEventListener('click', (e) => { const x = e.target.closest('[data-e]'); if (x) { if (!x.disabled && x.getAttribute('aria-disabled') !== 'true') { c.earn.act(x.dataset.e, host); render(); } return; }
    const b = e.target.closest('[data-a]'); if (!b || !root.contains(b) || b.disabled) return; const [k, ...v] = b.dataset.a.split(':'); if (!(k in pick)) return; pick[k](v.join(':')); render(); });
  root.addEventListener('input', (e) => { if (c.earn.input(e.target)) return render(); const nm = { 'm-amt': 'notional', 'm-lim': 'price', 'm-tpx': 'tpx' }[e.target.id]; if (nm) { const t = e.target.value.replace(/[^\d.]/g, ''); if (t !== e.target.value) e.target.value = t; set(nm, t); } });
  root.addEventListener('change', (e) => { if (e.target.id === 'm-amt') { capAmt(); return render(); } const k = e.target.dataset.p; if (!k) return; S.ind[k] = clean(k, e.target.value, S.ind[k]); e.target.value = S.ind[k]; saveInd(); render(); });
  root.addEventListener('submit', (e) => { if (e.target.dataset.f !== 'addr') return; e.preventDefault(); const a = $('#m-addr'); a.blur(); c.checkAddr(a.value.trim()); render(); });
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && S.o) { e.preventDefault(); close(); return render(); } if (e.key === 'Enter' && e.target.tagName === 'INPUT' && !e.target.form) return e.target.blur();
    const g = e.target.closest('[role=tablist],[role=radiogroup]'), d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!g || !d) return; const l = [...g.querySelectorAll('button')], n = l[(l.indexOf(e.target) + d + l.length) % l.length]; e.preventDefault(); n.focus(); n.click();
  });
  // 手機鍵盤彈出時，畫面縮到鍵盤上方，下單按鈕才不會被蓋住
  const vv = window.visualViewport, fitKb = () => { const kb = !c.wide.matches && vv && innerHeight - vv.height > 120 && /INPUT/.test(document.activeElement?.tagName ?? ''); root.classList.toggle('kb', !!kb); root.style.setProperty('--vh', kb ? vv.height + 'px' : '100dvh'); root.style.setProperty('--vy', kb ? vv.offsetTop + 'px' : '0px'); render(); }; vv?.addEventListener('resize', fitKb); vv?.addEventListener('scroll', fitKb); addEventListener('focusout', () => setTimeout(fitKb, 60)); addEventListener('resize', () => render());
  return { S, render, plot, get ind() { return S.ind; }, setChart(x) { chart = x; render(); }, state(x) { S.k = x; render(); }, bar() { if (chart?.hover) render(); },
    /** 由網址或其他操作切換頁面；不改網址。 */
    go(n) { S.o = null; S.from = null; if (c.menu.has(n)) c.menu.set(S, n); else S.nav = NAV.some(([k]) => k === n) ? n : 'trade'; if (S.nav === 'assets') S.pt = 'pos'; if (S.nav === 'trade') S.v = 'chart'; html = ''; render(); } };
}
