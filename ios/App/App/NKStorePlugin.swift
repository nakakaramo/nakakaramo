// ナカカラモ：App Store のアプリ内課金（StoreKit 2）
// ・商品の情報を取る / 買う / 今有効な購入を調べる / 購入を復元する
// ・買うときに appAccountToken（ナカカラモのアカウントID）を付けるので、サーバーで「誰の購入か」が分かる
// ・結果は、Appleが署名した JWS（文字列）でサーバーに渡し、サーバーが署名を確かめてプレミアムにする
import Foundation
import Capacitor
import StoreKit

@objc(NKStorePlugin)
public class NKStorePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NKStorePlugin"
    public let jsName = "NKStore"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "products", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "entitlements", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "manage", returnType: CAPPluginReturnPromise),
    ]
    private var updatesTask: Task<Void, Never>?

    override public func load() {
        // アプリの外（更新・返金・ほかの端末での購入）で起きた変化を受け取り、画面側に知らせる
        updatesTask = Task.detached { [weak self] in
            for await result in Transaction.updates {
                if case .verified(let t) = result { await t.finish() }
                self?.notifyListeners("transaction", data: ["jws": result.jwsRepresentation])
            }
        }
    }
    deinit { updatesTask?.cancel() }

    @objc func products(_ call: CAPPluginCall) {
        let ids = call.getArray("ids", String.self) ?? []
        Task {
            do {
                let list = try await Product.products(for: ids)
                call.resolve(["products": list.map { p in
                    ["id": p.id, "price": p.displayPrice, "name": p.displayName,
                     "trial": p.subscription?.introductoryOffer?.paymentMode == .freeTrial] as [String: Any]
                }])
            } catch { call.reject("商品の情報を取れませんでした", nil, error) }
        }
    }

    @objc func purchase(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { return call.reject("商品が指定されていません") }
        let token = call.getString("account").flatMap { UUID(uuidString: $0) }
        Task {
            do {
                guard let product = try await Product.products(for: [id]).first else { return call.reject("商品が見つかりませんでした") }
                var opts: Set<Product.PurchaseOption> = []
                if let token { opts.insert(.appAccountToken(token)) }
                let r = try await product.purchase(options: opts)
                switch r {
                case .success(let v):
                    if case .verified(let t) = v { await t.finish() }
                    call.resolve(["status": "ok", "jws": v.jwsRepresentation])
                case .userCancelled: call.resolve(["status": "cancel"])
                case .pending: call.resolve(["status": "pending"])
                @unknown default: call.resolve(["status": "unknown"])
                }
            } catch { call.reject("購入できませんでした", nil, error) }
        }
    }

    @objc func entitlements(_ call: CAPPluginCall) {
        Task {
            var out: [String] = []
            for await r in Transaction.currentEntitlements { out.append(r.jwsRepresentation) }
            call.resolve(["jws": out])
        }
    }

    @objc func restore(_ call: CAPPluginCall) {
        Task {
            do { try await AppStore.sync() } catch { /* キャンセルなど：そのまま今の状態を返す */ }
            var out: [String] = []
            for await r in Transaction.currentEntitlements { out.append(r.jwsRepresentation) }
            call.resolve(["jws": out])
        }
    }

    // 解約・プランの変更（Appleの画面を開く）
    @objc func manage(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard let scene = self.bridge?.viewController?.view.window?.windowScene else { return call.reject("画面を開けませんでした") }
            do { try await AppStore.showManageSubscriptions(in: scene); call.resolve() } catch { call.reject("画面を開けませんでした", nil, error) }
        }
    }
}
