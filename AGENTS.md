# 專案操作備忘

- 線上網站實際由 Netlify 發布，不是 GitHub Pages。
- 本資料夾已連結 Netlify 專案 `buffet-loc-cc-site`，production URL 是 `https://buffet.loc.cc`。
- 發布指令：`netlify deploy --prod --dir=.`
- 純 HTML／CSS，無建置步驟。
- 本機 smoke test：啟動 `python3 -m http.server` 後確認 `/`、`/en/`、`/notes/`、`/projects/`、`/style.css` 都能以 curl 讀取。
