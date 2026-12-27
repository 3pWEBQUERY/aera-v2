import SwiftUI
import XCTest
@testable import Ovateo

enum MarketFixtures {
    static let id = "07a2a312-3e13-7e25-aafb-0ffbbf36f62c"
    static let thread = "a63b623b-8493-4855-b522-32766da27784"
    static let package = "d7c011a9-6f1b-4d73-bbb3-faa8894155dc"
    static let order = "1bf97396-d1b6-4a05-b03e-f4c9c9095d62"
    static let campaign = """
    {"id":"\(id)","state":"open","revision":3,"available":45000,"budget":60000,"currency":"CHF",
     "brand":"Atelier Nord","title":"Siebdruck aus der Werkstatt","field":"art","deadline":"\(Market.day(.now.addingTimeInterval(864000)))",
     "brief":"Zeige den Weg vom ersten Entwurf bis zum fertigen Druck in deiner Werkstatt.",
     "deliverables":"Ein Video und drei Fotos","rights":"Eigene Kanäle für sechs Monate"}
    """
    static let board = "/v1/sponsoring/campaigns?sort=deadline&page=1"
    static let desk = "/v1/me/partnerships?tab=brand&page=1"
    static let detail = "/v1" + Market.detail(id)
    static let conversation = "/v1" + Market.detail(id, thread: thread)
    static let offer = """
    "package_id":"\(package)","package_title":"Werkstattvideo","amount":15000,"days":4
    """
    static let pitch = """
    {"id":"\(thread)","state":"selected","handle":"lina","name":"Lina Keller","current":true,
     "revision":9,"created":"2026-12-01T09:00:00.000Z","updated":"2026-12-02T09:00:00.000Z",
     "pitch":"Ich drucke ein Plakat in drei Farben.",\(offer),"unread":true,"noteCount":1,"lastByBrand":false,
     "notes":[{"body":"Passt euch Freitag?","from_brand":false,"date":"2026-12-02T09:00:00.000Z"}],
     "order":null,"candidates":[]}
    """
    static let brand = """
    {"row":\(campaign),"owner":true,"creator":false,"reported":false,"canApply":false,"offers":[],"proposals":[\(pitch)]}
    """
    static let partnership = brand
        .replacingOccurrences(of: #""state":"selected""#, with: #""state":"ordered""#)
        .replacingOccurrences(of: #""order":null"#, with: """
        "order":{"id":"\(order)","state":"accepted","due":null},
        "placement":{"eligible":true,"options":[],"linked":{"id":"\(id)","title":"Farben auf Leinen","live":true,
        "ended":false,"version":4,"approved":"2026-12-02T09:00:00.000Z","proposed":"2026-12-01T09:00:00.000Z",
        "totals":{"completed":18,"saved":25,"votes":91,"goal":30}}}
        """)
    static let creator = """
    {"row":\(campaign),"owner":false,"creator":true,"reported":false,"canApply":true,"offers":[{\(offer)}],"proposals":[]}
    """
    static let workspace = """
    {"staff":true,"creator":true,"items":[{"row":\(campaign),"state":"open","updated":"2026-12-01T09:00:00Z","unread":true}],
     "reports":[{"row":\(campaign),"reasons":["Unklare Rechte"]}],"more":true}
    """
    static let product = """
    {"id":"\(package)","title":"Werkstattvideo","kind":"video","status":"published","description":null,"delivery_days":4,
     "prices":[{"currency":"CHF","amount_minor":15000}],"fields":[{"id":"date","type":"short","required":true,"label":"Termin"}]}
    """
    static let kit = """
    {"name":"Lina Keller","handle":"lina","pitch":"Druck und Design aus Basel","channels":[],"fields":["art"],
     "stats":{"followers":290,"posts":28,"episodes":3},"packages":[\(product)]}
    """
    static let setup = """
    {"revision":7,"pitch":"Druck und Design aus Basel","show_stats":true,"show_channels":false,
    "package_ids":["\(package)"],"listed":true,"challenge_goal":55}
    """
    static let studio = """
    {"handle":"lina","setup":\(setup),"available":[\(product)],"posts":[{"id":"\(id)","title":"Ein Motiv, drei Farben","sponsor_name":null}],
     "jobs":[{"id":"\(order)","title":"Werkstattvideo","status":"open","created_at":"2026-12-01T09:00:00Z"}],"online":true,"inbox":true}
    """
    static let catalog = """
    {"items":[{"id":"\(package)","title":"Werkstattvideo","name":"Lina Keller","handle":"lina","currency":"CHF","amount_minor":15000,
    "description":"Ein eigenes Video zu deiner Marke","delivery_days":4,"fields":["art"]}],"more":false}
    """
    @MainActor static func setup(_ transport: TestTransport) {
        transport.responses[board] = "{\"items\":[\(campaign)],\"more\":true}"
        transport.responses[detail] = creator
        transport.responses[conversation] = brand
        transport.responses[desk] = workspace
        transport.responses["/v1/sponsoring/packages?currency=CHF&order=price&page=1"] = catalog
        transport.responses["/v1/sponsoring/kit?handle=lina"] = kit
        transport.responses["/v1/creators/lina"] = "{\"creator\":\(TestTransport.creator),\"request_offers\":[\(product)]}"
        transport.responses["/v1/ecosystem/studio"] = studio
        transport.responses["/v1/request-types"] = "{\"items\":[\(product)]}"
        transport.responses["/v1/me/partnerships/activity"] = #"{"brand":true,"creator":false}"#
        transport.responses["/v1/sponsoring/manage"] = "{\"id\":\"\(id)\"}"
    }
}

@MainActor final class MarketTests: XCTestCase {
    typealias F = MarketFixtures
    private let transport = TestTransport()
    private func decode<T: Decodable>(_ type: T.Type, _ json: String) throws -> T {
        try Record(data: Data(json.utf8)).decode(type)
    }
    func testPartnerPlacementUsesBothVersionsAndOmitsVersionOnRemoval() throws {
        let response = try decode(MarketDetail.self, F.partnership)
        let proposal = try XCTUnwrap(response.proposals.first)
        let episode = try XCTUnwrap(proposal.placement?.linked)
        XCTAssertEqual(episode.totals?.completed, 18)
        XCTAssertEqual(episode.totals?.goal, 30)
        XCTAssertEqual(episode.totals?.votes, 91)
        for action in [MarketAction.Credit.suggestEpisode, .approveEpisode, .removeEpisode] {
            let body = try MarketAction.credit(action, response.row.id, proposal, episode).payload()
            XCTAssertEqual(body["action"] as? String, action.rawValue)
            XCTAssertEqual(body["proposal"] as? String, proposal.id)
            XCTAssertEqual(body["episode"] as? String, episode.id)
            XCTAssertEqual(body["revision"] as? Int, 9)
            XCTAssertEqual(body["version"] as? Int, action == .removeEpisode ? nil : 4)
            XCTAssertEqual(body.count, action == .removeEpisode ? 5 : 6)
        }
        let old = try decode(MarketDetail.self, F.brand)
        XCTAssertNil(old.proposals.first?.placement)
    }

    func testMoneyFiltersAndDates() throws {
        for raw in ["-1", "0", "1.999", "1.0x", "1e2", "1000000", "", "1,"] {
            XCTAssertNil(Market.minor(raw), raw)
        }
        for n in [1, 7, 10, 99, 100, 42003, 99_999_999] { XCTAssertEqual(Market.minor(Market.input(n)), n) }
        XCTAssertEqual(Market.minor(" 45,8 "), 4580)
        var filter = MarketFilter(text: "A+B & C", field: "art", limit: "55,25")
        XCTAssertFalse(filter.valid)
        filter.currency = "CHF"
        XCTAssertTrue(filter.valid)
        XCTAssertEqual(filter.path(packages: false), "/sponsoring/campaigns?q=A%2BB%20%26%20C&field=art&currency=CHF&minimum=5525&sort=deadline")
        filter = .packages
        filter.days = 6
        filter.limit = "100"
        XCTAssertEqual(filter.path(packages: true), "/sponsoring/packages?currency=CHF&max_minor=10000&order=price&days=6")
        filter.text = String(repeating: "🌿", count: 41)
        XCTAssertFalse(filter.valid)
        let now = try XCTUnwrap("2028-02-29T23:59:59Z".apiDate)
        XCTAssertEqual(Market.day(Market.dates(now: now).lowerBound), "2028-02-29")
        XCTAssertEqual(Market.day(Market.dates(now: now).upperBound), "2029-03-01")
    }
    func testCampaignActionsRespectStrictBodies() async throws {
        F.setup(transport)
        let api = API(transport)
        let page: MarketPage<BrandCampaign> = try await api.get(MarketFilter().path(packages: false) + "&page=1")
        XCTAssertTrue(page.more)
        let campaign = try XCTUnwrap(page.items.first)
        XCTAssertTrue(campaign.listing.valid)
        var draft = campaign.listing
        draft.title = "ab\ncd"
        XCTAssertFalse(draft.valid)
        draft = campaign.listing
        draft.deadline = Market.day(.now.addingTimeInterval(-86400))
        XCTAssertFalse(draft.valid)
        try await api.manage(.save(campaign.listing, prior: nil))
        let posted = try Record(data: XCTUnwrap(transport.calls.last?.body))
        XCTAssertEqual(Set(posted.object.keys), ["action","prior","data"])
        XCTAssertTrue(posted["prior"].raw is NSNull)
        XCTAssertEqual(posted["data"]["budget"].number, 60000)
        XCTAssertNil(posted["data"].object["id"])
        let edit = try Record(MarketAction.save(campaign.listing, prior: campaign).payload())
        XCTAssertEqual(edit["prior"]["revision"].number, 3)
        for action: MarketAction.Campaign in [.publish, .close, .delete, .archive, .clear, .hide] {
            let body = try Record(MarketAction.campaign(action, campaign).payload())
            XCTAssertEqual(body["action"].string, action.rawValue)
            XCTAssertEqual(body["authorized"].exists, action == .publish)
            XCTAssertEqual(body["revision"].number, 3)
        }
        let detail: MarketDetail = try await api.get(Market.detail(F.id))
        let offer = try XCTUnwrap(detail.offers.first)
        try await api.manage(.apply(F.id, offer, " Ein Video aus meiner Werkstatt. "))
        let body = try Record(data: XCTUnwrap(transport.calls.last?.body))
        XCTAssertEqual(body["package_id"].string, F.package)
        XCTAssertEqual(body["package_title"].string, offer.packageTitle)
        XCTAssertEqual(body["pitch"].string, "Ein Video aus meiner Werkstatt.")
        XCTAssertEqual(body["amount"].number, 15000)
        XCTAssertEqual(body["days"].number, 4)
        XCTAssertNil(body.object["revision"])
    }
    func testProposalAndOrderLifecycle() async throws {
        F.setup(transport)
        let api = API(transport)
        let detail: MarketDetail = try await api.get(Market.detail(F.id, thread: F.thread))
        let proposal = try XCTUnwrap(detail.proposals.first)
        XCTAssertTrue(detail.archiveBlocked)
        XCTAssertTrue(proposal.discussion)
        XCTAssertFalse(proposal.pending)
        XCTAssertEqual(proposal.notes.first?.fromBrand, false)
        XCTAssertEqual(proposal.noteCount, 1)
        for action: MarketAction.Decision in [.shortlist, .select, .decline, .withdraw, .read] {
            let body = try Record(MarketAction.decide(action, F.id, proposal).payload())
            XCTAssertEqual(body["revision"].number, 9)
            XCTAssertEqual(body["proposal"].string, F.thread)
            XCTAssertEqual(body["action"].string, action.rawValue)
        }
        let note = try Record(MarketAction.note(F.id, proposal, " Montag ").payload())
        XCTAssertEqual(note["body"].string, "Montag")
        let link = try Record(MarketAction.link(F.id, proposal, F.order).payload())
        XCTAssertEqual(link["request"].string, F.order)
        let shortlist = F.pitch.replacingOccurrences(of: "selected", with: "shortlisted")
        XCTAssertTrue(try decode(BrandProposal.self, shortlist).canSelect(detail.row))
        XCTAssertFalse(try decode(BrandProposal.self, shortlist.replacingOccurrences(of: "15000", with: "45001")).canSelect(detail.row))
        XCTAssertFalse(try decode(BrandProposal.self, shortlist.replacingOccurrences(of: "true", with: "false")).canSelect(detail.row))
        let finished = F.brand.replacingOccurrences(of: "selected", with: "ordered")
            .replacingOccurrences(of: "\"order\":null", with: "\"order\":{\"id\":\"\(F.order)\",\"state\":\"delivered\",\"due\":null}")
        XCTAssertFalse(try decode(MarketDetail.self, finished).archiveBlocked)
        let desk: PartnershipWorkspace = try await api.get("/me/partnerships?tab=brand&page=1")
        XCTAssertTrue(desk.staff)
        XCTAssertEqual(desk.reports.first?.reasons.first, "Unklare Rechte")
    }
    func testBookingRejectsMismatchesAndExistingOrders() async throws {
        F.setup(transport)
        let api = API(transport)
        let detail = try decode(MarketDetail.self, F.brand)
        let booking = MarketBooking(row: detail.row, proposal: try XCTUnwrap(detail.proposals.first))
        try await booking.recheck(api, creator: "c")
        XCTAssertNoThrow(try booking.checkTotal(Record(["total":["currency":"CHF","amount_minor":15000] as [String:Any]])))
        XCTAssertThrowsError(try booking.checkTotal(Record(["total":["currency":"CHF","amount_minor":14500] as [String:Any]])))
        XCTAssertThrowsError(try booking.checkTotal(Record(["total":["currency":"USD","amount_minor":15000] as [String:Any]])))
        let item = try XCTUnwrap(transport.responses["/v1/creators/lina"])
        for changed in ["15000", "Werkstattvideo", "lina", F.package] {
            let source = item.replacingOccurrences(of: changed, with: "555")
            XCTAssertThrowsError(try booking.match(Record(data: Data(source.utf8))))
        }
        transport.responses[F.conversation] = F.brand.replacingOccurrences(of: "\"candidates\":[]", with:
            "\"candidates\":[{\"id\":\"\(F.order)\",\"date\":\"2026-12-11T00:00:00Z\",\"state\":\"open\"}]")
        do {
            try await booking.recheck(api, creator: "c")
            XCTFail("Ein bereits bezahlter Auftrag liegt vor")
        } catch { XCTAssertEqual(error as? APIError, .service(409, "revision_changed")) }
        XCTAssertTrue(transport.calls.allSatisfy { $0.method == .get })
    }

    func testKitAndPackageEditingPreserveExistingSettings() throws {
        let studio = try decode(KitStudioData.self, F.studio)
        var settings = studio.setup
        settings.showChannels = true
        let body = try Record(data: settings.data())
        XCTAssertEqual(body["challenge_goal"].number, 55)
        XCTAssertEqual(body["revision"].number, 7)
        XCTAssertTrue(body["show_channels"].bool)
        XCTAssertEqual(body["package_ids"].array.map(\.string), [F.package])
        XCTAssertEqual(body.object.count, 7)
        let kit = try decode(PublishedKit.self, F.kit)
        XCTAssertEqual(kit.stats?.followers, 290)
        XCTAssertEqual(kit.packages.first?.prices.first?.amountMinor, 15000)
        var draft = try RequestPackageDraft(decode(RequestPackage.self, F.product))
        draft.prices["EUR"] = "123,45"
        let updated = try Record(draft.payload())
        XCTAssertEqual(updated["prices"].array.map { $0["amount_minor"].number }, [15000, 12345])
        XCTAssertEqual(updated["fields"].array.first?.id, "date")
        XCTAssertEqual(updated["delivery_days"].number, 4)
        XCTAssertTrue(updated["published"].bool)
        draft.prices["USD"] = "0,99"
        XCTAssertThrowsError(try draft.payload())
        draft.prices = [:]
        XCTAssertFalse(draft.valid)
        draft.published = false
        XCTAssertTrue(draft.valid)
        draft.fields.append(.init())
        XCTAssertFalse(draft.valid)
    }

    func testPlanCurrencyIsolationAndLogout() async throws {
        let session = transport.makeSession()
        await session.verify()
        func item(_ n: Int, _ currency: String) -> CatalogPackage {
            CatalogPackage(id: String(n), currency: currency, handle: "lina", name: "Lina", title: "Video",
                           amountMinor: 15000, deliveryDays: 4, description: nil, fields: [])
        }
        session.packagePlan.add(item(1, "CHF"))
        session.packagePlan.add(item(1, "EUR"))
        session.packagePlan.add(item(2, "CHF"))
        XCTAssertEqual(session.packagePlan.query, "1:EUR,2:CHF")
        XCTAssertEqual(session.packagePlan.totals.map(\.amountMinor), [15000,15000])
        XCTAssertEqual(session.packagePlan.share.host, "sponsoring.ovateo.com")
        XCTAssertEqual(session.packagePlan.share.path, "/plan")
        for n in 3...10 { session.packagePlan.add(item(n, "CHF")) }
        XCTAssertEqual(session.packagePlan.entries.count, 8)
        XCTAssertEqual(session.packagePlan.totals.map(\.amountMinor), [105000,15000])
        await transport.erase()
        await session.verify()
        XCTAssertTrue(session.packagePlan.entries.isEmpty)
    }

    func testNoCampaignsAndFilterRaces() async throws {
        let loader = MarketLoader<MarketPage<BrandCampaign>>()
        let api = API(transport)
        transport.responses["/v1/sponsoring/campaigns?sort=new&page=1"] = #"{"items":[],"more":false}"#
        let previous = Task { await loader.fetch("/sponsoring/campaigns?q=alt", api: api, debounce: true) }
        for _ in 0..<50 where !loader.loading { await Task.yield() }
        XCTAssertTrue(loader.loading)
        await loader.fetch("/sponsoring/campaigns?sort=new&page=1", api: api)
        await previous.value
        XCTAssertNil(loader.errorText)
        XCTAssertEqual(loader.value?.items.count, 0)
        XCTAssertEqual(loader.value?.more, false)
        XCTAssertEqual(transport.calls.map(\.path), ["/v1/sponsoring/campaigns?sort=new&page=1"])
        XCTAssertFalse(loader.loading)
    }

    func testStaleRevisionAndOrderReservationAreNotRetried() async throws {
        let detail = try decode(MarketDetail.self, F.brand)
        let proposal = try XCTUnwrap(detail.proposals.first)
        let api = API(transport)
        transport.failures["/v1/sponsoring/manage"] = .service(409, "revision_changed")
        do {
            try await api.manage(.link(detail.row.id, proposal, F.order))
            XCTFail("Eine abgelehnte Zuordnung darf nicht als Erfolg gelten")
        } catch {
            XCTAssertEqual(error as? APIError, .service(409, "revision_changed"))
        }
        XCTAssertEqual(transport.calls.count, 1)
        let body = try Record(data: XCTUnwrap(transport.calls.first?.body))
        XCTAssertEqual(Set(body.object.keys), ["campaign","request","proposal","action","revision"])
        XCTAssertEqual(body["revision"].number, proposal.revision)
        XCTAssertEqual(body["request"].string, F.order)
    }

    func testOnlyKnownPublicPortalLinksAreImported() throws {
        let source = "https://sponsoring.ovateo.com"
        let id = F.id
        XCTAssertEqual(Routes.marketLink(source + "/kampagnen?id=" + id), Routes.url("/kooperationen?kampagne=" + id))
        XCTAssertEqual(Routes.marketLink(source + "/kit/lina"), Routes.url("/kooperationen?kit=lina"))
        XCTAssertEqual(Routes.marketLink(source + "/plan?plan=" + id + ":CHF"), Routes.url("/kooperationen?plan=" + id + ":CHF"))
        XCTAssertNil(Routes.marketLink("https://sponsoring.ovateo.com.invalid/kit/lina"))
        XCTAssertNil(Routes.marketLink("https://user@sponsoring.ovateo.com/kit/lina"))
        XCTAssertNil(Routes.marketLink(source + "/kampagnen?id=bad"))
        XCTAssertNil(Routes.marketLink(source + "/kampagnen?id=" + id + "&redirect=evil"))
        XCTAssertNil(Routes.marketLink(source + "/plan?plan=" + id + ":EUR," + id + ":CHF"))
        XCTAssertNil(Routes.marketLink(source + "/plan?plan=" + id + ":BTC"))
        XCTAssertNil(Routes.marketLink(source + "/plan?plan=" + id + ":CHF,"))
        XCTAssertNil(Routes.marketLink(source + "/kit/../../konto"))
        XCTAssertNil(Routes.marketLink(source + "/kit/a%2Fb"))
        XCTAssertFalse(PackagePlan.validQuery((1...9).map { _ in UUID().uuidString + ":USD" }.joined(separator: ",")))
    }

    func testWorkspaceRefreshAndAccessLoss() async throws {
        F.setup(transport)
        let session = transport.makeSession()
        let community = Community(api: session.api, shelf: session.shelf)
        await community.refreshBadges()
        XCTAssertTrue(community.partnerships.brand)
        XCTAssertFalse(community.partnerships.creator)
        let loader = MarketLoader<MarketDetail>()
        await loader.fetch(Market.detail(F.id, thread: F.thread), api: session.api)
        XCTAssertEqual(loader.value?.proposals.first?.notes.count, 1)
        transport.failures[F.conversation] = .service(403, nil)
        await loader.fetch(Market.detail(F.id, thread: F.thread), api: session.api)
        XCTAssertNil(loader.value)
        XCTAssertNotNil(loader.errorText)
        await loader.fetch(Market.detail(F.id), api: session.api)
        XCTAssertNil(loader.errorText)
        XCTAssertTrue(loader.value?.canApply == true)
        let link = try XCTUnwrap(Routes.memberLink("https://ovateo.com/kooperationen?kampagne=" + F.id))
        XCTAssertEqual(link.path, "/kooperationen")
        XCTAssertTrue(Routes.sponsoringPortal(Market.share(F.id)))
        XCTAssertNil(Routes.memberLink(Market.share(F.id).absoluteString))
        XCTAssertThrowsError(try OvateoTransport.makeRequest(Market.share(F.id).absoluteString, method: .get, body: nil, cookies: []))
    }
}

@MainActor final class MarketRenderingTests: XCTestCase {
    func testMarketplaceScreens() async throws {
        typealias F = MarketFixtures
        let transport = TestTransport()
        F.setup(transport)
        let session = transport.makeSession()
        await session.verify()
        let community = Community(api: session.api, shelf: session.shelf)
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let previous = scene.windows.first(where: \.isKeyWindow)
        let window = UIWindow(windowScene: scene)
        defer { window.isHidden = true; previous?.makeKeyAndVisible() }
        let cases: [(String, AnyView, String)] = [
            ("Marktplatz", AnyView(BrandMarketView()), F.board),
            ("Kampagnen", AnyView(PartnershipDesk(tab: "brand")), F.desk),
            ("Bewerben", AnyView(CampaignView(id: F.id)), F.detail),
            ("Auswahl", AnyView(ProposalView(id: F.id, thread: F.thread)), F.conversation),
            ("Folgenbericht", AnyView(ProposalView(id: F.id, thread: F.thread)), F.conversation),
            ("Media-Kit", AnyView(PublicMediaKit(handle: "lina")), "/v1/sponsoring/kit?handle=lina"),
            ("Sponsoring-Studio", AnyView(SponsoringStudio()), "/v1/ecosystem/studio"),
            ("Paketkatalog", AnyView(PackageCatalog()), "/v1/sponsoring/packages?currency=CHF&order=price&page=1"),
            ("Meine Pakete", AnyView(RequestPackages()), "/v1/request-types"),
            ("Grosse Schrift", AnyView(BrandMarketView().dynamicTypeSize(.accessibility1)), F.board),
            ("Leerer Marktplatz", AnyView(BrandMarketView()), F.board)
        ]
        for (index, item) in cases.enumerated() {
            if item.0 == "Folgenbericht" {
                transport.responses[F.conversation] = F.partnership
            }
            if item.0 == "Leerer Marktplatz" {
                transport.responses[F.board] = #"{"items":[],"more":false}"#
            }
            let start = transport.calls.count
            let host = UIHostingController(rootView: NavigationStack { item.1 }
                .memberSurface().environment(session).environment(community).tint(.ovateo))
            window.rootViewController = host
            window.overrideUserInterfaceStyle = index.isMultiple(of: 2) ? .light : .dark
            window.makeKeyAndVisible()
            host.view.layoutIfNeeded()
            try await Task.sleep(for: .milliseconds(480))
            let calls = transport.calls.dropFirst(start)
            XCTAssertEqual(calls.filter { $0.path == item.2 }.count, 1, item.0)
            XCTAssertTrue(calls.allSatisfy { $0.method == .get }, item.0)
            let image = UIGraphicsImageRenderer(bounds: window.bounds).image { _ in
                window.drawHierarchy(in: window.bounds, afterScreenUpdates: true)
            }
            let attachment = XCTAttachment(image: image)
            attachment.name = item.0
            attachment.lifetime = .keepAlways
            add(attachment)
        }
    }
}
