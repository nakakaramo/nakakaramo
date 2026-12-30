// 2026-12-31 Keiichiro「全部お願い」：iPhoneのホーム画面ウィジェット
// アプリ（ナカカラモ）が保存のたびに App Group（group.com.nakakaramo.app）へ書く「今日の状態」（数字と記録したかどうかだけ）を表示する
import WidgetKit
import SwiftUI

private let kGroup = "group.com.nakakaramo.app"
private let kGreen = Color(red: 0.29, green: 0.44, blue: 0.20)   // ブランドの緑
private let kLeaf = Color(red: 0.55, green: 0.70, blue: 0.30)    // 黄緑

struct NKData {
    var date: String = ""
    var skinRecorded = false
    var skinLabel: String? = nil
    var records: [String: Bool] = [:]
    var count = 0
    var total = 4
    var reminder = "今日の肌を記録しましょう"
    var link = "#/new/skin"

    static func load() -> NKData {
        var d = NKData()
        guard let s = UserDefaults(suiteName: kGroup)?.string(forKey: "widget"),
              let data = s.data(using: .utf8),
              let j = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { return d }
        d.date = j["date"] as? String ?? ""
        if let sk = j["skin"] as? [String: Any] { d.skinRecorded = sk["recorded"] as? Bool ?? false; d.skinLabel = sk["label"] as? String }
        if let r = j["records"] as? [String: Bool] { d.records = r }
        d.count = j["recordCount"] as? Int ?? d.records.values.filter { $0 }.count
        d.total = j["recordTotal"] as? Int ?? 4
        if let rm = j["reminder"] as? [String: Any] { d.reminder = rm["text"] as? String ?? d.reminder; d.link = rm["link"] as? String ?? d.link }
        // 日付が変わったら、きのうの記録は出さない（まだ今日は記録していない）
        let f = DateFormatter(); f.calendar = Calendar(identifier: .gregorian); f.locale = Locale(identifier: "en_US_POSIX"); f.dateFormat = "yyyy-MM-dd"
        if !d.date.isEmpty && d.date != f.string(from: Date()) {
            d.skinRecorded = false; d.skinLabel = nil; d.records = [:]; d.count = 0; d.reminder = "今日の肌を記録しましょう"; d.link = "#/new/skin"
        }
        return d
    }
}

struct NKEntry: TimelineEntry { let date: Date; let d: NKData }

struct NKProvider: TimelineProvider {
    func placeholder(in context: Context) -> NKEntry { NKEntry(date: Date(), d: NKData()) }
    func getSnapshot(in context: Context, completion: @escaping (NKEntry) -> Void) { completion(NKEntry(date: Date(), d: context.isPreview ? NKData(skinRecorded: true, skinLabel: "良い", records: ["skin": true, "meal": true], count: 2, reminder: "睡眠を記録しましょう", link: "#/new/sleep") : NKData.load())) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<NKEntry>) -> Void) {
        let now = Date(), cal = Calendar.current
        // 日付が変わったら表示を切り替える（アプリを開かなくても、0時に「未記録」に戻る）
        let midnight = cal.startOfDay(for: cal.date(byAdding: .day, value: 1, to: now) ?? now.addingTimeInterval(86400))
        completion(Timeline(entries: [NKEntry(date: now, d: NKData.load()), NKEntry(date: midnight.addingTimeInterval(5), d: NKData.load())], policy: .after(now.addingTimeInterval(3600))))
    }
}

private func openURL(_ link: String) -> URL { URL(string: "nakakaramo://open" + (link.hasPrefix("#") ? link : "#/home")) ?? URL(string: "nakakaramo://open#/home")! }

struct Dot: View {
    let on: Bool; let label: String
    var body: some View {
        VStack(spacing: 3) {
            ZStack { Circle().fill(on ? kGreen : Color.gray.opacity(0.18)).frame(width: 22, height: 22)
                if on { Image(systemName: "checkmark").font(.system(size: 11, weight: .bold)).foregroundColor(.white) } }
            Text(label).font(.system(size: 10, weight: .medium)).foregroundColor(.secondary)
        }
    }
}

struct NKSmall: View {
    let d: NKData
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 4) { Image(systemName: "leaf.fill").font(.system(size: 11)).foregroundColor(kLeaf); Text("ナカカラモ").font(.system(size: 11, weight: .semibold)).foregroundColor(kGreen) }
            Spacer(minLength: 0)
            Text("今日の肌").font(.system(size: 11)).foregroundColor(.secondary)
            Text(d.skinRecorded ? (d.skinLabel ?? "記録済み") : "未記録").font(.system(size: 22, weight: .bold)).foregroundColor(d.skinRecorded ? kGreen : .primary).lineLimit(1).minimumScaleFactor(0.7)
            Text("記録 \(d.count)/\(d.total)").font(.system(size: 12, weight: .medium)).foregroundColor(.secondary)
            Text(d.reminder).font(.system(size: 11)).foregroundColor(.primary).lineLimit(2).minimumScaleFactor(0.85)
        }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

struct NKMedium: View {
    let d: NKData
    var body: some View {
        HStack(spacing: 14) {
            NKSmall(d: d)
            VStack(spacing: 10) {
                HStack(spacing: 12) { Dot(on: d.records["skin"] ?? false, label: "肌"); Dot(on: d.records["meal"] ?? false, label: "食事") }
                HStack(spacing: 12) { Dot(on: d.records["sleep"] ?? false, label: "睡眠"); Dot(on: d.records["exercise"] ?? false, label: "運動") }
            }
        }
    }
}

struct NKView: View {
    @Environment(\.widgetFamily) var family
    let e: NKEntry
    var body: some View {
        let v = Group {
            switch family {
            case .systemMedium: NKMedium(d: e.d)
            default: NKSmall(d: e.d)
            }
        }.widgetURL(openURL(e.d.link))
        if #available(iOSApplicationExtension 17.0, *) { v.containerBackground(for: .widget) { Color(.systemBackground) } }
        else { v.padding(14).background(Color(.systemBackground)) }
    }
}

@available(iOSApplicationExtension 16.0, *)
struct NKLockView: View {
    @Environment(\.widgetFamily) var family
    let e: NKEntry
    var body: some View {
        Group {
            switch family {
            case .accessoryCircular:
                ZStack { AccessoryWidgetBackground(); VStack(spacing: 0) { Text("\(e.d.count)/\(e.d.total)").font(.system(size: 15, weight: .bold)); Text("記録").font(.system(size: 9)) } }
            case .accessoryInline:
                Text("ナカカラモ 記録 \(e.d.count)/\(e.d.total)")
            default:
                VStack(alignment: .leading, spacing: 2) { Text("今日の肌：" + (e.d.skinRecorded ? (e.d.skinLabel ?? "記録済み") : "未記録")).font(.system(size: 13, weight: .semibold)); Text(e.d.reminder).font(.system(size: 11)).lineLimit(2) }
            }
        }.widgetURL(openURL(e.d.link))
    }
}

struct NakakaramoWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "NakakaramoWidget", provider: NKProvider()) { e in NKView(e: e) }
            .configurationDisplayName("今日の記録")
            .description("今日の肌の調子と、記録したかどうかを表示します。押すと、次に記録するものを開きます。")
            .supportedFamilies([.systemSmall, .systemMedium])
    }
}

@available(iOSApplicationExtension 16.0, *)
struct NakakaramoLockWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "NakakaramoLockWidget", provider: NKProvider()) { e in NKLockView(e: e) }
            .configurationDisplayName("今日の記録（ロック画面）")
            .description("ロック画面に、今日の記録の数を表示します。")
            .supportedFamilies([.accessoryCircular, .accessoryRectangular, .accessoryInline])
    }
}

@main
struct NakakaramoWidgets: WidgetBundle {
    @WidgetBundleBuilder
    var body: some Widget {
        NakakaramoWidget()
        if #available(iOSApplicationExtension 16.0, *) { NakakaramoLockWidget() }
    }
}
