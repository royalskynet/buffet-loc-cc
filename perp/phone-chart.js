// 手機版 K 線：沿用 chart.js 的資料流程，換成定案稿的顏色、標示、指標與三種大小（一般、全螢幕、下單時的小圖）。
import { LineSeries, LineStyle } from './vendor/lightweight-charts-5.4.0/lightweight-charts.standalone.production.mjs';
import { Chart, Marks, css } from './chart.js?v=12';
import { P } from './core/params.js?v=12';
import { sma, boll } from './indicators.js?v=12';
import { $t, tr, M } from './i18n.js?v=12';
export const FONT = '-apple-system, BlinkMacSystemFont, "PingFang TC", "Noto Sans TC", sans-serif', KIND = { 觸發: M('碰到'), '判定：復活': M('復活'), '判定：未復活': M('沒復活'), 再碰止損: M('再碰') };
export const num = (x) => { const d = x > 9999 ? 1 : 2; return x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); };

export class PhoneMarks extends Marks {
  constructor(w) { super(w); this.axis = []; const v = (z, k) => { const r = { draw: (t) => t.useMediaCoordinateSpace((s) => this[k](s)) }; return { zOrder: () => z, renderer: () => r }; }; this.v = [v('bottom', 'back'), v('top', 'draw')]; } // 色塊在 K 線下面，標記在上面
  priceAxisViews() { return this.axis; }
  /** 右側價格標籤；超出畫面的線貼在上下緣。 */
  updateAllViews() {
    const w = this.w, H = w.paneH(); this.axis = w.tags.map((l) => { const y = w.series.priceToCoordinate(l.px), c = w.look(l.color); return { coordinate: () => (y === null ? -99 : Math.max(12, Math.min(H - 12, y))), text: () => num(l.px), textColor: () => c.fg, backColor: () => c.bg, visible: () => y !== null, tickVisible: () => false }; });
    // 最新價：內建標籤的字色對比不夠，自己畫；離止損標籤太近時讓開，不蓋住止損價
    const b = w.last; if (!b) return; let y = w.series.priceToCoordinate(b.close); if (y === null) return;
    for (const l of w.tags) { const q = w.series.priceToCoordinate(l.px); if (q !== null && Math.abs(q - y) < 21) y = y > q ? q + 21 : q - 21; }
    this.axis.push({ coordinate: () => y, text: () => num(b.close), textColor: () => w.c.onSide, backColor: () => (b.close >= b.open ? w.c.up : w.c.down), visible: () => true, tickVisible: () => false });
  }
  autoscaleInfo() { const w = this.w, a = [...w.scalePx], v = w.view(); if (w.ind.bb && w.mode !== 'strip' && v) for (const x of w.band.slice(v[0], v[1] + 1)) if (x) a.push(x[0], x[2]); return a.length ? { priceRange: { minValue: Math.min(...a), maxValue: Math.max(...a) } } : null; }
  back({ context: g, mediaSize: { width: W, height: H } }) {
    const w = this.w, c = w.c, z = w.ov?.zone, ts = w.chart.timeScale(), v = w.view(); g.save();
    if (z && w.mode !== 'strip') { const a = this.x(z.from), b = this.x(z.to); if (a !== null && b !== null) { g.globalAlpha = .75; g.fillStyle = c.accentBg; g.fillRect(a, 0, b - a, H); g.globalAlpha = 1; g.strokeStyle = c.accentLine; for (const [x, d] of [[a, []], [b, [3, 3]]]) { g.setLineDash(d); g.beginPath(); g.moveTo(Math.round(x) + .5, 0); g.lineTo(Math.round(x) + .5, H); g.stroke(); } g.setLineDash([]); } }
    if (w.ind.bb && w.mode !== 'strip' && v) { const q = []; for (let i = v[0]; i <= v[1]; i++) { const x = w.band[i], X = ts.logicalToCoordinate(i); if (x && X !== null) q.push([X, w.series.priceToCoordinate(x[0]), w.series.priceToCoordinate(x[2])]); }
      const line = (k) => q.forEach((p, i) => (i ? g.lineTo(p[0], p[k]) : g.moveTo(p[0], p[k]))); g.strokeStyle = c.bb; g.lineWidth = 1.3; for (const k of [1, 2]) { g.beginPath(); line(k); g.stroke(); } if (q.length) { g.globalAlpha = .1; g.fillStyle = c.bb; g.beginPath(); line(1); for (const p of q.reverse()) g.lineTo(p[0], p[2]); g.fill(); } }
    g.restore();
  }
  draw({ context: g, mediaSize: { width: W, height: H } }) {
    const w = this.w, { ov: o, c, series, bars } = w, Y = (p) => series.priceToCoordinate(p), v = w.view(); g.save(); g.textBaseline = 'middle';
    const txt = (s, x, y, col, al = 'left', bold) => { g.font = `${bold ? 600 : 400} 12px ${FONT}`; const n = g.measureText(s).width, l = al === 'center' ? x - n / 2 : al === 'right' ? x - n : x, L = Math.max(4, Math.min(W - n - 4, l)); g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = c.bg; g.strokeText(s, L, y); g.fillStyle = col; g.fillText(s, L, y); };
    const dot = (x, y, f, r = 5) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = f; g.fill(); g.lineWidth = 2; g.strokeStyle = c.bg; g.stroke(); };
    if (w.mode !== 'strip' && !o && v && v[1] > v[0]) { let hi = v[0], lo = v[0]; for (let i = v[0]; i <= v[1]; i++) { if (bars[i].high > bars[hi].high) hi = i; if (bars[i].low < bars[lo].low) lo = i; } for (const [i, p, u] of [[hi, bars[hi].high, -3], [lo, bars[lo].low, 3]]) { const x = w.chart.timeScale().logicalToCoordinate(i), y = Y(p) + u, e = x > W * .6 ? -1 : 1; g.strokeStyle = c.muted; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 16 * e, y); g.stroke(); txt(num(p), x + 20 * e, y, c.secondary, e < 0 ? 'right' : 'left'); } }
    for (const l of w.tags) { const y0 = Y(l.px); if (y0 === null) continue; const out = y0 > H - 13 ? 1 : y0 < 16 ? -1 : 0, y = out > 0 ? H - 12 : out < 0 ? 14 : y0, k = w.look(l.color), s = l.title + (out ? (out > 0 ? ' ↓' : ' ↑') : ''); g.font = `600 12px ${FONT}`; const n = g.measureText(s).width + 12;
      if (!out) { g.strokeStyle = k.fg; g.lineWidth = 1; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(0, Math.round(y) + .5); g.lineTo(W, Math.round(y) + .5); g.stroke(); g.setLineDash([]); }
      const x = y < w.legendH() ? W - n - 6 : 10; g.fillStyle = k.bg; g.beginPath(); g.roundRect(x, y - 10, n, 20, 5); g.fill(); g.fillStyle = k.fg; g.fillText(s, x + 6, y + .5); }
    if (o && w.mode !== 'strip') {
      const z = o.zone, a = z && this.x(z.from), b = z && this.x(z.to); if (z && a !== null && b !== null && b > 0 && a < W && b - a > 78) txt($t('等待 15 分鐘'), (a + b) / 2, H - 12, c.accentText, 'center');
      if (z?.waiting && b !== null && w.last) { const x = Math.min(this.x(w.liveT()) ?? 0, b - 4), y = Y(w.cur ?? w.last.close), s = Y(o.stop), dn = o.side > 0 ? -1 : 1; if (y !== null && s !== null) for (const [k, dy, col, ok] of [[$t('復活'), dn * 41, c.accentText, 1], [$t('結束'), -dn * 41, c.muted]]) { const e = Math.max(20, Math.min(H - 26, s + dy)); g.strokeStyle = col; g.lineWidth = 1.5; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo((x + b) / 2, y, b, e); g.stroke(); g.setLineDash([]); dot(b, e, col, 4); txt(k, b + 8, e, ok ? c.accentText : c.secondary, 'left', true); } }
      const put = [], hit = (r) => put.some((q) => r[0] < q[2] && q[0] < r[2] && r[1] < q[3] && q[1] < r[3]), pts = o.marks.map((m) => ({ m, x: this.x(m.t), y: Y(m.px) })).filter(({ x, y }) => x !== null && y !== null && x >= 0 && x <= W);
      for (const { m, x, y } of pts) { const ok = m.kind === 'ok'; put.push([x - 6, y - 6, x + 6, y + 6]); dot(x, y, ok ? c.accent : m.text === '出場' || m.text === '放棄' || m.kind === 'end' && m.text !== '再碰止損' ? c.muted : c.down, ok ? 5.5 : 5); }
      // 標籤依序找不碰到圓點與其他標籤的位置
      if (!z?.waiting) for (const { m, x, y } of pts) { const ok = m.kind === 'ok', again = m.text === '再碰止損', s = tr(KIND[m.text] ?? m.text), up = ok ? o.side > 0 : !again; g.font = `600 12px ${FONT}`; const n = g.measureText(s).width, box = ([X, dy]) => { const l = Math.max(4, Math.min(W - n - 4, X)); return [l, y + dy - 8, l + n, y + dy + 8]; }, spots = (up ? [-15, 17, -32, 34, -49, 51] : [17, -15, 34, -32, 51, -49]).flatMap((dy) => [[ok ? x + 9 : x - n / 2, dy], [x - n - 9, dy], [x + 9, dy]]), at = spots.find((q) => { const r = box(q); return !hit(r) && r[1] > w.legendH() && r[3] < H; }) ?? spots[0], r = box(at); put.push(r); txt(s, r[0], y + at[1], ok ? c.accentText : again || m.kind === 'trig' ? c.down : c.secondary, 'left', true); }
    }
    g.restore();
  }
}

export class PhoneChart extends Chart {
  constructor(el, o) {
    super(el, o); this.tags = []; this.band = []; this.mode = 'normal'; this.legend = 1; this.ind = o.ind; const ln = { lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, autoscaleInfoProvider: () => null }; this.ma = [this.chart.addSeries(LineSeries, ln), this.chart.addSeries(LineSeries, ln)];
    this.chart.applyOptions({ layout: { attributionLogo: false, fontFamily: FONT, fontSize: 12 } }); this.series.applyOptions({ lastValueVisible: false, priceLineStyle: LineStyle.Dotted, priceFormat: { type: 'price', precision: 2, minMove: .01 } }); this.theme(); this.setInd(o.ind);
  }
  makeMarks() { this.tags = []; this.band = []; this.ind = {}; this.mode = 'normal'; return new PhoneMarks(this); }
  colors() { const c = {}; for (const [k, n] of Object.entries({ bg: 'bg', raise: 'raise', text: 'text', muted: 'muted', line: 'grid', up: 'up', down: 'down', downBg: 'down-bg', accent: 'accent', accentText: 'accent-text', accentBg: 'accent-bg', accentLine: 'accent-line', secondary: 'secondary', ma1: 'ma1', ma2: 'ma2', bb: 'bb', onSide: 'on-side' })) c[k] = css('--' + n); return c; }
  theme() { super.theme(); this.ma?.forEach((s, i) => s.applyOptions({ color: this.c['ma' + (i + 1)] })); this.marks.req?.(); }
  look(k) { const c = this.c; return k === 'accent' ? { fg: c.accentText, bg: c.accentBg } : k === 'down' ? { fg: c.down, bg: c.downBg } : k === 'up' ? { fg: c.up, bg: c.raise } : { fg: c.secondary, bg: c.raise }; }
  paneH() { return this.el.clientHeight - (this.mode === 'strip' ? 0 : 26); }
  legendH() { return this.mode === 'strip' ? 0 : 8 + 17 * this.legend; }
  liveT() { return Math.min(Date.now(), (this.first ?? 0) + (this.n - .5) * this.step); }
  /** 畫面上看得到的 K 線索引範圍。 */
  view() { const r = this.chart.timeScale().getVisibleLogicalRange(); if (!r || !this.bars?.length) return null; const a = Math.max(0, Math.ceil(r.from)), b = Math.min(this.bars.length - 1, Math.floor(r.to)); return a <= b ? [a, b] : null; }
  setInd(ind) { this.ind = ind; this.calc(); this.vol.applyOptions({ visible: !!ind.vol && this.mode !== 'strip' }); this.ma.forEach((s) => s.applyOptions({ visible: !!ind.ma && this.mode !== 'strip' })); this.margins(); }
  calc() { const b = this.bars ?? [], { fast, slow, len, mult } = this.ind; if (!this.ma || !fast) return; [fast, slow].forEach((n, k) => this.ma[k].setData(b.map((x, i) => ({ time: x.time, value: sma(b, n, i) })).filter((x) => x.value !== null))); this.band = b.map((x, i) => boll(b, len, mult, i)); this.marks.req?.(); }
  set(bars, step) { super.set(bars, step); this.fitted = null; this.calc(); }
  push(b) { super.push(b); const l = this.bars, i = l.length - 1; if (!this.ma || !this.ind.fast) return; [this.ind.fast, this.ind.slow].forEach((n, k) => { const v = sma(l, n, i); if (v !== null) this.ma[k].update({ time: b.time, value: v }); }); this.band[i] = boll(l, this.ind.len, this.ind.mult, i); }
  /** 圖例要的指標數值；游標在某根 K 線上時用那一根。 */
  values() { const b = this.bars ?? [], i = this.hover ? b.findIndex((x) => x.time === this.hover.time) : b.length - 1; return i < 0 ? {} : { ma: [sma(b, this.ind.fast, i), sma(b, this.ind.slow, i)], bb: boll(b, this.ind.len, this.ind.mult, i) }; }
  setMode(m, legend) { if (this.mode === m && this.legend === legend) return this.margins(); const change = this.mode !== m; this.mode = m; this.legend = legend; if (change) { this.chart.applyOptions({ timeScale: { visible: m !== 'strip' }, handleScroll: m !== 'strip', handleScale: m !== 'strip' }); this.setInd(this.ind); this.fitted = null; } this.margins(); }
  margins() { const H = this.paneH(); if (H < 40) return; const vol = this.ind.vol && this.mode !== 'strip', vh = vol ? Math.min(64, H * .15) : 0, top = Math.min(.4, (this.mode === 'strip' ? 20 : this.legendH() + 14) / H), bottom = Math.min(.4, (vh + (this.mode === 'strip' ? 36 : this.ov ? 26 : 14)) / H), k = `${top.toFixed(3)}|${bottom.toFixed(3)}|${vh}`; if (k === this.mk) return; this.mk = k; this.chart.priceScale('right').applyOptions({ scaleMargins: { top, bottom } }); this.chart.priceScale('vol').applyOptions({ scaleMargins: { top: 1 - Math.max(vh, 1) / H, bottom: 0 } }); }
  setLines(l) { this.want = l; }
  follow() {}
  overlay(ov, lines, cur) { this.ov = ov; this.cur = cur; this.tags = lines; this.scalePx = lines.filter((l) => !l.loose).map((l) => l.px); this.margins(); this.marks.req?.(); }
  /** 預設顯示最近 56 根；有判定過程時把整段框進來。同一個 key 只做一次，不跟使用者搶捲動。 */
  fit(key, from, to, gap = 4) {
    const W = this.el.clientWidth - 62; if (!this.last || W < 100) return; key += `|${this.src}|${W}|${this.mode}`; if (this.fitted === key) return; this.fitted = key; const ts = this.chart.timeScale(); let end = this.n - 1 + gap, a = end - (this.mode === 'full' ? 62 : 56) - 4; if (to) end = Math.min(end, (to - this.first) / this.step + 12);
    if (from) a = Math.max(Math.min((from - this.first) / this.step - 12, end - 60), end - 260); ts.applyOptions({ rightOffset: gap, barSpacing: W / (end - a) }); ts.setVisibleLogicalRange({ from: a, to: end });
  }
}
