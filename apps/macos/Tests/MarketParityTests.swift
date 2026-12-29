import XCTest
@testable import Ovateo

@MainActor final class MarketParityTests: XCTestCase {
    private func decode<T: Decodable>(_ type: T.Type, _ text: String) throws -> T {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return try decoder.decode(type, from: Data(text.utf8))
    }

    private func detail(state: String = "ordered", bookable: Bool = true, months: Int = 3,
                        anotherOrder: Bool = true, pending: Bool = true) throws -> MarketDetail {
        let followups = anotherOrder ? """
        [{"period":2,"id":"second","state":"\(pending ? "delivering" : "delivered")","due":"2027-03-01T00:00:00Z"}]
        """ : "[]"
        let order = state == "ordered" ? #"{"id":"first","state":"delivered"}"# : "null"
        return try decode(MarketDetail.self, """
        {"row":{"id":"campaign","state":"closed","revision":5,"available":10000,"budget":50000,"currency":"CHF",
        "brand":"Studio Lago","title":"Ausflug am See","field":"podcast","deadline":"2027-01-31",
        "brief":"Die besten Wanderungen am Wasser","deliverables":"Ein Podcast","rights":"Drei Monate",
        "months":\(months),"exclusive":true,"destination":"https://example.org/hike"},
        "owner":true,"paid":10000,"results":{"episodes":1,"impressions":600,"clicks":21},
        "creator":false,"reported":false,"canApply":false,"offers":[],"proposals":[
        {"id":"pitch","name":"Ada","handle":"ada","state":"\(state)","current":true,"unread":false,
        "created":"","updated":"","revision":4,"pitch":"Porträt beim Wandern","package_id":"package",
        "package_title":"Podcast","amount":5000,"days":7,"noteCount":0,"notes":[],"candidates":[],
        "order":\(order),"followups":\(followups),"bookable":\(bookable),"next_period":"2027-03-31T14:00:00Z"}]}
        """)
    }

    func testGroupedAmountsAndUnambiguousDecimals() {
        for text in ["1’500.50", "1'500,5", "1 500.50", "1\u{a0}500,50", "1\u{202f}500,5"] {
            XCTAssertEqual(Market.sponsorMinor(text), 150050, text)
        }
        for text in ["1.500", "1 50", "1’500.500", "1,500", "1'000'000", "0.00", "12a000"] {
            XCTAssertNil(Market.sponsorMinor(text), text)
        }
        let filter = MarketFilter(currency: "EUR", limit: "95’000")
        XCTAssertTrue(filter.valid)
        XCTAssertTrue(filter.path(packages: true).contains("max_minor=9500000"))
        XCTAssertTrue(filter.path(packages: false).contains("minimum=9500000"))
    }

    func testExtendedCampaignPayloadAndExplicitConsent() throws {
        var listing = try detail().row.listing
        listing.deadline = Market.day(.now)
        XCTAssertTrue(listing.valid)
        XCTAssertTrue(listing.requiresTerms)
        let body = try MarketAction.save(listing, prior: nil).payload()
        let data = try XCTUnwrap(body["data"] as? [String: Any])
        XCTAssertEqual(data["months"] as? Int, 3)
        XCTAssertEqual(data["exclusive"] as? Bool, true)
        XCTAssertEqual(data["destination"] as? String, "https://example.org/hike")
        let offer = PitchOffer(packageId: "test", packageTitle: "Podcast", days: 5, amount: 5000)
        XCTAssertNil(try MarketAction.apply("id", offer, "Idea").payload()["accept_terms"])
        XCTAssertEqual(try MarketAction.apply("id", offer, "Idea", accepted: true).payload()["accept_terms"] as? Bool, true)
        for url in ["http://example.org", "https://id:pass@example.org", "https://", "https://example.org/a b",
                    "https://example.org/" + String(repeating: "a", count: 500)] {
            listing.destination = url
            XCTAssertFalse(listing.valid, url)
        }
        listing.destination = nil
        listing.months = 13
        XCTAssertFalse(listing.valid)
        listing.months = nil
        listing.exclusive = nil
        XCTAssertFalse(listing.requiresTerms)
        XCTAssertTrue(listing.valid)
    }

    func testBookingIsBoundToServerPeriodAndArchiveIncludesFollowups() throws {
        let current = try detail()
        let proposal = try XCTUnwrap(current.proposals.first)
        XCTAssertTrue(current.archiveBlocked)
        XCTAssertEqual(current.orders.map(\.id), ["first", "second"])
        XCTAssertEqual(current.orders.last?.period, 2)
        XCTAssertEqual(proposal.nextPeriod, "2027-03-31T14:00:00Z")
        let booking = MarketBooking(row: current.row, proposal: proposal)
        XCTAssertEqual(booking.period, 3)
        XCTAssertTrue(booking.matchesPeriod(current))
        XCTAssertFalse(booking.matchesPeriod(try detail(anotherOrder: false)))
        XCTAssertFalse(booking.matchesPeriod(try detail(bookable: false)))
        XCTAssertFalse(booking.matchesPeriod(try detail(months: 2)))
        XCTAssertFalse(try detail(pending: false).archiveBlocked)
        XCTAssertEqual(current.results?.impressions, 600)
        XCTAssertEqual(current.results?.clicks, 21)
        XCTAssertEqual(current.paid, 10_000)
    }

    func testSelectionReservesAllMonthsAndCheckoutChargesOnlyOne() throws {
        let tooMuch = try detail(state: "submitted", anotherOrder: false)
        let fits = try detail(state: "shortlisted", months: 2, anotherOrder: false)
        XCTAssertFalse(try XCTUnwrap(tooMuch.proposals.first).canSelect(tooMuch.row))
        XCTAssertTrue(try XCTUnwrap(fits.proposals.first).canSelect(fits.row))
        let selected = try detail(state: "selected", months: 2, anotherOrder: false)
        let booking = MarketBooking(row: selected.row, proposal: try XCTUnwrap(selected.proposals.first))
        XCTAssertTrue(booking.matchesPeriod(selected))
        XCTAssertEqual(booking.amount, 5_000)
        XCTAssertEqual(booking.period, 1)
    }

    func testOptionalReachAndEpisodeMetrics() throws {
        var setup = try decode(KitSettings.self, """
        {"revision":1,"listed":true,"pitch":"Studio","show_stats":false,"show_channels":false,
         "package_ids":[],"challenge_goal":0}
        """)
        XCTAssertNil(setup.showAudience)
        setup.showAudience = true
        let data = try XCTUnwrap(JSONSerialization.jsonObject(with: setup.data()) as? [String: Any])
        XCTAssertEqual(data["show_audience"] as? Bool, true)
        let kit = try decode(PublishedKit.self, """
        {"name":"Studio","handle":"studio","pitch":"Podcast","fields":[],"channels":[],"packages":[],
         "audience":{"from":"2026-12-01","to":"2026-12-30","visits":36,"members":15}}
        """)
        XCTAssertNil(kit.stats)
        XCTAssertEqual(kit.audience?.members, 15)
        XCTAssertEqual(kit.audience?.visits, 36)
        let numbers = try decode(EpisodePlacement.Totals.self, #"{"impressions":81,"active":5,"clicks":6}"#)
        XCTAssertEqual(numbers.costPerClick(amount: 1000), 167)
        XCTAssertNil(try decode(EpisodePlacement.Totals.self, #"{"clicks":0}"#).costPerClick(amount: 5000))
    }

    private func item(_ handle: String, _ title: String, _ amount: Int, _ currency: String = "EUR") -> CatalogPackage {
        CatalogPackage(id: UUID().uuidString, currency: currency, handle: handle, name: handle, title: title,
                       amountMinor: amount, deliveryDays: 7, description: "Familien", fields: ["podcast"])
    }

    func testBriefQueriesSendNoDraftOrKeywordsAndRankingIsLocal() {
        var draft = SponsorBrief()
        draft.values = ["Secret Brand", "Wanderung Alps", "Familien", "Wanderung", "Heute", "1 500 eur", "Private"]
        draft.field = "podcast"
        XCTAssertTrue(draft.canImport)
        XCTAssertEqual(draft.campaign.brief, "Wanderung Alps\n\nFamilien")
        XCTAssertEqual(draft.campaign.deliverables, "Wanderung\n\nHeute")
        XCTAssertEqual(draft.matchPath, "/sponsoring/packages?currency=EUR&field=podcast&max_minor=150000")
        let matches = draft.ranked([item("lea", "Film", 1), item("max", "Alps", 120), item("lea", "Alps Wanderung", 800),
                                    item("ada", "Alps", 100), item("tom", "Foto", 10)])
        XCTAssertEqual(matches.map { $0.item.handle }, ["lea", "ada", "max"])
        XCTAssertEqual(matches.first?.terms, ["wanderung", "alps", "familien"])
        draft.values[5] = "1.500"
        XCTAssertFalse(draft.canImport)
        draft.values[5] = "CHF 100"
        XCTAssertEqual(draft.campaign.budget, 10000)
        draft.values[4] = String(repeating: "x", count: 650)
        XCTAssertTrue(draft.tooLong)
    }

    func testBudgetRoundsDownPerCurrencyAndNeverSharesPrivateLimits() throws {
        var plan = PackagePlan()
        plan.add(item("ada", "Podcast", 2000))
        plan.add(item("tom", "Foto", 5000, "CHF"))
        var budget = SponsorBudget(currency: "EUR", limits: ["CHF": "40", "EUR": "100"], parts: 3)
        XCTAssertEqual(budget.allowance(plan), 2666)
        XCTAssertEqual(budget.cost(plan), 2000)
        budget.currency = "CHF"
        XCTAssertEqual(budget.allowance(plan), 0)
        XCTAssertEqual(budget.cost(plan), 5000)
        budget.parts = 0
        XCTAssertFalse(budget.valid)
        plan.budget = budget
        XCTAssertEqual(plan.share.query?.components(separatedBy: "&").count, 1)
        XCTAssertTrue(PackagePlan.validQuery(plan.query))
        XCTAssertEqual(SponsorLink(Routes.sponsoring.appending(path: "plan"))?.area, .plan(""))
        XCTAssertEqual(SponsorFavourite.handles("ada,@bad,ada,..,lea"), ["ada", "lea"])
    }
}
