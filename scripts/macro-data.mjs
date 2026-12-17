import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const YAHOO_CHART_BASE = 'https://query1.finance.yahoo.com/v8/finance/chart/';
export const USER_AGENT = 'Mozilla/5.0';
export const MIN_SUCCESS_COUNT = 5;
export const FETCH_TIMEOUT_MS = 15000;

export const GROUPS_CONFIG = Object.freeze([
  {
    key: 'us',
    title: 'US Markets & Macro',
    items: [
      { symbol: '^GSPC', label: 'S&P 500', changeType: 'change_pct' },
      { symbol: '^IXIC', label: 'Nasdaq', changeType: 'change_pct' },
      { symbol: '^VIX', label: 'VIX', changeType: 'change' },
      { symbol: '^TNX', label: 'US 10Y', changeType: 'change' }
    ]
  },
  {
    key: 'tw',
    title: 'Taiwan',
    items: [
      { symbol: '^TWII', label: 'TAIEX', changeType: 'change_pct' },
      { symbol: 'TSM', label: 'TSM ADR', changeType: 'change_pct' },
      { symbol: 'TWD=X', label: 'USD/TWD', changeType: 'change_pct' }
    ]
  },
  {
    key: 'crypto',
    title: 'Crypto',
    items: [
      { symbol: 'BTC-USD', label: 'BTC', changeType: 'change_pct' },
      { symbol: 'ETH-USD', label: 'ETH', changeType: 'change_pct' }
    ]
  }
]);

export function roundTo(value, decimals = 2) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const shifted = Number(`${value}e${decimals}`);
  const rounded = Number.isFinite(shifted)
    ? Math.round(shifted) / 10 ** decimals
    : Number(value.toFixed(decimals));
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function formatDateInTimeZone(unixSeconds, timeZone) {
  if (typeof unixSeconds !== 'number' || !Number.isFinite(unixSeconds)) return null;
  const date = new Date(unixSeconds * 1000);
  if (Number.isNaN(date.getTime())) return null;
  const tz = typeof timeZone === 'string' && timeZone.trim() ? timeZone.trim() : 'UTC';
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(date);
    const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    if (map.year && map.month && map.day) {
      return `${map.year}-${map.month}-${map.day}`;
    }
  } catch {
    // Fall back to UTC date below
  }
  return date.toISOString().slice(0, 10);
}

export function buildNullItem(itemConfig) {
  return {
    symbol: itemConfig.symbol,
    label: itemConfig.label,
    close: null,
    [itemConfig.changeType]: null,
    date: null
  };
}

export function parseChartResponse(payload, itemConfig) {
  const result = payload?.chart?.result?.[0];
  const timestamps = result?.timestamp;
  const closes = result?.indicators?.quote?.[0]?.close;
  const timeZone = result?.meta?.exchangeTimezoneName;

  if (!Array.isArray(timestamps) || !Array.isArray(closes)) {
    return { ok: false, item: buildNullItem(itemConfig) };
  }

  const validPoints = [];
  const len = Math.min(timestamps.length, closes.length);
  for (let i = 0; i < len; i++) {
    const ts = timestamps[i];
    const close = closes[i];
    if (
      typeof ts === 'number' &&
      Number.isFinite(ts) &&
      typeof close === 'number' &&
      Number.isFinite(close)
    ) {
      validPoints.push({ ts, close });
    }
  }

  if (validPoints.length === 0) {
    return { ok: false, item: buildNullItem(itemConfig) };
  }

  const curr = validPoints[validPoints.length - 1];
  const prev = validPoints.length >= 2 ? validPoints[validPoints.length - 2] : null;
  const close = roundTo(curr.close, 2);
  const date = formatDateInTimeZone(curr.ts, timeZone);

  let delta = null;
  if (prev) {
    if (itemConfig.changeType === 'change') {
      delta = roundTo(curr.close - prev.close, 2);
    } else if (prev.close !== 0) {
      delta = roundTo(((curr.close - prev.close) / prev.close) * 100, 2);
    }
  }

  return {
    ok: true,
    item: {
      symbol: itemConfig.symbol,
      label: itemConfig.label,
      close,
      [itemConfig.changeType]: delta,
      date
    }
  };
}

export function buildChartUrl(symbol) {
  return `${YAHOO_CHART_BASE}${encodeURIComponent(symbol)}?range=5d&interval=1d`;
}

export async function fetchSymbol(itemConfig, options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? FETCH_TIMEOUT_MS;
  const url = buildChartUrl(itemConfig.symbol);
  try {
    const res = await fetchImpl(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout
        ? AbortSignal.timeout(timeoutMs)
        : undefined
    });
    if (!res || !res.ok) {
      return {
        ok: false,
        item: buildNullItem(itemConfig),
        error: `HTTP ${res ? res.status : 'unknown'}`
      };
    }
    const payload = await res.json();
    const parsed = parseChartResponse(payload, itemConfig);
    if (!parsed.ok) {
      return { ok: false, item: parsed.item, error: 'no valid close data' };
    }
    return parsed;
  } catch (err) {
    return {
      ok: false,
      item: buildNullItem(itemConfig),
      error: err instanceof Error ? err.message : String(err)
    };
  }
}

export async function fetchMacroFacts(options = {}) {
  const groupsConfig = options.groupsConfig ?? GROUPS_CONFIG;
  const now = options.now instanceof Date ? options.now : new Date();
  const minSuccess = options.minSuccess ?? MIN_SUCCESS_COUNT;
  let successCount = 0;
  const failures = [];

  const groups = await Promise.all(
    groupsConfig.map(async (group) => {
      const results = await Promise.all(
        group.items.map((itemConfig) => fetchSymbol(itemConfig, options))
      );
      const items = results.map((result, idx) => {
        if (result.ok) {
          successCount += 1;
        } else {
          failures.push({
            symbol: group.items[idx].symbol,
            error: result.error ?? 'failed'
          });
        }
        return result.item;
      });
      return { key: group.key, items };
    })
  );

  if (successCount < minSuccess) {
    throw new Error(
      `Only ${successCount} symbols succeeded (minimum ${minSuccess} required)`
    );
  }

  return {
    snapshot: {
      generated_at: now.toISOString(),
      groups
    },
    successCount,
    failures
  };
}

function formatSigned(value, suffix = '') {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'N/A';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}${suffix}`;
}

export function formatFactList(snapshot) {
  const lines = [`Market Facts (${snapshot.generated_at})`, 'Source: Yahoo Finance', ''];
  for (const group of snapshot.groups) {
    lines.push(`[${group.key}]`);
    for (const item of group.items) {
      if (item.close == null) {
        lines.push(`- ${item.label} (${item.symbol}): N/A (date: N/A)`);
        continue;
      }
      const changeText = Object.prototype.hasOwnProperty.call(item, 'change')
        ? formatSigned(item.change)
        : formatSigned(item.change_pct, '%');
      const dateText = item.date ?? 'N/A';
      lines.push(`- ${item.label} (${item.symbol}): ${item.close} (${changeText}) [date: ${dateText}]`);
    }
    lines.push('');
  }
  return `${lines.join('\n').trimEnd()}\n`;
}

async function main() {
  const asJson = process.argv.includes('--json');
  const { snapshot, failures } = await fetchMacroFacts();
  if (failures.length > 0) {
    for (const failure of failures) {
      process.stderr.write(`Warning: ${failure.symbol} failed (${failure.error})\n`);
    }
  }
  if (asJson) {
    process.stdout.write(`${JSON.stringify(snapshot, null, 2)}\n`);
  } else {
    process.stdout.write(formatFactList(snapshot));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((err) => {
    process.stderr.write(`Error: ${err.message}\n`);
    process.exit(1);
  });
}
