import SwiftUI
import XCTest

@testable import Ovateo

@MainActor final class OfferTests: XCTestCase {
    func testTierPricingTrialAndCover() throws {
        var tier = TierDraft(Record())
        tier.name = "Club"
        tier.live = true
        tier.benefits = "Einladungen\n\nProjekte"
        tier.prices["CHF-year"] = "90"
        XCTAssertThrowsError(try tier.data(currency: "CHF"))
        tier.prices["CHF-month"] = "10,50"
        tier.trialDays = 14
        tier.trialText = "Zwei Wochen"
        tier.image = "cover"
        tier.crop.zoom = 200
        let data = Record(try tier.data(currency: "CHF"))
        XCTAssertEqual(data["prices"].array.count, 2)
        XCTAssertEqual(data["prices"].array.first?["amount_minor"].number, 1050)
        XCTAssertEqual(data["image_crop"]["zoom"].number, 200)
        XCTAssertEqual(data["benefits"].array.count, 2)
        tier.limit = "0"
        XCTAssertThrowsError(try tier.data(currency: "CHF"))
        tier.limit = "12"
        tier.trialDays = 15
        XCTAssertThrowsError(try tier.data(currency: "CHF"))
        tier.trialDays = 0
        XCTAssertFalse(try Record(tier.data(currency: "CHF"))["trial_text"].exists)
    }
    func testRemovingPricesAndPreservingExistingAmounts() throws {
        let original = Record(
            [
                "id": "existing", "name": "Club", "benefits": ["Bilder"],
                "prices": [["currency": "EUR", "billing_interval": "month", "amount_minor": 400, "model": "fixed"]],
            ] as [String: Any])
        var tier = TierDraft(original)
        XCTAssertNil(try tier.data(currency: "EUR")["prices"])
        tier.prices["EUR-month"] = ""
        XCTAssertEqual(try Record(tier.data(currency: "EUR"))["prices"].array.count, 0)
        var access = OfferAccess(original)
        access.prices.append(PostPrice(currency: "EUR"))
        XCTAssertThrowsError(try access.changes())
    }
    func testDownloadBundleAndPublicationRestrictions() throws {
        var draft = ProductDraft(Record())
        draft.name = "Druckvorlagen"
        draft.live = true
        XCTAssertThrowsError(try draft.data(currency: "CHF"))
        var price = PostPrice(currency: "CHF")
        price.amount = "5"
        price.flexible = true
        price.suggestion = "10"
        draft.access.prices = [price]
        XCTAssertThrowsError(try draft.data(currency: "CHF"))
        draft.files = [Record(["id": "a"]), Record(["id": "b"])]
        XCTAssertThrowsError(try draft.data(currency: "CHF"))
        draft.kind = "file_bundle"
        let data = Record(try draft.data(currency: "CHF"))
        XCTAssertEqual(data["file_media_ids"].array.map(\.string), ["a", "b"])
        XCTAssertEqual(data["prices"].array.first?["suggested_minor"].number, 1000)
        XCTAssertFalse(data["goods"].exists)
        draft.files.reverse()
        XCTAssertEqual(try draft.data(currency: "CHF")["file_media_ids"] as? [String], ["b", "a"])
    }
    func testLicenseImportAndSoldProductKind() throws {
        XCTAssertEqual(try LicenseBatch.read(" \n AA \r\nBB\nAA"), ["AA", "BB", "AA"])
        XCTAssertThrowsError(try LicenseBatch.read("  "))
        XCTAssertThrowsError(try LicenseBatch.read(String(repeating: "X", count: 201)))
        XCTAssertThrowsError(try LicenseBatch.read(String(repeating: "X\n", count: 1001)))
        var draft = ProductDraft(
            Record(["id": "p", "name": "Druck", "sold": true, "kind": "license_key"] as [String: Any]))
        XCTAssertEqual(draft.kinds, ["license_key"])
        draft.kind = "file_bundle"
        XCTAssertThrowsError(try draft.data(currency: "CHF"))
    }
    func testPhysicalStockAndOptionsRoundTrip() throws {
        var draft = ProductDraft(Record())
        draft.name = "Druck"
        draft.kind = "physical"
        draft.live = true
        draft.basePrice = "49"
        draft.goods.variants[0].sku = "DR01"
        draft.goods.variants[0].price = "44.75"
        draft.goods.variants[0].capacity = 2
        draft.goods.mode = "unique"
        XCTAssertThrowsError(try draft.data(currency: "CHF"))
        draft.goods.mode = "stock"
        var option = ShopOption()
        option.kind = "choice"
        option.label = "Papier"
        option.extra = "0.50"
        draft.goods.options = [option]
        XCTAssertThrowsError(try draft.data(currency: "CHF"))
        draft.goods.options[0].choices = "Weiss\nCreme"
        let data = Record(try draft.data(currency: "EUR"))
        XCTAssertEqual(data["prices"].array[0]["currency"].string, "EUR")
        XCTAssertEqual(data["goods"]["options"].array[0]["extra"].number, 50)
        XCTAssertEqual(data["goods"]["variants"].array[0]["price"].number, 4475)
        let reload = ShopGoods(data["goods"])
        XCTAssertEqual(reload.variants[0].id, draft.goods.variants[0].id)
        XCTAssertEqual(reload.options[0].choices, "Weiss\nCreme")
        XCTAssertEqual(try reload.data(custom: true)["mode"] as? String, "made")
        draft.goods.tier = "monthly"
        XCTAssertThrowsError(try draft.data(currency: "CHF"))
        draft.goods.options = []
        XCTAssertEqual(try Record(draft.data(currency: "CHF"))["goods"]["box_tier"].string, "monthly")
        XCTAssertThrowsError(try ShopGoods.surcharge("-1"))
        XCTAssertThrowsError(try ShopGoods.surcharge("1000.01"))
    }
    func testStudioOfferWindowsWithoutWrites() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        await session.verify()
        transport.responses["/v1/creators/me"] = #"{"default_currency":"CHF"}"#
        transport.responses["/v1/products"] =
            #"{"items":[{"id":"a","kind":"license_key","name":"Bildband","license_keys_left":32,"status":"draft"}]}"#
        transport.responses["/v1/tiers"] =
            #"{"items":[{"id":"b","name":"Club","benefits":["Heft"],"status":"published"}]}"#
        let before = transport.calls.count
        try await exerciseStudioWindows(
            [
                AnyView(OfferShelf(products: true)), AnyView(OfferShelf(products: false)),
                AnyView(ProductEditor(row: Record(), currency: "CHF") {}),
                AnyView(
                    ProductEditor(row: Record(["id": "p", "name": "Buch", "kind": "physical"]), currency: "CHF") {}),
                AnyView(TierEditor(row: Record(), currency: "CHF") {}),
            ], session: session)
        XCTAssertTrue(transport.calls.dropFirst(before).allSatisfy { $0.method == .get })
    }
}
