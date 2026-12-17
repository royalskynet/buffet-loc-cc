(function () {
  var STORAGE_KEY = 'buffet-theme';
  var root = document.documentElement;
  var darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function getEffectiveTheme() {
    var explicit = root.getAttribute('data-theme');
    if (explicit === 'dark' || explicit === 'light') return explicit;
    return darkQuery && darkQuery.matches ? 'dark' : 'light';
  }

  var toggle = document.querySelector('[data-theme-toggle]');
  function syncToggle() {
    if (!toggle) return;
    var current = getEffectiveTheme();
    var isDark = current === 'dark';
    toggle.setAttribute('data-effective-theme', current);
    toggle.setAttribute('aria-pressed', isDark ? 'true' : 'false');
    var labelEl = toggle.querySelector('.theme-label');
    if (labelEl) {
      labelEl.textContent = isDark
        ? toggle.getAttribute('data-label-to-light')
        : toggle.getAttribute('data-label-to-dark');
    }
    toggle.setAttribute(
      'aria-label',
      isDark
        ? toggle.getAttribute('data-aria-to-light')
        : toggle.getAttribute('data-aria-to-dark')
    );
  }

  if (toggle) {
    syncToggle();
    toggle.addEventListener('click', function () {
      var next = getEffectiveTheme() === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch (e) {}
      syncToggle();
    });
  }

  if (darkQuery) {
    var onSystemChange = function () {
      if (!root.hasAttribute('data-theme')) syncToggle();
    };
    if (darkQuery.addEventListener) {
      darkQuery.addEventListener('change', onSystemChange);
    } else if (darkQuery.addListener) {
      darkQuery.addListener(onSystemChange);
    }
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (e) {}
    document.body.removeChild(ta);
    return ok;
  }

  var copyButtons = document.querySelectorAll('[data-copy]');
  copyButtons.forEach(function (btn) {
    var timer = null;
    btn.addEventListener('click', function () {
      var value = btn.getAttribute('data-copy');
      if (!value) return;

      var onSuccess = function () {
        var labelEl = btn.querySelector('.copy-label');
        btn.classList.add('is-copied');
        if (labelEl) labelEl.textContent = btn.getAttribute('data-label-copied');
        if (timer) clearTimeout(timer);
        timer = setTimeout(function () {
          btn.classList.remove('is-copied');
          if (labelEl) labelEl.textContent = btn.getAttribute('data-label-copy');
        }, 2000);
      };

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(value).then(onSuccess, function () {
          if (fallbackCopy(value)) onSuccess();
        });
      } else if (fallbackCopy(value)) {
        onSuccess();
      }
    });
  });

  function setTextContent(el, text) {
    if (el) el.textContent = text;
  }

  function initBafei() {
    var cards = document.querySelectorAll('[data-slot="bafei"]');
    if (!cards.length || typeof window.fetch !== 'function') return;
    cards.forEach(function (card) {
      var dateEl = card.querySelector('[data-bafei-date]');
      var titleEl = card.querySelector('[data-bafei-title]');
      var bodyEl = card.querySelector('[data-bafei-body]');
      var linkEl = card.querySelector('[data-bafei-link]');

      window.fetch('/bafei/latest.json', { cache: 'no-store' })
        .then(function (res) {
          if (!res.ok) throw new Error('no bafei data');
          return res.json();
        })
        .then(function (data) {
          if (!data || typeof data !== 'object') return;
          if (typeof data.title === 'string' && data.title.trim()) {
            setTextContent(titleEl, data.title);
          }
          if (typeof data.date === 'string' && data.date.trim()) {
            setTextContent(dateEl, data.date);
            if (dateEl) dateEl.hidden = false;
          }
          if (typeof data.body === 'string' && data.body.trim()) {
            setTextContent(bodyEl, data.body);
          }
          if (linkEl) {
            var url = typeof data.url === 'string' ? data.url.trim() : '';
            if (url.indexOf('https://www.binance.com/') === 0 && url.length > 'https://www.binance.com/'.length) {
              linkEl.setAttribute('href', url);
              linkEl.hidden = false;
            } else {
              linkEl.hidden = true;
            }
          }
        })
        .catch(function () {});
    });
  }

  initBafei();
})();
