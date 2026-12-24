// 桌面版 K 線：沿用 phone-chart.js 的指標與價格標籤，加上「岔路」示意與判定過程的標示。
import { PhoneChart, PhoneMarks, FONT, num } from './phone-chart.js?v=11';
import { css } from './chart.js?v=11';
import { $t, tr } from './i18n.js?v=11';
const hm = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
/** 岔路最寬多少；圖太矮、收起或全螢幕時不畫，K 線用滿寬度。 */
export const forkWidth = (x1, h, on) => (!on || h < 280 ? 0 : Math.min(372, x1 * .4));
/** 岔路實際能用的寬度。只畫在最後一根 K 線右邊的空白，空白不夠（使用者往回看）就不畫，所以不會蓋到 K 線。 */
export const forkRoom = (x1, now, want) => { const r = Math.min(want, x1 - now); return want && r >= Math.min(200, want * .85) ? r : 0; };

const pen = (g, c, W) => {
  const text = (s, x, y, { c: col = c.text, a = 'left', w = 400, z = 12, halo } = {}) => { g.font = `${w} ${z}px ${FONT}`; const n = g.measureText(s).width; let l = a === 'end' ? x - n : a === 'middle' ? x - n / 2 : x; l = Math.max(4, Math.min(W - n - 4, l)); if (halo) { g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = c.bg; g.strokeText(s, l, y); } g.fillStyle = col; g.fillText(s, l, y); return n; };
  const dot = (x, y, r, fill, ring) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = fill; g.fill(); if (ring) { g.lineWidth = 2; g.strokeStyle = ring; g.stroke(); } };
  const path = (f, col, w, dash = []) => { g.beginPath(); f(); g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.setLineDash(dash); g.stroke(); g.setLineDash([]); };
  return { text, dot, path };
};

class DeskMarks extends PhoneMarks {
  now() { const w = this.w, ts = w.chart.timeScale(), x = w.n ? ts.logicalToCoordinate(w.n - 1) : null; return x === null ? null : x + ts.options().barSpacing / 2; }
  /** 這一刻要不要畫岔路，以及從哪裡畫到哪裡。 */
  room(W, H) { const w = this.w, x = this.now(), z = w.fork && !w.ov?.zone && x !== null ? forkRoom(W, x, forkWidth(W, H, true)) : 0; return z ? { x0: x, x1: x + z, z } : null; }
  back(s) {
    const w = this.w, z = w.ov?.zone; super.back(s); if (!z?.waiting) return;
    const { context: g, mediaSize: { width: W, height: H } } = s, b = this.x(z.to), y = w.series.priceToCoordinate(w.ov.stop); if (b === null || y === null || b > W) return;
    const up = w.ov.side > 0; g.save(); g.fillStyle = up ? w.c.accentBg : w.c.raise; g.fillRect(b, 0, W - b, y); g.fillStyle = up ? w.c.raise : w.c.accentBg; g.fillRect(b, y, W - b, H - y); g.fillStyle = w.c.accent; g.fillRect(Math.round(b) - 1, 0, 2, H); g.restore();
  }
  draw(s) {
    const w = this.w, ov = w.ov; w.ov = ov?.zone || ov?.marks.length ? { ...ov, zone: null, marks: [] } : ov; super.draw(s); w.ov = ov; // 只借用價格線；標示由下面畫
    const g = s.context, { width: W, height: H } = s.mediaSize; g.save(); g.textBaseline = 'alphabetic'; if (ov?.zone || ov?.marks.length) this.event(g, W, H); else this.drawFork(g, W, H); g.restore();
  }
  drawFork(g, W, H) {
    const w = this.w, f = w.fork, k = this.room(W, H); if (!k || !w.last) return; const c = w.c, Y = (p) => w.series.priceToCoordinate(p), { text: T, dot: C, path: L } = pen(g, c, W), s = f.side, up = s > 0;
    const { x0, x1, z } = k, y0 = Y(w.last.close), ys = Y(f.stop); if (y0 === null || ys === null || ys < 30 || ys > H - 12 || s * (ys - y0) < 8) return; // 止損不在畫面內或已經越過時不畫
    const xs = x0 + z * .27, xj = x0 + z * .6, xe = x1 - 10, yb = (y0 + ys) / 2 + s * 2, d = s * 28, far = up ? 22 : H - 12;
    g.globalAlpha = f.cover ? 1 : .55; g.fillStyle = c.accentBg; g.fillRect(xs, 0, xj - xs, H); g.globalAlpha = 1;
    L(() => { g.moveTo(x0, y0); g.bezierCurveTo(x0 + (xs - x0) * .4, y0, xs - (xs - x0) * .4, ys - s * 4, xs, ys); }, c.text, 2, [2, 5]);
    g.globalAlpha = f.cover ? 1 : .6; L(() => { g.moveTo(xs, ys); g.bezierCurveTo(xs + 14, ys + s * 30, xj - 36, ys + s * 20, xj, ys); g.bezierCurveTo(xj + 36, ys - s * 20, xj + 24, yb, xe, yb); }, c.accent, 2.5);
    L(() => { g.moveTo(xj, ys); g.bezierCurveTo(xj + 14, ys + s * 24, xj + 24, ys + d, xe, ys + d); }, c.secondary, 2, [6, 5]); g.globalAlpha = 1;
    C(x0, y0, 4, c.text); C(xs, ys, 5.5, c.text); C(xj, ys, 5.5, c.bg, c.accent);
    T($t('示意路徑，不是預測'), xe, (z > 330) === up ? 22 : H - 12, { c: c.muted, a: 'end', halo: 1 }); T($t('等 15 分鐘'), (xs + xj) / 2, far, { c: c.accentText, w: 600, a: 'middle', z: 13 });
    let l1 = yb + (up ? -28 : 22); for (const v of [...f.avoid, w.last.close].sort((m, n) => s * (m - n))) { const y = Y(v); if (y > l1 - 20 && y < l1 + 24) l1 = up ? y - 26 : y + 20; } l1 = up ? Math.max(l1, 40) : Math.min(l1, H - 46);
    T(up ? $t('漲回 {0} 之上', f.text) : $t('跌回 {0} 之下', f.text), xe, l1, { w: 600, a: 'end', z: 13, halo: 1 }); T($t('倉位還你'), xe, l1 + 17, { c: c.accentText, w: 600, a: 'end', z: 13, halo: 1 });
    T(up ? $t('沒漲回，以止損價結束') : $t('沒跌回，以止損價結束'), xe, ys + d + (up ? 18 : -9), { a: 'end', halo: 1 });
    T(up ? $t('跌到這裡碰止損') : $t('漲到這裡碰止損'), xs - 11, ys + (up ? 20 : -24), { w: 600, a: 'end', halo: 1 }); T(f.cover ? $t('一般止損在此出場') : $t('到此出場'), xs - 11, ys + (up ? 36 : -9), { c: c.secondary, a: 'end', halo: 1 });
  }
  event(g, W, H) {
    const w = this.w, o = w.ov, c = w.c, z = o.zone, Y = (p) => w.series.priceToCoordinate(p), { text: T, dot: C } = pen(g, c, W), ys = Y(o.stop), a = z && this.x(z.from), b = z && this.x(z.to); if (ys === null) return;
    if (z && a !== null && b !== null && b - a > 74 && !z.waiting) T($t('等 15 分鐘'), (a + b) / 2, H - 10, { c: c.accentText, w: 600, a: 'middle' });
    if (z?.waiting && a !== null && b !== null) {
      const up = o.side > 0, m = (b + W) / 2, q = { w: 600, a: 'middle', z: 13 }, two = (y, l1, l2, col) => { T(l1, m, y, q); T(l2, m, y + 18, { ...q, c: col }); }, win = up ? Math.max(ys - 60, 36) : Math.min(ys + 48, H - 48), lose = up ? Math.min(ys + 48, H - 48) : Math.max(ys - 60, 36);
      if (W - b > 90) { two(win, up ? $t('高於止損價') : $t('低於止損價'), $t('倉位還你'), c.accentText); two(lose, up ? $t('等於或低於') : $t('等於或高於'), $t('以止損價結束'), c.secondary); }
      C(a, ys, 6, c.bg, c.text); T($t('{0} 碰到止損', hm(z.from)), a - 9, H - 10, { w: 600, a: 'end', halo: 1 }); if (b < W + 40) T($t('{0} 判定', hm(z.to)), b - 8, H - 10, { w: 600, a: 'end' }); return;
    }
    const put = [], hit = (r) => put.some((p) => r[0] < p[2] && p[0] < r[2] && r[1] < p[3] && p[1] < r[3]), pts = o.marks.map((m) => ({ m, x: this.x(m.t), y: Y(m.px) })).filter(({ x, y }) => x !== null && y !== null && x >= 0 && x <= W);
    for (const { m, x, y } of pts) { put.push([x - 7, y - 7, x + 7, y + 7]); C(x, y, m.kind === 'ok' ? 6 : 5.5, m.kind === 'ok' ? c.accent : m.kind === 'trig' || m.text === '再碰止損' || m.text === '止損出場' ? c.down : c.muted, c.bg); }
    for (const { m, x, y } of pts) { // 標籤帶底色，並避開圓點與其他標籤
      const ok = m.kind === 'ok', name = { 觸發: $t('碰到止損'), '判定：復活': $t('復活，判定價 {0}', num(m.px)), '判定：未復活': $t('沒復活，以止損價結束'), 再碰止損: $t('再碰止損，結束'), 放棄: $t('放棄，以止損價結束') }[m.text] ?? tr(m.text), s = `${hm(m.t)} ${name}`; g.font = `600 12px ${FONT}`; const n = g.measureText(s).width + 12, trig = m.kind === 'trig', dn = o.side > 0 ? 1 : -1, first = ok ? -dn : dn;
      const box = ([X, dy]) => { const l = Math.max(4, Math.min(W - n - 4, X)); return [l, y + dy - 10, l + n, y + dy + 10]; }, spots = [first * 22, -first * 22, first * 44, -first * 44, first * 66, -first * 66].flatMap((dy) => (trig ? [[x - n - 8, dy], [x + 8, dy]] : [[x + 8, dy], [x - n - 8, dy]])), r = spots.map(box).find((q) => !hit(q) && q[1] > w.legendH() && q[3] < H - 22) ?? box(spots[0]); put.push(r);
      g.fillStyle = c.raise; g.beginPath(); g.roundRect(r[0], r[1], n, 20, 5); g.fill(); T(s, r[0] + 6, r[1] + 14.5, { c: ok ? c.accentText : trig || m.text === '再碰止損' ? c.down : c.text, w: 600 }); }
  }
}

export class DeskChart extends PhoneChart {
  makeMarks() { super.makeMarks(); this.fork = null; return new DeskMarks(this); }
  colors() { return { ...super.colors(), bg: css('--panel') }; }
  legendH() { return 30; }
  /** fork：{side, stop, cover, text, avoid}；null 代表不畫。 */
  show(ov, lines, cur, fork) { this.fork = fork; this.overlay(ov, lines, cur); }
  plotW() { return this.el.clientWidth - (this.chart.priceScale('right').width() || 66); }
  margins() {
    const H = this.paneH(); if (H < 40) return; const vh = this.ind.vol ? Math.min(64, H * .15) : 0, up = this.fork?.side > 0, z = this.fork && forkWidth(this.plotW(), H, true), ev = this.ov?.zone, top = Math.min(.4, (ev ? 56 : z && !up ? 74 : 44) / H), bottom = Math.min(.42, ((z ? (up ? 58 : 26) : ev ? 34 : 16) + vh * (z || ev ? .6 : 1)) / H), k = `${top.toFixed(3)}|${bottom.toFixed(3)}|${vh}`;
    if (k === this.mk) return; this.mk = k; this.chart.priceScale('right').applyOptions({ scaleMargins: { top, bottom } }); this.chart.priceScale('vol').applyOptions({ scaleMargins: { top: 1 - Math.max(vh, 1) / H, bottom: 0 } });
  }
  /** 預設框進最近的 K 線並在右側留出岔路；同一個 key 只做一次，不跟使用者搶捲動。 */
  fit(key, from, to, wait) {
    const W = this.plotW(), H = this.paneH(); if (!this.last || W < 100 || Math.abs(this.chart.timeScale().width() - W) > 2) return; const z = this.ov?.zone ? 0 : forkWidth(W, H, !!this.fork); key += `|${this.src}|${W}|${this.mode}|${z}`; if (this.fitted === key) return; this.fitted = key;
    const end = this.n - 1, at = (t) => (t - this.first) / this.step; let a, b;
    if (from && wait) { const j = at(to), n = Math.min(112, Math.floor(W / 8)), bw = (W - 136) / (n + Math.max(0, j - end)); b = j + 136 / bw; a = b - W / bw; }
    else if (from) { b = to ? Math.min(end + 8, at(to) + 14) : end + 8; a = Math.max(Math.min(at(from) - 20, b - Math.min(90, W / 8)), b - W / 2.5); }
    else { const n = Math.min(178, Math.floor((W - z - 8) / (this.mode === 'full' ? 8 : 5.4))), bw = (W - Math.max(z, 24)) / n; b = end + Math.max(z, 24) / bw; a = b - W / bw; }
    const ts = this.chart.timeScale(); ts.applyOptions({ rightOffset: b - end, barSpacing: W / (b - a) }); ts.setVisibleLogicalRange({ from: a, to: b });
  }
}
