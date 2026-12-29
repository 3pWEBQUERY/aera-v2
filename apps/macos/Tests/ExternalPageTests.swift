import SwiftUI
import XCTest

@testable import Ovateo

/// No fallback transport. Each private action and every stream read must be present in this local fixture.
@MainActor private final class ExternalFixture {
    var requests: [URLRequest] = []
    var status = 200
    var reply = "{}"
    func exchange(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        requests.append(request)
        let url = try XCTUnwrap(request.url)
        XCTAssertFalse(request.httpShouldHandleCookies)
        XCTAssertNil(request.value(forHTTPHeaderField: "Cookie"))
        XCTAssertNil(request.value(forHTTPHeaderField: "Authorization"))
        XCTAssertNil(url.fragment)
        let http = try XCTUnwrap(HTTPURLResponse(url: url, statusCode: status, httpVersion: nil, headerFields: nil))
        return (Data(reply.utf8), http)
    }
}

extension ProfilePresentationTests {
    func testExternalPageWindows() async throws {
        let inventory = try XCTUnwrap(
            Bundle(for: WebParityTests.self).url(forResource: "WebPages", withExtension: "json"))
        let paths = try JSONDecoder().decode([String].self, from: Data(contentsOf: inventory))
        let transport = TestTransport()
        let session = transport.makeSession()
        let navigation = MacNavigation()
        let key = String(repeating: "a", count: 43)
        var visited: Set<String> = []
        let privatePages: [(String, String?, String)] = [
            ("/abmelden", nil, "{}"),
            ("/warteliste", nil, "{}"),
            ("/einwilligung", "/v1/guardian-consents/view", #"{"handle":"lina","status":"requested"}"#),
            ("/einwilligung/auszahlung", "/v1/guardian-payouts/view", #"{"status":"verifying"}"#),
            (
                "/termin", "/v1/link-bookings/view",
                #"{"title":"Treffen","status":"booked","time_zone":"Europe/Zurich","starts_at":"2030-02-09T12:00:00Z"}"#
            ),
            (
                "/stream-freigabe", "/v1/stream-moderation",
                #"{"pending":[{"name":"Liv","message":"Hallo!","id":"07a2a312-3e13-7e25-aafb-0ffbbf36f62c"}]}"#
            ),
        ]
        for (path, expected, reply) in privatePages {
            let url = try XCTUnwrap(Routes.url(path + "#" + key))
            let link = try XCTUnwrap(MacPrivateLink(url))
            let fixture = ExternalFixture()
            fixture.reply = reply
            let page = MacPrivatePage(link, exchange: fixture.exchange)
            try await show(AnyView(PrivateLinkView(page: page)), session: session, name: path, width: 600, save: false)
            visited.insert(path)
            guard let expected else {
                // Waitlist and unsubscribe must not commit or read anything on open.
                XCTAssertTrue(fixture.requests.isEmpty, path)
                continue
            }
            let request = try XCTUnwrap(fixture.requests.first, path)
            XCTAssertEqual(request.url?.path, expected)
            XCTAssertTrue(fixture.requests.allSatisfy { $0.url?.path == expected })
            XCTAssertTrue(page.data.exists, path)
            XCTAssertNil(page.issue)
            if link.kind == .moderation {
                XCTAssertEqual(request.httpMethod, "GET")
                XCTAssertEqual(request.value(forHTTPHeaderField: "x-moderation-token"), key)
                XCTAssertEqual(page.data["pending"].array.first?.id, TestTransport.id)
            } else {
                XCTAssertEqual(request.httpMethod, "POST")
                XCTAssertEqual(try Record(data: XCTUnwrap(request.httpBody))["token"].string, key)
            }
            XCTAssertEqual(page.canContinuePayout, link.kind == .payout)
        }

        let emailURL = try XCTUnwrap(Routes.url("/anmelden/link?weiter=%2Fstudio#" + key))
        let email = try XCTUnwrap(MacEmailLink(emailURL))
        try await show(
            AnyView(MacEmailLinkView(link: email).environment(navigation)),
            session: session, name: "mail", width: 520, save: false)
        visited.insert(emailURL.path)
        XCTAssertEqual(email.destination, "/studio")
        XCTAssertNil(navigation.afterLogin)
        XCTAssertTrue(transport.actions.isEmpty)

        // Web posts to the opener. The Mac uses the registered sign-in view for guests
        // and applies the verified destination directly when an account is available.
        let callback = try XCTUnwrap(Routes.url("/anmelden/fertig?weiter=%2Fregie"))
        let login = try XCTUnwrap(MacLoginLink(callback))
        login.activate(callback, session: session, navigation: navigation)
        XCTAssertEqual(session.signInPage, .email)
        XCTAssertEqual(navigation.afterLogin, "/regie")
        transport.responses["/v1/auth/providers"] = #"{"apple":true,"google":true}"#
        try await show(AnyView(MacSignIn(register: false)), session: session, name: "callback", width: 600, save: false)
        XCTAssertTrue(transport.calls.contains { $0.path == "/v1/auth/providers" })
        XCTAssertTrue(transport.actions.isEmpty)
        visited.insert(callback.path)
        session.signInPage = nil

        let invitation = try XCTUnwrap(Routes.url("/einladung#" + key))
        XCTAssertTrue(MacLinks.publicInvitation(invitation))
        transport.responses["/v1/invites/" + key] =
            "{\"kind\":\"win_back\",\"percent_off\":20,\"duration_months\":3,\"creator\":\(TestTransport.creator)}"
        try await show(
            AnyView(LinkedContent(url: invitation, title: "Einladung")),
            session: session, name: "invite", width: 710, save: false)
        XCTAssertTrue(transport.calls.contains { $0.path == "/v1/invites/" + key })
        visited.insert(invitation.path)
        let profile = try XCTUnwrap(MacInvitation.destination(handle: "lina", token: key))
        XCTAssertEqual(PurchaseOrigin(profile)?.invitation, key)
        XCTAssertNil(MacInvitation.destination(handle: "../profil", token: key))

        let streams: [(String, String?, String)] = [
            ("/stream-alerts#" + key, nil, "{}"),
            ("/fm-obs#" + key, nil, "{}"),
            ("/stream-overlay#" + key, "/v1/stream-overlay", #"{"kind":"top","period":"week","items":[]}"#),
            ("/stream-shop/lina", "/v1/episodes/signal", #"{"signal":{"title":"Shop"}}"#),
            (
                "/stream-shop/lina?view=community&lang=en&theme=light", "/v1/episodes/panel",
                #"{"panel":{"title":"Community","mode":"poll","question":"What?","choices":[{"label":"A","votes":1}]}}"#
            ),
        ]
        for (path, expected, reply) in streams {
            let url = try XCTUnwrap(Routes.url(path))
            let source = try XCTUnwrap(StreamSource(url))
            let fixture = ExternalFixture()
            fixture.reply = reply
            let reader = StreamReader(exchange: fixture.exchange)
            let streamNavigation = MacNavigation()
            streamNavigation.stream = source
            try await show(
                AnyView(StreamWindow(reader: reader).environment(streamNavigation)),
                session: session, name: url.path, width: 750, save: false
            ) { _ in
                XCTAssertEqual(source.needsConfirmation, expected == nil)
                guard let expected else {
                    XCTAssertTrue(fixture.requests.isEmpty)
                    XCTAssertNil(reader.issue)
                    XCTAssertFalse(reader.row.exists)
                    return
                }
                let request = try XCTUnwrap(fixture.requests.first)
                XCTAssertEqual(request.url?.path, expected)
                XCTAssertNil(reader.issue)
                if source.kind == .overlay {
                    XCTAssertEqual(request.value(forHTTPHeaderField: "x-overlay-token"), key)
                    XCTAssertEqual(StreamCard(source: source, row: reader.row).overlayTitle, "Top der Woche")
                } else {
                    XCTAssertEqual(request.url?.query, "handle=lina")
                    XCTAssertEqual(reader.row["title"].string, source.kind == .shop ? "Shop" : "Community")
                    XCTAssertEqual(source.english && source.light, source.kind == .community)
                }
            }
            visited.insert(source.handle.isEmpty ? url.path : "/stream-shop/[handle]")
        }
        XCTAssertTrue(visited.isSubset(of: Set(paths)))
        XCTAssertEqual(visited.count, 13)
        XCTAssertTrue(transport.actions.isEmpty)
        XCTAssertTrue(transport.calls.allSatisfy { $0.method == .get })
    }

    func testExternalEmailTransitionAndPrivateExpiryUseOnlyFixtures() async throws {
        let api = TestTransport()
        let session = api.makeSession()
        let navigation = MacNavigation()
        let unsafe = try XCTUnwrap(Routes.url("/anmelden/link?weiter=%2Fregie&weiter=%2Fstudio#sample"))
        XCTAssertNil(MacEmailLink(unsafe)?.destination)
        let mail = try XCTUnwrap(MacEmailLink(XCTUnwrap(Routes.url("/anmelden/link?weiter=%2Fstudio#sample"))))
        try await mail.confirm(session, navigation: navigation)
        XCTAssertEqual(session.member?.id, "alice")
        XCTAssertEqual(navigation.afterLogin, "/studio")
        XCTAssertEqual(api.actions.count, 1)
        let callback = try XCTUnwrap(Routes.url("/anmelden/fertig?weiter=%2Fregie"))
        try XCTUnwrap(MacLoginLink(callback)).activate(callback, session: session, navigation: navigation)
        XCTAssertEqual(navigation.selection, "/regie")
        let link = try XCTUnwrap(MacPrivateLink(XCTUnwrap(Routes.url("/einwilligung/auszahlung#sample"))))
        let fixture = ExternalFixture()
        let page = MacPrivatePage(link, exchange: fixture.exchange)
        fixture.reply = #"{"status":"active"}"#
        await page.load()
        XCTAssertFalse(page.canContinuePayout)
        fixture.status = 410
        await page.load()
        XCTAssertTrue(page.expired)
        XCTAssertFalse(page.data.exists)
        await page.load()
        XCTAssertEqual(fixture.requests.count, 2)
    }

    func testExternalActionsRemainScopedToEachInvitation() async throws {
        let fixture = ExternalFixture()
        let cases: [(String, MacPrivateLink.Action, String)] = [
            ("/abmelden", .unsubscribe, "/email-unsubscribe"),
            ("/warteliste", .join, "/waitlist/confirm"),
            ("/warteliste", .leave, "/waitlist/leave"),
            ("/einwilligung", .grant, "/guardian-consents/decide"),
            ("/einwilligung", .decline, "/guardian-consents/decide"),
            ("/einwilligung/auszahlung", .payout, "/guardian-payouts/link"),
            ("/termin", .cancelAppointment, "/link-bookings/cancel"),
            (
                "/stream-freigabe", .decide(TestTransport.id, true),
                "/stream-moderation/" + TestTransport.id + "/decision"
            ),
            (
                "/stream-freigabe", .decide(TestTransport.id, false),
                "/stream-moderation/" + TestTransport.id + "/decision"
            ),
        ]
        for (route, action, endpoint) in cases {
            let link = try XCTUnwrap(MacPrivateLink(XCTUnwrap(Routes.url(route + "#fixture"))))
            let page = MacPrivatePage(link, exchange: fixture.exchange)
            _ = try await page.perform(action)
            let request = try XCTUnwrap(fixture.requests.last)
            XCTAssertEqual(request.url?.path, "/v1" + endpoint)
            XCTAssertEqual(request.httpMethod, "POST")
            let data = try Record(data: XCTUnwrap(request.httpBody))
            switch action {
            case .decide(_, let approve):
                XCTAssertEqual(request.value(forHTTPHeaderField: "x-moderation-token"), "fixture")
                XCTAssertFalse(data["token"].exists)
                XCTAssertEqual(data["approve"].bool, approve)
            case .grant: XCTAssertEqual(data["decision"].string, "grant")
            case .decline: XCTAssertEqual(data["decision"].string, "decline")
            default: XCTAssertEqual(data["token"].string, "fixture")
            }
        }
        XCTAssertEqual(fixture.requests.count, cases.count)
    }

    func testExternalBroadcastClearsHiddenOrWithdrawnContent() {
        let reader = StreamReader()
        func update(_ fields: [String: Any]) {
            reader.display(Record(fields), kind: .football, serverDate: nil, started: .now)
        }
        update(["event": ["quote": "Hallo", "name": "Liv"], "style": ["duration": 30]])
        XCTAssertEqual(reader.row["event"]["quote"].string, "Hallo")
        update(["clearQuote": true, "live": true])
        XCTAssertTrue(reader.row["live"].bool)
        XCTAssertFalse(reader.row["event"]["name"].exists)
        XCTAssertFalse(reader.row["event"]["quote"].exists)
        update(["clear": true])
        XCTAssertFalse(reader.row.exists)
        reader.display(Record(["kind": "top", "period": "month"]), kind: .overlay, serverDate: nil, started: .now)
        XCTAssertEqual(reader.retryDelay(after: URLError(.timedOut), kind: .overlay), .seconds(10))
        XCTAssertEqual(reader.row["period"].string, "month")
        XCTAssertNil(reader.retryDelay(after: APIError.rejected, kind: .overlay))
        XCTAssertFalse(reader.row.exists)
        XCTAssertNotNil(reader.issue)
        reader.display(Record(["kind": "goal"]), kind: .overlay, serverDate: nil, started: .now)
        XCTAssertFalse(reader.row.exists)
    }
}
