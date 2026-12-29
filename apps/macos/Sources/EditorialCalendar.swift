import SwiftUI

extension Member {
    var editorialZone: TimeZone { timeZone.flatMap { TimeZone(identifier: $0) } ?? .current }
}

struct EditorialMonth {
    let calendar: Calendar
    let first: Date
    let end: Date
    let days: [Date]
    let offset: Int
    var path: String {
        Routes.query("/posts", [("from", first.ISO8601Format()), ("to", end.ISO8601Format())])
    }
    init(_ date: Date, zone: TimeZone) {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = zone
        cal.firstWeekday = 2
        let start = cal.dateInterval(of: .month, for: date)?.start ?? cal.startOfDay(for: date)
        first = start
        end = cal.date(byAdding: .month, value: 1, to: start) ?? start
        calendar = cal
        offset = (cal.component(.weekday, from: start) + 5) % 7
        let count = cal.range(of: .day, in: .month, for: date)?.count ?? 0
        days = (0..<count).compactMap { cal.date(byAdding: .day, value: $0, to: start) }
    }
    static func parse(_ month: String?, zone: TimeZone) -> Date? {
        guard let month, month.range(of: "^20[0-9]{2}-(0[1-9]|1[0-2])$", options: .regularExpression) != nil else {
            return nil
        }
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = zone
        return cal.date(from: DateComponents(year: Int(month.prefix(4)), month: Int(month.suffix(2)), day: 1))
    }
    static func time(_ row: Record) -> Date? { row.text("published_at", "publish_at").apiDate }
    func buckets(_ rows: [Record]) -> [Date: [Record]] {
        let dated = rows.compactMap { row in Self.time(row).map { ($0, row) } }.sorted { $0.0 < $1.0 }
        var result = [Date: [Record]]()
        for (time, row) in dated where time >= first && time < end {
            result[calendar.startOfDay(for: time), default: []].append(row)
        }
        return result
    }
    static func stamp(_ date: Date, zone: TimeZone) -> String {
        var style = Date.FormatStyle.dateTime.day().month().year().hour().minute()
        style.timeZone = zone
        return date.formatted(style) + " · " + zone.identifier
    }
    func planned(_ day: Date, now: Date = .now) -> Date? {
        guard let tomorrow = calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: day)), tomorrow > now,
            let nine = calendar.date(bySettingHour: 9, minute: 0, second: 0, of: day)
        else { return nil }
        let target = nine > now ? nine : now.addingTimeInterval(3600)
        return target < tomorrow && target.timeIntervalSince(now) <= 366 * 86400 ? target : nil
    }
}

struct EditorialCalendar: View {
    @Environment(Session.self) private var session
    @Environment(\.locale) private var locale
    @State private var chosen: Date
    @State private var rows = [Date: [Record]]()
    @State private var issue: String?
    @State private var loading = false
    @State private var editing: PublicationTarget?
    @State private var revision = 0
    init(initial: Date = .now) { _chosen = State(initialValue: initial) }
    private var zone: TimeZone { session.member?.editorialZone ?? .current }
    private var month: EditorialMonth { EditorialMonth(chosen, zone: zone) }
    private func posts(_ day: Date) -> [Record] {
        rows[month.calendar.startOfDay(for: day)] ?? []
    }
    private var weekdays: [String] {
        var calendar = month.calendar
        calendar.locale = locale
        let symbols = calendar.shortStandaloneWeekdaySymbols
        return Array(symbols.dropFirst()) + symbols.prefix(1)
    }
    private func move(_ delta: Int) {
        if let day = month.calendar.date(byAdding: .month, value: delta, to: month.first) { chosen = day }
    }
    private func dateText(_ day: Date, _ pattern: String) -> String {
        let formatter = DateFormatter()
        formatter.locale = locale
        formatter.timeZone = zone
        formatter.setLocalizedDateFormatFromTemplate(pattern)
        return formatter.string(from: day)
    }
    var body: some View {
        let layout = month
        ScrollView {
            VStack(alignment: .leading, spacing: 15) {
                HStack {
                    Text(dateText(chosen, "MMMMy")).font(.title.bold())
                    if loading { ProgressView().controlSize(.small) }
                    Spacer()
                    Button("Heute") { chosen = .now }
                    Button("Vorheriger Monat", systemImage: "chevron.left") { move(-1) }.labelStyle(.iconOnly)
                    Button("Nächster Monat", systemImage: "chevron.right") { move(1) }.labelStyle(.iconOnly)
                }.controlSize(.large)
                if let issue { Retry(error: issue) { await load() } }
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(minimum: 44), spacing: 6), count: 7), spacing: 6)
                {
                    ForEach(Array(weekdays.enumerated()), id: \.offset) { _, day in
                        Text(day).font(.caption.bold()).foregroundStyle(.secondary)
                    }
                    ForEach((0..<layout.offset).map { "spacer-\($0)" }, id: \.self) { _ in Color.clear.frame(height: 1)
                    }
                    ForEach(layout.days, id: \.self) { day in cell(day, calendar: layout.calendar) }
                }
                HStack {
                    Label("Geplant", systemImage: "clock").foregroundStyle(Color.ovateo)
                    Label("Veröffentlicht", systemImage: "checkmark.circle").foregroundStyle(.secondary)
                    Spacer()
                    Text(zone.identifier).foregroundStyle(.secondary)
                }.font(.caption)
                Divider()
                HStack {
                    Text(dateText(chosen, "EEEEdMMMM")).font(.title3.bold())
                    Spacer()
                    if let planned = layout.planned(chosen) {
                        Button("Beitrag planen", systemImage: "plus") { editing = PublicationTarget(planned: planned) }
                            .buttonStyle(.borderedProminent)
                    }
                }
                let entries = posts(chosen)
                if entries.isEmpty && !loading {
                    Text("An diesem Tag gibt es keine Beiträge.").foregroundStyle(.secondary)
                }
                ForEach(entries, id: \.id) { row in
                    Button {
                        editing = PublicationTarget(post: row)
                    } label: {
                        HStack {
                            if let time = EditorialMonth.time(row) {
                                Text(dateText(time, "HHmm")).monospacedDigit().fontWeight(.semibold)
                            }
                            Text(row.name).lineLimit(2)
                            Spacer()
                            Text(row.status).foregroundStyle(.secondary)
                            Image(systemName: "chevron.right").foregroundStyle(.tertiary)
                        }.padding(12).background(.quaternary.opacity(0.45), in: .rect(cornerRadius: 10)).contentShape(
                            Rectangle())
                    }.buttonStyle(.plain)
                }
            }.frame(maxWidth: 1150, alignment: .leading).padding(23).frame(maxWidth: .infinity)
        }.navigationTitle("Redaktionskalender")
            .task(id: layout.path + "-\(revision)") { await load() }
            .sheet(item: $editing) { target in PostEditor(target) { revision += 1 } }
    }
    private func cell(_ day: Date, calendar: Calendar) -> some View {
        let entries = posts(day)
        let active = calendar.isDate(chosen, inSameDayAs: day)
        let today = calendar.isDateInToday(day)
        return Button {
            chosen = day
        } label: {
            VStack(alignment: .leading, spacing: 4) {
                HStack {
                    Text(String(calendar.component(.day, from: day))).font(.headline.monospacedDigit())
                        .foregroundStyle(active || today ? Color.ovateo : Color.primary)
                    Spacer()
                    if entries.count > 2 { Text("+\(entries.count-2)").font(.caption2) }
                }
                ForEach(entries.prefix(2), id: \.id) { row in
                    Label(row.name, systemImage: row["status"].string == "scheduled" ? "clock" : "checkmark.circle")
                        .foregroundStyle(row["status"].string == "scheduled" ? Color.ovateo : Color.secondary)
                        .lineLimit(1).font(.caption)
                }
                Spacer(minLength: 0)
            }.padding(8).frame(maxWidth: .infinity, minHeight: 78, maxHeight: 78, alignment: .topLeading)
                .background(
                    active ? Color.ovateo.opacity(0.1) : Color.secondary.opacity(0.055), in: .rect(cornerRadius: 9)
                )
                .overlay(RoundedRectangle(cornerRadius: 9).strokeBorder(active ? Color.ovateo : .clear, lineWidth: 1.5))
                .contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityLabel(dateText(day, "dMMMMy") + " · " + String(entries.count))
            .accessibilityAddTraits(active ? .isSelected : [])
    }
    private func load() async {
        let path = month.path
        issue = nil
        loading = true
        if !rows.isEmpty { rows = [:] }
        defer { if !Task.isCancelled { loading = false } }
        do {
            let rows = try await session.api.publicationRows(path)
            guard !Task.isCancelled, path == month.path else { return }
            self.rows = month.buckets(rows)
        } catch { if !Task.isCancelled { issue = error.localizedDescription } }
    }
}
