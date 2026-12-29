import SwiftUI

struct StudioBreakdown: View {
    let data: Record
    let base: String
    let currency: String
    let blocks: [Record]
    var body: some View {
        if base == "/analytics" {
            GroupBox("Mitgliedschaften") {
                VStack(spacing: 10) {
                    figure("Kündigungen", "canceled_members")
                    figure("Abwanderung", "churn_bps")
                    figure("Gerettete Zahlungen", "recovered_payments")
                    figure("Rückgewinnungsquote", "recovery_rate_bps")
                    LabeledContent("Geretteter Umsatz", value: money(data["recovered_amount"]))
                }.padding(10)
            }
            group("Umsatz nach Angebot", "revenue_by_kind")
            group("Umsatz nach Herkunft", "revenue_by_source")
            group("Besuche nach Herkunft", "visits_by_source")
            group("Erfolgreichste Beiträge", "top_posts")
            group("Kündigungsgründe", "cancellation_reasons")
        } else if base == "/analytics/forums" {
            GroupBox("Fragen und Antworten") {
                VStack(spacing: 10) {
                    figure("Fragen", "asked")
                    figure("Beantwortet", "answered_bps")
                    if data["answer_seconds"].exists {
                        LabeledContent(
                            "Mittlere Antwortzeit",
                            value: Duration.seconds(data["answer_seconds"].number).formatted(
                                .units(allowed: [.days, .hours, .minutes, .seconds], maximumUnitCount: 2)))
                    }
                    if data["retention"].exists {
                        Divider()
                        ForEach(["active", "others"], id: \.self) { key in
                            let row = data["retention"][key]
                            LabeledContent(
                                key == "active" ? "Bindung mit Forum" : "Bindung ohne Forum",
                                value: StudioMetrics.display(
                                    row["stayed_bps"].number, metric: "stayed_bps", currency: currency) + " · "
                                    + String(row["members"].number))
                        }
                    }
                }.padding(10)
            }
            ForEach(data["forums"].array, id: \.id) { item in
                LabeledContent(item.name) {
                    Text(
                        "\(item["active_members"].number) aktiv · \(item["new_threads"].number) Themen · \(item["replies"].number) Antworten"
                    )
                }
            }
        } else if base == "/link-page/stats" {
            if data["views"].number > 0 {
                LabeledContent(
                    "Klicks pro Aufruf",
                    value: (Double(data["clicks"].number) / Double(data["views"].number)).formatted(
                        .number.precision(.fractionLength(1))))
            }
            group("Aufrufe nach Herkunft", "views_by_source")
            group("Aufrufe nach Gerät", "views_by_device")
            group("Klicks nach Element", "clicks_by_block")
            group("Klicks nach Netzwerk", "clicks_by_network")
        } else {
            GroupBox("Beitragsstatistik") {
                VStack(spacing: 10) {
                    figure("Aufrufe", "views")
                    figure("Vorschauaufrufe", "preview_views")
                    figure("Käufe", "purchases")
                    figure("Kaufquote", "conversion_bps")
                    LabeledContent("Umsatz", value: money(data["revenue"]))
                    ForEach(Array(data["sources"].array.enumerated()), id: \.offset) { _, row in
                        Divider()
                        LabeledContent(StudioMetrics.label(row["source"].string)) {
                            Text("\(row["views"].number) Aufrufe · \(row["purchases"].number) Käufe")
                        }
                    }
                }.padding(10)
            }
        }
    }
    private func figure(_ title: LocalizedStringKey, _ field: String) -> some View {
        LabeledContent(title, value: StudioMetrics.display(data[field].raw as? Int, metric: field, currency: currency))
    }
    private func money(_ row: Record) -> String { row.array.map(\.money).joined(separator: " · ").nonempty ?? "–" }
    private func name(_ row: Record, category: String) -> String {
        let key = row["key"].string
        if category == "top_posts" { return row["label"].string.nonempty ?? "Ohne Titel" }
        if category == "clicks_by_block" {
            let block = blocks.first { $0.id == key }
            return block?["content"].name.nonempty ?? block.map { DeskText.label($0["kind"].string) }
                ?? "Entferntes Element"
        }
        return StudioMetrics.label(key)
    }
    @ViewBuilder private func group(_ label: LocalizedStringKey, _ key: String) -> some View {
        let list = data[key].array
        if !list.isEmpty {
            GroupBox(label) {
                VStack(alignment: .leading, spacing: 10) {
                    ForEach(Array(list.enumerated()), id: \.offset) { index, row in
                        if index > 0 { Divider() }
                        HStack {
                            if key == "top_posts", UUID(uuidString: row["key"].string) != nil {
                                NavigationLink(name(row, category: key)) {
                                    StudioReport(
                                        area: DeskArea(
                                            "Beitragsstatistik", "/posts/" + row["key"].string.segment + "/stats",
                                            "chart.bar"))
                                }.buttonStyle(.link)
                            } else {
                                Text(name(row, category: key))
                            }
                            Spacer()
                            Text(row["amount"].exists ? money(row["amount"]) : row["count"].number.formatted())
                                .monospacedDigit()
                        }
                    }
                }.padding(10)
            }
        }
    }
}

struct CohortReport: View {
    @State private var relative = true
    var body: some View {
        MemberList("/analytics/cohorts") { _, rows, _ in
            Toggle("Anteile anzeigen", isOn: $relative)
            if rows.isEmpty {
                ContentUnavailableView("Noch keine Kohorten", systemImage: "person.3")
            } else {
                ScrollView(.horizontal) {
                    let length = rows.map { $0["retained"].array.count }.max() ?? 0
                    Grid(alignment: .trailing, horizontalSpacing: 4, verticalSpacing: 6) {
                        GridRow {
                            Text("Eintritt")
                            Text("Mitglieder")
                            ForEach(0..<length, id: \.self) { month in Text("+\(month+1) M.").frame(width: 64) }
                            Text("Umsatz").padding(.leading, 10)
                        }.font(.callout.bold())
                        ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                            GridRow {
                                Text(row["month"].string)
                                Text(row["members"].number.formatted()).padding(.trailing, 10)
                                ForEach(Array(row["retained"].array.enumerated()), id: \.offset) { _, value in
                                    let part = Double(value.number) / Double(max(1, row["members"].number))
                                    Text(
                                        relative
                                            ? part.formatted(.percent.precision(.fractionLength(0)))
                                            : value.number.formatted()
                                    )
                                    .frame(width: 64, height: 28)
                                    .background(
                                        Color.ovateo.opacity(min(0.42, 0.06 + part * 0.36)), in: .rect(cornerRadius: 5))
                                }
                                ForEach(0..<max(0, length - row["retained"].array.count), id: \.self) { _ in
                                    Color.clear.frame(width: 64, height: 28)
                                }
                                Text(row["revenue"].array.map(\.money).joined(separator: " · ")).padding(.leading, 10)
                                    .gridCellAnchor(.trailing)
                            }
                        }
                    }.padding().monospacedDigit()
                }
            }
        }.navigationTitle("Kohorten")
    }
}
