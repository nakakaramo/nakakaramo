import Capacitor
import WebKit

// アプリの中だけで使う仕組み（アプリ内課金・iPhoneの機能へのアクセス）を登録する
// 2026-12-01 画面の大きさ・スクロール・操作感を、iPhoneのSafariで見るウェブ版と同じにする
//   ウェブ版（Safari）とアプリの見た目・動きの違いは、ページ（HTML・CSS・JS）ではなく、
//   Capacitor がアプリの表示部品（WKWebView）に入れている「Safariと違う初期設定」から来ていた。
//   その設定だけをSafariと同じに戻す（ページ側は一切変えない）
class MainViewController: CAPBridgeViewController {
    // Safariの表示倍率（「ぁあ」の％）。ウェブ版をSafari 125%で見たときと同じ大きさにする
    static let safariPageZoom: CGFloat = 1.25

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(NKStorePlugin())
        bridge?.registerPluginInstance(NKDevicePlugin())
        guard let web = webView else { return }
        // 1. 画面の大きさ：Safariの表示倍率と同じしくみ（pageZoom）で拡大する。
        //    文字だけでなく、ボタン・余白・カードの幅も同じ割合で大きくなり、並び方もSafariと同じになる
        web.pageZoom = MainViewController.safariPageZoom
        // 2. スクロール：Capacitor は端で弾む動き（バウンス）を止めている。Safariは弾むので、元に戻す
        web.scrollView.bounces = true
        // 3. 画面の左端から右へスワイプすると、前の画面に戻る（Safariと同じ）
        web.allowsBackForwardNavigationGestures = true
        // 4. キーボード：Safariは、指で触った入力欄でだけキーボードを出す。Capacitor は自動でも出すので、Safariに合わせる
        web.capacitor.setKeyboardShouldRequireUserInteraction(nil) // nil = WebKit本来（Safari）の動き
        #if DEBUG
        debugRouteForScreenshots(web)
        #endif
    }

    #if DEBUG
    // 確認用（開発ビルドだけ）：起動時の引数で画面を開いて、スクロールした状態を撮れるようにする
    // 例：-NKRoute log -NKScroll 600
    private func debugRouteForScreenshots(_ web: WKWebView) {
        let defaults = UserDefaults.standard
        guard let route = defaults.string(forKey: "NKRoute") else { return }
        let scrollY = defaults.integer(forKey: "NKScroll")
        let js = "location.hash='#/\(route)';setTimeout(function(){window.scrollTo(0,\(scrollY));},800);"
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) { web.evaluateJavaScript(js, completionHandler: nil) }
    }
    #endif
}
