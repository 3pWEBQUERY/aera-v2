import XCTest
@testable import Ovateo

@MainActor final class MarketPageTests: XCTestCase {
    let id = "9327f0b8-54a6-4e62-8d20-725dd349b33f"

    func testLinkedRequestCurrencyAndAppointmentChoice() throws {
        let offer = Record(["prices": [["currency": "CHF"], ["currency": "USD"]]])
        let path = "/anfragen/neu/atelier/" + id
        let usd = try XCTUnwrap(MacOfferLink(try XCTUnwrap(Routes.url(path + "?waehrung=USD"))))
        XCTAssertEqual(usd.price(offer, fallback: "CHF")?["currency"].string, "USD")
        let unavailable = try XCTUnwrap(MacOfferLink(try XCTUnwrap(Routes.url(path + "?waehrung=EUR"))))
        XCTAssertNil(unavailable.price(offer, fallback: "CHF"))
        XCTAssertNil(MacOfferLink(try XCTUnwrap(Routes.url("/calls/neu/atelier/not-an-id"))))
        for kind in ["request", "booking", "group_session"] {
            let choice = MacPriceSelection(kind: kind, price: Record(), available: offer["prices"].array)
            XCTAssertEqual(choice.selecting("USD")?["currency"].string, "USD")
            XCTAssertNil(choice.selecting("EUR"))
        }
    }

    func testLinkedHistoryAndReceiptPaging() async {
        let transport = TestTransport()
        let api = API(transport)
        let path = MacHistory.payments.route(done: true, cursor: "a+b")
        XCTAssertEqual(path, "/me/payments?limit=30&cursor=a%2Bb")
        transport.responses["/v1" + path] = #"{"items":[{"id":"one"}],"next_cursor":"c+d"}"#
        transport.responses["/v1/me/payments?limit=30&cursor=c%2Bd"] = #"{"items":[{"id":"two"}]}"#
        let resource = MemberResource()
        await resource.fetch(path, api)
        XCTAssertEqual(resource.rows.first?.id, "one")
        await resource.fetch(MacHistory.payments.route(done: true, cursor: resource.cursor), api)
        XCTAssertEqual(resource.rows.first?.id, "two")
        XCTAssertNil(resource.cursor)
        XCTAssertEqual(MacHistory.groups.route(done: true, cursor: "old"), "/group-sessions?state=done&limit=20&cursor=old")
        XCTAssertEqual(MacHistory.calls.route(done: false, cursor: "old"), "/bookings?as=fan&state=open")
        XCTAssertEqual(MacHistory.requests.route(done: true, cursor: nil), "/requests?as=fan&state=done&limit=20")
    }

    func testGroupSeatRoleAndRoomTransition() async throws {
        let transport = TestTransport()
        let api = API(transport)
        let path = "/group-sessions/" + id
        var row: [String: Any] = ["id": id, "side": "fan", "status": "published", "seats_left": 1,
            "room_opens_at": "2027-01-01T10:00:00Z", "room_closes_at": "2027-01-01T11:00:00Z"]
        func check() -> MacAppointment { MacAppointment(row: Record(row), group: true) }
        XCTAssertTrue(check().canBuy)
        row["seats_left"] = 0
        XCTAssertFalse(check().canBuy)
        row["seats_left"] = 1
        row["seat"] = ["status": "canceled", "canceled_by": "creator"]
        XCTAssertFalse(check().canBuy)
        row["seat"] = ["status": "canceled", "canceled_by": "fan"]
        XCTAssertTrue(check().canBuy)
        row["seat"] = ["status": "booked", "can_leave": true] as [String: Any]
        XCTAssertFalse(check().canBuy)
        XCTAssertTrue(check().canLeave)
        let now = try XCTUnwrap("2027-01-01T10:30:00Z".apiDate)
        transport.responses["/v1" + path] = String(decoding: try Record(row).data(), as: UTF8.self)
        let room = try await MacCallWindow.load(path, group: true, api: api)
        XCTAssertEqual(room.phase(now), .open)
        row["seat"] = ["status": "canceled"]
        transport.responses["/v1" + path] = String(decoding: try Record(row).data(), as: UTF8.self)
        let canceled = try await MacCallWindow.load(path, group: true, api: api)
        XCTAssertEqual(canceled.phase(now), .closed)
        XCTAssertFalse(check().canLeave)
        row["side"] = "creator"
        XCTAssertFalse(check().canBuy)
    }

    func testGiftScopePromoSharingAndRequestLinks() {
        var gift: [String: Any] = ["mine": true, "kind": "post", "status": "redeemed",
            "creator": ["handle": "atelier"], "target_path": "/beitrag/lektion"]
        XCTAssertEqual(MacHistory.giftURL(Record(gift))?.path, "/c/atelier/beitrag/lektion")
        gift["target_path"] = "//example.org/redirection"
        XCTAssertNil(MacHistory.giftURL(Record(gift)))
        gift["kind"] = "tier"
        XCTAssertEqual(MacHistory.giftURL(Record(gift))?.path, "/c/atelier")
        gift["mine"] = false
        XCTAssertNil(MacHistory.giftURL(Record(gift)))
        XCTAssertEqual(MacAppointment.link("example.org/motiv")?.absoluteString, "https://example.org/motiv")
        XCTAssertNil(MacAppointment.link("file:///tmp/notes"))
        XCTAssertNil(MacAppointment.link("https://user:password@example.org"))
        XCTAssertEqual(MacPromoTools.code(Record(["code": "TEST", "status": "scheduled"])), "TEST")
        XCTAssertNil(MacPromoTools.code(Record(["code": "TEST", "status": "used_up"])))
    }

    func testFollowedPlansExcludePausedAndOverdue() {
        let creators = ["paused", "active", "canceled", "past_due", "trialing"].map { Record(["id": $0, "following": true] as [String: Any]) }
        let rows = creators.map { Record(["creator": ["id": $0.id], "status": $0.id] as [String: Any]) }
        XCTAssertEqual(MacHistory.followed(creators, subscriptions: rows).map(\.id), ["canceled"])
    }
}
