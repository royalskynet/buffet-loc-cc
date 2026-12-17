# buffet 個人網站

Buffet 的雙語個人超級名片首頁，展示市場速覽與鬱金香指標；筆記與專案頁目前保留為極簡占位。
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
