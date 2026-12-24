// 本頁預設深色；沿用網站已選的主題，本頁切換只記在自己的鍵，不改網站其他頁。
(function () { var t = 'dark'; try { t = localStorage.getItem('wick-theme') || localStorage.getItem('buffet-theme') || 'dark'; } catch (e) {} document.documentElement.setAttribute('data-theme', t === 'light' ? 'light' : 'dark'); })();
// 主機偶爾有一個檔案回 503，整頁程式就不會執行。最多自動重新載入 3 次；仍失敗就說明，不留空白頁。
(function () {
  var K = 'wick-boot', bad = false, n = 0; try { n = +sessionStorage.getItem(K) || 0; } catch (e) { n = 3; }
  addEventListener('error', function (e) {
    var t = e.target, tag = t && t.tagName; if (bad || (tag !== 'SCRIPT' && tag !== 'LINK')) return; bad = true;
    if (n < 3) { try { sessionStorage.setItem(K, n + 1); setTimeout(function () { location.reload(); }, 600 * (n + 1)); return; } catch (x) {} }
    var show = function () { var p = document.createElement('p'); p.setAttribute('role', 'alert'); p.style.cssText = 'padding:24px 16px;margin:0'; var L; try { L = localStorage.getItem('wick-lang'); } catch (x) {} L = L || navigator.language || '';
      p.textContent = /^en/i.test(L) ? 'Some files did not load. Please refresh in a moment. Your simulated account is still saved in this browser.' : /hans|-cn|-sg/i.test(L) ? '页面有文件没载完，请稍后刷新。你的模拟账户仍存在这个浏览器。' : '頁面有檔案沒載完，請稍後重新整理。你的模擬帳戶仍存在這個瀏覽器。'; document.body.prepend(p); };
    try { sessionStorage.removeItem(K); } catch (x) {}
    document.readyState === 'loading' ? addEventListener('DOMContentLoaded', show) : show();
  }, true);
  addEventListener('load', function () { if (!bad) try { sessionStorage.removeItem(K); } catch (e) {} });
})();
