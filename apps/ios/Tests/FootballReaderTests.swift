import SwiftUI
import XCTest

@testable import Ovateo

@MainActor final class FootballReaderTests: XCTestCase {
    private let endpoint = "/v1/fm/read?handle=gamex&slug=demo"
    private let stand = "ab5fbecf-c01e-4527-aa11-697b2291cf2e"
    private let lineage = "fac350af-3029-481e-a0b3-23432f0e1543"
    private let sections = ["cover", "paper", "matches", "season", "squad", "lineup", "pdf"]
    private func sample(allowed: [String]? = nil, retained: Bool = false) -> Record {
        let names = ["Luca Kern", "Ben Meier", "Nico Blum", "Levin Roth", "Leo Gärtner", "Ari Kessler",
                     "Juri Held", "Alex Zeller", "Lio Frei", "Emil Wild", "Mika Ort", "Elia Schmid"]
        let positions = ["GK", "DR", "DC", "DC", "DL", "DM", "MC", "MC", "AMR", "ST", "AML", "AMR"]
        let players: [[String: Any]] = names.enumerated().map { i, name in
            ["id": "p\(i + 1)", "name": name, "position": positions[i], "captain": i == 2]
        }
        let table: [[String: Any]] = ["FC Flussstadt", "SV Hafen", "FC Höhenrain"].enumerated().map { i, club in
            ["competition": "Auenliga", "team": "t\(i)", "position": i + 1, "name": club,
             "points": [13, 12, 5][i], "for": [8, 9, 5][i], "against": [3, 3, 8][i], "played": 5]
        }
        let match: [String: Any] = [
            "id": "final", "day": "2027-09-04", "competition": "Auenliga", "stage": "5. Spieltag",
            "homeId": "t0", "home": "FC Flussstadt", "awayId": "t1", "away": "SV Hafen",
            "homeGoals": 2, "awayGoals": 1, "stadium": "Auenpark", "shots": [15, 11], "xg": [2.1, 1.3],
            "report": "Nico Blum gleicht aus. Elia Schmid trifft zum Sieg.",
            "events": [["player": "p12", "type": "goal", "minute": 89] as [String: Any]],
        ]
        let fixture: [String: Any] = ["id": "next", "day": "2027-09-10", "homeId": "t0", "home": "FC Flussstadt",
                                      "away": "FC Linde", "competition": "Ausblick"]
        let snapshot: [String: Any] = [
            "team": "t0", "club": "club", "players": players, "matches": [fixture, match], "tables": table,
            "clubs": [["id": "club", "name": "FC Flussstadt"]],
        ]
        let editorial: [String: Any] = [
            "sections": allowed ?? sections, "headline": "Der Titel fällt in der 89. Minute",
            "teaser": "Ein Punkt reicht dem SV Hafen. Dann sieht Emil Wild den freien Mann am rechten Strafraumeck. Für Elia Schmid ist es erst der dritte Ligaeinsatz.",
            "story": "Die Stadionsprecherin hat den Zwischenstand schon auf den Zettel geschrieben. Noch eine Minute, 1:1, der Pokal geht an den Hafen. Dann dreht sich Emil Wild aus der Deckung und spielt den Ball nach rechts.",
            "paper": "AUENPOST   /   SONDERAUSGABE 03\n\nEin Punkt vor dem Hafen",
        ]
        let frame: [String: Any] = [
            "id": stand, "episode": 3, "lineage": lineage, "season": "2027/28", "day": "2027-09-04",
            "editorial": editorial, "data": snapshot,
        ]
        let book: [String: Any] = [
            "id": TestTransport.id, "title": "Flutlicht am Fluss · Demo", "handle": "gamex", "slug": "demo",
            "color": "#123c87", "cover": TestTransport.id,
        ]
        let reader: [String: Any] = ["episode": 6, "favorite": true, "topics": ["result"], "saved": ["abc"]]
        return Record(["book": book, "frames": [["id": "old"], frame], "reader": reader,
                       "index": [["id": "old", "lineage": "first"], ["id": stand, "lineage": lineage]],
                       "retained": retained, "nextLineage": "following"] as [String: Any])
    }

    private func poll(board: Bool = true) -> [String: Any] {
        let rules: [String: Any] = [
            "kind": board ? "board" : "quiz", "title": "Welches Trikot tragen wir im Pokal?",
            "secret": true, "quorum": 10, "tie": "repeat", "binding": true, "choices": ["Blau", "Weiss"],
            "deadline": "2099-08-07T18:30:00.000Z",
        ]
        return ["id": "r1", "snapshot_id": stand, "rules": rules, "eligible": true, "live": [3, 5]]
    }

    func testBallotRequiresPermissionAndOnlyAllowsOneVoteBeforeDeadline() throws {
        var raw = sample(allowed: ["cover", "board"]).object
        var round = poll()
        func issue() throws -> FootballIssue {
            raw["rounds"] = [round, poll(board: false)]
            return try FootballIssue(Record(raw))
        }
        let start = try issue()
        XCTAssertEqual(start.ballots.count, 1)
        let ballot = try XCTUnwrap(start.ballots.first)
        XCTAssertTrue(ballot.counts.isEmpty)
        XCTAssertNil(ballot.payload(0, now: ballot.deadline))
        XCTAssertNil(ballot.payload(2))
        let body = Record(try XCTUnwrap(ballot.payload(0)))
        XCTAssertEqual(body["body"]["choice"].raw as? Int, 0)
        XCTAssertEqual(body["kind"].string, "answer")
        XCTAssertEqual(body["round"].string, "r1")
        XCTAssertEqual(body["stand"].string, stand)
        round["eligible"] = false
        XCTAssertNil(try issue().ballots.first?.payload(0))
        round["eligible"] = true
        round["mine"] = ["body": ["choice": 0]]
        XCTAssertNil(try issue().ballots.first?.payload(1))
        round["snapshot_id"] = "earlier"
        XCTAssertTrue(try issue().ballots.isEmpty)
        round["resolved_id"] = stand
        round["published_at"] = "2027-08-07T18:35:00Z"
        round["result"] = ["choice": 1, "counts": [4, 9]] as [String: Any]
        let final = try XCTUnwrap(issue().ballots.first)
        XCTAssertEqual(final.counts, [4, 9])
        XCTAssertNil(final.payload(0))
        raw["retained"] = true
        XCTAssertTrue(try issue().ballots.isEmpty)
    }

    func testQuizDoesNotExposePrivateAnswersOrAcceptAnotherIssue() throws {
        var raw = sample(allowed: ["community"]).object
        var quiz = poll(board: false)
        quiz["result"] = ["choice": 1]
        raw["rounds"] = [quiz, poll()]
        let issue = try FootballIssue(Record(raw))
        XCTAssertEqual(issue.headline, "Ausgabe 3")
        XCTAssertEqual(issue.ballots.count, 1)
        let ballot = try XCTUnwrap(issue.ballots.first)
        XCTAssertFalse(ballot.board)
        XCTAssertFalse(ballot.result.exists)
        XCTAssertTrue(ballot.counts.isEmpty)
        XCTAssertNil(ballot.payload(1))
        quiz["result"] = nil
        raw["rounds"] = [quiz]
        XCTAssertNotNil(try FootballIssue(Record(raw)).ballots.first?.payload(1))
    }

    func testCurrentIssueAndArchiveRespectStand() throws {
        let issue = try FootballIssue(sample(), requested: lineage)
        XCTAssertEqual(issue.frame.id, stand)
        XCTAssertEqual(issue.pages, [.journal, .matches, .table, .squad, .eleven])
        XCTAssertNil(try FootballIssue(sample(allowed: ["lineup"])).roster)
        XCTAssertFalse(try FootballIssue(sample(allowed: ["lineup"])).pages.contains(.eleven))
        XCTAssertEqual(issue.previous, "first")
        XCTAssertEqual(issue.next, "following")
        XCTAssertEqual(issue.featured?.id, "final")
        XCTAssertTrue(issue.canExport)
        XCTAssertFalse(FootballIssue.played(issue.games[0]))
        XCTAssertEqual(issue.shareURL?.absoluteString, "https://ovateo.com/c/gamex/vereinsheft/demo?stand=" + lineage)
        XCTAssertThrowsError(try FootballIssue(sample(), requested: "old"))
        let gated = try FootballIssue(sample(allowed: ["cover"]))
        XCTAssertEqual(gated.pages, [.journal])
        XCTAssertNil(gated.roster)
        XCTAssertNil(gated.featured)
        XCTAssertFalse(gated.canExport)
        let archive = try FootballIssue(sample(retained: true))
        XCTAssertFalse(archive.pages.contains(.eleven))
        XCTAssertNil(archive.roster)
    }

    func testSavedSettingsNeverOverwriteBookmarksOrImplicitlyLowerProgress() throws {
        let issue = try FootballIssue(sample())
        var edit = FootballPreferences(issue)
        XCTAssertEqual(edit.episode, 6)
        edit.favorite = false
        let body = edit.payload(issue)
        XCTAssertNil(body["saved"])
        XCTAssertNil(body["topics"])
        XCTAssertEqual(body["episode"] as? Int, 6)
        edit.topics.insert("edition")
        XCTAssertEqual(edit.payload(issue)["topics"] as? [String], ["edition", "result"])
        XCTAssertEqual(Set(edit.payload(try FootballIssue(sample(retained: true))).keys), ["op", "book", "episode"])
    }

    func testSwapAndSubstituteStayUniqueAndPrivate() throws {
        let issue = try FootballIssue(sample())
        var lineup = FootballEleven(issue)
        XCTAssertTrue(lineup.complete)
        for shape in FootballEleven.formations {
            lineup.shape = shape
            XCTAssertEqual(Set(lineup.rows.flatMap { $0 }), Set(0...10))
        }
        lineup.select("p3", at: 5)
        XCTAssertEqual(lineup.captain, "p3")
        XCTAssertEqual(lineup.ids[2], "p6")
        lineup.select("p12", at: 5)
        XCTAssertEqual(lineup.captain, "p12")
        XCTAssertEqual(Set(lineup.ids).count, 11)
        let body = try XCTUnwrap(issue.lineupPayload(lineup))
        let record = Record(body)
        XCTAssertEqual(record["stand"].string, stand)
        XCTAssertEqual(record["kind"].string, "lineup")
        XCTAssertFalse(record["body"]["publishTeam"].exists)
        var entry: [String: Any] = ["body": record["body"].raw, "kind": "lineup", "snapshot_id": stand, "mine": true]
        XCTAssertEqual(FootballEleven(saved: Record(entry), issue: issue), lineup)
        entry["mine"] = false
        XCTAssertNil(FootballEleven(saved: Record(entry), issue: issue))
        lineup.select("unknown", at: 0)
        XCTAssertNil(issue.lineupPayload(lineup))
    }

    func testSaveAndAccessChange() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        await session.verify()
        transport.responses[endpoint] = String(decoding: try sample().data(), as: UTF8.self)
        let reader = FootballReading()
        await reader.load(session, handle: "gamex", slug: "demo", stand: nil)
        let issue = try XCTUnwrap(reader.issue)
        XCTAssertTrue(transport.calls.allSatisfy { $0.method == .get })
        try await reader.save(try XCTUnwrap(issue.lineupPayload(FootballEleven(issue))), session: session)
        let post = try XCTUnwrap(transport.calls.last)
        XCTAssertEqual(post.method, .post)
        XCTAssertEqual(post.path, "/v1/fm/fan")
        XCTAssertEqual(try Record(data: XCTUnwrap(post.body))["body"]["players"].array.count, 11)
        transport.failures[endpoint] = APIError.service(404, nil)
        await reader.load(session, handle: "gamex", slug: "demo", stand: nil)
        XCTAssertNil(reader.issue)
        XCTAssertNotNil(reader.error)
    }

    func testMagazineRendering() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        await session.verify()
        let raw = sample()
        transport.responses[endpoint] = String(decoding: try raw.data(), as: UTF8.self)
        transport.responses["/v1/fm/album?book=" + TestTransport.id + "&stand=" + stand] =
            #"{"owner":"alice","editable":true,"players":["p3"]}"#
        let image = try XCTUnwrap(Bundle.main.url(forResource: "auenpark", withExtension: "webp"))
        transport.imageData["/v1/images/" + TestTransport.id + "/display"] = try Data(contentsOf: image)
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let previous = scene.windows.first(where: \.isKeyWindow)
        let window = UIWindow(windowScene: scene)
        defer { window.isHidden = true; previous?.makeKeyAndVisible() }
        let issue = try FootballIssue(raw)
        transport.responses["/v1/fm/index"] = String(decoding: try Record(["items": [raw["book"].raw]]).data(), as: UTF8.self)
        let vote = try XCTUnwrap(FootballBallot(Record(poll()), book: raw["book"],
                                                 frame: Record(["id": stand]), sections: ["board"]))
        let screens: [(String, AnyView)] = [
            ("Heftsuche", AnyView(FootballDiscovery())),
            ("Spielerkarte", AnyView(FootballAlbumView(handle: "gamex", slug: "demo", stand: nil, playerID: "p3"))),
            ("Kader", AnyView(ScrollView { FootballSquad(issue: issue).padding() })),
            ("Abstimmung", AnyView(ScrollView { FootballBallotView(ballot: vote) { _ in }.padding() })),
            ("Vereinsheft Nacht", AnyView(FootballView(handle: "gamex", slug: "demo"))),
            ("Vereinsheft Tag", AnyView(FootballView(handle: "gamex", slug: "demo"))),
            ("Vereinsheft gross", AnyView(FootballView(handle: "gamex", slug: "demo").dynamicTypeSize(.accessibility1))),
            ("Aufstellung", AnyView(ScrollView { FootballPitch(issue: issue) { _ in }.padding() })),
            ("Spielbericht", AnyView(FootballReport(issue: issue, game: try XCTUnwrap(issue.featured)))),
            ("Tabelle", AnyView(ScrollView { FootballTable(issue: issue).padding() })),
        ]
        for (name, screen) in screens {
            let start = transport.calls.count
            let view = NavigationStack { screen }.environment(session).environment(\.scenePhase, .active).tint(.ovateo)
            let host = UIHostingController(rootView: view)
            window.rootViewController = host
            window.overrideUserInterfaceStyle = name == "Vereinsheft Tag" || name == "Tabelle" ? .light : .dark
            window.makeKeyAndVisible()
            host.view.layoutIfNeeded()
            try await Task.sleep(for: .milliseconds(440))
            if name == "Spielerkarte" {
                let calls = transport.calls.dropFirst(start)
                XCTAssertTrue(calls.contains { $0.path == endpoint })
                XCTAssertTrue(calls.contains { $0.path == "/v1/fm/album?book=" + issue.book.id + "&stand=" + issue.frame.id })
            }
            let result = UIGraphicsImageRenderer(bounds: window.bounds).image { _ in
                window.drawHierarchy(in: window.bounds, afterScreenUpdates: true)
            }
            let attachment = XCTAttachment(image: result)
            attachment.name = name
            attachment.lifetime = .keepAlways
            add(attachment)
        }
        XCTAssertTrue(transport.calls.contains { $0.path == endpoint })
        XCTAssertTrue(transport.calls.allSatisfy { $0.method == .get })
    }
}
