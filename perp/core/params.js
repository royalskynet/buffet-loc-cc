// 所有門檻集中在這裡。PRD 章節標在行尾；ASSUME 代表 PRD 沒寫、由實作補上的假設。
export const P = {
  VERSION: 'fee-v1:2.5*0.4*sqrt(mean(r^2,1440)*15)',
  MIN: 60_000, HOUR: 3_600_000, DAY: 86_400_000,
  MARKETS: ['BTC', 'ETH', 'SOL', 'XAU', 'XAG', 'CL', 'SPY', 'QQQ', 'NVDA'],
  COINS: ['BTC', 'ETH'],                                     // 池內只持這兩種幣；其餘只做合約
  poolStart: 25_000, poolCash: 15_000, hedgeCash: 10_000, // 6.1
  maxLev: 5, mmr: 0.05,                                    // 7
  feeWorse: 0.0008, feeBetter: 0.0004,                     // 1
  feeShort: 0.0012, shortHold: 3 * 60_000,                 // 5.2
  orderDelay: 1000, orderTimeout: 10_000,                  // 5.1
  limitTerm: 24 * 3_600_000,                               // 限價單 24 小時沒成交就取消
  maxAge: 3000, maxDevOpen: 0.001, maxDevPause: 0.003,     // 7
  clockSkew: 500,                                          // ASSUME：傳輸與時鐘誤差，超過即視為未來時間
  hedgeBand: 0.01, hedgeWarn: 30_000, hedgeStop: 60_000,   // 5.1
  hedgeCost: 0.0005,                                       // 10：手續費 0.04% + 滑價 0.01%
  sideCap: 0.5, netCapAll: 0.3, netCapMkt: 0.2, acctCap: 0.04, // 7
  fundingStop: 0.001,                                      // 6.4
  payoutPerHour: 0.03, payoutMaxWait: 24 * 3_600_000,      // 7
  reconStop: 0.005,                                        // 6.2
  minPoolCashRatio: 0.5,                                   // 6.2：鏈上現金低於池子 50% 停止加倉
  fastMove: 0.01, volSpike: 3,                             // 2.6 / 5.2
  breaker: [0.02, 0.04, 0.06], pauseMax: 24 * 3_600_000,   // 7.1
  cover: {
    term: 24 * 3_600_000, wait: 15 * 60_000, minDist: 0.01, maxDist: 0.02,
    mult: 2.5, k: 0.4, waitMin: 15, volN: 1440, quoteTtl: 30_000, volStale: 10 * 60_000, // quoteTtl ASSUME
    acct: 0.04, side: 0.4, total: 0.6, reserve: 0.10, reserveMax: 0.06, // 6.6.1：每張鎖名目 10%，全賣滿 60% 時共 6%
   
    capMult: 1.25, // 限價單的復活費上限 = 下單當下報價費率 × 這個倍數
    dayLoss: 0.01, macroWin: 30 * 60_000, hedgeWeight: 0.5,
  },
  mix: { BTC: .25, ETH: .15, hedge: .4, pay: .1, vault: .1 }, mixOff: .05, // 6.6.5：池內資產目標占比；偏離 5 個百分點就再平衡
  coinCost: 0.0005,                                        // ASSUME：再平衡買賣 BTC、ETH 的成本；第一次配置不計
  lpFee: 0.002, payMax: 2500, prep: 3_600_000,             // 6.6.5：買賣各 0.20%、即時額度 $2,500；prep ASSUME：到期前 1 小時開始備款
  buffer: 2500, bufTarget: .1, bufCut: .2,                 // 6.6.6：緩衝層起始 $2,500、目標池子 10%、沒滿時撥入池子手續費 20%
  lpWait: [[.1, 24], [.05, 48], [0, 72]],                  // 6.6.6：送出時的緩衝率 → 超額部分等幾小時
  liqFee: 0.005,                                           // ASSUME：PRD 只說清算費進緩衝，沒定費率
  arbLimit: 0.0001, arbMinVol: 10_000,                     // G5；最低樣本量為 ASSUME
};

// 各市場規格：sym 主來源交易對、b 第二來源、cover 有沒有插針復活、maxLev 槓桿上限、
// capK 單戶與單一市場淨部位上限係數、fundH 資金費結算間隔（小時）。
export const SPEC = {
  BTC:  { sym: 'BTCUSDC',  b: 'coinbase', cover: true,  maxLev: 5, capK: 1,   fundH: 8 },
  ETH:  { sym: 'ETHUSDC',  b: 'coinbase', cover: true,  maxLev: 5, capK: 1,   fundH: 8 },
  SOL:  { sym: 'SOLUSDT',  b: 'bybit',    cover: false, maxLev: 5, capK: .5,  fundH: 8 },
  XAU:  { sym: 'XAUUSDT',  b: 'bybit',    cover: false, maxLev: 5, capK: .5,  fundH: 4 },
  XAG:  { sym: 'XAGUSDT',  b: 'bybit',    cover: false, maxLev: 5, capK: .5,  fundH: 4 },
  CL:   { sym: 'CLUSDT',   b: 'bybit',    cover: false, maxLev: 5, capK: .5,  fundH: 4 },
  SPY:  { sym: 'SPYUSDT',  b: 'bybit',    cover: false, maxLev: 5, capK: .5,  fundH: 8 },
  QQQ:  { sym: 'QQQUSDT',  b: 'bybit',    cover: false, maxLev: 5, capK: .5,  fundH: 8 },
  NVDA: { sym: 'NVDAUSDT', b: 'bybit',    cover: false, maxLev: 2, capK: .2,  fundH: 8 },
};

// PRD 2.8 回測表，只用來估計「已售保障的預期虧損」與頁面揭露。
export const BACKTEST = {
  BTC: { 1: { trig: .579, revive: .578, retouch: .846, fee: .00240, cost: .00168 }, 2: { trig: .311, revive: .558, retouch: .805, fee: .00253, cost: .00198 } },
  ETH: { 1: { trig: .679, revive: .592, retouch: .856, fee: .00323, cost: .00216 }, 2: { trig: .433, revive: .573, retouch: .807, fee: .00338, cost: .00267 } },
};
