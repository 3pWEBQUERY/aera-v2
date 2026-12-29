import SwiftUI
import XCTest

@testable import Ovateo

@MainActor final class MacTests: XCTestCase {
    func testMacResources() throws {
        for name in ["discover", "auenpark", "team"] {
            let url = try XCTUnwrap(Bundle.main.url(forResource: name, withExtension: "webp"))
            XCTAssertNotNil(NSImage(contentsOf: url))
        }
        XCTAssertFalse(MemberInfo.values["pages"]["datenschutz"].name.isEmpty)
        XCTAssertNotNil(NSImage(named: "channel-youtube"))
        XCTAssertEqual(Bundle.main.bundleIdentifier, "com.ovateo.mac")
    }

    func testNativeDiscoveryAndNavigation() async throws {
        let navigation = MacNavigation()
        navigation.go("/bibliothek")
        navigation.stack.append("example")
        navigation.search()
        XCTAssertTrue(navigation.stack.isEmpty)
        XCTAssertEqual(navigation.selection, "/entdecken")
        XCTAssertEqual(navigation.focusSearch, 1)
        let path = Discover.path(query: "  art & music  ", type: "art")
        let url = try XCTUnwrap(Routes.url(path))
        let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems
        XCTAssertEqual(query?.first { $0.name == "query" }?.value, "art & music")
        XCTAssertEqual(query?.first { $0.name == "types" }?.value, "art")
    }

    func testLoginKeychainRoundTrip() throws {
        let key = "test." + UUID().uuidString
        defer {
            SecureStorage.remove(key)
            SecureStorage.remove(key, synchronized: true)
        }
        try SecureStorage.save(Data([1]), as: key)
        try SecureStorage.save(Data([2]), as: key)
        try SecureStorage.save(Data([3]), as: key, synchronized: true)
        XCTAssertEqual(try SecureStorage.read(key), Data([2]))
        XCTAssertEqual(try SecureStorage.read(key, synchronized: true), Data([3]))
        SecureStorage.remove(key)
        XCTAssertNil(try SecureStorage.read(key))
    }

    func testCheckoutDoesNotCreateUnsupportedOrders() {
        let quote = Record(["total": ["amount_minor": 2000], "saved_methods": [["id": "mine"]]])
        XCTAssertFalse(MacCheckout.supports(quote, method: "", kind: "tier"))
        XCTAssertFalse(MacCheckout.supports(quote, method: "mine", kind: "product"))
        XCTAssertFalse(MacCheckout.supports(quote, method: "other", kind: "tier"))
        XCTAssertTrue(MacCheckout.supports(quote, method: "mine", kind: "tier"))
        XCTAssertFalse(MacCheckout.supports(Record(), method: "", kind: "product"))
        XCTAssertTrue(MacCheckout.supports(Record(["total": ["amount_minor": 0]]), method: "", kind: "product"))
    }

    func testNewDraftAndProtectedBlocks() throws {
        var draft = StudioDraft(nil)
        XCTAssertFalse(draft.valid)
        draft.title = "Abendlicht"
        draft.text = "Erster Absatz\n\nZweiter Absatz"
        draft.followers = true
        draft.imageID = UUID().uuidString
        let request = Record(draft.payload(new: true))
        XCTAssertEqual(request["type"].string, "image")
        XCTAssertEqual(request["blocks"].array.count, 2)
        XCTAssertTrue(request["media"].array.first?["is_locked"].bool == true)
        XCTAssertEqual(request["access"].array.first?["kind"].string, "follower")
        let data = Record([
            "title": "Geschützt", "blocks": [["kind": "paragraph", "content": ["text": "privat"], "is_locked": true]],
        ])
        var editing = StudioDraft(data)
        editing.title = "Neuer Titel"
        editing.text = "Änderung"
        XCTAssertFalse(editing.plainText)
        let patch = editing.payload(new: false)
        for key in ["access", "type", "media", "blocks", "prices"] { XCTAssertNil(patch[key]) }
    }

    func testWorkspaceAndRoles() throws {
        let user = try Record([
            "id": "a", "email": "a@example.test", "mfa_required": false, "roles": ["moderator"],
            "team": ["creator_id": "b", "name": "Hallo", "roles": ["editorial"]],
        ]).decode(Member.self)
        let team = try XCTUnwrap(user.team)
        let areas = DeskArea.studio.filter { $0.permits(team) }.map(\.path)
        XCTAssertFalse(areas.contains("/studio/activity"))  // web/lib/team.ts excludes editorial-only workspaces.
        XCTAssertTrue(areas.contains("/collections"))
        XCTAssertFalse(areas.contains("/payments"))
        XCTAssertFalse(areas.contains("/members"))
        XCTAssertEqual(user.roles, ["moderator"])
    }

    func testLivePublicDiscovery() async throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["OVATEO_LIVE"] == "1")
        let api = API(OvateoTransport())
        let page: Page<Creator> = try await api.get(Discover.path(query: "", type: nil))
        let creator = try XCTUnwrap(page.items.first { $0.cover?.path != nil })
        let photo = try await api.image(try XCTUnwrap(creator.cover?.path))
        XCTAssertGreaterThan(photo.size.width, 10)
        let profile = try await api.record("/creators/" + creator.handle.segment)
        XCTAssertEqual(try CreatorProfile.read(profile, fallback: creator).creator.id, creator.id)
        let posts: Page<Post> = try await api.get("/creators/" + creator.handle.segment + "/posts?limit=10")
        XCTAssertLessThanOrEqual(posts.items.count, 10)
    }
}

@MainActor final class DesktopFlowTests: XCTestCase {
    func testSupportedWorkspaceURLs() throws {
        XCTAssertEqual(MacNavigation.workspace(try XCTUnwrap(Routes.url("/studio/beitraege"))), "/studio/beitraege")
        XCTAssertEqual(MacNavigation.workspace(try XCTUnwrap(Routes.url("/team"))), "/teams")
        for raw in ["https://evil.example/studio", "http://ovateo.com/studio", "https://ovateo.com/studio/unknown"] {
            XCTAssertNil(MacNavigation.workspace(try XCTUnwrap(URL(string: raw))))
        }
    }

    func testSetupValidatesHandleAndMoney() {
        XCTAssertTrue(CreatorOptions.validHandle("atelier-42"))
        for value in ["a", "Space Name", "name-", "aa--test", "über", "../falsch"] {
            XCTAssertFalse(CreatorOptions.validHandle(value))
        }
        XCTAssertEqual(CreatorOptions.price("7,25"), 725)
        XCTAssertEqual(CreatorOptions.price("1000"), 100000)
        for value in ["", "0.99", "1.999", "1001", "-100", "1e2", "1 xyz"] {
            XCTAssertNil(CreatorOptions.price(value))
        }
    }

    func testGuestAccessAndOAuth() async throws {
        let transport = TestTransport()
        transport.marker = nil
        let session = transport.makeSession()
        await session.verify()
        session.open("/postfach", "Postfach")
        XCTAssertEqual(session.signInPage, .email)
        XCTAssertNil(session.destination)
        XCTAssertNil(session.issue)
        let login = try LoginAttempt()
        XCTAssertEqual(login.startURL?.path, "/v1/auth/oauth/google/start")
        XCTAssertEqual(login.startURL(apple: true)?.path, "/v1/auth/oauth/apple/start")
        XCTAssertFalse(login.startURL?.absoluteString.contains(login.verifier) ?? true)
        let callback = try XCTUnwrap(
            URL(string: LoginAttempt.scheme + "://signin?state=" + login.state + "&error=abgebrochen"))
        XCTAssertEqual(try login.read(callback), .cancelled)
        XCTAssertThrowsError(try LoginAttempt().read(callback))
    }

    func testSignedInSwiftUIScreensUsingFixtureAPI() async throws {
        let transport = TestTransport()
        transport.responses["/v1/onboarding"] = #"{"completed":true}"#
        transport.responses["/v1/studio/home"] =
            #"{"revenue_today":[{"currency":"CHF","amount_minor":12345}],"new_members_month":4,"new_followers_month":5,"tasks":[]}"#
        transport.responses["/v1/studio/overview?days=7"] =
            #"{"members":[1,2,3,4,5,6,7],"post_views":[24,11,36,15,22,44,31]}"#
        transport.responses["/v1/posts"] = #"{"items":[]}"#
        let session = transport.makeSession()
        await session.verify()
        let user = try XCTUnwrap(session.member)
        let community = Community(api: session.api, shelf: session.shelf)
        let screens: [AnyView] = [
            AnyView(HomeView {}), AnyView(LibraryView()), AnyView(InboxView()),
            AnyView(ProfileView(user: user)), AnyView(Studio()), AnyView(StudioPosts()),
        ]
        let window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 860, height: 640),
            styleMask: [.titled, .resizable], backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        defer { window.close() }
        for screen in screens {
            let view = NSHostingView(
                rootView: NavigationStack { screen }
                    .environment(session).environment(community).environment(MacNavigation()))
            window.contentView = view
            view.layoutSubtreeIfNeeded()
            try await Task.sleep(for: .milliseconds(80))
            view.layoutSubtreeIfNeeded()
            XCTAssertGreaterThan(view.bounds.width, 500)
            XCTAssertGreaterThan(view.bounds.height, 400)
        }
        for path in ["/v1/feed?limit=10", "/v1/library?limit=24", "/v1/studio/home", "/v1/studio/overview?days=7"] {
            XCTAssertTrue(transport.calls.contains { $0.path == path }, path)
        }
    }
}

@MainActor final class StudioTests: XCTestCase {
    func testContractsForVisibleActionsAndRoleRestrictions() throws {
        let areas = DeskArea.studio + DeskArea.administration + DeskArea.moderation
        XCTAssertEqual(Set(areas.map(\.id)).count, areas.count)
        for area in areas {
            for state in [
                "open", "scheduled", "published", "invited", "accepted", "succeeded", "archived", "ready", "draft",
            ] {
                let sample = Record([
                    "id": "sample", "slug": "test", "hours": 24, "key": "test", "user_id": "user",
                    "comment": ["id": "sample"], "kind": "license_key", "status": state,
                ])
                let actions = area.topActions(sample) + area.rowActions(sample, detail: sample)
                for action in actions {
                    XCTAssertTrue(action.schema.exists, action.operation)
                    XCTAssertTrue(action.path.hasPrefix("/"))
                    XCTAssertFalse(action.path.contains(":id"))
                    XCTAssertTrue(action.allowed(nil))
                    _ = action.fields()
                }
            }
        }
        let team = Member.Team(name: "Redaktion", roles: ["editorial"], creatorId: "id")
        let product = StudioAction(title: "", operation: "post /products", path: "/products")
        XCTAssertFalse(product.allowed(team))
        XCTAssertTrue(StudioAction(title: "", operation: "post /posts", path: "/posts").allowed(team))
        XCTAssertFalse(
            StudioAction(title: "", operation: "post /payments/:id/refund", path: "/payments/test/refund").allowed(team)
        )
        XCTAssertFalse(StudioAction(title: "", operation: "post /invalid", path: "/invalid").allowed(nil))
    }
    func testTierWithPrice() throws {
        let create = StudioAction(title: "", operation: "post /tiers", path: "/tiers")
        let root = create.fields()
        try XCTUnwrap(root.child("name")).text = "Atelier"
        let prices = try XCTUnwrap(root.child("prices"))
        prices.append()
        let price = try XCTUnwrap(prices.children.first)
        let amount = try XCTUnwrap(price.child("amount_minor"))
        amount.text = "19,95"
        let data = Record(try create.payload(root))
        let saved = try XCTUnwrap(data["prices"].array.first)
        XCTAssertEqual(saved["amount_minor"].number, 1995)
        XCTAssertEqual(saved["currency"].string, "CHF")
        XCTAssertEqual(saved["billing_interval"].string, "month")
        XCTAssertEqual(saved["model"].string, "fixed")
        for invalid in ["-1", "4.001", "1e4", "10CHF", "9999999"] {
            amount.text = invalid
            XCTAssertThrowsError(try create.payload(root))
        }
    }
    func testPostBlocksAndPartialEdit() throws {
        let edit = StudioAction(
            title: "", operation: "patch /posts/:id", path: "/posts/one",
            seed: Record([
                "title": "Vorher", "blocks": [["kind": "paragraph", "content": ["text": "Hallo"], "is_locked": true]],
                "access": [["kind": "purchase"]], "prices": [["amount_minor": 700]],
            ]))
        let root = edit.fields()
        let title = try XCTUnwrap(root.child("title"))
        title.text = "Nachher"
        title.edited = true
        XCTAssertEqual(try edit.payload(root) as? [String: String], ["title": "Nachher"])
        let block = try XCTUnwrap(root.child("blocks")?.children.first)
        let paragraph = try XCTUnwrap(block.child("content")?.child("text"))
        paragraph.text = "Aktualisiert"
        paragraph.edited = true
        let value = Record(try edit.payload(root))
        XCTAssertEqual(value["blocks"].array.first?["content"]["text"].string, "Aktualisiert")
        XCTAssertEqual(value["blocks"].array.first?["is_locked"].bool, true)
        XCTAssertFalse(value["access"].exists)
        XCTAssertFalse(value["prices"].exists)
    }
    func testOrderStepsAndBasket() throws {
        let pickup = Record(["status": "ready", "details": ["pickup": true]])
        XCTAssertEqual(StudioAction.shippingChoices(pickup), ["ready", "done"])
        XCTAssertEqual(StudioAction.shippingChoices(Record(["status": "ready"])), ["ready", "sent"])
        let cart = Cart()
        let product = Record([
            "id": "p",
            "goods": ["grams": 510, "member": true, "discount": 10, "options": [["id": "a", "extra": 200]]],
        ])
        let line = CartLine(
            product: product, variant: Record(["id": "v", "price": 1000, "left": 3]), answers: ["a": "yes"], count: 2)
        let seller = Record(["id": "a", "default_currency": "EUR"])
        var origin = try XCTUnwrap(PurchaseOrigin(try XCTUnwrap(Routes.url("/c/lina?rabatt=web"))))
        origin.creatorID = seller.id
        try cart.add(line, seller: seller, source: origin)
        XCTAssertEqual(cart.origin?.promo, "WEB")
        XCTAssertEqual(cart.subtotal, 2160)
        XCTAssertEqual(cart.postage(Record(["price": 200, "per_kg": 100])), 400)
        XCTAssertEqual(cart.postage(Record(["price": 200, "free_from": 2000])), 0)
        XCTAssertThrowsError(try cart.add(line, seller: seller))
        XCTAssertThrowsError(try cart.add(line, seller: Record(["id": "b"])))
        XCTAssertTrue(JSONSerialization.isValidJSONObject(line.data))
        cart.lines.removeAll()
        XCTAssertNil(cart.origin)
    }
    func testHostedCheckoutValidation() throws {
        let quote = Record(["total": ["amount_minor": 1200, "currency": "CHF"], "desktop_checkout": true])
        XCTAssertTrue(MacCheckout.supports(quote, method: "", kind: "product"))
        XCTAssertTrue(MacCheckout.supports(quote, method: "", kind: "tier"))
        XCTAssertFalse(MacCheckout.supports(quote, method: "unknown", kind: "tier"))
        let real = "https://checkout.stripe.com/c/pay/cs_test_abc#fragment"
        XCTAssertEqual(try MacCheckout.destination(Record(["checkout_url": real])).absoluteString, real)
        for bad in [
            "http://checkout.stripe.com/c/pay/abc", "https://checkout.stripe.com.evil.test/c/pay/abc",
            "https://user@checkout.stripe.com/c/pay/abc", "https://checkout.stripe.com/login", "https://ovateo.com/",
        ] {
            XCTAssertThrowsError(try MacCheckout.destination(Record(["checkout_url": bad])))
        }
        XCTAssertTrue(MacCheckout.isReturn(try XCTUnwrap(URL(string: "com.ovateo.mac://payment/return"))))
        XCTAssertFalse(MacCheckout.isReturn(try XCTUnwrap(URL(string: "com.ovateo.mac://payment/return?paid=1"))))
    }

    func testCompactLinkDialog() {
        let view = NSHostingView(rootView: LinkEntry(open: { _ in }))
        let size = view.fittingSize
        XCTAssertEqual(size.width, 470, accuracy: 1)
        XCTAssertGreaterThan(size.height, 120)
        XCTAssertLessThan(size.height, 550)
    }

    func testPrivateLinksArePurposeBound() throws {
        let primary = "https://ovateo.com"
        for invalid in [
            "http://ovateo.com/abmelden#test", "https://ovateo.com.evil.test/abmelden#test",
            "https://user@ovateo.com/abmelden#test", primary + "/einwilligung#",
            primary + "/einwilligung#two/parts", primary + "/stream-freigabe?token=wrong#test",
            primary + "/v1/stream-moderation#test",
        ] { XCTAssertNil(MacPrivateLink(try XCTUnwrap(URL(string: invalid)))) }
        let link = try XCTUnwrap(MacPrivateLink(try XCTUnwrap(Routes.url("/einwilligung#sample"))))
        let view = try link.request(.view)
        XCTAssertEqual(view.url?.absoluteString, primary + "/v1/guardian-consents/view")
        XCTAssertNil(view.value(forHTTPHeaderField: "Cookie"))
        XCTAssertEqual(try Record(data: XCTUnwrap(view.httpBody))["token"].string, "sample")
        XCTAssertThrowsError(try link.request(.unsubscribe))
        let leave = try XCTUnwrap(MacPrivateLink(try XCTUnwrap(Routes.url("/abmelden#sample"))))
        XCTAssertThrowsError(try leave.request(.view))
        XCTAssertEqual(try leave.request(.unsubscribe).httpMethod, "POST")
    }

    func testStreamModerationUsesSeparateHeader() throws {
        let link = try XCTUnwrap(MacPrivateLink(try XCTUnwrap(Routes.url("/stream-freigabe#private-test"))))
        let view = try link.request(.view)
        XCTAssertEqual(view.httpMethod, "GET")
        XCTAssertNil(view.httpBody)
        XCTAssertEqual(view.value(forHTTPHeaderField: "x-moderation-token"), "private-test")
        XCTAssertEqual(view.url?.absoluteString, "https://ovateo.com/v1/stream-moderation")
        let decision = try link.request(.decide(TestTransport.id, true))
        XCTAssertEqual(decision.httpMethod, "POST")
        let body = try Record(data: XCTUnwrap(decision.httpBody))
        XCTAssertTrue(body["approve"].bool)
        XCTAssertFalse(body["token"].exists)
        XCTAssertThrowsError(try link.request(.decide("../other", false)))
        XCTAssertThrowsError(try link.request(.grant))
    }

    func testCreatorConversationAndGroupRoundTrip() throws {
        let author = try InboxIdentity()
        let member = try InboxIdentity()
        let admin: [String: Any] = author.publicPart
        let other: [String: Any] = member.publicPart
        let peers = [
            admin.merging(["admin": true, "me": true]) { $1 }, other.merging(["admin": false, "me": false]) { $1 },
        ]
        let room = Record(["admin": true, "fan": "member", "creator": "atelier", "waiting": 0, "peers": peers])
        let recipient = Record(["admin": false, "fan": "member", "creator": "atelier", "waiting": 0, "peers": peers])
        XCTAssertEqual(ConversationView.directScope(room), "dm.atelier.member")
        XCTAssertEqual(ConversationView.directScope(recipient), "dm.atelier")
        for group: String? in [nil, "group"] {
            let message = try author.seal(body: "Hallo", room: room, group: group, post: "post")
            let row = Record(["id": "post", "from_creator": true, "sender": admin, "seal": message, "revision": 0])
            XCTAssertEqual(try member.open(row, room: recipient, group: group)["body"].string, "Hallo")
            let reaction = try author.seal(body: "👍", room: room, group: group, post: "post", kind: "reaction")
            let value = Record(["sender": admin, "seal": reaction, "from_creator": group == nil])
            XCTAssertEqual(try member.reaction(value, post: "post", room: recipient, group: group), "👍")
        }
        let result = Record(
            try author.paidAttachment(
                body: "Download", file: ["id": "f"], room: room, reply: Record(), currency: "CHF", minor: 500))
        XCTAssertEqual(result["unlock_price"]["amount_minor"].number, 500)
        XCTAssertNotEqual(result["seal"].string, result["file_seal"].string)
        XCTAssertThrowsError(
            try member.paidAttachment(
                body: "Download", file: ["id": "f"], room: recipient, reply: Record(), currency: "CHF", minor: 500))
    }

    func testPartnershipAcceptance() throws {
        let row = Record(["id": "i", "status": "invited", "invited_at": "2026-10-10T12:00:00Z"])
        XCTAssertEqual(MacNavigation.workspace(try XCTUnwrap(Routes.url("/beteiligungen"))), "/beteiligungen")
        let body = Record(try Partnership.bundle.acceptance(row, selection: ["z", "a"]))
        XCTAssertEqual(body["invited_at"].string, row["invited_at"].string)
        XCTAssertEqual(body["product_ids"].array.map(\.string), ["a", "z"])
        XCTAssertThrowsError(try Partnership.bundle.acceptance(row, selection: []))
        XCTAssertThrowsError(try Partnership.guest.acceptance(row, selection: ["a", "b"]))
        XCTAssertEqual(Record(try Partnership.guest.acceptance(row, selection: ["draft"]))["post_id"].string, "draft")
        XCTAssertThrowsError(try Partnership.split.acceptance(Record(["id": "i", "status": "active"]), selection: []))
    }

    func testEditorRenderingAndCheckoutPages() async throws {
        let api = TestTransport()
        api.responses["/v1/subscriptions"] = #"{"items":[]}"#
        api.responses["/v1/me/discord"] =
            #"{"account":{"name":"Lina"},"items":[{"creator":{"handle":"lina","name":"Lina"},"server":"Atelier","joined":true}]}"#
        api.responses["/v1/admin/users"] = #"{"items":[]}"#
        api.responses["/v1/creators/me"] = TestTransport.creator
        api.responses["/v1/creators/me/theme"] = ##"{"accent_color":"#324da2"}"##
        api.responses["/v1/creators/me/features"] = #"{"items":[{"key":"tips","enabled":true}]}"#
        api.responses["/v1/pages/home"] = #"{"seo_title":"Atelier","seo_description":"Beispiel"}"#
        api.responses["/v1/creators/lina?preview_as=visitor&locale=de"] = api.responses["/v1/creators/lina"]
        api.responses["/v1/creators/lina/posts?preview_as=visitor&locale=de&sort=newest&limit=24"] =
            api.responses["/v1/creators/lina/posts?limit=10"]
        api.responses["/v1/creators/lina/collections?preview_as=visitor&locale=de&limit=100"] = #"{"items":[]}"#
        api.responses["/v1/members"] = #"{"items":[]}"#
        api.responses["/v1/segments?limit=50"] = #"{"items":[]}"#
        api.responses["/v1/tiers"] = #"{"items":[{"id":"t","name":"Plus","status":"draft"}]}"#
        api.responses["/v1/creators/me/plan"] = #"{"plan":"standard"}"#
        api.responses["/v1/plans"] =
            #"{"items":[{"code":"pro","monthly_price":{"currency":"CHF","amount_minor":1995}}]}"#
        api.responses["/v1/me/splits"] =
            #"{"items":[{"id":"s","status":"invited","partner":{"name":"Anna"},"share_bps":2500}]}"#
        api.responses["/v1/conversations?as=creator&groups=1&filter=all"] =
            #"{"items":[{"id":"d","fan_name":"Lina"}],"groups":[{"id":"g","name":"Atelier"}]}"#
        let session = api.makeSession()
        await session.verify()
        let window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 900, height: 680), styleMask: [.titled, .resizable],
            backing: .buffered,
            defer: false)
        window.isReleasedWhenClosed = false
        defer { window.close() }
        var screens = [
            AnyView(
                ActivityView(
                    section: "mitgliedschaften", id: "", group: false,
                    url: try XCTUnwrap(Routes.url("/mitgliedschaften")))),
            AnyView(DeskRecords(area: DeskArea("Konten", "/admin/users", "person"))),
            AnyView(CallView(route: "/group-sessions/" + TestTransport.id, group: true)),
            AnyView(
                MacChannel(
                    forum: Record(["name": "Kanal", "id": TestTransport.id, "can_comment": true]), handle: "lina",
                    viewer: Record())),
            AnyView(ClubImport(book: Record(["id": "b", "title": "Testheft"]), index: [], correcting: nil) { _ in }),
            AnyView(BuyButtonStudio()), AnyView(SEOStudio()), AnyView(DownloadLookup()), AnyView(FanPreview()),
            AnyView(FanPreview(editing: true)),
            AnyView(DeskRecords(area: DeskArea("Mitglieder", "/members", "person.2"))),
            AnyView(
                StreamCard(
                    source: try XCTUnwrap(StreamSource(try XCTUnwrap(Routes.url("/stream-shop/lina?view=community")))),
                    row: Record([
                        "title": "Atelier", "mode": "poll", "choices": [["label": "Siebdruck", "votes": 3]],
                        "url": "https://lina.ovateo.com",
                    ]))),
            AnyView(CreatorMail()), AnyView(GroupEditor()), AnyView(IncomingPartnerships()),
            AnyView(
                PrivateLinkView(link: try XCTUnwrap(MacPrivateLink(try XCTUnwrap(Routes.url("/abmelden#sample")))))),
            AnyView(MacTopicComposer(forum: Record(["id": "forum", "name": "Atelier"]), creator: true, changed: {})),
            AnyView(
                Form {
                    ForumPoll(
                        topic: Record([
                            "id": "poll",
                            "poll": ["options": [["id": "a", "label": "Blau"], ["id": "b", "label": "Rot"]]],
                        ]), changed: {})
                    MacCancellation(item: Record(["id": "test"]), path: "/subscriptions/test", changed: {})
                }),
            AnyView(CartView()), AnyView(CreatorPlan()),
            AnyView(DeskRecords(area: DeskArea("Stufen", "/tiers", "person"))),
        ]
        for operation in [
            "post /tiers", "patch /pages/home", "post /products", "post /posts", "put /booking-settings",
            "post /booking-types", "post /campaigns", "post /request-types", "post /promo-codes", "post /broadcasts",
            "post /retention/loyalty",
        ] {
            screens.append(
                AnyView(
                    StudioEditor(
                        StudioAction(
                            title: operation, operation: operation, path: String(operation.split(separator: " ")[1]))
                    ) { _ in }))
        }
        for (index, screen) in screens.enumerated() {
            let view = NSHostingView(
                rootView: NavigationStack { screen }.environment(session).environment(MacNavigation()).environment(
                    Community(api: session.api, shelf: session.shelf)))
            window.contentView = view
            view.layoutSubtreeIfNeeded()
            try await Task.sleep(for: .milliseconds(60))
            XCTAssertGreaterThan(view.bounds.width, 500, "Ansicht \(index)")
        }
    }
}

@MainActor final class WebParityTests: XCTestCase {
    private let id = "07a2a312-3e13-7e25-aafb-0ffbbf36f62c"
    private let token = String(repeating: "a", count: 43)

    func testExtensionProbeUsesOnlyTheIssuedKey() throws {
        let key = "ov_ext_" + token
        let request = try ExtensionProbe.request(key)
        XCTAssertEqual(request.url?.absoluteString, Routes.origin + "/v1/extensions/feed")
        XCTAssertNil(request.value(forHTTPHeaderField: "Cookie"))
        XCTAssertFalse(request.httpShouldHandleCookies)
        XCTAssertEqual(request.value(forHTTPHeaderField: "Authorization"), "Bearer " + key)
        XCTAssertThrowsError(try ExtensionProbe.request("abc"))
        XCTAssertThrowsError(try ExtensionProbe.request(key + "\n"))
        let row = Record(["version": 1, "profile": ["handle": "lina"], "sponsoring": NSNull()])
        XCTAssertTrue(ExtensionProbe.matches(row, ["sponsoring", "profile"]))
        XCTAssertFalse(ExtensionProbe.matches(row, ["profile"]))
        XCTAssertFalse(ExtensionProbe.matches(row, ["sponsoring", "profile", "activity"]))
    }

    func testDiscordAndAdminRoutes() {
        XCTAssertEqual(DiscordMemberships.joinURL("lina")?.absoluteString, Routes.origin + "/v1/discord/join/lina")
        XCTAssertNil(DiscordMemberships.joinURL("../other"))
        XCTAssertEqual(
            AdminFilter.route("/admin/users", values: ["query": "A+B", "group": "member", "bogus": "x"]),
            "/admin/users?query=A%2BB&group=member")
        XCTAssertEqual(
            AdminFilter.route("/admin/payments", values: ["has_refund": "true", "receipt_number": "R1"]),
            "/admin/payments?receipt_number=R1&has_refund=true")
    }
    func testCreatorRoutesAndRoleBoundaries() throws {
        for section in ["suche", "beitragsansicht", "knoepfe", "postfach", "forum/auswertung", "forum/meldungen"] {
            let link = "/studio/" + section
            XCTAssertEqual(MacNavigation.workspace(try XCTUnwrap(Routes.url(link))), link)
            XCTAssertNotNil(MacNavigation.studioTool(link))
        }
        let book = try XCTUnwrap(DeskLinkTarget("/studio/mitglieder/" + id))
        let editor = Member.Team(name: "Redaktion", roles: ["editorial"], creatorId: id)
        XCTAssertFalse(book.permits(isCreator: true, team: editor, roles: []))
        XCTAssertTrue(book.permits(isCreator: true, team: nil, roles: []))
        let group = try XCTUnwrap(DeskLinkTarget("/studio/postfach/gruppe/" + id))
        XCTAssertTrue(group.group)
        XCTAssertFalse(group.permits(isCreator: true, team: editor, roles: []))
        XCTAssertTrue(
            group.permits(isCreator: true, team: Member.Team(name: "Post", roles: ["inbox"], creatorId: id), roles: []))
        XCTAssertNil(DeskLinkTarget("/studio/mitglieder/me"))
        XCTAssertNil(DeskLinkTarget("/studio/mitglied/" + id))
        let person = try XCTUnwrap(DeskLinkTarget("/admin/konten/" + id))
        XCTAssertFalse(person.permits(isCreator: true, team: nil, roles: ["moderator"]))
        XCTAssertTrue(person.permits(isCreator: false, team: nil, roles: ["admin"]))
    }

    func testPreviewAndLayoutRoundTrip() throws {
        let path = "/seite/ansicht?als=" + id + "&breite=handy&sprache=fr&beitrag=mein-artikel"
        let link = try XCTUnwrap(MacNavigation.workspace(try XCTUnwrap(Routes.url(path))))
        let preview = FanPreview(link: link)
        XCTAssertEqual(preview.target, "posts")
        XCTAssertEqual(preview.slug, "mein-artikel")
        XCTAssertTrue(preview.small)
        XCTAssertEqual(preview.initial.path("/posts"), "/posts?preview_as=tier&tier_id=" + id + "&locale=fr")
        XCTAssertEqual(FanPreview(link: "/seite/ansicht?als=admin&sprache=x").initial, PreviewAudience())
        var display = PostAppearance()
        XCTAssertTrue(display.payload["columns"] is NSNull)
        display.columns = 4
        display.phone = 1
        display.visible = ["author", "price"]
        display.view = "magazine"
        display.showCollections = false
        display.count = 48
        let encoded = try Record(display.payload).data()
        XCTAssertEqual(PostAppearance(try Record(data: encoded)), display)
        XCTAssertEqual(display.grid(true).count, 1)
        XCTAssertEqual(display.grid(false).count, 4)
    }

    func testEmbeddableBuyButtonEscapesContent() throws {
        let model = try XCTUnwrap(
            BuyButtonModel(
                handle: "lina", target: "tier." + id, label: "Kunst <&> \"\' ", color: "#ffffff", shape: .round))
        XCTAssertEqual(model.address.host, "lina.ovateo.com")
        XCTAssertEqual(Routes.memberLink(model.address.absoluteString), model.address)
        XCTAssertTrue(model.html.contains("Kunst &lt;&amp;&gt; &quot;&#39;"))
        XCTAssertFalse(model.html.contains("<&>"))
        XCTAssertEqual(StudioColors.foreground("#ffffff"), "#0f1115")
        XCTAssertEqual(StudioColors.foreground("#000000"), "#ffffff")
        for target in ["tier.invalid", "tier." + id + "/bad", "plan." + id, "product."] {
            XCTAssertNil(BuyButtonModel.parse(target))
        }
        XCTAssertNil(
            BuyButtonModel(handle: "lina", target: "tip", label: "Test", color: "red;opacity:0", shape: .square))
    }

    func testCreatorAudienceIgnoresInactiveFilters() throws {
        let action = StudioAction(title: "Senden", operation: "post /broadcasts", path: "/broadcasts")
        let root = action.fields()
        XCTAssertEqual(try StudioAudience.reach(action, root), "/broadcasts/audience")
        let filter = try XCTUnwrap(root.child("filter"))
        filter.enabled = true
        XCTAssertThrowsError(try StudioAudience.reach(action, root))
        filter.child("at_risk")?.enabled = true
        filter.child("at_risk")?.flag = true
        filter.child("min_months")?.text = "3"
        filter.child("query")?.text = "A+B"
        XCTAssertEqual(
            try StudioAudience.reach(action, root), "/broadcasts/audience?min_months=3&at_risk=true&query=A%2BB")
        filter.child("at_risk")?.flag = false
        XCTAssertEqual(try StudioAudience.reach(action, root), "/broadcasts/audience?min_months=3&query=A%2BB")
        filter.child("min_months")?.text = "121"
        XCTAssertThrowsError(try action.payload(root))
        XCTAssertThrowsError(try StudioAudience.reach(action, root))
        filter.enabled = false
        XCTAssertEqual(try StudioAudience.reach(action, root), "/broadcasts/audience")
        let reward = StudioAction(title: "Treue", operation: "post /retention/loyalty", path: "/retention/loyalty")
        let fields = reward.fields()
        fields.child("months")?.text = "6"
        XCTAssertEqual(try StudioAudience.reach(reward, fields), "/retention/loyalty/reach?months=6")
    }

    func testPromoTargetSwitchDropsPreviousSelection() throws {
        let create = StudioAction(title: "Rabatt", operation: "post /promo-codes", path: "/promo-codes")
        let form = create.fields()
        form.child("percent")?.text = "20"
        form.child("applies_to")?.text = "tier"
        form.child("tier_id")?.text = id
        XCTAssertEqual(try create.payload(form)?["tier_id"] as? String, id)
        form.child("applies_to")?.text = "product"
        form.child("product_id")?.text = id
        let body = try XCTUnwrap(create.payload(form))
        XCTAssertNil(body["tier_id"])
        XCTAssertEqual(body["product_id"] as? String, id)
    }

    func testRealtimeOnlyAcceptsKnownInvalidations() throws {
        func parse(_ values: [String: String]) -> MacRealtime.Change? {
            guard let data = try? JSONSerialization.data(withJSONObject: values) else { return nil }
            return MacRealtime.Change(data)
        }
        XCTAssertEqual(parse(["type": "message", "conversation_id": id]), .conversation(id))
        XCTAssertEqual(parse(["type": "seen", "conversation_id": id]), .conversation(id))
        XCTAssertEqual(parse(["type": "chat", "forum_id": id, "id": id]), .chat(id))
        XCTAssertEqual(parse(["type": "community"]), .community)
        XCTAssertNil(parse(["type": "chat", "forum_id": id]))
        XCTAssertNil(parse(["type": "message", "conversation_id": "../me"]))
        XCTAssertNil(parse(["type": "open", "url": "https://example.test"]))
        XCTAssertNil(MacRealtime.Change(Data(repeating: 0, count: 4097)))
    }

    func testPrivateStreamSourceScoping() throws {
        for (name, route) in [
            ("stream-overlay", "stream-overlay"), ("stream-alerts", "alert-stream"), ("fm-obs", "fm/stream"),
        ] {
            let source = try XCTUnwrap(StreamSource(try XCTUnwrap(Routes.url("/" + name + "#" + token))))
            let request = try source.request()
            XCTAssertEqual(request.url?.path, "/v1/" + route)
            XCTAssertFalse(request.url?.absoluteString.contains(token) ?? true)
            XCTAssertNil(request.value(forHTTPHeaderField: "Cookie"))
            XCTAssertFalse(request.httpShouldHandleCookies)
            XCTAssertEqual(source.needsConfirmation, name != "stream-overlay")
            switch source.kind {
            case .alerts:
                XCTAssertEqual(request.url?.scheme, "wss")
                XCTAssertEqual(request.value(forHTTPHeaderField: "Sec-WebSocket-Protocol"), "aera-alerts, " + token)
            case .overlay: XCTAssertEqual(request.value(forHTTPHeaderField: "x-overlay-token"), token)
            case .football:
                XCTAssertEqual(request.httpMethod, "POST")
                XCTAssertEqual(try Record(data: XCTUnwrap(request.httpBody))["token"].string, token)
            default: XCTFail("Falscher Quellentyp")
            }
        }
        for link in [
            "https://example.com/stream-alerts#" + token, Routes.origin + "/stream-alerts#short",
            Routes.origin + "/fm-obs?key=" + token, Routes.origin + "/stream-shop/a/b",
        ] {
            XCTAssertNil(StreamSource(try XCTUnwrap(URL(string: link))))
        }
    }

    func testPublicSourceAndDomainResolution() throws {
        let url = try XCTUnwrap(Routes.url("/stream-shop/lina?view=community&theme=light&lang=en"))
        let source = try XCTUnwrap(StreamSource(url))
        XCTAssertTrue(source.english && source.light)
        XCTAssertFalse(source.needsConfirmation)
        XCTAssertEqual(try source.request().url?.absoluteString, Routes.origin + "/v1/episodes/panel?handle=lina")
        XCTAssertNotNil(StreamCard.qr(url))
        let domain = try XCTUnwrap(CustomCreatorDomain("https://kunst.example/beitrag/druck?token=private#secret"))
        XCTAssertEqual(domain.hostname, "kunst.example")
        XCTAssertEqual(domain.destination("lina")?.absoluteString, Routes.origin + "/c/lina/beitrag/druck")
        XCTAssertNil(domain.destination("evil.test"))
        for link in [
            "http://kunst.example", "https://user@kunst.example", "https://kunst.example:8080", "https://ovateo.com",
            "https://127.0.0.1",
        ] { XCTAssertNil(CustomCreatorDomain(link)) }
        XCTAssertEqual(CalendarSubscription.url(Routes.origin + "/v1/calendars/" + token)?.scheme, "webcals")
        XCTAssertNil(CalendarSubscription.url("https://example.test/v1/calendars/" + token))
    }

    func testPageMetricsAreOptInAndScoped() async throws {
        let api = TestTransport()
        let session = api.makeSession()
        await session.verify()
        let user = try XCTUnwrap(session.member?.id)
        let key = CreatorStatistic.preference(user)
        let prior = UserDefaults.standard.object(forKey: key)
        defer { UserDefaults.standard.set(prior, forKey: key) }
        UserDefaults.standard.set(false, forKey: key)
        await CreatorStatistic.profile("lina").send(session)
        XCTAssertFalse(api.calls.contains { $0.path == "/v1/visits" })
        UserDefaults.standard.set(true, forKey: key)
        api.responses["/v1/visits"] = "{}"
        await CreatorStatistic.football("lina", id).send(session)
        let body = try Record(data: XCTUnwrap(api.calls.last?.body))
        XCTAssertEqual(Set(body.object.keys), ["handle", "book", "page"])
        XCTAssertNil(CreatorStatistic.links("lina", "test?private=key").request)
        XCTAssertNil(CreatorStatistic.click("bogus", nil).request)
        XCTAssertEqual(CreatorStatistic.click(id, "twitch").request?.path, "/link-blocks/" + id + "/clicks")
    }
}

@MainActor final class ClubDataTests: XCTestCase {
    let base: [String: Any] = [
        "game": "FM26", "format": "ovateo.fm/1", "day": "2026-12-12", "season": "2026", "world": "world",
        "team": "team",
        "players": [
            ["id": "person", "name": "Lina", "identity": "old", "value": 800, "wage": 60, "attributes": ["speed": 10]]
        ],
        "stats": [["player": "person", "team": "team"]],
        "clubs": [["id": "club", "name": "Eintracht"]],
        "transfers": [["player": "person", "fee": 77]],
        "matches": [
            ["id": "match", "home": "Eintracht", "homeId": "team", "away": "FC", "events": [["player": "person"]]]
        ],
    ]
    func testConflictsAndStableReferences() throws {
        let packet = try ClubPacket(Record(base))
        var next = base
        next["players"] = [["id": "person", "name": "Lina", "identity": "new"]]
        next["clubs"] = [["id": "club", "name": "City"]]
        let diff = ClubPacket.conflicts(before: packet.source, after: Record(next))
        XCTAssertEqual(diff.map(\.id), ["club:club", "person"])
        let edited = try packet.remap(kind: "player", from: "person", to: "new-player")
        XCTAssertEqual(edited.source["players"].array.first?.id, "new-player")
        XCTAssertEqual(edited.source["stats"].array.first?["player"].string, "new-player")
        XCTAssertEqual(edited.source["matches"].array.first?["events"].array.first?["player"].string, "new-player")
        let team = try edited.remap(kind: "team", from: "team", to: "team2")
        XCTAssertEqual(team.source["team"].string, "team2")
        XCTAssertEqual(team.source["matches"].array.first?["homeId"].string, "team2")
        XCTAssertThrowsError(try packet.remap(kind: "team", from: "bad", to: "x"))
        XCTAssertThrowsError(try packet.remap(kind: "player", from: "person", to: "bad/value"))
    }
    func testLocalImportPrivacy() throws {
        let packet = try ClubPacket(Record(base))
        let clean = try packet.prepare(include: Set(ClubPacket.datasets), metadata: [:])
        let player = try XCTUnwrap(clean["players"].array.first)
        for key in ClubPacket.optional { XCTAssertFalse(player[key].exists) }
        XCTAssertFalse(clean["transfers"].array.first?["fee"].exists ?? true)
        let minimal = try packet.prepare(include: ["matches", "stats"], metadata: [:])
        XCTAssertTrue(minimal["stats"].array.isEmpty)
        XCTAssertTrue(minimal["players"].array.isEmpty)
        XCTAssertTrue(minimal["matches"].array.first?["events"].array.isEmpty ?? false)
        XCTAssertEqual(minimal["coverage"]["players"].string, "excluded")
        XCTAssertThrowsError(try packet.prepare(include: [], metadata: ["world": "unconfirmed"]))
        XCTAssertThrowsError(try ClubPacket(Record(["format": "unknown"])))
    }
    func testProofRouteOnlyUsesValidReaderRoles() throws {
        let link = "/c/lina/vereinsheft/basel?draft=" + TestTransport.id + "&preview="
        XCTAssertEqual(ClubPreview.link(try XCTUnwrap(Routes.url(link + "guest")))?.stand, TestTransport.id)
        XCTAssertNil(ClubPreview.link(try XCTUnwrap(Routes.url(link + "admin"))))
        XCTAssertNil(ClubPreview.link(try XCTUnwrap(Routes.url("/c/lina/vereinsheft/basel?draft=bad&preview=fan"))))
    }
}

extension ClubDataTests {
    func testDirectoryImportWaitsForStableFilesAndLimitsQueue() {
        var queue = ClubFileQueue()
        let folder = URL(fileURLWithPath: "/Example")
        let save = folder.appendingPathComponent("Match.fm")
        let now = Date.now
        queue.watch(folder)
        let first = ClubFileQueue.Signature(bytes: 40, modified: now.addingTimeInterval(-60))
        let changed = ClubFileQueue.Signature(bytes: 100, modified: now)
        queue.scan([save: first], now: now)
        XCTAssertTrue(queue.waiting.isEmpty)
        queue.scan([save: changed], now: now)
        queue.scan([save: changed], now: now.addingTimeInterval(7))
        XCTAssertTrue(queue.waiting.isEmpty)
        queue.scan([save: changed], now: now.addingTimeInterval(14))
        XCTAssertEqual(queue.waiting.first?.file, save)
        queue.advance()
        queue.scan([save: changed], now: now.addingTimeInterval(21))
        XCTAssertTrue(queue.waiting.isEmpty)
        queue.scan([save: first], now: now)
        queue.scan([save: first], now: now)
        queue.watch(nil, keepingCurrent: true)
        XCTAssertEqual(queue.waiting.first?.file, save)
        XCTAssertNil(queue.folder)
        queue.advance()
        queue.append([save, save, folder.appendingPathComponent("ignore.txt")])
        XCTAssertEqual(queue.waiting.count, 1)
        queue.advance()
        queue.append((0..<32).map { folder.appendingPathComponent(String($0) + ".json") })
        XCTAssertEqual(queue.waiting.count, 24)
    }
}

extension WebParityTests {
    func testStudioAppointmentLinks() throws {
        let mailbox = Member.Team(name: "Post", roles: ["inbox"], creatorId: id)
        for (part, endpoint) in [
            ("calls/angebote", "/booking-types"), ("anfragen/angebote", "/request-types"),
            ("calls/gruppen", "/group-sessions"), ("rundnachrichten", "/broadcasts"),
        ] {
            let route = "/studio/" + part
            XCTAssertEqual(MacNavigation.studioTool(route)?.base, endpoint)
            XCTAssertEqual(DeskLinkTarget(route + "/" + id)?.area.base, endpoint)
            let create = try XCTUnwrap(DeskLinkTarget(route + "/neu"))
            XCTAssertTrue(create.create)
            XCTAssertTrue(create.permits(isCreator: true, team: nil, roles: []))
            XCTAssertEqual(create.permits(isCreator: true, team: mailbox, roles: []), endpoint == "/broadcasts")
        }
        XCTAssertEqual(MacNavigation.studioTool("/studio/calls/zeiten")?.base, "/booking-settings")
        XCTAssertEqual(DeskLinkTarget("/studio/calls/gruppen/" + id + "/bearbeiten")?.id, id)
        XCTAssertNil(DeskLinkTarget("/studio/calls/gruppen/neu/bearbeiten"))
        XCTAssertNil(DeskLinkTarget("/studio/anfragen/neu"))
    }

    func testLinksToForumsAndSupport() throws {
        let moderator = Member.Team(name: "Community", roles: ["moderation"], creatorId: id)
        for kind in ["forum", "chat"] {
            let path = "/studio/" + kind + "/"
            let channel = try XCTUnwrap(DeskLinkTarget(path + id))
            XCTAssertEqual(channel.id, id)
            XCTAssertEqual(channel.area.path, kind == "chat" ? "/forums?kind=chat" : "/forums")
            // Moderators can open the list. Only the owner can edit an individual channel.
            XCTAssertTrue(channel.area.permits(moderator))
            XCTAssertTrue(channel.permits(isCreator: true, team: nil, roles: []))
            XCTAssertFalse(channel.permits(isCreator: true, team: moderator, roles: []))
            let create = try XCTUnwrap(DeskLinkTarget(path + "neu"))
            XCTAssertTrue(create.permits(isCreator: true, team: nil, roles: []))
            XCTAssertFalse(create.permits(isCreator: true, team: moderator, roles: []))
            XCTAssertNil(DeskLinkTarget(path + "neu/" + id))
        }
        for target in ["/admin/support", "/admin/support/" + id] {
            let link = try XCTUnwrap(DeskLinkTarget(target))
            XCTAssertTrue(link.support)
            XCTAssertTrue(link.permits(isCreator: false, team: nil, roles: ["admin"]))
            XCTAssertFalse(link.permits(isCreator: false, team: nil, roles: ["moderator"]))
            XCTAssertFalse(link.permits(isCreator: true, team: moderator, roles: ["admin"]))
        }
        XCTAssertNil(DeskLinkTarget("/admin/support/neu"))
    }
}

extension WebParityTests {
    func testCreatorAndFanNegotiation() {
        let other = UUID().uuidString.lowercased()
        XCTAssertTrue(MacCallRole.valid("creator", group: false))
        XCTAssertTrue(MacCallRole.valid("creator", group: true))
        XCTAssertFalse(MacCallRole.valid("fan", group: true))
        XCTAssertFalse(MacCallRole.valid(id, group: false))
        XCTAssertFalse(MacCallRole.valid("admin", group: false))
        XCTAssertTrue(MacCallRole.offers("creator", to: "fan", group: false))
        XCTAssertFalse(MacCallRole.offers("fan", to: "creator", group: false))
        XCTAssertTrue(MacCallRole.offers("creator", to: id, group: true))
        XCTAssertFalse(MacCallRole.offers(id, to: "creator", group: true))
        XCTAssertFalse(MacCallRole.offers(id, to: id, group: true))
        XCTAssertNotEqual(
            MacCallRole.offers(id, to: other, group: true), MacCallRole.offers(other, to: id, group: true))
    }

    func testChannelMessagesAndUploads() throws {
        let path = "/chats/" + id + "/messages"
        XCTAssertEqual(API.communityForum(path), id)
        XCTAssertEqual(API.communityForum("/forums/" + id + "/threads"), id)
        XCTAssertNil(API.communityForum("/forums/wrong/threads"))
        XCTAssertNil(API.communityForum("/chats/" + id + "/messages/" + id))
        XCTAssertEqual(ChannelMessages.page(id, parent: nil, before: nil), path)
        XCTAssertEqual(ChannelMessages.page(id, parent: id, before: id), path + "?parent_id=" + id + "&before=" + id)
        let row = Record(["reactions": [["emoji": "👏", "mine": true]]])
        XCTAssertEqual(ChannelMessages.toggle("👏", in: row)["on"] as? Bool, false)
        XCTAssertEqual(ChannelMessages.toggle("❤️", in: row)["on"] as? Bool, true)
        let body = try ChannelMessages.payload(text: "  Hallo ", files: [id], parent: id, author: " Lia ")
        XCTAssertEqual(body["author_name"] as? String, "Lia")
        XCTAssertEqual(body["parent_id"] as? String, id)
        XCTAssertEqual(Record(body)["blocks"].array.first?["content"]["text"].string, "Hallo")
        let image = try ChannelMessages.payload(text: "", files: [id], parent: nil, author: nil)
        XCTAssertNil(image["author_name"])
        XCTAssertNil(image["parent_id"])
        XCTAssertThrowsError(try ChannelMessages.payload(text: "  ", files: [], parent: nil, author: nil))
        XCTAssertThrowsError(try ChannelMessages.payload(text: "", files: [id, id], parent: nil, author: nil))
        XCTAssertThrowsError(
            try ChannelMessages.payload(text: "", files: ["1", "2", "3", "4", "5"], parent: nil, author: nil))
        XCTAssertThrowsError(
            try ChannelMessages.payload(text: String(repeating: "x", count: 4001), files: [], parent: nil, author: nil))
    }
}

extension WebParityTests {
    func testMacNotificationRegistrationAndDeliveryRoutes() throws {
        let data = Data(repeating: 0x0a, count: 32)
        XCTAssertEqual(
            MacPush.payload(data, environment: "sandbox"),
            ["token": String(repeating: "0a", count: 32), "environment": "sandbox"])
        XCTAssertNil(MacPush.payload(Data(), environment: "production"))
        XCTAssertNil(MacPush.payload(data, environment: "other"))
        for path in [
            "/postfach/" + id, "/studio/postfach/" + id, "/studio/postfach/gruppe/" + id,
            "/studio/calls/" + id, "/studio/calls/gruppen/" + id,
        ] {
            XCTAssertEqual(MacPush.destination(path)?.path, path)
        }
        for path in [
            "/studio", "/studio/postfach/neu", "/admin/konten/" + id, "/studio/calls/" + id + "?x=y",
            "//example.net/postfach", "https://example.net/postfach", "/studio/mitglieder/" + id,
        ] {
            XCTAssertNil(MacPush.destination(path), path)
        }
    }

    func testPurchaseContextBelongsOnlyToItsCreator() throws {
        let url = try XCTUnwrap(
            Routes.url(
                "/c/lina/produkt/buch?l=post&von=alex&rabatt=fr10&einladung=invite&utm_source=social&utm_medium=profile&utm_campaign=test&x=ignored"
            ))
        var context = try XCTUnwrap(PurchaseOrigin(url))
        XCTAssertTrue(context.purchaseFields(for: id).isEmpty)
        context.creatorID = id
        XCTAssertEqual(context.promo, "FR10")
        let body = Record(context.purchaseFields(for: id))
        XCTAssertEqual(body["tracking_code"].string, "post")
        XCTAssertEqual(body["referral_code"].string, "alex")
        XCTAssertEqual(body["invite_token"].string, "invite")
        XCTAssertEqual(body["utm"]["utm_campaign"].string, "test")
        XCTAssertFalse(body["utm"]["x"].exists)
        XCTAssertTrue(context.purchaseFields(for: UUID().uuidString).isEmpty)
        XCTAssertTrue(context.visitFields(for: "another").isEmpty)
        let visit = Record(context.visitFields(for: "lina"))
        XCTAssertEqual(visit["utm"]["utm_source"].string, "social")
        XCTAssertFalse(visit["utm"]["utm_campaign"].exists)
        XCTAssertFalse(visit["invite_token"].exists)
        XCTAssertNil(PurchaseOrigin(try XCTUnwrap(Routes.url("/c/lina?rabatt=1&rabatt=2")))?.promo)
        XCTAssertNil(PurchaseOrigin(try XCTUnwrap(Routes.url("/c/lina/forum/moderation"))))
    }

    func testGuestPublicNavigationAndPrivateLinks() throws {
        let session = TestTransport().makeSession()
        let publicURL = try XCTUnwrap(Routes.url("/c/lina/kurs/zeichnen"))
        session.present(publicURL, "Creator")
        XCTAssertEqual(session.destination?.url, publicURL)
        XCTAssertNil(session.signInPage)
        session.destination = nil
        session.open("/postfach", "Postfach")
        XCTAssertNil(session.destination)
        XCTAssertNotNil(session.signInPage)
        XCTAssertEqual(
            PurchaseOrigin.publicHandle(try XCTUnwrap(URL(string: "https://lina.ovateo.com/bundle/sommer"))), "lina")
        XCTAssertNil(PurchaseOrigin.publicHandle(try XCTUnwrap(URL(string: "https://lina.example.net/bundle/sommer"))))
        for path in ["/w/test", "/l/test", "/e/test", "/start?werber=test"] {
            XCTAssertEqual(PublicShortcut(try XCTUnwrap(Routes.url(path)))?.code, "test")
        }
        for path in ["/e/a/b", "/l/test#secret", "/start?werber=x%0ay", "/w/abc%23"] {
            XCTAssertNil(PublicShortcut(try XCTUnwrap(Routes.url(path))), path)
        }
    }

    func testGuestCheckoutScope() throws {
        let quote = Record(["total": ["amount_minor": 900, "currency": "CHF"], "desktop_guest_checkout": true])
        XCTAssertEqual(GuestPurchase.email(" A+Test@example.test "), "a+test@example.test")
        XCTAssertNil(GuestPurchase.email("x@example.test\nother@example.test"))
        for kind in ["product", "cart", "course", "bundle", "tier", "pass", "gift", "post", "wish", "tip"] {
            XCTAssertTrue(MacCheckout.supports(quote, method: "", kind: kind))
        }
        for kind in ["paid_message", "message_unlock", "question", "request", "booking", "group_session", "other"] {
            XCTAssertFalse(MacCheckout.supports(quote, method: "", kind: kind))
        }
    }

    func testBundledLanguagesAndAccountPreference() {
        XCTAssertEqual(MacLanguage.resolve("", account: "fr"), "fr")
        XCTAssertEqual(MacLanguage.resolve("es", account: "fr"), "es")
        XCTAssertEqual(MacLanguage.resolve("invalid", account: nil), "de")
        XCTAssertEqual(MacLanguage.options.count, 7)
        let titles = MacLanguage.options.map { MacLanguage.text("Entdecken", $0.0) }
        XCTAssertEqual(titles, ["Entdecken", "Discover", "Découvrir", "Scopri", "Descubrir", "Explorar", "Ontdekken"])
        XCTAssertEqual(MacLanguage.text("Unbekannter Schlüssel", "en"), "Unbekannter Schlüssel")
    }
}

extension WebParityTests {
    func testPortalLinksPreservePublicFiltersAndComparison() throws {
        let link = try XCTUnwrap(
            SponsorLink(
                try XCTUnwrap(
                    URL(
                        string:
                            "https://sponsoring.ovateo.com/?q=Musik&seite=2&branche=music&auswahl=lina,lina,marek,lea,leo"
                    ))))
        XCTAssertEqual(link.area, .directory)
        XCTAssertEqual(link.selection, ["lina", "marek", "lea"])
        XCTAssertEqual(link.filter.field, "music")
        XCTAssertEqual(link.page, 2)
        let offers = try XCTUnwrap(
            SponsorLink(
                try XCTUnwrap(Routes.url("/sponsoring?bereich=pakete&waehrung=EUR&preis=90.50&tage=4&sortierung=time")))
        )
        XCTAssertEqual(offers.area, .offers)
        XCTAssertTrue(offers.filter.path(packages: true).contains("max_minor=9050"))
        XCTAssertEqual(offers.filter.currency, "EUR")
        XCTAssertEqual(offers.filter.days, 4)
        XCTAssertEqual(offers.filter.sort, "time")
        XCTAssertEqual(SponsorLink(Market.share(id))?.area, .campaign(id))
        XCTAssertEqual(SponsorLink(Routes.sponsoring.appending(path: "kit/lina"))?.area, .kit("lina"))
        XCTAssertNil(SponsorLink(try XCTUnwrap(URL(string: "https://example.com/kit/lina"))))
        XCTAssertNil(SponsorLink(try XCTUnwrap(URL(string: "https://sponsoring.ovateo.com/plan?plan=no"))))
    }
    func testBriefAndLoginBoundaries() throws {
        var brief = SponsorBrief()
        XCTAssertTrue(brief.empty)
        brief.values[0] = "  Ein Projekt "
        XCTAssertEqual(brief.text(language: "de"), "Kampagnenbriefing\n\nMarke oder Produkt\nEin Projekt")
        brief.values[1] = String(repeating: "a", count: 1201)
        XCTAssertFalse(brief.valid)
        XCTAssertEqual(MacLoginLink(try XCTUnwrap(Routes.url("/registrieren")))?.destination, "/studio")
        XCTAssertEqual(
            MacLoginLink(try XCTUnwrap(Routes.url("/registrieren?als=mitglied")))?.destination, "/uebersicht")
        XCTAssertEqual(
            MacLoginLink(try XCTUnwrap(Routes.url("/anmelden?weiter=%2Fpostfach")))?.destination, "/postfach")
        XCTAssertEqual(
            MacLoginLink(try XCTUnwrap(Routes.url("/anmelden?weiter=%2F%2Fexample.org")))?.destination, "/uebersicht")
        XCTAssertNil(MacLoginLink(try XCTUnwrap(URL(string: "https://example.org/anmelden"))))
        XCTAssertEqual(MacNavigation.workspace(try XCTUnwrap(Routes.url("/admin/zugang"))), "/admin")
    }
}

extension WebParityTests {
    func testEveryWebPageHasANativeLinkHandler() throws {
        let inventory = try XCTUnwrap(
            Bundle(for: WebParityTests.self).url(forResource: "WebPages", withExtension: "json"))
        let paths = try JSONDecoder().decode([String].self, from: Data(contentsOf: inventory))
        XCTAssertGreaterThanOrEqual(paths.count, 160)
        for pattern in paths {
            let parts = pattern.split(separator: "/").map { segment -> String in
                switch segment {
                case "[handle]": "lina"
                case "[slug]": "beispiel"
                case "[code]": "sample"
                case "[[...bereich]]": "sicherheit"
                case "[[...path]]": "artikel/umfrage"
                default: segment.hasPrefix("[") ? id : String(segment)
                }
            }
            var path = "/" + parts.joined(separator: "/")
            if [
                "/einwilligung", "/einwilligung/auszahlung", "/abmelden", "/warteliste", "/einladung", "/anmelden/link",
                "/stream-freigabe", "/stream-alerts", "/stream-overlay", "/fm-obs",
            ].contains(path) {
                path += "#" + token
            }
            XCTAssertTrue(MacLinks.accepts(try XCTUnwrap(Routes.url(path))), pattern)
        }
    }
    func testHelpBooksAndMovieChapters() throws {
        for (language, _) in MacLanguage.options {
            let book = try XCTUnwrap(HelpBook.all[language])
            XCTAssertEqual(book.articles.count, 41)
            XCTAssertEqual(book.topics.count, 11)
            XCTAssertEqual(book.guides.count, 6)
            XCTAssertFalse(book.captions.isEmpty)
            XCTAssertFalse(book.results("MFA").isEmpty)
            for article in book.articles {
                XCTAssertTrue(MacLinks.accepts(try XCTUnwrap(Routes.url(article.path))), article.path)
                XCTAssertFalse(article.steps.isEmpty)
                if let movie = article.video {
                    XCTAssertEqual(article.steps.count, movie.times.count, article.slug)
                    XCTAssertTrue(movie.times.allSatisfy { 0 <= $0 && $0 < movie.duration })
                    XCTAssertEqual(movie.url(language, music: false)?.host, Routes.host)
                }
            }
        }
        XCTAssertEqual(HelpRoute(try XCTUnwrap(Routes.url("/hilfe/artikel/umfrage")))?.slug, "umfrage")
        XCTAssertEqual(HelpRoute(try XCTUnwrap(URL(string: "https://help.ovateo.com/suche?q=2FA")))?.query, "2FA")
        XCTAssertNil(HelpRoute(try XCTUnwrap(URL(string: "https://example.org/hilfe"))))
    }
    func testGuestWaitlistAndGiftLinks() throws {
        let link = try XCTUnwrap(MacPrivateLink(try XCTUnwrap(Routes.url("/warteliste#" + token))))
        let join = try link.request(.join)
        XCTAssertEqual(join.url?.path, "/v1/waitlist/confirm")
        XCTAssertNil(join.value(forHTTPHeaderField: "Cookie"))
        XCTAssertEqual(try link.request(.leave).url?.path, "/v1/waitlist/leave")
        XCTAssertThrowsError(try link.request(.view))
        XCTAssertTrue(MacLinks.publicInvitation(try XCTUnwrap(Routes.url("/geschenk/sample"))))
        XCTAssertFalse(MacLinks.publicInvitation(try XCTUnwrap(Routes.url("/geschenk/sample/redeem"))))
    }
}

extension WebParityTests {
    func testCompactPublicViewsInFrench() async throws {
        let api = TestTransport()
        let session = api.makeSession()
        api.responses["/v1/sponsoring?page=1"] =
            #"{"items":[{"name":"Lina","handle":"lina","fields":["art"],"pitch":"Création"}],"more":false}"#
        let comparison = try XCTUnwrap(SponsorLink(try XCTUnwrap(Routes.url("/sponsoring?auswahl=lina,joel,mona"))))
        let help = try XCTUnwrap(HelpRoute(try XCTUnwrap(Routes.url("/hilfe/artikel/studio"))))
        let window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 580, height: 550), styleMask: [.titled, .resizable],
            backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        defer { window.close() }
        let screens = [
            AnyView(SponsorDirectory(link: comparison)), AnyView(MacHelp()), AnyView(MacHelp(route: help)),
            AnyView(
                CheckoutView(
                    creatorID: id, kind: "product", item: Record(["id": id, "title": "Album"]),
                    price: Record(["currency": "CHF", "amount_minor": 900]))),
        ]
        // The globe sits in a sidebar row. Its intrinsic size is independent of the detail column.
        let menu = NSHostingView(rootView: LanguageMenu().environment(\.locale, Locale(identifier: "fr")))
        XCTAssertGreaterThan(menu.fittingSize.height, 0)
        XCTAssertLessThanOrEqual(menu.fittingSize.width, 44)
        for screen in screens {
            let view = NSHostingView(
                rootView: NavigationStack { screen }
                    .environment(session).environment(MacNavigation()).environment(
                        Community(api: session.api, shelf: session.shelf)
                    )
                    .environment(\.locale, Locale(identifier: "fr")))
            window.contentView = view
            view.layoutSubtreeIfNeeded()
            try await Task.sleep(for: .milliseconds(80))
            XCTAssertGreaterThan(view.bounds.height, 450)
            XCTAssertLessThanOrEqual(view.bounds.width, 580)
        }
    }
}
