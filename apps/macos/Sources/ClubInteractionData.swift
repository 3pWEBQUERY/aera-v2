import SwiftUI

struct ClubQuizQuestion: Identifiable {
    let title: String
    let choices: [String]
    let answer: Int
    let frame: String
    let episode: Int
    let report: String?
    let profile: String?
    var id: String { frame + ":" + title }

    static func deck(_ frame: Record, rounds: [Record], language: String = "de") -> [Self] {
        let sections = Set(frame["editorial"]["sections"].array.map(\.string))
        guard sections.contains("community") else { return [] }
        let data = frame["data"]
        let episode = frame["episode"].number
        let players = sections.isDisjoint(with: ["profiles", "squad"]) ? [] : data["players"].array
        let games = (sections.contains("matches") ? data["matches"].array : []).filter {
            $0["homeGoals"].exists && $0["awayGoals"].exists
        }.sorted { $0["day"].string > $1["day"].string }
        let hidden = Set(rounds.filter { $0["rules"]["kind"].string == "quiz" && !$0["result"].exists }.map { $0["rules"].name })
        var rows = [Self]()
        func numbers(_ n: Int) -> [String] { [String(n), String(n + 1), String(n > 0 ? n - 1 : 2)] }
        func add(_ title: String, _ choices: [String], report: String? = nil, profile: String? = nil) {
            guard title.utf16.count <= 140, !rows.contains(where: { $0.title == title }) else { return }
            let answer = (max(0, episode) + rows.count) % choices.count
            var options = Array(choices.dropFirst())
            options.insert(choices[0], at: answer)
            rows.append(Self(title: title, choices: options, answer: answer, frame: frame.id,
                             episode: episode, report: report, profile: profile))
        }
        for match in games.prefix(8) {
            let label = match["home"].string + " – " + match["away"].string + " · " + match["day"].string
            let h = match["homeGoals"].number
            let a = match["awayGoals"].number
            add(MacLanguage.text("Wie endete", language) + " " + label + "?",
                ["\(h) : \(a)", "\(h + 1) : \(a)", "\(h) : \(a + 1)"], report: match.id)
            let goals = match["events"].array.filter { $0["type"].string == "goal" }
            if let goal = goals.first(where: { $0["minute"].exists }),
               let player = players.first(where: { $0.id == goal["player"].string }),
               goals.filter({ $0["player"].string == player.id }).count == 1 {
                let text = label + " · " + player.name + " #" + player.id + " · "
                add(text + MacLanguage.text("In welcher Minute fiel dieses Tor?", language), numbers(goal["minute"].number), report: match.id)
            }
        }
        func count(_ game: Record) -> Int { game["homeGoals"].number + game["awayGoals"].number }
        if games.count > 1, let high = games.max(by: { count($0) < count($1) }) {
            add(MacLanguage.text("Wie viele Tore fielen im torreichsten erfassten Spiel?", language), numbers(count(high)), report: high.id)
        }
        let stats = ClubPractice.league(data)
        for player in players {
            if rows.count >= 32 { break }
            guard let row = stats[player.id], row["goals"].exists else { continue }
            let text = player.name + " #" + player.id + " · " + frame["day"].string + " · "
            add(text + MacLanguage.text("Wie viele Ligatore hat dieser Spieler erzielt?", language),
                numbers(row["goals"].number), profile: sections.contains("profiles") ? player.id : nil)
        }
        return rows.filter { !hidden.contains($0.title) }
    }
}

struct ClubPractice: Identifiable {
    let player: Record
    let goals: Int
    let assists: Int
    let appearances: Int
    var id: String { player.id }
    var points: Int { 5 * goals + 3 * assists + appearances }

    static func league(_ data: Record) -> [String: Record] {
        let relevant = data["stats"].array.filter { $0["kind"].string == "league" && $0["team"].string == data["team"].string }
        return Dictionary(grouping: relevant, by: { $0["player"].string }).compactMapValues { $0.count == 1 ? $0[0] : nil }
    }
    static func permitted(_ frame: Record) -> Bool {
        let section = Set(frame["editorial"]["sections"].array.map(\.string))
        let views = frame["editorial"]["views"]
        return section.isSuperset(of: ["community", "squad"]) && (!views.exists || views.array.contains { $0.string == "practiceManager" })
    }
    static func baselines(_ frames: [Record]) -> [Record] {
        guard let last = frames.last, permitted(last) else { return [] }
        let fields = ["station", "manager", "club", "team", "world", "season", "league"]
        let spell = frames.reversed().prefix { frame in
            fields.allSatisfy { key in frame["data"][key].string == last["data"][key].string }
        }
        return spell.filter { $0["episode"].number != last["episode"].number && $0["day"].string < last["day"].string && permitted($0) }
    }
    static func players(start: Record, end: Record) -> [Self] {
        guard baselines([start, end]).first?.id == start.id else { return [] }
        let before = league(start["data"])
        let after = league(end["data"])
        let team = end["data"]["team"].string
        let previous = Set(start["data"]["players"].array.filter { $0["team"].string == team }.map(\.id))
        return end["data"]["players"].array.compactMap { player in
            guard !team.isEmpty, player["team"].string == team, previous.contains(player.id),
                  let old = before[player.id], let new = after[player.id] else { return nil }
            func gain(_ key: String) -> Int? {
                guard old[key].exists, new[key].exists, old[key].number <= new[key].number else { return nil }
                return new[key].number - old[key].number
            }
            guard let goals = gain("goals"), let assists = gain("assists"), let matches = gain("appearances") else { return nil }
            return Self(player: player, goals: goals, assists: assists, appearances: matches)
        }
    }
}

struct ClubIdentity {
    var name = ""
    var consent = false
    var quoted = false
    var paper = false
    var badge = false
    var fields: [String: Any] {
        ["name": consent ? name.trimmedMarketText : "", "consent": consent,
         "quoted": quoted, "paperConsent": paper, "showMembership": badge]
    }
}

struct ClubTeamPick {
    var players = [String]()
    var captain = ""
    var publish = false
    var ready: Bool { players.count == 5 && Set(players).count == 5 && players.contains(captain) }
    mutating func select(_ id: String, _ enabled: Bool) {
        if enabled {
            if !players.contains(id), players.count < 5 { players.append(id) }
        } else {
            players.removeAll { $0 == id }
            if captain == id { captain = "" }
        }
    }
    func allowed(_ round: Record) -> Bool {
        let rules = round["rules"]
        guard ready, Set(players).isSubset(of: Set(rules["players"].array.map(\.string))) else { return false }
        if !round["mine"].exists { return true }
        let previous = round["mine"]["body"]
        let old = Set(previous["players"].array.map(\.string))
        return rules["changes"].number > 0 && previous["used"].number + Set(players).subtracting(old).count <= rules["changes"].number
    }
}

struct ClubFanAction {
    let book: Record
    let frames: [Record]
    let readOnly: Bool
    var writable: Bool { !readOnly && !book["archived"].bool && !book.id.isEmpty }
    func entry(_ kind: String, stand: String, fields: [String: Any], parent: String? = nil, round: String? = nil) throws -> [String: Any] {
        guard writable, let frame = frames.first(where: { $0.id == stand }) else { throw APIError.rejected }
        let allowed = Set(frame["editorial"]["sections"].array.map(\.string))
        let section = kind == "answer" ? "community" : kind == "transfer" ? "market" : "board"
        if parent == nil {
            guard allowed.contains(section) else { throw APIError.rejected }
        } else {
            guard !allowed.isDisjoint(with: ["market", "board"]), ["comment", "report", "support"].contains(kind) else { throw APIError.rejected }
        }
        var request: [String: Any] = ["op": "entry", "kind": kind, "book": book.id, "stand": stand, "body": fields]
        if let parent { request["parent"] = parent }
        if let round { request["round"] = round }
        return request
    }
    @MainActor func send(_ body: [String: Any], session: Session, reload: () async -> Void) async throws {
        guard writable, let account = session.member?.id, !session.signingOut,
              body["book"] as? String == book.id, body["op"] as? String == "entry" else { throw APIError.rejected }
        _ = try await session.api.record("/fm/fan", .post, body)
        guard account == session.member?.id else { throw APIError.expired }
        await reload()
    }
}


extension ClubFanAction {
    func lineage(_ id: String) -> String {
        frames.first { $0.id == id }?.text("lineage", "id") ?? id
    }
}
