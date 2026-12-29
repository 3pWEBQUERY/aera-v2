import SwiftUI
import XCTest

@testable import Ovateo

@MainActor final class LiveSourceTests: XCTestCase {
    private let token = String(repeating: "a", count: 43)
    private func body(_ call: TestTransport.Call) throws -> Record {
        try Record(data: XCTUnwrap(call.body))
    }
    func testAlertCreationEditingTestingReplayRotationDeletion() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        let url = Routes.origin + "/stream-alerts#" + token
        let rules = LiveAlertRule.events.map {
            [
                "event": $0, "message_template": "Danke {name}", "enabled": true, "duration_ms": 6000, "min_count": 1,
                "min_amounts": [],
            ] as [String: Any]
        }
        let response = try Record([
            "source_url": url, "widget": ["id": "source", "name": "OBS", "rules": rules] as [String: Any],
        ]).data()
        transport.responses["/v1/alert-widgets"] = String(decoding: response, as: UTF8.self)
        var draft = LiveSourceDraft(overlay: false)
        draft.name = "OBS"
        let created = try await draft.save(session.api)
        XCTAssertEqual(created["source_url"].string, url)
        XCTAssertFalse(try body(transport.calls[0])["rules"].exists)
        draft = LiveSourceDraft(overlay: false, row: created["widget"])
        draft.rules[0].text = "Merci {name} für {betrag}!"
        draft.rules[0].minimum.values["CHF"] = "2,50"
        draft.rules[0].milliseconds = 4000
        draft.rules[2].enabled = false
        draft.position = "bottom"
        XCTAssertEqual(draft.rules[0].example, "Merci Noa für CHF 5!")
        _ = try await draft.save(session.api)
        let edited = try body(transport.calls[1])
        XCTAssertEqual(edited["rules"].array.count, 7)
        XCTAssertEqual(edited["rules"].array.first?["min_amounts"].array.first?["amount_minor"].number, 250)
        XCTAssertFalse(edited["rules"].array[2]["enabled"].bool)
        XCTAssertEqual(edited["design"]["position"].string, "bottom")
        for event in LiveAlertRule.events { _ = try await LiveSourceAction.test("source", event).perform(session.api) }
        _ = try await LiveSourceAction.repeatEvent("alert").perform(session.api)
        _ = try await LiveSourceAction.rotate("source", false).perform(session.api)
        _ = try await LiveSourceAction.remove("source", false).perform(session.api)
        XCTAssertEqual(
            transport.calls.suffix(3).map(\.path),
            ["/v1/alert-events/alert/repeat", "/v1/alert-widgets/source/rotate-token", "/v1/alert-widgets/source"])
        XCTAssertEqual(transport.calls.last?.method, .delete)
        XCTAssertTrue(transport.calls.allSatisfy { !$0.path.contains(token) })
        draft.rules[0].text = " "
        XCTAssertThrowsError(try draft.payload())
    }
    func testOverlayAndMessageWorkflow() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        var overlay = LiveSourceDraft(overlay: true)
        overlay.name = "Top"
        overlay.kind = "top"
        overlay.period = "day"
        overlay.count = 8
        overlay.transparent = true
        _ = try await overlay.save(session.api)
        let payload = try body(transport.calls[0])
        XCTAssertTrue(payload["design"]["background"].raw is NSNull)
        XCTAssertEqual(payload["item_count"].number, 8)
        XCTAssertFalse(payload["rules"].exists)
        var settings = LiveModerationDraft(Record())
        settings.approval = true
        settings.speech = true
        settings.minimum.values = ["CHF": "2.5", "EUR": "0.01", "USD": "1000"]
        _ = try await settings.save(session.api)
        XCTAssertEqual(
            try body(transport.calls[1])["min_amounts"].array.map { $0["amount_minor"].number }, [250, 1, 100000])
        _ = try await LiveSourceAction.moderator(true).perform(session.api)
        _ = try await LiveSourceAction.decide("one", true).perform(session.api)
        _ = try await LiveSourceAction.decide("two", false).perform(session.api)
        _ = try await LiveSourceAction.moderator(false).perform(session.api)
        XCTAssertEqual(transport.calls[3].path, "/v1/stream-messages/one/decision")
        XCTAssertTrue(try body(transport.calls[3])["approve"].bool)
        XCTAssertFalse(try body(transport.calls[4])["approve"].bool)
        XCTAssertEqual(transport.calls[5].method, .delete)
        settings.minimum.values["CHF"] = "viel"
        XCTAssertThrowsError(try settings.minimum.payload())
    }
    func testWeeklyScheduleCalendarAndSubscription() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        var schedule = CallSchedule(
            Record(["gap_minutes": 15, "notice_hours": 4, "ahead_days": 30, "cancel_hours": 24]))
        schedule.hours = (1...7).map { CallSchedule.Slot(weekday: $0) }
        schedule.hours.append(.init(weekday: 3, from: "20:00", to: "22:00"))
        schedule.from = CallSchedule.date("2026-10-25")
        schedule.until = CallSchedule.date("2026-11-01")
        _ = try await schedule.save(session.api)
        let row = try body(transport.calls[0])
        XCTAssertEqual(row["hours"].array.count, 8)
        XCTAssertEqual(row["away_from"].string, "2026-10-25")
        schedule.hours[0].to = "08:00"
        XCTAssertThrowsError(try schedule.payload())
        XCTAssertThrowsError(try CallSchedule.calendar("http://example.test"))
        _ = try await CallSchedule.connect("webcal://example.test/calendar.ics", api: session.api)
        XCTAssertEqual(try body(transport.calls[1])["url"].string, "https://example.test/calendar.ics")
        _ = try await CallSchedule.connect(nil, api: session.api)
        XCTAssertTrue(try body(transport.calls[2])["url"].raw is NSNull)
        let link = Routes.origin + "/v1/calendars/" + token
        transport.responses["/v1/booking-settings/feed"] = "{\"url\":\"" + link + "\"}"
        let created = try await CallSchedule.feed(true, api: session.api)
        XCTAssertEqual(link, created)
        _ = try await CallSchedule.feed(false, api: session.api)
        XCTAssertEqual(transport.calls.last?.method, .delete)
    }
    func testLiveDirectorStartDisplayCloseReopenGoalAndEnd() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        func desk(_ live: Bool, revision: Int) throws -> RemoteDesk {
            let item: [String: Any] = [
                "id": "episode", "title": "Kochen", "version": 10, "live": live, "closed": revision == 3,
                "question": "Farbe?", "choices": ["A", "B"], "votes": [1, 2],
            ]
            let panel: [String: Any] = ["id": "episode", "revision": revision, "challenge": ["goal": 6, "count": 7]]
            return try Record(["online": true, "stream": true, "handle": "demo", "items": [item], "panel": panel])
                .decode(RemoteDesk.self)
        }
        let actions: [RemoteDesk.Action] = [
            .start, .display(.poll), .voting(closed: true), .voting(closed: false), .display(.goal), .display(nil),
            .end,
        ]
        for (index, action) in actions.enumerated() {
            let value = try desk(index != 0, revision: index)
            try await value.send(action, for: XCTUnwrap(value.items.first), api: session.api)
        }
        let bodies = try transport.calls.map(body)
        XCTAssertEqual(
            bodies.map { $0["action"].string }, ["start", "display", "voting", "voting", "display", "display", "end"])
        XCTAssertEqual(bodies[4]["revision"].number, 4)
        XCTAssertTrue(bodies[5]["mode"].raw is NSNull)
        XCTAssertEqual(transport.calls[3].path, "/v1/episodes/panel")
    }
    func testStreamSignalTimesOutAndExpiresWithoutWaitingForNextRequest() async throws {
        let source = try XCTUnwrap(StreamSource(XCTUnwrap(Routes.url("/stream-shop/demo-mira"))))
        let request = try source.request()
        XCTAssertEqual(request.timeoutInterval, 5)
        XCTAssertFalse(request.httpShouldHandleCookies)
        let reader = StreamReader()
        let end = Date.now.addingTimeInterval(0.25).ISO8601Format(
            Date.ISO8601FormatStyle(includingFractionalSeconds: true))
        reader.display(Record(["signal": ["id": "first", "until": end]]), kind: .shop, serverDate: nil, started: .now)
        XCTAssertEqual(reader.row.id, "first")
        try await Task.sleep(for: .milliseconds(400))
        XCTAssertFalse(reader.row.exists)
        reader.display(
            Record(["panel": ["id": "second", "mode": "poll"]]), kind: .community, serverDate: nil, started: .now)
        XCTAssertEqual(reader.row.id, "second")
        reader.display(Record(["panel": NSNull()]), kind: .community, serverDate: nil, started: .now)
        XCTAssertFalse(reader.row.exists)
    }

    func testRoomLobbyClockAndGroupModeration() async throws {
        let route = "/group-sessions/" + UUID().uuidString
        let seat = UUID().uuidString
        let transport = TestTransport()
        let session = transport.makeSession()
        let id = String(route.split(separator: "/").last!)
        let row: [String: Any] = [
            "id": id, "status": "published", "side": "creator", "room_opens_at": "2026-12-29T11:50:00Z",
            "room_closes_at": "2026-12-29T13:10:00Z",
        ]
        transport.responses["/v1" + route] = String(decoding: try Record(row).data(), as: UTF8.self)
        let window = try await MacCallWindow.load(route, group: true, api: session.api)
        XCTAssertEqual(window.phase(try XCTUnwrap("2026-12-29T11:49:59Z".apiDate)), .early)
        XCTAssertEqual(window.phase(try XCTUnwrap("2026-12-29T12:00:00Z".apiDate)), .open)
        XCTAssertEqual(window.phase(try XCTUnwrap("2026-12-29T13:10:01Z".apiDate)), .closed)
        var other = row
        other["side"] = "fan"
        XCTAssertEqual(
            MacCallWindow(row: Record(other), group: true).phase(try XCTUnwrap("2026-12-29T12:00:00Z".apiDate)), .closed
        )
        try await MacCallWindow.moderate(session.api, route: route, seat: seat, remove: false)
        try await MacCallWindow.moderate(session.api, route: route, seat: seat, remove: true)
        XCTAssertEqual(
            transport.calls.map(\.path), ["/v1" + route, "/v1" + route + "/room/mute", "/v1" + route + "/room/remove"])
        XCTAssertEqual(try body(transport.calls[1])["seat_id"].string, seat)
    }

    func testPerCallMicrophoneRoutingDoesNotStartCapture() {
        let a = MacCallInput()
        let b = MacCallInput()
        XCTAssertFalse(a.initialized)
        XCTAssertFalse(a.capturing)
        XCTAssertTrue(a.select(""))
        for uid in MacCallInput.devices.keys {
            XCTAssertTrue(a.select(uid))
            XCTAssertEqual(a.selected,uid)
            XCTAssertEqual(b.selected,"")
            XCTAssertFalse(a.capturing)
            XCTAssertFalse(a.select(UUID().uuidString))
            XCTAssertEqual(a.selected,uid)
        }
        XCTAssertTrue(a.select(""))
        XCTAssertEqual(a.selected,"")
        XCTAssertTrue(a.capture(false))
        XCTAssertFalse(a.capturing)
        XCTAssertFalse(b.capturing)
    }
}
