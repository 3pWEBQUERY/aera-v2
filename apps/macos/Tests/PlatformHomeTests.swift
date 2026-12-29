import XCTest
@testable import Ovateo

@MainActor final class PlatformHomeTests: XCTestCase {
    func testDefaultAndBounds() {
        let model = PlatformEstimate()
        XCTAssertEqual(model.gross, 150000)
        XCTAssertEqual(model.ovateo, 142500)
        XCTAssertEqual(model.other, 135000)
        XCTAssertEqual(model.annualDifference, 90000)
        XCTAssertEqual(PlatformEstimate.net(25, fee: 200), 24)
        XCTAssertEqual(PlatformEstimate(members: Int.min, price: Int.max).gross, 25000)
    }

    func testServerFeeTakesPrecedence() throws {
        let plan = try XCTUnwrap(PlatformEstimate.Plan(Record([
            "code": "standard", "monthly_price": ["amount_minor": 0, "currency": "CHF"],
            "fees": [["item_kind": "tip", "fee_bps": 0], ["item_kind": "subscription", "fee_bps": 300]]
        ])))
        let estimate = PlatformEstimate(offers: [plan])
        XCTAssertEqual(estimate.standard, 300)
        XCTAssertEqual(estimate.annualDifference, 126000)
        XCTAssertNil(PlatformEstimate.Plan(Record()))
    }

    func testFilmsAndProfiles() {
        for language in ["de", "en", "fr", "it", "es", "pt", "nl"] {
            let content = PlatformCatalog.data[language]
            XCTAssertEqual(content["steps"].array.count, content["start"]["steps"].array.count)
            let examples = content["examples"]
            XCTAssertEqual(examples["bars"].array.count, 4)
            for bar in examples["bars"].array {
                let film = examples["profiles"][bar.string]["film"]
                XCTAssertNotNil(PlatformCatalog.media(film["video"].string))
                XCTAssertNotNil(PlatformCatalog.media(film["poster"].string))
            }
        }
        XCTAssertNil(PlatformCatalog.media("/beispiele/../secret.mp4"))
        XCTAssertNil(PlatformCatalog.media("https://example.com/beispiele/test.mp4"))
    }
}
