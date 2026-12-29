import SwiftUI

struct ClubSuggestion {
    var kind = "proposal"
    var player = ""
    var position = ""
    var role = ""
    var estimate = ""
    var text = ""
    var consent = ClubIdentity()
    static func amount(_ text: String) -> Int? {
        guard text.allSatisfy({ $0.isASCII && $0.isNumber }), let value = Int(text),
              (0...10_000_000_000_000).contains(value) else { return nil }
        return value
    }
    func fields(market: Bool) throws -> [String: Any] {
        guard text.marketLength(1, 1600), consent.name.marketLength(0, 48),
              ["proposal", "legend"].contains(kind) else { throw APIError.rejected }
        var value = consent.fields
        value["text"] = text.trimmedMarketText
        value["player"] = player.nonempty
        if market {
            guard role.marketLength(0, 80), position.marketLength(0, 60) else { throw APIError.rejected }
            value["role"] = role.trimmedMarketText.nonempty
            value["position"] = position.trimmedMarketText.nonempty
            if !estimate.isEmpty {
                guard let sum = Self.amount(estimate) else { throw APIError.rejected }
                value["estimate"] = sum
            }
        }
        return value
    }
}

struct ClubMarket: View {
    let action: ClubFanAction
    let market: Bool
    let detail: String
    let entries: [Record]
    let fragment: String?
    let reload: () async -> Void
    @Environment(Session.self) private var session
    @State private var suggestion = ClubSuggestion()
    @State private var query = ""
    @State private var position = ""
    @State private var status = ""
    @State private var budget = ""
    @State private var selected = Set<String>()
    @State private var sent = false
    private var people: [String: Record] {
        Dictionary(action.frames.flatMap { $0["data"]["players"].array }.map { ($0.id, $0) }, uniquingKeysWith: { _, last in last })
    }
    private var topics: [Record] {
        let players = people
        return entries.filter { row in
            let data = row["body"]
            let player = data["player"].string
            let valid = market ? row["kind"].string == "transfer" : ["legend", "proposal"].contains(row["kind"].string)
            let text = [data["text"].string, data["position"].string, data["role"].string, players[player]?.name ?? ""].joined(separator: " ")
            return valid && (detail.isEmpty || player == detail) && (query.isEmpty || text.localizedStandardContains(query))
        }
    }
    var body: some View {
        let list = topics
        if action.writable, let frame = action.frames.last {
            DisclosureGroup("Vorschlag einreichen") {
                VStack(alignment: .leading, spacing: 8) {
                    if !market {
                        Picker("Art", selection: $suggestion.kind) {
                            Text("Antrag").tag("proposal")
                            Text("Legende").tag("legend")
                        }
                    }
                    Picker("Spieler", selection: $suggestion.player) {
                        Text("Freitext").tag("")
                        ForEach(frame["data"]["players"].array, id: \.id) { player in
                            Text(player.name + " #" + player.id).tag(player.id)
                        }
                    }
                    if market {
                        HStack {
                            TextField("Position", text: $suggestion.position)
                            TextField("Rolle", text: $suggestion.role)
                            TextField("Preisvorstellung", text: $suggestion.estimate)
                        }
                    }
                    TextField("Vorschlag und Begründung", text: $suggestion.text, axis: .vertical).lineLimit(3...8)
                    ClubConsent(details: $suggestion.consent)
                    ActionButton("Zur Moderation einreichen") {
                        let fields = try suggestion.fields(market: market)
                        let body = try action.entry(market ? "transfer" : suggestion.kind, stand: frame.id, fields: fields)
                        try await action.send(body, session: session, reload: reload)
                        suggestion = ClubSuggestion()
                        sent = true
                    }.disabled((try? suggestion.fields(market: market)) == nil)
                    if sent { Label("Eingereicht", systemImage: "checkmark.circle") }
                }
            }
        }
        TextField("Suchen", text: $query)
        if market { shortlist(list) }
        if list.isEmpty { Text("Keine Einträge") }
        ForEach(list, id: \.id) { row in
            let matches = (position.isEmpty || position == row["body"]["position"].string) && (status.isEmpty || status == row["state"].string)
            if matches || selected.contains(row.id) {
                ClubTopic(row: row, entries: entries, action: action, reload: reload, selected: $selected)
                    .background(ClubAnchor(target: fragment, value: "entry-" + row.id))
                Divider()
            }
        }
    }
    @ViewBuilder private func shortlist(_ rows: [Record]) -> some View {
        let choices = rows.filter { selected.contains($0.id) }
        let missing = choices.filter { !$0["body"]["estimate"].exists }.count
        let total = choices.reduce(0) { $0 + $1["body"]["estimate"].number }
        HStack {
            Picker("Position", selection: $position) {
                Text("Alle").tag("")
                ForEach(Set(rows.compactMap { $0["body"]["position"].string.nonempty }).sorted(), id: \.self) { Text($0).tag($0) }
            }
            Picker("Status", selection: $status) {
                Text("Alle").tag("")
                ForEach(Set(rows.compactMap { $0["state"].string.nonempty }).sorted(), id: \.self) { Text(DeskText.label($0)).tag($0) }
            }
            TextField("Budget", text: $budget)
        }
        LabeledContent("Preisvorstellung", value: total.formatted())
        if missing > 0 { LabeledContent("Ohne Preis", value: String(missing)) }
        if let cap = ClubSuggestion.amount(budget) {
            if cap < total { LabeledContent("Über Budget", value: (total - cap).formatted()).foregroundStyle(.red) }
            else { LabeledContent("Restbudget", value: (cap - total).formatted()) }
        }
    }
}

private struct ClubTopic: View {
    let row: Record
    let entries: [Record]
    let action: ClubFanAction
    let reload: () async -> Void
    @Binding var selected: Set<String>
    @Environment(Session.self) private var session
    @State private var reply = ""
    @State private var message = ""
    @State private var supported = false
    private var value: Record { row["body"] }
    private var children: [Record] { entries.filter { $0["parent_id"].string == row.id } }
    private func send(_ kind: String, text: String) async throws {
        let body = try action.entry(kind, stand: row["snapshot_id"].string, fields: ["text": text], parent: row.id)
        try await action.send(body, session: session, reload: reload)
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                MemberRow(title: value["text"].string,
                          subtitle: [value.name, row["created_at"].date, DeskText.label(row["state"].string)].joined(separator: " · "))
                if row["kind"].string == "transfer" {
                    Toggle("Vergleichen", isOn: Binding(get: { selected.contains(row.id) }, set: {
                        if $0 { selected.insert(row.id) } else { selected.remove(row.id) }
                    }))
                }
            }
            if row["kind"].string == "transfer" {
                Text([value["position"].string, value["role"].string, value["estimate"].exists ? value["estimate"].number.formatted() : "–"].joined(separator: " · "))
            }
            if let player = value["player"].string.nonempty {
                if let frame = action.frames.last(where: { $0["data"]["players"].array.contains { $0.id == player } }),
                   let person = frame["data"]["players"].array.first(where: { $0.id == player }) {
                    ClubJump(title: person.name, book: action.book, section: "profiles",
                             stand: frame.text("lineage", "id"), detail: player)
                }
                history(player)
            }
            if let url = value["video"].string.nonempty.flatMap(MacAppointment.link) { Link("Video", destination: url) }
            ForEach(entries.filter { entry in entry["decisions"].array.contains { $0["target"].string == row.id } }, id: \.id) { entry in
                reference(entry)
            }
            ForEach(Array(row["decisions"].array.enumerated()), id: \.offset) { _, decision in
                ClubJump(title: DeskText.label(decision["status"].string) + " · " + decision["note"].string,
                         book: action.book, section: "cover", stand: action.lineage(decision["stand"].string))
                if let other = entries.first(where: { $0.id == decision["target"].string }) {
                    reference(other)
                }
                if let url = decision["video"].string.nonempty.flatMap(MacAppointment.link) { Link("Video", destination: url) }
            }
            ForEach(children.filter { $0["kind"].string == "comment" }, id: \.id) { comment in
                Text(comment["body"].name + " · " + comment["body"]["text"].string).padding(.leading)
            }
            let supporters = children.filter { $0["kind"].string == "support" }
            HStack {
                Label(String(supporters.count), systemImage: "hand.thumbsup")
                if action.writable {
                    ActionButton("Unterstützen") { try await send("support", text: ""); supported = true }
                        .disabled(supported || supporters.contains { $0["mine"].bool })
                    Button("Kommentieren") { reply = "comment"; message = "" }
                    Button("Melden") { reply = "report"; message = "" }
                }
            }
            if action.writable, !reply.isEmpty {
                TextField(reply == "report" ? "Meldegrund" : "Kommentar", text: $message, axis: .vertical)
                HStack {
                    ActionButton("Senden") { try await send(reply, text: message.trimmedMarketText); reply = ""; message = "" }
                        .disabled(!message.marketLength(1, 1600))
                    Button("Abbrechen") { reply = ""; message = "" }
                }
            }
        }
    }
    private func reference(_ entry: Record) -> some View {
        ClubJump(title: entry["body"]["text"].string, book: action.book,
                 section: entry["kind"].string == "transfer" ? "market" : "board",
                 stand: action.frames.last?.text("lineage", "id"), anchor: "entry-" + entry.id)
    }
    @ViewBuilder private func history(_ id: String) -> some View {
        ForEach(action.frames, id: \.id) { frame in
            let data = frame["data"]
            if let player = data["players"].array.first(where: { $0.id == id }) {
                let stats = data["stats"].array.first { $0["kind"].string == "league" && $0["team"].string == player["team"].string && $0["player"].string == id } ?? Record()
                let transfer = data["transfers"].array.first { $0["player"].string == id } ?? Record()
                HStack {
                    Text(frame["day"].string + " · " + player.name).bold()
                    if player["value"].exists { Text("Marktwert"); Text(player["value"].number.formatted()) }
                    if transfer["fee"].exists { Text("Ablöse"); Text(transfer["fee"].number.formatted()) }
                    if stats["minutes"].exists { Text("\(stats["minutes"].number) min") }
                    if stats["appearances"].exists { Text("Einsätze"); Text(String(stats["appearances"].number)) }
                    if let rating = stats["rating"].raw as? NSNumber { Text("Note"); Text(rating.stringValue) }
                }.font(.caption)
            }
        }
    }
}
