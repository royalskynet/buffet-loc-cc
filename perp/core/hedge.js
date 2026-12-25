import { M } from './msg.js?v=18';
import { P } from './params.js?v=18';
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
  /** 每分鐘檢查一次：鏈上現金偏低就調回；對沖槓桿達 0.96 倍就補保證金（PRD 5.4、6.2）。提款被拒會告警並退回，不影響已售保障。 */
  treasury(t) {
    const e = this.e, s = this.s, q = e.s; s.tr ??= { at: 0, n: 0, wait: [] };
    for (const w of s.tr.wait.filter((x) => t >= x.done)) e.apply({ type: 'xferEnd', xfer: w.id, ok: true, t }); s.tr.wait = s.tr.wait.filter((x) => t < x.done);
    if (t - s.tr.at < 60_000 || s.tr.wait.length) return; s.tr.at = t; const eq = e.hedgeEquity(), on = q.pool.cash + e.coinValue(), tot = on + eq, used = P.MARKETS.reduce((a, m) => a + Math.abs(q.hedge.pos[m].qty) * (e.px(m) ?? 0), 0);
    const lp = !!q.lp, owed = q.payouts.reduce((a, x) => a + x.amt, 0), hold = owed + (lp ? e.dueSoon() + e.lockedCash() + q.pool.feesPayable : 0), short = hold - q.pool.cash, day = e.capBase() * .1 - (q.outDay?.[q.day] ?? 0);
    const back = Math.floor(Math.min(eq - used, Math.max(on < .55 * tot ? .6 * tot - on : 0, short)) * 100) / 100; // 要付出去的錢優先，對沖保證金留著
    const send = (type, amt) => { const id = `X${++s.tr.n}`; if (!e.apply({ type, id, amt, t }).ok) return; if (type === 'fromHedge') try { this.v[s.active].withdraw(amt); } catch { e.apply({ type: 'xferEnd', xfer: id, ok: false, t }); return; } s.tr.wait.push({ id, done: t + 60_000 }); };
    if (back >= 1 || (short > 0 && back >= .01)) return send('fromHedge', back);
    // 槓桿太高，或對沖保證金低於目標 5 個百分點：補保證金。只動用付款合約、鎖定款與待付款以外的現金。
    const want = Math.max(used > .96 * eq ? used / .75 - eq : 0, lp && on > .65 * tot ? .4 * tot - eq : 0), amt = Math.floor(Math.min(want, day, q.pool.cash - hold - (lp ? q.lp.liq : 0))); if (amt > 0 && used >= 0) send('toHedge', amt);
  }
  pump(t) {
    this.treasury(t); const s = this.s, prim = this.v[0];
    if (prim.s.up) { s.downSince = null; s.active = 0; }
    else { s.downSince ??= t; if (s.active === 0 && this.v[1]?.s.up && t - s.downSince >= 45_000) { s.active = 1; this.e.emit('alert', { level: 'warn', msg: M('主場所失聯，切換到備援場所') }); } }
    const up = !!this.v[s.active].s.up; if (this.e.s.hedge.connected !== up) this.e.apply({ type: 'hedgeConn', up, t }); // 以目前使用中的場所為準：備援也斷就停新倉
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
        if (o.tries === 5) this.e.emit('alert', { level: 'crit', msg: M('對沖單 {0} 連續 5 次失敗', o.id) });
      }
    }
  }
}
