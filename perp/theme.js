// 本頁預設深色；沿用網站已選的主題，本頁切換只記在自己的鍵，不改網站其他頁。
(function () { var t = 'dark'; try { t = localStorage.getItem('wick-theme') || localStorage.getItem('buffet-theme') || 'dark'; } catch (e) {} document.documentElement.setAttribute('data-theme', t === 'light' ? 'light' : 'dark'); })();
