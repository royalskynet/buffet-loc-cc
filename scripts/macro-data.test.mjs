import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MIN_SUCCESS_COUNT,
  buildChartUrl,
  formatDateInTimeZone,
  parseChartResponse,
  fetchMacroFacts,
  formatFactList
} from './macro-data.mjs';

function makeYahooPayload({ timestamps, closes, timeZone = 'America/New_York' }) {
  return {
    chart: {
      result: [
        {
          meta: { exchangeTimezoneName: timeZone },
          timestamp: timestamps,
          indicators: {
            quote: [{ close: closes }]
          }
        }
      ]
    }
  };
}

test('buildChartUrl encodes special characters in Yahoo symbols', () => {
  assert.equal(
    buildChartUrl('^GSPC'),
    'https://query1.finance.yahoo.com/v8/finance/chart/%5EGSPC?range=5d&interval=1d'
  );
  assert.equal(
    buildChartUrl('TWD=X'),
    'https://query1.finance.yahoo.com/v8/finance/chart/TWD%3DX?range=5d&interval=1d'
  );
});

test('formatDateInTimeZone converts unix timestamp using market timezone', () => {
  const ts = Date.UTC(2026, 11, 17, 1, 0, 0) / 1000;
  assert.equal(formatDateInTimeZone(ts, 'America/New_York'), '2026-12-16');
  assert.equal(formatDateInTimeZone(ts, 'Asia/Taipei'), '2026-12-17');
  assert.equal(formatDateInTimeZone(ts, 'UTC'), '2026-12-17');
  assert.equal(formatDateInTimeZone(ts, 'Invalid/Zone'), '2026-12-17');
});

test('parseChartResponse picks last two non-null closes and calculates change_pct', () => {
  const payload = makeYahooPayload({
    timestamps: [1797120000, 1797206400, 1797292800, 1797379200, 1797465600],
    closes: [100, 102, 100, null, 105.5],
    timeZone: 'UTC'
  });
  const parsed = parseChartResponse(payload, {
    symbol: 'BTC-USD',
    label: 'BTC',
    changeType: 'change_pct'
  });
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.item, {
    symbol: 'BTC-USD',
    label: 'BTC',
    close: 105.5,
    change_pct: 5.5,
    date: formatDateInTimeZone(1797465600, 'UTC')
  });
  assert.equal('change' in parsed.item, false);
});

test('parseChartResponse calculates absolute change for ^VIX and ^TNX', () => {
  const payload = makeYahooPayload({
    timestamps: [1797340800, 1797427200],
    closes: [4.839, 4.895],
    timeZone: 'America/Chicago'
  });
  const parsed = parseChartResponse(payload, {
    symbol: '^TNX',
    label: 'US 10Y',
    changeType: 'change'
  });
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.item, {
    symbol: '^TNX',
    label: 'US 10Y',
    close: 4.9,
    change: 0.06,
    date: formatDateInTimeZone(1797427200, 'America/Chicago')
  });
  assert.equal('change_pct' in parsed.item, false);
});

test('fetchMacroFacts degrades partial failures to null and formats fact list with dates', async () => {
  const failedSymbols = new Set(['^VIX', 'ETH-USD']);
  const fetchImpl = async (url, init) => {
    assert.equal(init.headers['User-Agent'], 'Mozilla/5.0');
    const symbol = decodeURIComponent(url.split('/chart/')[1].split('?')[0]);
    if (failedSymbols.has(symbol)) {
      if (symbol === '^VIX') {
        return { ok: false, status: 500, json: async () => ({}) };
      }
      throw new Error('network timeout');
    }
    return {
      ok: true,
      status: 200,
      json: async () =>
        makeYahooPayload({
          timestamps: [1797345000, 1797431400],
          closes: [100, 102],
          timeZone: 'America/New_York'
        })
    };
  };

  const now = new Date('2026-12-17T00:00:00.000Z');
  const { snapshot, successCount, failures } = await fetchMacroFacts({ fetchImpl, now });

  assert.equal(successCount, 7);
  assert.equal(failures.length, 2);

  const vix = snapshot.groups[0].items.find((i) => i.symbol === '^VIX');
  assert.deepEqual(vix, {
    symbol: '^VIX',
    label: 'VIX',
    close: null,
    change: null,
    date: null
  });

  const text = formatFactList(snapshot);
  assert.match(text, /S&P 500 \(\^GSPC\): 102 \(\+2\.00%\) \[date: 2026-12-16\]/);
  assert.match(text, /VIX \(\^VIX\): N\/A \(date: N\/A\)/);
});

test('fetchMacroFacts throws when fewer than 5 symbols succeed', async () => {
  const okSymbols = new Set(['^GSPC', '^IXIC', '^TWII', 'BTC-USD']); // 4 < 5
  const fetchImpl = async (url) => {
    const symbol = decodeURIComponent(url.split('/chart/')[1].split('?')[0]);
    if (!okSymbols.has(symbol)) {
      return { ok: false, status: 503, json: async () => ({}) };
    }
    return {
      ok: true,
      status: 200,
      json: async () =>
        makeYahooPayload({
          timestamps: [1797345000, 1797431400],
          closes: [200, 198],
          timeZone: 'UTC'
        })
    };
  };

  await assert.rejects(
    () => fetchMacroFacts({ fetchImpl }),
    new RegExp(`Only 4 symbols succeeded \\(minimum ${MIN_SUCCESS_COUNT} required\\)`)
  );
});
