import Charts
import SwiftUI

struct StudioSeries {
    let now: [Int]
    let prior: [Int]
    let current: Int
    let previous: Int
    init(values: [Int], days: Int, snapshot: Bool) {
        now = Array(values.suffix(days))
        prior = Array(values.dropLast(now.count).suffix(days))
        current = snapshot ? now.last ?? 0 : now.reduce(0, +)
        previous = snapshot ? prior.last ?? 0 : prior.reduce(0, +)
    }
}

struct StudioTrends: View {
    let data: Record
    @Binding var days: Int
    let posts: [Record]
    let zone: TimeZone
    let mayEdit: Bool
    @State private var metric = "members"
    @State private var currency = "CHF"
    @State private var compare = true
    @State private var markers = true
    @State private var selected: Int?
    @State private var editor: PublicationTarget?
    private var sales: Record? {
        data["revenue"].array.first { $0["currency"].string == currency } ?? data["revenue"].array.first
    }
    private var amounts: Bool { metric == "revenue" }
    private var series: StudioSeries {
        let raw = amounts ? sales?["values"].array ?? [] : data[metric].array
        let values = raw.isEmpty ? Array(repeating: 0, count: days * 2) : raw.map(\.number)
        return StudioSeries(values: values, days: days, snapshot: metric == "members")
    }
    private var dates: [String] {
        let last = (data["to"].string + "T12:00:00Z").apiDate
        return StudioPeriod(days, zone: last == nil ? zone : TimeZone(secondsFromGMT: 0)!, now: last ?? Date()).days
    }
    private var mappedPosts: [Int:[Record]] {
        guard mayEdit, markers else { return [:] }
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = zone
        formatter.dateFormat = "yyyy-MM-dd"
        let keys = dates
        var output = [Int:[Record]]()
        for post in posts {
            guard let at = post["published_at"].string.apiDate,
                let index = keys.firstIndex(of: formatter.string(from: at)) else { continue }
            output[index, default: []].append(post)
        }
        return output
    }
    private func format(_ value: Int) -> String {
        if !amounts { return value.formatted() }
        return Record(["amount_minor":value, "currency":sales?["currency"].string ?? currency]).money
    }
    var body: some View {
        let stats = series
        let dates = self.dates
        let counts = mappedPosts
        VStack(alignment: .leading, spacing: 14) {
            ViewThatFits(in: .horizontal) {
                HStack { metrics.fixedSize(); Spacer(); period.fixedSize() }
                VStack(alignment: .leading) { metrics; period }
            }
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                Text(format(stats.current)).font(.title.bold().monospacedDigit())
                if compare && !stats.prior.isEmpty {
                    Text(format(stats.previous)).foregroundStyle(.secondary).monospacedDigit()
                        .accessibilityLabel("Vorperiode")
                }
                Spacer()
                if amounts, data["revenue"].array.count > 1 {
                    Picker("Währung", selection: Binding(get: { sales?["currency"].string ?? currency }, set: { currency = $0 })) {
                        ForEach(data["revenue"].array.map { $0["currency"].string }, id: \.self) { Text($0).tag($0) }
                    }.fixedSize().labelsHidden()
                }
            }
            Chart {
                if compare {
                    ForEach(stats.prior.indices, id: \.self) { i in
                        LineMark(x: .value("Tag", i), y: .value("Vorperiode", stats.prior[i]), series: .value("Serie", "prior"))
                            .foregroundStyle(.secondary).lineStyle(StrokeStyle(lineWidth: 1.5, dash: [4]))
                    }
                }
                ForEach(stats.now.indices, id: \.self) { i in
                    LineMark(x: .value("Tag", i), y: .value("Aktuell", stats.now[i]), series: .value("Serie", "current"))
                        .foregroundStyle(Color.ovateo).lineStyle(StrokeStyle(lineWidth: 2))
                    if counts[i] != nil {
                        PointMark(x: .value("Tag", i), y: .value("Aktuell", stats.now[i]))
                            .foregroundStyle(Color.ovateo).symbolSize(52)
                    }
                }
                if let selected, stats.now.indices.contains(selected) {
                    RuleMark(x: .value("Tag", selected)).foregroundStyle(.secondary)
                }
            }.frame(height: 176)
                .chartYAxis {
                    AxisMarks { value in
                        AxisGridLine()
                        if let raw = value.as(Int.self) { AxisValueLabel(format(raw)) }
                    }
                }
                .chartXAxis {
                    AxisMarks(values: .automatic(desiredCount: 6)) { value in
                        if let index = value.as(Int.self), dates.indices.contains(index) {
                            AxisValueLabel(String(dates[index].suffix(5)))
                        }
                    }
                }.chartXSelection(value: $selected)
            HStack {
                Toggle("Vorperiode", isOn: $compare)
                if mayEdit { Toggle("Beiträge", isOn: $markers) }
                Spacer()
                if let selected, dates.indices.contains(selected), stats.now.indices.contains(selected) {
                    Text(dates[selected] + " · " + format(stats.now[selected])).monospacedDigit()
                }
            }.toggleStyle(.checkbox)
            if let selected, let rows = counts[selected] {
                Records(rows) { post in
                    Button(post.name) { editor = PublicationTarget(post: post) }.buttonStyle(.link)
                }
            }
        }.sheet(item: $editor) { PostEditor($0) }
    }
    private var metrics: some View {
        Picker("Kennzahl", selection: $metric) {
            if data["revenue"].exists { Text("Umsatz").tag("revenue") }
            Text("Aktive Mitglieder").tag("members")
            if data["post_views"].exists { Text("Aufrufe").tag("post_views") }
        }.pickerStyle(.segmented).labelsHidden()
    }
    private var period: some View {
        Picker("Zeitraum", selection: $days) {
            ForEach([7, 30, 90], id: \.self) { Text("Letzte \($0) Tage").tag($0) }
        }.labelsHidden()
    }
}
