import XCTest
@testable import Ovateo

@MainActor final class TestTransport: Transport {
    struct Call { let method: HTTPMethod; let path: String; let body: Data? }
    var calls: [Call] = []
    var respond: ((Call) throws -> Data?)?
    var imageData: [String: Data] = [:]
    var marker: String? = "first"
    var erased = false
    var failures: [String: APIError] = [:]
    static let id = "07a2a312-3e13-7e25-aafb-0ffbbf36f62c"
    static let creator = #"{"id":"c","name":"Lina Keller","handle":"lina","following":false,"creator_types":["art"],"bio":"Hinter den Kulissen meiner Siebdruckwerkstatt in Basel."}"#
    static let post = """
    {"id":"\(id)","slug":"druck","title":"Ein Motiv, drei Farben","type":"text","published_at":"2026-11-06T13:10:00.000Z","has_access":true,"media":[],"blocks":[{"content":{"text":"Wie ich meine Farben mische und die ersten Abzüge kontrolliere."}}],"reactions":[{"emoji":"❤️","count":8,"mine":false}],"comment_count":3}
    """
    static let book = """
    {"id":"\(id)","slug":"druck","title":"Ein Motiv, drei Farben","creator":\(creator),"updated_at":"2026-11-04T10:00:00.000Z"}
    """
    var responses: [String: String] = [
        "/v1/me": #"{"id":"alice","email":"ich@example.test","display_name":"Liv Meier","mfa_required":false,"creator_id":"mine"}"#,
        "/v1/feed?limit=10": "{\"items\":[{\"post\":\(post),\"creator\":\(creator)}]}",
        "/v1/creators?suggested=true&limit=6": "{\"items\":[\(creator)]}",
        "/v1/creators?limit=24": "{\"items\":[\(creator)],\"types\":[\"art\"]}",
        "/v1/creators/lina": "{\"creator\":\(creator),\"post_count\":1,\"messages_enabled\":true,\"forum_enabled\":true,\"chat_enabled\":false}",
        "/v1/creators/lina/posts?limit=10": "{\"items\":[\(post)]}",
        "/v1/library/creators": #"{"items":[]}"#,
        "/v1/library/reading-list": #"{"items":[]}"#,
        "/v1/library?limit=24": "{\"items\":[\(book)]}",
        "/v1/conversations?as=fan&filter=all&groups=1&limit=24": """
        {"items":[{"id":"d","creator":\(creator),"unread":true,"blocked":false,"last_message":{"body":"Die Drucke sind fertig!"}}],
        "groups":[{"id":"g","name":"Atelier","creator":"Lina","unread":2,"invited":false,"encrypted":true,"body":"vertraulich"}]}
        """,
        "/v1/fm/index?status=1": #"{"enabled":true}"#,
        "/v1/community-notices?limit=1": #"{"items":[],"unread":4}"#,
        "/v1/conversations?as=fan&filter=unread&limit=1&groups=1": #"{"items":[],"groups":[]}"#
    ]
    var actions = [AuthAction]()
    var authResult = Data()
    func authenticate(_ action: AuthAction) async throws -> Data {
        actions.append(action)
        return authResult
    }
    func sessionMarker() async -> String? { marker }
    func erase() async { erased = true; marker = nil }
    func request(_ path: String, method: HTTPMethod, body: Data?, key: String?) async throws -> Data {
        let call = Call(method: method, path: path, body: body)
        calls.append(call)
        if let data = try respond?(call) { return data }
        if let error = failures[path] { throw error }
        if method != .get { return Data((responses[path] ?? "").utf8) }
        if let image = imageData[path] { return image }
        guard let reply = responses[path] else { throw APIError.service(404, nil) }
        return Data(reply.utf8)
    }
    func makeSession() -> Session {
        let root = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString, directoryHint: .isDirectory)
        return Session(transport: self, shelf: OfflineShelf(root: root))
    }
}

@MainActor final class MemberTests: XCTestCase {
    func testHostedPurchaseRequiresReviewedAmountAndStripeURL() throws {
        let total: [String: Any] = ["currency": "CHF", "amount_minor": 1200]
        let reviewed = Record(["desktop_checkout": true, "total": total])
        let checkout = try StripeFlow.hostedInfo(reviewed)
        XCTAssertEqual(checkout["platform"] as? String, "ios")
        XCTAssertEqual(checkout["currency"] as? String, "CHF")
        XCTAssertEqual(checkout["amount_minor"] as? Int, 1200)
        XCTAssertThrowsError(try StripeFlow.hostedInfo(Record(["total": total])))
        let valid = "https://checkout.stripe.com/c/pay/cs_test_123#confirmation"
        var order: [String: Any] = ["checkout_url": valid, "requires_payment": true, "uses_saved_method": false,
                                    "checkout_token": "test-token", "total": total, "client_secret": NSNull()]
        XCTAssertEqual(try StripeFlow.checkoutURL(Record(order), reviewed: reviewed).absoluteString, valid)
        for invalid in ["http://checkout.stripe.com/c/pay/cs_1", "https://checkout.stripe.com.evil.example/c/pay/cs_1",
                        "https://user@checkout.stripe.com/c/pay/cs_1", "https://checkout.stripe.com/c/pay/pi_1",
                        "https://checkout.stripe.com:1234/c/pay/cs_1"] {
            order["checkout_url"] = invalid
            XCTAssertThrowsError(try StripeFlow.checkoutURL(Record(order), reviewed: reviewed))
        }
        order["checkout_url"] = valid
        order["client_secret"] = "cs_test_123_secret_456"
        XCTAssertThrowsError(try StripeFlow.checkoutURL(Record(order), reviewed: reviewed))
        order["client_secret"] = nil
        order["total"] = ["currency": "EUR", "amount_minor": 1200]
        XCTAssertThrowsError(try StripeFlow.checkoutURL(Record(order), reviewed: reviewed))
        order["total"] = ["currency": "CHF", "amount_minor": 1201]
        XCTAssertThrowsError(try StripeFlow.checkoutURL(Record(order), reviewed: reviewed))
    }

    func testTrialPriceAndReturnAreChecked() throws {
        func offer(_ amount: Int) -> Record {
            Record(["total": ["currency": "CHF", "amount_minor": 0],
                    "trial": ["days": 7, "then": ["currency": "CHF", "amount_minor": amount]]])
        }
        XCTAssertTrue(StripeFlow.sameQuote(offer(1200), offer(1200)))
        XCTAssertFalse(StripeFlow.sameQuote(offer(1200), offer(1201)))
        XCTAssertTrue(StripeFlow.handle(try XCTUnwrap(URL(string: "com.ovateo.members.payment://checkout/return"))))
        XCTAssertFalse(StripeFlow.handle(try XCTUnwrap(URL(string: "com.ovateo.members.payment://checkout/return?paid=true"))))
        XCTAssertFalse(StripeFlow.handle(try XCTUnwrap(URL(string: "com.ovateo.mac://payment/return"))))
    }

    func testPaymentSheetRejectsCheckoutSecret() async {
        do {
            _ = try await StripeFlow.confirmSetup("cs_test_123_secret_456")
            XCTFail("Checkout-Sessions sind keine SetupIntents")
        } catch PaymentIssue.unavailable {
        } catch {
            XCTFail("Unerwarteter Fehler: \(error)")
        }
    }

    func testNotificationLinkOpensTheTabAndPreservesCallLinks() async throws {
        let session = TestTransport().makeSession()
        await session.verify()
        let device = session.push
        XCTAssertFalse(device.foregroundNotification("/mitteilungen"))
        device.received("/studio")
        XCTAssertNil(device.pendingURL)
        XCTAssertEqual(device.revision, 0)
        device.received("/mitteilungen")
        XCTAssertEqual(device.revision, 1)
        session.present(try XCTUnwrap(device.pendingURL), "Ovateo")
        XCTAssertTrue(session.showNotices)
        XCTAssertNil(session.destination)
        session.showNotices = false
        let call = try XCTUnwrap(Routes.pushTarget("/calls/123"))
        session.present(call, "Ovateo")
        XCTAssertFalse(session.showNotices)
        XCTAssertEqual(session.destination?.url, call)
    }

    func testAccountGateAndSecondFactor() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        transport.marker = nil
        await session.verify()
        XCTAssertEqual(session.phase, .signedOut)
        XCTAssertTrue(transport.calls.isEmpty)
        session.open("/postfach", "Postfach")
        XCTAssertNil(session.destination)
        session.signInPage = .register
        XCTAssertNil(session.destination)
        transport.marker = "session"
        transport.responses["/v1/me"] = #"{"id":"alice","email":"ich@example.test","mfa_required":true}"#
        await session.verify()
        XCTAssertNil(session.member)
        XCTAssertEqual(session.phase, .confirmation)
        session.signInPage = .code
        XCTAssertNil(session.destination)
        transport.responses["/v1/me"] = #"{"id":"alice","email":"ich@example.test","mfa_required":false}"#
        await session.verify()
        XCTAssertEqual(session.phase, .signedIn)
        XCTAssertNil(session.destination)
        session.open("/studio", "Studio")
        XCTAssertNil(session.destination)
        session.open("/postfach", "Postfach")
        XCTAssertNotNil(session.destination)
        transport.failures["/v1/me"] = .expired
        await session.verify()
        XCTAssertEqual(session.phase, .signedOut)
        XCTAssertNil(session.member)
        XCTAssertNil(session.destination)
    }

    func testLogoutRevokesAndAlsoClearsOnFailure() async {
        for failure in [nil, APIError.service(503, nil)] {
            let transport = TestTransport()
            let session = transport.makeSession()
            await session.verify()
            transport.failures["/v1/auth/sign-out"] = failure
            await session.logout()
            XCTAssertTrue(transport.erased)
            XCTAssertEqual(transport.calls.last?.path, "/v1/auth/sign-out")
            XCTAssertEqual(transport.calls.last?.method, .post)
            XCTAssertEqual(session.phase, .signedOut)
            XCTAssertEqual(session.issue != nil, failure != nil)
        }
    }

    func testMemberRoutes() throws {
        let areas = MemberLink.info + MemberLink.settings + MemberLink.activity
        for path in areas.map(\.path) + ["/postfach/gruppe/g", "/mein-heft", "/bibliothek/produkt/p", "/mitteilungen", "/anfragen/neu/a/b", "/c/lina/forum", "/bibliothek/podcasts", "/c/lina/beitrag/a"] {
            XCTAssertTrue(Routes.allowed(try XCTUnwrap(Routes.url(path))), path)
        }
        for path in ["/", "/studio", "/team", "/admin", "/start", "/seite", "/konto/seite", "/konto/%73eite", "/c/lina/studio", "/v1/creators/me", "/registrieren"] {
            let url = try XCTUnwrap(Routes.url(path))
            XCTAssertFalse(Routes.allowed(url), path)
        }
        for url in ["https://ovateo.com.evil.test/konto", "http://ovateo.com/konto", "https://user@ovateo.com/konto", "https://ovateo.com:444/konto", "https://lina.ovateo.com/studio", "https://ovateo.com/%2e%2e/studio"] {
            XCTAssertFalse(Routes.allowed(try XCTUnwrap(URL(string: url))), url)
        }
        XCTAssertNil(Routes.url("//evil.test"))
        XCTAssertTrue(Routes.sponsoringPortal(Routes.sponsoring))
        XCTAssertTrue(Routes.sponsoringPortal(try XCTUnwrap(URL(string: "https://sponsoring.ovateo.com/kit/lina"))))
        XCTAssertFalse(Routes.sponsoringPortal(try XCTUnwrap(URL(string: "https://sponsoring.ovateo.com/konto"))))
        XCTAssertFalse(Routes.sponsoringPortal(try XCTUnwrap(URL(string: "http://sponsoring.ovateo.com/"))))
        XCTAssertNil(Routes.memberLink("https://sponsoring.ovateo.com/"))
        XCTAssertNil(Routes.memberLink("https://sponsoring.ovateo.com/kit/lina"))
        XCTAssertTrue(Routes.allowed(try XCTUnwrap(URL(string: "https://lina.ovateo.com/forum/thema"))))
        XCTAssertFalse(Routes.allowed(try XCTUnwrap(Routes.url("/anmelden"))))
    }

    func testInvitationAndGiftLinks() {
        for path in ["/geschenk/ABC", "/einladung#ABC", "/c/lin/beitrag/druck", "/postfach/gruppe/123"] {
            XCTAssertNotNil(Routes.memberLink(Routes.origin + path))
        }
        for path in ["/admin", "/v1/me/payments/123/receipt", "/anmelden/link#abc", "/konto/seite", "/studio"] {
            XCTAssertNil(Routes.memberLink(Routes.origin + path))
        }
        XCTAssertNil(Routes.memberLink("https://ovateo.com.example.test/geschenk/abc"))
    }

    func testOnlyTrustedMagicLinksAndNoRedirectFromEmail() {
        let valid = "https://ovateo.com/anmelden/link?weiter=%2Fstudio#abc-Z_12"
        XCTAssertEqual(Routes.signInLink(valid)?.absoluteString, "https://ovateo.com/anmelden/link?weiter=%2Fuebersicht#abc-Z_12")
        for value in ["https://ovateo.com/anmelden/link", "https://ovateo.com.evil.test/anmelden/link#abc",
                      "https://ovateo.com@evil.test/anmelden/link#abc", "http://ovateo.com/anmelden/link#abc",
                      "https://lina.ovateo.com/anmelden/link#abc", "https://ovateo.com/admin#abc", valid + "&other"] {
            XCTAssertNil(Routes.signInLink(value))
        }
    }

    func testCSRFAndCookieIsolation() throws {
        func cookie(_ domain: String, _ key: String, _ value: String) throws -> HTTPCookie {
            try XCTUnwrap(HTTPCookie(properties: [.domain: domain, .path: "/", .name: key, .value: value, .secure: "TRUE"]))
        }
        let cookies = try [cookie(".ovateo.com", "session", "local"), cookie("ovateo.com", "csrf", "verified"),
                           cookie("foreign.test", "tracking", "foreign"), cookie("sub.ovateo.com", "test", "other")]
        let request = try OvateoTransport.makeRequest("/v1/creators/lina/follow", method: .post, body: Data(), cookies: cookies)
        XCTAssertEqual(request.value(forHTTPHeaderField: "X-CSRF-Token"), "verified")
        XCTAssertEqual(request.value(forHTTPHeaderField: "Origin"), "https://ovateo.com")
        let sent = try XCTUnwrap(request.value(forHTTPHeaderField: "Cookie"))
        XCTAssertTrue(sent.contains("session=local"))
        XCTAssertFalse(sent.contains("foreign"))
        XCTAssertFalse(sent.contains("other"))
        XCTAssertThrowsError(try OvateoTransport.makeRequest("/v1/me", method: .delete, body: nil, cookies: []))
        XCTAssertThrowsError(try OvateoTransport.makeRequest("//evil.test", method: .get, body: nil, cookies: cookies))
    }

    func testFollowAndConsentOnlyAfterSuccess() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        let community = Community(api: session.api, shelf: session.shelf)
        let creator = Creator(id: "c", handle: "lina", name: "Lina")
        let path = "/v1/creators/lina/follow"
        transport.failures[path] = .service(403, nil)
        await community.follow(creator, active: true)
        XCTAssertFalse(community.following(creator))
        XCTAssertNotNil(community.failure)
        transport.failures[path] = nil
        await community.follow(creator, active: true)
        XCTAssertTrue(community.following(creator))
        XCTAssertFalse(community.email(creator))
        let follow = try XCTUnwrap(transport.calls.last { $0.path == path })
        XCTAssertEqual(follow.method, .post)
        XCTAssertEqual(try JSONDecoder().decode([String: Bool].self, from: XCTUnwrap(follow.body)), ["email_opt_in": false])
        await community.follow(creator, active: true, email: true)
        XCTAssertTrue(community.email(creator))
        await community.follow(creator, active: false)
        XCTAssertFalse(community.following(creator))
        XCTAssertFalse(community.email(creator))
        XCTAssertEqual(transport.calls.last { $0.path == path }?.method, .delete)
    }

    func testPaginationSearchAndAccess() async throws {
        let transport = TestTransport()
        let api = API(transport)
        let path = Routes.query("/creators", [("query", "Musik + Kunst & mehr"), ("types", "music"), ("nil", nil)])
        XCTAssertEqual(path, "/creators?query=Musik%20%2B%20Kunst%20%26%20mehr&types=music")
        transport.responses["/v1" + path] = "{\"items\":[\(TestTransport.creator)],\"next_cursor\":\"first\"}"
        transport.responses["/v1" + path + "&cursor=first"] = "{\"items\":[\(TestTransport.creator),{\"id\":\"2\",\"handle\":\"bea\",\"name\":\"Bea\"}]}"
        let list = Paged<Creator>()
        await list.fetch(api, path: path)
        XCTAssertEqual(list.cursor, "first")
        await list.fetch(api, path: path, more: true)
        XCTAssertEqual(list.items.map(\.name), ["Lina Keller", "Bea"])
        XCTAssertNil(list.cursor)
        transport.responses["/v1/posts"] = TestTransport.post.replacingOccurrences(of: "\"has_access\":true", with: "\"has_access\":false")
        let post: Post = try await api.get("/posts")
        XCTAssertTrue(post.summary.isEmpty)
        XCTAssertNil(post.cover)
    }

    func testMemberReactionsAndPollsOnlyChangeAfterServerResponse() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        let community = Community(api: session.api, shelf: session.shelf)
        let poll = #"{"question":"Welches Motiv?","multiple_choice":false,"options":[{"id":"a","label":"Berg"},{"id":"b","label":"Meer"}],"my_option_ids":[]}"#
        transport.responses["/v1/posts"] = String(TestTransport.post.dropLast()) + ",\"poll\":" + poll + "}"
        let post: Post = try await session.api.get("/posts")
        let path = "/v1/posts/" + post.id + "/reaction"
        transport.failures[path] = .service(403, nil)
        await community.toggleReaction("❤️", on: post)
        XCTAssertNil(community.reactions[post.id])
        transport.failures[path] = nil
        community.failure = nil
        await community.toggleReaction("❤️", on: post)
        XCTAssertEqual(community.reactions[post.id]?.first?.count, 9)
        XCTAssertEqual(transport.calls.last?.method, .put)
        await community.toggleReaction("❤️", on: post)
        XCTAssertEqual(community.reactions[post.id]?.first?.count, 8)
        XCTAssertEqual(transport.calls.last?.method, .delete)
        let before = transport.calls.count
        await community.vote(["a", "b"], on: post)
        await community.vote(["wrong"], on: post)
        XCTAssertEqual(transport.calls.count, before)
        transport.responses["/v1/posts/" + post.id + "/vote"] = poll.replacingOccurrences(of: "[]", with: #"["b"]"#)
        await community.vote(["b"], on: post)
        XCTAssertEqual(community.polls[post.id]?.myOptionIds, ["b"])
        XCTAssertNil(community.failure)
    }

    func testInboxAndLibraryContract() async throws {
        let transport = TestTransport()
        let api = API(transport)
        let inbox: Inbox = try await api.get("/conversations?as=fan&filter=all&groups=1&limit=24")
        XCTAssertEqual(inbox.items.first?.lastMessage?.body, "Die Drucke sind fertig!")
        XCTAssertEqual(inbox.groups?.first?.preview, "Verschlüsselte Gruppe")
        let privateMessage = Conversation.Message(body: "privat", seal: "geschützt")
        XCTAssertEqual(privateMessage.preview, "Verschlüsselte Nachricht")
        transport.responses["/v1/library"] = """
        {"items":[{"kind":"course","id":"x","creator":\(TestTransport.creator),"title":"Farbe","slug":"farbe","lessons":10,"lessons_done":7},
        {"kind":"product","id":"y","creator":\(TestTransport.creator),"title":"Buch","slug":"buch"},\(TestTransport.book)]}
        """
        let books: Page<Ovateo.LibraryItem> = try await api.get("/library")
        XCTAssertEqual(books.items[0].fraction, 0.7)
        XCTAssertEqual(books.items.map(\.path), ["/bibliothek/kurs/x", "/bibliothek/produkt/y", "/c/lina/beitrag/druck"])
    }

    func testBookmarkAndOfflineRights() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        await session.verify()
        let shelf = session.shelf
        let members = Community(api: session.api, shelf: shelf)
        transport.responses["/v1/library/reading-list"] = "{\"items\":[\(TestTransport.book)]}"
        await members.toggleBookmark(TestTransport.id)
        XCTAssertTrue(transport.calls.contains { $0.method == .put && $0.path.hasSuffix(TestTransport.id) })
        let item = try XCTUnwrap(members.saved.first)
        transport.responses["/v1/creators/lina/posts?slug=druck"] = """
        {"items":[{"id":"\(item.id)","title":"Ein Motiv","has_access":true,"media":[{"kind":"image","id":"test"}],"blocks":[{"kind":"paragraph","content":{"text":"Einleitung"}}]}]}
        """
        transport.responses["/v1/images/test/display"] = "picture"
        await shelf.save(item, api: session.api)
        let path = try XCTUnwrap(shelf.article(item), shelf.error ?? "Download")
        XCTAssertTrue(try String(contentsOf: path, encoding: .utf8).contains("bild-0.jpg"))
        XCTAssertTrue(FileManager.default.fileExists(atPath: path.deletingLastPathComponent().appending(path: "bild-0.jpg").path))
        transport.responses["/v1/library/reading-list"] = #"{"items":[]}"#
        await members.toggleBookmark(item.id)
        XCTAssertTrue(transport.calls.contains { $0.method == .delete && $0.path.hasSuffix(item.id) })
        XCTAssertTrue(members.saved.isEmpty)
        XCTAssertFalse(FileManager.default.fileExists(atPath: path.path))
        await shelf.save(item, api: session.api)
        shelf.restore(for: "other-session")
        XCTAssertNil(shelf.article(item))
        XCTAssertFalse(FileManager.default.fileExists(atPath: path.path))
    }
}
