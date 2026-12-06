import Capacitor
import UIKit
import WebKit

// アプリの中だけで使う仕組み（アプリ内課金・iPhoneの機能へのアクセス）を登録する
// 2026-12-01 画面の大きさ・スクロール・操作感を、iPhoneのSafariで見るウェブ版と同じにする
//   ウェブ版（Safari）とアプリの見た目・動きの違いは、ページ（HTML・CSS・JS）ではなく、
//   Capacitor がアプリの表示部品（WKWebView）に入れている「Safariと違う初期設定」から来ていた。
//   その設定だけをSafariと同じに戻す（ページのファイルは一切変えない）
// 部品ごと拡大したときも、ページに「上の時刻・電池の帯」「下のバー」の高さ（セーフエリア）を正しく伝えるための表示部品
// （拡大した部品は、iPhoneから見るとセーフエリアが0になり、「<」ボタンが時刻と重なった。入れ物のセーフエリアを拡大率で割って伝える）
class NKWebView: WKWebView {
    var nkSafeInsets: UIEdgeInsets = .zero { didSet { if nkSafeInsets != oldValue { safeAreaInsetsDidChange() } } }
    override var safeAreaInsets: UIEdgeInsets { nkSafeInsets }
}

class MainViewController: CAPBridgeViewController {
    override open func webView(with frame: CGRect, configuration: WKWebViewConfiguration) -> WKWebView {
        return NKWebView(frame: frame, configuration: configuration)
    }

    // Safariの表示倍率（「ぁあ」の％）。ウェブ版をSafari 125%で見たときと同じ大きさにする
    static let safariPageZoom: CGFloat = 1.25

    // 背景の色（ウェブ版の --bg と同じ。明るい表示は白／暗い表示）。拡大した部品の外側や、読み込み中に見える
    static let pageBackground = UIColor { t in
        t.userInterfaceStyle == .dark
            ? UIColor(red: 0x12 / 255.0, green: 0x16 / 255.0, blue: 0x14 / 255.0, alpha: 1)
            : UIColor.white // 2026-12-05 背景を白に
    }

    // 2026-12-03 拡大のしかた（3回目）：ページの表示部品（WKWebView）を「画面÷1.25」の大きさで作り、部品ごと1.25倍に拡大して表示する。
    //   ・前のやり方（ページの表示幅の設定を書き換えて拡大）は、スクロール中に上の固定の帯がずれ、上にくっつくタブが流れた（実機の録画）
    //   ・WKWebView.pageZoom は、文字の大きさが元に戻り、ページの右側が切れた（シミュレーターで確認）
    //   このやり方なら、ページから見ると「幅322ptのふつうのiPhone」なので、固定の帯・タブ・スクロールはウェブ版そのままの動きになる
    //   小さい画面（iPhone SE・mini、iPadで動かしたとき）は、ページの幅が320ptより狭くならない範囲で拡大する（Apple審査 4.0）
    private func targetZoom() -> CGFloat {
        let w = view.bounds.width > 0 ? view.bounds.width : UIScreen.main.bounds.width
        return max(1.0, min(Self.safariPageZoom, w / 320.0))
    }

    override open func viewDidLoad() {
        super.viewDidLoad()
        guard let web = webView, web.superview == nil || view === web else { return }
        // ルートの画面をただの入れ物にして、その中にページの表示部品を入れる（部品ごと拡大するため）
        let host = UIView(frame: web.frame)
        host.backgroundColor = Self.pageBackground
        view = host
        host.addSubview(web)
        web.autoresizingMask = []
        layoutScaledWebView()
        showSplash(on: host)
        watchSplash(web)
    }

    override open func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        layoutScaledWebView()
    }

    override open func viewSafeAreaInsetsDidChange() {
        super.viewSafeAreaInsetsDidChange()
        layoutScaledWebView()
    }

    private func layoutScaledWebView() {
        guard let web = webView, web.superview === view else { return }
        let b = view.bounds; guard b.width > 0, b.height > 0 else { return }
        let z = targetZoom()
        let size = CGSize(width: b.width / z, height: b.height / z)
        let sa = view.safeAreaInsets
        (web as? NKWebView)?.nkSafeInsets = UIEdgeInsets(top: sa.top / z, left: sa.left / z, bottom: sa.bottom / z, right: sa.right / z)
        if abs(web.bounds.width - size.width) < 0.01 && abs(web.bounds.height - size.height) < 0.01 && abs(web.transform.a - z) < 0.001 { return }
        web.transform = .identity
        web.bounds = CGRect(origin: .zero, size: size)
        web.center = CGPoint(x: b.midX, y: b.midY)
        web.transform = CGAffineTransform(scaleX: z, y: z)
    }

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(NKStorePlugin())
        bridge?.registerPluginInstance(NKDevicePlugin())
        guard let web = webView else { return }
        web.isOpaque = false
        web.backgroundColor = Self.pageBackground
        web.scrollView.backgroundColor = Self.pageBackground
        // 2. スクロール：Capacitor は端で弾む動き（バウンス）を止めている。Safariは弾むので、元に戻す
        //    2026-12-06 弾む動きはiPhoneのまま（Keiichiroの希望：上下に行ったときは反発する）。上の帯とタブはページ側で画面に固定（position:fixed）
        //    してあるので、弾んでも動かない。引っぱって更新のくるくるは、ページ側（appPullRefresh）でタブの下のすき間に出す
        web.scrollView.bounces = true
        web.scrollView.alwaysBounceVertical = true
        // 3. 画面の左端から右へなぞって戻る：WebKitの戻るジェスチャーは、同じページの中の移動（#/…）では前の画面の絵がなく、
        //    白い画面になっていた（2026-12-05 Keiichiroの録画）。ページ側で、下に前の画面を見せながら戻るので、WebKitのものは使わない
        web.allowsBackForwardNavigationGestures = false
        // 4. キーボード：Safariは、指で触った入力欄でだけキーボードを出す。Capacitor は自動でも出すので、Safariに合わせる
        web.capacitor.setKeyboardShouldRequireUserInteraction(nil) // nil = WebKit本来（Safari）の動き
        // 5. 一番上で下へ引っぱって更新：iPhone標準のくるくる＋「カチッ」という振動（2026-12-03 Keiichiroの希望）
        //    ページ側の緑のくるくるはアプリでは出さない（2つ出ないように）。更新の中身はページの nkPullRefresh を呼ぶ
        //    2026-12-06 iPhone標準のくるくるはやめた：上の帯とタブを止めたまま、タブと中身の間にくるくるを出す（あすけんと同じ）ので、
        //    ページ側（appPullRefresh）で出す。標準のくるくるは上の帯に隠れて見えなくなるため
        web.scrollView.refreshControl = nil
        #if DEBUG
        debugRouteForScreenshots(web)
        #endif
    }

    @objc private func pullToRefresh(_ rc: UIRefreshControl) {
        let tap = UIImpactFeedbackGenerator(style: .medium)
        tap.impactOccurred()
        var ended = false
        let end = { if !ended { ended = true; rc.endRefreshing() } }
        DispatchQueue.main.asyncAfter(deadline: .now() + 13) { end() } // 何があっても13秒で止める
        guard let web = webView else { return end() }
        // 2026-12-05 前の「async版のJavaScript呼び出し」（Swift用のWebKit部品 libswiftWebKit を使う）は、iOS 18 以前では起動直後に落ちる原因になった。
        // ふつうの evaluateJavaScript で更新を始め、終わったかを0.3秒ごとに見に行く
        web.evaluateJavaScript("window.__nkPR = 0; Promise.resolve(window.nkPullRefresh ? window.nkPullRefresh() : true).catch(function(){}).then(function(){ window.__nkPR = 1; }); 0", completionHandler: nil)
        func poll(_ n: Int) {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) {
                if ended || n > 40 { return end() }
                web.evaluateJavaScript("window.__nkPR === 1") { r, _ in
                    if (r as? Bool) == true { DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { end() } } else { poll(n + 1) }
                }
            }
        }
        poll(0)
    }

    // ===== 起動時のロゴ（2026-12-03） =====
    // iPhoneの起動画面（LaunchScreen）は一瞬で消え、そのあとページを読み込む間は無地だった。
    // 起動画面と同じ絵（地の色にまん中の蝶）を、ページの準備ができるまで出しておき、ふわっと消す
    private var splashView: UIView?
    private var splashObs: NSKeyValueObservation?
    private var splashShownAt = Date()

    private func showSplash(on host: UIView) {
        // 2026-12-05 起動画面（LaunchScreen）と同じ：白い地のまん中に小さな蝶（幅124pt）。
        // 前は2732pxの大きな絵を画面いっぱいに広げていて、iPhoneが起動画面を用意しきれず一瞬黒くなっていた
        let v = UIView(frame: host.bounds)
        v.backgroundColor = .white
        v.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        let logo = UIImageView(image: UIImage(named: "LaunchLogo"))
        logo.contentMode = .scaleAspectFit
        logo.frame = CGRect(x: 0, y: 0, width: 124, height: 72)
        logo.center = CGPoint(x: host.bounds.midX, y: host.bounds.midY)
        logo.autoresizingMask = [.flexibleLeftMargin, .flexibleRightMargin, .flexibleTopMargin, .flexibleBottomMargin]
        v.addSubview(logo)
        host.addSubview(v)
        splashView = v
        splashShownAt = Date()
        DispatchQueue.main.asyncAfter(deadline: .now() + 6) { [weak self] in self?.hideSplash() } // 読み込みが遅くても6秒で消す
    }

    private func watchSplash(_ web: WKWebView) {
        splashObs = web.observe(\.isLoading, options: [.new]) { [weak self] w, _ in
            guard !w.isLoading else { return }
            DispatchQueue.main.async { self?.hideSplash() }
        }
    }

    private func hideSplash() {
        guard let v = splashView else { return }
        let wait = max(0.35, 0.9 - Date().timeIntervalSince(splashShownAt)) // 少なくとも0.9秒は見せる・ページが描き終わるのを少し待つ
        splashView = nil
        splashObs?.invalidate(); splashObs = nil
        UIView.animate(withDuration: 0.3, delay: wait, options: [.curveEaseOut], animations: { v.alpha = 0 }) { _ in v.removeFromSuperview() }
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
            web.evaluateJavaScript("JSON.stringify({clientWidth:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,vvScale:(window.visualViewport||{}).scale,vvWidth:(window.visualViewport||{}).width,scale:\(String(format: "%.3f", web.transform.a)),webW:\(String(format: "%.1f", web.bounds.width)),safeTopCss:getComputedStyle(document.documentElement).getPropertyValue('--sat'),envTop:(function(){var d=document.createElement('div');d.style.cssText='position:fixed;top:0;height:env(safe-area-inset-top);width:1px';document.body.appendChild(d);var h=d.getBoundingClientRect().height;d.remove();return h})(),tabsTop:(function(){var t=document.querySelector('.home-tabs');return t?Math.round(t.getBoundingClientRect().top):null})(),IS_APP:typeof IS_APP!=='undefined'?IS_APP:null,NKDEV:typeof NKDEV!=='undefined'?!!NKDEV:null,perm:typeof DEV_PERM!=='undefined'?DEV_PERM:null,isApp:!!(window.Capacitor&&Capacitor.isNativePlatform&&Capacitor.isNativePlatform()),idiom:'\(UIDevice.current.userInterfaceIdiom == .pad ? "pad" : "phone")',ready:document.readyState,innerWidth:innerWidth,screenWidth:screen.width,dpr:devicePixelRatio,viewport:(document.querySelector('meta[name=viewport]')||{}).content,bodyFont:getComputedStyle(document.body).fontSize,scrollY:scrollY,hash:location.hash,nkStore:!!(window.Capacitor&&Capacitor.isPluginAvailable&&Capacitor.isPluginAvailable('NKStore')),nkDevice:!!(window.Capacitor&&Capacitor.isPluginAvailable&&Capacitor.isPluginAvailable('NKDevice')),safeTop:getComputedStyle(document.documentElement).getPropertyValue('--sat')})") { result, _ in
                let text = "\(route) scroll=\(scrollY) bounces=\(web.scrollView.bounces) \(result ?? "nil")\n"
                if let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first {
                    try? text.write(to: dir.appendingPathComponent("nk-debug.txt"), atomically: true, encoding: .utf8)
                }
            }
        } }
    }
    #endif
}
