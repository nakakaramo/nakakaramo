import Capacitor
import UIKit
import WebKit

// アプリの中だけで使う仕組み（アプリ内課金・iPhoneの機能へのアクセス）を登録する
// 2026-12-01 画面の大きさ・スクロール・操作感を、iPhoneのSafariで見るウェブ版と同じにする
//   ウェブ版（Safari）とアプリの見た目・動きの違いは、ページ（HTML・CSS・JS）ではなく、
//   Capacitor がアプリの表示部品（WKWebView）に入れている「Safariと違う初期設定」から来ていた。
//   その設定だけをSafariと同じに戻す（ページのファイルは一切変えない）
class MainViewController: CAPBridgeViewController {
    // Safariの表示倍率（「ぁあ」の％）。ウェブ版をSafari 125%で見たときと同じ大きさにする
    static let safariPageZoom: CGFloat = 1.25

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(NKStorePlugin())
        bridge?.registerPluginInstance(NKDevicePlugin())
        guard let web = webView else { return }
        // 1. 画面の大きさ：Safariの「ぁあ 125%」と同じく、画面の幅を125%で割った幅でページを並べてから、125%に拡大して表示する。
        //    文字だけでなく、ボタン・余白・カードの幅も同じ割合で大きくなり、並び方（折り返し）もSafari 125%と同じになる。
        //    （WKWebView.pageZoom はページを読み込むときに元へ戻ってしまうため、表示の幅の設定で行う）
        web.configuration.userContentController.addUserScript(WKUserScript(source: MainViewController.zoomScript, injectionTime: .atDocumentStart, forMainFrameOnly: true))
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

    // ページの表示幅（viewport）を「画面の幅 ÷ 1.25」にして、1.25倍で表示する。ほかの設定（viewport-fit=cover など）はページのまま
    static let zoomScript = """
    (function () {
      var Z = \(safariPageZoom);
      function fit(m) {
        if (!m || m.dataset.nkZoom) return;
        // 2026-12-03 小さい画面（iPhone SE・mini、iPadで動かしたとき）は、ページの幅が320pxより狭くならない範囲で拡大する（Apple審査 4.0：iPadで窮屈）
        Z = Math.min(Z, screen.width / 320); if (Z <= 1.001) { m.dataset.nkZoom = '1'; return; }
        var w = Math.round(screen.width / Z), s = screen.width / w;
        var rest = (m.getAttribute('content') || '').split(',').map(function (x) { return x.trim(); })
          .filter(function (x) { return x && !/^(width|initial-scale|minimum-scale|maximum-scale)\\s*=/.test(x); });
        m.setAttribute('content', ['width=' + w, 'initial-scale=' + s, 'minimum-scale=' + s, 'maximum-scale=' + s].concat(rest).join(', '));
        m.dataset.nkZoom = '1';
      }
      var mo = new MutationObserver(function () { var m = document.querySelector('meta[name=viewport]'); if (m) { fit(m); mo.disconnect(); } });
      mo.observe(document, {childList: true, subtree: true});
      document.addEventListener('DOMContentLoaded', function () { fit(document.querySelector('meta[name=viewport]')); mo.disconnect(); });
    })();
    """

    #if DEBUG
    // 確認用（開発ビルドだけ）：起動時の引数で画面を開いて、スクロールした状態を撮れるようにする
    // 例：-NKRoute log -NKScroll 600 。実際の表示幅などを Documents/nk-debug.txt に書き出す
    private func debugRouteForScreenshots(_ web: WKWebView) {
        let defaults = UserDefaults.standard
        guard let route = defaults.string(forKey: "NKRoute") else { return }
        let scrollY = defaults.integer(forKey: "NKScroll")
        let js = """
        (function(){
          var later=[].slice.call(document.querySelectorAll('button')).filter(function(b){return b.textContent.trim()==='あとで';})[0];
          if(later) later.click();
          setTimeout(function(){ location.hash='#/\(route)'; setTimeout(function(){ window.scrollTo(0,\(scrollY)); },900); },500);
        })();
        """
        // "-" のときは画面を切り替えず、起動したままの状態を記録する（インストール直後の初回起動の確認用）
        if route != "-" { DispatchQueue.main.asyncAfter(deadline: .now() + 3.0) { web.evaluateJavaScript(js, completionHandler: nil) } }
        // 7.5秒後と13秒後に記録する（インストール直後の初回起動は読み込みが遅いので、あとの方で上書き）
        for t in [7.5, 13.0] { DispatchQueue.main.asyncAfter(deadline: .now() + t) {
            web.evaluateJavaScript("JSON.stringify({IS_APP:typeof IS_APP!=='undefined'?IS_APP:null,NKDEV:typeof NKDEV!=='undefined'?!!NKDEV:null,perm:typeof DEV_PERM!=='undefined'?DEV_PERM:null,isApp:!!(window.Capacitor&&Capacitor.isNativePlatform&&Capacitor.isNativePlatform()),idiom:'\(UIDevice.current.userInterfaceIdiom == .pad ? "pad" : "phone")',ready:document.readyState,innerWidth:innerWidth,screenWidth:screen.width,dpr:devicePixelRatio,viewport:(document.querySelector('meta[name=viewport]')||{}).content,bodyFont:getComputedStyle(document.body).fontSize,scrollY:scrollY,hash:location.hash,nkStore:!!(window.Capacitor&&Capacitor.isPluginAvailable&&Capacitor.isPluginAvailable('NKStore')),nkDevice:!!(window.Capacitor&&Capacitor.isPluginAvailable&&Capacitor.isPluginAvailable('NKDevice')),safeTop:getComputedStyle(document.documentElement).getPropertyValue('--sat')})") { result, _ in
                let text = "\(route) scroll=\(scrollY) bounces=\(web.scrollView.bounces) \(result ?? "nil")\n"
                if let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first {
                    try? text.write(to: dir.appendingPathComponent("nk-debug.txt"), atomically: true, encoding: .utf8)
                }
            }
        } }
    }
    #endif
}
