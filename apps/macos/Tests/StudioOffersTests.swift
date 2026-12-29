import SwiftUI
import XCTest

@testable import Ovateo

@MainActor final class StudioOffersTests: XCTestCase {
    private let creator = Record(["default_currency": "CHF"])
    private let product = Record(["id": "p", "name": "Fotos", "status": "published"])
    private let course = Record(["id": "c", "name": "Technik", "status": "published"])
    private func sample(
        _ features: Set<String> = ["memberships", "shop", "courses", "posts"], products: [Record]? = nil
    ) -> StudioOfferSnapshot {
        let tiers = [1200, 600].map { cents in
            Record([
                "id": "s\(cents)",
                "prices": [
                    ["amount_minor": 123, "billing_interval": "year", "currency": "CHF"],
                    ["amount_minor": 499, "billing_interval": "month", "currency": "EUR"],
                    ["amount_minor": cents, "billing_interval": "month", "currency": "CHF"],
                ],
            ])
        }
        return StudioOfferSnapshot(
            creator: creator, features: features, tiers: tiers, products: products ?? [product],
            courses: features.contains("courses") ? [course] : [], bundles: [], passes: [], paid: true)
    }
    func testStudioLinkAndFeatureRules() {
        let area = MacNavigation.studioTool("/studio/angebote")
        XCTAssertEqual(area?.path, "/studio/angebote")
        XCTAssertEqual(area?.permits(Member.Team(name: "Studio", roles: ["editorial"], creatorId: "other")), false)
        XCTAssertEqual(sample().sortedTiers.map(\.id), ["s600", "s1200"])
        XCTAssertTrue(sample().showRetention)
        XCTAssertFalse(sample(["shop"]).showRetention)
        XCTAssertTrue(sample(["courses"], products: []).showBundles)
        XCTAssertTrue(sample(["courses"], products: []).canBundle)
        XCTAssertFalse(sample(["shop"], products: [Record(["status": "published", "goods": ["size": "L"]])]).canBundle)
        XCTAssertTrue(sample(["posts"]).empty)
        XCTAssertEqual(StudioOfferSnapshot.count(Record(["available": [1, 4, 8], "license_keys_left": 2])).value, 13)
        XCTAssertEqual(StudioOfferSnapshot.count(Record(["license_keys_left": 0, "files": [1]])).value, 0)
    }
    func testPassSkipsUnchangedPricesAndValidatesBeforeSaving() throws {
        var pass = StudioPassPrice(hours: 24, passes: [], currency: "CHF")
        XCTAssertNil(try pass.request(currency: "CHF"))
        pass.active = true
        pass.amount = "0,99"
        XCTAssertThrowsError(try pass.request(currency: "CHF"))
        pass.amount = "12,30"
        let body = try Record(pass.request(currency: "CHF"))
        XCTAssertEqual(body["status"].string, "published")
        XCTAssertEqual(body["prices"].array.first?["amount_minor"].number, 1230)
        XCTAssertEqual(body["prices"].array.first?["billing_interval"].string, "once")
        var stored = body.object
        stored["hours"] = 168
        var existing = StudioPassPrice(hours: 168, passes: [Record(stored)], currency: "CHF")
        XCTAssertNil(try existing.request(currency: "CHF"))
        existing.active = false
        XCTAssertEqual(try existing.request(currency: "CHF")?["status"] as? String, "draft")
    }
    func testRetentionPreservesCustomDurationAndSendsNullToDisable() throws {
        var value = StudioOfferDiscount(Record(["retention_discount": ["percent": 13, "months": 4]]))
        XCTAssertEqual(try value.payload()["retention_discount"] as? [String: Int], ["percent": 13, "months": 4])
        value.percent = 51
        XCTAssertThrowsError(try value.payload())
        value.percent = 0
        XCTAssertTrue(try value.payload()["retention_discount"] is NSNull)
    }
    func testPackagePublicationRequiresEligibleProductsAndFixedPrice() throws {
        var draft = StudioBundleDraft(Record())
        draft.name = "Kamera"
        draft.products = ["p"]
        draft.published = true
        draft.prices["CHF"] = "29"
        XCTAssertThrowsError(try draft.payload(data: sample(), original: Record()))
        draft.courses = ["c"]
        let body = try Record(draft.payload(data: sample(), original: Record()))
        XCTAssertEqual(body["prices"].array.first?["amount_minor"].number, 2900)
        XCTAssertTrue(body["cover_media_id"].raw is NSNull)
        XCTAssertNoThrow(try body.data())
        draft.prices["CHF"] = ""
        XCTAssertThrowsError(try draft.payload(data: sample(), original: Record()))
        draft.published = false
        XCTAssertNoThrow(try draft.payload(data: sample(), original: Record()))
        XCTAssertEqual(try StudioBundleDraft.share("15,5", existing: []), 1550)
        XCTAssertThrowsError(try StudioBundleDraft.share("20", existing: [Record(["share_bps": 7500])]))
    }
    func testCatalogOnlyReadsEnabledSections() async throws {
        let transport = TestTransport()
        transport.responses["/v1/creators/me"] = #"{"default_currency":"CHF"}"#
        transport.responses["/v1/creators/me/features"] =
            #"{"items":[{"key":"posts","enabled":true},{"key":"shop","enabled":false}]}"#
        transport.responses["/v1/creators/me/publish-state"] = #"{"paid_offers_visible":false}"#
        transport.responses["/v1/passes"] = #"{"items":[{"hours":24,"status":"draft","prices":[]}]}"#
        let session = transport.makeSession()
        let data = try await StudioOfferSnapshot.load(session.api)
        XCTAssertEqual(data.passes.count, 1)
        XCTAssertTrue(data.empty)
        XCTAssertEqual(transport.calls.count, 4)
        XCTAssertTrue(transport.calls.allSatisfy { $0.method == .get })
    }
}
