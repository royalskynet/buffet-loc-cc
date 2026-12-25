// K 線圖。使用 TradingView Lightweight Charts 5.4.0（Apache 2.0，授權與 NOTICE 在 vendor 資料夾）。
// API 依官方 v5 文件：createChart、addSeries(CandlestickSeries／HistogramSeries)、createPriceLine、attachPrimitive。
import { createChart, CandlestickSeries, HistogramSeries, CrosshairMode, LineStyle } from './vendor/lightweight-charts-5.4.0/lightweight-charts.standalone.production.mjs';
import { getJson } from './core/feed.js?v=18';
import { SPEC } from './core/params.js?v=18';
import { logicalAt, dur } from './view.js?v=18';
import { $t, live, lang } from './i18n.js?v=18';

export const TF = { '1m': 60_000, '5m': 300_000, '15m': 900_000, '1h': 3_600_000, '4h': 14_400_000, '1d': 86_400_000, '1w': 604_800_000 };
const OFF = -new Date().getTimezoneOffset() * 60; // 圖表以 UTC 顯示，統一加上本地時差；固定值可避免日光節約造成時間重複
/** 日、週 K 從 UTC 00:00 開始，不加時差；加了會讓美洲看到前一天。 */
const shift = (step) => (step < TF['1d'] ? OFF : 0);
export const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const bar = (k, off) => ({ time: k[0] / 1000 + off, open: +k[1], high: +k[2], low: +k[3], close: +k[4], vol: +k[5] });
const URLK = 'https://fapi.binance.com/fapi/v1/klines?';

/** 把等待區、觸發點與判定點畫在 K 線上。 */
export class Marks {
  constructor(owner) { this.w = owner; const r = { draw: (t) => t.useMediaCoordinateSpace((s) => this.draw(s)), drawBackground: (t) => t.useMediaCoordinateSpace((s) => this.back(s)) }; this.v = [{ zOrder: () => 'top', renderer: () => r }]; }
  attached(p) { this.req = p.requestUpdate; }
  paneViews() { return this.v; }
  autoscaleInfo() { const a = this.w.scalePx; return a.length ? { priceRange: { minValue: Math.min(...a), maxValue: Math.max(...a) } } : null; }
  x(t) { const w = this.w; if (!w.first) return null; const l = logicalAt(t, w.first, w.step), i = Math.floor(l), ts = w.chart.timeScale(), a = ts.logicalToCoordinate(i), b = ts.logicalToCoordinate(i + 1); return a === null || b === null ? null : a + (b - a) * (l - i); } // 官方函式只收整數，非整數會回 0
  back({ context: g, mediaSize: { width: W, height: H } }) {
    const o = this.w.ov, z = o?.zone; if (!z) return; const a = this.x(z.from), b = this.x(z.to), y = this.w.series.priceToCoordinate(o.stop); if (a === null || b === null || y === null) return;
    const w = Math.max(2, b - a), up = o.side > 0, c = this.w.c; g.save(); g.globalAlpha = .2; // 止損線的有利側＝會復活，另一側＝以止損價結束
    g.fillStyle = up ? c.up : c.down; g.fillRect(a, 0, w, y); g.fillStyle = up ? c.down : c.up; g.fillRect(a, y, w, H - y); g.globalAlpha = 1;
    g.strokeStyle = c.accent; g.setLineDash([4, 4]); g.beginPath(); for (const x of [a, a + w]) { g.moveTo(Math.round(x) + .5, 0); g.lineTo(Math.round(x) + .5, H); } g.stroke(); g.restore();
  }
  draw({ context: g, mediaSize: { width: W, height: H } }) {
    const { ov: o, c, series } = this.w; this.w.crowd(); if (!o) return; g.save(); g.font = '600 12px system-ui, -apple-system, sans-serif'; g.textBaseline = 'middle';
    const tag = (text, x, y, bg, fg, dir) => { const w = g.measureText(text).width + 12; let l = dir < 0 ? x - w - 9 : dir > 0 ? x + 9 : x - w / 2; l = Math.max(4, Math.min(W - w - 4, l)); y = Math.max(12, Math.min(H - 12, y)); g.fillStyle = bg; g.beginPath(); g.roundRect(l, y - 10, w, 20, 4); g.fill(); g.fillStyle = fg; g.fillText(text, l + 6, y + .5); };
    if (o.zone) { const a = this.x(o.zone.from), b = this.x(o.zone.to); if (a !== null && b !== null && b > 0 && a < W) { const free = (y) => (this.w.want ?? []).every((l) => Math.abs((series.priceToCoordinate(l.px) ?? -99) - y) > 22); if (o.zone.waiting) tag(o.zone.left > 0 ? $t('等待判定 {0}', dur(o.zone.left)) : $t('等待第一個合格價格'), (a + b) / 2, [34, 62, 90].find(free) ?? 34, c.accent, c.onAccent, 0); else if (b - a > 100) tag($t('15 分鐘等待區'), (a + b) / 2, H - 16, c.accent, c.onAccent, 0); } if (o.zone.waiting && b !== null && b < W) tag($t('判定點'), b, H - 16, c.raise, c.text, 0); }
    for (const m of o.marks) { const x = this.x(m.t), y = series.priceToCoordinate(m.px); if (x === null || y === null || x < 0 || x > W) continue; const f = m.kind === 'trig' ? c.accent : m.kind === 'ok' ? c.up : c.muted; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fillStyle = f; g.fill(); g.lineWidth = 2; g.strokeStyle = c.bg; g.stroke(); tag(m.text, x, y + (m.kind === 'trig' ? 16 : -16), c.raise, c.text, m.kind === 'trig' ? -1 : 1); }
    g.restore();
  }
}

const LOC = { 'zh-Hant': 'zh-TW', 'zh-Hans': 'zh-CN', en: 'en-GB' };
export class Chart {
  constructor(el, { onState, onBar, fallback }) {
    Object.assign(this, { el, onState, onBar, fallback, ov: null, scalePx: [], lines: {}, first: 0, off: OFF, step: TF['5m'], active: true, seq: 0 });
    this.chart = createChart(el, { autoSize: true, layout: { attributionLogo: true, fontFamily: 'system-ui, -apple-system, sans-serif', fontSize: 12 }, crosshair: { mode: CrosshairMode.Normal }, timeScale: { timeVisible: true, secondsVisible: false, rightOffset: 8, barSpacing: 8 }, rightPriceScale: { scaleMargins: { top: .14, bottom: .2 } }, localization: { locale: LOC[lang()], priceFormatter: (x) => { const d = this.src?.startsWith('BTC') ? 1 : 2; return x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); } } });
    this.vol = this.chart.addSeries(HistogramSeries, { priceScaleId: 'vol', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false }); this.chart.priceScale('vol').applyOptions({ scaleMargins: { top: .84, bottom: 0 } });
    this.series = this.chart.addSeries(CandlestickSeries, { borderVisible: false }); this.marks = this.makeMarks(); this.series.attachPrimitive(this.marks); this.theme();
    this.chart.subscribeCrosshairMove((p) => { const b = p.time ? p.seriesData.get(this.series) : null; this.hover = b ? { ...b, vol: p.seriesData.get(this.vol)?.value } : null; this.onBar(this.hover ?? this.last); });
  }
  /** 換語言：時間軸換地區寫法，價格線的字重畫。 */
  relang() { this.chart.applyOptions({ localization: { locale: LOC[lang()] } }); for (const l of Object.values(this.lines)) l.key = ''; if (this.last) this.onBar(this.hover ?? this.last); }
  makeMarks() { return new Marks(this); }
  /** 手機版（phone-chart.js）換自己的顏色與標示。 */
  colors() { return { bg: css('--surface'), raise: css('--raise'), text: css('--text'), muted: css('--muted'), line: css('--line-subtle'), up: css('--up'), down: css('--down'), accent: css('--chart-accent'), onAccent: css('--on-chart-accent'), secondary: css('--secondary') }; }
  theme() {
    const c = this.c = this.colors();
    this.chart.applyOptions({ layout: { background: { color: c.bg }, textColor: c.muted }, grid: { vertLines: { color: c.line }, horzLines: { color: c.line } }, timeScale: { borderColor: c.line }, rightPriceScale: { borderColor: c.line } });
    this.series.applyOptions({ upColor: c.up, downColor: c.down, wickUpColor: c.up, wickDownColor: c.down }); for (const l of Object.values(this.lines)) l.key = ''; if (this.want) this.setLines(this.want); if (this.bars) this.vol.setData(this.bars.map((b) => this.vbar(b)));
  }
  vbar(b) { return b.vol === undefined ? { time: b.time } : { time: b.time, value: b.vol, color: (b.close >= b.open ? this.c.up : this.c.down) + '66' }; }
  set(bars, step) { this.step = step; this.off = shift(step); const day = step >= TF['1d']; this.chart.applyOptions({ timeScale: { timeVisible: !day }, localization: { dateFormat: day ? 'yyyy-MM-dd' : "dd MMM 'yy" } }); this.bars = bars; this.framed = null; this.first = bars.length ? (bars[0].time - this.off) * 1000 : 0; this.n = bars.length; this.series.setData(bars); this.vol.setData(bars.map((b) => this.vbar(b))); this.last = bars.at(-1); this.onBar(this.last); this.offset = null; this.follow(); }
  push(b) { if (this.last && b.time < this.last.time) return; if (!this.last || b.time > this.last.time) this.n++; if (!this.first) this.first = (b.time - this.off) * 1000; this.series.update(b); this.vol.update(this.vbar(b)); if (this.bars.at(-1)?.time === b.time) this.bars[this.bars.length - 1] = b; else this.bars.push(b); this.last = b; if (!this.hover) this.onBar(b); }
  /** 即時連線送來的 K 線；中間漏了整根就重讀。 */
  live(k) { const b = bar(k, this.off); if (!this.last || this.snap) return; if (b.time > this.last.time + this.step / 1000) return void this.load(...this.arg, true); this.liveAt = Date.now(); this.push(b); if (this.stale) { this.stale = false; this.onState('ok'); } }
  /** 讀歷史 K 線，之後由即時連線更新；即時連線停了才每秒補讀。讀不到就用標了日期的歷史快照，並每 15 秒重試。 */
  async load(mkt, tf, quiet) {
    const id = ++this.seq, step = TF[tf], rows = (l) => l.map((k) => bar(k, shift(step))), q = (n) => URLK + new URLSearchParams({ symbol: SPEC[mkt].sym, interval: tf, limit: n }), swap = this.src !== mkt + tf; clearTimeout(this.timer); this.arg = [mkt, tf];
    if (swap) { this.src = mkt + tf; this.last = null; this.hover = null; this.snap = false; this.set([], step); } if (!quiet || swap) this.onState('loading');
    let done = false; const spare = async () => { if (done || id !== this.seq || this.last) return; const s = await this.fallback?.(mkt, tf); if (done || id !== this.seq || this.last || !s) return; this.snap = true; this.set(rows(s), step); this.onState('snap'); }, slow = setTimeout(spare, 4000);
    try { const k = await getJson(q(500), {}, 2); if (id !== this.seq) return; if (!Array.isArray(k) || !k.length) throw new Error($t('沒有資料')); done = true; this.snap = false; this.set(rows(k), step); this.chart.timeScale().scrollToRealTime(); this.onState('ok'); }
    catch (e) { await spare(); if (id !== this.seq) return; this.onState(this.snap ? 'snap' : this.last ? 'stale' : 'error'); this.timer = setTimeout(() => this.load(mkt, tf, true), 15_000); return; } finally { clearTimeout(slow); }
    this.liveAt = Date.now(); this.stale = false; let bad = 0; const loop = async () => {
      if (id !== this.seq) return; if (this.active && !document.hidden && Date.now() - this.liveAt > 5000) try { const k = rows(await getJson(q(2), {}, 1)); if (id !== this.seq) return; if (k[0].time > this.last.time) return this.load(mkt, tf, true); k.forEach((b) => this.push(b)); if (this.stale) { this.stale = false; this.onState('ok'); } bad = 0; } catch { if (id === this.seq && ++bad === 3) { this.stale = true; this.onState('stale'); } } else bad = 0;
      this.timer = setTimeout(loop, Math.min(1000 * 2 ** bad, 15_000)); }; this.timer = setTimeout(loop, 1000);
  }
  /** 示範用的編製價格；停止即時更新。 */
  demo(bars) { ++this.seq; clearTimeout(this.timer); this.src = null; this.hover = null; this.snap = false; this.set(bars, TF['1m']); this.onState('ok'); }
  /** lines：[{ id, px, title, color, dash }]，只在變動時更新。 */
  setLines(list) {
    this.want = list; this.tight = this.near(); const seen = new Set();
    for (const l of list) { seen.add(l.id); const key = JSON.stringify(l) + (l.id === 'pre' && this.tight), cur = this.lines[l.id]; if (cur?.key === key) continue; const opt = { price: l.px, title: l.id === 'pre' && this.tight ? '' : l.title, color: this.c[l.color], lineWidth: 1, lineStyle: l.dash ? LineStyle.Dashed : LineStyle.Solid, axisLabelVisible: !(l.id === 'pre' && this.tight), axisLabelTextColor: css('--on-label') }; if (cur) { cur.api.applyOptions(opt); cur.key = key; } else this.lines[l.id] = { key, api: this.series.createPriceLine(opt) }; }
    for (const id of Object.keys(this.lines)) if (!seen.has(id)) { this.series.removePriceLine(this.lines[id].api); delete this.lines[id]; }
  }
  /** 新單止損離生效中的止損太近時，只留虛線。每次重畫都檢查，所以拖動滑桿、縮放與拉價格軸都會更新；改設定要等這次畫完。 */
  near() { const y = (k) => { const l = this.want?.find((x) => x.id === k); return l ? this.series.priceToCoordinate(l.px) : null; }, a = y('stop'), b = y('pre'); return a !== null && b !== null && Math.abs(a - b) < 22; }
  crowd() { if (this.near() !== !!this.tight) requestAnimationFrame(() => this.setLines(this.want)); }
  overlay(ov, lines) { this.ov = ov; this.scalePx = lines.filter((l) => !l.loose).map((l) => l.px); this.setLines(lines); this.follow(); this.marks.req?.(); }
  /** 小圖上方有提示條時，把價格往下推，避免蓋住觸發與判定標籤。 */
  pad(on) { const top = on && this.el.clientHeight < 300 ? .36 : .14; if (top !== this.top) { this.top = top; this.chart.priceScale('right').applyOptions({ scaleMargins: { top, bottom: .2 } }); } }
  /** 圖寬放得下幾根，用來決定要不要把較早的回放一起框進來。 */
  room() { return Math.min(300, Math.floor(this.el.clientWidth / 2.8)); }
  barsAgo(t) { return this.last ? ((this.last.time - this.off) * 1000 - t) / this.step : Infinity; }
  /** 把時間範圍框進畫面；同一個 key 只做一次，不跟使用者搶捲動。to 省略代表到最新。 */
  frame(key, from, to) { if (!this.last || this.framed === key) return; this.framed = key; const end = this.n - 1; let a = logicalAt(from, this.first, this.step), b = to ? logicalAt(to, this.first, this.step) : end + 8; if (!to) a = Math.min(a, b - this.el.clientWidth / 8); else if (b - a < 60) { const m = (60 - (b - a)) / 2; a -= m; b += m; } this.chart.timeScale().setVisibleLogicalRange({ from: a, to: b }); }
  /** 等待中時右側留白到判定點，讓整個等待區看得到。 */
  follow() { const z = this.ov?.zone, need = z?.waiting && this.last ? Math.ceil((z.to - ((this.last.time - this.off) * 1000)) / this.step) + 3 : 0, r = Math.max(8, Math.min(need, 20)), k = `${r > 8 ? this.ov.id : ''}`; if (this.offset === k) return; this.offset = k; this.chart.timeScale().applyOptions({ rightOffset: r }); }
}
