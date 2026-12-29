import PDFKit
import SwiftUI
import XCTest

@testable import Ovateo

@MainActor final class StudioReportTests: XCTestCase {
    func testIntervalsAtDaylightSavingAndLinks() throws {
        let zone = try XCTUnwrap(TimeZone(identifier: "Europe/Zurich"))
        let now = try XCTUnwrap("2026-03-29T22:15:00Z".apiDate)
        let period = StudioPeriod(7, zone: zone, now: now)
        XCTAssertEqual(period.route("/analytics"), "/analytics?from=2026-03-24&to=2026-03-30")
        XCTAssertEqual(period.route("/analytics", previous: true), "/analytics?from=2026-03-17&to=2026-03-23")
        XCTAssertEqual(
            period.route("/analytics/forums", forum: "bad&key"), "/analytics/forums?from=2026-03-24&to=2026-03-30")
        XCTAssertEqual(
            MacNavigation.workspace(URL(string: "https://ovateo.com/studio/auswertungen?tage=365")!),
            "/studio/auswertungen?tage=365")
        XCTAssertEqual(
            MacNavigation.workspace(URL(string: "https://ovateo.com/studio/auswertungen?tage=900")!),
            "/studio/auswertungen")
        XCTAssertEqual(StudioMetrics.visible("visits,unknown,visits,new_members"), ["visits", "new_members"])
        XCTAssertEqual(StudioMetrics.visible("??"), StudioMetrics.defaults)
    }
    func testWeeklyTotalsAndClosingBalancesStayInTheirCurrency() throws {
        let period = StudioPeriod(365, zone: .current)
        let days = period.days
        let input: [[String: Any]] = [
            ["day": days[0], "metric": "revenue", "currency": "CHF", "value": 850],
            ["day": days[1], "metric": "revenue", "currency": "CHF", "value": 100],
            ["day": days[1], "metric": "revenue", "currency": "EUR", "value": 2000],
            ["day": days[7], "metric": "revenue", "currency": "CHF", "value": 200],
            ["day": days[0], "metric": "active_members", "value": 12],
            ["day": days[6], "metric": "active_members", "value": 14],
            ["day": days[7], "metric": "active_members", "value": 17],
        ]
        let metrics = StudioMetrics(summary: Record(["series": input]), days: days)
        let money = metrics.series("revenue", currency: "CHF")
        XCTAssertEqual(money.count, 53)
        XCTAssertEqual(money[0].value, 850)
        XCTAssertEqual(money[1].value, 300)
        XCTAssertEqual(metrics.value("revenue", currency: "CHF"), 1150)
        XCTAssertEqual(metrics.value("revenue", currency: "EUR"), 2000)
        XCTAssertNil(metrics.value("churn_bps", currency: "CHF"))
        let members = metrics.series("active_members", currency: "CHF")
        XCTAssertEqual(members[0].value, 12)
        XCTAssertEqual(members.last?.value, 17)
        let forum = Record(
            [
                "new_threads": 0, "active_members": 3,
                "series": [["day": days[0], "active_members": 2], ["day": days[1], "active_members": 2]],
            ] as [String: Any])
        let stats = StudioMetrics(summary: forum, days: Array(days.prefix(7)))
        XCTAssertEqual(stats.value("active_members", currency: "CHF"), 3)
        XCTAssertEqual(stats.series("active_members", currency: "CHF").map(\.value), [2, 2, 0, 0, 0, 0, 0])
    }
    func testReportsRenderAllScopes() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        await session.verify()
        transport.respond = { call in
            if call.path.hasSuffix("/forums?kind=forum") {
                return Data(#"{"items":[{"id":"forum-1","name":"Atelier"}]}"#.utf8)
            }
            if call.path.contains("/analytics") || call.path.contains("/link-page/stats")
                || call.path.contains("/posts/p/stats")
            {
                return Data(
                    #"{"from":"2026-03-01","to":"2026-03-30","series":[{"day":"2026-03-05","metric":"revenue","currency":"CHF","value":2300}],"items":[{"month":"2026-01","members":4,"retained":[3,1]},{"month":"2026-02","members":2,"retained":[2]}]}"#
                        .utf8)
            }
            return nil
        }
        transport.responses["/v1/creators/me"] = #"{"default_currency":"CHF"}"#
        transport.responses["/v1/link-pages"] = "[]"
        transport.responses["/v1/pages/links?slug="] = #"{"sections":[]}"#
        let areas = ["/analytics", "/analytics/forums", "/link-page/stats", "/posts/p/stats"]
        try await exerciseStudioWindows(
            areas.map { AnyView(StudioReport(area: DeskArea("Statistik", $0, "chart.bar"))) } + [
                AnyView(CohortReport())
            ], session: session)
        for area in areas { XCTAssertTrue(transport.calls.contains { $0.path.hasPrefix("/v1" + area + "?from=") }) }
    }
    func testShippingProfileValidation() throws {
        var draft = ShippingDraft(Record())
        var rate = DeliveryRate()
        rate.name = "Post"
        rate.delay = "2 Tage"
        rate.price = "6,50"
        rate.perKg = "0,50"
        rate.countries = "ch, DE at"
        draft.rates = [rate]
        let row = try XCTUnwrap(Record(try draft.data())["rates"].array.first)
        XCTAssertEqual(row["countries"].array.map(\.string), ["CH", "DE", "AT"])
        XCTAssertEqual(row["price"].number, 650)
        XCTAssertEqual(row["per_kg"].number, 50)
        draft.rates[0].method = "pickup"
        XCTAssertThrowsError(try draft.data())
        draft.pickup = "Am Bahnhof"
        let saved = Record(try draft.data())
        XCTAssertTrue(saved["rates"].array[0]["pickup"].bool)
        XCTAssertEqual(saved["rates"].array[0]["price"].number, 0)
        XCTAssertFalse(saved["rates"].array[0]["free_from"].exists)
        draft.rates[0].countries = "???"
        XCTAssertThrowsError(try draft.data())
    }
    private func order(pickup: Bool = false, status: String = "ready", payment: String = "paid", count: Int = 1)
        -> Record
    {
        let line: [String: Any] = [
            "name": "Bildband", "qty": 2, "amount": 4000,
            "answers": [["image": true, "label": "Foto", "value": "do-not-print"]],
        ]
        let address = ["name": "Liv", "street": "Gasse 10", "zip": "5000", "city": "Aarau", "country": "CH"]
        let details: [String: Any] = [
            "address": address, "pickup": pickup, "lines": Array(repeating: line, count: count), "rate": "Post",
        ]
        return Record(
            [
                "id": "p", "currency": "CHF", "total": 4000, "details": details, "payment": "pay1", "status": status,
                "payment_status": payment,
            ] as [String: Any])
    }
    func testOrderTrackingAndRefundValidation() throws {
        let parcel = Parcel(order: order())
        XCTAssertEqual(parcel.allowed, ["ready", "sent"])
        XCTAssertEqual(Parcel(order: order(pickup: true)).allowed, ["ready", "done"])
        XCTAssertEqual(Parcel(order: order(payment: "disputed")).allowed, [])
        XCTAssertEqual(
            Parcel(order: order(status: "return_approved", payment: "refunded")).allowed,
            ["return_approved", "returned"])
        XCTAssertThrowsError(try parcel.update(stage: "done", code: "", url: ""))
        XCTAssertThrowsError(try parcel.update(stage: "sent", code: "", url: "http://example.org"))
        XCTAssertThrowsError(try parcel.update(stage: "sent", code: "", url: "https://user@invalid.test"))
        XCTAssertTrue(try parcel.update(stage: "sent", code: "  ", url: "https://example.org")["tracking"] is NSNull)
        XCTAssertNil(try parcel.refund("")["amount_minor"])
        XCTAssertEqual(try parcel.refund("20,95")["amount_minor"] as? Int, 2095)
        XCTAssertThrowsError(try parcel.refund("0"))
        XCTAssertThrowsError(try parcel.refund("40.01"))
        XCTAssertThrowsError(try Parcel(order: order(payment: "refunded")).refund(""))
        XCTAssertNil(Parcel.photo("https://external.test/file"))
    }
    func testLocalPackingSlipPaginationAndAddressLabel() throws {
        let parcel = Parcel(order: order(count: 43))
        let sender = Record(["name": "Atelier", "street": "Weg 2", "zip": "3000", "city": "Bern", "country": "CH"])
        let pdf = try XCTUnwrap(PDFDocument(data: parcel.document(sender: sender, label: false)))
        XCTAssertGreaterThan(pdf.pageCount, 1)
        XCTAssertTrue(pdf.string?.contains("Bildband") == true)
        XCTAssertTrue(pdf.string?.contains("Gesamt") == true)
        XCTAssertFalse(pdf.string?.contains("do-not-print") == true)
        let label = try XCTUnwrap(PDFDocument(data: parcel.document(sender: sender, label: true)))
        XCTAssertEqual(label.pageCount, 1)
        XCTAssertTrue(label.string?.contains("Liv") == true)
        XCTAssertTrue(label.string?.contains("Atelier") == true)
        XCTAssertFalse(label.string?.contains("Bildband") == true)
        XCTAssertThrowsError(try Parcel(order: order(pickup: true)).document(sender: sender, label: true))
    }
    func testShipmentScreens() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        await session.verify()
        transport.responses["/v1/shop/settings"] = #"{"config":{"rates":[],"origin":null},"sold":[],"plan":{}}"#
        transport.responses["/v1/shop/orders"] =
            "{\"items\":[" + String(decoding: try order().data(), as: UTF8.self) + "]}"
        transport.responses["/v1/me/shipments"] = transport.responses["/v1/shop/orders"]
        let start = transport.calls.count
        try await exerciseStudioWindows(
            [
                AnyView(OrderStudio()), AnyView(ShippingStudio()), AnyView(Shipments()),
                AnyView(List { ParcelInformation(row: order()) }),
            ], session: session)
        XCTAssertTrue(transport.calls.dropFirst(start).allSatisfy { $0.method == .get })
    }
}
