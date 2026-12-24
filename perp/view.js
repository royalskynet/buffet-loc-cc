// 介面用的純函式：只讀引擎狀態，不改任何規則。可在 Node 測試。
import { P, BACKTEST } from './core/params.js?v=12';
import { POOL } from './core/pool.js?v=12';
import { worstCase } from './core/pricing.js?v=12';
import { $t, tr, M, lang } from './i18n.js?v=12';

export const SIDE = { 1: M('做多'), '-1': M('做空') };
export const WHY = { user: M('主動平倉'), stop: M('一般止損'), notRevived: M('沒有回來，以止損價結束'), gaveUp: M('放棄，以止損價結束'), secondStop: M('復活後再碰止損，以止損價結束'), liquidation: M('清算'), adl: M('自動減倉'), tp: M('止盈'), cashRevive: M('復活，改付現金差額') };
/** 復活後又碰止損的比例：有回放資料就寫實際筆數，資料更新時文字跟著變；沒有資料才用歷史回測的最低值。 */
export function retouchNote(d) {
  if (d?.revived >= 5) return $t('近期 {0} 次復活，{1} 次又碰止損', d.revived, d.retouch);
  const low = Math.min(...Object.values(BACKTEST).flatMap((m) => Object.values(m).map((x) => x.retouch))); return $t('歷史回測中，復活後至少 {0}% 會再碰止損', Math.floor(low * 100));
}
export const usd = (x, d = 2) => (x < 0 ? '−$' : '$') + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
/** 盈虧一律帶正負號，不只靠顏色。 */
export const signed = (x) => (Math.abs(x) < .005 ? '$0.00' : (x > 0 ? '+' : '') + usd(x));
export const px = (x) => x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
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
  if (!v.px) return $t('還沒有合格價格，請稍候');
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
/** 紀錄裡的平倉損益：扣完全部費用後的淨額；舊紀錄沒有淨額，標明是扣費前。 */
export const closedPnl = (ev) => (ev.net === undefined ? M('{0}（扣費前）', signed(ev.pnl)) : M('淨損益 {0}', signed(ev.net)));
/** 大金額：中文用萬，英文用 K、M。 */
export const wan = (x, d = x % 1e4 ? 1 : 0) => (lang() !== 'en' ? $t('${0} 萬', (x / 1e4).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })) : x >= 1e6 ? '$' + +(x / 1e6).toFixed(2) + 'M' : x >= 1e3 ? '$' + +(x / 1e3).toFixed(1) + 'K' : '$' + Math.round(x));

/** 強平價：引擎在「保證金＋未實現損益 ≤ P.mmr × 數量 × 現價」時強平，這裡解出等號成立的價格。null 代表價格跌到 0 也不會強平。 */
export function liqPrice({ side, qty, entry, margin }) { const x = (qty * entry - side * margin) / (qty * (1 - side * P.mmr)); return x > entry * 1e-6 ? x : null; }
/** 下單前估算用：還沒成交的倉位。 */
export const draft = ({ side, lev, notional, px, base = px }) => ({ side, qty: notional / base, entry: base, margin: notional / lev });
const near0 = (x, mkt) => { const d = mkt === 'BTC' ? 0 : 2; return x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); };
export function liqQuote(p, mkt) { const x = liqPrice(p), d = x && x / p.entry - 1; return x ? $t('約 {0}（{1}{2}）', near0(x, mkt), d > 0 ? '+' : '', pct(d, 1)) : $t('無'); }
/** 倉位表的小字；引擎在等待判定中不做強平檢查。 */
export function liqText(p) { const x = liqPrice(p); return p.status === 'waiting' ? $t('等待中不強平') : x ? $t('強平約 {0}', near0(x, p.mkt)) : $t('強平價：無'); }

/** 等待判定時離復活還差多少；ok 代表目前在有利側。相等不算。 */
export function gapOf(p, cur) { const d = p.side * (cur - p.stop); return { ok: d > 0, abs: Math.abs(d), pct: Math.abs(d) / p.stop }; }

/** 圖上要畫什麼。時間都是毫秒；now 只影響等待區是否仍在倒數。 */
export function overlayOf(p, now) {
  const c = p.cover, live = p.status !== 'closed', o = { id: p.id, side: p.side, live, entry: p.entry, stop: p.stop, zone: null, marks: [] };
  if (c?.trigAt) {
    const due = c.trigAt + P.cover.wait, gave = p.why === 'gaveUp', end = gave ? p.closedAt : due, ok = !!c.revivedAt;
    o.zone = { from: c.trigAt, to: end, waiting: p.status === 'waiting', left: Math.max(0, due - now) };
    o.marks.push({ t: c.trigAt, px: c.trigPx, text: M('觸發'), kind: 'trig' });
    if (gave) o.marks.push({ t: end, px: p.stop, text: M('放棄'), kind: 'end' });
    else if (ok || p.why === 'notRevived') o.marks.push({ t: c.judge.t, px: c.judge.px, text: ok ? M('判定：復活') : M('判定：未復活'), kind: ok ? 'ok' : 'end' });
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

/** 倉位結束後的帳：價差、開平倉費、復活費與合計（都是正數代表損失）。 */
export function lossOf(p) { const move = -p.pnl, fees = p.fees, revive = p.cover?.feePaid ?? 0; return { move, fees, revive, total: move + fees + revive }; }
/** 手機首屏下半部要顯示哪一種狀態。seen：使用者按過「知道了」的倉位。 */
export function stateOf(p, seen) {
  if (!p) return 'empty'; if (p.status === 'waiting') return 'wait'; if (p.status !== 'closed') return p.cover?.status === 'revived' ? 'revived' : 'hold';
  return p.id !== seen && ['secondStop', 'notRevived', 'gaveUp'].includes(p.why) ? 'ended' : 'empty';
}
/** 等待判定的位置條：價格在止損價哪一邊，0 到 100，中間是止損價；一格是止損價的 0.15%。 */
export const gauge = (p, cur) => Math.max(3, Math.min(97, 50 + (cur - p.stop) / (p.stop * .0015) * 50));

// ---- SBLP 池 ----
/** 交易金額快捷鍵：最後一格是這個市場的實際上限。 */
export const amts = (cap) => { const c = Math.floor(cap + 1e-6), l = [100, 250, 500, 1000].filter((x) => x <= c); return l.length ? l : c >= 10 ? [c] : []; };
/** 預設金額：$500 與上限較小的那個。 */
export const defAmt = (cap) => Math.min(500, Math.max(10, Math.floor(cap + 1e-6)));
/** 每張保障的賠付上限，下單前要看得到。 */
export const maxPay = (notional) => (notional > 0 ? $t('最多賠名目的 {0}%，這筆是 {1}。超過的差額由你承擔', POOL.coverMax * 100, usd(notional * POOL.coverMax)) : $t('最多賠名目的 {0}%。超過的差額由你承擔', POOL.coverMax * 100));
/** 池子目前的狀態，風險頁與數據頁共用。rows：[名稱, 已用, 上限]。 */
export function poolStat(e, acct) {
  const s = e.s, f = s.flags, b = e.capBase() * e.half(), nav = e.nav(), u = e.coverUsage(), net = (m) => e.userNet(m) * (e.px(m) ?? 0), nt = (d) => e.open((x) => x.side === d).reduce((a, x) => a + x.qty * (e.px(x.mkt) ?? x.entry), 0);
  return { name: POOL.name, nav, day: s.dayStart > 0 ? nav / s.dayStart - 1 : 0, cash: s.pool.cash, hedge: e.hedgeEquity(), half: e.half() < 1, stopped: !!e.stopped, state: f.pause ? $t('暫停') : f.frozen ? $t('全面暫停') : f.reduceOnly ? $t('只能平倉') : f.stopOpen ? $t('停止新倉') : e.half() < 1 ? $t('上限減半') : $t('正常'),
    rows: [...P.MARKETS.map((m) => { const r = e.room(acct, m); return [$t('你的 {0} 倉位', m), r.used, r.cap]; }), [$t('做多總額'), nt(1), b * P.sideCap], [$t('做空總額'), nt(-1), b * P.sideCap], ...P.MARKETS.map((m) => [$t('{0} 多空淨額', m), Math.abs(net(m)), b * P.netCapMkt]), [$t('兩市場淨額合計'), P.MARKETS.reduce((a, m) => a + Math.abs(net(m)), 0), b * P.netCapAll], [$t('已售插針復活'), u.total, u.totalCap * e.half()], [$t('已鎖賠付款'), u.reserve, u.reserveCap]],
    pos: P.MARKETS.map((m) => { const h = s.hedge.pos[m]?.qty ?? 0; return [$t('{0} 對沖部位', m), h ? `${h > 0 ? $t('多##hedge') : $t('空##hedge')} ${usd(Math.abs(h * (e.px(m) ?? 0)))}` : $t('無')]; }) };
}
