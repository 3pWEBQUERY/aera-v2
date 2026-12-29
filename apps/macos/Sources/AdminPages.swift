import Charts
import SwiftUI

/// Translate the public links, never forwarding arbitrary query names to the API.
struct AdminPageQuery {
    let filters: [String: String]
    let cursor: String?
    let account: String
    let creator: String?
    let days: Int

    static func link(_ url: URL) -> String {
        let allowed: [String: [String]] = [
            "/admin/creator": ["stand", "suche", "cursor"], "/admin/konten": ["gruppe", "suche", "cursor"],
            "/admin/meldungen": ["stand", "cursor"], "/admin/uploads": ["stand", "cursor"],
            "/admin/zahlungen": ["ansicht", "beleg", "cursor"], "/admin/massnahmen": ["cursor"],
            "/admin/plattform/hinweise": ["cursor"], "/admin/protokoll": ["cursor"],
            "/admin/support": ["konto"], "/admin/plattform/gebuehren": ["creator"], "/admin/kennzahlen": ["tage"],
        ]
        let query = FanLink(url)
        return Routes.query(url.path, (allowed[url.path] ?? []).map { key in
            let value = key == "cursor" ? query.cursor : query[key]
            return (key, value.map { String($0.prefix(1024)) })
        })
    }

    init(_ path: String) {
        let url = URL(string: path)
        let query = FanLink(url)
        let page = url?.path ?? ""
        cursor = query.cursor
        account = page == "/admin/support" ? String((query["konto"] ?? "").prefix(254)) : ""
        creator = page == "/admin/plattform/gebuehren" ? query["creator"].flatMap {
            UUID(uuidString: $0) == nil ? nil : $0
        } : nil
        let requested = Int(query["tage"] ?? "") ?? 30
        days = StudioPeriod.choices.contains(requested) ? requested : 30
        var values = [String: String]()
        switch page {
        case "/admin/konten":
            if !query.query.isEmpty { values["query"] = query.query }
            else {
                values["group"] = [
                    "creator": "creator", "mitglieder": "member", "gaeste": "guest", "team": "team",
                    "gesperrt": "suspended",
                ][query["gruppe"] ?? ""]
            }
        case "/admin/creator":
            if !query.query.isEmpty { values["query"] = query.query }
            else if query["stand"] != "alle" {
                values["review_status"] = ["freigegeben": "approved", "abgelehnt": "rejected"][query["stand"] ?? ""] ?? "pending"
            }
        case "/admin/meldungen":
            values["status"] = query["stand"] == "erledigt" ? "actioned,dismissed" : "open,in_review"
        case "/admin/uploads":
            values["result"] = ["freigegeben": "clean", "gesperrt": "flagged"][query["stand"] ?? ""] ?? "pending"
            if values["result"] != "flagged" { values["kind"] = "manual_sample" }
        case "/admin/zahlungen":
            if let number = query["beleg"] { values["receipt_number"] = String(number.prefix(60)) }
            else {
                switch query["ansicht"] {
                case "erstattungen": values["has_refund"] = "true"
                case "verdacht": values["risk_level"] = "elevated,highest"
                case "alle": break
                default: values["has_dispute"] = "true"
                }
            }
        default: break
        }
        filters = values
    }

    func route(_ base: String, values: [String: String]) -> String {
        var items: [(String, String?)] = AdminFilter.fields(base).map { ($0.key, values[$0.key]) }
        switch base {
        case "/admin/scans": items.append(("limit", "24"))
        case "/admin/audit-log": items.append(("limit", "50"))
        case "/admin/fee-rules": items += [("current", "true"), ("limit", "100")]
        default: break
        }
        if values == filters { items.append(("cursor", cursor)) }
        return Routes.query(base, items)
    }
}

struct AdminMetrics: View {
    let days: Int
    @Environment(Session.self) private var session
    @State private var summary = MemberResource()
    @State private var previous = MemberResource()
    @State private var selected = ""
    @State private var today = Date.now

    static func period(_ days: Int, date: Date) -> StudioPeriod {
        StudioPeriod(days, zone: TimeZone(identifier: "Europe/Zurich")!, now: date)
    }

    var body: some View {
        let range = Self.period(days, date: today)
        ScrollView {
            if let issue = summary.problem ?? previous.problem {
                Retry(error: issue) { await load(range) }
            } else if let current = summary.value, let before = previous.value {
                details(current, before, range)
            } else { ProgressView().padding(40) }
        }.task(id: days) { await load(range) }
    }

    private func load(_ period: StudioPeriod) async {
        await summary.fetch(period.route("/admin/metrics"), session.api)
        guard !Task.isCancelled else { return }
        await previous.fetch(period.route("/admin/metrics", previous: true), session.api)
    }

    private func value(_ item: Record, _ key: String) -> String {
        if key == "onboarding" { return String(item[key].array.first?["entered"].number ?? 0) }
        if ["volume", "platform_revenue"].contains(key) {
            return item[key].array.map(\.money).joined(separator: " · ").nonempty ?? "0"
        }
        return item[key].number.formatted()
    }

    private func details(_ current: Record, _ before: Record, _ range: StudioPeriod) -> some View {
        let rows = [
            ("volume", "Volumen"), ("platform_revenue", "Plattformeinnahmen"),
            ("active_creators", "Aktive Creator"), ("onboarding", "Neue Creator"),
            ("creators_online", "Veröffentlichte Seiten"), ("creators_with_payout", "Creator mit Auszahlungskonto"),
        ]
        let currencies = current["volume"].array.map { $0["currency"].string }
        let currency = currencies.contains(selected) ? selected : currencies.first ?? "CHF"
        let points = StudioMetrics(summary: current, days: range.days).series("volume", currency: currency)
        return VStack(alignment: .leading, spacing: 18) {
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 208), spacing: 12)], spacing: 12) {
                ForEach(rows, id: \.0) { key, name in
                    VStack(alignment: .leading, spacing: 8) {
                        Text(LocalizedStringKey(name)).foregroundStyle(.secondary)
                        Text(value(current, key)).font(.title2.bold().monospacedDigit())
                        if key == "creators_online" || key == "creators_with_payout" {
                            Text("Heute").foregroundStyle(.secondary)
                        } else {
                            LabeledContent("Vorperiode", value: value(before, key)).font(.caption)
                        }
                    }.padding().frame(maxWidth: .infinity, alignment: .leading).deskSurface()
                }
            }
            HStack {
                Text("Volumen").font(.headline)
                Spacer()
                if currencies.count > 1 {
                    Picker("Währung", selection: Binding(get: { currency }, set: { selected = $0 })) {
                        ForEach(currencies, id: \.self) { Text($0).tag($0) }
                    }.fixedSize()
                } else { Text(currency) }
            }
            Chart(points) { point in
                BarMark(x: .value("Datum", point.day), y: .value("Volumen", Double(point.value) / 100))
                    .foregroundStyle(Color.ovateo.gradient)
            }.chartXAxis {
                AxisMarks(values: points.enumerated().compactMap { index, point in
                    index.isMultiple(of: max(1, points.count / 5)) ? point.day : nil
                })
            }.frame(height: 190)
            Text("Einrichtung der Creator-Seite").font(.headline)
            ForEach(Array(current["onboarding"].array.enumerated()), id: \.offset) { _, row in
                HStack {
                    Text("#" + String(row["step"].number)).monospacedDigit()
                    ProgressView(value: Double(row["completed"].number), total: Double(max(1, row["entered"].number)))
                    Text("\(row["completed"].number) / \(row["entered"].number)").monospacedDigit()
                    LabeledContent("Abbruch", value: (Double(row["drop_off_bps"].number) / 10000).formatted(.percent)).fixedSize()
                }
            }
            if let seconds = current["median_seconds_to_draft"].raw as? Int {
                LabeledContent("Zeit bis zum Entwurf (Median)", value: Duration.seconds(seconds).formatted())
            }
        }.padding(20)
    }
}

struct AdminFeeException: View {
    let creator: String
    @Binding var action: StudioAction?
    @Environment(Session.self) private var session
    @State private var detail = MemberResource()

    var body: some View {
        Group {
            if let problem = detail.problem {
                Retry(error: problem) { await load() }
            } else if let item = detail.value?["creator"], item.id.lowercased() == creator.lowercased() {
                HStack {
                    Label(item.name, systemImage: "person.crop.circle")
                    Spacer()
                    Button("Gebührenausnahme erstellen") {
                        action = StudioAction(
                            title: "Gebührenausnahme erstellen", operation: "post /admin/fee-rules",
                            path: "/admin/fee-rules",
                            seed: Record(["plan": item["plan"].string.nonempty ?? "standard",
                                          "item_kind": "subscription", "creator_id": item.id]),
                            message: "Neue Gebühren verbindlich festlegen?")
                    }.buttonStyle(.borderedProminent)
                }
            } else { ProgressView() }
        }.task(id: creator) { await load() }
    }
    private func load() async { await detail.fetch("/admin/creators/" + creator.segment, session.api) }
}
