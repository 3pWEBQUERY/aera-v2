import Charts
import SwiftUI

struct StudioReport: View {
    @Environment(Session.self) private var session
    let area: DeskArea
    @State private var count: Int
    @State private var filter: String
    @State private var choices = [Record]()
    @State private var blocks = [Record]()
    @State private var current: StudioMetrics?
    @State private var prior: StudioMetrics?
    @State private var issue: String?
    @State private var revision = 0
    @State private var selected = ""
    @State private var currency = "CHF"
    @AppStorage("studio.report.visible") private var columns = StudioMetrics.defaults.joined(separator: ",")
    @AppStorage("studio.report.compare") private var compare = true
    @AppStorage("studio.report.bars") private var bars = false
    @State private var editing = false
    init(area: DeskArea, days: Int = 30, filter: String = "") {
        self.area = area
        _count = State(initialValue: StudioPeriod.choices.contains(days) ? days : 30)
        _filter = State(initialValue: filter)
    }
    private var revenue: Bool { area.base == "/analytics" }
    private var links: Bool { area.base == "/link-page/stats" }
    private var forums: Bool { area.base == "/analytics/forums" }
    private var keys: [String] {
        if links { return ["views", "clicks"] }
        if forums { return ["active_members", "new_threads", "replies"] }
        return StudioMetrics.visible(columns)
    }
    private var metric: String { keys.contains(selected) ? selected : keys[0] }
    private var codes: [String] {
        let known = (current?.currencies ?? []) + (prior?.currencies ?? [])
        return Market.currencies.filter { known.contains($0) }
    }
    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Label(LocalizedStringKey(area.name), systemImage: area.icon).font(.title2.bold())
                Spacer()
                Picker("Zeitraum", selection: $count) {
                    ForEach(StudioPeriod.choices, id: \.self) { Text("\($0) Tage").tag($0) }
                }.labelsHidden().pickerStyle(.segmented).fixedSize()
                Button("Aktualisieren", systemImage: "arrow.clockwise") { revision += 1 }.labelStyle(.iconOnly)
            }.padding()
            Divider()
            if let issue {
                Spacer()
                Retry(error: issue) { revision += 1 }
                Spacer()
            } else if let current {
                ScrollView {
                    VStack(alignment: .leading, spacing: 18) {
                        controls
                        Text(current.summary["from"].string + " – " + current.summary["to"].string).font(.callout)
                            .foregroundStyle(.secondary)
                        if links || forums || revenue {
                            cards(current)
                            MetricChart(
                                current: current, prior: compare ? prior : nil, metric: metric, currency: currency,
                                bars: bars
                            )
                            .id(metric + currency + String(count))
                        }
                        StudioBreakdown(data: current.summary, base: area.base, currency: currency, blocks: blocks)
                    }.padding(20).frame(maxWidth: 1040).frame(maxWidth: .infinity)
                }
            } else {
                Spacer()
                ProgressView()
                Spacer()
            }
        }.navigationTitle(area.name)
            .task(id: area.base) { await options() }
            .task(id: area.base + "|" + String(count) + "|" + filter + "|" + String(revision)) { await load() }
    }
    private var controls: some View {
        HStack {
            if revenue && codes.count > 1 {
                Picker("Währung", selection: $currency) { ForEach(codes, id: \.self) { Text($0).tag($0) } }
                    .labelsHidden().fixedSize()
            }
            if links || forums {
                Picker(links ? "Seite" : "Forum", selection: $filter) {
                    Text(links ? "Hauptseite" : "Alle Foren").tag("")
                    ForEach(choices, id: \.selfID) { item in
                        Text(item.name.nonempty ?? item["slug"].string).tag(item.selfID)
                    }
                }.labelsHidden().frame(maxWidth: 240)
            }
            Spacer()
            if links || revenue || forums {
                Toggle("Vorperiode", isOn: $compare).toggleStyle(.checkbox)
                Picker("Diagramm", selection: $bars) {
                    Label("Linie", systemImage: "chart.xyaxis.line").tag(false)
                    Label("Balken", systemImage: "chart.bar").tag(true)
                }.pickerStyle(.segmented).labelsHidden().labelStyle(.iconOnly).fixedSize()
            }
            if revenue {
                Button("Kennzahlen", systemImage: "slider.horizontal.3") { editing = true }.popover(
                    isPresented: $editing
                ) {
                    MetricChoices(columns: $columns).padding().frame(width: 360)
                }
            }
        }
    }
    private func cards(_ current: StudioMetrics) -> some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 155), spacing: 10)], spacing: 10) {
            ForEach(keys, id: \.self) { key in
                let value = current.value(key, currency: currency)
                let before = prior?.value(key, currency: currency)
                Button {
                    selected = key
                } label: {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(LocalizedStringKey(StudioMetrics.label(key))).font(.callout).lineLimit(2).frame(
                            minHeight: 32, alignment: .bottomLeading)
                        Text(StudioMetrics.display(value, metric: key, currency: currency))
                            .font(.title2.bold().monospacedDigit()).lineLimit(1).minimumScaleFactor(0.65)
                        if compare, let before {
                            let delta = value.map { Double($0 - before) / Double(max(1, before)) }
                            HStack {
                                Text(StudioMetrics.display(before, metric: key, currency: currency))
                                Spacer()
                                if before > 0, let delta {
                                    Text(
                                        delta.formatted(
                                            .percent.precision(.fractionLength(1)).sign(strategy: .always())))
                                }
                            }.font(.caption.monospacedDigit()).foregroundStyle(.secondary).lineLimit(1)
                                .minimumScaleFactor(0.65)
                        }
                    }.padding(12).frame(maxWidth: .infinity, alignment: .leading)
                        .background(
                            metric == key ? Color.ovateo.opacity(0.14) : Color.secondary.opacity(0.07),
                            in: .rect(cornerRadius: 12)
                        )
                        .overlay(RoundedRectangle(cornerRadius: 12).stroke(metric == key ? Color.ovateo : .clear))
                }.buttonStyle(.plain).accessibilityAddTraits(metric == key ? .isSelected : [])
            }
        }
    }
    private func options() async {
        do {
            if links { choices = try await session.api.record("/link-pages").array }
            if forums { choices = try await session.api.record("/forums?kind=forum").items }
            if revenue, let code = try? await session.api.record("/creators/me")["default_currency"].string,
                codes.isEmpty || codes.contains(code)
            {
                currency = code
            }
        } catch { if !Task.isCancelled { issue = error.localizedDescription } }
    }
    private func load() async {
        let period = StudioPeriod(count, zone: session.member?.editorialZone ?? .current)
        let suffix = links ? "&slug=" + filter.segment : ""
        let api = session.api
        current = nil
        prior = nil
        issue = nil
        blocks = []
        do {
            let now = try await api.record(period.route(area.base, forum: filter) + suffix)
            if revenue || forums || links {
                let previous = try await api.record(period.route(area.base, previous: true, forum: filter) + suffix)
                try Task.checkCancellation()
                prior = StudioMetrics(summary: previous, days: period.prior)
            }
            if links {
                let page = try? await api.record("/pages/links?slug=" + filter.segment)
                try Task.checkCancellation()
                blocks = page?["sections"].array ?? []
            }
            try Task.checkCancellation()
            current = StudioMetrics(summary: now, days: period.days)
            if !codes.contains(currency), let first = codes.first { currency = first }
        } catch { if !Task.isCancelled { issue = error.localizedDescription } }
    }
}
extension Record {
    fileprivate var selfID: String { id.nonempty ?? self["slug"].string }
}
private struct MetricChoices: View {
    @Binding var columns: String
    var visible: [String] { StudioMetrics.visible(columns) }
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            ForEach(visible + StudioMetrics.metrics.filter { !visible.contains($0) }, id: \.self) { key in
                let on = visible.contains(key)
                HStack {
                    Toggle(
                        LocalizedStringKey(StudioMetrics.label(key)),
                        isOn: Binding(
                            get: { on },
                            set: { enabled in
                                columns = (enabled ? visible + [key] : visible.filter { $0 != key }).joined(
                                    separator: ",")
                            })
                    ).toggleStyle(.checkbox).disabled(on && visible.count == 1)
                    Spacer()
                    if on {
                        OrderArrows(ids: visible, id: key) { a, b in
                            var list = visible
                            list.swapAt(a, b)
                            columns = list.joined(separator: ",")
                        }
                    }
                }
            }
            Button("Zurücksetzen") { columns = StudioMetrics.defaults.joined(separator: ",") }
        }
    }
}

private struct MetricChart: View {
    let current: StudioMetrics
    let prior: StudioMetrics?
    let metric: String
    let currency: String
    let bars: Bool
    @State private var cursor: Int?
    var body: some View {
        let series = current.series(metric, currency: currency)
        let previous = prior?.series(metric, currency: currency) ?? []
        let divider: Double = ["mrr", "revenue", "churn_bps"].contains(metric) ? 100 : 1
        let unit = metric.hasSuffix("_bps") ? " (%)" : divider == 100 ? " (" + currency + ")" : ""
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text(LocalizedStringKey(StudioMetrics.label(metric))).font(.headline)
                Text((current.days.count >= 91 ? "pro Woche" : "pro Tag") + unit).foregroundStyle(.secondary)
                Spacer()
                if !previous.isEmpty {
                    Label("Vorperiode", systemImage: "circle.fill").foregroundStyle(.secondary).font(.caption)
                }
            }
            Chart {
                ForEach(previous) { p in
                    if bars {
                        BarMark(x: .value("Tag", p.id), y: .value("Wert", Double(p.value) / divider)).position(
                            by: .value("Reihe", 0)
                        ).foregroundStyle(Color.secondary.opacity(0.4))
                    } else {
                        LineMark(
                            x: .value("Tag", p.id), y: .value("Wert", Double(p.value) / divider),
                            series: .value("Reihe", 0)
                        ).foregroundStyle(Color.secondary).lineStyle(StrokeStyle(lineWidth: 1.5, dash: [4, 4]))
                    }
                }
                ForEach(series) { p in
                    if bars {
                        BarMark(x: .value("Tag", p.id), y: .value("Wert", Double(p.value) / divider)).position(
                            by: .value("Reihe", 1)
                        ).foregroundStyle(Color.ovateo)
                    } else {
                        LineMark(
                            x: .value("Tag", p.id), y: .value("Wert", Double(p.value) / divider),
                            series: .value("Reihe", 1)
                        ).foregroundStyle(Color.ovateo)
                    }
                }
                if let cursor, series.indices.contains(cursor) {
                    RuleMark(x: .value("Tag", cursor)).foregroundStyle(Color.secondary.opacity(0.6))
                }
            }.chartXAxis {
                AxisMarks(values: Array(stride(from: 0, to: series.count, by: max(1, series.count / 5)))) { value in
                    if let index = value.as(Int.self), series.indices.contains(index) {
                        AxisValueLabel { Text(String(series[index].day.suffix(5))) }
                    }
                }
            }.chartXSelection(value: $cursor).frame(height: 230)
            let selected = cursor ?? max(0, series.count - 1)
            HStack {
                if series.indices.contains(selected) { detail(series[selected]) }
                Spacer()
                if previous.indices.contains(selected) { detail(previous[selected]).foregroundStyle(.secondary) }
            }.font(.callout.monospacedDigit())
        }.padding(16).background(.background, in: .rect(cornerRadius: 12))
    }
    private func detail(_ point: StudioMetrics.Point) -> some View {
        Text(point.day + " · " + StudioMetrics.display(point.value, metric: metric, currency: currency))
    }
}
