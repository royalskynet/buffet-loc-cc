// 模擬對沖場所與訂單管理。沒有任何真實交易所下單程式或金鑰。
export class PaperVenue {
  constructor(name = 'primary', state) { this.name = name; this.s = state ?? { up: true, ratio: 1, loseReply: 0, rejectWithdraw: false, orders: {}, pos: {} }; }
  submit(id, mkt, qty, px) {
    if (!this.s.up) throw new Error('disconnected');
    if (!this.s.orders[id]) { // 同編號只成交一次
      const cum = qty * this.s.ratio; this.s.orders[id] = { mkt, qty, cum, px }; this.s.pos[mkt] = (this.s.pos[mkt] ?? 0) + cum;
    }
    if (this.s.loseReply > 0) { this.s.loseReply--; throw new Error('timeout'); }
    return this.s.orders[id];
  }
  query(id) { if (!this.s.up) throw new Error('disconnected'); return this.s.orders[id] ?? null; }
  withdraw(amt) { if (!this.s.up || this.s.rejectWithdraw) throw new Error('withdrawal rejected'); return amt; }
}

/** 寄件匣：每張單有唯一編號；逾時先查詢再重送；主場所失聯 45 秒才切到備援。 */
export class Oms {
  constructor(engine, venues, state) { this.e = engine; this.v = venues; this.s = state ?? { box: {}, active: 0, downSince: null, tries: 0 }; }
  take(events) { for (const x of events) if (x.type === 'hedgeOrder') this.s.box[x.id] = { id: x.id, mkt: x.mkt, qty: x.qty, px: x.px, st: 'new', next: 0, tries: 0 }; }
  pump(t) {
    const s = this.s, prim = this.v[0];
    if (!prim.s.up) {
      s.downSince ??= t;
      if (s.active === 0 && this.v[1]?.s.up && t - s.downSince >= 45_000) { s.active = 1; this.e.apply({ type: 'hedgeConn', up: true, t }); this.e.emit('alert', { level: 'warn', msg: '主場所失聯，切換到備援場所' }); }
      else if (s.active === 0) this.e.apply({ type: 'hedgeConn', up: false, t });
    } else if (s.downSince !== null) { s.downSince = null; s.active = 0; this.e.apply({ type: 'hedgeConn', up: true, t }); }
    for (const o of Object.values(s.box)) {
      if (t < o.next) continue;
      const v = this.v[o.venue ?? s.active];
      try {
        let r = null;
        if (o.st === 'unknown') { r = v.query(o.id); if (!r) o.st = 'new'; } // 結果不明：先問，不盲目重送
        if (!r) { o.venue = this.v.indexOf(v); r = v.submit(o.id, o.mkt, o.qty, this.e.px(o.mkt) ?? o.px); }
        delete s.box[o.id]; this.e.apply({ type: 'hedgeFill', order: o.id, cum: r.cum, px: r.px, done: true, t });
      } catch (err) {
        if (err.message === 'timeout') o.st = 'unknown'; else if (o.st === 'new') delete o.venue; // 斷線且確定沒送出，才可換場所
        o.tries++; o.next = t + Math.min(1000 * 2 ** o.tries, 15_000);
        if (o.tries === 5) this.e.emit('alert', { level: 'crit', msg: `對沖單 ${o.id} 連續 5 次失敗` });
      }
    }
  }
}
