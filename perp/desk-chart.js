// 桌面版 K 線：沿用 phone-chart.js 的指標與價格標籤，加上判定過程的標示。只畫已經發生的事，不畫未來。
import { PhoneChart, PhoneMarks, FONT, num } from './phone-chart.js?v=17';
import { css } from './chart.js?v=17';
import { $t, tr } from './i18n.js?v=17';
const hm = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

const pen = (g, c, W) => {
  const text = (s, x, y, { c: col = c.text, a = 'left', w = 400, z = 12, halo } = {}) => { g.font = `${w} ${z}px ${FONT}`; const n = g.measureText(s).width; let l = a === 'end' ? x - n : a === 'middle' ? x - n / 2 : x; l = Math.max(4, Math.min(W - n - 4, l)); if (halo) { g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = c.bg; g.strokeText(s, l, y); } g.fillStyle = col; g.fillText(s, l, y); return n; };
  const dot = (x, y, r, fill, ring) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = fill; g.fill(); if (ring) { g.lineWidth = 2; g.strokeStyle = ring; g.stroke(); } };
  return { text, dot };
};

class DeskMarks extends PhoneMarks {
  draw(s) {
    const w = this.w, ov = w.ov; w.ov = ov?.zone || ov?.marks.length ? { ...ov, zone: null, marks: [] } : ov; super.draw(s); w.ov = ov; // 只借用價格線；標示由下面畫
    if (!ov?.zone && !ov?.marks.length) return; const g = s.context, { width: W, height: H } = s.mediaSize; g.save(); g.textBaseline = 'alphabetic'; this.event(g, W, H); g.restore();
  }
  event(g, W, H) {
    const w = this.w, o = w.ov, c = w.c, z = o.zone, Y = (p) => w.series.priceToCoordinate(p), { text: T, dot: C } = pen(g, c, W), ys = Y(o.stop), a = z && this.x(z.from), b = z && this.x(z.to); if (ys === null) return;
    if (z && !z.waiting && a !== null && b !== null && b > 0 && b < W) { g.fillStyle = c.accent; g.fillRect(Math.round(b) - 1, 0, 2, H); const thin = b - a < 90, top = w.legendH() + 14; /* 長週期的等待區不到一根 K 線寬：兩個時間上下排在上方，不壓到下方的回放說明 */ T(o.marks.some((m) => m.text === '放棄') ? $t('{0} 放棄等待', hm(z.to)) : $t('{0} 判定', hm(z.to)), b - 8, thin ? top + 18 : top, { w: 600, a: 'end', halo: 1 }); T($t('{0} 碰到止損', hm(z.from)), a - 9, thin ? top : H - 10, { w: 600, a: 'end', halo: 1 }); }
    if (z?.waiting && a !== null) {
      const e = this.x(Math.min(z.to, z.now)); if (e !== null && W - e > 90) T($t('還沒發生'), (e + W) / 2, w.legendH() + 14, { c: c.muted, a: 'middle', z: 13, halo: 1 }); // 放在空白區頂端，不和現價虛線相疊
      C(a, ys, 6, c.bg, c.text); T($t('{0} 碰到止損', hm(z.from)), a - 9, H - 10, { w: 600, a: 'end', halo: 1 }); return;
    }
    const put = [], hit = (r) => put.some((p) => r[0] < p[2] && p[0] < r[2] && r[1] < p[3] && p[1] < r[3]), pts = o.marks.map((m) => ({ m, x: this.x(m.t), y: Y(m.kind === 'trig' ? o.stop : m.px) })).filter(({ x, y }) => x !== null && y !== null && x >= 0 && x <= W);
    for (const { m, x, y } of pts) { put.push([x - 7, y - 7, x + 7, y + 7]); C(x, y, m.kind === 'ok' ? 6 : 5.5, m.kind === 'ok' ? c.accent : m.kind === 'trig' || m.text === '再碰止損' || m.text === '止損出場' ? c.down : c.muted, c.bg); }
    for (const { m, x, y } of pts) { if (z && (m.kind === 'trig' || /判定|放棄/.test(m.text))) continue; // 標籤帶底色，並避開圓點與其他標籤
      const ok = m.kind === 'ok', name = { 觸發: $t('碰到止損'), '判定：復活': $t('判定，倉位還你'), '判定：未復活': $t('判定，以止損價結束'), 再碰止損: $t('再碰止損，結束'), 放棄: $t('放棄，以止損價結束') }[m.text] ?? tr(m.text), s = `${hm(m.t)} ${name}`; g.font = `600 12px ${FONT}`; const n = g.measureText(s).width + 12, trig = m.kind === 'trig', dn = o.side > 0 ? 1 : -1, first = ok ? -dn : dn;
      const box = ([X, dy]) => { const l = Math.max(4, Math.min(W - n - 4, X)); return [l, y + dy - 10, l + n, y + dy + 10]; }, spots = [first * 22, -first * 22, first * 44, -first * 44, first * 66, -first * 66].flatMap((dy) => (trig ? [[x - n - 8, dy], [x + 8, dy]] : [[x + 8, dy], [x - n - 8, dy]])), r = spots.map(box).find((q) => !hit(q) && q[1] > w.legendH() && q[3] < H - 22) ?? box(spots[0]); put.push(r);
      g.fillStyle = c.raise; g.beginPath(); g.roundRect(r[0], r[1], n, 20, 5); g.fill(); T(s, r[0] + 6, r[1] + 14.5, { c: ok ? c.accentText : trig || m.text === '再碰止損' ? c.down : c.text, w: 600 }); }
  }
}

export class DeskChart extends PhoneChart {
  makeMarks() { super.makeMarks(); return new DeskMarks(this); }
  colors() { return { ...super.colors(), bg: css('--panel') }; }
  legendH() { return 30; }
  show(ov, lines, cur) { this.overlay(ov, lines, cur); }
  plotW() { return this.el.clientWidth - (this.chart.priceScale('right').width() || 66); }
  margins() {
    const H = this.paneH(); if (H < 40) return; const vh = this.ind.vol ? Math.min(64, H * .15) : 0, ev = this.ov?.zone, top = Math.min(.4, (ev ? 56 : 44) / H), bottom = Math.min(.42, ((ev ? 34 : 16) + vh * (ev ? .6 : 1)) / H), k = `${top.toFixed(3)}|${bottom.toFixed(3)}|${vh}`;
    if (k === this.mk) return; this.mk = k; this.chart.priceScale('right').applyOptions({ scaleMargins: { top, bottom } }); this.chart.priceScale('vol').applyOptions({ scaleMargins: { top: 1 - Math.max(vh, 1) / H, bottom: 0 } });
  }
  /** 預設框進最近的 K 線；同一個 key 只做一次，不跟使用者搶捲動。 */
  fit(key, from, to, wait) {
    const W = this.plotW(), H = this.paneH(); if (!this.last || W < 100 || Math.abs(this.chart.timeScale().width() - W) > 2) return; key += `|${this.src}|${W}|${this.mode}`; if (this.fitted === key) return; this.fitted = key;
    const end = this.n - 1, at = (t) => (t - this.first) / this.step; let a, b;
    if (from && wait) { const j = at(to), n = Math.min(112, Math.floor(W / 8)), bw = (W - 136) / (n + Math.max(0, j - end)); b = j + 136 / bw; a = b - W / bw; }
    else if (from) { b = to ? Math.min(end + 8, at(to) + 14) : end + 8; a = Math.max(Math.min(at(from) - 20, b - Math.min(90, W / 8)), b - W / 2.5); }
    else { const n = Math.min(178, Math.floor((W - 24) / (this.mode === 'full' ? 8 : 5.4))), bw = (W - 24) / n; b = end + 24 / bw; a = b - W / bw; }
    const ts = this.chart.timeScale(); ts.applyOptions({ rightOffset: b - end, barSpacing: W / (b - a) }); ts.setVisibleLogicalRange({ from: a, to: b });
  }
}
