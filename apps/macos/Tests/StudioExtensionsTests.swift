import XCTest
@testable import Ovateo

@MainActor final class StudioExtensionsTests: XCTestCase {
    func testAreaAndEmbed() throws {
        XCTAssertEqual(StudioExtensionArea(StudioPageQuery("/studio/erweiterungen?bereich=api")), .api)
        XCTAssertEqual(StudioExtensionArea(StudioPageQuery("/studio/erweiterungen?bereich=sponsoring")), .sponsoring)
        XCTAssertEqual(StudioExtensionArea(StudioPageQuery("/studio/erweiterungen?bereich=other")), .community)
        XCTAssertNil(StudioSponsoringLinks.embed(handle: "x\" onload", language: "de"))
        let embed = try XCTUnwrap(StudioSponsoringLinks.embed(handle: "atelier", language: "fr"))
        XCTAssertTrue(embed.contains("https://sponsoring.ovateo.com/einbetten/atelier?lang=en"))
        XCTAssertTrue(embed.contains("no-referrer"))
    }

    func testGoalPreservesMediaKitAndRevision() async throws {
        let setup = Record(["revision": 5, "listed": true, "pitch": "Atelier", "show_stats": true,
                            "show_channels": true, "show_audience": false, "package_ids": [TestTransport.id],
                            "challenge_goal": 3] as [String: Any])
        let model = ExtensionGoal(setup: setup)
        XCTAssertThrowsError(try model.body("-1"))
        XCTAssertThrowsError(try model.body("1000001"))
        let transport = TestTransport()
        transport.responses["/v1/ecosystem/setup"] = #"{"revision":6}"#
        let revision = try await model.save("0", api: API(transport))
        XCTAssertEqual(revision, 6)
        let call = try XCTUnwrap(transport.calls.first)
        XCTAssertEqual(call.method, .put)
        let body = try Record(data: XCTUnwrap(call.body))
        XCTAssertEqual(body["revision"].number, 5)
        XCTAssertEqual(body["challenge_goal"].number, 0)
        XCTAssertEqual(body["package_ids"].array.first?.string, TestTransport.id)
        XCTAssertEqual(body["pitch"].string, "Atelier")
        XCTAssertTrue(body["listed"].bool)
    }

    func testIsolatedDeveloperKeyLifecycle() async throws {
        let transport = TestTransport()
        let api = API(transport)
        let old = TestTransport.id
        let new = UUID().uuidString
        let token = "ov_ext_" + String(repeating: "x", count: 43)
        transport.responses["/v1/extensions/create"] = "{\"id\":\"\(old)\",\"token\":\"\(token)\"}"
        transport.responses["/v1/extensions/rotate"] = "{\"id\":\"\(new)\",\"token\":\"\(token)\"}"
        transport.responses["/v1/extensions/revoke"] = #"{"removed":true}"#
        var draft = ExtensionAccessDraft(name: " Test ", selected: ["activity", "profile"])
        XCTAssertThrowsError(try draft.body(existing: 12))
        let first = try await draft.create(existing: 0, api: api)
        XCTAssertEqual(first.scopes, ["profile", "activity"])
        let row = Record(["id": first.id, "scopes": first.scopes] as [String: Any])
        let rotated = try await ExtensionAccessDraft.rotate(row, api: api)
        XCTAssertEqual(rotated.id, new)
        try await ExtensionAccessDraft.revoke(Record(["id": new]), api: api)
        let sent = try transport.calls.map { try Record(data: XCTUnwrap($0.body)) }
        XCTAssertEqual(sent.map { $0["id"].string }, ["", old, new])
        XCTAssertFalse(sent.contains { $0["token"].exists })
        draft.selected = ["admin"]
        XCTAssertThrowsError(try draft.body(existing: 1))
    }

    func testExplicitTextImportAndBrowserReference() throws {
        let web = "Kampagnenbriefing\r\n\r\nMarke oder Produkt\r\nAtelier\r\n\r\nZiel der Kampagne\r\nErste Zeile\r\n\r\nNächster Absatz\r\n\r\nBudget mit Währung\r\nCHF 1500\r\n\r\nBranche für Vorschläge\r\nWissen"
        let draft = try SponsorBriefTransfer.read(web)
        XCTAssertEqual(draft.values[1], "Erste Zeile\n\nNächster Absatz")
        XCTAssertEqual(draft.campaign.budget, 150000)
        XCTAssertEqual(draft.field, "education")
        let english = try SponsorBriefTransfer.read("Campaign brief\n\nBrand or product\nExample\n\nBudget and currency\n480 USD")
        XCTAssertEqual(english.campaign.currency, "USD")
        XCTAssertTrue(SponsorBriefTransfer.validTicket(TestTransport.id))
        XCTAssertFalse(SponsorBriefTransfer.validTicket("x"))
        XCTAssertThrowsError(try SponsorBriefTransfer.read(TestTransport.id))
        XCTAssertThrowsError(try SponsorBriefTransfer.read("Campaign brief\n\nBrand or product\nA\n\nBrand or product\nB"))
    }

    func testRevenueTargetScopeAndNet() throws {
        var draft = CreatorShareDraft(recipient: "partner", target: TestTransport.id, percent: "12,50")
        XCTAssertEqual(try draft.body()["share_bps"] as? Int, 1250)
        draft.scope = "page"
        XCTAssertThrowsError(try draft.body())
        draft.kinds = ["tips", "posts"]
        let body = try draft.body()
        XCTAssertNil(body["post_id"])
        XCTAssertEqual(body["kinds"] as? [String], ["posts", "tips"])
        draft.percent = "90.01"
        XCTAssertThrowsError(try draft.body())
        let income = Record(["amount_minor": 700, "returned_minor": 225, "currency": "EUR"] as [String: Any])
        XCTAssertEqual(CreatorShareDraft.net(income), Market.money(475, "EUR"))
    }
}
