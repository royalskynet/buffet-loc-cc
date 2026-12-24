// 公開行情：Binance USDC 永續 + Coinbase USD 現貨。只讀，不需金鑰。
import { M } from './msg.js?v=11';
import { minuteVar } from './pricing.js?v=11';
const FAPI = 'https://fapi.binance.com/fapi/v1/';
/** 對方要求暫停的主機：到期前不再連過去。被擋時繼續重試，只會讓封鎖變長。 */
const paused = new Map();
const pauseFor = async (r) => { const until = +/banned until (\d+)/.exec(await r.text().catch(() => ''))?.[1], wait = +r.headers.get('retry-after') * 1000; return Math.min(until > Date.now() ? until - Date.now() : wait > 0 ? wait : 120_000, 3_600_000); };
export async function getJson(url, opt = {}, tries = 3) {
  const host = new URL(url, 'http://localhost').host;
  for (let i = 0; ; i++) {
    if (paused.get(host) > Date.now()) throw new Error(M('來源要求暫停讀取'));
    try { const r = await fetch(url, { ...opt, signal: AbortSignal.timeout(10_000) }); if (r.status === 429 && i < tries - 1) throw new Error('429'); if (r.status === 418 || r.status === 429) paused.set(host, Date.now() + await pauseFor(r)); if (!r.ok) { const e = new Error('HTTP ' + r.status); e.final = r.status < 500 && r.status !== 429; throw e; } return await r.json(); }
    catch (e) { if (e.final || i >= tries - 1) throw e; await new Promise((k) => setTimeout(k, 600 * 2 ** i)); }
  }
}
export const klines = (sym, q) => getJson(`${FAPI}klines?symbol=${sym}&interval=1m&${new URLSearchParams(q)}`);
export async function volAt(mkt, end) {
  const k = await klines(mkt + 'USDC', { limit: 1442, ...(end ? { endTime: end } : {}) });
  const cut = end ?? Date.now(), c = k.filter((x) => x[6] < cut).map((x) => +x[4]).slice(-1441); // 只用已收盤的 K 線
  return { v: minuteVar(c), v15: minuteVar(c, 15), closes: c };
}
export class Feed {
  constructor({ onPair, onVol, onRate, onFunding, onStatus, mkts = ['BTC', 'ETH'] }) { Object.assign(this, { onPair, onVol, onRate, onFunding, onStatus, mkts }); this.last = { a: {}, b: {} }; this.sent = {}; this.off = 0; this.ws = []; this.st = {}; this.iv = []; }
  now() { return Date.now() + this.off; }
  async start() {
    this.dead = false;
    try { const t0 = Date.now(), r = await getJson(FAPI + 'time'), t1 = Date.now(); this.off = r.serverTime - (t0 + t1) / 2; } catch { this.status('Binance', false); }
    this.conn('Binance', 'wss://fstream.binance.com/stream?streams=' + this.mkts.map((m) => m.toLowerCase() + 'usdc@bookTicker').join('/'), null, (d) => { const x = d.data; if (x?.b) this.last.a[x.s.replace('USDC', '')] = { px: (+x.b + +x.a) / 2, ts: x.T ?? x.E }; });
    this.conn('Coinbase', 'wss://ws-feed.exchange.coinbase.com', { type: 'subscribe', product_ids: this.mkts.map((m) => m + '-USD'), channels: ['ticker'] }, (d) => { if (d.type === 'ticker' && +d.best_bid) this.last.b[d.product_id.slice(0, 3)] = { px: (+d.best_bid + +d.best_ask) / 2, ts: Date.parse(d.time) }; });
    // 每 250 毫秒取價；背景分頁的計時器會被瀏覽器放慢到每分鐘一次，所以行情訊息到達時也檢查一次
    let lastAt = 0; this.sample = () => { const w = Date.now(); if (this.dead || w - lastAt < 240) return; lastAt = w; for (const m of this.mkts) this.onPair({ mkt: m, a: this.last.a[m], b: this.last.b[m], t: this.now() }); };
    this.iv.push(setInterval(this.sample, 250));
    const slow = async () => { for (const m of this.mkts) { try { const v = await volAt(m); this.onVol({ mkt: m, v: v.v, v15: v.v15, t: this.now() }); } catch (e) { this.onStatus?.(M('波動率'), false); } try { const f = await getJson(`${FAPI}premiumIndex?symbol=${m}USDC`); this.onRate?.({ mkt: m, rate: +f.lastFundingRate, next: f.nextFundingTime, t: this.now() }); } catch {} } };
    await slow(); this.iv.push(setInterval(slow, 60_000));
    const fund = async () => { for (const m of this.mkts) try { for (const f of await getJson(`${FAPI}fundingRate?symbol=${m}USDC&startTime=${Math.floor(this.now() - 9 * 3.6e6)}`)) if (+f.markPrice > 0) this.onFunding?.({ mkt: m, time: Math.round(f.fundingTime / 60_000) * 60_000, rate: +f.fundingRate, mark: +f.markPrice, t: this.now() }); } catch {} };
    this.iv.push(setInterval(fund, 60_000)); fund();
  }
  status(n, up) { if (this.st[n] !== up) { this.st[n] = up; this.onStatus?.(n, up); } }
  conn(n, url, sub, h, tries = 0) {
    if (this.dead) return; const w = new WebSocket(url); this.ws.push(w);
    w.onopen = () => { tries = 0; this.status(n, true); if (sub) w.send(JSON.stringify(sub)); };
    w.onmessage = (e) => { let d; try { d = JSON.parse(e.data); } catch { return; } h(d); this.sample?.(); };
    w.onclose = () => { this.status(n, false); this.ws = this.ws.filter((x) => x !== w); if (!this.dead) setTimeout(() => this.conn(n, url, sub, h, tries + 1), Math.min(1000 * 2 ** tries, 30_000)); };
    w.onerror = () => { try { w.close(); } catch {} };
  }
  stop() { this.dead = true; this.iv.forEach(clearInterval); this.iv = []; this.ws.forEach((w) => w.close()); }
}
