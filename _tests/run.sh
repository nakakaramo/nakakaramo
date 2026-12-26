#!/bin/bash
# ナカカラモ：全部のテストを、公開している index.html に対して実行する（クラウドの見回りでも、手元でも同じに動く）
# 使い方：bash _tests/run.sh [quick|full|people]   quick＝公開のたびと同じ（機能テストは4人）、full＝機能テストも8人全員
# 1つでも失敗したら、ここで止まって 1 を返す（公開しない）
set -e
T="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$T/.." && pwd)"
MODE="${1:-quick}"
# テスト用の道具（acorn）を入れる（入っていなければ）
[ -d "$T/tools/node_modules/acorn" ] || (cd "$T/tools" && npm install --silent --no-audit --no-fund >/dev/null 2>&1) || true
# 公開版には版の印（日時）が入っているので、テストのときは手元と同じ 'dev' に戻した写しで確かめる
F="${NK_FILE:-}"
if [ -z "$F" ]; then F="$(mktemp -d)/app.html"; sed "s/const APP_BUILD = '[0-9]*';/const APP_BUILD = 'dev';/" "$ROOT/index.html" > "$F"; fi
python3 -c "import re,sys;s=open(sys.argv[1],encoding='utf-8').read();m=re.findall(r'<script>([\s\S]*?)</script>',s);open('/tmp/nk_app_check.js','w').write(max(m,key=len))" "$F" && node --check /tmp/nk_app_check.js
for t in regress crawl persona safety audit gestures features; do node --check "$T/$t.js"; done
# 2026-11-27 people：その日ごとにちがう架空の人を100人作って、全部の機能を使ってみる（同時に6人・約20分。SEED=日付 で同じ人たちをやり直せる）
if [ "$MODE" = people ]; then echo "== 架空の人 ${N:-100}人（$(TZ=Asia/Tokyo date +%F)）"; PEOPLE=${N:-100} PAR=${PAR:-6} SEED=${SEED:-$(TZ=Asia/Tokyo date +%F)} node "$T/features.js" "$F"; echo "ALL_TESTS_PASSED"; exit 0; fi
echo "== 再発防止テスト";     node "$T/regress.js" "$F"
echo "== 全部のボタン";       node "$T/crawl.js" "$F"
echo "== いろいろな人";       node "$T/persona.js" "$F"
echo "== 安全テスト";         node "$T/safety.js" "$F"
echo "== ていねいな点検";     node "$T/audit.js" "$F"
echo "== 指の動き";           node "$T/gestures.js" "$F"
# 2026-12-25 目で見る点検（アプリ版の全部の画面とボタンで開く窓）：文字が画面の横へはみ出す・箱で切れる・細い列で何行にも折り返す、が1つでもあれば止める（重なり・色の差は一覧に出すだけ）
# 2026-12-26 iPhoneと同じ仕組み（WebKit）で、全部のシートの開き方・閉じ方を確かめる（12/25 実機の「閉じたあと下から影が上がる」はChromeでは出ず、WebKitでは出た）。WebKitが入っていなければ入れる（入れられなければ知らせて飛ばす）
echo "== iPhoneの仕組み（WebKit）でシートの点検"; if ! node -e "require('fs').accessSync(require('playwright').webkit.executablePath())" 2>/dev/null; then (cd "$T/.." && timeout 300 npx -y playwright install webkit >/dev/null 2>&1) || true; fi
if node -e "require('fs').accessSync(require('playwright').webkit.executablePath())" 2>/dev/null; then WKO="$(BR=webkit node "$T/sheetgeo.js" "$F" 2>&1)"; echo "$WKO" | tail -3; echo "$WKO" | grep -q "^SHEET 0" || { echo "WebKitのシートの点検：直すところがあります"; echo "$WKO" | grep -v "^SHEET\|^ERRS" | head -20; exit 1; }; else echo "（WebKitを入れられなかったので、この点検は飛ばしました）"; fi
echo "== 目で見る点検";       EYED="$(mktemp -d)"; APP=1 EYE=1 node "$T/shots.js" "$F" "$EYED" >/dev/null; cat "$EYED/eye.txt" 2>/dev/null | head -40; if grep -E "画面の横へはみ出す|文字が切れている|細い列で折り返し|点検できない" "$EYED/eye.txt" >/dev/null 2>&1; then echo "目で見る点検：直すところがあります"; exit 1; fi; echo "目で見る点検：問題なし"
# 2026-12-26 いちばん小さいiPhone（SE 第1世代・幅320）でも同じ点検をする（小さい画面で表の列が細くなっていた）
echo "== 目で見る点検（小さいiPhone 320×568）"; EYES="$(mktemp -d)"; DEV=320x568@20/0 APP=1 EYE=1 node "$T/shots.js" "$F" "$EYES" >/dev/null; if grep -E "画面の横へはみ出す|文字が切れている|細い列で折り返し|点検できない" "$EYES/eye.txt" >/dev/null 2>&1; then grep -E "画面の横へはみ出す|文字が切れている|細い列で折り返し|点検できない" "$EYES/eye.txt" | head -20; echo "小さいiPhoneの目で見る点検：直すところがあります"; exit 1; fi; echo "小さいiPhoneの目で見る点検：問題なし"
if [ "$MODE" = full ]; then echo "== 全部の機能（8人）"; node "$T/features.js" "$F"
else echo "== 全部の機能（4人）"; SET=A,D,F,G node "$T/features.js" "$F"; fi
echo "ALL_TESTS_PASSED"
