import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const BINANCE_PREFIXES = [
  'https://www.binance.com/',
  'https://app.binance.com/'
];
export const BINANCE_HOSTNAMES = new Set([
  'www.binance.com',
  'app.binance.com'
]);
export const MAX_TITLE_LENGTH = 120;
export const MAX_BODY_LENGTH = 600;

export function isValidBinanceUrl(url) {
  if (typeof url !== 'string' || !url || /\s/.test(url)) {
    return false;
  }
  if (!BINANCE_PREFIXES.some((prefix) => url.startsWith(prefix) && url.length > prefix.length)) {
    return false;
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  return (
    parsed.protocol === 'https:' &&
    BINANCE_HOSTNAMES.has(parsed.hostname) &&
    !parsed.username &&
    !parsed.password &&
    !parsed.port
  );
}

function charLength(str) {
  return Array.from(str).length;
}

function isValidIsoDate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

export function validateBafeiInput(input) {
  if (!input || typeof input !== 'object') {
    throw new Error('input must be an object');
  }

  if (typeof input.title !== 'string') {
    throw new Error('title must be a string');
  }
  const title = input.title.trim();
  if (!title) {
    throw new Error('title is required');
  }
  if (charLength(title) > MAX_TITLE_LENGTH) {
    throw new Error(`title must be <= ${MAX_TITLE_LENGTH} characters`);
  }

  if (typeof input.date !== 'string') {
    throw new Error('date must be a string');
  }
  const date = input.date.trim();
  if (!isValidIsoDate(date)) {
    throw new Error('date must be a valid YYYY-MM-DD date');
  }

  if (typeof input.body !== 'string') {
    throw new Error('body must be a string');
  }
  const body = input.body.replace(/\r\n/g, '\n').trim();
  if (!body) {
    throw new Error('body is required');
  }
  if (charLength(body) > MAX_BODY_LENGTH) {
    throw new Error(`body must be <= ${MAX_BODY_LENGTH} characters`);
  }

  if (input.url != null && typeof input.url !== 'string') {
    throw new Error('url must be a string');
  }
  const url = input.url == null ? '' : input.url.trim();
  if (url) {
    if (/\s/.test(url)) {
      throw new Error('url must not contain whitespace');
    }
    if (!isValidBinanceUrl(url)) {
      throw new Error(`url must start with ${BINANCE_PREFIXES.join(' or ')}`);
    }
  }

  return { title, date, body, url };
}

export function writeBafeiLatest(input, outputPath) {
  const record = validateBafeiInput(input);
  if (fs.existsSync(outputPath)) {
    let existing = null;
    try {
      existing = JSON.parse(fs.readFileSync(outputPath, 'utf8'));
    } catch {
      existing = null;
    }
    if (existing && typeof existing.date === 'string' && isValidIsoDate(existing.date) && record.date < existing.date) {
      throw new Error(`date (${record.date}) must not be older than existing latest.json (${existing.date})`);
    }
  }
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, `${JSON.stringify(record, null, 2)}\n`, 'utf8');
  return record;
}

function main() {
  const outputPath = process.env.BAFEI_OUT
    ? path.resolve(process.env.BAFEI_OUT)
    : path.resolve(process.cwd(), 'bafei/latest.json');

  const record = writeBafeiLatest(
    {
      title: process.env.BAFEI_TITLE ?? '',
      date: process.env.BAFEI_DATE ?? '',
      body: process.env.BAFEI_BODY ?? '',
      url: process.env.BAFEI_URL ?? ''
    },
    outputPath
  );

  process.stdout.write(`Wrote ${outputPath} (${record.date})\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    main();
  } catch (err) {
    process.stderr.write(`Error: ${err.message}\n`);
    process.exit(1);
  }
}
