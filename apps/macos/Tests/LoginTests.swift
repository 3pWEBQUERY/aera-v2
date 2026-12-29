import SwiftUI
import XCTest

@testable import Ovateo

@MainActor final class LoginTests: XCTestCase {
    func testProvidersAreVisibleIfDiscoveryFailsAndRespectExplicitFlags() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        let methods = session.login
        await methods.load(session.api)
        XCTAssertTrue(methods.apple && methods.google)
        transport.responses["/v1/auth/providers"] = #"{"apple":false,"google":true}"#
        await methods.load(session.api)
        XCTAssertFalse(methods.apple)
        XCTAssertTrue(methods.google)
        transport.responses["/v1/auth/providers"] = #"{"apple":true,"google":true}"#
        await methods.load(session.api)
        XCTAssertTrue(methods.apple && methods.google)
        XCTAssertNotNil(NSImage(named: "Google"))
    }

    func testMacLoginLayoutFitsWindow() async throws {
        for register in [false, true] {
            let transport = TestTransport()
            transport.marker = nil
            let session = transport.makeSession()
            await session.verify()
            let view = NSHostingView(
                rootView: MacSignIn(register: register)
                    .environment(session).environment(\.locale, Locale(identifier: "de")).tint(.ovateo))
            let size = view.fittingSize
            XCTAssertEqual(size.width, 456, accuracy: 1)
            XCTAssertGreaterThan(size.height, 310)
            XCTAssertLessThan(size.height, 505)
            XCTAssertTrue(transport.actions.isEmpty)
        }
    }

    func testEmailRequestAndReceiptHaveSeparateBodies() async throws {
        let signup = AuthAction.requestEmail("mail@example.test")
        let request = try await signup.makeRequest()
        XCTAssertFalse(signup.createsSession)
        XCTAssertEqual(request.url?.absoluteString, "https://ovateo.com/v1/auth/email-link")
        XCTAssertEqual(request.value(forHTTPHeaderField: "X-Ovateo-Delivery"), "1")
        XCTAssertNotNil(request.value(forHTTPHeaderField: "X-Aera-Proof"))
        let body = try JSONDecoder().decode([String: String].self, from: XCTUnwrap(request.httpBody))
        XCTAssertEqual(body, ["email": "mail@example.test", "redirect_path": "/uebersicht"])
        let id = UUID()
        let check = AuthAction.emailDelivery(id)
        XCTAssertFalse(check.createsSession)
        let status = try await check.makeRequest()
        XCTAssertEqual(status.url?.absoluteString, "https://ovateo.com/v1/auth/email-link/status")
        XCTAssertEqual(status.httpMethod, "POST")
        XCTAssertNil(status.value(forHTTPHeaderField: "Cookie"))
        let payload = try JSONDecoder().decode([String: String].self, from: XCTUnwrap(status.httpBody))
        XCTAssertEqual(payload, ["receipt": id.uuidString.lowercased()])
    }

    func testMailValidationResendAndLateBounce() async throws {
        let mail = MacLoginMail()
        let transport = TestTransport()
        mail.address = "wrong@"
        await mail.send(transport)
        XCTAssertTrue(transport.actions.isEmpty)
        XCTAssertNotNil(mail.error)
        let first = UUID()
        transport.authResult = Data("{\"receipt\":\"\(first)\"}".utf8)
        mail.address = "  mail+login@example.test \n"
        await mail.send(transport)
        XCTAssertNil(mail.error)
        XCTAssertEqual(mail.requested, "mail+login@example.test")
        XCTAssertEqual(mail.receipt, first)
        guard case .requestEmail("mail+login@example.test") = transport.actions.first else { return XCTFail() }
        XCTAssertGreaterThan(mail.remaining(at: .now), 0)
        XCTAssertEqual(mail.remaining(at: .now.addingTimeInterval(61)), 0)
        await mail.send(transport)
        XCTAssertEqual(transport.actions.count, 1)
        transport.authResult = Data(#"{"status":"failed"}"#.utf8)
        await mail.refresh(transport, for: first)
        XCTAssertEqual(mail.delivery, .failed)
        mail.edit()
        XCTAssertNil(mail.requested)
        XCTAssertGreaterThan(mail.remaining(at: .now), 0)
        mail.address = "other@example.test"
        let second = UUID()
        transport.authResult = Data("{\"receipt\":\"\(second)\"}".utf8)
        await mail.send(transport)
        transport.authResult = Data(#"{"status":"failed"}"#.utf8)
        await mail.refresh(transport, for: first)
        XCTAssertEqual(mail.delivery, .pending)
        transport.authResult = Data(#"{"status":"delivered"}"#.utf8)
        await mail.refresh(transport, for: second)
        XCTAssertEqual(mail.delivery, .delivered)
        XCTAssertEqual(transport.actions.count, 4)
    }

    func testLegacyAcknowledgementIsNotDelivery() async {
        let mail = MacLoginMail()
        mail.address = "mail@example.test"
        await mail.send(TestTransport())
        XCTAssertNil(mail.receipt)
        XCTAssertEqual(mail.delivery, .pending)
        XCTAssertNotNil(mail.requested)
    }

    func testLiveProviderRedirects() async throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["OVATEO_LIVE"] == "1")
        let providers = try await API(OvateoTransport()).record("/auth/providers")
        let client = URLSession(configuration: .ephemeral, delegate: DirectOnly(), delegateQueue: nil)
        defer { client.invalidateAndCancel() }
        for apple in [true, false] {
            XCTAssertTrue(providers[apple ? "apple" : "google"].bool)
            let attempt = try LoginAttempt()
            let url = try XCTUnwrap(attempt.startURL(apple: apple))
            let (_, response) = try await client.data(from: url)
            let http = try XCTUnwrap(response as? HTTPURLResponse)
            XCTAssertEqual(http.statusCode, 302)
            let location = try XCTUnwrap(http.value(forHTTPHeaderField: "Location"))
            let components = try XCTUnwrap(URLComponents(string: location))
            XCTAssertEqual(components.scheme, "https")
            XCTAssertEqual(components.host, apple ? "appleid.apple.com" : "accounts.google.com")
            XCTAssertFalse(location.contains(attempt.verifier))
            let callback = components.queryItems?.first(where: { $0.name == "redirect_uri" })?.value
            XCTAssertEqual(
                callback, Routes.origin + (apple ? "/v1/auth/oauth/apple/callback" : "/v1/auth/oauth/google/callback"))
        }
    }
}
