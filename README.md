# ナカカラモ iPhoneアプリ（App Store版）

ウェブ版（main ブランチの index.html）を、そのままiPhoneアプリに入れて動かします（Capacitor 8）。

- アプリ版は広告なし。アプリの中では `IS_APP` が true になり、広告とサービスワーカーを使いません。
- お申し込みは Apple のアプリ内課金だけ（`window.NK_IAP.purchase('month'|'year')`）。まだ入っていないときは「準備中」と表示します。
- アプリの外の決済画面（Stripe）へは移りません。

## Macでの動かし方（Xcode が必要・無料）

1. App Store から **Xcode** を入れる（とても大きいので時間がかかります）
2. ターミナルで：
   ```
   git clone -b ios-app https://github.com/nakakaramo/nakakaramo.git nakakaramo-ios
   git clone https://github.com/nakakaramo/nakakaramo.git nakakaramo
   cd nakakaramo-ios
   npm install
   WEB_SRC=../nakakaramo npm run sync
   npm run open
   ```
3. Xcode が開いたら、上の ▶ ボタンでシミュレーター（画面の中のiPhone）で動きます

## まだやること（Apple Developer 登録のあと）

- Signing & Capabilities で自分のチームを選ぶ（Bundle ID：com.nakakaramo.app）
- In-App Purchase を追加し、App Store Connect で月額・年額の商品を作る
- サーバー（billing 関数）で Apple の購入を確認して、プレミアムにする仕組み
- アイコン（1024×1024）は 512 の拡大なので、できれば元の大きい画像で作り直す
