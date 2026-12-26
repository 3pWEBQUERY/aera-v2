import SwiftUI
import XCTest
@testable import Ovateo

/// Alle Daten stammen aus dem Testtarget. Kein Testzugang oder eigener Anmeldemodus im App-Build.
@MainActor final class RenderingTests: XCTestCase {
    func testMemberScreens() async throws {
        let transport = TestTransport()
        let photo = try XCTUnwrap(UIImage(named: "atelier-kobalt"))
        let picture = "/v1/images/workshop/display"
        transport.imageData[picture] = try XCTUnwrap(photo.jpegData(compressionQuality: 0.8))
        transport.responses["/v1/me"] = """
        {"id":"alice","email":"ich@example.test","display_name":"Liv Meier","mfa_required":false,"avatar":{"url":"\(picture)"}}
        """
        let illustrated = TestTransport.post.replacingOccurrences(of: #""media":[]"#, with: #""media":[{"id":"workshop","kind":"image","alt_text":"Atelier"}]"#)
        transport.responses["/v1/feed?limit=10"] = "{\"items\":[{\"post\":\(illustrated),\"creator\":\(TestTransport.creator)}]}"
        transport.responses["/v1/creators/lina/posts?limit=10"] = "{\"items\":[\(illustrated)]}"
        transport.responses["/v1/community-notices"] = #"{"items":[],"unread":0}"#
        let session = transport.makeSession()
        await session.verify()
        let member = try XCTUnwrap(session.member)
        let community = Community(api: session.api, shelf: session.shelf)
        await community.reload()
        guard let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first else {
            throw XCTSkip("Eine aktive iOS-Szene ist für die Ansichtstests erforderlich.")
        }
        let window = UIWindow(windowScene: scene)
        let previous = scene.windows.first(where: \.isKeyWindow)
        defer { window.isHidden = true; previous?.makeKeyAndVisible() }
        let creator = Creator(id: "c", handle: "lina", name: "Lina Keller")
        transport.responses["/v1/creators/lina/posts?slug=druck"] = "{\"items\":[\(illustrated)]}"
        transport.responses["/v1/orders"] = #"{"items":[{"id":"123","status":"paid","creator":{"name":"Lina Keller"},"items":[{"label":"Siebdruck"}],"total":{"amount_minor":4500,"currency":"CHF"}}]}"#
        transport.responses["/v1/library/courses/abc"] = #"{"name":"Siebdruck","lesson_count":3,"completed_count":1,"modules":[{"name":"Technik","lessons":[{"id":"lesson","title":"Material","completed":true}]}]}"#
        transport.responses["/v1/subscriptions"] = #"{"items":[]}"#
        transport.responses["/v1/me/sessions"] = #"{"items":[{"id":"device","current":true,"user_agent":"iPhone"}]}"#
        transport.responses["/v1/creators/lina/forums"] = #"{"items":[{"id":"community","name":"Atelier","can_read":true,"kind":"forum"}]}"#
        transport.responses["/v1/bookings?as=fan"] = #"{"items":[]}"#
        transport.responses["/v1/me/payment-methods"] = #"{"items":[]}"#
        transport.responses["/v1/me/passkeys"] = #"{"items":[]}"#
        transport.responses["/v1/me/notification-prefs"] = #"{"creators":[],"prefs":[]}"#
        transport.responses["/v1/creators/lina?page=links"] = #"{"creator":{"id":"c","handle":"lina","name":"Lina Keller"},"page":{"settings":{"intro":"Mein Atelier"},"sections":[{"kind":"link","content":{"url":"https://example.test","title":"Atelier"}}]}}"#
        transport.responses["/v1/link-bookings/view"] = #"{"status":"booked","title":"Atelierbesuch","creator_name":"Lina Keller","starts_at":"2027-01-04T15:00:00Z"}"#
        transport.responses["/v1/creators/lina/forums/atelier/wiki"] = #"{"wiki":{"blocks":[{"kind":"heading","content":{"text":"Regeln"}}]}}"#
        transport.responses["/v1/me/sessions?limit=10"] = transport.responses["/v1/me/sessions"]
        transport.responses["/v1/me/payment-methods?limit=100"] = transport.responses["/v1/me/payment-methods"]
        transport.responses["/v1/me/notification-prefs"] = """
        {"creators":[\(TestTransport.creator)],"prefs":[{"creator_id":"c","kind":"new_post","email_enabled":true,"push_enabled":true},{"creator_id":"c","kind":"live","email_enabled":false,"push_enabled":true},{"creator_id":"c","kind":"comment_reply","email_enabled":true,"push_enabled":false}]}
        """
        transport.responses["/v1/creators/lina/collections"] = #"{"items":[{"id":"atelier","title":"Werkstatt","kind":"collection"}]}"#
        transport.responses["/v1/creators/lina"] = """
        {"creator":\(TestTransport.creator),"member_count":843,"post_count":24,"messages_enabled":true,"chat_enabled":true,"forum_enabled":true,
        "theme":{"social_links":[{"network":"instagram","url":"https://www.instagram.com/"}],"accent_color":"#944C94"},
        "tiers":[{"id":"tier","name":"Im Atelier","description":"Jeden Monat eine neue Druckvorlage.","benefits":["Blick hinter die Kulissen","Live im Atelier"],"prices":[{"currency":"CHF","amount_minor":950,"billing_interval":"month"}]}],
        "page":{"sections":[{"kind":"about","content":{"text":"Ich drucke in kleinen Auflagen auf Stoff und Papier."}},{"kind":"faq","content":{"items":[{"question":"Wann gibt es neue Motive?","answer":"Jeden Mittwoch."}]}}]}}
        """
        transport.responses["/v1/me/deletion"] = #"{"request":null,"blocked_by":null}"#
        func destination(_ path: String) throws -> AnyView {
            let url = try XCTUnwrap(Routes.url(path))
            return AnyView(NavigationStack { MemberDetail(url: url, title: "Ovateo") })
        }
        let cases: [(String, AnyView, String)] = [
            ("Übersicht", AnyView(MemberTabs(api: session.api, shelf: session.shelf)), "/v1/feed?limit=10"),
            ("Entdecken", AnyView(NavigationStack { DiscoveryView() }), "/v1/creators?limit=24"),
            ("Creator", AnyView(NavigationStack { CreatorView(original: creator) }), "/v1/creators/lina"),
            ("Angebote", AnyView(NavigationStack { CreatorView(original:creator,initialSection:"Angebote") }), "/v1/creators/lina"),
            ("CreatorInfo", AnyView(NavigationStack { CreatorView(original:creator,initialSection:"Über") }), "/v1/creators/lina"),
            ("Profil bearbeiten", try destination("/konto/profil"), "/v1/me"),
            ("Darstellung", try destination("/konto/darstellung"), "/v1/me"),
            ("Datenschutz", try destination("/konto/datenschutz"), "/v1/me/deletion"),
            ("Bibliothek", AnyView(NavigationStack { LibraryView() }), "/v1/library?limit=24"),
            ("Postfach", AnyView(NavigationStack { InboxView() }.environment(\.scenePhase, .active)), "/v1/conversations?as=fan&filter=all&groups=1&limit=24"),
            ("Beitrag", try destination("/c/lina/beitrag/druck"), "/v1/creators/lina/posts?slug=druck"),
            ("Geräte", try destination("/konto/geraete"), "/v1/me/sessions"),
            ("Einkäufe", try destination("/bestellungen"), "/v1/orders"),
            ("Kurs", try destination("/bibliothek/kurs/abc"), "/v1/library/courses/abc"),
            ("Mitgliedschaften", try destination("/mitgliedschaften"), "/v1/subscriptions"),
            ("Community", try destination("/c/lina/forum"), "/v1/creators/lina/forums"),
            ("Links", try destination("/c/lina/links"), "/v1/creators/lina?page=links"),
            ("Wiki", try destination("/c/lina/forum/atelier/wiki"), "/v1/creators/lina/forums/atelier/wiki"),
            ("Termin", try destination("/termin#test"), "/v1/link-bookings/view"),
            ("Calls", try destination("/calls"), "/v1/bookings?as=fan"),
            ("Zahlungsarten", try destination("/konto/zahlungsarten"), "/v1/me/payment-methods"),
            ("Sicherheit", try destination("/konto/sicherheit"), "/v1/me/passkeys"),
            ("Push", try destination("/konto/benachrichtigungen"), "/v1/me/notification-prefs"),
            ("Rechtliches", try destination("/impressum"), "/v1/me"),
            ("Mitteilungen", AnyView(NavigationStack { NoticesView() }), "/v1/community-notices"),
            ("Profil", AnyView(NavigationStack { ProfileView(user: member) }), "/v1/me")
        ]
        for (index, page) in cases.enumerated() {
            let controller = UIHostingController(rootView: page.1.memberSurface().environment(session).environment(community).tint(.ovateo))
            window.rootViewController = controller
            window.overrideUserInterfaceStyle = index.isMultiple(of: 2) ? .light : .dark
            window.makeKeyAndVisible()
            controller.view.layoutIfNeeded()
            try await Task.sleep(for: .milliseconds(450))
            XCTAssertTrue(transport.calls.contains { $0.path == page.2 }, page.0)
            let image = UIGraphicsImageRenderer(bounds: window.bounds).image { _ in
                window.drawHierarchy(in: window.bounds, afterScreenUpdates: true)
            }
            let attachment = XCTAttachment(image: image)
            attachment.name = page.0
            attachment.lifetime = .keepAlways
            add(attachment)
        }
        XCTAssertNil(community.failure)
    }
}
