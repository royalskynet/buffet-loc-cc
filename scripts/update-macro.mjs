import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const MAX_TITLE_LENGTH = 120;
export const MAX_BODY_LENGTH = 300;

export function charLength(str) {
  return Array.from(str).length;
}

export function bodyCharLength(str) {
  return Array.from(String(str).replace(/\s+/g, '')).length;
}

export function isValidIsoDate(value) {
  if (typeof value !== 'string') return false;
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

export function isValidOptionalUrl(url) {
  if (typeof url !== 'string' || !url.startsWith('https://') || /\s/.test(url)) {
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
    Boolean(parsed.hostname) &&
    !parsed.username &&
    !parsed.password
  );
}

export function validateMacroInput(input) {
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
  if (bodyCharLength(body) > MAX_BODY_LENGTH) {
    throw new Error(`body must be <= ${MAX_BODY_LENGTH} non-whitespace characters`);
  }

  if (typeof input.data_date !== 'string') {
    throw new Error('data_date must be a string');
  }
  const dataDate = input.data_date.trim();
  if (!isValidIsoDate(dataDate)) {
    throw new Error('data_date must be a valid YYYY-MM-DD date');
  }

  if (input.url != null && typeof input.url !== 'string') {
    throw new Error('url must be a string');
  }
  const url = input.url == null ? '' : input.url.trim();
  if (url && !isValidOptionalUrl(url)) {
    throw new Error('url must be a valid https:// URL without whitespace or credentials');
  }

  const record = { title, date, body, data_date: dataDate };
  if (url) {
    record.url = url;
  }
  return record;
}

export function writeMacroLatest(input, outputPath) {
  const record = validateMacroInput(input);
  if (fs.existsSync(outputPath)) {
    let existing = null;
    try {
      existing = JSON.parse(fs.readFileSync(outputPath, 'utf8'));
    } catch {
      existing = null;
    }
    if (
      existing &&
      typeof existing.date === 'string' &&
      isValidIsoDate(existing.date) &&
      record.date < existing.date
    ) {
      throw new Error(
        `date (${record.date}) must not be older than existing latest.json (${existing.date})`
      );
    }
  }
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, `${JSON.stringify(record, null, 2)}\n`, 'utf8');
  return record;
}

function main() {
  const outputPath = process.env.MACRO_OUT
    ? path.resolve(process.env.MACRO_OUT)
    : path.resolve(process.cwd(), 'macro/latest.json');

  const record = writeMacroLatest(
    {
      title: process.env.MACRO_TITLE ?? '',
      date: process.env.MACRO_DATE ?? '',
      body: process.env.MACRO_BODY ?? '',
      data_date: process.env.MACRO_DATA_DATE ?? '',
      url: process.env.MACRO_URL ?? ''
    },
    outputPath
  );

  process.stdout.write(`Wrote ${outputPath} (${record.date}, data_date=${record.data_date})\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    main();
  } catch (err) {
    process.stderr.write(`Error: ${err.message}\n`);
    process.exit(1);
  }
}
