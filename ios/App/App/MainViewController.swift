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
            : UIColor(red: 0xF6 / 255.0, green: 0xF3 / 255.0, blue: 0xEE / 255.0, alpha: 1) // 2026-12-05 背景を白に → 12-23 ウェブ版と同じ、あたたかい生成り色（#F6F3EE）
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
        // 6. キーボード（2026-12-12 Keiichiroの録画：キーボードの出入りで、画面全体が下がって戻るように縦に動いた）
        //    WebKitは、キーボードが出ると画面ごとずらして入力欄を見せる。あすけんのように「背景は動かさず、ボタンだけがキーボードと一緒に上がる」ようにするため、
        //    WebKit自身のキーボードの受け取り（4つの知らせ）を外し、代わりにこのアプリが、キーボードの高さと動き（時間・速さの変わり方）をページへ伝える
        //    （Capacitor公式のキーボード部品の「resize: none」と同じやり方）。ページ側（__nkKb）で、ボタン・シート・入力欄の位置を合わせる
        let nc = NotificationCenter.default
        for n in [UIResponder.keyboardWillHideNotification, UIResponder.keyboardWillShowNotification,
                  UIResponder.keyboardWillChangeFrameNotification, UIResponder.keyboardDidChangeFrameNotification] {
            nc.removeObserver(web, name: n, object: nil)
        }
        nc.addObserver(self, selector: #selector(nkKeyboard(_:)), name: UIResponder.keyboardWillChangeFrameNotification, object: nil)
        nc.addObserver(self, selector: #selector(nkKeyboard(_:)), name: UIResponder.keyboardWillHideNotification, object: nil)
        #if DEBUG
        debugRouteForScreenshots(web)
        #endif
    }

    // キーボードの高さ（ページの大きさの単位）と、キーボードが動く時間・速さの変わり方をページへ伝える
    private var nkKbLast: CGFloat = -1
    private var nkCurveKey = ""
    private var nkCurveView: UIView?
    private var nkCurveLink: CADisplayLink?
    private var nkCurveStart: CFTimeInterval = 0
    private var nkCurvePts: [Double] = []
    private var nkCurveDur: Double = 0.25
    private var nkCurveJS = ""

    // アプリが開いたら、すぐにキーボードの動き（ふつうは0.25秒・種類7）を測っておく（1回目のキーボードから、ぴったり同じ動きにする）
    override open func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) { [weak self] in self?.nkMeasureCurve(0.25, 7) }
    }

    @objc private func nkKeyboard(_ n: Notification) {
        guard let web = webView, let info = n.userInfo else { return }
        let end = (info[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue)?.cgRectValue ?? .zero
        let dur = (info[UIResponder.keyboardAnimationDurationUserInfoKey] as? NSNumber)?.doubleValue ?? 0.25
        let curve = (info[UIResponder.keyboardAnimationCurveUserInfoKey] as? NSNumber)?.intValue ?? 7
        var h: CGFloat = 0
        if n.name != UIResponder.keyboardWillHideNotification, let scr = view.window?.screen {
            let r = view.convert(end, from: scr.coordinateSpace)
            h = max(0, view.bounds.maxY - r.minY)
        }
        let z = web.transform.a > 0 ? web.transform.a : 1
        let css = (h / z).rounded()
        // 2026-12-13 はじめの質問の「次へ」：iPhoneが描くボタンを、キーボードと同じ時間・同じ動きで一緒に動かす（あすけんと同じ。ページ側で動かすと、どうしても少しずれた：録画）
        nkKbPts = h
        if let b = nkFoot, !b.isHidden {
            UIView.animate(withDuration: dur > 0 ? dur : 0.25, delay: 0,
                           options: [UIView.AnimationOptions(rawValue: UInt(curve) << 16), .beginFromCurrentState, .allowUserInteraction],
                           animations: { b.frame = self.nkFootFrame() }, completion: nil)
        }
        nkMeasureCurve(dur, curve)
        if css == nkKbLast { return }
        nkKbLast = css
        // 2026-12-13 ページに届くまでの遅れの分を、ページ側で取りもどす（送った時刻を一緒に伝える）。キーボードの動きも毎回いっしょに伝える
        let sent = Int64(Date().timeIntervalSince1970 * 1000)
        web.evaluateJavaScript("\(nkCurveJS)window.__nkKb&&window.__nkKb(\(Int(css)),\(Int(dur * 1000)),\(sent))", completionHandler: nil)
    }

    // キーボードと同じ動き（時間・速さの変わり方）を、見えない部品で1回だけ動かして測り、ページへ伝える（ボタンがキーボードとぴったり一緒に動くように）
    private func nkMeasureCurve(_ dur: Double, _ curve: Int) {
        let key = "\(dur)|\(curve)"
        if key == nkCurveKey || nkCurveLink != nil { return }
        nkCurveKey = key
        let v = UIView(frame: CGRect(x: -10, y: 0, width: 1, height: 1))
        v.isUserInteractionEnabled = false
        v.backgroundColor = .clear
        view.addSubview(v)
        nkCurveView = v; nkCurvePts = []; nkCurveDur = dur
        nkCurveStart = CACurrentMediaTime()
        UIView.animate(withDuration: dur > 0 ? dur : 0.25, delay: 0,
                       options: [UIView.AnimationOptions(rawValue: UInt(curve) << 16)],
                       animations: { v.frame.origin.y = 1000 }, completion: nil)
        let link = CADisplayLink(target: self, selector: #selector(nkCurveTick(_:)))
        link.add(to: .main, forMode: .common)
        nkCurveLink = link
    }

    @objc private func nkCurveTick(_ link: CADisplayLink) {
        guard let v = nkCurveView else { link.invalidate(); nkCurveLink = nil; return }
        let t = CACurrentMediaTime() - nkCurveStart
        let y = Double(v.layer.presentation()?.frame.origin.y ?? v.frame.origin.y) / 1000.0
        nkCurvePts.append(t); nkCurvePts.append(y)
        let done = (y >= 0.9995 && t >= nkCurveDur) || t > 2.0
        if !done { return }
        link.invalidate(); nkCurveLink = nil; v.removeFromSuperview(); nkCurveView = nil
        let total = max(0.05, t)
        var parts: [String] = ["0 0%"]
        var i = 0
        while i + 1 < nkCurvePts.count {
            let pt = nkCurvePts[i] / total * 100, py = min(1.0, max(0.0, nkCurvePts[i + 1]))
            if pt > 0 && pt < 100 { parts.append(String(format: "%.4f %.2f%%", py, pt)) }
            i += 2
        }
        parts.append("1 100%")
        let js = "window.__nkKbCurve&&window.__nkKbCurve(\(Int(total * 1000)),'linear(\(parts.joined(separator: ",")))');"
        nkCurveJS = js
        webView?.evaluateJavaScript(js, completionHandler: nil)
    }

    // MARK: はじめの質問の「次へ」（iPhoneが描くボタン）
    //   ページの「次へ」と同じ位置・大きさ・色・文字で、ページのボタンの上に重ねる。押すとページのボタンを押したのと同じになる。
    //   iPhoneのボタンを押してもキーボードは閉じない（入力中のまま）
    private var nkFoot: NKFootButton?
    private var nkFootClosed: CGRect = .zero
    private var nkKbPts: CGFloat = 0

    private func nkFootFrame() -> CGRect {
        var f = nkFootClosed
        if nkKbPts > 0 {
            let z = (webView?.transform.a ?? 1) > 0 ? (webView?.transform.a ?? 1) : 1
            f.origin.y = view.bounds.maxY - nkKbPts - 10 * z - f.height
        }
        return f
    }

    private func nkColor(_ s: String) -> UIColor? {
        let n = s.components(separatedBy: CharacterSet(charactersIn: "0123456789.").inverted).filter { !$0.isEmpty }.compactMap { Double($0) }
        guard n.count >= 3 else { return nil }
        return UIColor(red: n[0] / 255, green: n[1] / 255, blue: n[2] / 255, alpha: n.count >= 4 ? n[3] : 1)
    }

    func nkFootSet(_ o: [String: Any]) {
        guard let web = webView else { return }
        let show = (o["show"] as? Bool) ?? false
        if !show { nkFoot?.isHidden = true; return }
        let b: NKFootButton
        if let f = nkFoot { b = f } else {
            b = NKFootButton(type: .custom)
            b.addTarget(self, action: #selector(nkFootTap), for: .touchUpInside)
            b.clipsToBounds = true
            view.addSubview(b)
            nkFoot = b
        }
        let z = web.transform.a > 0 ? web.transform.a : 1
        func num(_ k: String) -> CGFloat { CGFloat((o[k] as? NSNumber)?.doubleValue ?? 0) }
        nkFootClosed = CGRect(x: web.frame.minX + num("x") * z, y: web.frame.minY + num("y") * z, width: num("w") * z, height: num("h") * z)
        let off = (o["off"] as? Bool) ?? false
        let fs = num("fs") > 0 ? num("fs") : 16
        b.setTitle((o["label"] as? String) ?? "次へ", for: .normal)
        b.titleLabel?.font = .systemFont(ofSize: fs * z, weight: .bold)
        b.setTitleColor(UIColor.white.withAlphaComponent(off ? 0.55 : 1), for: .normal)
        b.setTitleColor(UIColor.white.withAlphaComponent(off ? 0.55 : 1), for: .highlighted)
        b.base = nkColor((o["bg"] as? String) ?? "") ?? UIColor(red: 0.20, green: 0.40, blue: 0.27, alpha: 1)
        b.layer.cornerRadius = nkFootClosed.height / 2
        b.accessibilityLabel = (o["label"] as? String) ?? "次へ"
        b.frame = nkFootFrame()
        b.isHidden = false
        view.bringSubviewToFront(b)
    }

    @objc private func nkFootTap() {
        webView?.evaluateJavaScript("window.__nkFootTap&&window.__nkFootTap()", completionHandler: nil)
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


// はじめの質問の「次へ」（iPhoneが描くボタン）：押している間は少し暗く（ページのボタンと同じ）
final class NKFootButton: UIButton {
    var base: UIColor = .systemGreen { didSet { backgroundColor = isHighlighted ? dim(base) : base } }
    override var isHighlighted: Bool { didSet { backgroundColor = isHighlighted ? dim(base) : base } }
    private func dim(_ c: UIColor) -> UIColor {
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        c.getRed(&r, green: &g, blue: &b, alpha: &a)
        return UIColor(red: r * 0.85, green: g * 0.85, blue: b * 0.85, alpha: a)
    }
}
