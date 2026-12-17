# 任務：首頁區塊重排與標題更名（中文 index.html 與英文 en/index.html 同步）

repo 根目錄 = 工作目錄，全用相對路徑。純 HTML/CSS/JS，無 build。不要部署、不要 push、不要開 PR。

## 目前結構
`<main class="bento">` 內：`#projects`（標題「發文與指標」，裡面並排 `.bafei-card[data-slot="bafei"]` 與 `.tulip-card[data-tulip-card]`）→ `#method` → `#macro`（市場速覽）→ `#focus` → … 

## 要的結果（由上往下）
1. **市場速覽**（`#macro`，整段原樣搬到最上面，不改內容與 data 屬性）。
2. **鬱金香指標**：把 tulip 卡從 `#projects` 拆出來，獨立成一個 tile：`<section class="tile tulip-tile" id="tulip" aria-labelledby="tulip-title">`，標題 h2 `id="tulip-title"`，中文「鬱金香指標」、英文 "Tulip Indicator"，沿用現有 eyebrow 風格。卡片本體（`.tulip-card[data-tulip-card]` 及其子結構）原樣保留不改 class/屬性，讓 tulip-card.js 照常運作。
3. **八啡說**：bafei 卡獨立成 `<section class="tile bafei-tile" id="bafei" aria-labelledby="bafei-title">`，標題中文「八啡說」、英文 "Ba-Fei Talk"。`.bafei-card[data-slot="bafei"]` 原樣保留。
4. 之後是原本的其餘區塊（method、focus、roles、contact…）維持原順序與內容。刪掉已空的 `#projects` 區塊（不得留下 `id="projects"` 或 projects-title；若 css/js 有引用 `#projects`／`projects-tile`，同步改成新的 id 或 class，不能壞樣式）。
5. 導覽列連結改為由左到右：市場速覽（#macro）、鬱金香指標（#tulip）、八啡說（#bafei），其後接原有其他連結；英文頁同樣（Market Snapshot / Tulip Indicator / Ba-Fei Talk）。
6. 所有出現「發文與指標」「Posts & Indicator」「Posts &amp; Indicator」的地方改掉：`<main aria-label>`、`<title>`、og:title、twitter:title、meta description、README.md 的描述；新文案用「市場速覽、鬱金香指標與八啡說」／"Market Snapshot, Tulip Indicator & Ba-Fei Talk"。
7. 版面：三個 tile 在桌機各自整列（跨滿 bento 欄位，如 `.macro-tile` 現有的寫法）或依現有 bento 網格自然排列均可，但不得橫向捲動、不得重疊；手機單欄。深色模式、`prefers-reduced-motion` 行為不變。
8. 不要動：CNAME、.github/、AGENTS.md、macro/、bafei/、scripts/、`tulip-card.js` 的邏輯（只有為了新 id 必要時才改選擇器）、`site.js` 的 theme／語言切換。

## 驗收
`bash task/verify.sh`，最後一行必須是 `VERIFY_OK`。

## 追加（使用者新指示）：GitHub 區塊往下移
`<a class="tile github-tile" …>` 整塊（中英兩頁）移到「其他身份」`#roles` 區塊之後、聯絡 `#contact` 區塊之前。最終順序：macro → tulip → bafei → method → focus → roles → github-tile → contact。內容與 class 不改；若 style.css 有依相鄰關係（如 `.focus-tile + .github-tile`、grid-column／grid-row 手動定位）寫死位置，同步調整，確保桌機與手機都不重疊、不橫向捲動。

## 版面修正（截圖發現）
重排後桌機 bento 網格（24 欄）有空洞：`.method-tile` span 9 ＋ `.focus-tile` span 14 只有 23 欄，右側留白；`.github-tile` span 10 獨佔一列，右側整片空白。修正 style.css：`.method-tile` 改 span 10（與 focus 14 湊滿 24）；`.github-tile` 改 `grid-column: 1 / -1`（整列），手機與平板斷點下維持單欄不橫向捲動。只改 style.css，不動 HTML。
