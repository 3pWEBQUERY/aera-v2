import XCTest
@testable import Ovateo

/// No fallback to networking. Each call has to match its method, path and place in the sequence.
@MainActor private final class PaymentScenario: Transport {
    struct Step {
        let method: HTTPMethod
        let path: String
        let output: Any
        let problem: APIError?
    }
    private var script: [Step] = []
    private(set) var seen: [(path: String, body: Record, key: String?)] = []
    func expect(_ method: HTTPMethod, _ path: String, _ output: Any = [String: Any](), error: APIError? = nil) {
        script.append(Step(method: method, path: "/v1" + path, output: output, problem: error))
    }
    func finish(file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertTrue(script.isEmpty, "Missing requests \(script.map(\.path))", file: file, line: line)
    }
    func sessionMarker() async -> String? { nil }
    func authenticate(_ action: AuthAction) async throws -> Data { throw APIError.rejected }
    func erase() async {}
    func request(_ path: String, method: HTTPMethod, body: Data?, key: String?) async throws -> Data {
        guard let step = script.first, step.path == path, step.method == method else {
            XCTFail("Unexpected \(method) \(path)")
            throw APIError.rejected
        }
        script.removeFirst()
        seen.append((path: path, body: try Record(data: body ?? Data()), key: key))
        if let problem = step.problem { throw problem }
        return try Record(step.output).data()
    }
}

@MainActor final class PaymentJourneyTests: XCTestCase {
    private let key = "5C9CC7B0-39F4-492E-8C1B-7FB3D31B7BFA"
    private let checkout = "https://checkout.stripe.com/c/pay/cs_test_fixture"
    private func money(_ amount: Int) -> [String: Any] { ["currency": "CHF", "amount_minor": amount] }
    private func quote(_ amount: Int) -> [String: Any] { ["total": money(amount), "desktop_checkout": true] }
    private func body(_ kind: String = "product") -> [String: Any] {
        ["currency": "CHF", "item": ["kind": kind, "id": "item"], "creator_id": "seller",
         "age_confirmed": true, "withdrawal_waiver": true]
    }

    func testOrderReviewRetryOfLostResponseAndDelayedProviderConfirmation() async throws {
        let flow = PaymentScenario()
        let process = MacOrderProcess(api: API(flow))
        let payload = body()
        let price = quote(3600)
        flow.expect(.post, "/checkout/quote", price)
        flow.expect(.post, "/checkout/quote", price)
        flow.expect(.post, "/checkout", error: .service(503, nil))
        flow.expect(.post, "/checkout/quote", price)
        flow.expect(.post, "/checkout", ["checkout_token": "order", "checkout_url": checkout,
                                         "requires_payment": true, "total": money(3600)])
        flow.expect(.get, "/checkout/order", ["status": "processing"])
        flow.expect(.get, "/checkout/order?returned=true", error: .service(503, nil))
        flow.expect(.get, "/checkout/order", ["status": "paid", "has_access": true])
        let review = try await process.review(payload)
        do {
            _ = try await process.submit(payload, reviewed: review, key: key)
            XCTFail("Lost response must not grant access")
        } catch APIError.service(503, _) {}
        guard case .submitted(let order) = try await process.submit(payload, reviewed: review, key: key) else {
            return XCTFail("Missing order")
        }
        XCTAssertEqual(try MacCheckout.destination(order).absoluteString, checkout)
        let attempts = flow.seen.filter { $0.path == "/v1/checkout" }
        XCTAssertEqual(attempts.compactMap(\.key), [key, key])
        XCTAssertEqual(attempts.last?.body["desktop"]["amount_minor"].number, 3600)
        XCTAssertEqual(attempts.last?.body["desktop"]["currency"].string, "CHF")
        XCTAssertFalse(attempts.last?.body["desktop"]["guest"].exists ?? true)
        let pending = try await process.status("order", returned: false)
        XCTAssertFalse(pending["has_access"].bool)
        do {
            _ = try await process.status("order", returned: true)
            XCTFail("An unavailable status endpoint is not a payment result")
        } catch APIError.service(503, _) {}
        let paid = try await process.status("order", returned: false)
        XCTAssertTrue(paid["has_access"].bool)
        XCTAssertTrue(MacOrderProcess.accepts(token: "order", current: order, previous: pending, response: paid))
        XCTAssertFalse(MacOrderProcess.accepts(token: "order", current: order, previous: paid, response: pending))
        flow.finish()
    }

    func testCanceledStatusAndExpiredTokenCannotOverwriteNewAttempt() async throws {
        let flow = PaymentScenario()
        let process = MacOrderProcess(api: API(flow))
        flow.expect(.get, "/checkout/first?returned=true", ["status": "failed", "failure_code": "canceled"])
        flow.expect(.get, "/checkout/first", ["status": "expired"])
        flow.expect(.get, "/checkout/second", ["status": "paid", "has_access": false, "access_by_email": true])
        let failed = try await process.status("first", returned: true)
        XCTAssertEqual(failed["failure_code"].string, "canceled")
        let expired = try await process.status("first", returned: false)
        let current = Record(["checkout_token": "second"])
        XCTAssertFalse(MacOrderProcess.accepts(token: "first", current: current, previous: nil, response: expired))
        let paid = try await process.status("second", returned: false)
        XCTAssertTrue(paid["access_by_email"].bool)
        XCTAssertFalse(paid["has_access"].bool)
        flow.finish()
    }

    func testReplacedGiftAndChangedParcelBlockOrderBeforePayment() async throws {
        let flow = PaymentScenario()
        let process = MacOrderProcess(api: API(flow))
        let gift = quote(0).merging(["gift_code_id": "original"]) { _, next in next }
        let updated = quote(0).merging(["gift_code_id": "replacement"]) { _, next in next }
        let first = quote(3600).merging(["delivery": ["postage": 500]]) { _, next in next }
        let other = quote(3600).merging(["delivery": ["postage": 800]]) { _, next in next }
        for (previous, replacement) in [(gift, updated), (first, other)] {
            flow.expect(.post, "/checkout/quote", previous)
            flow.expect(.post, "/checkout/quote", replacement)
            let payload = body()
            let review = try await process.review(payload)
            guard case .changed = try await process.submit(payload, reviewed: review, key: key) else {
                return XCTFail("A changed quote requires fresh confirmation")
            }
        }
        XCTAssertFalse(flow.seen.contains { $0.path == "/v1/checkout" })
        flow.finish()
    }

    func testStoredMethodTrialAndRevocationBeforePayment() async throws {
        let flow = PaymentScenario()
        let process = MacOrderProcess(api: API(flow))
        var payload = body("tier")
        payload["payment_method_id"] = "saved"
        payload["item"] = ["kind": "tier", "id": "tier", "price_id": "annual"]
        var trial = quote(0)
        trial["trial"] = ["days": 7, "then": money(4800)]
        trial["saved_methods"] = [["id": "saved", "type": "card"]]
        var revoked = trial
        revoked["saved_methods"] = []
        flow.expect(.post, "/checkout/quote", trial)
        flow.expect(.post, "/checkout/quote", revoked)
        let review = try await process.review(payload)
        do {
            _ = try await process.submit(payload, reviewed: review, key: key)
            XCTFail("Removed card must not be used")
        } catch PaymentIssue.unavailable {}
        flow.expect(.post, "/checkout/quote", trial)
        flow.expect(.post, "/checkout", ["checkout_token": "trial", "requires_payment": false,
                                        "uses_saved_method": true, "total": money(0)])
        flow.expect(.get, "/checkout/trial", ["status": "paid", "has_access": true, "kind": "tier"])
        guard case .submitted(let order) = try await process.submit(payload, reviewed: review, key: key) else {
            return XCTFail("Valid trial rejected")
        }
        XCTAssertTrue(order["uses_saved_method"].bool)
        XCTAssertEqual(flow.seen.last?.body["payment_method_id"].string, "saved")
        XCTAssertEqual(flow.seen.last?.body["desktop"]["amount_minor"].number, 0)
        let result = try await process.status("trial", returned: false)
        XCTAssertTrue(result["has_access"].bool)
        flow.finish()
    }

    func testCurrencyIntervalFallbackAndVoucherNormalization() throws {
        func option(_ id: String, _ currency: String, _ term: String) -> Record {
            Record(["id": id, "currency": currency, "billing_interval": term])
        }
        let annual = option("ch-year", "CHF", "year")
        let choices = MacPriceSelection(kind: "tier", price: annual,
            available: [annual, option("ch-month", "CHF", "month"), option("eur-month", "EUR", "month"),
                        option("eur-year", "EUR", "year"), option("usd-month", "USD", "month")])
        XCTAssertEqual(choices.intervals.count, 2)
        XCTAssertEqual(choices.selecting("EUR")?.id, "eur-year")
        XCTAssertEqual(choices.selecting("USD")?.id, "usd-month")
        XCTAssertNil(choices.selecting("GBP"))
        XCTAssertNil(MacPriceSelection(kind: "cart", price: annual, available: [annual]).selecting("CHF"))
        XCTAssertEqual(MacPriceSelection(kind: "tip", price: annual, available: []).selecting("USD")?["currency"].string, "USD")
        XCTAssertEqual(MacPriceSelection.clean(" sommer 24\n"), "SOMMER24")
        XCTAssertFalse(MacPriceSelection.valid("-SOMMER"))
        XCTAssertTrue(MacPriceSelection.valid("  so-mmEr 24  "))
        let source = try XCTUnwrap(Routes.url("/c/atelier/produkt/bild?rabatt=OLD&utm_source=news"))
        let resumed = try XCTUnwrap(MacPriceSelection.resume(source, promo: " sommer 24 "))
        let origin = try XCTUnwrap(PurchaseOrigin(try XCTUnwrap(URL(string: resumed))))
        XCTAssertEqual(origin.promo, "SOMMER24")
        XCTAssertEqual(origin.campaign["utm_source"], "news")
        XCTAssertNil(MacPriceSelection.resume(URL(string: "https://example.org/c/atelier"), promo: "TEST"))
    }

    func testMembershipSwitchRevalidatesProrationAndPreservesPriceID() async throws {
        let flow = PaymentScenario()
        let service = MacMembershipChange(api: API(flow), path: "/subscriptions/one",
                                         choice: ["price_id": "new", "tier_id": "art"])
        let preview = ["due_now": money(250), "new_amount": money(700)]
        flow.expect(.post, "/subscriptions/one/change-preview", preview)
        flow.expect(.post, "/subscriptions/one/change-preview", ["due_now": money(290), "new_amount": money(700)])
        let reviewed = try await service.preview()
        do {
            try await service.confirm(reviewed, key: key)
            XCTFail("New charge needs a fresh preview")
        } catch PaymentIssue.changed {}
        flow.expect(.post, "/subscriptions/one/change-preview", preview)
        flow.expect(.post, "/subscriptions/one/change", ["status": "active"])
        try await service.confirm(reviewed, key: key)
        XCTAssertEqual(flow.seen.last?.body["price_id"].string, "new")
        XCTAssertEqual(flow.seen.last?.key, key)
        flow.finish()
    }

    func testMerchantDispatchBuyerReturnAndMerchantApproval() async throws {
        let flow = PaymentScenario()
        let api = API(flow)
        func parcel(_ status: String) -> Parcel {
            Parcel(order: Record(["id": "one", "status": status, "payment_status": "paid", "details": ["pickup": false]]))
        }
        flow.expect(.patch, "/shop/orders/one", ["ok": true])
        flow.expect(.post, "/me/shipments/one/return", ["ok": true])
        flow.expect(.patch, "/shop/orders/one", ["ok": true])
        flow.expect(.patch, "/shop/orders/one", ["ok": true])
        try await parcel("new").save(stage: "sent", code: " CH1234 ", url: "", api: api)
        XCTAssertEqual(flow.seen.last?.body["tracking"].string, "CH1234")
        try await parcel("sent").requestReturn("  Falsche Farbe  ", api: api)
        XCTAssertEqual(flow.seen.last?.body["note"].string, "Falsche Farbe")
        try await parcel("return_requested").save(stage: "return_approved", code: "", url: "", api: api)
        try await parcel("return_approved").save(stage: "returned", code: "", url: "", api: api)
        XCTAssertEqual(flow.seen.last?.body["status"].string, "returned")
        do {
            try await parcel("returned").requestReturn("Duplicate", api: api)
            XCTFail("Already returned")
        } catch APIError.rejected {}
        flow.finish()
    }

    func testPlanRevenueThresholdsUpgradeAndCanceledReturn() async throws {
        let flow = PaymentScenario()
        func offer(_ code: String, _ cost: Int, _ fee: Int) -> [String: Any] {
            ["code": code, "monthly_price": money(cost), "fees": [["item_kind": "subscription", "fee_bps": fee]]]
        }
        let pro = offer("pro", 3900, 200)
        let plans = [offer("standard", 0, 500), pro, offer("premium", 9900, 100), offer("business", 14900, 0)]
        let thresholds = MacPlanComparison.thresholds(plans.map { Record($0) })
        XCTAssertEqual(thresholds["pro"]?["amount_minor"].number, 130000)
        XCTAssertEqual(thresholds["business"]?["amount_minor"].number, 550000)
        XCTAssertNil(thresholds["premium"])
        let current = ["plan": "standard"]
        let service = MacPlanChange(api: API(flow), current: Record(current), offer: Record(pro))
        let preview = try await service.preview()
        flow.expect(.get, "/creators/me/plan", current)
        flow.expect(.get, "/plans", ["items": plans])
        flow.expect(.post, "/creators/me/plan", ["plan": "standard", "checkout_url": checkout])
        let result = try await service.confirm(preview, key: key)
        XCTAssertEqual(try MacCheckout.destination(result).absoluteString, checkout)
        XCTAssertTrue(flow.seen.last?.body["desktop"].bool == true)
        XCTAssertEqual(flow.seen.last?.key, key)
        XCTAssertEqual(MacPlanComparison.outcome(Record(current), target: "pro"), .waiting)
        XCTAssertEqual(MacPlanComparison.outcome(Record(["plan": "standard", "payment_open": true]), target: "pro"), .canceled)
        XCTAssertEqual(MacPlanComparison.outcome(Record(["plan": "pro"]), target: "pro"), .active)
        XCTAssertEqual(MacPlanComparison.outcome(Record(["plan": "premium"]), target: "pro"), .different)
        XCTAssertFalse(MacPlanComparison.selectable("business", current: Record(["plan": "pro", "payment_failed": true])))
        flow.finish()
    }
}

@MainActor private struct GuestScenario: MacGuestOrder {
    let api: API
    func checkout(_ body: [String: Any], key: String?) async throws -> Record {
        try await api.record(key == nil ? "/checkout/quote" : "/checkout", .post, body, key: key)
    }
    func status(_ token: String, returned: Bool) async throws -> Record {
        try await api.record("/checkout/" + token.segment + (returned ? "?returned=true" : ""))
    }
}

extension PaymentJourneyTests {
    func testGuestUsesIsolatedTransportAndCannotRedeemCodeWithoutSignIn() async throws {
        let signedIn = PaymentScenario()
        let guest = PaymentScenario()
        let process = MacOrderProcess(api: API(signedIn), guest: GuestScenario(api: API(guest)))
        var payload = body()
        payload["email"] = "buyer@example.test"
        let gift: [String: Any] = ["desktop_guest_checkout": true, "total": money(0), "gift_code_id": "gift"]
        let regular: [String: Any] = ["desktop_guest_checkout": true, "total": money(700)]
        guest.expect(.post, "/checkout/quote", gift)
        do {
            _ = try await process.submit(payload, reviewed: Record(gift), key: key)
            XCTFail("Sign-in is required for gift codes")
        } catch APIError.service(409, "sign_in_first") {}
        guest.expect(.post, "/checkout/quote", regular)
        guest.expect(.post, "/checkout", ["checkout_token": "guest", "checkout_url": checkout])
        guest.expect(.get, "/checkout/guest?returned=true", ["status": "paid", "has_access": true])
        guard case .submitted = try await process.submit(payload, reviewed: Record(regular), key: key) else {
            return XCTFail("No guest order")
        }
        XCTAssertTrue(guest.seen.last?.body["desktop"]["guest"].bool == true)
        let status = try await process.status("guest", returned: true)
        XCTAssertTrue(status["has_access"].bool)
        guest.finish()
        XCTAssertTrue(signedIn.seen.isEmpty)
    }

    func testSponsorshipReservationRecheckedBeforeCheckoutAndLinkedAfterPayment() async throws {
        let flow = PaymentScenario()
        let api = API(flow)
        let booking = MarketBooking(handle: "ada", package: "item", title: "Podcast", currency: "CHF",
                                    amount: 5000, days: 7, campaign: "campaign", thread: "pitch", period: 1)
        let process = MacOrderProcess(api: api, booking: booking)
        let merchant: [String: Any] = [
            "creator": ["id": "seller", "handle": "ada"],
            "request_offers": [["id": "item", "name": "Podcast", "delivery_days": 7, "prices": [money(5000)]]]
        ]
        let detail = Market.detail("campaign", thread: "pitch")
        func campaign(bookable: Bool) throws -> [String: Any] {
            let item = """
            {"row":{"id":"campaign","state":"closed","revision":5,"available":10000,"budget":50000,"currency":"CHF",
            "brand":"Studio Lago","title":"Ausflug am See","field":"podcast","deadline":"2027-01-31",
            "brief":"Wandern","deliverables":"Ein Podcast","rights":"Drei Monate","months":2},
            "owner":true,"creator":false,"reported":false,"canApply":false,"offers":[],"proposals":[
            {"id":"pitch","name":"Ada","handle":"ada","state":"selected","current":true,"unread":false,
            "created":"","updated":"","revision":7,"pitch":"Reportage","package_id":"item","package_title":"Podcast",
            "amount":5000,"days":7,"noteCount":0,"notes":[],"candidates":[],"bookable":\(bookable)}]}
            """
            return try Record(data: Data(item.utf8)).object
        }
        flow.expect(.get, "/creators/ada", merchant)
        flow.expect(.get, detail, try campaign(bookable: false))
        let review = Record(quote(5000))
        do {
            _ = try await process.submit(body("request"), reviewed: review, key: key)
            XCTFail("A changed period cannot be purchased")
        } catch APIError.service(409, "revision_changed") {}
        flow.expect(.get, "/creators/ada", merchant)
        flow.expect(.get, detail, try campaign(bookable: true))
        flow.expect(.post, "/checkout/quote", quote(5000))
        flow.expect(.post, "/checkout", ["checkout_token": "package", "checkout_url": checkout])
        flow.expect(.get, "/checkout/package", ["status": "paid", "has_access": true, "kind": "request"])
        guard case .submitted = try await process.submit(body("request"), reviewed: review, key: key) else {
            return XCTFail("Matching period not accepted")
        }
        XCTAssertEqual(flow.seen.last?.body["desktop"]["amount_minor"].number, 5000)
        let status = try await process.status("package", returned: false)
        XCTAssertTrue(status["has_access"].bool)
        var next = try campaign(bookable: false)
        var proposal = try XCTUnwrap(Record(next)["proposals"].array.first?.object)
        proposal["candidates"] = [["id": "paidRequest", "state": "open", "date": "2027-01-01"]]
        next["proposals"] = [proposal]
        flow.expect(.get, detail, next)
        flow.expect(.post, "/sponsoring/manage", ["id": key])
        let refreshed: MarketDetail = try await api.get(detail)
        let selected = try XCTUnwrap(refreshed.proposals.first)
        let paid = try XCTUnwrap(selected.candidates.first)
        try await api.manage(.link("campaign", selected, paid.id))
        XCTAssertEqual(flow.seen.last?.body["request"].string, "paidRequest")
        XCTAssertEqual(flow.seen.last?.body["revision"].number, 7)
        flow.finish()
    }
}
