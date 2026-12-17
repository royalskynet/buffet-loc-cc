# 專案操作備忘

- 線上網站由 GitHub Pages 發布（`main` 分支 `/ (root)`）：push `main` 即上線（GitHub Pages）。
- production URL 是 `https://buffet.loc.cc`（`www.buffet.loc.cc` 會 301 導向至 `https://buffet.loc.cc/`），`CNAME` 由 GitHub Pages 管理，不要手動修改。
- 純 HTML／CSS／少量原生 JavaScript，無建置步驟。
- 本機 smoke test：啟動 `python3 -m http.server` 後確認 `/`、`/en/`、`/notes/`、`/projects/`、`/style.css` 都能以 curl 讀取，並執行 `node --test tulip-card.test.mjs scripts/update-macro.test.mjs scripts/macro-data.test.mjs`。
