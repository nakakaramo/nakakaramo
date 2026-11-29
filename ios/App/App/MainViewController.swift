import Capacitor

// アプリの中だけで使う仕組み（アプリ内課金）を登録する
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(NKStorePlugin())
    }
}
