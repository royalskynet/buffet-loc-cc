- `en/index.html:92` 未符合 `task/SPEC.md:14` 指定的英文文案。`<main aria-label>` 使用 `Tulip Indicator, and Ba-Fei Talk`，工單要求 `Tulip Indicator & Ba-Fei Talk`。執行 `grep -n '<main ' en/index.html` 即可重現。`task/verify.sh:19` 只檢查舊標題是否消失，未核對新文案。

REASON: 英文首頁的 aria-label 未採用工單明確指定的文案，符合退件條件第 2 項。
VERDICT: REJECT