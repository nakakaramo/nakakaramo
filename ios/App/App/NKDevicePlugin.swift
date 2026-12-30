// ナカカラモ：iPhoneの機能へのアクセス（ヘルスケア・カメラ・写真・通知・モーションとフィットネス）
// ・status   … 5つのアクセス許可の今の状態を返す
// ・request  … 1つのアクセス許可を、iPhoneの確認画面で聞く（画面側で目的を説明してから呼ぶ）
// ・health   … ヘルスケアから、日ごとの歩数・睡眠（就寝・起床・眠っていた分・眠りの種類・記録したアプリ）・運動・消費カロリーを読む（読むだけ。書き込みはしない）
// ・motion   … iPhoneの歩数計（モーションとフィットネス）から、日ごとの歩数・距離・上った階数を読む（7日分まで）
// ・schedule … 通知（リマインダー）を登録し直す（このアプリが前に登録したものは消してから入れる）
// ・openSettings … iPhoneの「設定」のナカカラモの画面を開く（拒否したあとに変えたいとき）
// ・appleSignIn … 2026-12-06 Appleでサインイン（iPhone標準の画面）。Supabaseに渡す身分証（idToken）と、元のnonceを返す
// ・webAuth … 2026-12-06 iPhone標準のログイン用シート（Safari）でGoogle・LINEにログインし、アプリへ戻ってきたURLを返す
// ・location … 今いる場所を、iPhoneの位置情報から直接取る（2026-12-03：ページの位置情報だと、iPhoneの許可のあとに
//              「"localhost"が現在地の使用を求めています」がもう一度出ていた。アプリの許可1回だけで済むようにする）
import Foundation
import CoreLocation
import UIKit
import Capacitor
import HealthKit
import AVFoundation
import Photos
import UserNotifications
import CoreMotion
import AuthenticationServices
import CryptoKit
import StoreKit
import WidgetKit

@objc(NKDevicePlugin)
public class NKDevicePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NKDevicePlugin"
    public let jsName = "NKDevice"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "health", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "motion", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "schedule", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openHealth", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "location", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "appleSignIn", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "webAuth", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "haptic", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "review", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "tick", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "foot", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "widget", returnType: CAPPluginReturnPromise),
    ]

    private let store = HKHealthStore()
    private let pedometer = CMPedometer()
    private let idPrefix = "nk-"
    private lazy var geo = NKLocation()
    private var appleAuth: NKAppleAuth?
    private var webSession: ASWebAuthenticationSession?
    private var webAnchor: NKWebAnchor?

    // ===== ログイン用シート（Google・LINE）=====
    @objc func webAuth(_ call: CAPPluginCall) {
        guard let s = call.getString("url"), let url = URL(string: s), let scheme = call.getString("scheme") else { return call.reject("bad url") }
        DispatchQueue.main.async {
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: scheme) { [weak self] cb, err in
                DispatchQueue.main.async {
                    if let cb = cb { call.resolve(["url": cb.absoluteString]) }
                    else if let e = err as? ASWebAuthenticationSessionError, e.code == .canceledLogin { call.resolve(["canceled": true]) }
                    else { call.reject(err?.localizedDescription ?? "failed") }
                    self?.webSession = nil; self?.webAnchor = nil
                }
            }
            let a = NKWebAnchor(window: self.bridge?.viewController?.view.window)
            session.presentationContextProvider = a
            session.prefersEphemeralWebBrowserSession = false
            self.webAnchor = a; self.webSession = session
            if !session.start() { self.webSession = nil; self.webAnchor = nil; call.reject("could not start") }
        }
    }

    // ===== Appleでサインイン =====
    @objc func appleSignIn(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let a = NKAppleAuth(window: self.bridge?.viewController?.view.window) { [weak self] result in
                DispatchQueue.main.async {
                    switch result {
                    case .success(let r): call.resolve(r)
                    case .failure(let e):
                        if let ae = e as? ASAuthorizationError, ae.code == .canceled { call.resolve(["canceled": true]) }
                        else { call.reject(e.localizedDescription) }
                    }
                    self?.appleAuth = nil
                }
            }
            self.appleAuth = a
            a.start()
        }
    }

    // 読むデータ：歩数・睡眠・運動（ワークアウト）・運動時間・消費カロリー（活動・安静時）
    private var readTypes: Set<HKObjectType> {
        var s = Set<HKObjectType>()
        if let t = HKObjectType.quantityType(forIdentifier: .stepCount) { s.insert(t) }
        if let t = HKObjectType.quantityType(forIdentifier: .appleExerciseTime) { s.insert(t) }
        if let t = HKObjectType.quantityType(forIdentifier: .activeEnergyBurned) { s.insert(t) }
        if let t = HKObjectType.quantityType(forIdentifier: .basalEnergyBurned) { s.insert(t) }
        if let t = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) { s.insert(t) }
        s.insert(HKObjectType.workoutType())
        return s
    }

    // ===== 状態 =====
    private func healthStatus(_ done: @escaping (String) -> Void) {
        guard HKHealthStore.isHealthDataAvailable() else { return done("unavailable") }
        // 読み取りの許可は、プライバシーのためアプリからは「許可されたか」が分からない。聞いたかどうかだけ分かる
        store.getRequestStatusForAuthorization(toShare: [], read: readTypes) { st, _ in
            switch st {
            case .shouldRequest: done("notDetermined")
            case .unnecessary: done("asked")
            default: done("notDetermined")
            }
        }
    }
    private func cameraStatus() -> String {
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized: return "granted"
        case .denied: return "denied"
        case .restricted: return "restricted"
        default: return "notDetermined"
        }
    }
    private func photosStatus() -> String {
        switch PHPhotoLibrary.authorizationStatus(for: .readWrite) {
        case .authorized: return "granted"
        case .limited: return "limited"
        case .denied: return "denied"
        case .restricted: return "restricted"
        default: return "notDetermined"
        }
    }
    private func notifyStatus(_ done: @escaping (String) -> Void) {
        UNUserNotificationCenter.current().getNotificationSettings { s in
            switch s.authorizationStatus {
            case .authorized, .provisional, .ephemeral: done("granted")
            case .denied: done("denied")
            default: done("notDetermined")
            }
        }
    }
    private func motionStatus() -> String {
        guard CMPedometer.isStepCountingAvailable() else { return "unavailable" }
        switch CMPedometer.authorizationStatus() {
        case .authorized: return "granted"
        case .denied: return "denied"
        case .restricted: return "restricted"
        default: return "notDetermined"
        }
    }

    // 2026-12-07 iPhoneの「カチッ」（引っぱって更新・スクロールバーをつかんだとき）。ページからは確実に鳴らせないので、アプリ本体で鳴らす
    @objc func haptic(_ call: CAPPluginCall) {
        let style = call.getString("style") ?? "medium"
        DispatchQueue.main.async {
            if style == "select" { let g = UISelectionFeedbackGenerator(); g.prepare(); g.selectionChanged() }
            else if style == "success" || style == "warning" || style == "error" { let g = UINotificationFeedbackGenerator(); g.prepare(); g.notificationOccurred(style == "success" ? .success : (style == "warning" ? .warning : .error)) }
            else { let g = UIImpactFeedbackGenerator(style: style == "light" ? .light : (style == "rigid" ? .rigid : .medium)); g.prepare(); g.impactOccurred() }
        }
        call.resolve()
    }

    // 2026-12-11 App Storeの評価のお願い（iPhone標準の★の窓）。出すかどうか・回数（1年に3回まで）はAppleが決める
    @objc func review(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let scene = UIApplication.shared.connectedScenes.first(where: { $0.activationState == .foregroundActive }) as? UIWindowScene {
                SKStoreReviewController.requestReview(in: scene)
                call.resolve(["shown": true])
            } else { call.resolve(["shown": false]) }
        }
    }

    @objc func status(_ call: CAPPluginCall) {
        healthStatus { h in
            self.notifyStatus { n in
                DispatchQueue.main.async {
                    call.resolve(["health": h, "camera": self.cameraStatus(), "photos": self.photosStatus(), "notifications": n, "motion": self.motionStatus(), "location": NKLocation.status(), "apple": true, "webAuth": true])
                }
            }
        }
    }

    // ===== 許可を聞く =====
    @objc func request(_ call: CAPPluginCall) {
        let kind = call.getString("kind") ?? ""
        switch kind {
        case "health":
            guard HKHealthStore.isHealthDataAvailable() else { return call.resolve(["status": "unavailable"]) }
            store.requestAuthorization(toShare: [], read: readTypes) { _, err in
                if let err { return call.reject("ヘルスケアの許可を聞けませんでした", nil, err) }
                self.healthStatus { call.resolve(["status": $0]) }
            }
        case "camera":
            AVCaptureDevice.requestAccess(for: .video) { _ in
                DispatchQueue.main.async { call.resolve(["status": self.cameraStatus()]) }
            }
        case "photos":
            PHPhotoLibrary.requestAuthorization(for: .readWrite) { _ in
                DispatchQueue.main.async { call.resolve(["status": self.photosStatus()]) }
            }
        case "notifications":
            UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in
                self.notifyStatus { st in call.resolve(["status": st]) }
            }
        case "location":
            DispatchQueue.main.async { self.geo.authorize { call.resolve(["status": $0]) } }
        case "motion":
            guard CMPedometer.isStepCountingAvailable() else { return call.resolve(["status": "unavailable"]) }
            // 歩数計は、はじめてデータを読むときにiPhoneが許可を聞く
            let now = Date()
            pedometer.queryPedometerData(from: now.addingTimeInterval(-3600), to: now) { _, _ in
                DispatchQueue.main.async { call.resolve(["status": self.motionStatus()]) }
            }
        default:
            call.reject("知らない種類です")
        }
    }

    // ===== 今いる場所（許可がまだなら、iPhoneの許可の画面を1回だけ出してから取る） =====
    // 答え：{lat, lon, acc} または {code}（1=許可されていない 2=取れなかった 3=時間切れ）。ページの位置情報と同じ番号
    @objc func location(_ call: CAPPluginCall) {
        let precise = call.getBool("precise") ?? false
        let maxAge = call.getDouble("maxAge") ?? 1800
        let timeout = call.getDouble("timeout") ?? 15
        DispatchQueue.main.async {
            self.geo.authorize { st in
                if st != "granted" { return call.resolve(["code": 1]) }
                self.geo.locate(precise: precise, maxAge: maxAge, timeout: timeout) { loc, code in
                    if let loc { call.resolve(["lat": loc.coordinate.latitude, "lon": loc.coordinate.longitude, "acc": loc.horizontalAccuracy]) }
                    else { call.resolve(["code": code]) }
                }
            }
        }
    }

    // ===== ヘルスケアを読む（日ごと） =====
    private static let dayFmt: DateFormatter = {
        let f = DateFormatter(); f.calendar = Calendar(identifier: .gregorian); f.locale = Locale(identifier: "en_US_POSIX"); f.timeZone = TimeZone.current; f.dateFormat = "yyyy-MM-dd"; return f
    }()
    private static let hmFmt: DateFormatter = {
        let f = DateFormatter(); f.calendar = Calendar(identifier: .gregorian); f.locale = Locale(identifier: "en_US_POSIX"); f.timeZone = TimeZone.current; f.dateFormat = "HH:mm"; return f
    }()

    private func workoutKind(_ t: HKWorkoutActivityType) -> String {
        switch t {
        case .walking, .hiking: return "walk"
        case .running: return "run"
        case .traditionalStrengthTraining, .functionalStrengthTraining, .coreTraining, .highIntensityIntervalTraining, .crossTraining: return "strength"
        case .yoga, .flexibility, .pilates, .mindAndBody, .cooldown: return "yoga"
        case .cycling: return "cycle"
        case .swimming: return "swim"
        case .soccer, .basketball, .baseball, .tennis, .tableTennis, .badminton, .volleyball, .golf, .americanFootball, .rugby, .handball, .hockey, .softball, .squash, .racquetball: return "sport"
        case .socialDance, .cardioDance, .barre: return "dance"
        default: return "other"
        }
    }

    @objc func health(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else { return call.resolve(["days": []]) }
        let days = max(1, min(call.getInt("days") ?? 7, 31))
        let cal = Calendar.current
        let todayStart = cal.startOfDay(for: Date())
        guard let start = cal.date(byAdding: .day, value: -(days - 1), to: todayStart),
              let end = cal.date(byAdding: .day, value: 1, to: todayStart) else { return call.resolve(["days": []]) }
        var out: [String: [String: Any]] = [:]
        let lock = NSLock()
        func put(_ date: Date, _ key: String, _ value: Any) {
            let k = NKDevicePlugin.dayFmt.string(from: date)
            lock.lock(); var d = out[k] ?? ["date": k]; d[key] = value; out[k] = d; lock.unlock()
        }
        let group = DispatchGroup()

        // 日ごとの合計：歩数・活動で消費したカロリー・安静時の消費カロリー
        let sums: [(HKQuantityTypeIdentifier, HKUnit, String)] = [(.stepCount, .count(), "steps"), (.activeEnergyBurned, .kilocalorie(), "activeKcal"), (.basalEnergyBurned, .kilocalorie(), "basalKcal")]
        for (ident, unit, key) in sums {
            guard let qt = HKQuantityType.quantityType(forIdentifier: ident) else { continue }
            group.enter()
            let q = HKStatisticsCollectionQuery(quantityType: qt, quantitySamplePredicate: HKQuery.predicateForSamples(withStart: start, end: end), options: .cumulativeSum, anchorDate: todayStart, intervalComponents: DateComponents(day: 1))
            q.initialResultsHandler = { _, res, _ in
                res?.enumerateStatistics(from: start, to: end) { st, _ in
                    if let v = st.sumQuantity()?.doubleValue(for: unit), v > 0 { put(st.startDate, key, Int(v.rounded())) }
                }
                group.leave()
            }
            store.execute(q)
        }

        // 運動（ワークアウト）：種類と分
        group.enter()
        let wq = HKSampleQuery(sampleType: HKObjectType.workoutType(), predicate: HKQuery.predicateForSamples(withStart: start, end: end), limit: 200, sortDescriptors: nil) { _, samples, _ in
            var byDay: [Date: [[String: Any]]] = [:]
            for s in (samples as? [HKWorkout]) ?? [] {
                let mins = Int((s.duration / 60).rounded()); if mins < 1 { continue }
                byDay[cal.startOfDay(for: s.startDate), default: []].append(["kind": self.workoutKind(s.workoutActivityType), "minutes": mins])
            }
            for (d, list) in byDay { put(d, "workouts", list) }
            group.leave()
        }
        store.execute(wq)

        // 睡眠：起きた日の記録にする（終わりの時刻が15時より前ならその日、後なら次の日）
        // 2026-12-05 Apple Watch・iPhone・睡眠アプリなど、いくつものアプリが同じ夜を記録していると、前は足し算で長くなっていた。
        //   夜ごとに「記録したアプリ」に分け、いちばん詳しい1つ（眠りの種類があるもの → 長いもの）だけを使う。
        //   同じアプリの中でも重なりは1回だけ数え、3時間以上あいた昼寝などは「その夜の眠り」に入れない
        if let sleepType = HKObjectType.categoryType(forIdentifier: .sleepAnalysis),
           let sStart = cal.date(byAdding: .hour, value: -6, to: start) {
            group.enter()
            let sq = HKSampleQuery(sampleType: sleepType, predicate: HKQuery.predicateForSamples(withStart: sStart, end: end), limit: HKObjectQueryNoLimit, sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)]) { _, samples, _ in
                var byNight: [Date: [String: (name: String, items: [NKSleepPiece])]] = [:]
                for s in (samples as? [HKCategorySample]) ?? [] {
                    guard s.endDate > s.startDate else { continue }
                    var night = cal.startOfDay(for: s.endDate)
                    if cal.component(.hour, from: s.endDate) >= 15, let n = cal.date(byAdding: .day, value: 1, to: night) { night = n }
                    let src = s.sourceRevision.source
                    var g = byNight[night] ?? [:]
                    var e = g[src.bundleIdentifier] ?? (name: src.name, items: [])
                    e.items.append(NKSleepPiece(start: s.startDate, end: s.endDate, value: s.value))
                    g[src.bundleIdentifier] = e; byNight[night] = g
                }
                for (d, sources) in byNight where d >= start && d < end {
                    var best: NKSleepNight? = nil
                    for (_, e) in sources {
                        guard let n = NKSleepNight.make(e.items, source: e.name) else { continue }
                        if best == nil || n.betterThan(best!) { best = n }
                    }
                    guard let n = best else { continue }
                    let mins = Int((n.asleep / 60).rounded()); if mins < 60 || mins > 18 * 60 { continue }
                    var v: [String: Any] = ["bed": NKDevicePlugin.hmFmt.string(from: n.bed), "wake": NKDevicePlugin.hmFmt.string(from: n.wake), "minutes": mins,
                                            "source": n.source, "sources": sources.count, "inBedOnly": n.inBedOnly]
                    if n.hasStages { v["stages"] = ["deep": Int((n.deep / 60).rounded()), "core": Int((n.core / 60).rounded()), "rem": Int((n.rem / 60).rounded()), "awake": Int((n.awake / 60).rounded())] }
                    put(d, "sleep", v)
                }
                group.leave()
            }
            store.execute(sq)
        }

        group.notify(queue: .main) {
            call.resolve(["days": Array(out.values)])
        }
    }

    // ===== モーションとフィットネス（iPhoneの歩数計。iPhoneに残っているのは7日分） =====
    @objc func motion(_ call: CAPPluginCall) {
        guard CMPedometer.isStepCountingAvailable() else { return call.resolve(["days": []]) }
        let days = max(1, min(call.getInt("days") ?? 7, 7))
        let cal = Calendar.current
        let todayStart = cal.startOfDay(for: Date())
        var out: [[String: Any]] = []
        let lock = NSLock()
        let group = DispatchGroup()
        for i in 0..<days {
            guard let s = cal.date(byAdding: .day, value: -i, to: todayStart) else { continue }
            let e = i == 0 ? Date() : (cal.date(byAdding: .day, value: 1, to: s) ?? s)
            group.enter()
            pedometer.queryPedometerData(from: s, to: e) { data, _ in
                if let data, data.numberOfSteps.intValue > 0 {
                    var d: [String: Any] = ["date": NKDevicePlugin.dayFmt.string(from: s), "steps": data.numberOfSteps.intValue]
                    if let m = data.distance { d["meters"] = Int(m.doubleValue.rounded()) }
                    if let f = data.floorsAscended { d["floors"] = f.intValue }
                    lock.lock(); out.append(d); lock.unlock()
                }
                group.leave()
            }
        }
        group.notify(queue: .main) { call.resolve(["days": out]) }
    }

    // ===== 通知（リマインダー） =====
    // items: [{id, title, body, date:"yyyy-MM-dd", time:"HH:mm"}]（その日のその時刻に1回だけ。画面側で7日分ずつ入れ直す）
    @objc func schedule(_ call: CAPPluginCall) {
        let items = call.getArray("items", JSObject.self) ?? []
        let center = UNUserNotificationCenter.current()
        center.getPendingNotificationRequests { reqs in
            let mine = reqs.map { $0.identifier }.filter { $0.hasPrefix(self.idPrefix) }
            center.removePendingNotificationRequests(withIdentifiers: mine)
            let f = DateFormatter(); f.calendar = Calendar(identifier: .gregorian); f.locale = Locale(identifier: "en_US_POSIX"); f.timeZone = TimeZone.current; f.dateFormat = "yyyy-MM-dd HH:mm"
            var count = 0
            for it in items.prefix(60) {
                guard let id = it["id"] as? String, let title = it["title"] as? String,
                      let date = it["date"] as? String, let time = it["time"] as? String,
                      let when = f.date(from: date + " " + time), when > Date() else { continue }
                let c = UNMutableNotificationContent()
                c.title = title
                c.body = (it["body"] as? String) ?? ""
                c.sound = .default
                if let link = it["link"] as? String { c.userInfo = ["link": link] }
                let comps = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: when)
                let req = UNNotificationRequest(identifier: self.idPrefix + id, content: c, trigger: UNCalendarNotificationTrigger(dateMatching: comps, repeats: false))
                center.add(req, withCompletionHandler: nil)
                count += 1
            }
            DispatchQueue.main.async { call.resolve(["count": count]) }
        }
    }

    // 2026-12-12 ヘルスケアAppを開く（睡眠スケジュールの設定へ案内するため。ほかのアプリはスケジュールを作れない）
    // 2026-12-12 生年月日の回して選ぶところ：iPhoneのタイマーと同じ「カチッ」（1目盛りごとの軽い振動）
    private var selGen: UISelectionFeedbackGenerator?
    // 2026-12-31 ホーム画面のウィジェット：今日の状態（数字と記録したかどうかだけ）を App Group に書いて、ウィジェットを描き直す
    @objc func widget(_ call: CAPPluginCall) {
        guard let json = call.getString("json"), json.count < 20000 else { call.resolve(["ok": false]); return }
        let ud = UserDefaults(suiteName: "group.com.nakakaramo.app")
        if ud?.string(forKey: "widget") == json { call.resolve(["ok": true, "same": true]); return }
        ud?.set(json, forKey: "widget")
        if #available(iOS 14.0, *) { WidgetCenter.shared.reloadAllTimelines() }
        call.resolve(["ok": ud != nil])
    }
    @objc func tick(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if self.selGen == nil { self.selGen = UISelectionFeedbackGenerator() }
            self.selGen?.selectionChanged()
            self.selGen?.prepare()
            call.resolve()
        }
    }
    // はじめの質問の「次へ」を、iPhoneが描くボタンで出す・消す（キーボードと一緒にぴったり動かすため）
    @objc func foot(_ call: CAPPluginCall) {
        var o: [String: Any] = ["show": call.getBool("show") ?? false, "off": call.getBool("off") ?? false,
                                "label": call.getString("label") ?? "次へ", "bg": call.getString("bg") ?? ""]
        for k in ["x", "y", "w", "h", "fs"] { o[k] = NSNumber(value: call.getDouble(k) ?? 0) }
        DispatchQueue.main.async {
            (self.bridge?.viewController as? MainViewController)?.nkFootSet(o)
            call.resolve(["ok": true])
        }
    }
    @objc func openHealth(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let url = URL(string: "x-apple-health://") else { call.reject("no url"); return }
            UIApplication.shared.open(url, options: [:]) { ok in ok ? call.resolve() : call.reject("cannot open") }
        }
    }
    @objc func openSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
            call.resolve()
        }
    }
}

// iPhoneの位置情報（アプリを使っている間だけ）。許可を聞く・今の場所を1回取る
final class NKLocation: NSObject, CLLocationManagerDelegate {
    private let mgr = CLLocationManager()
    private var authWaiters: [(String) -> Void] = []
    private var locWaiters: [(CLLocation?, Int) -> Void] = []
    private var timer: Timer?

    override init() { super.init(); mgr.delegate = self }

    static func status() -> String {
        guard CLLocationManager.locationServicesEnabled() else { return "denied" }
        switch CLLocationManager().authorizationStatus {
        case .authorizedWhenInUse, .authorizedAlways: return "granted"
        case .denied: return "denied"
        case .restricted: return "restricted"
        default: return "notDetermined"
        }
    }

    func authorize(_ done: @escaping (String) -> Void) {
        let st = NKLocation.status()
        if st != "notDetermined" { return done(st) }
        authWaiters.append(done)
        if authWaiters.count == 1 { mgr.requestWhenInUseAuthorization() }
    }

    func locate(precise: Bool, maxAge: Double, timeout: Double, _ done: @escaping (CLLocation?, Int) -> Void) {
        if let l = mgr.location, -l.timestamp.timeIntervalSinceNow < maxAge { return done(l, 0) }
        locWaiters.append(done)
        if locWaiters.count > 1 { return }
        mgr.desiredAccuracy = precise ? kCLLocationAccuracyNearestTenMeters : kCLLocationAccuracyHundredMeters
        mgr.requestLocation()
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: max(3, timeout), repeats: false) { [weak self] _ in self?.finish(nil, 3) }
    }

    private func finish(_ l: CLLocation?, _ code: Int) {
        timer?.invalidate(); timer = nil
        let w = locWaiters; locWaiters = []
        w.forEach { $0(l, code) }
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let st = NKLocation.status()
        if st == "notDetermined" || authWaiters.isEmpty { return }
        let w = authWaiters; authWaiters = []
        w.forEach { $0(st) }
    }
    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) { finish(locations.last, 0) }
    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        let code = (error as? CLError)?.code == .denied ? 1 : 2
        finish(nil, code)
    }
}

// ===== 睡眠の計算（2026-12-05） =====
// 値：0＝ベッドの中、1＝眠っていた（種類なし）、2＝起きていた、3＝コア、4＝深い、5＝レム（3〜5は iOS 16 から）
struct NKSleepPiece { let start: Date; let end: Date; let value: Int }

struct NKSleepNight {
    var bed: Date; var wake: Date; var asleep: TimeInterval
    var deep: TimeInterval = 0; var core: TimeInterval = 0; var rem: TimeInterval = 0; var awake: TimeInterval = 0
    var inBedOnly = false; var source = ""
    var hasStages: Bool { deep + core + rem > 0 }

    // 重なっている時間は1回だけ数える
    static func union(_ list: [(Date, Date)]) -> [(Date, Date)] {
        var out: [(Date, Date)] = []
        for (a, b) in list.sorted(by: { $0.0 < $1.0 }) {
            if let last = out.last, a <= last.1 { out[out.count - 1].1 = max(last.1, b) } else { out.append((a, b)) }
        }
        return out
    }
    static func total(_ list: [(Date, Date)], in lo: Date, _ hi: Date) -> TimeInterval {
        union(list).reduce(0.0) { acc, r in let a = max(r.0, lo), b = min(r.1, hi); return acc + max(0.0, b.timeIntervalSince(a)) }
    }

    // 1つのアプリの記録から、その夜のいちばん長い眠りのかたまりを作る（3時間以上あいたら別のかたまり）
    static func make(_ items: [NKSleepPiece], source: String) -> NKSleepNight? {
        let asleepVals: Set<Int> = [1, 3, 4, 5]
        var pieces = items.filter { asleepVals.contains($0.value) }
        var inBedOnly = false
        if pieces.isEmpty { pieces = items.filter { $0.value == 0 }; inBedOnly = true }
        guard !pieces.isEmpty else { return nil }
        let merged = union(pieces.map { ($0.start, $0.end) })
        var clusters: [[(Date, Date)]] = []
        for r in merged {
            if let last = clusters.last?.last, r.0.timeIntervalSince(last.1) <= 3 * 3600 { clusters[clusters.count - 1].append(r) } else { clusters.append([r]) }
        }
        guard let main = clusters.max(by: { a, b in a.reduce(0.0) { $0 + $1.1.timeIntervalSince($1.0) } < b.reduce(0.0) { $0 + $1.1.timeIntervalSince($1.0) } }),
              let lo = main.first?.0, let hi = main.last?.1 else { return nil }
        var n = NKSleepNight(bed: lo, wake: hi, asleep: main.reduce(0.0) { $0 + $1.1.timeIntervalSince($1.0) })
        n.inBedOnly = inBedOnly; n.source = source
        if !inBedOnly {
            let pick: (Int) -> [(Date, Date)] = { v in items.filter { $0.value == v }.map { ($0.start, $0.end) } }
            n.deep = total(pick(4), in: lo, hi); n.core = total(pick(3), in: lo, hi); n.rem = total(pick(5), in: lo, hi); n.awake = total(pick(2), in: lo, hi)
        }
        return n
    }

    // どちらのアプリの記録を使うか：眠っていた記録がある → 眠りの種類がある → 長い
    func betterThan(_ o: NKSleepNight) -> Bool {
        if inBedOnly != o.inBedOnly { return !inBedOnly }
        if hasStages != o.hasStages { return hasStages }
        return asleep > o.asleep
    }
}


// Appleでサインイン：nonce（使い捨ての合言葉）をハッシュにしてAppleへ、元の値はSupabaseへ渡して、なりすましを防ぐ
final class NKAppleAuth: NSObject, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    private let rawNonce: String
    private weak var window: UIWindow?
    private let done: (Result<[String: Any], Error>) -> Void

    init(window: UIWindow?, done: @escaping (Result<[String: Any], Error>) -> Void) {
        let cs = Array("0123456789ABCDEFGHIJKLMNOPQRSTUVXYZabcdefghijklmnopqrstuvwxyz-._")
        var n = ""; for _ in 0..<32 { n.append(cs[Int.random(in: 0..<cs.count)]) }
        self.rawNonce = n; self.window = window; self.done = done
        super.init()
    }

    func start() {
        let req = ASAuthorizationAppleIDProvider().createRequest()
        req.requestedScopes = [.email]
        req.nonce = SHA256.hash(data: Data(rawNonce.utf8)).map { String(format: "%02x", $0) }.joined()
        let c = ASAuthorizationController(authorizationRequests: [req])
        c.delegate = self; c.presentationContextProvider = self
        c.performRequests()
    }

    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        if let w = window { return w }
        let ws = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        return ws.compactMap { $0.keyWindow }.first ?? ws.first.map { UIWindow(windowScene: $0) } ?? UIWindow()
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let cred = authorization.credential as? ASAuthorizationAppleIDCredential, let t = cred.identityToken, let token = String(data: t, encoding: .utf8) else {
            return done(.failure(NSError(domain: "NKApple", code: 1, userInfo: [NSLocalizedDescriptionKey: "Appleから情報を受け取れませんでした"])))
        }
        var r: [String: Any] = ["idToken": token, "nonce": rawNonce, "user": cred.user]
        if let c = cred.authorizationCode, let s = String(data: c, encoding: .utf8) { r["code"] = s }
        if let e = cred.email { r["email"] = e }
        done(.success(r))
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) { done(.failure(error)) }
}

final class NKWebAnchor: NSObject, ASWebAuthenticationPresentationContextProviding {
    private weak var window: UIWindow?
    init(window: UIWindow?) { self.window = window; super.init() }
    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        if let w = window { return w }
        let ws = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        return ws.compactMap { $0.keyWindow }.first ?? ws.first.map { UIWindow(windowScene: $0) } ?? UIWindow()
    }
}
