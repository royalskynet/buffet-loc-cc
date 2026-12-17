#!/usr/bin/env bash
set -u
cd "$(dirname "$0")/.." || exit 1
fail() { echo "FAIL: $1"; exit 1; }
for f in index.html en/index.html; do
  ! grep -q 'id="projects"' "$f" || fail "$f 仍有 #projects"
  grep -q 'id="tulip"' "$f" || fail "$f 缺 #tulip"
  grep -q 'id="bafei"' "$f" || fail "$f 缺 #bafei"
  grep -q 'data-slot="bafei"' "$f" || fail "$f 缺 bafei 卡"
  grep -q 'data-tulip-card' "$f" || fail "$f 缺 tulip 卡"
  grep -q 'data-macro-card' "$f" || fail "$f 缺 macro 卡"
  m=$(grep -n 'id="macro"' "$f" | head -1 | cut -d: -f1)
  t=$(grep -n 'id="tulip"' "$f" | head -1 | cut -d: -f1)
  b=$(grep -n 'id="bafei"' "$f" | head -1 | cut -d: -f1)
  [ "$m" -lt "$t" ] && [ "$t" -lt "$b" ] || fail "$f 順序不是 macro<tulip<bafei"
  x=$(grep -n 'id="method"' "$f" | head -1 | cut -d: -f1)
  [ -z "$x" ] || [ "$b" -lt "$x" ] || fail "$f bafei 之後才該是其他區塊"
done
! grep -rqE '發文與指標|Posts (&amp;|&) Indicator' index.html en/index.html README.md || fail "舊標題仍在"
grep -q '八啡說' index.html || fail "中文缺八啡說標題"
grep -q 'Ba-Fei Talk' en/index.html || fail "英文缺 Ba-Fei Talk"
grep -q 'href="#tulip"' index.html || fail "導覽缺 #tulip"
grep -q 'href="#bafei"' en/index.html || fail "英文導覽缺 #bafei"
node --test tulip-card.test.mjs >/dev/null 2>&1 || fail "tulip 測試"
for t in $(ls *.test.mjs scripts/*.test.mjs 2>/dev/null); do node --test "$t" >/dev/null 2>&1 || fail "測試 $t"; done
git diff --quiet HEAD -- CNAME .github AGENTS.md macro bafei scripts || fail "動到不該動的檔"
for f in index.html en/index.html; do
  r=$(grep -n 'id="roles"' "$f" | head -1 | cut -d: -f1)
  g=$(grep -n 'class="tile github-tile"' "$f" | head -1 | cut -d: -f1)
  c=$(grep -n 'id="contact"' "$f" | head -1 | cut -d: -f1)
  [ -n "$r" ] && [ -n "$g" ] && [ -n "$c" ] && [ "$r" -lt "$g" ] && [ "$g" -lt "$c" ] || fail "$f GitHub 區塊不在 roles 與 contact 之間"
done
awk '/^\.method-tile *\{/{f=1} f&&/grid-column/{print; exit}' style.css | grep -q 'span 10' || fail "method-tile 要 span 10"
awk '/^\.github-tile *\{/{f=1} f&&/grid-column/{print; exit}' style.css | grep -q '1 / -1' || fail "github-tile 要整列"
echo VERIFY_OK
