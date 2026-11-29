#!/bin/bash
# ナカカラモ iPhoneアプリ：最新のウェブ版を入れて、Xcode を開くところまで自動でやります
# ダブルクリックで動きます（初めてのときは「開く」を押してください）
set -e
cd "$HOME/Desktop"
echo "=== ナカカラモ iPhoneアプリの準備 ==="
if ! command -v node >/dev/null 2>&1; then
  echo ""
  echo "Node.js がまだ入っていません。"
  echo "これから開くページで「LTS」の macOS インストーラ（.pkg）をダウンロードして入れてから、"
  echo "もう一度このファイルをダブルクリックしてください。"
  open "https://nodejs.org/ja/download"
  read -r -p "Enter キーで閉じます" _; exit 1
fi
if ! xcodebuild -version >/dev/null 2>&1; then
  echo ""
  echo "Xcode の最初の準備が終わっていません。Xcode を一度開いて、出てくる画面で「Install」や「同意」を押してから、"
  echo "もう一度このファイルをダブルクリックしてください。"
  open -a Xcode || true
  read -r -p "Enter キーで閉じます" _; exit 1
fi
mkdir -p "$HOME/Desktop/ナカカラモ_アプリ" && cd "$HOME/Desktop/ナカカラモ_アプリ"
if [ -d nakakaramo-ios/.git ]; then (cd nakakaramo-ios && git pull -q); else git clone -q -b ios-app https://github.com/nakakaramo/nakakaramo.git nakakaramo-ios; fi
if [ -d nakakaramo/.git ]; then (cd nakakaramo && git pull -q); else git clone -q --depth 1 https://github.com/nakakaramo/nakakaramo.git nakakaramo; fi
cd nakakaramo-ios
echo "部品を入れています（数分かかります）…"
npm install --no-fund --no-audit
WEB_SRC=../nakakaramo npm run sync
echo ""
echo "準備ができました。Xcode を開きます。"
npx cap open ios
read -r -p "Enter キーで閉じます" _
