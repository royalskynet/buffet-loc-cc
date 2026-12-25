// 市場清單與「選市場」元件。要增減市場只改 LIST；選單、搜尋、分類、交易頁文字都跟著走。
import { $t, lang } from './i18n.js?v=18';
import { pxOf } from './view.js?v=18';
import { esc, i, chgOf } from './phone.js?v=18';
import { getJson } from './core/feed.js?v=18';
import { SPEC } from './core/params.js?v=18';

/** g：分類；wr：能不能加插針復活；al：搜尋別名；cal：原市場時段（null＝全天）。交易對一律讀 SPEC[m].sym。 */
export const LIST = [
  { m: 'BTC', g: 'crypto', n: '比特幣', wr: true, al: 'bitcoin 比特币 btc' },
  { m: 'ETH', g: 'crypto', n: '以太幣', wr: true, al: 'ether ethereum 以太坊 以太币' },
  { m: 'SOL', g: 'crypto', n: 'Solana', al: 'solana 索拉納' },
  { m: 'XAU', g: 'cmdty', n: '黃金', al: 'gold xaut paxg 黄金 金', cal: 'COMMODITY' },
  { m: 'XAG', g: 'cmdty', n: '白銀', al: 'silver 白银 銀', cal: 'COMMODITY' },
  { m: 'CL', g: 'cmdty', n: 'WTI 原油', al: 'oil crude wti usoil 石油 油', cal: 'COMMODITY' },
  { m: 'SPY', g: 'equity', n: 'S&P 500 指數基金', s: 'S&P 500', al: 'sp500 spx spyon 標普 标普 美股 etf', cal: 'EQUITY' },
  { m: 'QQQ', g: 'equity', n: 'Nasdaq 100 指數基金', s: 'Nasdaq 100', al: 'ndx qqqon 那斯達克 納斯達克 纳斯达克 美股 etf', cal: 'EQUITY' },
  { m: 'NVDA', g: 'equity', n: '輝達', al: 'nvidia nvdaon 英伟达 英偉達 美股', cal: 'EQUITY' },
];
export const CODES = LIST.map((x) => x.m), of = (m) => LIST.find((x) => x.m === m) ?? LIST[0], hasRevive = (m) => !!of(m).wr;
const GROUPS = [['crypto', '加密貨幣'], ['cmdty', '商品'], ['equity', '美股與基金']];
/** 名稱、分類與「不是真的什麼」都用字面代碼，換語言時才會一起換。 */
export const nameOf = (m) => ({ BTC: $t('比特幣'), ETH: $t('以太幣'), SOL: $t('Solana'), XAU: $t('黃金'), XAG: $t('白銀'), CL: $t('WTI 原油'), SPY: $t('S&P 500 指數基金'), QQQ: $t('Nasdaq 100 指數基金'), NVDA: $t('輝達') })[m], short = (m) => of(m).s ?? nameOf(m);
const un = (m) => ({ SOL: $t('SOL 代幣'), XAU: $t('實體黃金'), XAG: $t('實體白銀'), CL: $t('實體原油'), SPY: $t('基金份額'), QQQ: $t('基金份額'), NVDA: $t('股票') })[m], catOf = (g) => ({ crypto: $t('加密貨幣'), cmdty: $t('商品'), equity: $t('美股與基金') })[g];
/** 第二來源名稱：BTC、ETH 是 Coinbase，其餘是 Bybit。 */
export const srcSecond = (m) => (SPEC[of(m).m].b === 'bybit' ? 'Bybit' : 'Coinbase');

// ---- 中性圖示：不用任何公司或基金的商標 ----
const disc = (s, bg, fg, t, z) => `<svg width="${s}" height="${s}" viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="14" fill="${bg}"/>${t.startsWith('<') ? t : `<text x="14" y="14.5" text-anchor="middle" dominant-baseline="central" font-family="system-ui,-apple-system,sans-serif" font-size="${z}" font-weight="700" fill="${fg}">${t}</text>`}</svg>`;
const tile = (s, t, z) => `<svg width="${s}" height="${s}" viewBox="0 0 28 28" aria-hidden="true"><rect x="1" y="1" width="26" height="26" rx="7" fill="#46586b"/><text x="14" y="14.5" text-anchor="middle" dominant-baseline="central" font-family="system-ui,-apple-system,sans-serif" font-size="${z}" font-weight="700" fill="#fff">${t}</text></svg>`;
export const icon = (m, s = 28, base) => (m === 'BTC' || m === 'ETH' ? base(m, s) : m === 'XAU' ? disc(s, '#c99a2e', '#241a02', 'Au', 12) : m === 'XAG' ? disc(s, '#b4bcc4', '#1f252b', 'Ag', 12)
  : m === 'CL' ? disc(s, '#5a4a3c', '#fff', '<path d="M14 6.2c3 3.9 5 6.6 5 9.4a5 5 0 0 1-10 0c0-2.8 2-5.5 5-9.4z" fill="#fff"/>') : of(m).g === 'crypto' ? disc(s, '#5d5470', '#fff', m.slice(0, 3), 9) : tile(s, { SPY: '500', QQQ: '100' }[m] ?? m.slice(0, 2), { SPY: 11, QQQ: 11 }[m] ?? 12));

// ---- 原市場時段：幣安 tradingSchedule（fapi.binance.com），每小時更新一次 ----
/** closed：兩段正常交易之間隔超過 24 小時（週末、假日）才算；每天的收盤休息不提示。讀不到時不顯示休市，照常可交易。 */
let SCH = null, SCH_AT = 0;
export const loadSchedule = async () => {
  if (SCH && Date.now() - SCH_AT < 3_600_000) return SCH;
  try { const d = await getJson('https://fapi.binance.com/fapi/v1/tradingSchedule', {}, 1); if (d?.marketSchedules) { SCH = d.marketSchedules; SCH_AT = Date.now(); } } catch { if (!SCH) SCH_AT = Date.now(); }
  return SCH;
};
export function session(m, t) {
  const c = of(m).cal; if (!c) return { all: true }; const l = (SCH?.[c]?.sessions ?? []).filter((x) => x.type === 'REGULAR');
  const prev = l.filter((x) => x.startTime <= t).at(-1), nx = l.filter((x) => x.startTime > t);
  if (!prev) return {}; return t < prev.endTime ? { until: prev.endTime } : { closed: (nx[0]?.startTime ?? 0) - prev.endTime > 864e5, next: nx[0]?.startTime };
}
const z = (n) => String(n).padStart(2, '0');
export const when = (t) => { const d = new Date(t); return $t('{0}/{1}（{2}）{3}', d.getMonth() + 1, d.getDate(), ({ 0: $t('週日'), 1: $t('週一'), 2: $t('週二'), 3: $t('週三'), 4: $t('週四'), 5: $t('週五'), 6: $t('週六') })[d.getDay()], `${z(d.getHours())}:${z(d.getMinutes())}`); };

// ---- 選單 ----
export const pickState = () => ({ q: '', cat: 'all', hi: -1 });
export const reset = (P) => Object.assign(P, pickState());
export function rows(P) { const q = P.q.trim().toLowerCase(); return LIST.filter((x) => (q || P.cat === 'all' || x.g === P.cat) && (!q || `${x.m} ${x.n} ${nameOf(x.m)} ${x.s ?? ''} ${x.al}`.toLowerCase().includes(q))); }
const cats = () => [['all', $t('全部')], ...GROUPS.filter(([g]) => LIST.some((x) => x.g === g)).map(([g]) => [g, catOf(g)])];
/** o：{ cur, price(m), tick(m), now, coin }；桌面與手機共用，只有外框不同。 */
export function listHtml(P, o) {
  const l = rows(P), q = P.q.trim(), act = l[P.hi]?.m, grouped = !q && P.cat === 'all';
  const row = (x) => { const p = o.price(x.m), t = o.tick(x.m), c = session(x.m, o.now).closed; return `<button type="button" class="mkt-r${act === x.m ? ' hi' : ''}" role="option" id="mo-${x.m}" tabindex="-1" aria-selected="${o.cur === x.m}" data-v="mr-${x.m}" data-a="m:${x.m}">${icon(x.m, 28, o.coin)}<span class="mkt-n"><b>${x.m}</b>${x.wr ? `<i class="bd">${$t('可復活')}</i>` : ''}${c ? `<i class="off">${$t('休市')}</i>` : ''}<small>${esc(nameOf(x.m))}</small></span><span class="mkt-p">${p ? pxOf(p, x.m) : ''}</span><span class="mkt-c ${t ? (t.chg > 0 ? 'up' : t.chg < 0 ? 'down' : '') : ''}">${t ? chgOf(t.chg) : ''}</span></button>`; };
  const body = !l.length ? `<div class="mkt-e" data-v="me"><b>${$t('找不到「{0}」', esc(q.slice(0, 20)))}</b><span>${$t('可以用代號或名稱搜尋，例如 XAU、黃金。')}</span><button type="button" class="sbtn btn" data-a="mq:">${$t('清除搜尋')}</button></div>`
    : grouped ? GROUPS.map(([g]) => { const k = l.filter((x) => x.g === g); return k.length ? `<div role="group" aria-label="${catOf(g)}" data-v="mg-${g}"><p class="mkt-h" aria-hidden="true">${catOf(g)}</p>${k.map(row).join('')}</div>` : ''; }).join('') : l.map(row).join('');
  return `<div class="mkt-s" data-v="ms"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/></svg><input id="mq" type="text" role="combobox" aria-expanded="true" aria-controls="mk-list" aria-autocomplete="list"${act ? ` aria-activedescendant="mo-${act}"` : ''} aria-label="${$t('搜尋市場')}" placeholder="${$t('搜尋代號或名稱')}" autocomplete="off" spellcheck="false" enterkeyhint="go" value="${esc(P.q)}">${q ? `<button type="button" class="mkt-x" data-a="mq:" aria-label="${$t('清除搜尋')}">${i('x', 's')}</button>` : ''}</div>
<div class="mkt-t" role="tablist" aria-label="${$t('分類')}" data-v="mtc">${cats().map(([k, n]) => `<button type="button" role="tab" aria-selected="${!q && P.cat === k}" tabindex="${P.cat === k ? 0 : -1}" data-a="mc:${k}">${n}</button>`).join('')}</div>
<div class="mkt-col" aria-hidden="true" data-v="mcol"><span>${$t('市場')}</span><span>${$t('價格')}</span><span>${$t('24 小時')}</span></div>
<div class="mkt-l" id="mk-list" role="listbox" aria-label="${$t('市場')}" data-v="ml">${body}</div>
<p class="src mkt-f" data-v="mf">${$t('BTC、ETH 的價格來自幣安與 Coinbase；其他市場來自幣安與 Bybit，以 USDT 報價，模擬帳戶把 1 USDT 當 1 USDC 計算。全部是模擬，不是買到真的黃金、原油或股票。')}</p>`;
}
/** 搜尋框按鍵：上下選、Enter 進入。回傳要做的事。 */
export function key(P, e, cur) { const l = rows(P); if (e.isComposing) return null; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const at = P.hi < 0 ? (e.key === 'ArrowDown' ? -1 : 0) : P.hi; P.hi = l.length ? (at + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length : -1; return 'move'; } if (e.key === 'Enter') return l.length ? { go: l[Math.max(0, P.hi)].m } : 'stay'; return null; }
/** 價格旁的小字鈕：平常「模擬合約 ⓘ」，原市場休市時換成「原市場休市 ⓘ」。 */
export const chip = (m, now, open, cls = '') => { const c = session(m, now).closed; return `<button type="button" class="mkt-i ${cls}${c ? ' off' : ''}" data-v="mi" data-a="o:minfo" aria-haspopup="dialog" aria-expanded="${open}" aria-label="${c ? $t('原市場休市，看說明') : $t('關於這個市場')}">${c ? `<span>${cls ? $t('休市') : $t('原市場休市')}</span>` : cls ? '' : `<span>${$t('模擬合約')}</span>`}${i('info', 's')}</button>`; };
/** ⓘ 說明內容。 */
export function infoHtml(m, now) {
  const x = of(m), s = session(m, now), row = (a, b) => `<div class="dl"><span>${a}</span><b>${b}</b></div>`;
  return `<h2 class="mkt-ih">${icon(m, 28)}<span>${m}<small>${esc(nameOf(m))}</small></span></h2>${s.closed ? `<div class="mkt-ic"><b>${$t('原市場休市中')}</b><ul><li>${$t('價格可能較不活躍')}</li><li>${$t('開盤時可能跳空，止損可能成交在更差的價格')}</li></ul>${s.next ? `<p>${$t('下次開盤 {0}', when(s.next))}</p>` : ''}</div>` : ''}
${row($t('這是什麼'), $t('模擬合約，只跟著價格漲跌'))}${row($t('不是什麼'), $t('不是買到真的{0}', un(m)))}${row($t('插針復活'), $t('這個市場沒有'))}${s.closed || !x.cal ? '' : s.until ? row($t('原市場'), $t('交易中，到 {0}', when(s.until))) : ''}${row($t('價格來源'), $t('幣安 {0} 永續合約，第二來源 {1}', SPEC[m].sym, srcSecond(m)))}${SPEC[m].sym.endsWith('USDT') ? `<p class="src">${$t('以 USDT 報價，模擬帳戶把 1 USDT 當 1 USDC 計算。')}</p>` : ''}${x.g === 'equity' ? `<p class="src">${$t('和基金或股票的發行公司沒有合作關係。')}</p>` : ''}`;
}
/** 下單欄：沒有插針復活的市場只留一段文字，沒有任何可以勾的東西。 */
export const plainHtml = (m, worst) => `<div class="mkt-nr" data-v="nr"><p><b>${$t('碰到止損就出場')}</b><span>${worst ? $t('最壞虧 {0} 起', `<b>${worst}</b>`) : ''}</span></p><p class="mkt-nrd">${$t('{0} 沒有插針復活，目前只有 {1} 有。', m, LIST.filter((x) => x.wr).map((x) => x.m).join($t('、##list')))}</p></div>`;