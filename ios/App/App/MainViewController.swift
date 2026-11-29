import Capacitor

// アプリの中だけで使う仕組み（アプリ内課金・iPhoneの機能へのアクセス）を登録する
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(NKStorePlugin())
        bridge?.registerPluginInstance(NKDevicePlugin())
    }
}
