import { Pool } from './pool.js?v=10';
import { Oms, PaperVenue } from './hedge.js?v=10';
/** 引擎 + 模擬對沖。網頁、內部風控台、重播與演練共用同一份。 */
export class Sim {
  constructor(o = {}) {
    const z = o.saved; this.e = new Pool(z ? { state: z.engine } : o);
    this.v = [new PaperVenue('主場所（模擬）', z?.v?.[0]), ...(o.backup || z?.v?.[1] ? [new PaperVenue('備援場所（模擬）', z?.v?.[1])] : [])];
    this.oms = new Oms(this.e, this.v, z?.oms); this.on = o.on ?? (() => {}); this.log = o.log;
  }
  do(cmd) { this.log?.(cmd); const r = this.e.apply(cmd); this.pump(cmd.t); return r; }
  pump(t) {
    let x; for (let i = 0; i < 20; i++) { x = this.e.drain(); for (const ev of x) this.on(ev); this.oms.take(x); this.oms.pump(t ?? this.e.s.t); if (!this.e.out.length) break; }
  }
  save() { return JSON.parse(JSON.stringify({ ver: 3, engine: this.e.s, v: this.v.map((v) => v.s), oms: this.oms.s })); }
}
