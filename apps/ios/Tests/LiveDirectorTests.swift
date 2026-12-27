import XCTest
@testable import Ovateo

@MainActor final class LiveDirectorTests: XCTestCase {
    static let endpoint = "/v1" + RemoteDesk.path
    static let fixture = """
    {"handle":"lina","online":true,"stream":true,
     "panel":{"id":"\(TestTransport.id)","revision":7,"mode":"poll","challenge":{"count":12,"goal":20}},
     "items":[{"id":"\(TestTransport.id)","title":"Druckwerkstatt","question":"Welche Farbe drucken wir?",
       "version":4,"sponsor":"Studio Lago","live":true,"closed":false,"choices":["Salbei","Kobaltblau"],"votes":[4,9],"activeUntil":null}]}
    """
    static let ready = """
    {"handle":"lina","online":true,"stream":true,"panel":null,
      "items":[{"id":"\(TestTransport.id)","title":"Druckwerkstatt","question":"","version":3,
        "live":false,"closed":false,"choices":[],"votes":[],"activeUntil":null}]}
    """
    let transport = TestTransport()

    func testSwitchAndHideKeepRevisionAndDoNotSendShopCommands() async throws {
        let api = API(transport)
        transport.responses[Self.endpoint] = Self.fixture
        let desk: RemoteDesk = try await api.get(RemoteDesk.path)
        let live = try XCTUnwrap(desk.current)
        XCTAssertEqual(desk.onAir, .poll)
        XCTAssertEqual(live.total, 13)
        XCTAssertEqual(live.sponsor, "Studio Lago")
        XCTAssertEqual(desk.modes, [.episode, .poll, .goal])
        try await desk.send(.display(.goal), for: live, api: api)
        try await desk.send(.display(nil), for: live, api: api)
        try await desk.send(.voting(closed: true), for: live, api: api)
        let bodies = try transport.calls.dropFirst().map { call in
            XCTAssertEqual(call.method, .post)
            XCTAssertEqual(call.path, "/v1/episodes/panel")
            let payload = try Record(data: XCTUnwrap(call.body)).object
            XCTAssertEqual(payload.count, 5)
            XCTAssertEqual(payload["revision"] as? Int, 7)
            XCTAssertEqual(payload["version"] as? Int, 4)
            XCTAssertEqual(payload["id"] as? String, TestTransport.id)
            return payload
        }
        XCTAssertEqual(bodies[0]["mode"] as? String, "goal")
        XCTAssertTrue(bodies[1]["mode"] is NSNull)
        XCTAssertEqual(bodies[2]["action"] as? String, "voting")
        XCTAssertEqual(bodies[2]["closed"] as? Bool, true)
        XCTAssertEqual(desk.source(english: true, light: false)?.absoluteString,
                       "https://ovateo.com/stream-shop/lina?view=community&lang=en&theme=dark")
    }

    func testStartAndEndUseControlAndRejectUnrelatedPanels() async throws {
        let api = API(transport)
        transport.responses[Self.endpoint] = Self.ready
        let desk: RemoteDesk = try await api.get(RemoteDesk.path)
        XCTAssertTrue(desk.modes.isEmpty)
        let pending = try XCTUnwrap(desk.items.first)
        try await desk.send(.start, for: pending, api: api)
        transport.responses[Self.endpoint] = Self.fixture.replacingOccurrences(of: "\"panel\":{\"id\":\"\(TestTransport.id)\"", with: "\"panel\":{\"id\":\"other\"")
        let changed: RemoteDesk = try await api.get(RemoteDesk.path)
        XCTAssertNil(changed.onAir)
        let live = try XCTUnwrap(changed.current)
        do {
            try await changed.send(.display(.episode), for: live, api: api)
            XCTFail("Falsche Folge")
        } catch { XCTAssertEqual(error as? APIError, .rejected) }
        try await changed.send(.end, for: live, api: api)
        let actions = try transport.calls.filter { $0.method == .post }.map { call in
            XCTAssertEqual(call.path, "/v1/episodes/control")
            let body = try Record(data: XCTUnwrap(call.body)).object
            XCTAssertEqual(body.count, 3)
            return body["action"] as? String
        }
        XCTAssertEqual(actions, ["start", "end"])
    }

    func testConflictNeverReplaysTheSwitch() async throws {
        let api = API(transport)
        transport.responses[Self.endpoint] = Self.fixture
        transport.failures["/v1/episodes/panel"] = .service(409, "episode_changed")
        let desk: RemoteDesk = try await api.get(RemoteDesk.path)
        do {
            try await desk.send(.display(.goal), for: XCTUnwrap(desk.current), api: api)
            XCTFail("Veralteter Befehl")
        } catch { XCTAssertEqual(error as? APIError, .service(409, "episode_changed")) }
        XCTAssertEqual(transport.calls.filter { $0.method == .post }.count, 1)
    }
}
