export const MACRO_JSON_URL = '/macro/latest.json';
export const MAX_TITLE_LENGTH = 120;
export const MAX_BODY_LENGTH = 300;

export function bodyCharLength(str) {
  return Array.from(String(str).replace(/\s+/g, '')).length;
}

export function isValidIsoDate(value) {
  if (typeof value !== 'string') return false;
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  var year = Number(m[1]);
  var month = Number(m[2]);
  var day = Number(m[3]);
  var d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

export function isValidOptionalUrl(url) {
  if (typeof url !== 'string' || !url.startsWith('https://') || /\s/.test(url)) return false;
  try {
    var parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      Boolean(parsed.hostname) &&
      !parsed.username &&
      !parsed.password
    );
  } catch (e) {
    return false;
  }
}

export function parseMacroArticle(data) {
  if (!data || typeof data !== 'object') return null;

  var title = typeof data.title === 'string' ? data.title.trim() : '';
  if (!title || Array.from(title).length > MAX_TITLE_LENGTH) return null;

  var date = typeof data.date === 'string' ? data.date.trim() : '';
  if (!isValidIsoDate(date)) return null;

  var rawBody = typeof data.body === 'string' ? data.body.replace(/\r\n/g, '\n').trim() : '';
  if (!rawBody || bodyCharLength(rawBody) > MAX_BODY_LENGTH) return null;

  var dataDate = typeof data.data_date === 'string' ? data.data_date.trim() : '';
  if (!isValidIsoDate(dataDate)) return null;

  var paragraphs = rawBody
    .split(/\n\s*\n+/)
    .map(function (p) { return p.trim(); })
    .filter(Boolean);
  if (!paragraphs.length) return null;

  var url = '';
  if (data.url != null) {
    if (typeof data.url !== 'string') return null;
    var trimmedUrl = data.url.trim();
    if (trimmedUrl) {
      if (!isValidOptionalUrl(trimmedUrl)) return null;
      url = trimmedUrl;
    }
  }

  return {
    title: title,
    date: date,
    body: rawBody,
    paragraphs: paragraphs,
    data_date: dataDate,
    url: url
  };
}

export function localizedLabels(lang) {
  if (lang === 'en') {
    return {
      empty: 'Market Snapshot coming soon',
      dataDatePrefix: 'Data date ',
      disclaimer: 'Source: Yahoo Finance. For reference only, not investment advice.'
    };
  }
  return {
    empty: '市場速覽即將上線',
    dataDatePrefix: '資料日期 ',
    disclaimer: '資料來源 Yahoo Finance，僅供參考，非投資建議'
  };
}

function setText(el, text) {
  if (el) el.textContent = text;
}

function clearChildren(el) {
  if (!el) return;
  while (el.firstChild) {
    el.removeChild(el.firstChild);
  }
}

export function renderMacroCard(card, data, lang, doc) {
  if (!card) return false;
  var ownerDoc = doc || card.ownerDocument || (typeof document !== 'undefined' ? document : null);
  var labels = localizedLabels(lang);

  var statusEl = card.querySelector('[data-macro-status]');
  var articleEl = card.querySelector('[data-macro-article]');
  var titleEl = card.querySelector('[data-macro-article-title]');
  var dateEl = card.querySelector('[data-macro-date]');
  var dataDateEl = card.querySelector('[data-macro-data-date]');
  var bodyEl = card.querySelector('[data-macro-body]');
  var linkEl = card.querySelector('[data-macro-link]');
  var disclaimerEl = card.querySelector('[data-macro-disclaimer]');

  setText(disclaimerEl, labels.disclaimer);

  var article = parseMacroArticle(data);
  if (!article) {
    setText(statusEl, labels.empty);
    if (statusEl) statusEl.hidden = false;
    if (articleEl) articleEl.hidden = true;
    setText(dateEl, '');
    if (dateEl) dateEl.hidden = true;
    setText(dataDateEl, '');
    if (dataDateEl) dataDateEl.hidden = true;
    setText(titleEl, '');
    clearChildren(bodyEl);
    if (linkEl) linkEl.hidden = true;
    return false;
  }

  if (statusEl) statusEl.hidden = true;
  if (articleEl) articleEl.hidden = false;

  setText(titleEl, article.title);
  setText(dateEl, article.date);
  if (dateEl) dateEl.hidden = false;

  setText(dataDateEl, labels.dataDatePrefix + article.data_date);
  if (dataDateEl) dataDateEl.hidden = false;

  if (bodyEl && ownerDoc) {
    clearChildren(bodyEl);
    for (var i = 0; i < article.paragraphs.length; i++) {
      var p = ownerDoc.createElement('p');
      p.className = 'macro-para';
      p.textContent = article.paragraphs[i];
      bodyEl.appendChild(p);
    }
  }

  if (linkEl) {
    if (article.url) {
      linkEl.setAttribute('href', article.url);
      linkEl.hidden = false;
    } else {
      linkEl.hidden = true;
    }
  }

  return true;
}

export function initMacroCards() {
  var cards = document.querySelectorAll('[data-macro-card]');
  if (!cards.length) return;
  var lang = (document.documentElement.lang || '').toLowerCase().indexOf('en') === 0 ? 'en' : 'zh';

  function renderAll(payload) {
    for (var i = 0; i < cards.length; i++) {
      renderMacroCard(cards[i], payload, lang, document);
    }
  }

  if (typeof fetch !== 'function') {
    renderAll(null);
    return;
  }

  fetch(MACRO_JSON_URL, { cache: 'no-store' })
    .then(function (res) {
      if (!res.ok) throw new Error('macro fetch failed');
      return res.json();
    })
    .then(function (data) {
      renderAll(data);
    })
    .catch(function () {
      renderAll(null);
    });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initMacroCards);
  } else {
    initMacroCards();
  }
}
