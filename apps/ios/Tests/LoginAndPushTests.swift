import XCTest
import CryptoKit
@testable import Ovateo

final class LoginAndPushTests: XCTestCase {
    func testProviderStartAndExchangeBinding() throws {
        let flow = try LoginAttempt()
        let url = try XCTUnwrap(flow.startURL)
        XCTAssertTrue(Routes.primary(url))
        XCTAssertEqual(url.path, "/v1/auth/oauth/google/start")
        let items = try XCTUnwrap(URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems)
        XCTAssertEqual(items.count, 2)
        XCTAssertEqual(items.first { $0.name == "ios_state" }?.value, flow.state)
        let challenge = Data(SHA256.hash(data: Data(flow.verifier.utf8))).base64EncodedString()
            .replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
        XCTAssertEqual(items.first { $0.name == "ios_challenge" }?.value, challenge)
        XCTAssertFalse(url.absoluteString.contains(flow.verifier))
        XCTAssertNotEqual(flow.state, try LoginAttempt().state)
        XCTAssertEqual(flow.verifier.count, 43)
        let code = String(repeating: "x", count: 43)
        let callback = try XCTUnwrap(URL(string: "com.ovateo.members.auth://signin?state=\(flow.state)&code=\(code)"))
        XCTAssertEqual(try flow.read(callback), .authorized(code))
        XCTAssertThrowsError(try LoginAttempt().read(callback))
    }

    func testCancelAndInvalidLoginCallbacks() throws {
        let flow = try LoginAttempt()
        let base = "com.ovateo.members.auth://signin"
        let query = "?state=\(flow.state)&error=abgebrochen"
        XCTAssertEqual(try flow.read(XCTUnwrap(URL(string: base + query))), .cancelled)
        XCTAssertEqual(try flow.read(XCTUnwrap(URL(string: base + "?error=gesendet&state=" + flow.state))), .email)
        for bad in ["https://signin" + query, base + "/weiter" + query, base + ".example" + query,
                    base + query + "&state=" + flow.state, base + query + "#secret", base + query + "&code=1",
                    base + "?state=\(flow.state)&code=short", base + "?state=\(flow.state)&error=gesperrt"] {
            let url = try XCTUnwrap(URL(string: bad))
            XCTAssertThrowsError(try flow.read(url))
        }
    }

    func testNotificationCompletionReturnsToMainThreadEvenForDismissedActions() async {
        let finished = expectation(description: "Notification callbacks")
        finished.expectedFulfillmentCount = 2
        finished.assertForOverFulfill = true
        await Task.detached {
            for path in [nil, "/studio"] as [String?] {
                AppDelegate.finishResponse(path) {
                    XCTAssertTrue(Thread.isMainThread)
                    finished.fulfill()
                }
            }
        }.value
        await fulfillment(of: [finished], timeout: 3)
    }

    func testPushOnlyOpensTrustedMemberActions() throws {
        for route in ["/c/atelier/beitrag/ideen#kommentare", "/c/atelier/forum/thema", "/postfach/123",
                      "/calls/gruppe/123", "/calls/123", "/mein-heft", "/mitteilungen", "/uebersicht"] {
            XCTAssertEqual(try XCTUnwrap(Routes.pushTarget(route)).absoluteString, Routes.origin + route)
        }
        for route in ["//example.org/", "https://ovateo.com/uebersicht", "/team", "/studio/calls/1", "/admin",
                      "/konto/seite", "/postfach/../studio", "/postfach/%2E%2E/studio", "/abmelden", "/anmelden/link#test"] {
            XCTAssertNil(Routes.pushTarget(route), route)
        }
    }

    func testAPNSEnvironmentAndToken() throws {
        let data = Data([0, 10, 255, 16]) + Data(repeating: 1, count: 28)
        let payload = DeviceRegistration(token: data)
        XCTAssertEqual(payload.token, "000aff10" + String(repeating: "01", count: 28))
        #if DEBUG
        XCTAssertEqual(payload.environment, "sandbox")
        #else
        XCTAssertEqual(payload.environment, "production")
        #endif
        let body = try JSONDecoder().decode([String: String].self, from: JSONEncoder().encode(payload))
        XCTAssertEqual(body, ["token": payload.token, "environment": payload.environment])
    }

    func testCreatorChoicesPreserveOtherChannels() throws {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        let data = Data(#"{"creators":[{"id":"123","handle":"test","name":"Lina","avatar":null}],"prefs":[{"creator_id":"123","kind":"new_post","push_enabled":true,"email_enabled":false}]}"#.utf8)
        let options = try decoder.decode(NotificationOptions.self, from: data)
        let entry = try XCTUnwrap(options.prefs.first)
        XCTAssertEqual(entry.creatorId, options.creators.first?.id)
        XCTAssertEqual(entry.title, "Neue Beiträge")
        for (change, key, value) in [(PreferenceChange(entry, email: true), "email_enabled", true),
                                     (PreferenceChange(entry, push: false), "push_enabled", false)] {
            let json = try JSONSerialization.jsonObject(with: JSONEncoder().encode(change)) as? [String: [[String: Any]]]
            let pref = try XCTUnwrap(json?["prefs"]?.first)
            XCTAssertEqual(Set(pref.keys), ["kind", "creator_id", key])
            XCTAssertEqual(pref[key] as? Bool, value)
        }
        for kind in ["unknown"] {
            XCTAssertNil(NotificationOptions.Entry(kind: kind, creatorId: "123", pushEnabled: true, emailEnabled: true).title)
        }
    }

    func testAllMemberDestinationsAreAvailableAfterSignIn() throws {
        let items = MemberLink.overview + MemberLink.activity + MemberLink.settings
        XCTAssertEqual(Set(items.map(\.path)).count, items.count)
        for item in items {
            let url = try XCTUnwrap(Routes.url(item.path))
            XCTAssertTrue(Routes.allowed(url), item.path)
        }
    }

    @MainActor func testNativeLoginOpensTabsWithoutBrowserAndStillRequiresMFA() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        let apple = AuthAction.apple(code: "test-code", nonce: String(repeating: "n", count: 43))
        let request = try await apple.makeRequest()
        XCTAssertEqual(request.url?.absoluteString, "https://ovateo.com/v1/auth/ios/apple")
        XCTAssertNil(request.url?.query)
        XCTAssertEqual(request.httpMethod, "POST")
        let challenge = try await AuthAction.appleChallenge.makeRequest()
        XCTAssertEqual(challenge.url?.path, "/v1/auth/ios/apple/challenge")
        try await session.finishSignIn(apple)
        XCTAssertEqual(session.phase, .signedIn)
        XCTAssertNil(session.destination)
        XCTAssertNil(session.signInPage)
        let other = TestTransport()
        other.responses["/v1/me"] = #"{"id":"alice","email":"ich@example.test","mfa_required":true}"#
        let partial = other.makeSession()
        try await partial.finishSignIn(apple)
        XCTAssertEqual(partial.phase, .confirmation)
        XCTAssertNil(partial.member)
        XCTAssertNil(partial.destination)
    }

    @MainActor func testNativeEmailRequestAndUniversalLink() async throws {
        let request = try await AuthAction.requestEmail("member@example.test").makeRequest()
        XCTAssertEqual(request.url?.path, "/v1/auth/email-link")
        XCTAssertFalse(request.value(forHTTPHeaderField: "X-Aera-Proof")?.isEmpty ?? true)
        let transport = TestTransport()
        let session = transport.makeSession()
        await session.signInLink(try XCTUnwrap(URL(string: "https://example.org/anmelden/link#invalid")))
        XCTAssertTrue(transport.actions.isEmpty)
        await session.signInLink(try XCTUnwrap(URL(string: "https://ovateo.com/anmelden/link?weiter=/studio#xyz")))
        XCTAssertNil(session.destination)
        XCTAssertEqual(session.phase, .signedIn)
        guard case let .email(token) = transport.actions.first else { return XCTFail("E-Mail fehlt") }
        XCTAssertEqual(token, "xyz")
    }
}
