import Foundation
import Observation

/// A single issue. The response may include earlier snapshots for comparison.
struct FootballIssue {
    enum Page: String, CaseIterable, Identifiable {
        case journal = "Magazin", matches = "Spiele", table = "Tabelle", squad = "Kader", eleven = "Meine Elf"
        var id: Self { self }
        init(section: String?) {
            switch section {
            case "matches": self = .matches
            case "season": self = .table
            case "squad", "profiles": self = .squad
            case "lineup": self = .eleven
            default: self = .journal
            }
        }
    }

    let book, frame, editorial, data, reader: Record
    let retained: Bool
    let sections: Set<String>
    let index, games, standings, players, lineups, locked: [Record]
    let ballots: [FootballBallot]
    let roster: FootballRoster?
    let clubName: String
    let previous, next, cover, crest: String?
    let pages: [Page]
    let featured: Record?

    init(_ response: Record, requested: String? = nil) throws {
        let frames = response["frames"].array
        guard let current = frames.last, !current.id.isEmpty, !response["book"].id.isEmpty,
              requested == nil || requested == current.id || requested == current["lineage"].string
        else { throw APIError.service(404, nil) }
        let story = current["editorial"]
        let allowed = Set(story["sections"].array.map(\.string))
        let snapshot = current["data"]
        let showClub = !allowed.isDisjoint(with: ["club", "cover", "journey", "world"])
        let club = showClub ? snapshot["clubs"].array.first { $0.id == snapshot["club"].string } : nil
        let header = response["book"]
        let ownTeam = snapshot["team"].string
        let tableName = allowed.contains("season") ? snapshot["tables"].array.first { $0["team"].string == ownTeam }?.name : nil
        let name = club?.name.nonempty ?? tableName
        let history = response["index"].array
        let titles = Dictionary(response["archive"].array.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        book = header
        frame = current
        reader = response["reader"]
        retained = response["retained"].bool
        sections = allowed
        data = snapshot
        editorial = story
        clubName = name ?? header.name
        locked = response["locked"].array
        let entries = history.isEmpty ? response["archive"].array : history
        index = entries.map { titles[$0.id] ?? $0 }
        if let offset = entries.firstIndex(where: { $0.id == current.id }), offset > 0 {
            previous = entries[offset - 1].text("lineage", "id").nonempty
        } else { previous = nil }
        next = response["nextLineage"].string.nonempty
        let ground = allowed.contains("club") ? story["ground"] : Record()
        cover = (allowed.contains("cover") ? story["cover"].string.nonempty : nil)
            ?? header["cover"].string.nonempty ?? ground["stadiumPhoto"].string.nonempty
        crest = ground["crest"].string.nonempty
        let matches = allowed.contains("matches") ? snapshot["matches"].array.sorted {
            $0["day"].string > $1["day"].string
        } : []
        games = matches
        // Never substitute a league rival's result for the home club.
        let ownGames = matches.filter { match in
            if !ownTeam.isEmpty && (match["homeId"].exists || match["awayId"].exists) {
                return match["homeId"].string == ownTeam || match["awayId"].string == ownTeam
            }
            return match["home"].string == name || match["away"].string == name
        }
        featured = ownGames.first { $0["day"].string <= current["day"].string && Self.played($0) }
            ?? ownGames.last { $0["day"].string >= current["day"].string && !Self.played($0) }
        standings = allowed.contains("season") ? snapshot["tables"].array : []
        players = allowed.contains("profiles") || allowed.contains("squad") ? snapshot["players"].array : []
        roster = players.isEmpty ? nil : try? FootballRoster(response, requested: requested)
        lineups = response["entries"].array.filter {
            $0["kind"].string == "lineup" && $0["mine"].bool && $0["snapshot_id"].string == current.id
        }.sorted { $0["created_at"].string > $1["created_at"].string }
        ballots = retained ? [] : response["rounds"].array.compactMap {
            FootballBallot($0, book: header, frame: current, sections: allowed)
        }
        var tabs: [Page] = [.journal]
        if !matches.isEmpty { tabs.append(.matches) }
        if !standings.isEmpty { tabs.append(.table) }
        if !players.isEmpty { tabs.append(.squad) }
        if allowed.contains("lineup") && !retained && players.count >= 11 { tabs.append(.eleven) }
        pages = tabs
    }

    var headline: String {
        if sections.contains("cover"), let title = editorial["headline"].string.nonempty { return title }
        return "Ausgabe \(frame["episode"].number)"
    }
    var lineage: String { frame.text("lineage", "id") }
    var canExport: Bool { sections.isSuperset(of: ["pdf", "paper"]) && !editorial["paper"].string.isEmpty }
    var isDemo: Bool { book["handle"].string == "gamex" && book["slug"].string == "demo" }
    var shareURL: URL? {
        let path = "/c/" + book["handle"].string.segment + "/vereinsheft/" + book["slug"].string.segment
        return Routes.url(Routes.query(path, [("stand", lineage)]))
    }
    static func played(_ match: Record) -> Bool {
        match["homeGoals"].raw is Int && match["awayGoals"].raw is Int
    }
    static func date(_ day: String) -> String {
        guard let date = (day + "T12:00:00Z").apiDate else { return day }
        var style = Date.FormatStyle.dateTime.day().month(.abbreviated).year().locale(Locale(identifier: "de_CH"))
        style.timeZone = TimeZone(secondsFromGMT: 0)!
        return date.formatted(style)
    }
    func lineupPayload(_ squad: FootballEleven) -> [String: Any]? {
        guard pages.contains(.eleven), !book["archived"].bool, squad.complete,
              Set(squad.ids).isSubset(of: Set(players.map(\.id))) else { return nil }
        return ["op": "entry", "kind": "lineup", "book": book.id, "stand": frame.id,
                "body": ["players": squad.ids, "captain": squad.captain, "formation": squad.shape] as [String: Any]]
    }
}

/// The progress number also limits future spoilers. Merely opening a historical issue must never change it.
struct FootballPreferences: Equatable {
    var episode: Int
    var favorite: Bool
    var topics: Set<String>
    let originalTopics: Set<String>
    init(_ issue: FootballIssue) {
        episode = issue.reader["episode"].raw as? Int ?? issue.frame["episode"].number
        favorite = issue.reader["favorite"].bool
        originalTopics = Set(issue.reader["topics"].array.map(\.string))
        topics = originalTopics
    }
    func payload(_ issue: FootballIssue) -> [String: Any] {
        var body: [String: Any] = ["op": "progress", "book": issue.book.id, "episode": episode]
        if !issue.retained {
            body["favorite"] = favorite
            if topics != originalTopics { body["topics"] = topics.sorted() }
        }
        return body
    }
}

@MainActor @Observable final class FootballReading {
    private(set) var issue: FootballIssue?
    private(set) var loading = false
    private(set) var writing = false
    private(set) var error: String?
    private(set) var locked: [Record] = []
    private var revision = 0
    private var account: String?
    private var route = ""
    #if os(macOS)
    var source: URL?
    private(set) var context = Record()
    #endif

    func load(_ session: Session, handle: String, slug: String, stand: String?) async {
        if writing, account == session.member?.id { return }
        #if os(macOS)
        let link = ClubReadLink(source)
        guard let path = try? link.path(handle: handle, slug: slug, stand: stand) else {
            revision += 1
            loading = false
            issue = nil
            locked = []
            context = Record()
            error = APIError.rejected.localizedDescription
            return
        }
        #else
        let path = Routes.query("/fm/read", [("handle", handle), ("slug", slug), ("stand", stand)])
        #endif
        revision += 1
        let token = revision
        let user = session.member?.id
        if path != route || user != account {
            #if os(macOS)
            context = Record()
            #endif
            issue = nil
            locked = []
        }
        account = user
        route = path
        error = nil
        loading = true
        defer { if revision == token { loading = false } }
        do {
            let response = try await session.api.record(path)
            try Task.checkCancellation()
            guard token == revision, session.member?.id == user else { return }
            if response["frames"].array.isEmpty && !response["locked"].array.isEmpty {
                issue = nil
                locked = response["locked"].array
                return
            }
            issue = try FootballIssue(response, requested: stand)
            #if os(macOS)
            context = response
            #endif
            locked = []
        } catch {
            guard token == revision, !Task.isCancelled, session.member?.id == user else { return }
            issue = nil
            locked = []
            self.error = error.localizedDescription
        }
    }

    func save(_ body: [String: Any], session: Session) async throws {
        #if os(macOS)
        guard !ClubReadLink(source).readOnly, issue?.retained != true else { throw APIError.rejected }
        #endif
        guard let account, account == session.member?.id, !session.signingOut,
              let issue, body["book"] as? String == issue.book.id,
              (!body.keys.contains("stand") || body["stand"] as? String == issue.frame.id), !loading, !writing else {
            throw APIError.rejected
        }
        writing = true
        defer { writing = false }
        _ = try await session.api.record("/fm/fan", .post, body)
        guard account == session.member?.id else { throw APIError.expired }
    }
}
