import SwiftUI
import XCTest
@testable import Ovateo

@MainActor final class StudioSubpageTests: XCTestCase {
    func testWorkspaceKeepsOnlyTheFiltersForThisPage() throws {
        func clean(_ address: String) throws -> String {
            try XCTUnwrap(MacNavigation.workspace(XCTUnwrap(Routes.url(address))))
        }
        for path in ["/studio?tage=30", "/studio/kooperationen", "/studio/aktivitaet?cursor=a%2Bb",
            "/studio/beitraege?status=scheduled&suche=A%20B%2BC", "/studio/kommentare?filter=gesperrt",
            "/studio/einnahmen?art=course&zeit=last", "/studio/links?teil=teilen&seite=shop",
            "/studio/sprachen?ziel=pt", "/studio/erweiterungen?bereich=api", "/studio/postfach?filter=paid",
            "/studio/forum/auswertung?forum=" + TestTransport.id + "&tage=365", "/studio/serien?start=1",
            "/studio/vereinsheft?book=" + TestTransport.id + "&view=photos",
            "/studio/anfragen/angebote/neu?art=sponsoring", "/seite?aufgabe=first_post",
            "/admin/uploads?stand=gesperrt&cursor=test", "/admin/support?konto=Liv"] {
            XCTAssertEqual(try clean(path + (path.contains("?") ? "&" : "?") + "private=secret"), path)
        }
        XCTAssertEqual(try clean("/studio/beitraege?suche=A+B%2BC&cursor=%0A&status=other"), "/studio/beitraege?suche=A%20B%2BC")
        XCTAssertEqual(try clean("/studio/links?teil=admin&seite=../tools"), "/studio/links")
        XCTAssertEqual(try clean("/studio/vereinsheft?book=false&at=" + TestTransport.id), "/studio/vereinsheft")
        XCTAssertEqual(try clean("/studio/mitglieder?produkt=x&monate=121&kauf=all&sinkt=1&status=bad"), "/studio/mitglieder")
        XCTAssertEqual(try clean("/studio?tage=365"), "/studio")
        XCTAssertEqual(try clean("/studio/sprachen?ziel=ru"), "/studio/sprachen")
        XCTAssertNil(MacNavigation.workspace(try XCTUnwrap(Routes.url("/studio//payments"))))
        XCTAssertNil(MacNavigation.workspace(try XCTUnwrap(URL(string: "https://evil.example/studio?tage=7"))))
    }

    func testConfiguredShortDomainIsNeverReadFromALinkParameter() {
        XCTAssertEqual(LinkStudioRoute.address("lina", slug:"kurse", shortOrigin:"https://links.example")?.absoluteString,
            "https://links.example/lina/kurse")
        XCTAssertEqual(LinkStudioRoute.address("lina", slug:"kurse", shortOrigin:"http://links.example")?.host, "lina.ovateo.com")
    }

    func testExpandedStudioRoutes() throws {
        let id = TestTransport.id
        for base in ["anfragen", "calls", "postfach", "rundnachrichten"] {
            XCTAssertNotNil(MacNavigation.studioTool("/studio/" + base))
            XCTAssertNotNil(DeskLinkTarget("/studio/" + base + "/" + id))
        }
        for base in ["anfragen/angebote","calls/angebote","calls/gruppen","forum","chat","rundnachrichten"] {
            XCTAssertTrue(try XCTUnwrap(DeskLinkTarget("/studio/" + base + "/neu")).create, base)
            XCTAssertEqual(DeskLinkTarget("/studio/" + base + "/" + id)?.id, id)
        }
        for path in ["calls/zeiten","calls/gruppen","calls/angebote","anfragen/angebote","forum/auswertung","forum/meldungen"] {
            XCTAssertNotNil(MacNavigation.studioTool("/studio/" + path), path)
        }
        XCTAssertEqual(DeskLinkTarget("/studio/calls/gruppen/" + id + "/bearbeiten")?.id,id)
        XCTAssertTrue(try XCTUnwrap(DeskLinkTarget("/studio/postfach/gruppe/" + id)).group)
        for path in ["calls/gruppen/xx/bearbeiten","calls/angebote/" + id + "/neu","postfach/gruppe/neu","rundnachrichten/abc"] {
            XCTAssertNil(DeskLinkTarget("/studio/" + path),path)
        }
        for path in ["profil","darstellung","benachrichtigungen","sicherheit","geraete","zahlungsarten","datenschutz"] {
            XCTAssertNotNil(Routes.memberLink("https://ovateo.com/konto/" + path))
        }
        for item in MemberLink.desktopSettings {
            let url = try XCTUnwrap(Routes.url(item.path))
            XCTAssertTrue(Routes.allowed(url) || MacNavigation.workspace(url) == item.path, item.path)
        }
        XCTAssertNil(Routes.memberLink("https://ovateo.com/konto/seite/falsch"))
        XCTAssertEqual(MacNavigation.workspace(try XCTUnwrap(Routes.url("/konto/seite"))),"/konto/seite")
        XCTAssertNil(MacNavigation.workspace(try XCTUnwrap(Routes.url("/konto/seite/extra"))))
    }

    func testAudienceAndSponsorPrefillDoNotWrite() throws {
        let q = StudioPageQuery("/studio/rundnachrichten/neu?status=active&monate=4&stufe=" + TestTransport.id + "&sinkt=true&kauf=any&suche=A+B")
        let path = StudioAudience.path("/members", q.memberFilter.object)
        XCTAssertEqual(path, "/members?status=active&tier_id=" + TestTransport.id + "&min_months=4&at_risk=true&purchase=any&query=A%20B")
        let de = Locale(identifier:"de")
        let item = StudioAction(title:"",operation:"post /broadcasts",path:"/broadcasts")
        let action = q.prefill(item, locale:de)
        XCTAssertTrue(action.seed["filter"]["at_risk"].bool)
        XCTAssertEqual(action.seed["filter"]["query"].string,"A B")
        let ad = StudioPageQuery("/studio/anfragen/angebote/neu?art=sponsoring")
        let draft = ad.prefill(StudioAction(title:"",operation:"post /request-types",path:"/request-types"),locale:de)
        XCTAssertEqual(draft.seed["fields"].array.map(\.id), ["brand","brief","site","timing"])
        XCTAssertEqual(draft.seed["kind"].string, "other")
        XCTAssertFalse(item.seed["filter"].exists)
    }

    func testOverviewUsesLastMembershipLevelAndSeparateRevenuePeriods() {
        let input = [3,4,7,9,8,11]
        let members = StudioSeries(values:input,days:3,snapshot:true)
        XCTAssertEqual(members.current,11)
        XCTAssertEqual(members.previous,7)
        let income = StudioSeries(values:input,days:3,snapshot:false)
        XCTAssertEqual(income.current,28)
        XCTAssertEqual(income.previous,14)
    }

    func testPeriodsAtSwissMidnightWithLeapDayAndCursorReplacement() throws {
        let now = try XCTUnwrap(ISO8601DateFormatter().date(from:"2024-02-29T23:30:00Z"))
        let zone = try XCTUnwrap(TimeZone(identifier:"Europe/Zurich"))
        let previous = StudioPageQuery.payments(kind:"booking",period:"last",zone:zone,today:now)
        XCTAssertEqual(previous,"/payments?kind=booking&from=2024-02-01&to=2024-02-29")
        XCTAssertEqual(StudioPageQuery.payments(kind:"unknown",period:"month",zone:zone,today:now),"/payments?from=2024-03-01")
        XCTAssertEqual(StudioPageQuery.payments(kind:"",period:"year",zone:zone,today:now),"/payments?from=2024-01-01")
        XCTAssertEqual(previous.studioCursor("old").studioCursor("a+b"), previous + "&cursor=a%2Bb")
        for path in ["/members","/exports","/payments","/statements","/payouts","/balance"] {
            XCTAssertTrue(DeskArea("",path,"").requiresVerification)
        }
    }

    func testActivityDestinationsRespectRoleAndNeverTakeRawLinks() {
        let row = Record(["kind":"message","conversation_id":TestTransport.id,"user_id":TestTransport.id])
        XCTAssertEqual(StudioEvent.destination(row,team:nil),"/studio/postfach/" + TestTransport.id)
        XCTAssertEqual(StudioEvent.destination(row.setting("conversation_id","../admin"),team:nil),"/studio/postfach")
        let team = Member.Team(name:"Test",roles:["editorial"],creatorId:"a")
        XCTAssertNil(StudioEvent.destination(row,team:team))
        XCTAssertEqual(StudioEvent.destination(row.setting("kind","paid_message"),team:nil),"/studio/postfach?filter=paid")
    }

    func testBookingLinkIsPublicButNeverCancelsOnOpen() throws {
        let link = try XCTUnwrap(MacPrivateLink(XCTUnwrap(Routes.url("/termin#example"))))
        let view = try link.request(.view)
        XCTAssertEqual(view.url?.path,"/v1/link-bookings/view")
        XCTAssertNil(view.url?.fragment)
        XCTAssertEqual(try link.request(.cancelAppointment).url?.path,"/v1/link-bookings/cancel")
        XCTAssertThrowsError(try link.request(.join))
        XCTAssertNil(MacPrivateLink(try XCTUnwrap(Routes.url("/termin?token=secret"))))
    }

    func testTranslationSwitchFailureRetryAndLimit() async throws {
        let api = TestTransport()
        api.responses["/v1/creators/me/translation?locale=fr"] = testTranslation
        api.responses["/v1/creators/me/translation?locale=it"] = testTranslation.replacingOccurrences(of: "\"fr\"",with:"\"it\"")
        let s = api.makeSession()
        let model = StudioTranslation()
        await model.open("fr",api:s.api)
        XCTAssertEqual(model.completed,1)
        model.edit(0,text:String(repeating:"🎵",count:3001),api:s.api)
        XCTAssertFalse(model.valid)
        await model.open("it",api:s.api)
        XCTAssertEqual(model.locale,"fr")
        model.edit(0,text:"Bonjour",api:s.api)
        model.publish(true,api:s.api)
        api.failures["/v1/creators/me/translation"] = .unexpected
        await model.open("it",api:s.api)
        XCTAssertEqual(model.entries.first?.text,"Bonjour")
        XCTAssertTrue(model.modified)
        XCTAssertNotNil(model.issue)
        api.failures = [:]
        await model.open("it",api:s.api)
        XCTAssertEqual(model.locale,"it")
        XCTAssertFalse(model.modified)
        let request = try XCTUnwrap(api.calls.last { $0.method == .put })
        let body = try Record(data:XCTUnwrap(request.body))
        XCTAssertEqual(body["locale"].string,"fr")
        XCTAssertTrue(body["is_published"].bool)
        XCTAssertEqual(body["texts"].array.first?["text"].string,"Bonjour")
        XCTAssertFalse(body["texts"].array.first?["group"].exists ?? true)
    }
}

private let testTranslation = #"{"page_locale":"de","locale":"fr","is_published":false,"texts":[{"group":"profile","source":"Willkommen in meinem Atelier","text":null},{"group":"home","source":"Aktuelle Arbeiten","text":"Œuvres récentes"},{"group":"products","source":"Siebdruck auf Papier","text":null}]}"#

extension ProfilePresentationTests {
    func testStudioSubpageWindows() async throws {
        let api = TestTransport()
        api.responses["/v1/me"] = #"{"id":"alice","email":"liv@example.test","display_name":"Liv Meier","mfa_required":false,"mfa_verified":true,"creator_id":"mine","time_zone":"Europe/Zurich"}"#
        api.responses["/v1/creators/me"] = TestTransport.creator
        api.responses["/v1/creators/me/translation?locale=fr"] = testTranslation
        api.responses["/v1/studio/activity?limit=25"] = #"{"items":[{"id":"a","fan_name":"Alex","kind":"paid_message","label":"Frage zur Drucktechnik","at":"2026-12-28T16:00:00Z","needs_reply":true}]}"#
        api.responses["/v1/comments?filter=open&limit=25"] = #"{"items":[{"post":{"id":"p","title":"Drei Farben auf Papier","slug":"druck","comments_enabled":true},"comment":{"id":"c","author":{"id":"a","name":"Lou"},"created_at":"2026-12-24T16:00:00Z","body":"Womit hast du das Papier grundiert?","reactions":[{"emoji":"❤️","count":4}]}}]}"#
        api.responses["/v1/balance"] = #"{"available":[{"amount_minor":12000,"currency":"CHF"}],"pending":[],"held":[]}"#
        api.responses["/v1/payments?kind=product"] = #"{"items":[{"id":"t","fan_name":"Alex","gross_minor":2600,"currency":"CHF","status":"succeeded","label":"Druck auf Papier","paid_at":"2026-12-28T16:00:00Z"}]}"#
        let s = api.makeSession()
        await s.verify()
        for (page,name,width) in [("sprachen?ziel=fr","sprachen",940), ("kommentare?filter=unbeantwortet","kommentare",680), ("aktivitaet","aktivitaet",680), ("einnahmen?art=product","einnahmen",910)] {
            let opening = StudioPageQuery("/studio/" + page)
            let area = try XCTUnwrap(MacNavigation.studioTool(opening.path))
            try await show(AnyView(DeskDestination(area:area, opening:opening)), session:s, name:name,width:CGFloat(width),
                save:ProcessInfo.processInfo.environment["OVATEO_CREATOR_PREVIEWS"] == "1", dark: name == "aktivitaet")
        }
        for path in ["/creators/me/translation?locale=fr","/comments?filter=open&limit=25","/studio/activity?limit=25","/payments?kind=product"] {
            XCTAssertTrue(api.calls.contains { $0.path == "/v1" + path },path)
        }
        XCTAssertTrue(api.calls.allSatisfy { $0.method == .get })
    }
}

extension ProfilePresentationTests {
    /// Mount each workspace in an isolated host. Only TestTransport is allowed to answer requests.
    /// This exercises the actual destination and error layout even for pages that have no fixture data.
    func testEveryStudioAndAdministrationPageMounts() async throws {
        let inventory = try XCTUnwrap(Bundle(for: WebParityTests.self).url(forResource: "WebPages", withExtension: "json"))
        let paths = try JSONDecoder().decode([String].self, from: Data(contentsOf: inventory))
        let api = TestTransport()
        api.responses["/v1/me"] = #"{"id":"alice","email":"liv@example.test","display_name":"Liv","creator_id":"mine","mfa_required":false,"mfa_verified":true,"roles":["admin","moderator"],"locale":"de","time_zone":"Europe/Zurich"}"#
        let keys = Set(DeskArea.studio.compactMap(\.planFeature))
        let access = Dictionary(uniqueKeysWithValues: keys.map { ($0,true) })
        let creator = Record(["id":"mine","name":"Atelier","handle":"lina","plan_access":access,"status":"published","default_currency":"CHF"])
        api.responses["/v1/creators/me"] = String(decoding:try creator.data(),as:UTF8.self)
        api.responses["/v1/onboarding"] = #"{"completed":true}"#
        api.responses["/v1/studio/home"] = #"{"tasks":[],"new_members_month":2,"new_followers_month":3}"#
        api.responses["/v1/studio/overview?days=7"] = #"{"from":"2026-12-01","to":"2026-12-14","members":[1,1,1,2,3,3,3,4,4,5,6,6,7,8],"revenue":[{"currency":"CHF","values":[0,200,0,500,0,0,100,0,0,300,0,0,0,200]}]}"#
        api.responses["/v1/creators/me/translation"] = testTranslation
        api.responses["/v1/studio/activity?limit=4"] = #"{"items":[]}"#
        let session = api.makeSession()
        await session.verify()
        let member = try XCTUnwrap(session.member)
        let scope = DeskScope(member)
        var visits = 0
        for route in paths where route == "/studio" || route == "/admin" || route.hasPrefix("/studio/") || route.hasPrefix("/admin/") {
            let path = route.replacingOccurrences(of: "/[[...id]]", with:"")
                .replacingOccurrences(of: #"\[[a-zA-Z]+\]"#,with:TestTransport.id,options:.regularExpression)
            let target = try XCTUnwrap(MacNavigation.workspace(XCTUnwrap(Routes.url(path))),route)
            let view: AnyView
            if target == "/studio" { view = AnyView(Studio()) }
            else if target == "/admin" { view = AnyView(AdminDesk()) }
            else if target == "/studio/kooperationen" { view = AnyView(MacCreatorCollaboration()) }
            else if target == "/studio/beitraege" { view = AnyView(StudioPosts()) }
            else if let area = MacNavigation.studioTool(target) {
                XCTAssertTrue(scope.permits(area,member:member),route)
                view = AnyView(DeskDestination(area:area))
            } else {
                let link = try XCTUnwrap(DeskLinkTarget(target), route)
                XCTAssertTrue(link.permits(isCreator:true,team:nil,roles:member.roles ?? []),route)
                view = AnyView(DeskLinkedView(target:link))
            }
            try await show(view,session:session,name:"route-\(visits)",width:visits.isMultiple(of:2) ? 720 : 1080,
                save:false,dark:visits.isMultiple(of:3))
            visits += 1
        }
        XCTAssertGreaterThanOrEqual(visits,75)
        XCTAssertTrue(api.calls.filter { $0.method == .delete || $0.method == .put || $0.method == .patch }.isEmpty)
    }
}
extension ProfilePresentationTests {
    /// Private tokens, browser callbacks and OBS sources use separate parsing and request tests.
    /// Never start a real stream, authentication callback or token exchange in a window test.
    func testMemberAndPublicPageWindows() async throws {
        let inventory = try XCTUnwrap(Bundle(for: WebParityTests.self).url(forResource: "WebPages", withExtension: "json"))
        let paths = try JSONDecoder().decode([String].self, from: Data(contentsOf: inventory))
        let external: Set<String> = [
            "/abmelden", "/anmelden/link", "/anmelden/fertig", "/einladung", "/einwilligung",
            "/einwilligung/auszahlung", "/fm-obs", "/stream-alerts", "/stream-freigabe",
            "/stream-overlay", "/stream-shop/[handle]", "/termin", "/warteliste"
        ]
        let api = TestTransport()
        api.responses["/v1/creators/me"] = TestTransport.creator
        api.responses["/v1/creators/lina/posts/druck"] = TestTransport.post
        let session = api.makeSession()
        await session.verify()
        let memberRoutes = paths.filter {
            let root = $0.split(separator: "/").first
            return root != "studio" && root != "admin" && !external.contains($0)
        }
        var count = 0
        for route in memberRoutes {
            let path = route.replacingOccurrences(of:"[handle]", with:"lina")
                .replacingOccurrences(of:"[slug]", with:"druck")
                .replacingOccurrences(of:"[[...id]]", with:"")
                .replacingOccurrences(of:"[[...bereich]]", with:"darstellung")
                .replacingOccurrences(of:"[[...path]]", with:"artikel/umfrage")
                .replacingOccurrences(of:#"\[[a-zA-Z]+\]"#, with:TestTransport.id, options:.regularExpression)
            let url = try XCTUnwrap(Routes.url(path),route)
            let page: AnyView
            switch route {
            case "/": page = AnyView(PlatformHome())
            case "/anmelden", "/registrieren": page = AnyView(MacSignIn(register: route == "/registrieren"))
            case "/anmelden/bestaetigen": page = AnyView(SignInView(page: .code))
            case "/beteiligungen": page = AnyView(IncomingPartnerships())
            case "/seite": page = AnyView(Studio(initial: "/pages/home"))
            case "/seite/ansicht": page = AnyView(FanPreview(link: path))
            case "/sponsoring": page = AnyView(SponsorDirectory())
            case "/start": page = AnyView(CreatorSetup(start: true))
            case "/team": page = AnyView(TeamSwitcher())
            default:
                XCTAssertTrue(Routes.allowed(url),route)
                page = AnyView(LinkedContent(url: url, title: route))
            }
            try await show(page,session:session,name:"member-\(count)",width:count.isMultiple(of:2) ? 720 : 1080,
                save:false,dark:count.isMultiple(of:3))
            count += 1
        }
        XCTAssertEqual(count,memberRoutes.count)
        XCTAssertGreaterThanOrEqual(count,65)
        XCTAssertTrue(api.actions.isEmpty)
        for item in MemberLink.desktopSettings {
            let section = try XCTUnwrap(item.path.split(separator: "/").last)
            try await show(AnyView(AccountView(section:String(section))), session:session,
                name:"account-\(section)",width:760,save:false)
        }
    }
}
