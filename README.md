# buffet 個人網站

Buffet 的雙語個人超級名片首頁，展示幣安廣場「八啡說」專欄與「鬱金香指標」泡沫破滅計；筆記與專案頁目前保留為極簡占位。
網站使用純 HTML／CSS，不需要安裝套件或執行建置。

## 本機預覽

在儲存庫根目錄執行：

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

開啟 <http://127.0.0.1:8080/>；英文版在 <http://127.0.0.1:8080/en/>。頁面使用 `/style.css`、`/notes/` 等根目錄路徑，
請透過 HTTP 伺服器預覽，不要直接以 `file://` 開啟。

## 部署

push `main` 即上線（GitHub Pages）：儲存庫 Settings → Pages 設定為從 `main` 分支的 `/ (root)` 部署，每次推送或合併至 `main` 後由 GitHub Pages 自動更新網站。

`CNAME` 記錄自訂網域 `buffet.loc.cc`（由 GitHub Pages 管理，`www.buffet.loc.cc` 透過 CNAME 指向 `royalskynet.github.io` 並 301 導向至 `https://buffet.loc.cc/`），已啟用 Enforce HTTPS。
變更網域時請同步更新 Pages 設定與 DNS。
目前的根目錄連結適用於自訂網域，不適合直接部署在專案子路徑。

## 檢查

CI 會啟動本機伺服器，確認首頁、筆記、專案及樣式表可讀取，並以
[lychee](https://github.com/lycheeverse/lychee) 離線檢查 HTML 的內部連結與資源。
已安裝 lychee 時，可在根目錄執行：

```sh
lychee --offline --root-dir "$PWD" --index-files index.html './**/*.html'
```

離線模式不檢查外部網站是否可連線。

## 八啡說資料契約

首頁「八啡說」卡片讀取同源檔案 `/bafei/latest.json`（純文字欄位，不含 HTML）：

| 欄位 | 型別 | 驗證規則 |
| --- | --- | --- |
| `title` | string | 必填，長度 ≤ 120 字 |
| `date` | string | 必填，`YYYY-MM-DD` 有效日期 |
| `body` | string | 必填，長度 ≤ 600 字（純文字） |
| `url` | string | 可為空字串；非空時必須以 `https://www.binance.com/` 或 `https://app.binance.com/` 開頭（須為合法 `https:` URL 且 hostname 完全等於 `www.binance.com` 或 `app.binance.com`，不得含 userinfo 或空白） |

同步方式：由 `.github/workflows/bafei-sync.yml` 提供 `workflow_dispatch` 與 `repository_dispatch`（`event_type: bafei-update`），透過環境變數將欄位傳入 `scripts/update-bafei.mjs` 驗證後寫入 `bafei/latest.json` 並自動 commit 到 `main`。檔案不存在時，卡片預設顯示「八啡說即將上線」並隱藏閱讀連結。
