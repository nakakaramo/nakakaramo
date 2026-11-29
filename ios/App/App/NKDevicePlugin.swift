// ナカカラモ：iPhoneの機能へのアクセス（ヘルスケア・カメラ・写真・通知・モーションとフィットネス）
// ・status   … 5つのアクセス許可の今の状態を返す
// ・request  … 1つのアクセス許可を、iPhoneの確認画面で聞く（画面側で目的を説明してから呼ぶ）
// ・health   … ヘルスケアから、日ごとの歩数・睡眠・運動・消費カロリーを読む（読むだけ。書き込みはしない）
// ・motion   … iPhoneの歩数計（モーションとフィットネス）から、日ごとの歩数・距離・上った階数を読む（7日分まで）
// ・schedule … 通知（リマインダー）を登録し直す（このアプリが前に登録したものは消してから入れる）
// ・openSettings … iPhoneの「設定」のナカカラモの画面を開く（拒否したあとに変えたいとき）
import Foundation
import UIKit
import Capacitor
import HealthKit
import AVFoundation
import Photos
import UserNotifications
import CoreMotion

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
    ]

    private let store = HKHealthStore()
    private let pedometer = CMPedometer()
    private let idPrefix = "nk-"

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

    @objc func status(_ call: CAPPluginCall) {
        healthStatus { h in
            self.notifyStatus { n in
                DispatchQueue.main.async {
                    call.resolve(["health": h, "camera": self.cameraStatus(), "photos": self.photosStatus(), "notifications": n, "motion": self.motionStatus()])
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

        // 睡眠：起きた日の記録にする（前の日の18時〜その日の15時の間の「眠っていた」時間）
        if let sleepType = HKObjectType.categoryType(forIdentifier: .sleepAnalysis),
           let sStart = cal.date(byAdding: .hour, value: -6, to: start) {
            group.enter()
            let sq = HKSampleQuery(sampleType: sleepType, predicate: HKQuery.predicateForSamples(withStart: sStart, end: end), limit: HKObjectQueryNoLimit, sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)]) { _, samples, _ in
                var nights: [Date: (bed: Date, wake: Date, asleep: TimeInterval, inBedOnly: Bool)] = [:]
                for s in (samples as? [HKCategorySample]) ?? [] {
                    // 値：0＝ベッドの中、1＝眠っていた（種類なし）、2＝起きていた、3〜5＝眠りの種類（iOS 16から）
                    let inBed = s.value == 0
                    if s.value == 2 { continue }
                    // 起きた日：終わりの時刻が15時より前ならその日、後なら次の日（夜ふかしで朝に寝た人も、その日の朝の記録になる）
                    var night = cal.startOfDay(for: s.endDate)
                    if cal.component(.hour, from: s.endDate) >= 15, let n = cal.date(byAdding: .day, value: 1, to: night) { night = n }
                    var cur = nights[night] ?? (bed: s.startDate, wake: s.endDate, asleep: 0, inBedOnly: true)
                    if !inBed {
                        if cur.inBedOnly { cur = (bed: s.startDate, wake: s.endDate, asleep: 0, inBedOnly: false) }
                        cur.bed = min(cur.bed, s.startDate); cur.wake = max(cur.wake, s.endDate); cur.asleep += s.endDate.timeIntervalSince(s.startDate)
                    } else if cur.inBedOnly {
                        cur.bed = min(cur.bed, s.startDate); cur.wake = max(cur.wake, s.endDate); cur.asleep += s.endDate.timeIntervalSince(s.startDate)
                    }
                    nights[night] = cur
                }
                for (d, n) in nights where d >= start && d < end {
                    let mins = Int((n.asleep / 60).rounded()); if mins < 60 || mins > 18 * 60 { continue }
                    put(d, "sleep", ["bed": NKDevicePlugin.hmFmt.string(from: n.bed), "wake": NKDevicePlugin.hmFmt.string(from: n.wake), "minutes": mins])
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

    @objc func openSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
            call.resolve()
        }
    }
}
