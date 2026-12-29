import SwiftUI
import XCTest

@testable import Ovateo

@MainActor private func workspaceTransport() -> TestTransport {
    let api = TestTransport()
    api.responses["/v1/me"] = """
        {"id":"alice","email":"liv@example.test","display_name":"Liv Meier","mfa_required":false,"mfa_methods":["totp"],"creator_id":"mine","locale":"de","color_mode":"auto","country":"CH","time_zone":"Europe/Zurich","email_verified":true}
        """
    api.responses["/v1/me/sessions"] = """
        {"items":[{"id":"session1","current":true,"user_agent":"OvateoMac","created_at":"2026-12-01T18:55:10Z"},
        {"id":"session2","current":false,"user_agent":"Ovateo","last_seen_at":"2026-12-12T13:22:05Z"}]}
        """
    api.responses["/v1/me/sessions?limit=10"] = #"{"items":[{},{}]}"#
    api.responses["/v1/me/payment-methods?limit=100"] = #"{"items":[]}"#
    api.responses["/v1/me/deletion"] = "{}"
    api.responses["/v1/me/notification-prefs"] =
        #"{"creators":[],"prefs":[{"kind":"message","creator_id":"c","push_enabled":true,"email_enabled":true}]}"#
    api.responses["/v1/creators/me"] = """
        {"id":"mine","default_currency":"CHF","handle":"atelier","name":"Atelier Kobalt","bio":"Druckgrafik, Papier und ein Blick hinter die Kulissen meines Ateliers in Basel."}
        """
    api.responses["/v1/pages/home"] = """
        {"updated_at":"v1","sections":[
        {"id":"hero","kind":"header","content":{}},
        {"id":"tiers","kind":"offers","content":{}},
        {"id":"intro","kind":"about","content":{"text":"Freitags öffne ich meine Werkstatt."}},
        {"id":"news","kind":"posts","content":{}},
        {"id":"shop","kind":"shop","content":{}},
        {"id":"courses","kind":"courses","content":{}},
        {"id":"dates","kind":"events","content":{"items":[{"title":"Vernissage","date":"2027-12-04"}]}}]}
        """
    api.responses["/v1/creators/me/theme"] = ##"{"layout":"split","accent_color":"#3452da","font":"system"}"##
    api.responses["/v1/creators/me/publish-state"] =
        #"{"status":"draft","can_publish":false,"checklist":[{"key":"second_factor","done":true},{"key":"first_post","done":true},{"key":"publish_page","done":false}]}"#
    api.responses["/v1/creators/me/features"] =
        #"{"items":[{"key":"memberships","available":true,"enabled":true},{"key":"tips","available":true,"enabled":false}]}"#
    for key in StudioCatalog.allCases { api.responses["/v1" + key.request] = #"{"items":[]}"# }
    api.responses["/v1/tiers?limit=100"] = """
        {"items":[{"id":"t1","name":"Werkstatt","status":"published","prices":[{"currency":"CHF","amount_minor":600}]},
        {"id":"t2","name":"Im Atelier","status":"published","prices":[{"currency":"CHF","amount_minor":1200}]},
        {"id":"t3","name":"Edition","status":"draft","prices":[{"currency":"CHF","amount_minor":2500}]}]}
        """
    api.responses["/v1/studio/home"] =
        #"{"new_members_month":14,"new_followers_month":68,"revenue_today":[{"currency":"CHF","amount_minor":6000}],"revenue_month":[{"currency":"CHF","amount_minor":63400}]}"#
    api.responses["/v1/studio/overview?days=7"] =
        #"{"members":[8,14,6,13,19,15,24],"post_views":[200,342,260,257,303,384,404]}"#
    return api
}

@MainActor final class StudioWorkspaceTests: XCTestCase {
    func testToolsAndTeamAccess() {
        for team: Member.Team? in [
            nil, .init(name: "Redaktion", roles: ["editorial"], creatorId: "a"),
            .init(name: "Verkauf", roles: ["finance"], creatorId: "b"),
        ] {
            let groups = StudioNavigation.groups(team: team, query: "", language: "de")
            let tools = groups.flatMap(\.areas)
            XCTAssertEqual(Set(tools.map(\.path)).count, tools.count)
            for area in DeskArea.studio {
                XCTAssertEqual(tools.contains { $0.path == area.path }, area.permits(team))
            }
            XCTAssertEqual(tools.contains { $0.path == "/studio/publish" }, team == nil)
            XCTAssertEqual(
                StudioNavigation.groups(team: team, query: "Startseite", language: "de").isEmpty, team != nil)
        }
        XCTAssertTrue(
            StudioNavigation.groups(team: nil, query: " kalender ", language: "de").flatMap(\.areas)
                .contains { $0.path == "/studio/kalender" })
    }

    func testSaveRevisionAndUndo() async throws {
        let api = workspaceTransport()
        let session = api.makeSession()
        await session.verify()
        let page = CreatorPageDraft()
        await page.load(session)
        XCTAssertTrue(page.ready)
        XCTAssertTrue(page.missing.isEmpty)
        XCTAssertFalse(page.dirty)
        XCTAssertFalse(page.move("hero", to: "intro"))
        XCTAssertTrue(page.move("news", to: "tiers"))
        page.remove("intro")
        page.add(.faq)
        page.add(.faq)
        page.restore()
        XCTAssertEqual(
            page.edits.layout.sections.map(\.kind), [.header, .posts, .offers, .about, .shop, .courses, .events, .faq])
        XCTAssertEqual(page.edits.layout.sections[3].text, "Freitags öffne ich meine Werkstatt.")
        page.edits.bio = "Neue Serie"
        var versions = [String]()
        api.respond = { [weak page] call in
            guard call.method == .patch else { return nil }
            let data = try Record(data: XCTUnwrap(call.body))
            if call.path == "/v1/creators/me" {
                XCTAssertEqual(Set(data.object.keys), ["bio"])
                return Data(TestTransport.creator.utf8)
            }
            XCTAssertEqual(call.path, "/v1/pages/home")
            versions.append(data["updated_at"].string)
            if versions.count == 1 { page?.edits.layout.hidden = true }
            return Data("{\"updated_at\":\"v\(versions.count + 1)\",\"sections\":[]}".utf8)
        }
        await page.save(session)
        XCTAssertEqual(versions, ["v1", "v2"])
        XCTAssertFalse(page.dirty)
        XCTAssertFalse(page.saving)
        XCTAssertNil(page.error)
    }

    func testConflictDoesNotOverwriteNewerPage() async {
        let api = workspaceTransport()
        let session = api.makeSession()
        await session.verify()
        let page = CreatorPageDraft()
        await page.load(session)
        api.failures["/v1/pages/home"] = .service(409, "page_changed")
        page.edits.layout.sections[1].title = "Lokaler Titel"
        await page.save(session)
        XCTAssertTrue(page.conflict)
        XCTAssertTrue(page.dirty)
        api.failures.removeAll()
        await page.load(session)
        await page.save(session)
        XCTAssertEqual(page.edits.layout.sections[1].title, "Lokaler Titel")
        XCTAssertEqual(api.calls.filter { $0.method == .patch }.count, 1)
        await page.load(session, discard: true)
        XCTAssertFalse(page.conflict)
        XCTAssertFalse(page.dirty)
        XCTAssertEqual(page.edits.layout.sections[1].title, "")
    }

    func testAutosaveCoalescesChangesAndRetriesErrors() async throws {
        let api = workspaceTransport()
        let session = api.makeSession()
        await session.verify()
        let draft = CreatorPageDraft()
        await draft.load(session)
        for text in ["Neu", "Neue Seite", "Neue Seite im Atelier"] {
            draft.edits.name = text
            draft.changed(session)
        }
        XCTAssertFalse(api.calls.contains { $0.method == .patch })
        try await Task.sleep(for: .milliseconds(960))
        let calls = api.calls.filter { $0.method == .patch }
        XCTAssertEqual(calls.count, 1)
        let payload = try Record(data: XCTUnwrap(calls.first?.body))
        XCTAssertEqual(Set(payload.object.keys), ["name"])
        XCTAssertEqual(payload.name, "Neue Seite im Atelier")
        XCTAssertFalse(draft.dirty)
        api.failures["/v1/pages/home"] = .service(503, "offline")
        draft.edits.layout.hidden = true
        await draft.save(session)
        XCTAssertNotNil(draft.error)
        XCTAssertTrue(draft.dirty)
        api.failures.removeAll()
        await draft.save(session)
        XCTAssertNil(draft.error)
        XCTAssertFalse(draft.dirty)
    }

    func testTeamCannotOpenOwnerEditor() async {
        let api = workspaceTransport()
        api.responses["/v1/me"] =
            #"{"id":"alice","email":"alice@example.test","creator_id":"mine","mfa_required":false,"team":{"creator_id":"second","name":"Team","roles":["editorial"]}}"#
        let session = api.makeSession()
        await session.verify()
        XCTAssertNotNil(session.member?.team)
        let draft = CreatorPageDraft()
        await draft.load(session)
        draft.edits.bio = "Entwurf"
        await draft.save(session)
        XCTAssertFalse(draft.ready)
        XCTAssertFalse(api.calls.contains { $0.path == "/v1/pages/home" || $0.method == .patch })
    }

    func testInvalidAndBlankName() async {
        let api = workspaceTransport()
        let session = api.makeSession()
        await session.verify()
        let page = CreatorPageDraft()
        await page.load(session)
        page.edits.name = "   "
        await page.save(session)
        XCTAssertEqual(page.edits.name, "Atelier Kobalt")
        page.edits.bio = String(repeating: "a", count: 161)
        await page.save(session)
        XCTAssertTrue(page.dirty)
        XCTAssertNotNil(page.error)
        XCTAssertTrue(api.calls.allSatisfy { $0.method == .get })
    }
}

extension ProfilePresentationTests {
    func testPersonalAndStudioWorkspaces() async throws {
        let save = ProcessInfo.processInfo.environment["OVATEO_CREATOR_PREVIEWS"] == "1"
        let api = workspaceTransport()
        let session = api.makeSession()
        await session.verify()
        let user = try XCTUnwrap(session.member)
        let screens: [(AnyView, String, CGFloat, CGFloat, Bool)] = [
            (AnyView(ProfileView(user: user)), "profil", 1100, 735, false),
            (AnyView(ProfileView(user: user)), "profil-klein", 575, 880, true),
            (AnyView(AccountView(section: "profil")), "konto", 1000, 738, false),
            (AnyView(AccountView(section: "geraete")), "geraete", 1000, 570, false),
            (AnyView(AccountView(section: "darstellung")), "darstellung", 960, 640, true),
            (AnyView(Studio()), "studio", 1140, 742, false),
            (AnyView(Studio(initial: "/pages/home")), "editor", 1200, 945, false),
            (AnyView(Studio(initial: "/pages/home")), "editor-klein", 560, 810, true),
        ]
        for (screen, name, width, height, dark) in screens {
            try await show(screen, session: session, name: name, width: width, save: save, dark: dark, height: height)
        }
        XCTAssertTrue(api.calls.allSatisfy { $0.method == .get })
        XCTAssertTrue(api.calls.contains { $0.path == "/v1/pages/home" })
    }
}
