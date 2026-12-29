import XCTest
@testable import Ovateo

@MainActor final class ShopParityTests: XCTestCase {
    private let seller = Record(["id": "one", "default_currency": "EUR"])
    private let second = Record(["id": "two", "default_currency": "CHF"])
    private func physical(_ id: String, count: Int = 1) -> CartLine {
        let product = Record(["id": id, "goods": ["grams": 650],
                              "prices": [["currency": "CHF", "amount_minor": 1500],
                                         ["currency": "EUR", "amount_minor": 1300]]])
        return CartLine(product: product, variant: Record(["id": "variant", "left": 3]),
                        answers: [:], count: count, currency: "EUR")
    }
    private func file(_ kind: String = "file") -> CartLine {
        let product = Record(["id": "file", "kind": kind, "prices": [["currency": "EUR", "model": "fixed", "amount_minor": 700]]])
        return CartLine(product: product, variant: Record(), answers: [:], count: 1, currency: "EUR")
    }

    func testBasketStaysSeparatePerCreatorAndClearsOnlyPurchasedLines() throws {
        let cart = Cart()
        let first = physical("tote", count: 2)
        try cart.addToSeller(first, seller: seller)
        try cart.addToSeller(physical("poster"), seller: second)
        XCTAssertEqual(cart.totalQuantity, 3)
        XCTAssertEqual(cart.sellers.count, 2)
        XCTAssertTrue(cart.hasGoods(seller: seller.id))
        XCTAssertEqual(cart.creator.id, second.id)
        cart.removePaid([first.data], seller: seller.id)
        XCTAssertEqual(cart.totalQuantity, 1)
        XCTAssertEqual(cart.sellers.count, 1)
        XCTAssertEqual(cart.lines.first?.product.id, "poster")
    }

    func testDownloadNeedsPhysicalItemAndMatchingCurrencyAndCanOnlyBeAddedOnce() throws {
        let cart = Cart()
        let download = file()
        XCTAssertThrowsError(try cart.add(download, seller: seller))
        try cart.add(physical("tote"), seller: seller)
        try cart.add(download, seller: seller)
        XCTAssertEqual(cart.subtotal, 2000)
        XCTAssertTrue(download.data["variant"] is NSNull)
        XCTAssertTrue(JSONSerialization.isValidJSONObject(download.data))
        XCTAssertThrowsError(try cart.add(file(), seller: seller))
        XCTAssertThrowsError(try cart.add(file("license_key"), seller: seller))
        XCTAssertNil(download.product.cartPrice(currency: "CHF"))
        cart.update(download.id, quantity: 2)
        XCTAssertEqual(cart.lines.last?.count, 1)
        cart.lines.removeFirst()
        XCTAssertFalse(cart.goods.exists)
    }

    func testQuantityAndVariantCapacityAreScopedToProduct() throws {
        let cart = Cart()
        let first = physical("one")
        try cart.add(first, seller: seller)
        XCTAssertThrowsError(try cart.add(first, seller: seller))
        try cart.add(physical("one"), seller: seller)
        try cart.add(physical("two", count: 3), seller: seller)
        XCTAssertEqual(cart.available(first), 2)
        cart.update(first.id, quantity: 2)
        XCTAssertEqual(cart.lines.first?.count, 2)
        cart.update(first.id, quantity: 3)
        XCTAssertEqual(cart.lines.first?.count, 2)
        XCTAssertEqual(cart.totalQuantity, 6)
    }

    func testPersonalizationAndDeliveryChecks() {
        let product = Record(["id": "one", "goods": ["options": [
            ["id": "label", "kind": "text", "required": true, "extra": 250]
        ]]])
        let invalid = CartLine(product: product, variant: Record(), answers: ["label": "   "], count: 1)
        XCTAssertFalse(invalid.validAnswers)
        XCTAssertEqual(invalid.extras, 0)
        let valid = CartLine(product: product, variant: Record(), answers: ["label": "Lago"], count: 1)
        XCTAssertTrue(valid.validAnswers)
        XCTAssertEqual(valid.extras, 250)
        var address = ShippingAddress(name: " Ada ", street: "Via Lago 3", city: "Genève", zip: "1201", country: "ch")
        XCTAssertTrue(address.valid)
        XCTAssertEqual(address.data["name"], "Ada")
        XCTAssertEqual(address.data["country"], "CH")
        address.zip = String(repeating: "a", count: 17)
        XCTAssertFalse(address.valid)
        let goods = Record(["rates": [["id": "one", "pickup": true], ["id": "two", "express": true], ["id": "three"]]])
        XCTAssertEqual(goods.shippingRates(box: false).count, 3)
        XCTAssertEqual(goods.shippingRates(box: true).map(\.id), ["three"])
    }

    func testVariantGalleryPutsAvailableChoiceFirstAndDeduplicates() throws {
        let cover = UUID().uuidString, variant = UUID().uuidString
        let item = Record(["cover": ["media_id": cover],
                           "goods": ["variants": [["id": "gone", "left": 0], ["id": "active", "left": 1, "image": variant]],
                                     "gallery": [cover, variant, "invalid"]]])
        XCTAssertEqual(item.cartVariant("").id, "active")
        let photos = ProductPresentation(item: item, creator: seller).photos(variant: "")
        XCTAssertEqual(photos.count, 2)
        XCTAssertTrue(try XCTUnwrap(photos.first?.path).contains(variant.lowercased()))
    }

    func testGiftAmountAndRecipientScope() {
        let month: [String: Any] = ["currency": "CHF", "billing_interval": "month", "amount_minor": 500]
        let year: [String: Any] = ["currency": "CHF", "billing_interval": "year", "amount_minor": 5400]
        let prices = MacGiftPrices(item: Record(["prices": [month, year]]))
        XCTAssertEqual(prices.total(Record(month), months: 12)["amount_minor"].number, 5400)
        XCTAssertEqual(prices.total(Record(month), months: 3)["amount_minor"].number, 1500)
        var note = PurchaseNote(sender: "Ada", recipient: " Me@example.test ", message: " Danke ")
        XCTAssertTrue(note.valid)
        XCTAssertEqual(note.fields(for: "gift")["recipient_email"], "me@example.test")
        XCTAssertEqual(note.fields(for: "tip"), ["message": "Danke"])
        XCTAssertTrue(note.fields(for: "product").isEmpty)
        note.recipient = "wrong"
        XCTAssertFalse(note.valid)
    }

    func testAmountsAndTrialPriceChangesRequireFreshConsent() {
        XCTAssertNil(MacCheckout.amount("3x", minimum: 100))
        XCTAssertNil(MacCheckout.amount("5,005", minimum: 100))
        XCTAssertNil(MacCheckout.amount("3", minimum: 350))
        XCTAssertNil(MacCheckout.amount("1000.01", minimum: 100))
        XCTAssertEqual(MacCheckout.amount("3,50", minimum: 350), 350)
        func trial(_ amount: Int, days: Int = 7) -> Record {
            Record(["total": ["currency": "EUR", "amount_minor": 0],
                    "trial": ["days": days, "then": ["currency": "EUR", "amount_minor": amount]]])
        }
        XCTAssertTrue(MacCheckout.matches(trial(900), trial(900)))
        XCTAssertFalse(MacCheckout.matches(trial(900), trial(1000)))
        XCTAssertFalse(MacCheckout.matches(trial(900), trial(900, days: 1)))
    }
}

extension ShopParityTests {
    func testCardValidUntilLastDayInLocalTimeAndWalletIdentification() throws {
        let method = Record(["id": "c", "type": "card", "brand": "visa", "wallet": "apple_pay",
                             "last4": "4242", "exp_month": 2, "exp_year": 2028])
        let zone = try XCTUnwrap(TimeZone(secondsFromGMT: 3600))
        let march = try XCTUnwrap(ISO8601DateFormatter().date(from: "2028-02-29T23:00:00Z"))
        let card = MacSavedMethod(data: method)
        XCTAssertFalse(card.expired(at: march.addingTimeInterval(-1), timeZone: zone))
        XCTAssertTrue(card.expired(at: march, timeZone: zone))
        XCTAssertEqual(card.label, "Apple Pay · Visa •••• 4242")
        XCTAssertFalse(MacSavedMethod(data: Record(["type": "twint"])).expired())
        let quote = Record(["total": ["amount_minor": 300, "currency": "CHF"],
                            "saved_methods": [["id": "c", "exp_month": 1, "exp_year": 2001]]])
        XCTAssertFalse(MacCheckout.supports(quote, method: "c", kind: "tier"))
    }

    func testDeliveryAndDigitalAccessAreSeparateConsents() {
        let delivery = physical("mug")
        XCTAssertFalse(MacCheckout.needsWaiver(kind: "cart", extra: ["lines": [delivery.data]]))
        XCTAssertTrue(MacCheckout.needsWaiver(kind: "cart", extra: ["lines": [delivery.data, file().data]]))
        XCTAssertTrue(MacCheckout.needsWaiver(kind: "cart", extra: [:]))
        XCTAssertTrue(MacCheckout.needsWaiver(kind: "product", extra: [:]))
        for kind in ["wish", "gift", "tip"] {
            XCTAssertFalse(MacCheckout.needsWaiver(kind: kind, extra: [:]))
        }
        let address = ShippingAddress(name: "Ana", street: "Weid 5", city: "Bern", zip: "3000", country: "ch")
        XCTAssertEqual(MacCheckout.address(Record(address.data)), "Ana\nWeid 5\n3000 Bern\nCH")
    }

    func testCampaignJoinRequiresServerConfirmation() throws {
        XCTAssertEqual(try MacWaitlistState(reply: Record(["status": "joined"])), .joined)
        XCTAssertEqual(try MacWaitlistState(reply: Record(["status": "confirm"])), .confirm)
        XCTAssertThrowsError(try MacWaitlistState(reply: Record(["status": "invalid"])))
    }
}

extension ShopParityTests {
    func testGuestWaitlistBoundToCampaignWithoutSendingMail() throws {
        let route = "/creators/demo-kobalt/campaigns/abend"
        let signup = try GuestWaitlist(route: route, slug: "abend", email: " Fan@example.test ")
        XCTAssertEqual(signup.email, "fan@example.test")
        XCTAssertEqual(signup.purpose.rawValue, route + "/waitlist")
        XCTAssertThrowsError(try GuestWaitlist(route: route, slug: "andere", email: "fan@example.test"))
        XCTAssertThrowsError(try GuestWaitlist(route: route, slug: "abend", email: "kein-postfach"))
        for bad in [route + "/x", route + "?source=mail", "/creators/../campaigns/abend", "https://example.test" + route] {
            XCTAssertThrowsError(try GuestWaitlist(route: bad, slug: "", email: "fan@example.test"))
        }
    }
}
