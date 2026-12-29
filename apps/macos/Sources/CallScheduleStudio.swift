import SwiftUI

struct CallSchedule: Equatable {
    struct Slot: Identifiable, Equatable {
        let id = UUID()
        var weekday: Int
        var from = "09:00", to = "17:00"
        var valid: Bool {
            (1...7).contains(weekday) && from < to
                && [from, to].allSatisfy {
                    $0.range(of: "^([01][0-9]|2[0-3]):[0-5][0-9]$", options: .regularExpression) != nil
                }
        }
    }
    static let gaps = [0, 15, 30, 60], notices = [1, 4, 24, 48, 168], days = [7, 14, 30, 60, 90],
        cancellations = [2, 12, 24, 48, 72, 168]
    var hours: [Slot]
    var gap, notice, ahead, cancel: Int
    var from, until: Date?
    static func day(_ date: Date) -> String {
        let parts = Calendar.current.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
    }
    static func date(_ text: String) -> Date? {
        let parts = text.prefix(10).split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return nil }
        return Calendar.current.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2], hour: 12))
    }
    init(_ row: Record) {
        hours = row["hours"].array.map {
            Slot(weekday: $0["weekday"].number, from: $0["from"].string, to: $0["to"].string)
        }
        gap = row["gap_minutes"].number
        notice = row["notice_hours"].number
        ahead = row["ahead_days"].number
        cancel = row["cancel_hours"].number
        from = Self.date(row["away_from"].string)
        until = Self.date(row["away_until"].string)
    }
    func payload() throws -> [String: Any] {
        guard hours.count <= 21, hours.allSatisfy(\.valid), Self.gaps.contains(gap), Self.notices.contains(notice),
            Self.days.contains(ahead), Self.cancellations.contains(cancel)
        else { throw EditFailure("Prüfe die Zeiten.") }
        if let from, let until, Self.day(from) > Self.day(until) { throw EditFailure("Das Ende liegt vor dem Beginn.") }
        return [
            "hours": hours.sorted { ($0.weekday, $0.from, $0.to) < ($1.weekday, $1.from, $1.to) }
                .map { ["weekday": $0.weekday, "from": $0.from, "to": $0.to] as [String: Any] },
            "gap_minutes": gap, "notice_hours": notice, "ahead_days": ahead, "cancel_hours": cancel,
            "away_from": from.map(Self.day) as Any? ?? NSNull(), "away_until": until.map(Self.day) as Any? ?? NSNull(),
        ]
    }
    static func calendar(_ input: String?) throws -> [String: Any] {
        guard let input else { return ["url": NSNull()] }
        let address = input.trimmedMarketText.replacingOccurrences(
            of: "(?i)^webcals?://", with: "https://", options: .regularExpression)
        guard address.count <= 2000, let url = URL(string: address), url.scheme?.lowercased() == "https",
            url.host != nil,
            url.user == nil, url.password == nil
        else { throw EditFailure("Die Adresse muss mit https:// beginnen.") }
        return ["url": address]
    }
    @MainActor func save(_ api: API) async throws -> Record {
        try await api.record("/booking-settings", .put, payload())
    }
    @MainActor static func connect(_ input: String?, api: API) async throws -> Record {
        try await api.record("/booking-settings/calendar", .put, calendar(input))
    }
    @MainActor static func feed(_ active: Bool, api: API) async throws -> String {
        let row = try await api.record("/booking-settings/feed", active ? .post : .delete)
        guard active else { return "" }
        guard CalendarSubscription.url(row["url"].string) != nil else { throw APIError.unexpected }
        return row["url"].string
    }
}

struct CallScheduleStudio: View {
    @Environment(Session.self) private var session
    @Environment(\.locale) private var locale
    @State private var draft = CallSchedule(Record())
    @State private var row = Record()
    @State private var address = ""
    @State private var feed = ""
    @State private var busy = false
    @State private var issue: String?
    @State private var saved = false
    private var labels: [String] {
        var c = Calendar(identifier: .gregorian)
        c.locale = locale
        return c.weekdaySymbols
    }
    var body: some View {
        Group {
            if row.exists {
                Form {
                    Section("Verfügbarkeit") {
                        LabeledContent("Zeitzone", value: row["time_zone"].string)
                        ForEach(1...7, id: \.self) { day in
                            HStack {
                                Text(labels[day % 7]).font(.headline)
                                Spacer()
                                Button("Zeit hinzufügen", systemImage: "plus") {
                                    draft.hours.append(.init(weekday: day))
                                    saved = false
                                }.disabled(draft.hours.count >= 21)
                            }
                            ForEach($draft.hours) { $entry in
                                if entry.weekday == day {
                                    HStack {
                                        TextField("Von", text: $entry.from).frame(width: 112)
                                        TextField("Bis", text: $entry.to).frame(width: 112)
                                        if !entry.valid { Text("Prüfe die Zeiten.").foregroundStyle(.red) }
                                        Spacer()
                                        Button("Entfernen", systemImage: "minus.circle") {
                                            let id = entry.id
                                            draft.hours.removeAll { $0.id == id }
                                        }.labelStyle(.iconOnly)
                                    }.textFieldStyle(.roundedBorder)
                                }
                            }
                        }
                    }
                    Section("Regeln") {
                        choice("Pause in Minuten", $draft.gap, CallSchedule.gaps)
                        choice("Vorlauf in Stunden", $draft.notice, CallSchedule.notices)
                        choice("Buchbar für Tage", $draft.ahead, CallSchedule.days)
                        choice("Absagefrist in Stunden", $draft.cancel, CallSchedule.cancellations)
                    }
                    Section("Abwesenheit") {
                        date("Von", $draft.from)
                        date("Bis", $draft.until)
                    }
                    Section {
                        HStack {
                            if saved {
                                Label("Gespeichert", systemImage: "checkmark.circle.fill").foregroundStyle(.green)
                            }
                            Spacer()
                            ActionButton("Zeiten speichern") {
                                guard !busy else { return }
                                busy = true
                                defer { busy = false }
                                row = try await draft.save(session.api)
                                saved = true
                            }.buttonStyle(.borderedProminent)
                        }
                    }
                    calendarPanel
                }.formStyle(.grouped).disabled(busy)
                    .onChange(of: draft) { _, _ in saved = false }
            } else if let issue {
                Retry(error: issue, action: load)
            } else {
                ProgressView()
            }
        }.navigationTitle("Verfügbarkeit").task { await load() }
    }
    private func choice(_ label: LocalizedStringKey, _ selection: Binding<Int>, _ options: [Int]) -> some View {
        Picker(label, selection: selection) { ForEach(options, id: \.self) { Text(String($0)).tag($0) } }
    }
    private func date(_ label: LocalizedStringKey, _ value: Binding<Date?>) -> some View {
        HStack {
            Toggle(
                label, isOn: Binding(get: { value.wrappedValue != nil }, set: { value.wrappedValue = $0 ? .now : nil }))
            if let date = Binding(value) {
                DatePicker(label, selection: date, displayedComponents: .date).labelsHidden()
            }
        }
    }
    @ViewBuilder private var calendarPanel: some View {
        Section("Kalender anbinden") {
            let calendar = row["calendar"]
            if calendar.exists {
                LabeledContent(calendar["host"].string) {
                    Text(
                        calendar["status"].string == "ok"
                            ? "Verbunden" : calendar["status"].string == "failed" ? "Fehlgeschlagen" : "Ausstehend")
                    Text(calendar["synced_at"].date)
                    ActionButton("Aktualisieren", system: "arrow.clockwise") {
                        row = try await session.api.record("/booking-settings")
                    }
                }
                ActionButton("Trennen", confirm: "Kalender trennen?", destructive: true) { try await connect(nil) }
            }
            SecureField("Kalenderadresse", text: $address, prompt: Text("https://…"))
            ActionButton("Verbinden", confirm: calendar.exists ? "Kalender ersetzen?" : nil) {
                try await connect(address)
            }.disabled(address.isEmpty)
        }
        Section("Kalender abonnieren") {
            let active = row["feed_active"].bool
            ActionButton("Adresse erstellen", confirm: active ? "Bestehenden Kalenderlink ersetzen?" : nil) {
                try await subscription(true)
            }
            if active {
                ActionButton("Link deaktivieren", confirm: "Link deaktivieren?", destructive: true) {
                    try await subscription(false)
                }
            }
            if let url = CalendarSubscription.url(feed) {
                HStack {
                    LivePrivateAddress(address: feed)
                    Button("Kalender abonnieren") { NSWorkspace.shared.open(url) }
                }
            }
        }
    }
    private func subscription(_ active: Bool) async throws {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        feed = try await CallSchedule.feed(active, api: session.api)
        var data = row.object
        data["feed_active"] = active
        row = Record(data)
    }
    private func connect(_ input: String?) async throws {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        row = try await CallSchedule.connect(input, api: session.api)
        address = ""
    }
    private func load() async {
        do {
            row = try await session.api.record("/booking-settings")
            draft = CallSchedule(row)
            issue = nil
        } catch { issue = error.localizedDescription }
    }
}
