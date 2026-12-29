import XCTest
@testable import Ovateo

@MainActor final class ClubInteractionTests: XCTestCase {
    func testPracticeQuizNoRankedSpoilers() throws {
        let frame = try Record(data: Data(#"{"id":"a","episode":2,"editorial":{"sections":["community","matches"]},"data":{"matches":[{"id":"m","home":"A","away":"B","homeGoals":2,"awayGoals":0,"day":"2026-06-01"}]}}"#.utf8))
        let question = try XCTUnwrap(ClubQuizQuestion.deck(frame, rounds: []).first)
        XCTAssertEqual(question.choices[question.answer], "2 : 0")
        let live = Record(["rules": ["kind":"quiz","title":question.title]])
        XCTAssertTrue(ClubQuizQuestion.deck(frame, rounds: [live]).isEmpty)
        let preview = ClubFanAction(book: Record(["id":"b"]), frames:[frame], readOnly:true)
        XCTAssertThrowsError(try preview.entry("answer", stand:"a", fields:["choice":1], round:"r"))
    }
    func testTeamAndCaptain() throws {
        var pick = ClubTeamPick(players:["1","2","3","4","5"],captain:"5")
        let round = try Record(data: Data(#"{"rules":{"changes":1,"players":["1","2","3","4","5","6"]},"mine":{"body":{"players":["1","2","3","4","5"],"used":1}}}"#.utf8))
        XCTAssertTrue(pick.allowed(round))
        pick.select("5",false)
        XCTAssertTrue(pick.captain.isEmpty)
        pick.select("6",true)
        pick.captain = "6"
        XCTAssertFalse(pick.allowed(round))
    }
    func testEstimateAndConsent() throws {
        var suggestion = ClubSuggestion(estimate:"0",text:"Test")
        suggestion.consent.name = "Private"
        XCTAssertEqual(try suggestion.fields(market:true)["estimate"] as? Int, 0)
        XCTAssertEqual(try suggestion.fields(market:true)["name"] as? String, "")
        suggestion.estimate = "-1"
        XCTAssertThrowsError(try suggestion.fields(market:true))
        XCTAssertNil(try suggestion.fields(market:false)["estimate"])
    }
}

extension ClubInteractionTests {
    func testSeasonAndDecisionAddresses() throws {
        let id = TestTransport.id
        let book = Record(["id":"book","handle":"atelier","slug":"demo"])
        let link = try XCTUnwrap(ClubDestination.address(book: book, section: "community", stand: id, anchor: "round-" + id))
        XCTAssertEqual(link.fragment, "round-" + id)
        let destination = ClubReadLink(link)
        XCTAssertEqual(destination.section, "community")
        XCTAssertEqual(destination.link["stand"], id)
        XCTAssertEqual(ClubDestination.anchor("entry-" + id), "entry-" + id)
        XCTAssertNil(ClubDestination.address(book: book, section: "market", anchor: "entry-../../other"))
        XCTAssertNil(ClubDestination.address(book: book, section: "profiles", detail: "x/y"))
        XCTAssertNil(ClubDestination.address(book: book, section: "community", stand: "invalid"))
    }

    func testLiveVotesPollOnlyVisibleMatchingPublicRounds() async throws {
        let transport = TestTransport()
        let api = API(transport)
        let id = TestTransport.id
        let book = Record(["id":"book","handle":"atelier","slug":"demo"])
        let frame = Record(["id":"original","lineage":id])
        let source = ClubVoteSource(book: book, frame: frame, readOnly: false)
        let now = try XCTUnwrap("2027-02-01T00:00:00Z".apiDate)
        let record = #"{"id":"r","snapshot_id":"original","rules":{"kind":"board","deadline":"2027-02-02T00:00:00Z","secret":false,"choices":["A","B"]},"live":[3,4]}"#
        let round = try Record(data: Data(record.utf8))
        let secret = try Record(data: Data(record.replacingOccurrences(of: "false", with: "true").utf8))
        XCTAssertTrue(ClubVoteSource.active(round, now: now))
        XCTAssertFalse(ClubVoteSource.active(secret, now: now))
        XCTAssertFalse(ClubVoteSource.active(round, now: now.addingTimeInterval(86_400)))
        XCTAssertEqual(ClubVoteSource.interval, .seconds(10))
        XCTAssertThrowsError(try ClubVoteSource(book: book, frame: frame, readOnly: true).path())
        let path = try source.path()
        let fresh = record.replacingOccurrences(of: "[3,4]", with: "[4,5]")
        let response = "{\"book\":{\"id\":\"book\"},\"frames\":[{\"id\":\"original\"}],\"rounds\":[\(fresh)]}"
        transport.responses["/v1" + path] = response
        let latest = try await source.fetch(api, matching: [round], now: now)
        XCTAssertEqual(latest["r"], [4,5])
        transport.responses["/v1" + path] = response.replacingOccurrences(of: "false", with: "true")
        let omitted = try await source.fetch(api, matching: [round], now: now)
        XCTAssertTrue(omitted.isEmpty)
        XCTAssertEqual(transport.calls.count, 2)
        XCTAssertTrue(transport.calls.allSatisfy { $0.method == .get })
    }
}
