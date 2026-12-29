import SwiftUI

/// Local import preparation mirrors the identity comparisons in packages/core/src/fm.ts.
struct ClubPacket {
    struct Conflict: Identifiable, Equatable {
        let id: String
        let from: String
        let to: String
    }
    static let datasets = ["players", "stats", "history", "matches", "tables", "clubs", "transfers", "finances", "honours"]
    static let optional = ["wage", "value", "attributes"]
    static let titles = [
        "players": "Spieler", "stats": "Saisonstatistik", "history": "Frühere Saisons", "matches": "Spiele",
        "tables": "Tabellen", "clubs": "Vereine", "transfers": "Transfers", "finances": "Finanzen",
        "honours": "Auszeichnungen", "wage": "Gehälter", "value": "Marktwerte und Ablösen", "attributes": "Attribute",
    ]
    static func validKey(_ value: String) -> Bool {
        value.range(of: "^[a-zA-Z0-9._-]{1,64}$", options: .regularExpression) != nil
    }
    let source: Record
    init(_ data: Record) throws {
        guard data["format"].string == "ovateo.fm/1", ["FM26", "FM27"].contains(data["game"].string),
            data["day"].string.range(of: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$", options: .regularExpression) != nil,
            Self.datasets.allSatisfy({ !data[$0].exists || data[$0].raw is [Any] })
        else {
            throw EditFailure("Wähle eine gültige Ovateo-Datei im Format ovateo.fm/1.")
        }
        source = data
    }
    static func names(_ input: Record, kind: String) -> [String: String] {
        var result = [String: String]()
        func add(_ id: String, _ name: String = "") {
            guard !id.isEmpty else { return }
            if !name.isEmpty || result[id] == nil { result[id] = name.nonempty ?? "#" + id }
        }
        switch kind {
        case "player": for row in input["players"].array { add(row.id, row.name) }
        case "team":
            add(input["team"].string)
            for key in ["players", "stats", "history"] { for row in input[key].array { add(row["team"].string) } }
            for game in input["matches"].array {
                add(game["homeId"].string, game["home"].string)
                add(game["awayId"].string, game["away"].string)
            }
            for row in input["tables"].array { add(row["team"].string, row.name) }
        case "club":
            add(input["club"].string)
            for row in input["clubs"].array { add(row.id, row.name) }
            for row in input["players"].array { add(row["club"].string) }
        case "competition":
            for key in ["tables", "matches"] {
                for row in input[key].array { add(row["competitionId"].string, row["competition"].string) }
            }
        case "matches":
            for game in input["matches"].array {
                add(game.id, game["day"].string + " · " + game["home"].string + " – " + game["away"].string)
            }
        default: break
        }
        return result
    }
    static func conflicts(before: Record, after: Record) -> [Conflict] {
        guard before.exists else { return [] }
        let prior = Dictionary(before["players"].array.map { ($0.id, $0) }, uniquingKeysWith: { _, last in last })
        var conflicts = [Conflict]()
        for player in after["players"].array {
            guard let old = prior[player.id] else { continue }
            let changed = ["identity", "born"].contains { key in
                !old[key].string.isEmpty && !player[key].string.isEmpty && old[key].string != player[key].string
            }
            if changed || player.name != old.name {
                func label(_ row: Record) -> String {
                    [row.name, row["born"].string, row["identity"].string].filter { !$0.isEmpty }.joined(separator: " · ")
                }
                conflicts.append(.init(id: player.id, from: label(old), to: label(player)))
            }
        }
        for kind in ["team", "club", "competition", "matches"] {
            let old = names(before, kind: kind)
            for (key, name) in names(after, kind: kind) {
                if let prev = old[key], prev != name, prev != "#" + key, name != "#" + key {
                    conflicts.append(.init(id: kind + ":" + key, from: prev, to: name))
                }
            }
        }
        return conflicts.sorted { $0.id < $1.id }
    }

    func remap(kind: String, from: String, to: String) throws -> ClubPacket {
        let ids = Self.names(source, kind: kind)
        guard ids[from] != nil, ids[to] == nil, Self.validKey(to) else {
            throw EditFailure("Wähle eine freie Kennung mit bis zu 64 Zeichen.")
        }
        var value = source.object
        if ["club", "team"].contains(kind), source[kind].string == from { value[kind] = to }
        let changes = [
            "team": [
                "players": ["team"], "stats": ["team"], "history": ["team"], "tables": ["team"],
                "matches": ["homeId", "awayId"],
            ],
            "club": ["clubs": ["id"], "players": ["club"]],
            "competition": ["tables": ["competitionId"], "matches": ["competitionId"]],
            "matches": ["matches": ["id", "advancesTo"], "honours": ["match"]],
            "player": [
                "players": ["id"], "stats": ["player"], "history": ["player"], "transfers": ["player"],
                "honours": ["player"], "matches": [],
            ],
        ]
        func update(_ row: Record, _ keys: [String]) -> [String: Any] {
            var copy = row.object
            for key in keys where row[key].string == from { copy[key] = to }
            return copy
        }
        for (group, fields) in changes[kind] ?? [:] where source[group].exists {
            value[group] = source[group].array.map { item in
                var row = update(item, fields)
                if group == "matches", kind == "player" {
                    for key in ["events", "performances"] where item[key].exists {
                        row[key] = item[key].array.map { update($0, ["player"]) }
                    }
                }
                return row
            }
        }
        return try ClubPacket(Record(value))
    }

    func prepare(include: Set<String>, metadata: [String: String], correcting: Record = Record()) throws -> Record {
        var data = source.object
        for (field, value) in metadata where ["season", "world", "team", "league", "station", "manager"].contains(field) {
            data[field] = value.nonempty
        }
        guard let world = data["world"] as? String, Self.validKey(world), world != "unconfirmed",
            let team = data["team"] as? String, Self.validKey(team), data["season"] != nil
        else {
            throw EditFailure("Bestätige die Spielwelt, das Team und die Saison.")
        }
        var coverage = source["coverage"].object
        for key in Self.datasets {
            if !include.contains(key) {
                data[key] = []
                coverage[key] = "excluded"
            } else if correcting.exists, !Self.equal(source[key], correcting[key]) {
                coverage[key] = "editorial"
            }
        }
        if !include.contains("players") {
            for key in ["stats", "history", "transfers"] {
                data[key] = []
                coverage[key] = "excluded"
            }
            data["honours"] = Record(data["honours"]).array.filter { !$0["player"].exists }.map(\.raw)
            data["matches"] = Record(data["matches"]).array.map { row in
                var game = row.object
                game["events"] = []
                game["performances"] = []
                return game
            }
        }
        data["players"] = Record(data["players"]).array.map { person in
            var copy = person.object
            for key in Self.optional where !include.contains(key) { copy[key] = nil }
            return copy
        }
        if !include.contains("value") {
            data["transfers"] = Record(data["transfers"]).array.map { row in
                var copy = row.object
                copy["fee"] = nil
                return copy
            }
        }
        data["coverage"] = coverage
        let prepared = Record(data)
        guard try prepared.data().count <= 4_000_000 else {
            throw EditFailure("Die Auswahl ist grösser als 4 MB. Entferne einzelne Bereiche.")
        }
        return prepared
    }
    private static func equal(_ a: Record, _ b: Record) -> Bool {
        (a.raw as? NSObject)?.isEqual(b.raw) ?? false
    }
}

struct ClubPreview: View {
    let handle: String
    let slug: String
    let stand: String
    var initial = "guest"
    var source: URL?
    @State private var proof = false
    @Environment(Session.self) private var session
    @State private var role = "guest"
    @State private var page: FootballIssue.Page = .journal
    var body: some View {
        VStack {
            Picker("Leserrolle", selection: $role) {
                Text("Gast").tag("guest")
                Text("Fan").tag("fan")
                Text("Mitglied").tag("member")
            }.pickerStyle(.segmented).fixedSize().padding()
            Toggle("Porträts prüfen", isOn: $proof)
            ClubProof(handle: handle, slug: slug, stand: stand, role: role, source: source, proof: proof, page: $page)
                .id(role + stand + String(proof))
        }.onAppear {
            role = initial
            proof = FanLink(source)["proof"] == "portraits"
            page = .init(section: FanLink(source)["section"])
        }.onChange(of: role) { _, _ in page = .init(section: FanLink(source)["section"]) }
            .navigationTitle("Heftvorschau")
    }
}
private struct ClubProof: View {
    let handle: String
    let slug: String
    let stand: String
    let role: String
    let source: URL?
    let proof: Bool
    @State private var context = Record()
    @Binding var page: FootballIssue.Page
    @Environment(Session.self) private var session
    @State private var issue: FootballIssue?
    @State private var error: String?
    @State private var locked = false
    var body: some View {
        Group {
            if let issue {
                ScrollView {
                    VStack(alignment: .leading, spacing: 16) {
                        FootballCover(issue: issue, turn: { _ in }).disabled(true)
                        if context["portraitProof"]["active"].bool {
                            Label("Porträts prüfen", systemImage: "photo.stack")
                            Text(context["portraitProof"]["count"].number,format:.number)
                        }
                        ClubReadDetails(issue: issue, response: context, source: source, preview: true)
                        Picker("Inhalt", selection: $page) { ForEach(issue.pages) { Text($0.rawValue).tag($0) } }
                            .pickerStyle(.segmented)
                        switch page {
                        case .journal:
                            FootballJournal(
                                issue: issue, handle: handle, slug: slug, vote: { _ in throw APIError.rejected },
                                switchTo: { page = $0 }
                            ).disabled(true)
                        case .matches: FootballFixtures(issue: issue)
                        case .table: FootballTable(issue: issue)
                        case .squad: FootballSquad(issue: issue)
                        case .eleven:
                            FootballPitch(issue: issue, initial: nil, entry: nil, changed: { _ in }) { _ in
                                throw APIError.rejected
                            }.disabled(true)
                        }
                        FootballLocks(rows: issue.locked).disabled(true)
                    }.padding()
                }
            } else if let error {
                Retry(error: error) { await load() }
            } else if locked {
                ContentUnavailableView("Für diese Rolle gesperrt", systemImage: "lock")
            } else {
                ProgressView()
            }
        }.task { await load() }
    }
    private func load() async {
        error = nil
        do {
            let path = try ClubReadLink(source).path(handle: handle, slug: slug, stand: stand, preview: role, proof: proof)
            let data = try await session.api.record(path)
            context = data
            if data["frames"].array.isEmpty { locked = true } else { issue = try FootballIssue(data, requested: stand) }
        } catch { if !Task.isCancelled { self.error = error.localizedDescription } }
    }
}

extension ClubPreview {
    static func link(_ url: URL) -> (stand: String, role: String)? {
        let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        guard let role = query.first(where: { $0.name == "preview" })?.value, ["guest", "fan", "member"].contains(role),
            let id = query.first(where: { $0.name == "draft" })?.value, UUID(uuidString: id) != nil
        else { return nil }
        return (id, role)
    }
}
