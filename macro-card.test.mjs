import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  parseMacroArticle,
  renderMacroCard,
  MAX_BODY_LENGTH
} from './macro-card.js';

function createFakeElement(tag) {
  const attrs = new Map();
  const el = {
    tagName: tag.toUpperCase(),
    className: '',
    hidden: false,
    textContent: '',
    children: [],
    get firstChild() {
      return this.children[0] ?? null;
    },
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx !== -1) this.children.splice(idx, 1);
      return child;
    },
    setAttribute(name, value) {
      attrs.set(name, String(value));
    },
    getAttribute(name) {
      return attrs.get(name) ?? null;
    }
  };
  return el;
}

function createFakeCard() {
  const doc = {
    createElement: (tag) => createFakeElement(tag)
  };
  const nodes = {
    '[data-macro-status]': createFakeElement('p'),
    '[data-macro-article]': createFakeElement('div'),
    '[data-macro-article-title]': createFakeElement('h3'),
    '[data-macro-date]': createFakeElement('span'),
    '[data-macro-data-date]': createFakeElement('span'),
    '[data-macro-body]': createFakeElement('div'),
    '[data-macro-link]': createFakeElement('a'),
    '[data-macro-disclaimer]': createFakeElement('p')
  };
  const card = {
    ownerDocument: doc,
    querySelector(selector) {
      return nodes[selector] ?? null;
    }
  };
  return { card, nodes, doc };
}

test('parseMacroArticle validates contract and splits paragraphs by blank lines', () => {
  const article = parseMacroArticle({
    title: '美債殖利率回落，美股反彈帶動台股與幣圈',
    date: '2026-12-17',
    body: '美股標普與那指收紅，VIX 回落。\n\n台積電 ADR 走強牽動加權指數，BTC 同步回穩。',
    data_date: '2026-12-16'
  });
  assert.ok(article);
  assert.equal(article.paragraphs.length, 2);
  assert.equal(article.paragraphs[0], '美股標普與那指收紅，VIX 回落。');
  assert.equal(article.paragraphs[1], '台積電 ADR 走強牽動加權指數，BTC 同步回穩。');
  assert.equal(article.data_date, '2026-12-16');
  assert.equal(article.url, '');
});

test('parseMacroArticle rejects body over 300 non-whitespace chars and invalid dates', () => {
  const over300 = `${'字'.repeat(150)}\n\n${'文'.repeat(MAX_BODY_LENGTH - 149)}`;
  assert.equal(
    parseMacroArticle({
      title: '過長測試',
      date: '2026-12-17',
      body: over300,
      data_date: '2026-12-16'
    }),
    null
  );

  assert.equal(
    parseMacroArticle({
      title: '日期錯誤',
      date: '2026-02-30',
      body: '短評。',
      data_date: '2026-12-16'
    }),
    null
  );

  assert.equal(
    parseMacroArticle({
      title: '網址缺斜線',
      date: '2026-12-17',
      body: '短評。',
      data_date: '2026-12-16',
      url: 'https:/example.com'
    }),
    null
  );

  assert.equal(
    parseMacroArticle({
      title: '缺資料日期',
      date: '2026-12-17',
      body: '短評。'
    }),
    null
  );
});

test('renderMacroCard renders valid article with title, date, paragraphs, data_date, and disclaimer', () => {
  const { card, nodes, doc } = createFakeCard();
  const ok = renderMacroCard(
    card,
    {
      title: '美股科技領漲，台股與幣圈跟進',
      date: '2026-12-17',
      body: '第一段：美股與美債。\n\n第二段：台灣與幣圈。',
      data_date: '2026-12-16',
      url: 'https://buffet.loc.cc/'
    },
    'zh',
    doc
  );

  assert.equal(ok, true);
  assert.equal(nodes['[data-macro-status]'].hidden, true);
  assert.equal(nodes['[data-macro-article]'].hidden, false);
  assert.equal(nodes['[data-macro-article-title]'].textContent, '美股科技領漲，台股與幣圈跟進');
  assert.equal(nodes['[data-macro-date]'].textContent, '2026-12-17');
  assert.equal(nodes['[data-macro-data-date]'].textContent, '資料日期 2026-12-16');
  assert.equal(nodes['[data-macro-body]'].children.length, 2);
  assert.equal(nodes['[data-macro-body]'].children[0].textContent, '第一段：美股與美債。');
  assert.equal(nodes['[data-macro-body]'].children[1].textContent, '第二段：台灣與幣圈。');
  assert.equal(nodes['[data-macro-link]'].hidden, false);
  assert.equal(nodes['[data-macro-link]'].getAttribute('href'), 'https://buffet.loc.cc/');
  assert.equal(
    nodes['[data-macro-disclaimer]'].textContent,
    '資料來源 Yahoo Finance，僅供參考，非投資建議'
  );
});

test('renderMacroCard falls back to coming soon for null or invalid payload in zh and en', () => {
  const zh = createFakeCard();
  assert.equal(renderMacroCard(zh.card, null, 'zh', zh.doc), false);
  assert.equal(zh.nodes['[data-macro-status]'].hidden, false);
  assert.equal(zh.nodes['[data-macro-status]'].textContent, '市場速覽即將上線');
  assert.equal(zh.nodes['[data-macro-article]'].hidden, true);
  assert.equal(zh.nodes['[data-macro-disclaimer]'].textContent, '資料來源 Yahoo Finance，僅供參考，非投資建議');

  const en = createFakeCard();
  assert.equal(
    renderMacroCard(en.card, { title: 'Missing fields' }, 'en', en.doc),
    false
  );
  assert.equal(en.nodes['[data-macro-status]'].hidden, false);
  assert.equal(en.nodes['[data-macro-status]'].textContent, 'Market Snapshot coming soon');
  assert.equal(en.nodes['[data-macro-article]'].hidden, true);
  assert.equal(
    en.nodes['[data-macro-disclaimer]'].textContent,
    'Source: Yahoo Finance. For reference only, not investment advice.'
  );
});

test('macro-card.js never uses innerHTML', () => {
  const src = fs.readFileSync(path.resolve(import.meta.dirname, 'macro-card.js'), 'utf8');
  assert.equal(src.includes('innerHTML'), false);
});
