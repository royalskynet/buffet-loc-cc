// 事件引擎：同一組輸入永遠得到同一結果。沒有 Date.now、沒有亂數、沒有網路，因此可重播與第三方重算。
import { M } from './msg.js?v=18';
import { P, BACKTEST, SPEC } from './params.js?v=18';
import { r6, worstCase, checkStop, revived, waitValue, feeRateFromVar } from './pricing.js?v=18';
import { lpMethods } from './lp.js?v=18';

const EPS = 1e-9;
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const day = (t) => Math.floor(t / P.DAY);

export class Engine {
  constructor(opts = {}) {
    if (opts.state) { this.s = structuredClone(opts.state); this.out = []; this.patchState(); return; }
    const cash = opts.poolCash ?? P.poolCash, hc = opts.hedgeCash ?? P.hedgeCash;
    this.out = [];
    this.s = {
      mode: opts.mode ?? 'SIM', t: opts.t ?? 0, seq: 0, n: 0,
      src: {}, qp: {}, var: {}, var15: {}, min: {}, dev: {},
      acct: {}, pos: {}, done: {}, orders: {}, quotes: {}, seen: {},
      pool: { cash, inTransit: 0, buffer: P.buffer, feesPayable: 0 }, // buffer 是池子外的緩衝層，不算進淨值
      coin: { BTC: 0, ETH: 0, net: { BTC: 0, ETH: 0 }, ready: false }, dayCoin: 0,
      hedge: {
        cash: hc, connected: true,
        pos: Object.fromEntries(P.MARKETS.map((m) => [m, { qty: 0, avg: 0 }])), orders: {},
        lagSince: Object.fromEntries(P.MARKETS.map((m) => [m, null])), external: null,
      },
      pnl: { fees: 0, reviveFees: 0, coverCost: 0, hedge: 0, funding: 0, trader: 0, badDebt: 0 },
      dayStart: cash + hc, day: day(opts.t ?? 0), coverDay: 0,
      sold: 0, flags: { stopSale: null, stopOpen: null, reduceOnly: null, halved: null, pause: null, frozen: null },
      breaker: 0, breakerDone: 0, macro: opts.macro ?? [], macroUntil: opts.macroUntil ?? null,
      funding: { rate: {}, snaps: {}, done: {} }, payouts: [], paid: [],
      arb: { vol: 0, m5: 0, m60: 0, open: [] }, seizedQty: 0,
      venues: opts.backup ? 2 : 1, allowRegions: opts.allowRegions ?? [], sanctioned: opts.sanctioned ?? [],
    };
  }
  /** 舊存檔（ver 4 以前只有 BTC、ETH 欄位）載入時補上缺的市場欄位；餘額與倉位不動。 */
  patchState() {
    const s = this.s;
    s.hedge ??= {}; s.hedge.pos ??= {}; s.hedge.lagSince ??= {};
    s.funding ??= {}; s.funding.rate ??= {}; s.funding.snaps ??= {}; s.funding.done ??= {};
    s.book ??= {}; s.rev ??= {}; s.inc ??= {}; s.cutBy ??= {};
    if (s.book.old === undefined) s.book.old = 0;
    if (s.coin) { s.coin.net ??= {}; for (const c of P.COINS) { s.coin[c] ??= 0; s.coin.net[c] ??= 0; } }
    for (const m of P.MARKETS) {
      s.hedge.pos[m] ??= { qty: 0, avg: 0 };
      s.hedge.lagSince[m] ??= null;
      s.book[m] ??= 0; s.rev[m] ??= 0; s.inc[m] ??= 0; s.cutBy[m] ??= 0;
    }
  }

  // ---- 輸出 ----
  emit(type, d = {}) { const e = { type, t: this.s.t, n: ++this.s.n, ...d }; this.out.push(e); return e; }
  drain() { const o = this.out; this.out = []; return o; }
  reject(cmd, reason) { this.emit('reject', { id: cmd.id, cmd: cmd.type, acct: cmd.acct, reason }); return { ok: false, reason }; }

  // ---- SBLP 池（pool.js）會改寫的接點 ----
  get mk() { return P.MARKETS; }
  covers() { return this.open((p) => this.covered(p)); }
  lockedCash() { return this.coverUsage().reserve; } // LP 提款不能動用的保障準備
  onTrigger() {} onRevive() {} onSecond() {} onStrike() {}
  limNet(m) { return this.hedgeTarget(m); } // 算淨部位上限時用的部位
  payAsCash() { return false; }       // true 代表已改付現金差額並結束倉位

  // ---- 查詢 ----
  open(f = () => true) { return Object.values(this.s.pos).filter(f); } // 已結束的移到 s.done
  find(id) { return this.s.pos[id] ?? this.s.done[id]; }
  account(id) {
    return this.s.acct[id] ??= { id, group: id, free: 0, reserved: 0, realized: 0, debt: 0, screened: false };
  }
  covered(p) { return !!p.cover && ['active', 'waiting', 'revived'].includes(p.cover.status); }
  coverNotional(p) { return p.qty * p.entry; }
  /** 未實現損益；等待期鎖在止損價。 */
  upnl(p, px) { return p.side * p.qty * ((p.status === 'waiting' ? p.stop : px) - p.entry); }
  px(m) { return this.s.qp[m]?.px; }
  poolUpnl() { // 交易者未實現淨獲利；虧損最多只算到可用保證金
    return sum(this.open(), (p) => Math.max(this.upnl(p, this.px(p.mkt) ?? p.entry), -p.margin));
  }
  hedgeUpnl() { return sum(this.mk, (m) => { const h = this.s.hedge.pos[m]; return h.qty ? h.qty * ((this.px(m) ?? h.avg) - h.avg) : 0; }); }
  hedgeEquity() { return this.s.hedge.cash + this.hedgeUpnl(); }
  coverLiability() {
    return sum(this.covers(), (p) => {
      const v = this.s.var[p.mkt] ?? 0, px = this.px(p.mkt) ?? p.entry, nt = p.qty * p.stop;
      if (p.status === 'waiting') return nt * waitValue(p.side, p.stop, px, v, p.cover.trigAt + P.cover.wait - this.s.t);
      if (p.cover.status === 'revived') return 0; // 二次止損的跳空風險未另估，列為已知限制
      const b = BACKTEST[p.mkt][Math.abs(p.entry - p.stop) / p.entry < .015 ? 1 : 2];
      const left = Math.max(0, (p.cover.expires - this.s.t) / P.cover.term);
      return this.coverNotional(p) * b.trig * b.cost * (p.cover.rate / b.fee) * left;
    });
  }
  nav() {
    const s = this.s;
    return s.pool.cash + this.coinValue() + s.pool.inTransit + this.hedgeEquity() - this.poolUpnl() - this.coverLiability()
      - s.pool.feesPayable - sum(s.payouts, (x) => x.amt);
  }
  /** 池內的 BTC、ETH：市值，以及幣價造成的累計損益。沒有報價時照成本算。 */
  coinWorth(m) { const c = this.s.coin; return c?.[m] ? c[m] * (this.px(m) ?? c.net[m] / c[m]) : 0; }
  coinValue() { return sum(P.COINS, (m) => this.coinWorth(m)); }
  coinPnl(m) { return this.coinWorth(m) - (this.s.coin?.net[m] ?? 0); }
  coinPnlAll() { return sum(P.COINS, (m) => this.coinPnl(m)); }
  userNet(m) { return sum(this.open((p) => p.mkt === m), (p) => p.side * p.qty); }
  /** 對沖目標 = 一般部位淨額 + 等待判定部位淨額 × 50% */
  hedgeTarget(m, extra = 0) {
    return sum(this.open((p) => p.mkt === m), (p) => p.side * p.qty * (p.status === 'waiting' ? P.cover.hedgeWeight : 1)) + extra;
  }
  hedgeCapacity() {
    if (!this.s.hedge.connected) return 0;
    return Math.max(0, this.hedgeEquity() - sum(this.mk, (m) => Math.abs(this.hedgeTarget(m)) * (this.px(m) ?? 0)));
  }
  capBase() { return this.s.dayStart; } // 限額以當日開盤 NAV 計，避免收到第一筆手續費後上限就跳動
  half() { return this.s.flags.halved ? .5 : 1; }
  /** except：重新檢查某張掛單時，先不算它自己。 */
  coverUsage(except = null) {
    const c = this.open((p) => this.covered(p)), b = this.capBase();
    const total = sum(c, (p) => this.coverNotional(p));
    const side = (d) => sum(c.filter((p) => p.side === d), (p) => this.coverNotional(p));
    const pend = Object.values(this.s.orders).filter((o) => o.type === 'open' && o.cover && o.id !== except);
    const po = (f) => sum(pend.filter(f), (o) => o.notional);
    return {
      long: side(1) + po((o) => o.side === 1), short: side(-1) + po((o) => o.side === -1), total: total + po(() => true),
      sideCap: b * P.cover.side, totalCap: b * P.cover.total, acctCap: b * P.cover.acct,
      reserve: Math.min((total + po(() => true)) * P.cover.reserve, b * P.cover.reserveMax), reserveCap: b * P.cover.reserveMax,
    };
  }
  macroNow() { return this.s.macro.find((m) => Math.abs(m.t - this.s.t) <= P.cover.macroWin); }
  fast(m) { const h = this.s.min[m] ?? []; const x = h[0]; return x && this.px(m) ? h.some((a) => Math.abs(this.px(m) / a.px - 1) > P.fastMove) : false; }

  /** 為何不能新開倉；null 代表可以。 */
  whyNoOpen(m, side) {
    const f = this.s.flags;
    for (const k of ['pause', 'frozen', 'reduceOnly', 'stopOpen']) if (f[k]) return f[k].reason;
    if (!this.fresh(m)) return M('沒有合格價格');
    if (this.s.dev[m] > P.maxDevPause) return M('兩個價格來源差距超過 0.3%');
    if (this.fast(m)) return M('一分鐘漲跌超過 1%，暫停新倉');
    if (Math.abs(this.s.funding.rate[m] ?? 0) > P.fundingStop) return M('資金費率超過 0.10%，暫停新倉');
    if (!this.s.hedge.connected) return M('對沖場所斷線');
    const lag = this.s.hedge.lagSince[m];
    if (lag && lag.dir === side && this.s.t - lag.t >= P.hedgeStop) return M('對沖逾 60 秒未完成，停止同方向新倉');
    if (this.s.pool.cash + this.coinValue() < P.minPoolCashRatio * this.nav()) return M('鏈上現金低於池子一半');
    return null;
  }
  whyNoCover(m) {
    if (!SPEC[m].cover) return M('{0} 沒有插針復活，目前只有 BTC、ETH 有', m);
    if (this.s.flags.stopSale) return this.s.flags.stopSale.reason;
    if (this.macroNow()) return M('重大數據公布前後 30 分鐘：{0}', this.macroNow().name);
    if (this.s.macroUntil && this.s.t > this.s.macroUntil) return M('經濟數據行事曆已過期');
    if (this.s.coverDay <= -this.capBase() * P.cover.dayLoss) return M('插針復活當日虧損達 1%，暫停加購');
    if (!(this.s.var[m] > 0)) return M('缺少前 24 小時波動率');
    if (this.s.t - this.s.varAt[m] > P.cover.volStale) return M('波動率資料過舊，暫停加插針復活');
    if (Math.sqrt(this.s.var15[m] ?? 0) > P.volSpike * Math.sqrt(this.s.var[m])) return M('近 15 分鐘波動率過高');
    return null;
  }
  fresh(m) { const q = this.s.qp[m]; return !!q && this.s.t - q.t <= P.maxAge; }

  /** 重啟時會從狀態完整還原；命令以 id 去重。 */
  apply(cmd) {
    const s = this.s; s.seq++;
    if (cmd.t !== undefined) this.advance(cmd.t);
    if (cmd.id && cmd.type !== 'price') {
      if (s.seen[cmd.id]) { this.emit('duplicate', { id: cmd.id, cmd: cmd.type }); return { ok: false, reason: M('重複訊息，已忽略') }; }
      s.seen[cmd.id] = 1;
    }
    const f = this['on_' + cmd.type];
    if (!f) throw new Error(M('未知命令 {0}', cmd.type));
    return f.call(this, cmd) ?? { ok: true };
  }

  advance(t) {
    const s = this.s;
    if (t < s.t) t = s.t; // 時間不倒退
    // 跨越資金費結算時先拍下部位，等官方數字到了再結算；每個市場照自己的 fundH 小時結算
    if (s.t) for (const m of this.mk) { const H = SPEC[m].fundH * P.HOUR; for (let k = Math.floor(s.t / H) + 1; k * H <= t; k++) this.snapFunding(k * H); }
    if (day(t) !== s.day) { s.t = t; s.day = day(t); s.dayStart = this.nav(); s.dayCoin = this.coinPnlAll(); s.coverDay = 0; s.breakerDone = 0; this.emit('dayStart', { nav: r6(s.dayStart) }); if (s.lp) s.lp.due = s.day; }
    s.t = t;
    for (const o of Object.values(s.orders)) if (o.rest ? t >= o.until : !o.persist && t - o.at > P.orderTimeout) { delete s.orders[o.id]; this.releaseOrder(o); this.emit('orderCancelled', { id: o.id, acct: o.acct, reason: o.rest ? M('24 小時沒有成交，已自動取消，未收費') : M('10 秒內沒有合格價格，未收費'), ...(o.rest ? { rest: true, why: 'expired' } : {}) }); }
    for (const p of this.open((p) => this.covered(p) && p.status === 'open' && t >= p.cover.expires)) {
      p.cover.status = 'expired'; this.releaseFee(p);
      this.emit('coverExpired', { pos: p.id, acct: p.acct });
    }
    for (const m of this.mk) {
      const l = s.hedge.lagSince[m];
      if (l && !l.warned && t - l.t >= P.hedgeWarn) { l.warned = true; this.emit('alert', { level: 'warn', msg: M('{0} 對沖 30 秒未完成', m) }); }
      if (l && !l.stopped && t - l.t >= P.hedgeStop) { l.stopped = true; this.emit('alert', { level: 'crit', msg: M('{0} 對沖 60 秒未完成，停止同方向新倉', m) }); }
    }
    const pz = s.flags.pause;
    if (pz && t >= pz.until) this.unpause(M('暫停滿 24 小時，自動解除'));
    this.flushPayouts();
  }

  // ---- 價格 ----
  on_price({ mkt, src, px, ts }) {
    const s = this.s;
    if (!this.mk.includes(mkt) || !(px > 0) || !Number.isFinite(px)) return this.reject({ type: 'price' }, M('價格格式錯誤'));
    if (ts > s.t + P.clockSkew) return this.reject({ type: 'price' }, M('{0} 價格時間在未來', src));
    const c = s.src[mkt] ??= {};
    if (c[src] && ts < c[src].ts) return { ok: false, reason: M('較舊的價格') };
    c[src] = { px, ts };
    this.tryPair(mkt);
  }
  /** 兩來源一次進來（正式流程每 250 毫秒取一次）。 */
  on_pair({ mkt, a, b }) {
    const s = this.s;
    for (const x of [a, b]) {
      if (!x || !(x.px > 0) || !Number.isFinite(x.px)) return this.bad(mkt, M('缺少價格來源'));
      if (x.ts > s.t + P.clockSkew) return this.bad(mkt, M('價格時間在未來'));
      if (s.t - x.ts > P.maxAge) return this.bad(mkt, M('價格超過 3 秒未更新'));
    }
    s.src[mkt] = { a, b }; return this.tryPair(mkt);
  }
  bad(mkt, reason) { if (this.s.lastBad?.[mkt] !== reason) { (this.s.lastBad ??= {})[mkt] = reason; this.emit('badPrice', { mkt, reason }); } return { ok: false, reason }; }
  tryPair(m) {
    const s = this.s, v = Object.values(s.src[m] ?? {});
    if (v.length < 2) return;
    if (v.some((x) => s.t - x.ts > P.maxAge)) return this.bad(m, M('價格超過 3 秒未更新'));
    const mid = (v[0].px + v[1].px) / 2, dev = Math.abs(v[0].px - v[1].px) / mid;
    s.dev[m] = dev;
    if (dev > P.maxDevOpen) return this.bad(m, M('兩來源差距 {0}%，超過 0.1%', (dev * 100).toFixed(3)));
    if (s.lastBad) delete s.lastBad[m];
    const q = s.qp[m] = { id: `${m}-${s.seq}`, t: s.t, px: mid, a: v[0].px, b: v[1].px };
    const h = s.min[m] ??= []; if (!h.length || s.t - h.at(-1).t >= 1000) h.push({ t: s.t, px: mid }); while (h.length && s.t - h[0].t > 60_000) h.shift();
    this.onQualified(m, q);
  }
  on_vol({ mkt, v, v15 }) { (this.s.varAt ??= {})[mkt] = this.s.t; this.s.var[mkt] = v; this.s.var15[mkt] = v15 ?? v; }

  onQualified(m, q) {
    this.markArb(m, q);
    const paused = !!this.s.flags.pause;
    for (const p of this.open((p) => p.mkt === m)) {
      if (p.status === 'waiting') {
        const c = p.cover;
        if (!c.judge && q.t >= c.trigAt + P.cover.wait) c.judge = { t: q.t, px: q.px, id: q.id, a: q.a, b: q.b };
        else if (c.judge && !c.retouch && q.t < c.expires && this.touch(p, q.px)) c.retouch = q.t;
        if (c.judge && !paused) this.judge(p);
        continue;
      }
      if (p.liq || p.stopHit) { if (!paused) this.settleTriggered(p, q); continue; }
      if (p.stop && this.touch(p, q.px)) {
        if (this.covered(p)) {
          if (p.cover.status === 'active') this.trigger(p, q);
          else { p.cover.retouch = q.t; if (!paused) this.close(p, p.stop, 'secondStop', q); else p.stopHit = { t: q.t, px: p.stop, covered: true }; }
        } else p.stopHit = { t: q.t, id: q.id }; // 一般止損：採用下一個合格價格
        continue;
      }
      if (p.margin + this.upnl(p, q.px) <= P.mmr * p.qty * q.px) p.liq = { t: q.t, id: q.id };
      if (p.liq) { if (!paused) this.settleTriggered(p, q); continue; }
      if (p.tp && !paused && p.side * (q.px - p.tp) >= 0) this.close(p, q.px, 'tp', q); // 止損與強平都排在前面；等待判定不會走到這裡
    }
    if (!paused) {
      for (const o of Object.values(this.s.orders)) if (o.mkt === m && q.t >= o.at + P.orderDelay) this.fill(o, q);
      this.checkBreakers();
    }
    this.planHedge(m);
  }
  touch(p, px) { return p.side * (px - p.stop) <= 0; }
  settleTriggered(p, q) {
    if (p.stopHit?.covered) return this.close(p, p.stop, 'secondStop', q);
    this.close(p, q.px, p.liq ? 'liquidation' : 'stop', q);
  }

  // ---- 插針復活 ----
  trigger(p, q) {
    const c = p.cover, a = this.account(p.acct), fee = r6(this.coverNotional(p) * c.rate);
    p.status = 'waiting'; c.status = 'waiting'; c.trigAt = q.t; c.trigPx = q.px; c.trigId = q.id; c.fundingOwed = 0;
    a.reserved = r6(a.reserved - c.reserved); c.reserved = 0; c.feePaid = fee;
    const b = this.s; b.pool.cash += fee; b.pnl.reviveFees += fee; b.coverDay += fee; this.onTrigger(p, q);
    this.emit('triggered', { pos: p.id, acct: p.acct, mkt: p.mkt, side: p.side, stop: p.stop, px: q.px, src: [q.a, q.b], fee, judgeAt: q.t + P.cover.wait });
  }
  judge(p) {
    const c = p.cover, j = c.judge, ok = revived(p.side, p.stop, j.px);
    this.coverCost(p, j.px, ok);
    if (!ok) return this.close(p, p.stop, 'notRevived', j);
    if (this.payAsCash(p, j)) return;
    p.status = 'open'; c.revivedAt = j.t;
    if (c.fundingOwed) { this.chargeFunding(p, c.fundingOwed); c.fundingOwed = 0; }
    this.onRevive(p, j);
    c.status = j.t >= c.expires ? 'expired' : 'revived';
    this.emit('revived', { pos: p.id, acct: p.acct, mkt: p.mkt, side: p.side, stop: p.stop, entry: p.entry, qty: p.qty, px: j.px, src: [j.a, j.b], judgedAt: j.t, general: c.status === 'expired' });
    if (c.retouch) this.close(p, p.stop, 'secondStop', j);
  }
  /** 池子在等待期的成本，算式與回測相同：max(回升,0) - 一半對沖在觸發與判定時的損益。 */
  coverCost(p, px, ok) {
    const mv = p.side * (px - p.stop), f1 = p.side * (p.cover.trigPx - p.stop);
    const cost = p.qty * ((ok ? Math.max(mv, 0) : 0) - .5 * f1 - .5 * mv); p.cover.poolCost = cost; this.s.coverDay -= cost; this.s.pnl.coverCost += cost;
  }
  releaseFee(p) { const a = this.account(p.acct), c = p.cover; if (c?.reserved) { a.reserved = r6(a.reserved - c.reserved); a.free = r6(a.free + c.reserved); c.reserved = 0; } }

  // ---- 命令 ----
  on_deposit({ acct, amt, group, region }) {
    const a = this.account(acct);
    if (!(amt > 0) || !Number.isFinite(amt)) return this.reject({ type: 'deposit', acct }, M('金額不正確'));
    if (this.s.flags.frozen) return this.reject({ type: 'deposit', acct }, M('對帳異常，存提凍結'));
    if (this.s.mode !== 'SIM') { // 真實資金：預設拒絕。沒有任何地區被放行。
      if (!this.s.allowRegions.includes(region)) return this.reject({ type: 'deposit', acct }, M('所在地區未放行'));
      if (this.s.sanctioned.includes(acct)) return this.reject({ type: 'deposit', acct }, M('未通過制裁篩查'));
    }
    if (group) a.group = group;
    a.free = r6(a.free + amt); a.net = r6((a.net ?? 0) + amt); this.emit('deposit', { acct, amt });
  }
  on_withdraw({ id, acct, amt }) {
    const a = this.account(acct), c = { id, type: 'withdraw', acct };
    if (this.s.flags.pause || this.s.flags.frozen) return this.reject(c, M('目前暫停提領'));
    if (!(amt > 0) || amt > a.free + EPS) return this.reject(c, M('可用餘額不足'));
    a.free = r6(a.free - amt); a.net = r6((a.net ?? 0) - amt); this.emit('withdraw', { acct, amt });
  }
  on_quote({ id, acct, mkt, side, notional, stop }) {
    if (!this.mk.includes(mkt) || ![1, -1].includes(side) || !(notional > 0) || !Number.isFinite(notional)) return this.reject({ id, type: 'quote', acct }, M('報價條件不正確'));
    const why = this.whyNoCover(mkt) ?? this.whyNoOpen(mkt, side) ?? this.whyCoverLimits(acct, side, notional);
    if (why) return this.reject({ id, type: 'quote', acct }, why);
    const s = this.s, rate = feeRateFromVar(s.var[mkt]), px = this.px(mkt);
    const q = s.quotes[id] = { id, acct, mkt, side, notional, stop, rate, px, minuteVar: s.var[mkt], version: P.VERSION, at: s.t, until: s.t + P.cover.quoteTtl };
    this.emit('quote', { ...q, quoteId: id }); return { ok: true, quote: q };
  }
  on_open(c) {
    const { id, acct, mkt, side, notional, lev } = c, rest = c.price !== undefined && c.price !== null, s = this.s, a = this.account(acct);
    const no = (r) => this.reject({ ...c, type: 'open' }, r);
    if (!this.mk.includes(mkt) || ![1, -1].includes(side)) return no(M('市場或方向不正確'));
    if (!(notional > 0) || !Number.isFinite(notional)) return no(M('金額不正確'));
    if (!(lev >= 1 && lev <= SPEC[mkt].maxLev)) return no(M('槓桿須為 1 至 {0} 倍', SPEC[mkt].maxLev));
    if (c.sentAt !== undefined && (s.t - c.sentAt > P.orderTimeout || c.sentAt > s.t + P.clockSkew)) return no(M('訂單已過期或時間不正確'));
    const why = this.whyNoOpen(mkt, side) ?? this.whyLimits(acct, mkt, side, notional); if (why) return no(why);
    if (rest && !(c.price > 0 && Number.isFinite(c.price))) return no(M('限價不正確'));
    const base = rest ? c.price : this.px(mkt), tp = c.tp ?? null; // 限價單的止損與止盈從限價算
    if (tp !== null && !(Number.isFinite(tp) && tp > 0 && side * (tp - base) > 0)) return no(M('止盈價須在獲利的一側'));
    let rate = 0;
    if (c.cover) {
      const q = s.quotes[c.quoteId];
      const w = this.whyNoCover(mkt); if (w) return no(w);
      if (!q || q.used) return no(M('報價不存在或已使用'));
      if (s.t > q.until) return no(M('報價已過期'));
      if (q.acct !== acct || q.mkt !== mkt || q.side !== side || q.notional !== notional || q.stop !== c.stop) return no(M('訂單與報價不一致'));
      const lim = this.whyCoverLimits(acct, side, notional); if (lim) return no(lim);
      q.used = true; rate = q.rate;
    }
    if (c.stop !== undefined && c.stop !== null) {
      const k = checkStop(side, base, c.stop);
      if (c.cover && !k.ok) return no(M('插針復活的止損距離須為 1% 至 2%'));
      if (k.dist <= 0) return no(M('止損價方向錯誤'));
    } else if (c.cover) return no(M('插針復活必須設定止損'));
    const margin = r6(notional / lev), feeMax = r6(notional * P.feeWorse), rateCap = rest ? rate * P.cover.capMult : rate, res = r6(notional * rateCap);
    if (a.free + EPS < margin + feeMax + res) return no(M('可用保證金不足'));
    a.free = r6(a.free - margin - feeMax - res);
    s.orders[id] = { id, type: 'open', at: s.t, acct, group: a.group, mkt, side, notional, lev, stop: c.stop ?? null, cover: !!c.cover, quoteId: c.quoteId, rate, limitPx: c.limitPx ?? null, hold: { margin, feeMax, res }, tp };
    if (rest) Object.assign(s.orders[id], { rest: true, price: c.price, until: s.t + P.limitTerm, rateCap, stopPct: c.stop ? side * (c.price - c.stop) / c.price : null, tpPct: tp === null ? null : side * (tp - c.price) / c.price });
    this.emit('orderAccepted', { id, acct, at: s.t, eligibleAt: s.t + P.orderDelay, ...(rest ? { rest: true, mkt, side, notional, price: c.price, until: s.t + P.limitTerm } : {}) });
  }
  /** 掛單可隨時取消，全面暫停時也可以；凍結的錢全額退回。市價單 1 秒後就成交，不提供取消。 */
  on_cancelOrder({ id, acct, order }) {
    const o = this.s.orders[order]; if (!o?.rest || o.acct !== acct) return this.reject({ id, type: 'cancelOrder', acct }, M('找不到這張掛單，可能已成交或已取消'));
    delete this.s.orders[order]; this.releaseOrder(o); this.emit('orderCancelled', { id: order, acct, reason: M('你取消了掛單，未收費'), rest: true, why: 'user' });
  }
  /** 掛單現在能不能成交。暫時狀況（暫停、對帳、急漲急跌、波動率還沒更新）先等著，不取消。 */
  restReady(o, q) {
    const f = this.s.flags, m = o.mkt; if (o.side * (q.px - o.price) > 0 || f.pause || f.frozen || this.fast(m)) return false;
    return !o.cover || (this.s.var[m] > 0 && this.s.t - this.s.varAt[m] <= P.cover.volStale);
  }
  releaseOrder(o) { if (o.type === 'open') { const a = this.account(o.acct); a.free = r6(a.free + o.hold.margin + o.hold.feeMax + o.hold.res); } }
  /** 同一戶（關聯帳戶合併）在這個市場已用的額度：倉位加委託。 */
  acctUsed(g, m, self = null) { return sum(this.open((p) => p.mkt === m && this.account(p.acct).group === g), (p) => p.qty * p.entry) + sum(Object.values(this.s.orders).filter((o) => o.type === 'open' && o.id !== self && o.mkt === m && o.group === g), (o) => o.notional); }
  whyLimits(acct, m, side, nt, self = null, legacy = false) {
    const b = this.capBase() * this.half(), px = this.px(m), g = this.account(acct).group, os = Object.values(this.s.orders).filter((o) => o.type === 'open' && o.id !== self), capK = SPEC[m].capK;
    const grp = this.acctUsed(g, m, self);
    if (!legacy && grp + nt > b * this.lim('acctCap') * capK + EPS) return M('單戶在這個市場的上限 ${0}（關聯帳戶合併計算）', Math.floor(b * this.lim('acctCap') * capK).toLocaleString('en-US'));
    const sd = sum(this.open((p) => p.side === side), (p) => p.qty * (this.px(p.mkt) ?? p.entry)) + sum(os.filter((o) => o.side === side), (o) => o.notional);
    if (sd + nt > b * P.sideCap + EPS) return M('同方向總部位已滿');
    // 掛單不一定成交，所以反方向的掛單不能拿來抵銷淨部位；其他市場取較大的一邊。
    const net = {}; for (const k of this.mk) {
      const x = this.limNet(k) * (this.px(k) ?? 0) + sum(os.filter((o) => o.mkt === k && !o.rest), (o) => o.side * o.notional), w = (d) => x + d * sum(os.filter((o) => o.mkt === k && o.rest && o.side === d), (o) => o.notional);
      net[k] = k === m ? w(side) : Math.abs(w(1)) >= Math.abs(w(-1)) ? w(1) : w(-1);
    }
    const was = Math.abs(net[m]), now = Math.abs(net[m] + side * nt);
    if (now > was) {
      if (now > b * this.lim('netCapMkt') * capK + EPS) return M('單一市場淨部位已滿');
      const all = sum(this.mk, (k) => Math.abs(net[k])) - was + now;
      if (all > b * this.lim('netCapAll') + EPS) return M('市場淨部位合計已滿');
      if (!this.s.hedge.connected || all > this.hedgeEquity() + EPS) return M('對沖容量不足');
    }
    return null;
  }
  whyCoverLimits(acct, side, nt, self = null, legacy = false) {
    const u = this.coverUsage(self), g = this.account(acct).group, h = this.half();
    const mine = sum(this.open((p) => this.covered(p) && this.account(p.acct).group === g), (p) => this.coverNotional(p)) + sum(Object.values(this.s.orders).filter((o) => o.cover && o.group === g && o.id !== self), (o) => o.notional);
    if (!legacy && mine + nt > u.acctCap * h + EPS) return M('單戶插針復活額度 ${0} 已滿', Math.floor(u.acctCap * h));
    if ((side === 1 ? u.long : u.short) + nt > u.sideCap * h + EPS) return M('同方向插針復活額度已售完');
    if (u.total + nt > u.totalCap * h + EPS) return M('插針復活總額度已售完');
    if ((u.total + nt) * P.cover.reserve > u.reserveCap + EPS || this.s.pool.cash < (u.total + nt) * P.cover.reserve) return M('準備金不足');
    return null;
  }
  /** 讓淨部位變大收 0.08%，變小收 0.04%；跨越零點時分段計。 */
  tradeFee(m, dq, px) {
    const n = this.userNet(m), red = n * dq < 0 ? Math.min(Math.abs(n), Math.abs(dq)) : 0;
    return (red * P.feeBetter + (Math.abs(dq) - red) * P.feeWorse) * px;
  }
  fill(o, q) {
    if (o.rest && !this.restReady(o, q)) return;
    const s = this.s; delete s.orders[o.id];
    if (o.type === 'close') {
      const p = s.pos[o.pos]; if (!p || p.status !== 'open' || p.stopHit || p.liq) return this.emit('orderCancelled', { id: o.id, acct: o.acct, reason: M('倉位狀態已改變') });
      if (o.limitPx && p.side * (q.px - o.limitPx) < 0) return this.emit('orderCancelled', { id: o.id, acct: o.acct, reason: M('超出可接受價格') });
      return o.frac >= 1 ? this.close(p, q.px, 'user', q) : this.reduce(p, o.frac, q);
    }
    const cancel = (r) => { this.releaseOrder(o); this.emit('orderCancelled', { id: o.id, acct: o.acct, reason: r, ...(o.rest ? { rest: true, why: 'check' } : {}) }); };
    if (o.limitPx && o.side * (q.px - o.limitPx) > 0) return cancel(M('超出可接受價格'));
    const why = this.whyNoOpen(o.mkt, o.side) ?? this.whyLimits(o.acct, o.mkt, o.side, o.notional, o.id, !!o.legacy); if (why) return cancel(why);
    let { stop, tp = null, rate } = o;
    if (o.rest) {
      stop = o.stopPct === null ? null : r6(q.px * (1 - o.side * o.stopPct)); tp = o.tpPct === null ? null : r6(q.px * (1 + o.side * o.tpPct));
      if (o.cover) { // 重新報價：較低就用較低，超過上限就整張取消
        const w = this.whyNoCover(o.mkt) ?? this.whyCoverLimits(o.acct, o.side, o.notional, o.id, !!o.legacy); if (w) return cancel(w);
        rate = feeRateFromVar(s.var[o.mkt]); if (rate > o.rateCap + 1e-12) return cancel(M('復活費率 {0}%，超過你的上限 {1}%', (rate * 100).toFixed(3), (o.rateCap * 100).toFixed(3)));
      }
    } else if (o.stop !== null) { const k = checkStop(o.side, q.px, o.stop); if (k.dist <= 0 || (o.cover && !k.ok)) return cancel(M('成交價使止損距離不符 1% 至 2%')); }
    if (tp !== null && o.side * (tp - q.px) <= 0) return cancel(M('成交價已經越過止盈價'));
    const res = o.rest ? r6(o.notional * rate) : o.hold.res, qty = o.notional / q.px, a = this.account(o.acct), fee = r6(this.tradeFee(o.mkt, o.side * qty, q.px));
    a.free = r6(a.free + o.hold.feeMax - fee + o.hold.res - res); a.reserved = r6(a.reserved + res);
    this.takeFee(fee);
    const p = s.pos[o.id] = {
      id: o.id, acct: o.acct, mkt: o.mkt, side: o.side, qty, entry: q.px, margin: o.hold.margin, lev: o.lev, stop, tp, status: 'open', openedAt: q.t, fees: fee, funding: 0,
      cover: o.cover ? { status: 'active', rate, reserved: res, soldAt: q.t, expires: q.t + P.cover.term, quoteId: o.quoteId, ...(o.legacy ? { legacy: true } : {}) } : null, noCoverAgain: o.cover,
    };
    s.arb.open.push({ m: o.mkt, side: o.side, px: q.px, t: q.t, nt: o.notional }); s.arb.vol += o.notional;
    this.emit('opened', { pos: p.id, acct: p.acct, mkt: p.mkt, side: p.side, qty, px: q.px, src: [q.a, q.b], receivedAt: o.at, pricedAt: q.t, fee, stop: p.stop, covered: !!p.cover, expires: p.cover?.expires, tp, ...(o.rest ? { rest: true, limit: o.price } : {}) });
    this.planHedge(o.mkt);
  }
  takeFee(f) { this.s.pool.cash += f; this.s.pnl.fees += f; }
  on_close({ id, acct, pos, frac = 1, limitPx }) {
    const p = this.s.pos[pos], c = { id, type: 'close', acct };
    if (!p || p.acct !== acct || p.status === 'closed') return this.reject(c, M('找不到倉位'));
    if (this.s.flags.pause) return this.reject(c, M('全面暫停中，最長 24 小時'));
    if (p.status === 'waiting') return this.reject(c, M('等待判定中，只能放棄並以止損價結束'));
    if (!(frac > 0 && frac <= 1)) return this.reject(c, M('減倉比例不正確'));
    this.s.orders[id] = { id, type: 'close', at: this.s.t, acct, pos, mkt: p.mkt, frac, limitPx: limitPx ?? null };
    this.emit('orderAccepted', { id, acct, at: this.s.t, eligibleAt: this.s.t + P.orderDelay });
  }
  on_giveUp({ id, acct, pos }) {
    const p = this.s.pos[pos]; if (!p || p.acct !== acct || p.status !== 'waiting') return this.reject({ id, type: 'giveUp', acct }, M('目前不在等待判定'));
    if (this.s.flags.pause) return this.reject({ id, type: 'giveUp', acct }, M('全面暫停中'));
    this.coverCost(p, this.px(p.mkt), false); this.close(p, p.stop, 'gaveUp', this.s.qp[p.mkt]);
  }
  on_moveStop({ id, acct, pos, stop }) {
    const p = this.s.pos[pos], c = { id, type: 'moveStop', acct };
    if (!p || p.acct !== acct || p.status !== 'open' || p.stopHit) return this.reject(c, M('目前不能改止損'));
    if (!this.fresh(p.mkt)) return this.reject(c, M('沒有合格價格'));
    if (stop !== null && !(p.side * (this.px(p.mkt) - stop) > 0)) return this.reject(c, M('止損價方向錯誤'));
    if (this.covered(p)) { p.cover.status = 'voided'; this.releaseFee(p); this.emit('coverVoided', { pos, acct, reason: M('自行移動止損') }); }
    p.stop = stop; this.emit('stopMoved', { pos, acct, stop });
  }
  /** 止盈：可設、可改、可取消（tp 為 null）；要在入場價與現價的獲利側。 */
  on_setTp({ id, acct, pos, tp }) {
    const p = this.s.pos[pos], c = { id, type: 'setTp', acct };
    if (!p || p.acct !== acct || p.stopHit || p.liq) return this.reject(c, M('目前不能改止盈'));
    if (tp === null) { if (!p.tp) return this.reject(c, M('沒有可取消的止盈')); p.tp = null; this.emit('tpCancelled', { pos, acct, mkt: p.mkt }); return; }
    if (!this.fresh(p.mkt)) return this.reject(c, M('沒有合格價格'));
    if (!(Number.isFinite(tp) && tp > 0 && p.side * (tp - p.entry) > 0 && p.side * (tp - this.px(p.mkt)) > 0)) return this.reject(c, M('止盈價須{0}入場價與現價', p.side > 0 ? M('高於') : M('低於')));
    p.tp = tp; this.emit('tpSet', { pos, acct, mkt: p.mkt, tp });
  }
  on_cancelCover({ id, acct, pos }) {
    const p = this.s.pos[pos]; if (!p || p.acct !== acct || p.cover?.status !== 'active' || p.status !== 'open') return this.reject({ id, type: 'cancelCover', acct }, M('沒有可取消的插針復活'));
    p.cover.status = 'cancelled'; this.releaseFee(p); this.emit('coverCancelled', { pos, acct });
  }
  on_addCover({ id, acct }) { return this.reject({ id, type: 'addCover', acct }, M('插針復活只能在開倉時選購，取消後不可重買')); }

  closeFee(p, qty, px, why) {
    if ((why === 'user' || why === 'tp') && this.s.t - p.openedAt < P.shortHold) return qty * px * P.feeShort;
    return this.tradeFee(p.mkt, -p.side * qty, px);
  }
  reduce(p, frac, q) {
    const qty = p.qty * frac, a = this.account(p.acct), pnl = p.side * qty * (q.px - p.entry), fee = this.closeFee(p, qty, q.px, 'user'), m = r6(p.margin * frac);
    if (p.cover?.reserved) { const r = r6(p.cover.reserved * frac); p.cover.reserved = r6(p.cover.reserved - r); a.reserved = r6(a.reserved - r); a.free = r6(a.free + r); }
    p.qty -= qty; p.margin = r6(p.margin - m); this.settle(p, m, pnl, fee); p.cut = r6((p.cut ?? 0) + pnl);
    this.emit('reduced', { pos: p.id, acct: p.acct, mkt: p.mkt, side: p.side, frac, px: q.px, pnl: r6(pnl), fee: r6(fee), net: r6(pnl - fee) });
    this.planHedge(p.mkt);
  }
  /** 賠付順序：保證金 → 緩衝層 → 自有資金 → 外部持有人 → 自動減倉。 */
  settle(p, margin, pnl, fee) {
    const s = this.s, a = this.account(p.acct); let net = margin + pnl - fee, collected = fee;
    if (pnl > 0) {
      const now = this.payNow(pnl); s.pool.cash -= now; a.free = r6(a.free + margin - fee + now);
      if (pnl - now > EPS) { s.payouts.push({ acct: p.acct, amt: pnl - now, at: s.t, mkt: p.mkt }); this.emit('payoutQueued', { acct: p.acct, amt: r6(pnl - now) }); }
    } else if (net >= 0) { s.pool.cash += -pnl; a.free = r6(a.free + net); } else {
      collected = Math.max(0, Math.min(fee, margin + pnl)); const short = Math.max(0, -(margin + pnl)); s.pool.cash += Math.min(-pnl, margin);
      if (short > 0) { s.pnl.badDebt += short; this.emit('shortfall', { pos: p.id, amt: r6(short) }); } // 穿倉併入池子當日淨虧損，再依緩衝層 → 自有資金 → 外部持有人承擔（lp.js）
    }
    this.takeFee(collected); p.fees += collected; a.realized = r6(a.realized + pnl - collected); s.pnl.trader += Math.max(pnl, -margin); return Math.max(0, -(margin + pnl)); // 超過保證金、由平台承擔的部分
  }
  close(p, px, why, q) {
    const s = this.s, pnl = p.side * p.qty * (px - p.entry), fee = this.closeFee(p, p.qty, px, why);
    this.releaseFee(p);
    if (why === 'secondStop' && q) { const gap = p.qty * p.side * (p.stop - (this.px(p.mkt) ?? p.stop)); this.s.coverDay -= gap; this.s.pnl.coverCost += gap; this.onSecond(p, gap); }
    p.closedAt = s.t; p.closePx = px; p.why = why; p.pnl = r6(pnl + (p.cash ?? 0) - (p.over ?? 0));
    const m = p.margin; let lq = 0, short; p.status = 'closed'; delete s.pos[p.id]; s.done[p.id] = p;
    // userNet 已排除本倉，手續費在排除前計好
    if (why === 'liquidation') {
      const left = m + pnl - fee, lf = Math.max(0, Math.min(left, p.qty * px * P.liqFee));
      short = this.settle(p, m, pnl, fee); lq = lf; if (lf) { const a = this.account(p.acct); a.free = r6(a.free - lf); const b = Math.min(lf, Math.max(0, P.bufTarget * this.nav() - s.pool.buffer)); s.pool.buffer += b; s.pool.cash += lf - b; } // 緩衝層滿了就留在池子
      if (m + pnl < 0) this.maybeAdl(p, px);
    } else short = this.settle(p, m, pnl, fee);
    // 整筆的扣費前損益與淨損益；淨損益等於這筆倉位讓總資產改變的金額
    const gross = r6((p.cut ?? 0) + p.pnl + short), net = r6(gross - p.fees - (p.cover?.feePaid ?? 0) - p.funding - lq);
    if (p.cover) p.cover.final = why; p.margin = 0;
    this.emit('closed', { pos: p.id, acct: p.acct, mkt: p.mkt, side: p.side, why, px, refPx: q?.px, src: q ? [q.a, q.b] : undefined, pnl: p.pnl, gross, net, fee: r6(fee), reviveFee: p.cover?.feePaid ?? 0, ...(p.cash !== undefined ? { cash: r6(p.cash) } : {}) });
    this.planHedge(p.mkt);
  }
  /** 池子現金不足才啟動。排序公開：獲利率 × 槓桿，由高到低；保障中部位永不選中。 */
  maybeAdl(bad, px) {
    if (this.s.pool.cash >= 0) return;
    const list = this.open((p) => p.mkt === bad.mkt && p.side === -bad.side && p.status === 'open' && !this.covered(p) && this.upnl(p, px) > 0)
      .sort((a, b) => (this.upnl(b, px) / b.margin * b.lev) - (this.upnl(a, px) / a.margin * a.lev) || (a.id < b.id ? -1 : 1));
    let need = -this.s.pool.cash;
    for (const p of list) {
      if (need <= EPS) break;
      const cut = Math.min(this.upnl(p, px), need), at = px - p.side * cut / p.qty; need -= cut; this.close(p, at, 'adl', this.s.qp[p.mkt]);
    }
    this.emit('adl', { covered: r6(-need) <= 0, remaining: r6(Math.max(0, need)) });
  }
  payNow(amt) {
    const s = this.s; s.paid = s.paid.filter((x) => s.t - x.t < P.HOUR);
    const room = Math.max(0, this.capBase() * P.payoutPerHour - sum(s.paid, (x) => x.amt)), now = Math.min(amt, room); if (now > 0) s.paid.push({ t: s.t, amt: now }); return now;
  }
  flushPayouts() {
    const s = this.s; if (s.flags.pause) return;
    while (s.payouts.length) {
      const x = s.payouts[0], n = s.t - x.at >= P.payoutMaxWait ? x.amt : this.payNow(x.amt); if (n <= 0) break;
      s.pool.cash -= n; const a = this.account(x.acct); a.free = r6(a.free + n); x.amt -= n; this.emit('payout', { acct: x.acct, amt: r6(n) }); if (x.amt <= 1e-6) s.payouts.shift(); else break;
    }
  }

  // ---- 對沖（外部執行器負責送單；引擎只認唯一編號的成交回報）----
  planHedge(m) {
    const s = this.s, h = s.hedge, px = this.px(m); if (!px) return;
    const inflight = sum(Object.values(h.orders).filter((o) => o.mkt === m && !o.done), (o) => o.qty - o.filled);
    const gap = this.hedgeTarget(m) - h.pos[m].qty, need = gap - inflight;
    if (Math.abs(gap) * px <= this.capBase() * P.hedgeBand + EPS) h.lagSince[m] = null;
    else { const dir = Math.sign(gap); if (!h.lagSince[m] || h.lagSince[m].dir !== dir) h.lagSince[m] = { t: s.t, dir }; }
    if (Math.abs(need) * px > this.capBase() * P.hedgeBand + EPS && !(inflight && Math.sign(need) !== Math.sign(inflight))) {
      const id = `H${++h.seq || (h.seq = 1)}-${m}`; h.orders[id] = { id, mkt: m, qty: need, filled: 0, done: false, at: s.t };
      this.emit('hedgeOrder', { id, mkt: m, qty: need, px });
    }
  }
  /** cum 為累計成交量：重送、亂序、重複都不會重複入帳。 */
  on_hedgeFill({ order, cum, px, done }) {
    const o = this.s.hedge.orders[order]; if (!o) return { ok: false, reason: this.s.hedge.doneIds?.includes(order) ? M('已入帳，忽略重送') : M('未知對沖單') };
    const d = cum - o.filled; if (Math.abs(cum) > Math.abs(o.qty) * (1 + 1e-9) || d * o.qty < 0) return done && !o.done ? (o.done = true, undefined) : undefined;
    if (d) { this.bookHedge(o.mkt, d, px); o.filled = cum; }
    if (done) o.done = true; if (Math.abs(o.filled - o.qty) < 1e-12) o.done = true;
    if (o.done) delete this.s.hedge.orders[order], (this.s.hedge.doneIds ??= []).push(order), this.s.hedge.doneIds.length > 500 && this.s.hedge.doneIds.shift();
    this.planHedge(o.mkt);
  }
  bookHedge(m, d, px) {
    const h = this.s.hedge, p = h.pos[m], cost = Math.abs(d) * px * P.hedgeCost; h.cash -= cost; this.s.pnl.hedge -= cost; this.s.pnl.hedgeFee = (this.s.pnl.hedgeFee ?? 0) - cost;
    if (p.qty * d >= 0) p.avg = (p.avg * p.qty + px * d) / (p.qty + d);
    else { const c = Math.min(Math.abs(d), Math.abs(p.qty)) * Math.sign(p.qty), g = c * (px - p.avg); h.cash += g; this.s.pnl.hedge += g; if (Math.abs(d) > Math.abs(p.qty)) p.avg = px; }
    p.qty += d; if (Math.abs(p.qty) < 1e-12) { p.qty = 0; p.avg = 0; }
  }
  on_hedgeConn({ up }) { if (this.s.hedge.connected !== up) { this.s.hedge.connected = up; this.emit('alert', { level: up ? 'info' : 'crit', msg: up ? M('對沖場所恢復連線') : M('對沖場所斷線，停止新倉與新保障') }); } }
  on_recon({ equity, hedgePos }) {
    const mine = this.hedgeEquity(), off = Math.abs(equity - mine) / this.capBase(), pos = this.mk.some((m) => Math.abs((hedgePos?.[m] ?? this.s.hedge.pos[m].qty) - this.s.hedge.pos[m].qty) * (this.px(m) ?? 0) > this.capBase() * P.reconStop);
    this.emit('recon', { mine: r6(mine), external: r6(equity), off });
    if ((off > P.reconStop || pos) && !this.s.flags.frozen) { this.s.flags.frozen = { reason: M('對帳差異超過 0.5%，停止新倉並凍結存提'), t: this.s.t }; this.emit('alert', { level: 'crit', msg: this.s.flags.frozen.reason }); }
  }

  // ---- 資金費：只採用官方結算值，拿不到就延後 ----
  snapFunding(k) {
    for (const m of this.mk) {
      if (k % (SPEC[m].fundH * P.HOUR) !== 0) continue; // 只在這個市場的結算時刻拍
      if (!this.s.funding.done[m + k]) this.s.funding.snaps[m + k] = { mkt: m, time: k, hedge: this.s.hedge.pos[m].qty, pos: this.open((p) => p.mkt === m).map((p) => ({ id: p.id, q: p.side * p.qty })) };
    }
  }
  on_fundingRate({ mkt, rate }) { this.s.funding.rate[mkt] = rate; }
  on_funding({ mkt, time, rate, mark }) {
    const f = this.s.funding, k = mkt + time; if (f.done[k]) return this.emit('duplicate', { cmd: 'funding', id: k }), { ok: false };
    const sn = f.snaps[k]; f.done[k] = { rate, mark }; if (!sn) return; delete f.snaps[k];
    for (const x of sn.pos) { const p = this.find(x.id), owe = x.q * mark * rate; if (p.status === 'waiting') p.cover.fundingOwed += owe; else if (p.cover?.trigAt <= time && p.status === 'closed' && ['notRevived', 'gaveUp'].includes(p.why)) continue; else this.chargeFunding(p, owe); }
    const hx = sn.hedge * mark * rate; this.s.hedge.cash -= hx; this.s.pnl.funding -= hx; this.s.pnl.hedgeFunding = (this.s.pnl.hedgeFunding ?? 0) - hx;
    this.emit('funding', { mkt, time, rate, mark });
  }
  chargeFunding(p, owe) {
    const a = this.account(p.acct); let paid = owe;
    if (owe > 0) { const x = Math.min(owe, a.free); a.free = r6(a.free - x); let rest = owe - x; if (p.status !== 'closed') { const y = Math.min(rest, p.margin); p.margin = r6(p.margin - y); rest -= y; } if (rest > EPS) { a.debt += rest; this.s.pnl.badDebt += rest; } paid = owe - rest; } else a.free = r6(a.free - owe);
    this.s.pool.cash += paid; this.s.pnl.funding += paid; p.funding += paid;
  }

  // ---- 風控 ----
  checkBreakers() {
    const s = this.s, loss = 1 - (this.nav() - this.coinPnlAll() + (s.dayCoin ?? 0)) / s.dayStart, // 不算池內 BTC、ETH 的漲跌
       lv = P.breaker.filter((x) => loss >= x).length;
    if (lv <= s.breakerDone) return; s.breakerDone = lv; const r = (m) => ({ reason: M('池子當日虧損 {0}%：{1}', (loss * 100).toFixed(2), m), t: s.t, confirms: [] });
    s.flags.halved ??= r(M('上限減半')); if (lv >= 2) s.flags.reduceOnly ??= r(M('只准平倉')); if (lv >= 3) this.pause(M('池子當日虧損達 6%'), 3);
    s.breaker = lv; this.emit('alert', { level: 'crit', msg: M('第 {0} 級熔斷', lv) });
  }
  pause(reason, need = 1) { if (!this.s.flags.pause) { this.s.flags.pause = { reason, t: this.s.t, until: this.s.t + P.pauseMax, confirms: [], need }; this.emit('alert', { level: 'crit', msg: M('全面暫停：{0}', reason) }); } }
  unpause(why) {
    this.s.flags.pause = null; this.emit('unpaused', { why });
    for (const p of this.open((p) => p.status === 'waiting' && p.cover.judge)) this.judge(p); // 補判定：用到期後第一個已記錄的合格價格
  }
  /** 收緊：一人立即生效。 */
  on_tighten({ who, what, reason = M('人工收緊') }) {
    const f = { reason: `${reason}（${who}）`, t: this.s.t, confirms: [], need: 1 };
    if (what === 'pause') this.pause(f.reason, 3); else if (['stopSale', 'stopOpen', 'reduceOnly', 'halved'].includes(what)) this.s.flags[what] ??= f; else return { ok: false, reason: M('未知動作') };
    this.emit('control', { who, what, dir: 'tighten' });
  }
  /** 放寬：減半 1 人、只准平倉 2 人、暫停與凍結 3 人；同一人不可重複。 */
  on_loosen({ who, what }) {
    const f = this.s.flags[what]; if (!f) return { ok: false, reason: M('未啟用') };
    const need = { halved: 1, stopSale: 1, stopOpen: 1, reduceOnly: 2, pause: 3, frozen: 3 }[what];
    if (!f.confirms.includes(who)) f.confirms.push(who); this.emit('control', { who, what, dir: 'loosen', have: f.confirms.length, need });
    if (f.confirms.length < need) return { ok: true, pending: need - f.confirms.length }; if (what === 'pause') this.unpause(M('多人確認')); else this.s.flags[what] = null; return { ok: true };
  }
  on_tick() { for (const m of this.mk) this.planHedge(m); }

  // ---- 防套利 ----
  markArb(m, q) {
    const A = this.s.arb; if (!A.open.length) return;
    A.open = A.open.filter((x) => { if (x.m !== m) return true; const g = x.side * (q.px / x.px - 1) * x.nt;
      if (!x.d5 && q.t - x.t >= 5000) { x.d5 = 1; A.m5 += g; this.emit('markout', { mkt: m, sec: 5, bps: g / x.nt * 1e4 }); }
      if (q.t - x.t >= 60_000) { A.m60 += g; this.emit('markout', { mkt: m, sec: 60, bps: g / x.nt * 1e4 }); return false; } return true; });
    if (!A.alert && A.vol >= P.arbMinVol && A.m5 / A.vol > P.arbLimit) { A.alert = true; this.emit('alert', { level: 'crit', msg: M('短線套利損失超過成交量 0.01%') }); }
  }

  /** 守恆檢查：所有現金變動加總必須對得上。 */
  cashTotal() { const s = this.s; return s.pool.cash + s.pool.buffer + (s.coin?.net.BTC ?? 0) + (s.coin?.net.ETH ?? 0) + s.pool.inTransit + (s.lp?.escrow ?? 0) + s.hedge.cash + sum(Object.values(s.acct), (a) => a.free + a.reserved) + sum(this.open(), (p) => p.margin) + sum(Object.values(s.orders).filter((o) => o.hold), (o) => o.hold.margin + o.hold.feeMax + o.hold.res); }
}
export { worstCase };
Object.assign(Engine.prototype, lpMethods);
