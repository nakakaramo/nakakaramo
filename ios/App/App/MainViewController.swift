import Capacitor

// アプリの中だけで使う仕組み（アプリ内課金・iPhoneの機能へのアクセス）を登録する
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(NKStorePlugin())
        bridge?.registerPluginInstance(NKDevicePlugin())
        // 2026-11-30 Safariと同じ操作感にする：画面の左端から右へスワイプすると、前の画面に戻る
        webView?.allowsBackForwardNavigationGestures = true
    }
}
