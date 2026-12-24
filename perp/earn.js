// Earn 與「我的資產」。手機與桌面共用同一份內容與狀態，只換排版。資料全部來自模擬引擎，沒有紀錄就用空狀態。
import { P } from './core/params.js?v=9';
import { POOL, poolSize } from './core/pools.js?v=9';
import { usd, signed as pm, pct } from './view.js?v=9';

const DAY = P.DAY, IDS = POOL.keys, NM = POOL.name, WAIT = 4 * DAY, LATE = 60_000;
const c2 = (x) => Math.round(x * 100) / 100, fx = (x, d = 2) => x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }), px4 = (x) => '$' + fx(x, 4), floor2 = (x) => Math.floor(x * 100 + 1e-6) / 100;
const FMT = new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** 一律用台北時間，因為成交時間寫的是台北時間 08:00。 */
export const dt = (t) => { const o = Object.fromEntries(FMT.formatToParts(t).map((x) => [x.type, x.value])); return `${o.month}/${o.day} ${o.hour}:${o.minute}`; };
export const strike = (t) => (Math.floor(t / DAY) + 1) * DAY, full = (t) => t + WAIT, payAt = (t) => Math.ceil(full(t) / DAY) * DAY;
export const left = (ms) => { const m = Math.max(0, Math.ceil(ms / 6e4)), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60), n = m % 60; return d ? `${d} 天 ${h} 小時` : h ? `${h} 小時 ${n} 分` : `${n} 分`; };
export const isLate = (x) => x.due > 0 && x.t - x.due > LATE;
export const num = (v) => { const n = +String(v ?? '').replace(/[,\s$]/g, ''); return Number.isFinite(n) && n > 0 ? floor2(n) : 0; };

/** 存提結果的提示文字；不是這類事件回傳 null。 */
export function lpToast(e) {
  const n = NM[e.pk], late = isLate(e) ? '（網頁關閉期間到期，用恢復後第一個可確認的淨值）' : '';
  if (e.type === 'lpIssued') return `${n} 買入成交：${fx(e.shares)} 份，每份 ${px4(e.price)}${late}。`;
  if (e.type === 'lpPaid') return e.amt >= .005 || !e.partial ? `${n} 賣出付款 ${usd(e.amt)}${e.partial ? '，錢不夠，其餘繼續排隊' : ''}${late}。` : null;
  if (e.type === 'lpRefund') return `${n} 買入沒有成交，已退回 ${usd(e.amt)}。`; return null;
}

/** 一個池的畫面資料。price 是最近一次 08:00 結算的每份價格；live 是目前估值。 */
export function poolView(e, k) {
  const p = e.pool(k), s = p.s, l = s.lp, n = l ? p.lpNow() : null, nav = p.nav(), hist = s.hist ?? [], own = n ? n.own : Math.max(0, nav), ext = n ? n.ext : 0, last = hist.findLast((x) => x.price !== null && x.due), held = (l?.total ?? 0) > 1e-9;
  const a = k === 'INS' ? s.pnl.reviveFees : p.lpIncome() - (l.cut ?? 0) - n.cut, tot = k === 'INS' ? nav - poolSize(k) : own + ext - poolSize(k) - (l.net - l.escrow), A = c2(a), T = c2(tot);
  return { k, own, ext, tot: own + ext, live: n?.price ?? 1, price: held && last ? last.price : 1, at: held && last ? last : null, held, since: held ? l.since ?? null : null, start: hist[0]?.t ?? null, chain: s.pool.cash, hedge: p.hedgeEquity(), flow: { a: A, b: c2(T - A), tot: T }, year: held ? yearOf(hist, l.since) : null, days: held && l.since ? Math.floor((s.t - l.since) / DAY) : 0, paused: !!(s.flags.pause || s.flags.frozen) };
}
/** 年化：同一批持有滿 7 天才算，用最近約 7 天的每份價格換算。 */
export function yearOf(hist, since) {
  const l = hist.filter((x) => x.price > 0 && x.due && x.t >= since), z = l.at(-1), a = l.findLast((x) => z && z.due - x.due >= 7 * DAY); return a ? (z.price / a.price) ** (365 * DAY / (z.due - a.due)) - 1 : null;
}
/** 存提紀錄：每筆申請與每次付款各一列，由新到舊。 */
export function records(e, acct) {
  const out = []; for (const k of P.MARKETS) {
    const h = e.holding(acct, k), n = NM[k], req = new Map();
    for (const x of h.log) {
      const late = isLate(x) ? '，網頁關閉期間到期，用恢復後第一個可確認的淨值' : '';
      if (x.k === 'lpIssued') { req.set(x.id, { t: x.at, n: '申請買入 ' + n, d: `等 ${dt(strike(x.at))} 的淨值`, v: usd(x.amt) }); out.push({ t: x.t, n: '買入成交 ' + n, d: `${fx(x.shares)} 份，每份 ${px4(x.price)}${late}`, v: '−' + usd(x.amt) }); }
      if (x.k === 'lpRefund') { req.set(x.id, { t: x.at, n: '申請買入 ' + n, d: '', v: usd(x.amt) }); out.push({ t: x.t, n: '買入退回 ' + n, d: '池子沒有餘額，沒有成交', v: '+' + usd(x.amt) }); }
      if (x.k === 'lpPaid') { const r = req.get(x.id) ?? { t: x.at, n: '申請賣出 ' + n, sh: 0, v: '' }; r.sh += x.shares; req.set(x.id, r); out.push({ t: x.t, n: `賣出付款 ${n}${x.partial ? '，部分' : ''}`, d: `${fx(x.shares)} 份，每份 ${px4(x.price)}${late}`, v: '+' + usd(x.amt) }); }
    }
    for (const x of h.dep) req.set(x.id, { t: x.at, n: '申請買入 ' + n, d: `等 ${dt(strike(x.at))} 的淨值`, v: usd(x.amt) });
    for (const x of h.wd) { const r = req.get(x.id) ?? { t: x.at, n: '申請賣出 ' + n, sh: 0, v: '' }; r.sh += x.shares; req.set(x.id, r); }
    for (const r of req.values()) { if (r.sh !== undefined) r.d = `${fx(r.sh)} 份，等 4 天`; out.push(r); }
  }
  return out.sort((a, b) => b.t - a.t);
}
/** 試算：月成交量 × 0.035% × 75% × 占比。 */
export const calc = (vol, sb, tot) => { const r = sb / (tot + sb); return { r, tot: vol * .00035 * .75 * r }; };
/** 每池損益拆項。各項先取到分，最後一項補差，畫面加總一定等於合計。 */
export function gainOf(h) { const now = c2(h.pnl), real = c2(h.real), fee = c2(h.fee), shield = c2(h.shield); return { tot: c2(now + real), real, fee, shield, other: c2(now - fee - shield) }; }

const IC = { next: '<path d="m9 6 6 6-6 6"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>' }, i = (n, c = 's') => `<svg class="i ${c}" viewBox="0 0 24 24" aria-hidden="true">${IC[n]}</svg>`;
const cl = (x) => (x <= -.005 ? 'down' : x >= .005 ? 'up' : 'mut'), dl = (a, b, c = '') => `<div class="dl"><span>${a}</span><b class="${c}">${b}</b></div>`;
const LOGO = { BTC: '<circle cx="14" cy="14" r="14" fill="#f7931a"/><path d="M11 8.2h4.2a2.7 2.7 0 0 1 0 5.5H11zm0 5.5h4.9a3 3 0 0 1 0 6H11zM9 8.2h2M9 19.7h2M12.3 6v2.2M15 6v2.2M12.3 19.7V22M15 19.7V22" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>', ETH: '<circle cx="14" cy="14" r="14" fill="#627eea"/><path d="M14 4.5 8.3 14.2 14 17.5l5.7-3.3z" fill="#fff"/><path d="M8.3 15.7 14 23.5l5.7-7.8-5.7 3.3z" fill="#fff" opacity=".75"/>', INS: '<circle cx="14" cy="14" r="14" fill="var(--accent-bg)"/><path d="M8 10h7.5a4.3 4.3 0 0 1 0 8.6H10M11 6.8 7.8 10l3.2 3.2" fill="none" stroke="var(--accent-text)" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>' };
const logo = (k) => `<svg class="lo" viewBox="0 0 28 28" aria-hidden="true">${LOGO[k]}</svg>`;
const RISK = '可能虧損、賣出要等 4 天、收益未證實', RISKI = '先由自有資金承擔，保險毛利未證實';
const OV = ['ebuy', 'econf', 'esell', 'erisk'];

/** c：app.js 的共用狀態。host（每次操作傳入）：{ o 目前視窗, nav(頁) }，手機與桌面各自實作。 */
export function createEarn(c) {
  const X = { pool: 'BTC', sp: 'BTC', tab: 'perp', amt: '500', sell: '', vol: 5e5, sb: 500 }, eng = () => c.sim?.e, ME = c.ME;
  const V = (k = X.pool) => poolView(eng(), k), H = (k) => eng().holding(ME, k), INS = () => X.pool === 'INS', nm = (k = X.pool) => NM[k], A = () => eng().assets(ME);
  const has = (k) => { const h = H(k); return !!h && (h.shares > 1e-9 || h.dep.length > 0 || h.log.length > 0); }, mine = () => P.MARKETS.filter(has), held = () => P.MARKETS.filter((k) => H(k).shares > 1e-9);

  // ---- 收支圖：中間是零，左邊扣掉、右邊加進來 ----
  const bar = (a, b, m) => {
    const lo = Math.min(a, b, 0), hi = Math.max(a, b, 0), p = (v) => 50 + v / m * 50, inner = a * b > 0 ? (Math.abs(a) < Math.abs(b) ? a : b) : 0, seg = (u, v, k) => `<i class="${k}" style="left:${p(Math.min(u, v)).toFixed(2)}%;width:${Math.max(.6, Math.abs(v - u) / m * 50).toFixed(2)}%"></i>`;
    const h = a === b ? (a ? seg(0, a, a > 0 ? 'p' : 'n') : '') : inner ? seg(0, inner, inner > 0 ? 'p' : 'n') + seg(inner, inner === a ? b : a, (inner > 0 ? 'p' : 'n') + ' may') : seg(0, lo, 'n may') + seg(0, hi, 'p may'); return `<span class="fb0">${h}</span>`;
  };
  const axis = '<div class="fh0" aria-hidden="true"><span>扣掉</span><span>加進來</span></div>', frow = (n, v, m, d = '', k = '') => `<div class="fw ${k}"><span class="n">${n}${d ? `<small>${d}</small>` : ''}</span>${bar(v, v, m)}<b class="${cl(v)}">${pm(v)}</b></div>`;
  const flow = ({ k, flow: f }) => { const ins = k === 'INS', m = Math.max(.01, Math.abs(f.a), Math.abs(f.b), Math.abs(f.tot)); return `<div class="flow" role="group" aria-label="收益來源，左邊是扣掉，右邊是加進來">${axis}${frow(ins ? '收到的復活費' : '交易手續費', f.a, m, ins ? '' : '已扣對沖成本與協議 25%')}${frow(ins ? '復活賠付與對沖損益' : '對沖誤差及其他', f.b, m, ins ? '含一半對沖的損益' : '含跳空、壞帳')}${frow(ins ? '淨額' : '合計', f.tot, m, '', 'tot' + (ins ? ' ins' : ''))}</div>`; };
  const replay = () => { const m = 12000, w = (n, a, b, t, k = '') => `<div class="fw ${k}"><span class="n">${n}</span>${bar(a, b, m)}<b>${t}</b></div>`; return `<div class="flow rp0">${axis}${w('收到的復活費', 11396, 11622, '$11,396<br> 至 $11,622')}${w('復活賠付與對沖損益', -8468, -11714, '−$8,468<br> 至 −$11,714')}${w('淨額', -317, 3153, '<span class="down">−$317</span><br> 至 <span class="up">+$3,153</span>', 'ins tot')}</div>`; };
  const srcEmpty = '<div class="three"><div><b>交易手續費</b><span>收入。扣掉對沖成本後，協議抽 25%，其餘留在池子。</span></div><div><b>對沖誤差及其他</b><span>抵銷多空時的價差、跳空、壞帳，多半是支出。</span></div></div>';
  const srcBox = (l) => {
    const ins = l.k === 'INS', some = Math.abs(l.flow.a) >= .005 || Math.abs(l.flow.b) >= .005;
    return `<h3>收益從哪來</h3><p class="cap">${some ? `${NM[l.k]} 從 ${l.start ? dt(l.start) : '開始'} 至今。只算這個瀏覽器裡真的發生的模擬交易` : `${ins ? '復活費減掉復活賠付，就是這個池的賺賠。' : ''}還沒有收支，不加模擬成交量`}</p>${some ? flow(l) : ''}${ins ? `<div class="rpb"><h4><span class="tg">14 個月模擬重播</span>可能賺，也可能賠</h4>${replay()}<p class="src">淺色是結果範圍。只換一個價格跳動的假設，同一批訂單就從賺變賠，所以毛利未證實。這是舊的 $25,000 單一池跑出來的，還沒用拆開後的 $5,000 保險池重算，也不是池子的實際紀錄。</p></div>` : (some ? '' : srcEmpty) + '<p class="src">這個池不收復活費，也不賠復活。那些全在 SBLP-INS。</p>'}`;
  };

  // ---- 池子 ----
  const pools = () => `<div class="pls" role="radiogroup" aria-label="選一個池子">${IDS.map((k) => { const l = V(k), on = X.pool === k, ins = k === 'INS'; return `<button type="button" class="pl${ins ? ' off' : ''}" role="radio" aria-checked="${on}" data-a="e:pool:${k}">${logo(k)}<span class="pn1"><b>${NM[k]}</b><small>${ins ? '只賺復活費，只賠復活' : `只賺賠 ${k} 市場`}</small></span><span class="pn2"><b>${usd(l.tot, 0)}</b><small>${ins ? '<em class="tg">未開放</em>' : '每份 ' + px4(l.price)}</small></span></button>`; }).join('')}</div>
<div class="iso"><p><b>這個池虧損，不會動用另外兩池。</b></p><button type="button" class="lk1" data-a="e:risks">哪些風險隔不開${i('next')}</button></div>`;
  const strip = (l) => { const ins = l.k === 'INS'; return `<div class="st3 s2c"><div>${ins ? '目前淨值' : '每份價格'}<b>${ins ? usd(l.tot) : px4(l.price)}</b><small>${ins ? `起始 ${usd(poolSize('INS'), 0)}` : l.at ? (isLate(l.at) ? `${dt(l.at.t)} 恢復後的淨值` : `${dt(l.at.due)} 的淨值`) : '首次發行價'}</small></div><div>年化<b class="na">${ins ? '不顯示' : l.year === null ? '還不能算' : `${l.year < 0 ? '−' : ''}${pct(Math.abs(l.year), 1)}`}</b><small>${ins ? '毛利未證實，不拿來算年化' : l.year === null ? `累積滿 7 天才顯示${l.held ? `，已 ${l.days} 天` : ''}` : '近 7 天換算，不代表未來'}</small></div></div>`; };
  const mineLine = () => { const n = held(), a = A(), d = P.MARKETS.reduce((s, k) => s + H(k).dep.reduce((z, x) => z + x.amt, 0), 0); return !n.length && !d ? '' : `<button type="button" class="ml" data-a="e:go:earn"><span>${n.length ? `你的 SBLP ${n.some((k) => H(k).queued > 0) ? '合計，含等待賣出' : '現值'} <b>${usd(c2(n.reduce((s, k) => s + H(k).value, 0)))}</b>` : `<b>${usd(d)}</b> 等下一個 08:00 買入`}</span><span class="lkx">看我的資產${i('next')}</span></button>`; };
  const split = (a, b, c1, c2_) => `<div class="spl" aria-hidden="true"><i class="${c1}" style="flex:${Math.max(0, a).toFixed(2)}"></i>${b > .005 ? `<i class="${c2_}" style="flex:${b.toFixed(2)}"></i>` : ''}</div>`;
  const lossBox = (l) => { const ins = l.k === 'INS'; return `<h3>這個池虧損先扣誰</h3><p class="cap">${ins ? '目前全部是營運方自有資金，沒有外部的錢。' : '先扣這個池的自有資金，扣完才輪到 SBLP。賺錢時按比例分。不保本。'}</p>${split(l.own, l.ext, 's1', 's2')}<div class="kv2"><div><i class="k s1"></i>先扣，自有資金<b>${usd(l.own)}</b></div><div><i class="k s2"></i>後扣，${ins ? '外部持有' : NM[l.k]}<b>${usd(l.ext)}</b></div></div>`; };
  const whereBox = (l) => { const r = c2(l.tot - l.chain - l.hedge); return `<h3>這個池的錢放在哪</h3><p class="cap">各池分開放。放在對沖場所的部分，那裡出事也可能虧損。目前是模擬帳戶。</p>${split(l.chain, l.hedge, 's3', 's4')}<div class="kv2"><div><i class="k s3"></i>鏈上金庫<b>${usd(l.chain)}</b></div><div><i class="k s4"></i>對沖場所<b>${usd(l.hedge)}</b></div></div>${Math.abs(r) >= .01 ? `<p class="src">還沒結算的使用者損益與應付款 ${pm(r)}，加上這筆才等於池子淨值。</p>` : ''}`; };
  const rg = (k, n, v, lo, hi, st, t) => `<div class="rg"><label for="r-${k}">${n}</label><b>${t}</b><input id="r-${k}" type="range" min="${lo}" max="${hi}" step="${st}" value="${v}" style="--p:${((v - lo) / (hi - lo) * 100).toFixed(2)}%"></div>`;
  const calcBox = (l) => { const r = calc(X.vol, X.sb, l.tot); return `<h3>${NM[l.k]} 收益試算<span class="tg wa">假設，不是預測</span></h3><div class="cg"><div>${rg('vol', `${l.k} 市場月成交量`, X.vol, 0, 5e6, 5e4, `$${fx(X.vol / 1e4, 0)} 萬`)}${rg('sb', `你的 ${NM[l.k]}`, X.sb, 100, 5000, 100, usd(X.sb, 0))}</div><div><div class="co"><span>你每月約分到</span><b class="${cl(r.tot)}">${pm(r.tot)}</b></div><p class="src">池子 ${usd(l.tot + X.sb, 0)}，你占 ${fx(r.r * 100, 1)}%。手續費＝月成交量 × 0.035%，協議抽 25%，再按占比分。只算手續費，沒扣對沖誤差、跳空、壞帳，實際可能更少或虧損。</p></div></div>`; };
  const rules = () => (INS() ? '<h3>這個池的規則</h3><ul class="ul0"><li><b>目前不能買。</b>先由自有資金承擔，要用模擬紀錄證明有毛利才考慮開放。</li><li><b>賠付上限</b>是每張保障金額的 10%，下單前就顯示，售出時鎖在池裡。超出的部分由交易者承擔。</li><li>鎖定的錢不夠時，停止賣新的插針復活，已賣出的照常履行。</li><li>復活時，這個池當場把差額付給 BTC 池或 ETH 池，互不欠款。</li></ul>' : `<h3>買賣規則</h3><ul class="ul0"><li><b>買入</b>先排隊，按這個池的下一個每日淨值成交，每天台北時間 08:00。</li><li><b>賣出</b>等滿 4 天，再按下一個每日淨值付款。等待期間仍承擔盈虧。</li><li>08:00 時網頁沒開，重新打開後補處理，用恢復後第一個可確認的淨值，並寫在紀錄裡。</li><li>這個池現金不夠時，按比例分批付款。</li><li>系統暫停或對帳凍結時，不能買賣。</li><li>${nm()} 目前不可轉讓，也不可抵押。</li></ul>`);
  const defi = '<div class="df"><h3>給 DeFi 協議<span class="tg">目前未開放</span></h3><p>之後計畫採用 ERC-7540（排隊存提的金庫標準），讓單一池的份額，例如 SBLP-BTC，可以當抵押品，或用來做槓桿金庫。</p></div>';
  const shared = '<p class="lead">分池只隔開各池的交易虧損。下面四件事三個池共用，出事時可能一起受影響。</p><div class="three rk4"><div><b>交易所</b><span>三個池各有一部分錢放在對沖場所。場所倒閉或凍結帳戶，三池都可能虧損。</span></div><div><b>價格來源</b><span>三個池看同樣的價格。來源出錯或被入侵，錯誤的價格會影響每個池。</span></div><div><b>合約</b><span>三個池用相同的程式。有漏洞時，可能一起出事。</span></div><div><b>USDC</b><span>三個池都用 USDC 計價。USDC 脫鉤，或所在的鏈停機，全部受影響。</span></div></div>';

  // ---- 買入 ----
  const amt = () => num(X.amt), paused = () => !INS() && V().paused;
  const bad = () => (INS() ? '未開放。' : paused() ? '目前暫停買賣，恢復後才能送出。' : !(amt() > 0) ? '請輸入金額。' : amt() > A().free ? `超過可用餘額 ${usd(A().free)}。` : '');
  const chips = (max, cur, k) => `<div class="chips c3" role="group" aria-label="快速選擇">${[[.25, '25%'], [.5, '50%'], [1, '全部']].map(([f, n]) => { const v = floor2(max * f); return `<button type="button" aria-pressed="${v > 0 && Math.abs(v - cur) < .005}" data-v="${k}${f}" data-a="e:${k}:${v}"><span>${n}</span></button>`; }).join('')}</div>`;
  const pauseBar = (k = X.pool) => (k !== 'INS' && V(k).paused ? `<p class="ps0" role="status"><b>${NM[k]} 目前暫停買賣</b>對帳完成後恢復，已排隊的申請順延到恢復後的第一個每日淨值。</p>` : '');
  const buyIn = () => { const l = V(), a = A(), e = paused() ? '' : bad(); return `<div class="fld${e ? ' er' : ''}"><label for="eamt">金額</label><input id="eamt" inputmode="decimal" autocomplete="off" value="${esc(X.amt)}" aria-describedby="eerr"><span>模擬 USDC</span></div><div class="av0"><span>可用餘額 ${usd(a.free)}</span><span class="down" id="eerr" role="alert">${e}</span></div>${chips(a.free, amt(), 'amt')}
<div class="lst">${dl('預估拿到', `約 ${fx(amt() / l.live)} 份 ${nm()}`)}${dl('預估價格', l.held ? px4(l.live) : '$1.0000，首次發行價')}${dl('成交時間', `${dt(strike(c.now()))}，下一個每日淨值`)}</div>`; };
  const risk = () => `<p class="rk">${INS() ? RISKI : RISK}。<b>尚未審計</b></p>`;
  const buyBtn = (t, a = 'e:next', off = !!bad()) => `<button type="button" class="cta neu" data-a="${a}"${off ? ' disabled' : ''}>${INS() ? 'SBLP-INS 未開放' : paused() ? '目前暫停買賣' : t || '買入 ' + nm()}</button>`;
  const insBuy = () => `<div class="lst">${dl('自有資金', usd(V().own))}${dl('外部持有', '$0.00')}</div><p class="say0">目前只能看規則。想買的話，可以選 SBLP-BTC 或 SBLP-ETH。</p>`;
  const confBody = () => {
    const l = V(), k = X.pool, cap = Math.floor((l.tot + amt()) * POOL.acctCapLp), r = eng().room(ME, k), old = Math.floor(r.cap + 1e-6), n = r.used;
    return `<div class="cf"><div><small>付出</small><b>${usd(amt())}</b><small>模擬 USDC</small></div><div><small>預估拿到</small><b>約 ${fx(amt() / l.live)}</b><small>份 ${nm()}<br>${dt(strike(c.now()))} 成交</small></div></div>
<ul class="ul0 imp0"><li><b>價格還不確定。</b>成交時才用當天淨值算，份數會跟預估不同。</li><li><b>可能虧損，不保本。</b>你只承擔 ${k} 池的盈虧，收益未證實。</li><li><b>送出後不能取消。</b>之後想賣，要等滿 4 天再付款。</li><li>${l.held ? `<b>你的 ${k} 倉位上限是這個池的 2%，</b>約 ${usd(cap, 0)}。` : `<b>你的 ${k} 倉位上限會降低。</b>有人持有 ${nm()} 後，每個帳戶從這個池的 4% 降為 2%，約 ${usd(old, 0)} 降為 ${usd(cap, 0)}。`}${n > cap ? `你現在的 ${k} 倉位與掛單 ${usd(n, 0)} 已超過，不會被平掉，但降到上限內才能再開新倉。` : ''}</li><li><b>尚未審計。</b>這裡全部是模擬，不是真實資金。</li></ul>`;
  };

  // ---- 我的資產 ----
  const waits = () => eng().open((p) => p.acct === ME && p.status === 'waiting').length;
  const parts = () => {
    const e = eng(), a = A(), ps = e.open((p) => p.acct === ME), mg = ps.reduce((s, p) => s + p.margin, 0), pl = ps.reduce((s, p) => s + Math.max(-p.margin, e.upnl(p, e.px(p.mkt) ?? p.entry)), 0), hold = c2(a.perp - c2(mg) - c2(pl)), dep = P.MARKETS.some((k) => H(k).dep.length), wd = P.MARKETS.some((k) => H(k).wd.length), cell = (n, v, d) => `<div>${n}<b>${usd(v)}</b><small>${d}</small></div>`;
    return `<section class="as" data-v="as"><div class="tt"><span>模擬總資產</span><b>${usd(a.total)}</b></div><div class="p4">${cell('可用餘額', a.free, '可以交易或買池子份額')}${cell('合約保證金與未實現損益', a.perp, `${ps.length ? `保證金 ${usd(mg)}，損益 <span class="${cl(pl)}">${pm(pl)}</span>` : '沒有倉位'}${waits() ? '，等待判定的虧損已鎖定' : ''}${hold >= .01 ? `，預留 ${usd(hold)}` : ''}`)}${cell('SBLP 現值', a.sblp, held().length ? held().map((k) => NM[k]).join('、') : '還沒有 SBLP')}${cell('排隊中的款項', a.queue, dep && wd ? '買入與賣出' : dep ? '等待買入' : wd ? '等待賣出，金額仍會變動' : a.queue > 0 ? '平倉待付款' : '沒有排隊')}</div></section>`;
  };
  const nq = () => P.MARKETS.reduce((a, k) => a + H(k).dep.length + H(k).wd.length, 0);
  const atabs = (n) => `<div class="tabs even at" role="tablist" aria-label="資產分類" data-v="at"><button type="button" role="tab" aria-selected="${X.tab === 'perp'}" data-a="e:tab:perp">永續合約<span class="n">${n}</span>${waits() ? '<i class="dt0"></i><span class="sr">有倉位等待判定</span>' : ''}</button><button type="button" role="tab" aria-selected="${X.tab === 'earn'}" data-a="e:tab:earn">Earn${nq() ? `<span class="n">${nq()} 筆排隊</span>` : ''}</button></div>`;
  const none = (t, d, b, a) => `<div class="no0"><b>${t}</b><p>${d}</p><button type="button" class="btn pri0" data-a="${a}">${b}</button></div>`;
  const steps = (a) => `<div class="tl tn">${a.map(([n, t, on]) => `<div class="${on ? 'on' : ''}">${n}<b>${t}</b></div>`).join('')}</div>`;
  const HOLD = '<b>暫停中，恢復後順延</b>', LATER = '恢復後順延';
  const qBuy = (x, h, ps) => { const B = strike(x.at), ms = B - c.now(); return `<section class="qc" data-v="q${x.id}"><div class="ph"><b>等待買入</b><span class="sp"></span><b>${usd(x.amt)}</b></div><div class="cd" role="timer">${ps ? HOLD : `<b>${ms > 0 ? left(ms) : '等第一個合格價格'}</b>`}<span>${ms > 0 && !ps ? '後成交，' : ''}約 ${fx(x.amt / h.price)} 份</span></div>${steps([['申請', dt(x.at), 1], ['按淨值成交', ps ? LATER : dt(B), 0]])}<p class="src">成交時才知道確切價格。送出後不能取消。${ms > 0 || ps ? '' : '已過 08:00，拿到合格價格就用那時的淨值成交。'}</p></section>`; };
  const qSell = (x, h, off) => {
    const now = c.now(), B = payAt(x.at), due = now >= B, v = c2(x.shares * h.price), got = h.log.filter((y) => y.id === x.id && y.k === 'lpPaid'), ps = got.reduce((a, y) => a + y.shares, 0), pa = got.reduce((a, y) => a + y.amt, 0), of = ps + x.shares, f = ps / of * 100;
    if (got.length) return `<section class="qc" data-v="q${x.id}"><div class="ph"><b>賣出，分批付款中</b><span class="sp"></span><b>${fx(of)} 份</b></div><div class="cd"><b>已付 ${usd(pa)}</b><span>還有 ${fx(x.shares)} 份，約 ${usd(v)}</span></div><div class="pg0" role="img" aria-label="已付 ${fx(f, 1)}%"><i style="width:${f.toFixed(2)}%"></i></div><div class="pgl"><span>已付 ${fx(ps)}（${fx(f, 1)}%）</span><span>剩 ${fx(x.shares)}</span></div>${steps([['申請', dt(x.at), 1], ['第一批', dt(got[0].t), 1], ['下一批', off ? LATER : dt(strike(now)), 0]])}<p class="src">這個池能付的現金不夠，所有到期的人按同樣比例先付。剩下的每天 08:00 再付，價格用當天淨值，這段時間仍承擔盈虧。</p></section>`;
    return `<section class="qc" data-v="q${x.id}"><div class="ph"><b>等待賣出</b><span class="sp"></span><b>${fx(x.shares)} 份</b></div><div class="cd" role="timer">${off ? HOLD : `<b>${due ? '等第一個合格價格' : left(B - now)}</b>`}<span>${due || off ? '' : '後付款，'}預估 ${usd(v)}</span></div>${steps([['申請', dt(x.at), 1], ['滿 4 天', dt(full(x.at)), now >= full(x.at)], ['按淨值付款', off ? LATER : dt(B), 0]])}<p class="src">等待期間仍承擔盈虧，付款時才知道確切金額。不能取消。現金不夠時會分批付。</p></section>`;
  };
  const recs = () => { const l = records(eng(), ME), n = l.length; return `<h3>存提紀錄</h3>${n ? `<div class="rc">${l.slice(0, 60).map((r) => `<div><span><b>${r.n}</b><small>${r.d}</small></span><span class="r0"><b>${r.v}</b><small>${dt(r.t)}</small></span></div>`).join('')}</div>${n > 60 ? `<p class="src">只列最近 60 筆，共 ${n} 筆。</p>` : ''}` : '<p class="q0">還沒有紀錄。</p>'}`; };
  const poolBox = (k) => {
    const h = H(k), g = gainOf(h), on = h.shares > 1e-9;
    return `<section class="pb" data-v="pb${k}"><div class="pbh">${logo(k)}<b>${NM[k]}</b><span class="sp"></span>${on ? `<b>${usd(h.value)}</b>` : ''}</div>${pauseBar(k)}${on ? `<div class="kv"><div>份數<b>${fx(h.shares)}</b></div><div>每份價格<b>${px4(h.price)}</b></div><div>買入成本<b>${usd(h.cost)}</b></div><div>可賣<b>${fx(floor2(h.sellable))}</b></div></div>` : ''}${on || g.real ? `<div class="gl">${dl(g.real ? '累計損益，含已賣出' : '累計損益', pm(g.tot), cl(g.tot) + ' tt1')}${g.real ? dl('已賣出的部分', pm(g.real), cl(g.real)) : ''}${on ? dl('手續費', pm(g.fee), cl(g.fee)) + dl('對沖誤差及其他', pm(g.other), cl(g.other)) : ''}${g.shield > .004 ? dl('自有資金先承擔', pm(g.shield)) : ''}</div>` : ''}${h.wd.map((x) => qSell(x, h, V(k).paused)).join('')}${h.dep.map((x) => qBuy(x, h, V(k).paused)).join('')}${on ? `<div class="btns"><button type="button" class="btn" data-a="e:sell:${k}"${floor2(h.sellable) > 0 && !V(k).paused ? '' : ' disabled'}>賣出</button><button type="button" class="btn" data-a="e:more:${k}">再買入</button></div>` : h.dep.length ? '' : `<div class="btns"><button type="button" class="btn" data-a="e:more:${k}">再買入</button></div>`}</section>`;
  };
  const eTop = () => { const n = held(); if (!n.length) return ''; const g = c2(P.MARKETS.reduce((a, k) => a + gainOf(H(k)).tot, 0)); return `<div class="et"><div><span class="ph0">${n.some((k) => H(k).queued > 0) ? 'SBLP 合計，含等待賣出' : 'SBLP 現值合計'}</span><b>${usd(c2(n.reduce((a, k) => a + H(k).value, 0)))}</b></div><div><span class="ph0">累計損益合計</span><b class="${cl(g)}">${pm(g)}</b></div></div><p class="src t0">用目前淨值估算。真正成交用每天 08:00 的淨值。</p>`; };
  const noE = () => none('還沒有 SBLP', '買入後，這裡會按池子列出<br>現值、損益來源和賣出進度。', '看 Earn', 'nav:earn');
  const mEarn = (DK) => { const l = mine(); if (!l.length) return DK ? `<section class="pn">${noE()}</section>` : noE(); return DK ? `<div class="gr g57"><div class="stk">${eTop() ? `<section class="pn">${eTop()}</section>` : ''}${l.map((k) => `<div class="pn">${poolBox(k)}</div>`).join('')}</div><section class="pn">${recs()}</section></div>` : `${eTop()}${l.map(poolBox).join('')}${recs()}`; };

  // ---- 頁面 ----
  const T1 = '選一個池子買進', L1 = '用模擬 USDC 買某一個池子的份額。這個池賺或賠都反映在份額價格，不用另外領取。', LST = '<p class="pls0">三個獨立池<span class="na1">尚未審計</span></p>';
  const off = (t) => `<p class="q0" role="status">${esc(c.notice || t)}</p>`;
  function earn(DK) {
    if (!eng()) return DK ? `<div class="er0"><h2>${T1}</h2><p class="ld">${L1}</p><section class="pn">${off('正在啟動模擬帳戶。')}</section></div>` : `<div class="page er0" data-v="earn"><h2>${T1}</h2><p class="lead">${L1}</p>${off('正在啟動模擬帳戶。')}</div>`;
    const l = V();
    return DK ? `<div class="er0"><h2>${T1}</h2><p class="ld">${L1}</p>${LST}${pools()}<div class="gr gb"><div class="stk">${mineLine()}<section class="pn"><h3 class="dh">${nm()}</h3>${strip(l)}</section><section class="pn">${srcBox(l)}</section><div class="gr g2x"><section class="pn">${lossBox(l)}</section><section class="pn">${whereBox(l)}</section></div>${INS() ? '' : `<section class="pn">${calcBox(l)}</section>`}<div class="gr g2x"><section class="pn">${rules()}</section><section class="pn">${defi}</section></div></div>
<aside class="pn buy" aria-label="買入 ${nm()}"><h3>${INS() ? nm() : '買入 ' + nm()}<span class="tg sm">模擬</span></h3>${INS() ? insBuy() : pauseBar() + buyIn()}${risk()}${buyBtn()}</aside></div></div>`
      : `<div class="page er0" data-v="earn"><h2>${T1}</h2><p class="lead">${L1}</p>${pauseBar()}${mineLine()}${LST}${pools()}<h3 class="dh">${nm()}</h3>${strip(l)}${srcBox(l)}${lossBox(l)}${whereBox(l)}${INS() ? '' : calcBox(l)}${rules()}${defi}</div><div class="ebar" data-v="ebar">${risk()}${buyBtn('', 'o:ebuy', INS() || paused())}</div>`;
  }
  /** perp：永續合約分頁的內容，由手機或桌面用自己的倉位元件畫。n：持倉數。 */
  const assets = (DK, n, perp) => { const b = !eng() ? off('正在啟動模擬帳戶。') : `${parts()}${atabs(n)}${X.tab === 'perp' ? perp() : mEarn(DK)}`; return DK ? `<div class="as0"><h2>我的資產</h2>${eng() ? b : `<section class="pn">${b}</section>`}</div>` : `<div class="page as0" data-v="assets"><h2 class="sr">我的資產</h2>${b}</div>`; };

  // ---- 視窗：手機是底部面板，桌面是對話框 ----
  const sellErr = (h) => (num(X.sell) > floor2(h.sellable) + .001 ? `最多可賣 ${fx(floor2(h.sellable))} 份。` : !(num(X.sell) > 0) ? '請輸入份數。' : V(X.sp).paused ? '目前暫停買賣。' : '');
  const sellBody = (h) => { const e = sellErr(h), now = c.now(), n = num(X.sell), p = payAt(now); return `<div class="fld${e ? ' er' : ''}"><label for="esh">份數</label><input id="esh" inputmode="decimal" autocomplete="off" value="${esc(X.sell)}"><span>份</span></div><div class="av0"><span>可賣 ${fx(floor2(h.sellable))} 份 ${NM[X.sp]}</span><span class="down" role="alert">${e}</span></div>${chips(h.sellable, n, 'sh')}<div class="lst">${dl('預估拿回', `約 ${usd(n * h.price)}`)}${dl('預計付款日', dt(p))}</div>${steps([['今天申請', dt(now), 1], ['滿 4 天', dt(full(now)), 0], ['按淨值付款', dt(p), 0]])}<p class="src">等待期間仍承擔盈虧，實際金額看付款當天的淨值。這個池現金不夠時會分批付。送出後不能取消。</p>`; };
  const wrap = (DK, o, t, b, ft) => (DK ? `<div class="mask dim" data-v="mk-${o}"><section class="dlg er0" data-v="o-${o}" role="dialog" aria-modal="true" aria-label="${t}" tabindex="-1"><h2>${t}</h2>${b}${ft}</section></div>` : `<div class="scrim" data-v="scr-${o}" data-a="o:"></div><section class="sheet er0" data-v="o-${o}" role="dialog" aria-modal="true" aria-label="${t}" tabindex="-1"><div class="sh"><h2>${t}</h2><button type="button" class="x" data-a="o:" aria-label="關閉">${i('x', '')}</button></div>${b}${ft}</section>`);
  const two = (no, na, ok, act_, dis) => `<div class="btns b2"><button type="button" class="btn" data-a="${na}">${no}</button><button type="button" class="btn pri0" data-a="${act_}"${dis ? ' disabled' : ''}>${ok}</button></div>`;
  function dialog(o, DK) {
    if (!eng()) return ''; const note = X.err ? `<p class="why bad" role="alert">${esc(X.err)}</p>` : '';
    if (o === 'ebuy') return wrap(DK, o, '買入 ' + nm(), buyIn() + risk(), buyBtn('下一步，確認'));
    if (o === 'econf') return wrap(DK, o, '確認買入 ' + nm(), confBody() + note, two(DK ? '返回' : '上一步', DK ? 'o:' : 'o:ebuy', `確認買入 ${usd(amt())}`, 'e:buy', !!bad()));
    if (o === 'esell') { const h = H(X.sp); return wrap(DK, o, '賣出 ' + NM[X.sp], sellBody(h) + note, two('返回', 'o:', `申請賣出 ${fx(num(X.sell))} 份`, 'e:dosell', !!sellErr(h))); }
    return wrap(DK, o, '哪些風險隔不開', shared, '<div class="btns b2"><button type="button" class="btn" data-a="o:">知道了</button></div>');
  }

  // ---- 操作 ----
  function act(v, host) {
    if (!eng()) return; const [k, a] = v.split(':'); X.err = null;
    if (k === 'go') { X.tab = a; host.nav('assets'); } else if (k === 'tab') X.tab = a; else if (k === 'pool') X.pool = a; else if (k === 'amt') X.amt = a; else if (k === 'sh') X.sell = a; else if (k === 'risks') host.o = 'erisk';
    else if (k === 'more') { X.pool = a; host.nav('earn'); } else if (k === 'next') { if (!bad()) host.o = 'econf'; } else if (k === 'sell') { X.sp = a; X.sell = String(floor2(H(a).sellable / 2)); host.o = 'esell'; }
    else if (k === 'buy') { if (bad()) return; const r = c.run({ type: 'lpBuy', pool: X.pool, amt: amt() }); if (!r.ok) { X.err = r.reason; return; } X.amt = String(Math.min(500, floor2(A().free))); X.tab = 'earn'; host.o = null; host.nav('assets'); }
    else if (k === 'dosell') { const h = H(X.sp); if (sellErr(h)) return; const n = num(X.sell), r = c.run({ type: 'lpSell', pool: X.sp, shares: n >= floor2(h.sellable) ? h.sellable : n }); if (!r.ok) { X.err = r.reason; return; } host.o = null; }
  }
  /** 打字與拉桿。回傳 true 代表已處理。 */
  function input(t) {
    if (t.id === 'eamt' || t.id === 'esh') { const v = t.value.replace(/[^\d.]/g, ''); if (v !== t.value) t.value = v; X[t.id === 'eamt' ? 'amt' : 'sell'] = v; X.err = null; return true; }
    if (t.id === 'r-vol' || t.id === 'r-sb') { X[t.id.slice(2)] = +t.value; return true; } return false;
  }
  return { X, OV, earn, assets, dialog, act, input, waits: () => (eng() ? waits() : 0), none, reset() { X.tab = 'perp'; X.amt = '500'; } };
}
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[x]);
