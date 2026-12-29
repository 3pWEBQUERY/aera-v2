import SwiftUI
import XCTest

@testable import Ovateo

@MainActor final class ClubOpeningTests: XCTestCase {
    private let second = "85a95c3b-57b5-446d-b524-5a8b90d7c691"
    private let book = "5006b9b9-4ff6-428c-b366-ba1bb8f36898"
    func testStudioUsesOnlyBookBoundSnapshots() {
        let opening = StudioPageQuery("/studio/vereinsheft?book=" + book + "&at=" + second + "&view=photos")
        XCTAssertEqual(
            ClubStudio.route(book: opening["book"], at: opening["at"]), "/fm/studio?book=" + book + "&at=" + second)
        XCTAssertEqual(opening["view"], "photos")
        XCTAssertEqual(ClubStudio.route(book: "", at: second), "/fm/studio")
        XCTAssertEqual(ClubStudio.route(book: book, at: "x&more=1"), "/fm/studio?book=" + book)
        XCTAssertEqual(StudioPageQuery("/studio/vereinsheft?view=other")["view"], "")
        _ = ClubStudio(opening: opening)
        _ = ClubStudio()
    }
    func testWelcomeIsForExplicitStartOrOfflineWithPlan() {
        let plan = ["field": "gaming", "goal": "stream"]
        let online = Record(["plan": plan, "online": true, "paid": false])
        let opening = StudioPageQuery("/studio/serien?start=1")
        let welcome = EpisodeWelcome(online, start: opening["start"] == "1")
        XCTAssertEqual(welcome?.destination, "/studio/kanaele")
        XCTAssertEqual(welcome?.setupPayment, true)
        XCTAssertNil(EpisodeWelcome(online, start: false))
        XCTAssertNotNil(EpisodeWelcome(Record(["plan": plan, "online": false]), start: false))
        XCTAssertNil(EpisodeWelcome(Record(), start: true))
        _ = EpisodeStudio(start: true)
        _ = EpisodeStudio()
    }

    private func frame() -> Record {
        Record([
            "id": second, "episode": 7,
            "data": [
                "club": "fc",
                "players": [
                    ["id": "p1", "name": "Phil Démo"], ["id": "p2", "name": "Eva"], ["id": "p3", "name": "Eva"],
                ],
            ],
            "teamMatches": [["image": "a", "player": "p1"], ["image": "b", "player": "p2"]],
            "editorial": [
                "headline": "Spieltag", "ground": ["city": "Basel"], "photoSelection": ["a", "b", "future"],
            ],
        ])
    }
    func testEditPreservesArticleAndLimitsSuggestionsToReviewedMatches() async throws {
        let transport = TestTransport()
        let api = transport.makeSession().api
        var draft = ClubImageDraft(frame: frame(), images: Record(["a": ["name": "Phil"], "b": ["name": "Eva"]]))
        XCTAssertEqual(draft.playerID(filename: "phil-demo.png"), "p1")
        XCTAssertNil(draft.playerID(filename: "Eva.jpeg"))
        XCTAssertThrowsError(try draft.assign("not-an-id", to: .portrait("p1")))
        XCTAssertThrowsError(try draft.assign(second, to: .portrait("p4")))
        try draft.assign(second, to: .portrait("p1"))
        try draft.assign(TestTransport.id, to: .ground("crest"))
        _ = try await api.record("/fm/studio", .post, try draft.command(book: book))
        let call = try XCTUnwrap(transport.calls.first)
        XCTAssertEqual(call.path, "/v1/fm/studio")
        let body = try Record(data: XCTUnwrap(call.body))
        XCTAssertEqual(body["op"].string, "edit")
        XCTAssertEqual(body["book"].string, book)
        XCTAssertEqual(body["stand"].string, second)
        XCTAssertEqual(body["input"]["headline"].string, "Spieltag")
        XCTAssertEqual(body["input"]["ground"]["city"].string, "Basel")
        XCTAssertEqual(body["input"]["photoSelection"].array.map(\.string), ["b"])
        XCTAssertEqual(body["input"]["portraits"].array.first?["player"].string, "p1")
    }
    func testScheduledAndWithdrawnFramesCannotBeEdited() {
        let scheduled = Record(["id": "x", "scheduled_at": "date"])
        let closed = Record(["id": "y", "withdrawn_at": "date"])
        XCTAssertNil(ClubImageDraft.target([scheduled, closed], requested: "x"))
        XCTAssertEqual(ClubImageDraft.target([frame(), scheduled], requested: "x")?.id, second)
        XCTAssertThrowsError(try ClubImageDraft(frame: closed, images: Record()).command(book: book))
    }
    func testPublicReadParsesHistoryAndDoesNotWriteInPreview() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        let link = URL(
            string: "https://ovateo.com/c/fc/vereinsheft/abc?section=profiles&detail=p1&preview=fan&draft=" + second
                + "&proof=portraits")
        let route =
            "/fm/read?handle=fc&slug=abc&history=profiles&player=p1&stand=" + second + "&preview=fan&draft=" + second
            + "&proof=portraits"
        let item = ClubReadLink(link)
        XCTAssertTrue(item.readOnly)
        XCTAssertEqual(try item.path(handle: "fc", slug: "abc", stand: second), route)
        transport.responses["/v1" + route] =
            #"{"book":{"id":"abc"},"frames":[{"id":"\#(second)","editorial":{"sections":["profiles"]},"data":{"players":[{"id":"p1","name":"Lisa"}]}}]}"#
        let reading = FootballReading()
        reading.source = link
        await reading.load(session, handle: "fc", slug: "abc", stand: second)
        XCTAssertEqual(reading.issue?.players.first?.name, "Lisa")
        do {
            try await reading.save(["op": "progress", "book": "abc"], session: session)
            XCTFail("Preview allowed mutation")
        } catch {}
        XCTAssertEqual(transport.calls.map(\.path), ["/v1" + route])
    }
    func testReadLinkRestrictionsAndHistoryAliases() throws {
        func path(_ query: String) throws -> String {
            try ClubReadLink(URL(string: "https://ovateo.com/c/fc/vereinsheft/abc?" + query)).path(
                handle: "fc", slug: "abc", stand: nil)
        }
        XCTAssertThrowsError(try path("vs=bad"))
        XCTAssertThrowsError(try path("episode=0"))
        XCTAssertThrowsError(try path("preview=owner"))
        XCTAssertEqual(
            try path("section=archive&q=Die+Liga&proof=portraits"), "/fm/read?handle=fc&slug=abc&q=Die%20Liga")
        XCTAssertEqual(try path("section=yearbook&q=ignore"), "/fm/read?handle=fc&slug=abc&history=journey")
        XCTAssertEqual(try path("section=manager"), "/fm/read?handle=fc&slug=abc&history=community")
        XCTAssertEqual(try path("section=profiles&detail=bad%2Fkey"), "/fm/read?handle=fc&slug=abc")
    }
    func testPreviewKeepsWebsiteAndDetailRoutesInternal() {
        let website = Record(["site": ["pages": [["id": "page1", "slug": "news"]]], "aliases": ["old": "page1"]])
        XCTAssertEqual(
            FanWebsite.selected(website, source: URL(string: "https://ovateo.com/seite/ansicht?seite=old")),
            "page:page1")
        let target = FanWebsite.detail(Record(["path": "/beitrag/bericht"]))
        XCTAssertEqual(target?.kind, "posts")
        XCTAssertEqual(target?.slug, "bericht")
        XCTAssertNil(FanWebsite.detail(Record(["path": "/bezahlen/private"])))
    }

    func testStadiumPackAndStrictIdentityRules() throws {
        let all = ClubStadium.all
        XCTAssertEqual(Set(all.map(\.slug)).count, 106)
        XCTAssertTrue(all.allSatisfy { $0.url != nil && $0.source != nil && !$0.credit.isEmpty && !$0.license.isEmpty })
        let photo = try XCTUnwrap(all.first { $0.slug == "villa-park" })
        let team = try XCTUnwrap(photo.teams.keys.first)
        func data(_ id: String, _ game: String = "FM27") -> Record {
            Record([
                "team": "team", "club": "fc", "game": game,
                "clubs": [["id": "fc", "identity": id, "stadiumId": photo.id]],
            ])
        }
        XCTAssertEqual(ClubStadium.home(data(team))?.id, photo.id)
        XCTAssertNil(ClubStadium.home(data("wrong")))
        XCTAssertNil(ClubStadium.home(data(team, "FM26")))
        let match = Record(["homeId": "team", "home": "Aston Villa", "stadiumId": photo.id])
        XCTAssertNil(ClubStadium.game(data("wrong"), match: match))
        XCTAssertEqual(ClubStadium.filtered(all, term: "astón-villa", matched: [photo.id]).first?.id, photo.id)
        XCTAssertEqual(ClubStadium.filtered(all, term: "", matched: [photo.id]).first?.id, photo.id)
    }
    func testAtlasDoesNotCountLockedGamesOrRepeatedAppearances() {
        func frame(_ season: String, _ manager: String, _ sections: [String]) -> Record {
            let home: [String: Any] = [
                "id": "a", "name": "Basel", "lat": 47.55, "lon": 7.59, "country": "CHE", "stadium": "Park",
            ]
            let match: [String: Any] = [
                "id": "1", "day": "2026-01-01", "home": "Basel", "homeId": "team", "away": "Thun", "homeGoals": 2,
                "awayGoals": 0, "stadium": "Park",
            ]
            let data: [String: Any] = [
                "club": "a", "team": "team", "clubs": [home], "manager": manager, "matches": [match],
            ]
            return Record([
                "id": "one", "season": season, "day": "2026-02-01", "data": data, "editorial": ["sections": sections],
            ])
        }
        let first = frame("25/26", "one", ["journey", "matches"])
        let second = frame("26/27", "two", ["journey"])
        let hidden = frame("27/28", "private", ["matches"])
        let frames = [first, first, second, hidden]
        let plan = ClubItinerary(frames: frames)
        XCTAssertEqual(plan.stations.count, 2)
        XCTAssertEqual(plan.places.count, 1)
        XCTAssertEqual(plan.places.first?.wins, 1)
        XCTAssertEqual(ClubItinerary(frames: frames, group: true).stations.count, 1)
        XCTAssertTrue(ClubItinerary(frames: frames, focus: "club:2").places.isEmpty)
        XCTAssertNil(ClubItinerary.point(Record(["lat": 91, "lon": 0])))
        XCTAssertEqual(ClubAtlasPaths.countries.count, 253)
        XCTAssertTrue(ClubAtlasPaths.countries["CHE"]?.contains(CGPoint(x: 770, y: -4660)) == true)
    }
}
