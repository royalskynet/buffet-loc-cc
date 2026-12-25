// 公開行情：Binance 永續（主來源，用各市場的 sym）+ Coinbase USD 現貨（BTC、ETH 第二來源）+ Bybit 永續（其餘市場第二來源）。只讀，不需金鑰。
import { M } from './msg.js?v=18';
import { P, SPEC } from './params.js?v=18';
import { minuteVar } from './pricing.js?v=18';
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
  const k = await klines(SPEC[mkt].sym, { limit: 1442, ...(end ? { endTime: end } : {}) });
  const cut = end ?? Date.now(), c = k.filter((x) => x[6] < cut).map((x) => +x[4]).slice(-1441); // 只用已收盤的 K 線
  return { v: minuteVar(c), v15: minuteVar(c, 15), closes: c };
}
/** 冷門市場的報價常 3 到 9 秒才變一次，但連線正常時舊報價仍有效。connTs 是同一條連線最近一則行情訊息的交易所時間。只用在 cover: false 的市場；引擎的 3 秒規則不改。 */
export const liveTs = (quoteTs, connTs) => (connTs - quoteTs <= 20_000 ? Math.max(quoteTs, connTs) : quoteTs);
/** 把 Bybit orderbook.1 的訊息併進上一筆簿，回 { m, bid?, ask?, ts }；delta 可能只含一邊或量為 0，缺的那邊沿用上一筆，被清掉的那邊不帶欄位。 */
export function bybitBook(prev, msg) {
  const sym = msg?.data?.s; if (!sym) return null;
  const m = sym.replace(/(USDT|USDC)$/, '');
  let bid = prev?.bid ?? null, ask = prev?.ask ?? null;
  for (const [p, q] of msg.data.b ?? []) { const x = +p, y = +q; if (y > 0) bid = x; else if (bid === x) bid = null; }
  for (const [p, q] of msg.data.a ?? []) { const x = +p, y = +q; if (y > 0) ask = x; else if (ask === x) ask = null; }
  const r = { m, ts: msg.ts };
  if (bid !== null) r.bid = bid; if (ask !== null) r.ask = ask;
  return r;
}
export class Feed {
  constructor({ onPair, onVol, onRate, onFunding, onStatus, mkts = P.MARKETS }) { Object.assign(this, { onPair, onVol, onRate, onFunding, onStatus, mkts }); this.last = { a: {}, b: {} }; this.sent = {}; this.off = 0; this.ws = []; this.st = {}; this.iv = []; this.bb = {}; this.heard = { a: 0, b: 0 }; }
  now() { return Date.now() + this.off; }
  /** 送進引擎的報價：冷門市場以同一條連線最近一則訊息的時間為準（見 liveTs）；連線一斷，時間停住，引擎照樣 3 秒停單。 */
  quote(k, m) { const q = this.last[k][m]; return q && !SPEC[m].cover ? { px: q.px, ts: liveTs(q.ts, this.heard[k]) } : q; }
  async start() {
    this.dead = false;
    try { const t0 = Date.now(), r = await getJson(FAPI + 'time'), t1 = Date.now(); this.off = r.serverTime - (t0 + t1) / 2; } catch { this.status('Binance', false); }
    const bySym = {}; for (const m of this.mkts) bySym[SPEC[m].sym] = m;
    this.conn('Binance', 'wss://fstream.binance.com/stream?streams=' + this.mkts.map((m) => SPEC[m].sym.toLowerCase() + '@bookTicker').join('/'), null, (d) => { const x = d.data, m = bySym[x?.s]; if (m) this.heard.a = Math.max(this.heard.a, x.E ?? x.T); if (m && x?.b) this.last.a[m] = { px: (+x.b + +x.a) / 2, ts: x.T ?? x.E }; });
    const cb = this.mkts.filter((m) => SPEC[m].b === 'coinbase');
    this.conn('Coinbase', 'wss://ws-feed.exchange.coinbase.com', { type: 'subscribe', product_ids: cb.map((m) => m + '-USD'), channels: ['ticker'] }, (d) => { if (d.type === 'ticker' && +d.best_bid) this.last.b[d.product_id.slice(0, 3)] = { px: (+d.best_bid + +d.best_ask) / 2, ts: Date.parse(d.time) }; });
    const by = this.mkts.filter((m) => SPEC[m].b === 'bybit');
    this.conn('Bybit', 'wss://stream.bybit.com/v5/public/linear', { op: 'subscribe', args: by.map((m) => 'orderbook.1.' + SPEC[m].sym) }, (d) => {
      const sym = d.data?.s; if (!sym) return; this.heard.b = Math.max(this.heard.b, d.ts); const prev = this.bb[sym] ?? {}, r = bybitBook(prev, d); if (!r) return;
      const book = this.bb[sym] = { ...prev, ...r };
      if ((d.data.b ?? []).length && r.bid === undefined) delete book.bid; // 這則訊息更新了買邊，結果沒有買價 → 買邊清空
      if ((d.data.a ?? []).length && r.ask === undefined) delete book.ask;
      if (book.bid !== undefined && book.ask !== undefined) this.last.b[r.m] = { px: (+book.bid + +book.ask) / 2, ts: r.ts };
    }, 0, '{"op":"ping"}');
    // 每 250 毫秒取價；背景分頁的計時器會被瀏覽器放慢到每分鐘一次，所以行情訊息到達時也檢查一次
    let lastAt = 0; this.sample = () => { const w = Date.now(); if (this.dead || w - lastAt < 240) return; lastAt = w; for (const m of this.mkts) this.onPair({ mkt: m, a: this.quote('a', m), b: this.quote('b', m), t: this.now() }); };
    this.iv.push(setInterval(this.sample, 250));
    const slow = async () => { for (const m of this.mkts) { if (SPEC[m].cover) { try { const v = await volAt(m); this.onVol({ mkt: m, v: v.v, v15: v.v15, t: this.now() }); } catch (e) { this.onStatus?.(M('波動率'), false); } } try { const f = await getJson(`${FAPI}premiumIndex?symbol=${SPEC[m].sym}`); this.onRate?.({ mkt: m, rate: +f.lastFundingRate, next: f.nextFundingTime, t: this.now() }); } catch {} } };
    await slow(); this.iv.push(setInterval(slow, 60_000));
    const fund = async () => { for (const m of this.mkts) try { for (const f of await getJson(`${FAPI}fundingRate?symbol=${SPEC[m].sym}&startTime=${Math.floor(this.now() - 9 * 3.6e6)}`)) if (+f.markPrice > 0) this.onFunding?.({ mkt: m, time: Math.round(f.fundingTime / 60_000) * 60_000, rate: +f.fundingRate, mark: +f.markPrice, t: this.now() }); } catch {} };
    this.iv.push(setInterval(fund, 60_000)); fund();
  }
  status(n, up) { if (this.st[n] !== up) { this.st[n] = up; this.onStatus?.(n, up); } }
  conn(n, url, sub, h, tries = 0, ping = null) {
    if (this.dead) return; const w = new WebSocket(url); this.ws.push(w);
    w.onopen = () => { tries = 0; this.status(n, true); if (sub) w.send(JSON.stringify(sub)); if (ping) w._ping = setInterval(() => { try { w.send(ping); } catch {} }, 20_000); };
    w.onmessage = (e) => { let d; try { d = JSON.parse(e.data); } catch { return; } h(d); this.sample?.(); };
    w.onclose = () => { if (w._ping) { clearInterval(w._ping); w._ping = null; } this.status(n, false); this.ws = this.ws.filter((x) => x !== w); if (!this.dead) setTimeout(() => this.conn(n, url, sub, h, tries + 1, ping), Math.min(1000 * 2 ** tries, 30_000)); };
    w.onerror = () => { try { w.close(); } catch {} };
  }
  stop() { this.dead = true; this.iv.forEach(clearInterval); this.iv = []; this.ws.forEach((w) => w.close()); }
}