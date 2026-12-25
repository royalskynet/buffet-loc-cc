// 展示用行情：幣安永續公開資料（BTC、ETH 為 USDC，其餘為 USDT），只讀、免金鑰。
// 與 core/ 的判定用行情完全分開；這裡的任何數字（含快照）都不會送進引擎，不能用來成交。
// 即時連線分兩條：/public 有訂單簿，/market 有成交、K 線、24 小時行情與標記價（2026-12-24 實測）。
import { getJson } from './core/feed.js?v=18';
import { P, SPEC } from './core/params.js?v=18';
import { $t, lang } from './i18n.js?v=18';
const CODES = P.MARKETS, REST = 'https://fapi.binance.com', WS = 'wss://fstream.binance.com/';
/** 多久沒更新就標「已延遲」（毫秒）。 */
export const LATE = { book: 6000, trades: 12_000, tick: 12_000, prem: 12_000, oi: 45_000, ratio: 300_000, fund: 9 * 3_600_000, spark: 1_200_000 };
const num = (l) => l.map(([p, q]) => [+p, +q]);

// ---- 純函式：把 REST 與即時訊息轉成同一種格式 ----
export const norm = {
  book: (x) => ({ id: x.lastUpdateId ?? x.u, bids: num(x.bids ?? x.b), asks: num(x.asks ?? x.a) }),
  trades: (l) => l.map((x) => ({ id: x.id, px: +x.price, q: +x.qty, t: x.time, sell: x.isBuyerMaker })).sort((a, b) => b.id - a.id),
  agg: (x) => ({ id: x.l, px: +x.p, q: +x.q, t: x.T, sell: x.m }),
  tick: (x) => ({ chg: +(x.priceChangePercent ?? x.P) / 100, high: +(x.highPrice ?? x.h), low: +(x.lowPrice ?? x.l), vol: +(x.quoteVolume ?? x.q) }),
  prem: (x) => ({ mark: +(x.markPrice ?? x.p), index: +(x.indexPrice ?? x.i), rate: +(x.lastFundingRate ?? x.r), next: x.nextFundingTime ?? x.T }),
  oi: (x) => ({ qty: +x.openInterest }), ratio: (l) => ({ long: +l[0].longAccount, short: +l[0].shortAccount, ratio: +l[0].longShortRatio }),
  fund: (l) => l.map((x) => ({ t: x.fundingTime, rate: +x.fundingRate })).sort((a, b) => a.t - b.t), spark: (l) => l.map((x) => +x[4]),
};
/** 前 n 檔與累計量；從最靠近成交價的一檔開始。 */
export const ladder = (levels, n = 10) => { let sum = 0; return levels.slice(0, n).map(([px, q]) => ({ px, q, sum: (sum += q) })); };
export const spreadOf = (b) => { const a = b.asks[0]?.[0], z = b.bids[0]?.[0]; return a && z ? { abs: a - z, pct: (a - z) / ((a + z) / 2), mid: (a + z) / 2 } : null; };
/** 大數字用萬、億。 */
export const big = (x) => (lang() === 'en' ? (x >= 1e9 ? `$${(x / 1e9).toFixed(2)}B` : x >= 1e6 ? `$${(x / 1e6).toFixed(1)}M` : x >= 1e3 ? `$${(x / 1e3).toFixed(1)}K` : `$${x.toFixed(0)}`) : x >= 1e8 ? $t('${0} 億', (x / 1e8).toFixed(2)) : x >= 1e4 ? $t('${0} 萬', (x / 1e4).toFixed(1)) : `$${x.toFixed(0)}`);

export class Market {
  constructor({ onBar = () => {} } = {}) { this.onBar = onBar; this.d = Object.fromEntries(CODES.map((m) => [m, {}])); this.gen = 0; this.ws = []; this.liveAt = 0; }
  put(m, k, v, snapAt) { const c = this.d[m][k]; if (snapAt && c) return; this.d[m][k] = { v, at: snapAt ?? Date.now(), snap: !!snapAt }; }
  /** load：還沒有資料；live：即時；late：保留最後一筆；snap：隨站附上的歷史快照。 */
  state(m, k) { const x = this.d[m][k]; if (!x) return 'load'; if (x.snap) return 'snap'; const at = k === 'trades' && m === this.mkt ? Math.max(x.at, this.liveAt) : x.at; return Date.now() - at > LATE[k] ? 'late' : 'live'; }
  use(mkt, tf) {
    if (this.mkt === mkt && this.tf === tf) return; const swap = this.mkt !== mkt; this.mkt = mkt; this.tf = tf; const g = ++this.gen, s = SPEC[mkt].sym.toLowerCase() + '@';
    this.ws.forEach((w) => w.close()); this.ws = []; if (swap) this.liveAt = 0;
    this.open(g, 'public', [s + 'depth20@500ms'], (d) => { if (d.e !== 'depthUpdate') return; const n = norm.book(d), c = this.d[mkt].book; if (!c || c.snap || n.id > c.v.id) this.put(mkt, 'book', n); });
    this.open(g, 'market', ['aggTrade', 'ticker', 'markPrice@1s', 'kline_' + tf].map((x) => s + x), (d) => {
      this.liveAt = Date.now(); if (d.e === 'aggTrade') this.trade(mkt, norm.agg(d)); else if (d.e === '24hrTicker') this.put(mkt, 'tick', norm.tick(d)); else if (d.e === 'markPriceUpdate') this.put(mkt, 'prem', norm.prem(d));
      else if (d.e === 'kline') { const k = d.k; this.onBar(mkt, tf, [k.t, k.o, k.h, k.l, k.c, k.v]); }
    });
    if (!swap) return; clearInterval(this.poll); let n = 0; const run = () => { if (!document.hidden) this.rest(mkt, n++); }; run(); this.poll = setInterval(run, 5000); setTimeout(() => { if (this.mkt === mkt && Object.keys(norm).some((k) => !['agg', 'spark'].includes(k) && !this.d[mkt][k])) this.snap(); }, 4000);
  }
  trade(m, x) { const c = this.d[m].trades, l = c && !c.snap ? c.v : []; if (!l.length || x.id > l[0].id) this.put(m, 'trades', [x, ...l].slice(0, 40)); }
  /** 首次載入，以及即時連線中斷時的備援；未平倉量與多空比只有這個來源。 */
  rest(m, n) {
    const q = `symbol=${SPEC[m].sym}`, need = (k) => this.state(m, k) !== 'live', job = (k, url, f = norm[k]) => getJson(REST + url, {}, 1).then((x) => { if (k === 'trades') { const v = f(x), c = this.d[m].trades, top = v[0]?.id ?? 0; this.put(m, k, [...(c && !c.snap ? c.v.filter((y) => y.id > top) : []), ...v].slice(0, 40)); } else this.put(m, k, f(x)); }).catch(() => { if (!this.d[m][k]) this.snap(); });
    if (need('book')) job('book', `/fapi/v1/depth?${q}&limit=20`); if (n === 0 || need('trades')) job('trades', `/fapi/v1/trades?${q}&limit=40`);
    if (need('tick')) job('tick', `/fapi/v1/ticker/24hr?${q}`); if (need('prem')) job('prem', `/fapi/v1/premiumIndex?${q}`);
    if (n % 3 === 0 || need('oi')) job('oi', `/fapi/v1/openInterest?${q}`); if (n % 12 === 0 || need('ratio')) job('ratio', `/futures/data/globalLongShortAccountRatio?${q}&period=5m&limit=1`); if (n % 60 === 0) job('fund', `/fapi/v1/fundingRate?${q}&limit=21`);
  }
  /** 市場選單：各市場的 24 小時走勢與漲跌；一分鐘內不重讀。 */
  peek() { if (Date.now() - (this.peekAt ?? 0) < 60_000) return; this.peekAt = Date.now(); for (const m of CODES) for (const [k, u] of [['spark', '/fapi/v1/klines?interval=15m&limit=96&'], ['tick', '/fapi/v1/ticker/24hr?'], ['oi', '/fapi/v1/openInterest?']]) if (k === 'spark' || m !== this.mkt) getJson(`${REST}${u}symbol=${SPEC[m].sym}`, {}, 1).then((x) => this.put(m, k, norm[k](x))).catch(() => { this.peekAt = 0; this.snap(); }); }
  open(g, path, streams, h, tries = 0) {
    if (g !== this.gen) return; const w = new WebSocket(`${WS}${path}/stream?streams=${streams.join('/')}`); this.ws.push(w); let last = Date.now();
    const dog = setInterval(() => { if (Date.now() - last > 20_000) w.close(); }, 5000); // 連線還在但沒有資料：重連
    w.onmessage = (e) => { last = Date.now(); tries = 0; if (g !== this.gen) return; try { h(JSON.parse(e.data).data ?? {}); } catch {} };
    w.onclose = () => { clearInterval(dog); this.ws = this.ws.filter((x) => x !== w); if (g === this.gen) setTimeout(() => this.open(g, path, streams, h, tries + 1), Math.min(1000 * 2 ** tries, 30_000)); };
  }
  /** 隨站快照：真實歷史資料，標日期；只有 BTC、ETH 有快照，其餘市場照常走載入中或已延遲。 */
  snapFile() { return this.sf ??= getJson('/perp/snapshot.json', {}, 2).catch(() => { this.sf = null; return null; }); }
  async snap() { const s = await this.snapFile(); if (s) for (const m of ['BTC', 'ETH']) { const sm = s.markets?.[m]; if (!sm) continue; for (const [k, v] of Object.entries(sm.show)) this.put(m, k, v, s.at); this.put(m, 'spark', sm.klines['15m'].slice(-96).map((x) => x[4]), s.at); } return s; }
}