import XCTest
@testable import Ovateo

@MainActor final class SponsorFileTests: XCTestCase {
    private let brief = #"{"format":"ovateo-brief/1","data":{"brand":"Atelier","goal":"🥇\n\nAudience\n\nDetail","audience":"読者","timing":"April","budget":"1’500 CHF","rights":"🇨🇭","field":"podcast","deliverables":"Zwölf Gespräche"}}"#
    private let campaign = #"{"format":"ovateo-campaign/1","data":{"brand":"Atelier","title":"Zwei Folgen","field":"art","brief":"Kunst im Gespräch","deliverables":"","rights":"","budget":150025,"currency":"EUR","months":3,"exclusive":true,"deadline":"2027-04-05","destination":"https://example.org/"}}"#

    func testBrowserBriefSurvivesEditingAndReopeningWithoutParsingTranslatedLabels() throws {
        let file = try SponsorDocument.decode(Data(brief.utf8))
        guard case .brief(var draft) = file else { return XCTFail() }
        XCTAssertEqual(draft.values, ["Atelier", "🥇\n\nAudience\n\nDetail", "読者", "Zwölf Gespräche", "April", "1’500 CHF", "🇨🇭"])
        XCTAssertEqual(draft.campaign.budget, 150_000)
        XCTAssertEqual(draft.campaign.field, "podcast")
        draft.values[2] = "Künstler"
        let revised = SponsorDocument.brief(draft)
        XCTAssertEqual(try SponsorDocument.decode(revised.encoded()), revised)
    }

    func testCampaignRecoveryPreservesPrivateTermsWithoutAllowingPublicationOrIdentity() throws {
        let doc = try SponsorDocument.decode(Data(campaign.utf8))
        guard case .campaign(let item) = doc else { return XCTFail() }
        XCTAssertEqual(item.currency, "EUR")
        XCTAssertEqual(item.budget, 150_025)
        XCTAssertEqual(item.exclusive, true)
        XCTAssertEqual(item.duration, 3)
        XCTAssertEqual(item.deadline, "2027-04-05")
        XCTAssertEqual(item.destinationURL?.host, "example.org")
        XCTAssertFalse(item.valid, "A partially completed draft must not pass submission checks.")
        XCTAssertEqual(try SponsorDocument.decode(doc.encoded()), doc)
        for (key, bad) in [
            ("\"brand\":", "\"id\":\"other\",\"brand\":"), ("\"months\":3", "\"months\":13"),
            ("\"EUR\"", "\"XYZ\""), ("150025", "-1"), ("https://", "https://login:password@"),
            ("2027-04-05", "2027-02-30"), ("\"exclusive\":true", "\"exclusive\":\"true\""),
            ("ovateo-campaign/1", "ovateo-campaign/2")
        ] {
            XCTAssertThrowsError(try SponsorDocument.decode(Data(campaign.replacingOccurrences(of: key, with: bad).utf8)))
        }
    }

    func testRejectsMalformedAndOversizedFilesWithoutTruncatingUnicode() throws {
        for (key, bad) in [
            ("\"brand\":", "\"cookie\":\"other\",\"brand\":"), ("podcast", "missing"),
            ("Atelier", String(repeating: "🙂", count: 601)), ("Atelier", "at\\u0000elier"),
            ("\"Atelier\"", "true"), ("ovateo-brief/1", "ovateo-brief/2")
        ] {
            XCTAssertThrowsError(try SponsorDocument.decode(Data(brief.replacingOccurrences(of: key, with: bad).utf8)))
        }
        XCTAssertThrowsError(try SponsorDocument.decode(Data(repeating: 32, count: 64_001)))
        XCTAssertThrowsError(try SponsorDocument.brief(SponsorBrief()).encoded())
        XCTAssertThrowsError(try SponsorDocument.brief(SponsorBrief(values: ["missing fields"])).encoded())
    }

    func testLoginHandoffIsSingleUseAndExpiresWithoutReplacingUnrelatedNavigation() {
        let navigation = MacNavigation()
        let listing = MarketListing(brand: "Private Brand")
        navigation.afterLogin = SponsorCampaignHandoff.path
        SponsorCampaignHandoff.stage(listing, in: navigation)
        XCTAssertEqual(navigation.afterLogin, "/kooperationen?neu=1")
        XCTAssertEqual(SponsorCampaignHandoff.take(from: navigation), listing)
        XCTAssertNil(SponsorCampaignHandoff.take(from: navigation))
        SponsorCampaignHandoff.stage(listing, in: navigation)
        SponsorCampaignHandoff.expire(in: navigation)
        XCTAssertNil(navigation.pendingCampaign)
        XCTAssertEqual(navigation.afterLogin, "/kooperationen?tab=brand")
        navigation.afterLogin = "/profil"
        SponsorCampaignHandoff.stage(listing, in: navigation)
        SponsorCampaignHandoff.expire(in: navigation)
        XCTAssertEqual(navigation.afterLogin, "/profil")
    }

    func testLocalFileImporterRejectsUntrustedPathsAndDoesNotFollowSymlinks() async throws {
        let manager = FileManager.default
        let folder = manager.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try manager.createDirectory(at: folder, withIntermediateDirectories: false)
        defer { try? manager.removeItem(at: folder) }
        let source = folder.appendingPathComponent("sample.ovateobrief")
        let alias = folder.appendingPathComponent("copy.ovateobrief")
        let original = try SponsorDocument.decode(Data(brief.utf8))
        try original.write(to: source)
        try original.write(to: source)
        let attributes = try manager.attributesOfItem(atPath: source.path)
        XCTAssertEqual((attributes[.posixPermissions] as? NSNumber)?.intValue, 0o600)
        let loaded = try await SponsorDocument.load(source)
        XCTAssertEqual(loaded, try SponsorDocument.decode(Data(brief.utf8)))
        try manager.createSymbolicLink(at: alias, withDestinationURL: source)
        XCTAssertThrowsError(try SponsorDocument.read(alias))
        XCTAssertThrowsError(try SponsorDocument.read(XCTUnwrap(URL(string: "https://example.org/brief.ovateobrief"))))
        try Data(repeating: 32, count: 64_001).write(to: source)
        XCTAssertThrowsError(try SponsorDocument.read(source))
    }
}
