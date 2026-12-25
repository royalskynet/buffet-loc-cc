// 介面用的純函式：只讀引擎狀態，不改任何規則。可在 Node 測試。
import { P, BACKTEST } from './core/params.js?v=18';
import { POOL } from './core/pool.js?v=18';
import { worstCase } from './core/pricing.js?v=18';
import { $t, tr, M, lang } from './i18n.js?v=18';

export const SIDE = { 1: M('做多'), '-1': M('做空') };
export const WHY = { user: M('主動平倉'), stop: M('一般止損'), notRevived: M('沒有回來，以止損價結束'), gaveUp: M('放棄，以止損價結束'), secondStop: M('復活後再碰止損，以止損價結束'), liquidation: M('清算'), adl: M('自動減倉'), tp: M('止盈'), cashRevive: M('復活，改付現金差額') };
/** 復活後又碰止損的比例：有回放資料就寫實際筆數，資料更新時文字跟著變；沒有資料才用歷史回測的最低值。 */
export function retouchNote(d, sheet = false) {
  if (d?.revived >= 5) return sheet ? $t('近期 {0} 次復活，{1} 次又碰止損##sheet', d.revived, d.retouch) : $t('近期 {0} 次復活，{1} 次又碰止損', d.revived, d.retouch);
  const low = Math.min(...Object.values(BACKTEST).flatMap((m) => Object.values(m).map((x) => x.retouch))); return $t('歷史回測中，復活後至少 {0}% 會再碰止損', Math.floor(low * 100));
}
export const usd = (x, d = 2) => (x < 0 ? '−$' : '$') + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
/** 盈虧一律帶正負號，不只靠顏色。 */
export const signed = (x) => (Math.abs(x) < .005 ? '$0.00' : (x > 0 ? '+' : '') + usd(x));
export const px = (x) => x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** 市場價格的小數位：BTC 1 位，其餘 2 位。 */
export const pxOf = (x, m) => x.toLocaleString('en-US', { minimumFractionDigits: m === 'BTC' ? 1 : 2, maximumFractionDigits: m === 'BTC' ? 1 : 2 });
export const pct = (x, d = 3) => (x * 100).toFixed(d).replace(/^-(?=[0.]+$)/, '') + '%';
export const dur = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)), q = (n) => String(n).padStart(2, '0'); return s >= 3600 ? `${Math.floor(s / 3600)}:${q(Math.floor(s / 60) % 60)}:${q(s % 60)}` : `${q(Math.floor(s / 60))}:${q(s % 60)}`; };

/** 下單鈕的字；給了市場就寫「做多 BTC」。 */
export const ctaText = (side, cover, lim, mkt) => { const n = mkt ? M('{0} {1}', SIDE[side], mkt) : SIDE[side]; return lim ? (cover ? $t('模擬掛單{0}，加插針復活', n) : $t('模擬掛單{0}', n)) : cover ? $t('模擬{0}，加插針復活', n) : $t('模擬{0}', n); };
export const coverRate = (e, m) => (e.s.var[m] > 0 ? P.cover.mult * P.cover.k * Math.sqrt(e.s.var[m] * P.cover.waitMin) : null);

/** 算「約虧」用的復活費率：限價單用上限，市價單用當下費率。 */
export const feeCap = (v, rate) => (rate && v.type === 'lim' ? rate * P.cover.capMult : rate);

/** 兩種止損的最壞虧損與差額；算式沿用 core/pricing.js。 */
export function compare({ notional, dist }, rate) {
  const o = { side: 1, notional, entry: 1, stop: 1 - dist }, plain = worstCase(o), cover = rate ? worstCase({ ...o, rate, cover: true }) : null;
  return { plain, cover, extra: cover ? cover.total - plain.total : null };
}

/** 止盈價設錯邊的原因；沒設或沒問題回 null。限價單以限價為準，市價單以現價為準。 */
export function tpBad({ side, tp, base, type }) {
  if (tp === null || tp === undefined) return null; if (!(tp > 0)) return $t('請輸入止盈價');
  return base > 0 && side * (tp - base) <= 0 ? $t('止盈價要{0}{1}', side > 0 ? $t('高於') : $t('低於'), type === 'lim' ? $t('限價##tp') : $t('現價##tp')) : null;
}
/** 碰到止盈時約賺多少，已扣開倉與平倉手續費（用較高的 0.08% 估）。 */
export const tpGain = ({ side, notional }, entry, tp) => notional * side * (tp / entry - 1) - notional * P.feeWorse * (1 + tp / entry);
/** 委託：還沒成交的限價單，加上有設止盈的倉位。 */
export function orderRows(e, acct) {
  const near = (m, x) => (e.px(m) ? x / e.px(m) - 1 : null);
  return [...Object.values(e.s.orders).filter((o) => o.acct === acct && o.rest).map((o) => ({ kind: 'lim', id: o.id, mkt: o.mkt, side: o.side, notional: o.notional, px: o.price, gap: near(o.mkt, o.price), cover: o.cover, cap: o.hold.res, hold: o.hold.margin + o.hold.feeMax + o.hold.res, until: o.until, o })),
    ...e.open((p) => p.acct === acct && p.tp).map((p) => ({ kind: 'tp', id: p.id, mkt: p.mkt, side: p.side, notional: p.qty * p.entry, px: p.tp, gap: near(p.mkt, p.tp), until: null, p }))];
}

/** 不能下單的原因，與引擎的檢查相同；null 代表可以。 */
export function blockReason(e, acct, v, cover) {
  const rm = e.room?.(acct, v.mkt), cap = rm ? Math.floor(rm.cap + 1e-6) : 1000;
  if (!(v.notional >= 10 && v.notional <= cap)) return cap < 10 ? $t('池子目前不接新倉') : $t('金額須為 $10 至 {0}', usd(cap, 0));
  if (!v.px) return $t('還沒有有效價格，請稍候');
  const lim = v.type === 'lim'; if (lim && !(v.lim > 0)) return $t('請輸入限價');
  const bad = tpBad(v); if (bad) return bad;
  const w = e.whyNoOpen(v.mkt, v.side) ?? (cover ? e.whyNoCover(v.mkt) ?? e.whyCoverLimits(acct, v.side, v.notional) : null) ?? e.whyLimits(acct, v.mkt, v.side, v.notional);
  if (w) return tr(w);
  const need = v.notional / v.lev + v.notional * P.feeWorse + (cover ? v.notional * coverRate(e, v.mkt) * (lim ? P.cover.capMult : 1) : 0);
  return e.account(acct).free + 1e-9 < need ? $t('模擬餘額不足，需要 {0}', usd(need)) : null;
}

/** 平倉前要看到的內容，桌面與手機共用；文字是代碼，顯示時才翻譯。 */
export function closeInfo(e, p, f, t) {
  const q = e.px(p.mkt), nt = p.qty * p.entry, half = f < 1, early = t - p.openedAt < P.shortHold, sz = p.qty * f * (q ?? p.entry), u = e.upnl(p, q ?? p.entry) * f, name = M('{0} {1} {2}', p.mkt, SIDE[p.side], usd(nt, 0));
  return { title: half ? M('平掉一半：{0}', name) : M('平倉：{0}', name), rows: [[M('平掉'), q ? M('{0}，市價約 {1}', usd(nt * f), px(q)) : M('等待價格')], [M('預估損益，扣費前'), signed(u), u > .005 ? 'up' : u < -.005 ? 'down' : ''], [M('平倉手續費，最多'), usd(sz * (early ? P.feeShort : P.feeWorse))], ...(half ? [[M('剩下'), M('{0}，止損不變', usd(nt * (1 - f)))]] : [])], early: early ? M('開倉不滿 3 分鐘就平倉，手續費是 0.12%。') : '', ok: half ? M('平掉一半') : M('確認平倉') };
}
/** 紀錄裡的平倉損益：扣完全部費用後的淨額；by 是 ledger 的帳，給了就和倉位卡同一個數字。舊紀錄沒有淨額，標明是扣費前。 */
export const closedPnl = (ev, by) => { const net = by && ev.pos in by ? -by[ev.pos].total : ev.net; return net === undefined ? M('{0}（扣費前）', signed(ev.pnl)) : M('淨損益 {0}', signed(net)); };
/** 大金額：中文用萬，英文用 K、M。 */
export const wan = (x, d = x % 1e4 ? 1 : 0) => (lang() !== 'en' ? $t('${0} 萬', (x / 1e4).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })) : x >= 1e6 ? '$' + +(x / 1e6).toFixed(2) + 'M' : x >= 1e3 ? '$' + +(x / 1e3).toFixed(1) + 'K' : '$' + Math.round(x));

/** 強平價：引擎在「保證金＋未實現損益 ≤ P.mmr × 數量 × 現價」時強平，這裡解出等號成立的價格。null 代表價格跌到 0 也不會強平。 */
export function liqPrice({ side, qty, entry, margin }) { const x = (qty * entry - side * margin) / (qty * (1 - side * P.mmr)); return x > entry * 1e-6 ? x : null; }
/** 下單前估算用：還沒成交的倉位。 */
export const draft = ({ side, lev, notional, px, base = px }) => ({ side, qty: notional / base, entry: base, margin: notional / lev });
const near0 = (x, mkt) => { const d = mkt === 'BTC' ? 0 : 2; return x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); };
/** 帶正負號的百分比；負號用「−」。 */
export const signPct = (x, d = 1) => (x > 0 ? '+' : x < 0 ? '−' : '') + pct(Math.abs(x), d);
/** 下單按鈕上方那一行。 */
export function liqLine({ side, lev, ...o }, mkt) { const p = draft({ side, lev, ...o }), x = liqPrice(p); return x ? $t('強平價 {0}（{1}）', near0(x, mkt), signPct(x / p.entry - 1)) : side > 0 ? $t('{0} 倍做多沒有強平價', lev) : $t('{0} 倍做空沒有強平價', lev); }


/** 到期後，隔了幾個「畫面上的分鐘」才拿到有效價格；同一分鐘內是 0。頁面關著時不收價格，重開後才會判定，所以可能差很久。 */
export const lateBy = (due, t) => Math.max(0, Math.floor(t / 60_000) - Math.floor(due / 60_000));
/** 圖上要畫什麼。時間都是毫秒；now 只影響等待區是否仍在倒數。 */
export function overlayOf(p, now) {
  const c = p.cover, live = p.status !== 'closed', o = { id: p.id, side: p.side, live, entry: p.entry, stop: p.stop, zone: null, marks: [] };
  if (c?.trigAt) {
    const due = c.trigAt + P.cover.wait, gave = p.why === 'gaveUp', ok = !!c.revivedAt, done = ok || p.why === 'notRevived', end = gave ? p.closedAt : done ? c.judge.t : due; // 判定後畫在實際判定時間，不是到期時間
    o.zone = { from: c.trigAt, to: end, waiting: p.status === 'waiting', left: Math.max(0, due - now), now, ...(done && lateBy(due, c.judge.t) ? { due } : {}) };
    o.marks.push({ t: c.trigAt, px: c.trigPx, text: M('觸發'), kind: 'trig' });
    if (gave) o.marks.push({ t: end, px: p.stop, text: M('放棄'), kind: 'end' });
    else if (done) o.marks.push({ t: c.judge.t, px: c.judge.px, text: ok ? M('判定：復活') : M('判定：未復活'), kind: ok ? 'ok' : 'end' });
    if (!live && ok) o.marks.push({ t: p.closedAt, px: p.closePx, text: p.why === 'secondStop' ? M('再碰止損') : p.why === 'tp' ? M('止盈出場') : M('出場'), kind: 'end' });
  } else if (!live) o.marks.push({ t: p.closedAt, px: p.closePx, text: p.why === 'stop' ? M('止損出場') : p.why === 'tp' ? M('止盈出場') : M('出場'), kind: 'end' });
  return o;
}
/** 圖上聚焦哪一筆：指定的 → 等待判定的 → 最新開的 → 最近結束的。 */
export function focusOf(e, acct, mkt, want) {
  const mine = e.open((p) => p.acct === acct && p.mkt === mkt), w = mine.find((p) => p.id === want); if (w) return w;
  const last = (l, k) => l.reduce((a, p) => (!a || p[k] > a[k] ? p : a), null);
  return last(mine.filter((p) => p.status === 'waiting'), 'openedAt') ?? last(mine, 'openedAt') ?? last(Object.values(e.s.done).filter((p) => p.acct === acct && p.mkt === mkt), 'closedAt');
}
/** 任意時間換成 K 線的（可帶小數）位置；中心在整數，所以減 0.5。 */
export const logicalAt = (t, first, step) => (t - first) / step - .5;

const cents = (x) => Math.round(x * 100);
/** 每筆結束倉位要顯示的帳，以及可用餘額。引擎記到小數第六位；這裡從目前餘額往回推，
 *  每筆合計＝結束前後「四捨五入後餘額」的差，所以分項相加＝合計＝餘額變動。log 用來補回先前減倉的損益（引擎不記在倉位上）。 */
export function ledger(e, acct, log = []) {
  const a = e.account(acct), reduced = {}, mine = (p) => p.acct === acct; for (const x of log) if (x.type === 'reduced') reduced[x.pos] = (reduced[x.pos] ?? 0) + x.pnl;
  const cost = (p) => p.fees + (p.funding ?? 0) + (p.cover?.feePaid ?? 0) - (reduced[p.id] ?? 0);
  const held = [...e.open(mine).map((p) => p.margin + (p.cover?.reserved ?? 0) + cost(p)), ...Object.values(e.s.orders).filter((o) => o.acct === acct && o.hold).map((o) => o.hold.margin + o.hold.feeMax + o.hold.res), ...e.s.payouts.filter(mine).map((x) => x.amt)];
  let w = a.free + held.reduce((x, y) => x + y, 0); const free = cents(a.free) / 100, by = {};
  for (const p of Object.values(e.s.done).filter(mine).sort((x, y) => y.closedAt - x.closedAt)) {
    const t = cost(p) - p.pnl, total = cents(w + t) - cents(w), move = cents(-p.pnl), revive = cents(p.cover?.feePaid ?? 0), cut = cents(-(reduced[p.id] ?? 0)); w += t;
    by[p.id] = { move: move / 100, revive: revive / 100, cut: cut / 100, fees: (total - move - revive - cut) / 100, total: total / 100, funding: Math.abs(p.funding ?? 0) >= .005 };
  }
  return { free, by };
}
/** 單一倉位的顯示帳；正數代表損失。 */
export const lossOf = (e, p, log) => ledger(e, p.acct, log).by[p.id];
/** 手機首屏下半部要顯示哪一種狀態。seen：使用者按過「知道了」的倉位。 */
export function stateOf(p, seen) {
  if (!p) return 'empty'; if (p.status === 'waiting') return 'wait'; if (p.status !== 'closed') return p.cover?.status === 'revived' ? 'revived' : 'hold';
  return p.id !== seen && ['secondStop', 'notRevived', 'gaveUp'].includes(p.why) ? 'ended' : 'empty';
}

// ---- SBLP 池 ----
/** 交易金額快捷鍵：最後一格是這個市場的實際上限。 */
export const amts = (cap) => { const c = Math.floor(cap + 1e-6), l = [100, 250, 500, 1000].filter((x) => x <= c); return l.length ? l : c >= 10 ? [c] : []; };
/** 預設金額：$500 與上限較小的那個。 */
export const defAmt = (cap) => Math.min(500, Math.max(10, Math.floor(cap + 1e-6)));
/** 每張保障的賠付上限，下單前要看得到。 */
export const maxPay = (notional, sheet = false) => (notional > 0 ? sheet ? $t('最多賠名目的 {0}%，這筆是 {1}。超過的差額由你承擔##sheet', POOL.coverMax * 100, usd(notional * POOL.coverMax)) : $t('最多賠名目的 {0}%，這筆是 {1}。超過的差額由你承擔', POOL.coverMax * 100, usd(notional * POOL.coverMax)) : $t('最多賠名目的 {0}%。超過的差額由你承擔', POOL.coverMax * 100));
/** 池子目前的狀態，風險頁與數據頁共用。rows：[名稱, 已用, 上限]。 */
export function poolStat(e, acct) {
  const s = e.s, f = s.flags, b = e.capBase() * e.half(), nav = e.nav(), u = e.coverUsage(), net = (m) => e.userNet(m) * (e.px(m) ?? 0), nt = (d) => e.open((x) => x.side === d).reduce((a, x) => a + x.qty * (e.px(x.mkt) ?? x.entry), 0);
  return { name: POOL.name, nav, day: s.dayStart > 0 ? nav / s.dayStart - 1 : 0, cash: s.pool.cash, hedge: e.hedgeEquity(), half: e.half() < 1, stopped: !!e.stopped, state: f.pause ? $t('暫停') : f.frozen ? $t('全面暫停') : f.reduceOnly ? $t('只能平倉') : f.stopOpen ? $t('停止新倉') : e.half() < 1 ? $t('上限減半') : $t('正常'),
    rows: [...P.MARKETS.map((m) => { const r = e.room(acct, m); return [$t('你的 {0} 倉位', m), r.used, r.cap]; }), [$t('做多總額'), nt(1), b * P.sideCap], [$t('做空總額'), nt(-1), b * P.sideCap], ...P.MARKETS.map((m) => [$t('{0} 多空淨額', m), Math.abs(net(m)), b * P.netCapMkt]), [$t('全部市場淨額合計'), P.MARKETS.reduce((a, m) => a + Math.abs(net(m)), 0), b * P.netCapAll], [$t('已售插針復活'), u.total, u.totalCap * e.half()], [$t('已鎖賠付款'), u.reserve, u.reserveCap]],
    pos: P.MARKETS.map((m) => { const h = s.hedge.pos[m]?.qty ?? 0; return [$t('{0} 對沖部位', m), h ? `${h > 0 ? $t('多##hedge') : $t('空##hedge')} ${usd(Math.abs(h * (e.px(m) ?? 0)))}` : $t('無')]; }) };
}
