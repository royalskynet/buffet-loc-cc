import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import {
  isValidBinanceUrl,
  validateBafeiInput,
  writeBafeiLatest,
  MAX_TITLE_LENGTH,
  MAX_BODY_LENGTH
} from './update-bafei.mjs';

const SCRIPT_PATH = path.resolve(import.meta.dirname, 'update-bafei.mjs');
const SITE_JS_PATH = path.resolve(import.meta.dirname, '..', 'site.js');

const VALID_URLS = [
  'https://www.binance.com/zh-TC/square/post/123456',
  'https://app.binance.com/uni-qr/cpos/123456789?r=ABC123&l=zh-CN'
];

const INVALID_URLS = [
  'https://www.binance.com/',
  'https://app.binance.com/',
  'https://evil.example/post/1',
  'http://www.binance.com/square/post/1',
  'http://app.binance.com/uni-qr/cpos/123456?r=ABC&l=zh-CN',
  'https://www.binance.com.evil.example/post/1',
  'https://app.binance.com.evil.com/uni-qr/cpos/123456',
  'https://www.binance.com@evil.com/',
  'https://app.binance.com@evil.com/uni-qr/cpos/123456',
  'https://www.binance.com/square/post/1 with space',
  'javascript:alert(1)'
];

test('validateBafeiInput accepts valid payload with www.binance.com and app.binance.com URLs', () => {
  for (const url of VALID_URLS) {
    const record = validateBafeiInput({
      title: '  八啡說｜今日觀察  ',
      date: '2026-12-17',
      body: '第一段\r\n第二段',
      url
    });
    assert.deepEqual(record, {
      title: '八啡說｜今日觀察',
      date: '2026-12-17',
      body: '第一段\n第二段',
      url
    });
    assert.equal(isValidBinanceUrl(url), true);
  }
});

test('validateBafeiInput accepts empty or omitted url', () => {
  assert.equal(
    validateBafeiInput({ title: '標題', date: '2026-12-17', body: '內文', url: '' }).url,
    ''
  );
  assert.equal(
    validateBafeiInput({ title: '標題', date: '2026-12-17', body: '內文' }).url,
    ''
  );
});

test('validateBafeiInput rejects invalid URLs', () => {
  for (const url of INVALID_URLS) {
    assert.equal(isValidBinanceUrl(url), false, `expected isValidBinanceUrl false for ${url}`);
    assert.throws(
      () => validateBafeiInput({ title: '標題', date: '2026-12-17', body: '內文', url }),
      /url/,
      `expected rejection for ${url}`
    );
  }
});

async function runSiteBafeiCard(payload) {
  const source = fs.readFileSync(SITE_JS_PATH, 'utf8');
  const attrs = new Map();
  const linkEl = {
    hidden: true,
    setAttribute(name, value) {
      attrs.set(name, value);
    },
    getAttribute(name) {
      return attrs.get(name) ?? null;
    }
  };
  const dateEl = { hidden: true, textContent: '' };
  const titleEl = { textContent: '' };
  const bodyEl = { textContent: '' };
  const card = {
    querySelector(selector) {
      if (selector === '[data-bafei-date]') return dateEl;
      if (selector === '[data-bafei-title]') return titleEl;
      if (selector === '[data-bafei-body]') return bodyEl;
      if (selector === '[data-bafei-link]') return linkEl;
      return null;
    }
  };

  const sandbox = {
    URL,
    window: {
      fetch() {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(payload)
        });
      }
    },
    document: {
      documentElement: {
        getAttribute: () => null,
        setAttribute: () => {},
        hasAttribute: () => false
      },
      querySelector: () => null,
      querySelectorAll(selector) {
        if (selector === '[data-slot="bafei"]') return [card];
        return [];
      }
    }
  };

  vm.runInNewContext(source, sandbox);
  await new Promise((resolve) => setImmediate(resolve));
  return { linkEl, dateEl, titleEl, bodyEl };
}

test('site.js initBafei accepts allowed Binance URLs and hides link for invalid URLs', async () => {
  for (const url of VALID_URLS) {
    const { linkEl } = await runSiteBafeiCard({
      title: '八啡說',
      date: '2026-12-17',
      body: '測試內文',
      url
    });
    assert.equal(linkEl.hidden, false, `expected site.js to show link for ${url}`);
    assert.equal(linkEl.getAttribute('href'), url);
  }

  for (const url of [...INVALID_URLS, '']) {
    const { linkEl } = await runSiteBafeiCard({
      title: '八啡說',
      date: '2026-12-17',
      body: '測試內文',
      url
    });
    assert.equal(linkEl.hidden, true, `expected site.js to hide link for ${url}`);
    assert.equal(linkEl.getAttribute('href'), null);
  }
});

test('validateBafeiInput enforces title and body length boundaries', () => {
  assert.doesNotThrow(() =>
    validateBafeiInput({
      title: '字'.repeat(MAX_TITLE_LENGTH),
      date: '2026-12-17',
      body: '文'.repeat(MAX_BODY_LENGTH),
      url: ''
    })
  );

  assert.throws(
    () =>
      validateBafeiInput({
        title: '字'.repeat(MAX_TITLE_LENGTH + 1),
        date: '2026-12-17',
        body: '內文'
      }),
    /title/
  );

  assert.throws(
    () =>
      validateBafeiInput({
        title: '標題',
        date: '2026-12-17',
        body: '文'.repeat(MAX_BODY_LENGTH + 1)
      }),
    /body/
  );

  assert.throws(
    () => validateBafeiInput({ title: '   ', date: '2026-12-17', body: '內文' }),
    /title/
  );

  assert.throws(
    () => validateBafeiInput({ title: '標題', date: '2026-12-17', body: '   ' }),
    /body/
  );
});

test('validateBafeiInput validates YYYY-MM-DD strictly', () => {
  const badDates = ['', '2026/12/17', '2026-1-7', '2026-13-01', '2026-02-30', '2026-12-17T08:00:00Z'];
  for (const date of badDates) {
    assert.throws(
      () => validateBafeiInput({ title: '標題', date, body: '內文' }),
      /date/,
      `expected rejection for ${date}`
    );
  }
});

test('CLI reads env vars as plain text without shell expansion and writes JSON', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bafei-test-'));
  const outFile = path.join(tmpDir, 'bafei', 'latest.json');
  try {
    const literalTitle = '八啡說 $(whoami) `id` "quotes"';
    const literalBody = '純文字測試 $HOME; rm -rf / <script>alert(1)</script>';
    execFileSync(process.execPath, [SCRIPT_PATH], {
      env: {
        ...process.env,
        BAFEI_TITLE: literalTitle,
        BAFEI_DATE: '2026-12-17',
        BAFEI_BODY: literalBody,
        BAFEI_URL: '',
        BAFEI_OUT: outFile
      }
    });
    const written = JSON.parse(fs.readFileSync(outFile, 'utf8'));
    assert.deepEqual(written, {
      title: literalTitle,
      date: '2026-12-17',
      body: literalBody,
      url: ''
    });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('writeBafeiLatest writes formatted JSON with trailing newline and rejects older date', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bafei-write-'));
  const outFile = path.join(tmpDir, 'latest.json');
  try {
    writeBafeiLatest(
      {
        title: '標題',
        date: '2026-12-17',
        body: '內文',
        url: 'https://www.binance.com/square/post/999'
      },
      outFile
    );
    const raw = fs.readFileSync(outFile, 'utf8');
    assert.ok(raw.endsWith('\n'));
    assert.equal(JSON.parse(raw).url, 'https://www.binance.com/square/post/999');

    assert.throws(
      () =>
        writeBafeiLatest(
          { title: '舊文', date: '2026-12-16', body: '舊內文', url: '' },
          outFile
        ),
      /older than existing/
    );

    // Same-day update is allowed
    assert.doesNotThrow(() =>
      writeBafeiLatest(
        { title: '同日修正', date: '2026-12-17', body: '修正內文', url: '' },
        outFile
      )
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
