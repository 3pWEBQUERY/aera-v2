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
        transport.responses["/v1/orders"] = #"{"items":[{"id":"123","status":"paid","creator":{"name":"Lina Keller"},"items":[{"label":"Siebdruck"}],"total":{"amount_minor":4500,"currency":"CHF"}}]}"#
        transport.responses["/v1/library/courses/abc"] = #"{"name":"Siebdruck","lesson_count":3,"completed_count":1,"modules":[{"name":"Technik","lessons":[{"id":"lesson","title":"Material","completed":true}]}]}"#
        let subscriptionsPath = "/v1/subscriptions?limit=100"
        transport.responses[subscriptionsPath] = #"{"items":[],"next_cursor":null}"#
        transport.responses["/v1/me/sessions"] = #"{"items":[{"id":"device","current":true,"user_agent":"iPhone"}]}"#
        transport.responses["/v1/creators/lina/forums"] = #"{"items":[{"id":"community","name":"Atelier","can_read":true,"kind":"forum"}]}"#
        transport.responses["/v1/bookings?as=fan"] = #"{"items":[]}"#
        transport.responses["/v1/me/payment-methods"] = #"{"items":[]}"#
        transport.responses["/v1/me/passkeys"] = #"{"items":[]}"#
        transport.responses["/v1/me/notification-prefs"] = #"{"creators":[],"prefs":[]}"#
        transport.responses["/v1/creators/lina?page=links"] = #"{"creator":{"id":"c","handle":"lina","name":"Lina Keller"},"page":{"settings":{"intro":"Mein Atelier"},"sections":[{"kind":"socials","content":{"items":[{"network":"discord","url":"https://discord.gg/atelier"},{"network":"instagram","url":"https://www.instagram.com/atelier/"},{"network":"x","url":"https://x.com/atelier"}]}},{"kind":"link","content":{"url":"https://example.test","title":"Atelier"}}]}}"#
        transport.responses["/v1/link-bookings/view"] = #"{"status":"booked","title":"Atelierbesuch","creator_name":"Lina Keller","starts_at":"2027-01-04T15:00:00Z"}"#
        transport.responses["/v1/creators/lina/forums/atelier/wiki"] = #"{"wiki":{"blocks":[{"kind":"heading","content":{"text":"Regeln"}}]}}"#
        transport.responses["/v1/me/sessions?limit=10"] = transport.responses["/v1/me/sessions"]
        transport.responses["/v1/me/payment-methods?limit=100"] = transport.responses["/v1/me/payment-methods"]
        transport.responses["/v1/me/notification-prefs"] = """
        {"creators":[\(TestTransport.creator)],"prefs":[{"creator_id":"c","kind":"new_post","email_enabled":true,"push_enabled":true},{"creator_id":"c","kind":"live","email_enabled":false,"push_enabled":true},{"creator_id":"c","kind":"comment_reply","email_enabled":true,"push_enabled":false}]}
        """
        transport.responses["/v1/creators/lina/collections"] = #"{"items":[{"id":"atelier","title":"Werkstatt","kind":"collection"}]}"#
        let portrait = "/v1/images/lina/avatar"
        let headshot = try XCTUnwrap(UIImage(named: "mira-vale"))
        transport.imageData[portrait] = try XCTUnwrap(headshot.jpegData(compressionQuality: 0.9))
        let author = TestTransport.creator.replacingOccurrences(of: #""id":"c""#, with: #""id":"c","avatar":{"url":"\#(portrait)"}"#)
        transport.responses["/v1/creators/lina/contact"] = #"{"can_write_free":true}"#
        let existing = try InboxIdentity()
        let creatorKey = try InboxIdentity()
        var activeKey = existing.publicPart
        let trust = "inbox.pins.alice.dm.c"
        defer {
            if let kid = activeKey["kid"], kid != existing.kid {
                SecureStorage.remove("inbox.alice." + kid)
                SecureStorage.remove("inbox.alice." + kid, synchronized: true)
            }
            SecureStorage.remove(trust)
        }
        transport.responses["/v1/inbox/setup"] = String(decoding: try Record(["owner":"alice", "eligible":existing.kid]).data(), as: UTF8.self)
        transport.responses["/v1/inbox/sync"] = #"{"pending":null}"#
        transport.respond = { call in
            switch (call.method, call.path) {
            case (.get, "/v1/inbox/key"):
                return try Record(["owner":"alice", "key":activeKey] as [String:Any]).data()
            case (.put, "/v1/inbox/setup"):
                let registration = try Record(data: XCTUnwrap(call.body))
                XCTAssertEqual(registration["previous"].string, existing.kid)
                activeKey = try XCTUnwrap(registration["key"].raw as? [String:String])
                return Data()
            case (.get, "/v1/inbox/directory?creator_id=c"):
                var mine: [String:Any] = activeKey
                mine["me"] = true
                var peer: [String:Any] = creatorKey.publicPart
                peer["admin"] = true
                return try Record(["owner":"alice","creator":"c","fan":"alice","waiting":0,"peers":[mine,peer]] as [String:Any]).data()
            default: return nil
            }
        }
        transport.responses["/v1/creators/lina"] = """
        {"creator":\(author),"member_count":843,"post_count":24,"messages_enabled":true,"chat_enabled":true,"forum_enabled":true,
        "channels":[{"platform":"twitch","channel":"Atelier","url":"https://www.twitch.tv/atelier"},
        {"platform":"youtube","url":"https://www.youtube.com/@atelier"},{"platform":"kick","url":"https://kick.com/atelier"}],
        "theme":{"social_links":[{"network":"instagram","url":"https://www.instagram.com/atelier/"},{"network":"tiktok","url":"https://www.tiktok.com/@atelier"},
        {"network":"x","url":"https://x.com/atelier"},{"network":"facebook","url":"https://www.facebook.com/atelier"}],"accent_color":"#944C94"},
        "tiers":[{"id":"tier","name":"Im Atelier","description":"Jeden Monat eine neue Druckvorlage.","benefits":["Blick hinter die Kulissen","Live im Atelier"],"giftable":true,"trial_days":7,
        "image":{"media_id":"\(TestTransport.id)","crop":{"x":50,"y":50,"zoom":106}},"image_placement":"top","prices":[{"currency":"CHF","amount_minor":950,"billing_interval":"month"}]},
        {"id":"plus","name":"Stammgast","description":"Eigene Motive entwerfen und gemeinsam drucken.","benefits":["Alle Druckvorlagen","Monatlicher Workshop"],
        "image":{"media_id":"\(TestTransport.id)"},"image_placement":"background","prices":[{"currency":"CHF","amount_minor":1900,"billing_interval":"month"}]}],
        "page":{"sections":[{"kind":"about","content":{"text":"Ich drucke in kleinen Auflagen auf Stoff und Papier."}},{"kind":"faq","content":{"items":[{"question":"Wann gibt es neue Motive?","answer":"Jeden Mittwoch."}]}}]}}
        """
        transport.responses["/v1/me/deletion"] = #"{"request":null,"blocked_by":null}"#
        transport.imageData["/v1/images/\(TestTransport.id)/display"] = transport.imageData[picture]
        let page = try Record(data: Data(XCTUnwrap(transport.responses["/v1/creators/lina"]).utf8))
        let profile = try CreatorProfile.read(page, fallback: creator)
        let single = CreatorProfile(creator: profile.creator, page: Record(page.object.merging(
            ["tiers": Array(page["tiers"].array.suffix(1)).map(\.raw)]) { _, new in new }))
        let privateID = "6b96b542-4f7b-4ff2-a3a3-eac9cf5eff95"
        let blurred = "/v1/images/\(privateID)/blur"
        // Only the low-resolution preview is available to the test client.
        let preview = UIGraphicsImageRenderer(size: CGSize(width: 8, height: 6)).image { _ in
            photo.draw(in: CGRect(x: 0, y: 0, width: 8, height: 6))
        }
        transport.imageData[blurred] = preview.pngData()
        transport.responses["/v1/creators/lina/posts?slug=atelier"] = """
        {"items":[{"id":"private","slug":"atelier","type":"image","title":"Die nächste Kollektion","published_at":"2026-11-06T13:10:00.000Z",
        "has_access":false,"creator_id":"c","comments_enabled":true,"media":[],"blocks":[],
        "locked":{"blurred_images":[{"media_id":"\(privateID)","width":1200,"height":900}],"message":"Für Mitglieder im Atelier.",
        "cheapest_offer":{"kind":"tier","tier_id":"tier","price":{"id":"price","amount_minor":950,"currency":"CHF","billing_interval":"month"}}}}]}
        """
        let open = illustrated.replacingOccurrences(of: #""comment_count":3"#, with: #""comments_enabled":true,"comment_count":3"#)
        transport.responses["/v1/creators/lina/posts?slug=druck"] = "{\"items\":[\(open)]}"
        let comments = "/v1/posts/\(TestTransport.id)/comments"
        transport.responses[comments] = """
        {"viewer":{"may_write":true,"needs_name":false},"items":[
          {"id":"a","author":{"name":"Lina Keller","avatar":{"url":"\(picture)"},"is_creator":true},"pinned":true,
           "body":"Welche Farbe würdet ihr für den nächsten Druck wählen?","created_at":"2026-12-24T11:30:00Z",
           "reactions":[{"emoji":"❤️","count":12,"mine":true},{"emoji":"👏","count":3}]},
          {"id":"b","parent_id":"a","author":{"name":"Alina Frei"},"body":"Das warme Gelb passt perfekt zum Blau.","created_at":"2026-12-24T13:50:00Z"},
          {"id":"c","parent_id":"a","mine":true,"reply_to":{"name":"Alina Frei"},"author":{"name":"Liv Meier","avatar":{"url":"\(picture)"}},
           "body":"Finde ich auch!","created_at":"2026-12-25T16:15:00Z","edited":true}]}
        """
        let lockedResult = try Record(data: Data(XCTUnwrap(transport.responses["/v1/creators/lina/posts?slug=atelier"]).utf8))
        let lockedPost = try XCTUnwrap(lockedResult.items.first).decode(Post.self)
        let openPost = try Record(data: Data(open.utf8)).decode(Post.self)
        let discussion = Discussion()
        await discussion.load(TestTransport.id, count: 3, api: session.api)
        discussion.reply = try XCTUnwrap(discussion.rows.first { $0.id == "b" })
        discussion.draft = "Ich würde noch einen zweiten Blauton ausprobieren."
        discussion.attachments = [.init(image: photo)]
        func destination(_ path: String, title: String = "Ovateo") throws -> AnyView {
            let url = try XCTUnwrap(Routes.url(path))
            return AnyView(NavigationStack { MemberDetail(url: url, title: title) })
        }
        transport.responses[EpisodeTests.path] = EpisodeTests.sample
        transport.responses["/v1/me/fan-pass"] = EpisodeTests.recipePass
        let fanPass = try Record(data: Data(EpisodeTests.recipePass.utf8)).decode(FanPass.self)
        // Die Folge teilt die ID mit dem Beitrag. Nur ihre eigene Zeile lädt dieses Titelbild.
        let episodeCover = UUID().uuidString.lowercased()
        transport.responses[LiveDirectorTests.endpoint] = LiveDirectorTests.fixture
        let episodeImage = "/v1/images/\(episodeCover)/display"
        transport.imageData[episodeImage] = transport.imageData[picture]
        transport.responses["/v1/episodes/index?handle=lina"] = """
        {"items":[{"id":"\(TestTransport.id)","title":"Zitronenrisotto mit Salbei","field":"cooking","live":true,"cover":"\(episodeCover)"}]}
        """
        let cases: [(String, AnyView, String)] = [
            ("Übersicht", AnyView(MemberTabs(api: session.api, shelf: session.shelf)), "/v1/feed?limit=10"),
            ("Entdecken", AnyView(NavigationStack { DiscoveryView() }), "/v1/creators?limit=24"),
            ("Nachricht", AnyView(NavigationStack { ComposeView(handle: "lina") }), portrait),
            ("Kanäle", AnyView(CreatorChannels(channels: CreatorChannel.links(CreatorChannel.names.keys.sorted().map {
                Record(["network": $0, "url": $0 == "email" ? "mailto:a@example.test" : "https://example.test/" + $0])
            })).padding(.horizontal, 16)), "/v1/me"),
            ("Creator", AnyView(NavigationStack { CreatorView(original: creator) }), "/v1/creators/lina"),
            ("Angebote", AnyView(NavigationStack { CreatorView(original:creator,initialSection:"Angebote") }), "/v1/creators/lina"),
            ("Mitgliedschaft", AnyView(NavigationStack { ScrollView { VStack(alignment: .leading, spacing: 16) {
                ProfileOffers(profile: profile) { _ in }
            } } }), "/v1/images/\(TestTransport.id)/display"),
            ("Hintergrund", AnyView(NavigationStack { ScrollView { ProfileOffers(profile: single) { _ in } } }), "/v1/images/\(TestTransport.id)/display"),
            ("Milchglas", try destination("/c/lina/beitrag/atelier"), blurred),
            ("Kommentare", try destination("/c/lina/beitrag/druck#kommentare", title: openPost.title), comments),
            ("Antwort", AnyView(NavigationStack {
                List { CommentThread(thread: discussion, post: openPost) }
                    .safeAreaInset(edge: .bottom) { CommentComposer(thread: discussion) }
                    .navigationTitle(openPost.title).navigationBarTitleDisplayMode(.inline)
            }), comments),
            ("Geschützter Beitrag", AnyView(NavigationStack {
                ScrollView { PostCard(creator: creator, post: lockedPost) }
                    .navigationDestination(for: Creator.self) { CreatorView(original: $0) }
            }), blurred),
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
            ("Mitgliedschaften", try destination("/mitgliedschaften"), subscriptionsPath),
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
            ("Profil", AnyView(NavigationStack { ProfileView(user: member) }), "/v1/me"),
            ("Fan-Pass", try destination("/fan-pass", title: "Fan-Pass"), "/v1/me/fan-pass"),
            ("Einkaufsliste", AnyView(NavigationStack { ShoppingListView(recipes: fanPass.recipes) }), "/v1/me/fan-pass"),
            ("Serienfolge", try destination("/c/lina/serie/" + TestTransport.id, title: "Folge"), EpisodeTests.path),
            ("Live-Regie", AnyView(NavigationStack { LiveDirector() }), LiveDirectorTests.endpoint),
            ("Live-Regie mit grosser Schrift", AnyView(NavigationStack { LiveDirector().dynamicTypeSize(.accessibility1) }), LiveDirectorTests.endpoint),
            ("Folgenliste", AnyView(NavigationStack { CreatorView(original: creator, initialSection: "Serien") }), episodeImage)
        ]
        for (index, page) in cases.enumerated() {
            let controller = UIHostingController(rootView: page.1.memberSurface().environment(session).environment(community).environment(\.scenePhase, .active).tint(.ovateo))
            window.rootViewController = controller
            window.overrideUserInterfaceStyle = index.isMultiple(of: 2) ? .light : .dark
            window.makeKeyAndVisible()
            controller.view.layoutIfNeeded()
            try await Task.sleep(for: .milliseconds(450))
            XCTAssertTrue(transport.calls.contains { $0.path == page.2 }, page.0)
            if page.0 == "Nachricht" {
                XCTAssertEqual(transport.calls.filter { $0.path == "/v1/inbox/setup" && $0.method == .put }.count, 1)
                XCTAssertFalse(transport.calls.contains { $0.path == "/v1/inbox/sync" && $0.method == .post })
                guard case .ready = session.inboxSync.status else {
                    XCTFail("Das leere Postfach muss ohne Einrichtung zum Schreiben bereit sein.")
                    continue
                }
            }
            let image = UIGraphicsImageRenderer(bounds: window.bounds).image { _ in
                window.drawHierarchy(in: window.bounds, afterScreenUpdates: true)
            }
            let attachment = XCTAttachment(image: image)
            attachment.name = page.0
            attachment.lifetime = .keepAlways
            add(attachment)
        }
        XCTAssertFalse(transport.calls.contains { $0.path == "/v1/images/\(privateID)/display" })
        XCTAssertFalse(transport.calls.contains { $0.path == "/v1/posts/private/comments" })
        XCTAssertNil(community.failure)
    }
}
