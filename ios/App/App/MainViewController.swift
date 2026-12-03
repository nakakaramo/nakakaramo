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
    private var zoomObs: [NSKeyValueObservation] = []

    // 2026-12-03 拡大のしかたを、Safariの「ぁあ 125%」と同じ仕組み（WKWebView.pageZoom）に変えた。
    //   前は「表示の幅を狭くして、画面を1.25倍に拡大する」やり方（ページの表示幅の設定を書き換える）だったため、
    //   スクロール中に上の固定の帯がずれて見えたり、上にくっつくタブ（今日の記録｜おすすめケア）が流れていったりした（実機の録画で確認）。
    //   pageZoom はページを読み込むたびに元に戻るので、読み込みのたびに入れ直す。
    //   小さい画面（iPhone SE・mini、iPadで動かしたとき）は、ページの幅が320ptより狭くならない範囲で拡大する（Apple審査 4.0）
    private func targetZoom() -> CGFloat {
        let w = view.bounds.width > 0 ? view.bounds.width : UIScreen.main.bounds.width
        return max(1.0, min(Self.safariPageZoom, w / 320.0))
    }
    private func applyZoom() {
        guard let web = webView else { return }
        let z = targetZoom()
        if abs(web.pageZoom - z) > 0.001 { web.pageZoom = z }
    }

    // ページの表示幅の設定（meta viewport）の扱い。拡大そのものは pageZoom で行い、表示の倍率はいつも1にする
    //   "A"：ページのまま　"B"：幅を「画面の幅÷拡大率」に決める　"C"：拡大の上限（maximum-scale・user-scalable）だけ外す
    static var viewportMode: String = "B"
    private func viewportScript(_ mode: String) -> String? {
        if mode == "A" { return nil }
        let w = Int((UIScreen.main.bounds.width / targetZoomFor(UIScreen.main.bounds.width)).rounded())
        let content = mode == "B" ? "width=\(w), initial-scale=1, viewport-fit=cover" : "width=device-width, initial-scale=1, viewport-fit=cover"
        return """
        (function(){function fit(){var m=document.querySelector('meta[name=viewport]');if(!m||m.dataset.nkVp)return!!m;m.setAttribute('content','\(content)');m.dataset.nkVp='1';return true;}
        if(!fit()){var mo=new MutationObserver(function(){if(fit())mo.disconnect();});mo.observe(document,{childList:true,subtree:true});document.addEventListener('DOMContentLoaded',function(){fit();mo.disconnect();});}})();
        """
    }
    private func targetZoomFor(_ w: CGFloat) -> CGFloat { max(1.0, min(Self.safariPageZoom, w / 320.0)) }

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(NKStorePlugin())
        bridge?.registerPluginInstance(NKDevicePlugin())
        guard let web = webView else { return }
        // 1. 画面の大きさ：Safariの「ぁあ 125%」と同じ（pageZoom）。読み込みが始まった時・終わった時にも入れ直す
        #if DEBUG
        if let m = UserDefaults.standard.string(forKey: "NKZoomMode") { Self.viewportMode = m } // 確認用：やり方を比べる
        #endif
        if let js = viewportScript(Self.viewportMode) {
            web.configuration.userContentController.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        applyZoom()
        zoomObs = [
            web.observe(\.url, options: [.new]) { [weak self] _, _ in DispatchQueue.main.async { self?.applyZoom() } },
            web.observe(\.isLoading, options: [.new]) { [weak self] _, _ in DispatchQueue.main.async { self?.applyZoom() } }
        ]
        // 2. スクロール：Capacitor は端で弾む動き（バウンス）を止めている。Safariは弾むので、元に戻す
        web.scrollView.bounces = true
        web.scrollView.alwaysBounceVertical = true
        // 3. 画面の左端から右へスワイプすると、前の画面に戻る（Safariと同じ）
        web.allowsBackForwardNavigationGestures = true
        // 4. キーボード：Safariは、指で触った入力欄でだけキーボードを出す。Capacitor は自動でも出すので、Safariに合わせる
        web.capacitor.setKeyboardShouldRequireUserInteraction(nil) // nil = WebKit本来（Safari）の動き
        // 5. 一番上でさらに下へ引っぱると、読み込み直す（ウェブ版と同じ）
        let rc = UIRefreshControl()
        rc.addTarget(self, action: #selector(pullToReload(_:)), for: .valueChanged)
        web.scrollView.refreshControl = rc
        #if DEBUG
        debugRouteForScreenshots(web)
        #endif
    }

    override open func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        applyZoom()
    }

    @objc private func pullToReload(_ rc: UIRefreshControl) {
        webView?.reload()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { rc.endRefreshing() }
    }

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
            web.evaluateJavaScript("JSON.stringify({mode:'\(Self.viewportMode)',clientWidth:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,vvScale:(window.visualViewport||{}).scale,vvWidth:(window.visualViewport||{}).width,pageZoom:\(String(format: "%.3f", web.pageZoom)),tabsTop:(function(){var t=document.querySelector('.home-tabs');return t?Math.round(t.getBoundingClientRect().top):null})(),IS_APP:typeof IS_APP!=='undefined'?IS_APP:null,NKDEV:typeof NKDEV!=='undefined'?!!NKDEV:null,perm:typeof DEV_PERM!=='undefined'?DEV_PERM:null,isApp:!!(window.Capacitor&&Capacitor.isNativePlatform&&Capacitor.isNativePlatform()),idiom:'\(UIDevice.current.userInterfaceIdiom == .pad ? "pad" : "phone")',ready:document.readyState,innerWidth:innerWidth,screenWidth:screen.width,dpr:devicePixelRatio,viewport:(document.querySelector('meta[name=viewport]')||{}).content,bodyFont:getComputedStyle(document.body).fontSize,scrollY:scrollY,hash:location.hash,nkStore:!!(window.Capacitor&&Capacitor.isPluginAvailable&&Capacitor.isPluginAvailable('NKStore')),nkDevice:!!(window.Capacitor&&Capacitor.isPluginAvailable&&Capacitor.isPluginAvailable('NKDevice')),safeTop:getComputedStyle(document.documentElement).getPropertyValue('--sat')})") { result, _ in
                let text = "\(route) scroll=\(scrollY) bounces=\(web.scrollView.bounces) \(result ?? "nil")\n"
                if let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first {
                    try? text.write(to: dir.appendingPathComponent("nk-debug.txt"), atomically: true, encoding: .utf8)
                }
            }
        } }
    }
    #endif
}
