# 命運接龍
多人共享、模型當 GM 的跑團網頁。前端在上一層 `fate/`，推上 `main` 就由 GitHub Pages 發布；後端 `src/`（Cloudflare Worker＋Durable Object SQLite），在本目錄用 `npx wrangler deploy` 部署，先後端再前端。
介面與規則見 `docs/CONTRACT.md`。`npm test` 跑測試，`npm run dev` 開本機版（http://127.0.0.1:8799）。
