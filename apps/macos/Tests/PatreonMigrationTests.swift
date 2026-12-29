import XCTest

@testable import Ovateo

@MainActor final class PatreonMigrationTests: XCTestCase {
    let original = Record([
        "id": "import", "status": "needs_mapping",
        "tiers": [["id": "one", "name": "Fotos"], ["id": "two", "name": "Bonus"]],
    ])
    let own = [
        Record(["id": "abc", "name": "FOTOS", "status": "published"]),
        Record(["id": "def", "name": "Bonus", "status": "archived"]),
    ]
    func testMappingAndDiscount() throws {
        var draft = PatreonMapping(original, tiers: own)
        let payload = try Record(draft.payload(item: original, tiers: own))
        XCTAssertEqual(payload["discount_percent"].number, 20)
        XCTAssertEqual(payload["discount_months"].number, 3)
        XCTAssertEqual(payload["tier_mapping"].array.first?["tier_id"].string, "abc")
        XCTAssertTrue(try XCTUnwrap(payload["tier_mapping"].array.last)["create_tier"].bool)
        draft.choices["two"] = ""
        draft.discount = 0
        let free = try Record(draft.payload(item: original, tiers: own))
        XCTAssertFalse(free["discount_percent"].exists)
        XCTAssertFalse(free["discount_months"].exists)
        XCTAssertTrue(try XCTUnwrap(free["tier_mapping"].array.last)["tier_id"].raw is NSNull)
        XCTAssertNoThrow(try free.data())
        draft.choices["two"] = "def"
        XCTAssertThrowsError(try draft.payload(item: original, tiers: own))
        draft.choices["two"] = "abc"
        draft.discount = 51
        XCTAssertThrowsError(try draft.payload(item: original, tiers: own))
    }
    func testRecipientStateAndChecksBeforeMail() {
        let item = Record([
            "id": "import", "status": "ready", "invitable_count": 2,
            "tiers": [["id": "one", "name": "Fotos", "tier_id": "abc"]],
        ])
        let page = Record(["status": "published", "paid_offers_visible": true])
        let account = Record(["mfa_verified": true])
        var draft = PatreonMapping(item, tiers: own)
        XCTAssertNil(draft.blocker(item, tiers: own, publication: page, account: account))
        XCTAssertEqual(draft.blocker(item, tiers: [], publication: page, account: account), .tier)
        XCTAssertEqual(draft.blocker(item, tiers: own, publication: Record(), account: account), .page)
        XCTAssertEqual(
            draft.blocker(item, tiers: own, publication: Record(["status": "published"]), account: account), .payout)
        XCTAssertEqual(
            draft.blocker(item, tiers: own, publication: page, account: Record(["mfa_enabled": true])), .confirmation)
        draft.discount = 25
        XCTAssertEqual(draft.blocker(item, tiers: own, publication: page, account: account), .mapping)
        XCTAssertEqual(PatreonMapping.state(Record(["unsubscribed": true, "queued": true])), "Abgemeldet")
        XCTAssertEqual(PatreonMapping.state(Record(["joined": true, "unsubscribed": true])), "Dabei")
    }
    func testCSVGuard() {
        let csv = URL(fileURLWithPath: "/tmp/people.CSV")
        XCTAssertNoThrow(try PatreonMapping.validate(file: csv, size: 10 * 1024 * 1024))
        XCTAssertThrowsError(try PatreonMapping.validate(file: csv, size: 10 * 1024 * 1024 + 1))
        XCTAssertThrowsError(try PatreonMapping.validate(file: csv, size: 0))
        XCTAssertThrowsError(try PatreonMapping.validate(file: csv.appendingPathExtension("zip"), size: 100))
    }
}
