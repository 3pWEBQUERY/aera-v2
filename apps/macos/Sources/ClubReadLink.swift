import SwiftUI

struct ClubReadLink {
    static let timeline = [
        "season", "world", "honours", "journey", "club", "sponsors", "community", "board", "market", "lineup", "squad",
        "datacenter", "development",
    ]
    static let sections = [
        "journey", "atlas", "playerIndex", "yearbook", "profiles", "datacenter", "development", "club", "transfers",
        "world", "honours", "paper", "archive", "sponsors", "board", "market", "community", "manager", "quiz",
    ]
    static let labels = [
        "Reise", "Atlas", "Spielerverzeichnis", "Jahrbuch", "Spielerprofile", "Datenanalyse", "Entwicklung", "Verein",
        "Transfers", "Welt", "Auszeichnungen", "Zeitung", "Archiv", "Sponsoren", "Vorstand", "Markt", "Community",
        "Manager", "Quiz",
    ]
    let section: String
    let detail: String
    let link: FanLink
    let valid: Bool
    var readOnly: Bool { link["preview"] != nil || link["share"] != nil || link["draft"] != nil }
    init(_ url: URL?) {
        let query = FanLink(url)
        link = query
        section = query["section"] ?? ""
        detail = query["detail"].flatMap { ClubPacket.validKey($0) ? $0 : nil } ?? ""
        let uuidOK = ["stand", "vs", "draft"].allSatisfy { key in query[key].map { UUID(uuidString: $0) != nil } ?? true
        }
        let roleOK = query["preview"].map { ["guest", "fan", "member"].contains($0) } ?? true
        let episodeOK =
            query["episode"].map { $0.range(of: #"^[1-9][0-9]{0,5}$"#, options: .regularExpression) != nil } ?? true
        let lengths = ["share", "season"] + (section == "archive" ? ["q"] : [])
        valid = uuidOK && roleOK && episodeOK && lengths.allSatisfy { (query[$0]?.utf16.count ?? 0) <= 100 }
    }
    func path(handle: String, slug: String, stand: String?, preview: String? = nil, proof: Bool? = nil) throws -> String
    {
        guard valid else { throw APIError.rejected }
        var params: [(String, String?)] = [("handle", handle), ("slug", slug)]
        if Self.timeline.contains(section) { params.append(("history", section)) }
        if ["atlas", "playerIndex", "yearbook"].contains(section) { params.append(("history", "journey")) }
        if ["quiz", "manager"].contains(section) { params.append(("history", "community")) }
        if section == "profiles" && !detail.isEmpty { params += [("history", "profiles"), ("player", detail)] }
        let role = preview ?? link["preview"]
        let draft = link["draft"] ?? (preview != nil ? stand : nil)
        params += [
            ("stand", stand), ("vs", link["vs"]), ("episode", link["episode"]), ("share", link["share"]),
            ("preview", role), ("draft", draft), ("season", link["season"]),
        ]
        if section == "archive" { params.append(("q", link["q"])) }
        if role != nil && draft != nil && (proof ?? (link["proof"] == "portraits")) {
            params.append(("proof", "portraits"))
        }
        return Routes.query("/fm/read", params)
    }
    static func allowed(_ key: String, issue: FootballIssue) -> Bool {
        switch key {
        case "atlas", "yearbook": return issue.sections.contains("journey")
        case "playerIndex":
            return issue.sections.contains("journey") && !issue.sections.isDisjoint(with: ["profiles", "squad"])
        case "manager", "quiz": return issue.sections.contains("community")
        case "datacenter", "development":
            let modes = issue.editorial["views"]
            return issue.sections.contains(key == "datacenter" ? "squad" : "profiles")
                && (!modes.exists || modes.array.contains { $0.string == key })
        default: return issue.sections.contains(key)
        }
    }
}

struct ClubReadDetails: View {
    let issue: FootballIssue
    let response: Record
    let source: URL?
    var preview = false
    var reload: () async -> Void = {}
    @State private var selected = ""
    @State private var person = ""
    @State private var metric = "goals"
    @State private var filter = ""
    @State private var search = ""
    @Environment(Session.self) private var session
    private var link: ClubReadLink { ClubReadLink(source) }
    private var area: String { selected.nonempty ?? link.section }
    private var allowed: [String] { ClubReadLink.sections.filter { ClubReadLink.allowed($0, issue: issue) } }
    private var frames: [Record] { response["earlier"].array + response["frames"].array }
    private var archived: [Record] {
        response["archive"].array.reversed().filter {
            search.isEmpty
                || [$0["headline"].string, $0["season"].string, $0["day"].string, String($0["episode"].number)].joined(
                    separator: " "
                ).localizedStandardContains(search)
        }
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            if !allowed.isEmpty {
                Picker(
                    "Weitere Bereiche",
                    selection: Binding(get: { allowed.contains(area) ? area : "summary" }, set: { selected = $0 })
                ) {
                    Text("Übersicht").tag("summary")
                    ForEach(ClubReadLink.sections.indices, id: \.self) { idx in
                        if allowed.contains(ClubReadLink.sections[idx]) {
                            Text(LocalizedStringKey(ClubReadLink.labels[idx])).tag(ClubReadLink.sections[idx])
                        }
                    }
                }
            }
            if response["comparison"].exists { comparison(response["comparison"]) }
            if response["shared"].exists { contribution(response["shared"]) }
            if area == "matches", let match = issue.games.first(where: { $0.id == link.detail }) {
                FootballReport(issue: issue, game: match).frame(minHeight: 320)
            } else if allowed.contains(area) {
                content
            }
            if response["historyLimited"].bool {
                Label("Begrenzter Verlauf", systemImage: "clock").foregroundStyle(.secondary)
            }
        }.padding(16).deskSurface().onAppear { search = link.link["q"] ?? "" }
    }
    @ViewBuilder private var content: some View {
        switch area {
        case "archive": archive
        case "profiles", "playerIndex", "development": profiles
        case "datacenter": ranking
        case "journey", "atlas":
            ClubAtlas(frames: frames, source: source, readOnly: preview || link.readOnly || issue.retained)
            if area == "journey" { timeline }
        case "yearbook": timeline
        case "paper":
            Text(issue.editorial["paper"].string).textSelection(.enabled).lineSpacing(5)
            ForEach(Array(response["quotations"].array.enumerated()), id: \.offset) { _, item in
                Text(item["text"].string).italic()
                Text(item.name).font(.caption)
            }
        case "club":
            let data = issue.data
            let club = data["clubs"].array.first { $0.id == data["club"].string } ?? Record()
            Text(club.name).font(.title2.bold())
            if !issue.editorial["ground"]["hideStadiumPack"].bool,
                !issue.editorial["ground"]["stadiumPhoto"].exists,
                let photo = ClubStadium.all.first(where: { $0.slug == issue.frame["stadiumPhotos"]["home"].string })
            {
                ClubStadiumImage(photo: photo, full: true)
            }
            facts(
                club,
                [
                    "country", "stadium", "stadiumCapacity", "seats", "builtYear", "staff", "facilities", "youth",
                    "goals",
                ])
            facts(
                issue.editorial["ground"],
                ["city", "capacity", "surface", "training", "stationStory", "residence", "coachAwards"])
        case "transfers", "honours", "world":
            let rows = issue.data[area == "world" ? "clubs" : area].array
            ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                if area == "transfers" {
                    let name = issue.players.first { $0.id == row["player"].string }?.name ?? ""
                    Text(name).font(.headline)
                    Text([row["day"].string, row["from"].string, "→", row["to"].string].joined(separator: " "))
                } else {
                    Text(row.name).font(.headline)
                    facts(row, ["country", "stadium", "story"])
                }
            }
            if rows.isEmpty { Text("Keine Einträge").foregroundStyle(.secondary) }
        default:
            if ["manager", "quiz", "community", "board", "market"].contains(area) {
                ClubInteractions(
                    issue: issue, response: response, section: area, detail: link.detail, fragment: source?.fragment,
                    readOnly: preview || link.readOnly || issue.retained, reload: reload
                )
                .id(issue.frame.id + area)
            }
            if let name = response["question"].name.nonempty { Text(name).font(.headline) }
            let entries = response["entries"].array.filter { row in
                if area == "manager" || area == "quiz" {
                    return row["kind"].string == area || row["card"]["kind"].string == area
                }
                return area == "community" || row["section"].string == area
            }
            ForEach(entries, id: \.id) { contribution($0) }
            if area == "sponsors" {
                ForEach(response["seats"].array, id: \.id) { row in facts(row, ["player", "status", "until_at"]) }
            }
            if entries.isEmpty && area == "sponsors" { Text("Keine Einträge").foregroundStyle(.secondary) }
        }
    }
    private func contribution(_ item: Record) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(item["card"].name.nonempty ?? item.name).font(.headline)
            facts(item, ["text", "quote", "body", "outcome", "created_at"])
            facts(item["card"], ["kind", "season", "points", "outcome"])
        }.padding(.vertical, 4)
    }
    private func facts(_ row: Record, _ keys: [String]) -> some View {
        ForEach(keys, id: \.self) { key in
            let text = row[key].string.nonempty ?? (row[key].raw as? NSNumber)?.stringValue
            if let text { LabeledContent(DeskText.label(key), value: text).textSelection(.enabled) }
        }
    }
    private func comparison(_ prior: Record) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Label("Vergleich", systemImage: "arrow.left.arrow.right").font(.headline)
            Text(prior["day"].string + " → " + issue.frame["day"].string)
            ForEach(["players", "matches", "transfers", "honours"], id: \.self) { key in
                let title = ClubPacket.titles[key] ?? key
                if prior["data"][key].exists && issue.data[key].exists
                    && issue.sections.contains(key == "players" ? "squad" : key)
                {
                    LabeledContent(
                        title,
                        value: String(prior["data"][key].array.count) + " → " + String(issue.data[key].array.count))
                }
            }
        }
    }
    private var archive: some View {
        VStack(alignment: .leading, spacing: 10) {
            TextField("Suchen", text: $search)
            ForEach(archived, id: \.id) { row in
                let title = row["headline"].string.nonempty ?? row["season"].string + " · " + row["day"].string
                Button(title) {
                    let path =
                        "/c/" + issue.book["handle"].string.segment + "/vereinsheft/"
                        + issue.book["slug"].string.segment
                    session.open(Routes.query(path, [("stand", row.text("lineage", "id"))]), title)
                }.disabled(preview || link.readOnly)
            }
            if archived.isEmpty { Text("Keine Treffer") }
        }
    }
    private var timeline: some View {
        ForEach(Array(frames.reversed().enumerated()), id: \.offset) { _, row in
            let data = row["data"]
            let club = data["clubs"].array.first { $0.id == data["club"].string }
            HStack {
                Text(row["season"].string).bold()
                Text(row["day"].string)
                Spacer()
                Text(club?.name ?? "")
            }
            Text(row["editorial"]["headline"].string).font(.headline)
        }
    }
    private var profiles: some View {
        VStack(alignment: .leading, spacing: 10) {
            TextField("Suchen", text: $filter)
            let players = issue.players.filter { filter.isEmpty || $0.name.localizedStandardContains(filter) }
            if let row = players.first(where: { $0.id == (person.nonempty ?? link.detail) }) ?? players.first {
                Picker("Spieler", selection: Binding(get: { row.id }, set: { person = $0 })) {
                    ForEach(players, id: \.id) { p in Text(p.name).tag(p.id) }
                }
                HStack {
                    FootballPortrait(card: issue.roster?.cards.first { $0.id == row.id }) {
                        Image(systemName: "person.fill")
                    }.frame(width: 95, height: 100)
                    VStack(alignment: .leading) {
                        Text(row.name).font(.title2.bold())
                        facts(row, ["position", "born", "height", "status", "contract"])
                    }
                }
                if let quote = row["quote"].string.nonempty { Text(quote).italic() }
                ForEach(Array(frames.enumerated()), id: \.offset) { _, frame in
                    let stats = frame["data"]["stats"].array.filter { $0["player"].string == row.id }
                    if !stats.isEmpty {
                        Text(frame["season"].string + " · " + frame["day"].string).font(.headline)
                        ForEach(Array(stats.enumerated()), id: \.offset) { _, entry in
                            DisclosureGroup(FootballRoster.competitions[entry["kind"].string] ?? entry["kind"].string) {
                                facts(entry, ClubImageDraft.metrics)
                            }
                        }
                    }
                }
            } else {
                Text("Keine Treffer")
            }
        }
    }
    private var ranking: some View {
        let names = Dictionary(issue.players.map { ($0.id, $0.name) }, uniquingKeysWith: { a, _ in a })
        let rows = issue.data["stats"].array.filter { row in
            row["kind"].string == "league" && row[metric].exists && names[row["player"].string] != nil
        }.sorted {
            (($0[metric].raw as? NSNumber)?.doubleValue ?? 0) > (($1[metric].raw as? NSNumber)?.doubleValue ?? 0)
        }
        return VStack(alignment: .leading, spacing: 8) {
            Picker("Wert", selection: $metric) {
                ForEach(ClubImageDraft.metrics, id: \.self) { Text(DeskText.label($0)).tag($0) }
            }
            ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                LabeledContent(
                    names[row["player"].string] ?? "", value: (row[metric].raw as? NSNumber)?.stringValue ?? "")
            }
            if rows.isEmpty { Text("Keine Einträge") }
        }
    }
}
