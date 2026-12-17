import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  MAX_TITLE_LENGTH,
  MAX_BODY_LENGTH,
  bodyCharLength,
  validateMacroInput,
  writeMacroLatest
} from './update-macro.mjs';

const SCRIPT_PATH = path.resolve(import.meta.dirname, 'update-macro.mjs');

test('validateMacroInput accepts valid article payload with and without url', () => {
  const withoutUrl = validateMacroInput({
    title: '  美股反彈牽動台股與幣圈  ',
    date: '2026-12-17',
    body: '第一段敘述。\r\n\r\n第二段串連台灣與幣圈。',
    data_date: '2026-12-16'
  });
  assert.deepEqual(withoutUrl, {
    title: '美股反彈牽動台股與幣圈',
    date: '2026-12-17',
    body: '第一段敘述。\n\n第二段串連台灣與幣圈。',
    data_date: '2026-12-16'
  });
  assert.equal('url' in withoutUrl, false);

  const withUrl = validateMacroInput({
    title: '市場速覽',
    date: '2026-12-17',
    body: '短評內容。',
    data_date: '2026-12-16',
    url: 'https://buffet.loc.cc/'
  });
  assert.equal(withUrl.url, 'https://buffet.loc.cc/');
});

test('validateMacroInput counts body length excluding whitespace and rejects > 300', () => {
  // 300 non-whitespace chars plus lots of spaces and blank lines -> allowed
  const exact300WithSpaces = `${'字'.repeat(100)}\n\n  ${'文'.repeat(100)}  \n\n${'句'.repeat(100)}`;
  assert.equal(bodyCharLength(exact300WithSpaces), MAX_BODY_LENGTH);
  assert.doesNotThrow(() =>
    validateMacroInput({
      title: '剛好三百字',
      date: '2026-12-17',
      body: exact300WithSpaces,
      data_date: '2026-12-16'
    })
  );

  // 301 non-whitespace chars -> rejected
  const over300 = `${'字'.repeat(150)}\n\n${'文'.repeat(151)}`;
  assert.equal(bodyCharLength(over300), MAX_BODY_LENGTH + 1);
  assert.throws(
    () =>
      validateMacroInput({
        title: '超過三百字',
        date: '2026-12-17',
        body: over300,
        data_date: '2026-12-16'
      }),
    /body must be <= 300 non-whitespace characters/
  );
});

test('validateMacroInput validates title, date, data_date, and optional url strictly', () => {
  assert.throws(
    () =>
      validateMacroInput({
        title: '字'.repeat(MAX_TITLE_LENGTH + 1),
        date: '2026-12-17',
        body: '內文',
        data_date: '2026-12-16'
      }),
    /title/
  );

  for (const badDate of ['', '2026/12/17', '2026-02-30', '2026-12-17T00:00:00Z']) {
    assert.throws(
      () =>
        validateMacroInput({
          title: '標題',
          date: badDate,
          body: '內文',
          data_date: '2026-12-16'
        }),
      /date/
    );
    assert.throws(
      () =>
        validateMacroInput({
          title: '標題',
          date: '2026-12-17',
          body: '內文',
          data_date: badDate
        }),
      /data_date/
    );
  }

  for (const badUrl of ['http://example.com', 'https:/example.com', 'javascript:alert(1)', 'https://user:pass@example.com']) {
    assert.throws(
      () =>
        validateMacroInput({
          title: '標題',
          date: '2026-12-17',
          body: '內文',
          data_date: '2026-12-16',
          url: badUrl
        }),
      /url/
    );
  }
});

test('CLI reads env vars as plain text and writes macro/latest.json', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'macro-cli-'));
  const outFile = path.join(tmpDir, 'macro', 'latest.json');
  try {
    const literalTitle = '市場速覽 $(whoami) `id`';
    const literalBody = '第一段 $HOME <script>alert(1)</script>\n\n第二段純文字。';
    execFileSync(process.execPath, [SCRIPT_PATH], {
      env: {
        ...process.env,
        MACRO_TITLE: literalTitle,
        MACRO_DATE: '2026-12-17',
        MACRO_BODY: literalBody,
        MACRO_DATA_DATE: '2026-12-16',
        MACRO_URL: '',
        MACRO_OUT: outFile
      }
    });
    const raw = fs.readFileSync(outFile, 'utf8');
    assert.ok(raw.endsWith('\n'));
    assert.deepEqual(JSON.parse(raw), {
      title: literalTitle,
      date: '2026-12-17',
      body: literalBody,
      data_date: '2026-12-16'
    });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('writeMacroLatest rejects older date and allows same-day update', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'macro-write-'));
  const outFile = path.join(tmpDir, 'latest.json');
  try {
    writeMacroLatest(
      {
        title: '今日速覽',
        date: '2026-12-17',
        body: '第一段\n\n第二段',
        data_date: '2026-12-16'
      },
      outFile
    );

    assert.throws(
      () =>
        writeMacroLatest(
          {
            title: '舊文',
            date: '2026-12-16',
            body: '舊內文',
            data_date: '2026-12-15'
          },
          outFile
        ),
      /older than existing/
    );

    assert.doesNotThrow(() =>
      writeMacroLatest(
        {
          title: '同日更新',
          date: '2026-12-17',
          body: '修正後短評',
          data_date: '2026-12-16'
        },
        outFile
      )
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
