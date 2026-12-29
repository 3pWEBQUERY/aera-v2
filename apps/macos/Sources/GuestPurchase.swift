import Foundation
import SwiftUI

/// Cookies issued to a new guest remain isolated until the buyer explicitly opens their paid purchase.
@MainActor final class GuestPurchase {
    private var credentials: NativeSession?
    static func allowed(_ kind: String) -> Bool {
        ["product", "bundle", "course", "cart", "post", "tip", "tier", "pass", "gift", "wish"].contains(kind)
    }
    nonisolated static func email(_ value: String) -> String? {
        let address = value.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard address.count <= 254,
            address.range(of: #"^[^@\s]+@[^@\s]+\.[^@\s]+$"#, options: .regularExpression) != nil
        else { return nil }
        return address
    }
    func checkout(_ body: [String: Any], key: String? = nil) async throws -> Record {
        guard Self.allowed(Record(body)["item"]["kind"].string),
            (key == nil && body["email"] == nil) || Self.email(Record(body)["email"].string) != nil
        else {
            throw EditFailure("Gib eine gültige E-Mail-Adresse ein oder melde dich an.")
        }
        let paying = key != nil
        guard let url = Routes.url(paying ? "/v1/checkout" : "/v1/checkout/quote") else { throw APIError.rejected }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(Routes.origin, forHTTPHeaderField: "Origin")
        if let key {
            guard Record(body)["desktop"]["guest"].bool else { throw PaymentIssue.unavailable }
            request.setValue(key, forHTTPHeaderField: "Idempotency-Key")
            request.setValue(try await AuthAction.requestProof(for: .checkout), forHTTPHeaderField: "X-Aera-Proof")
        }
        let configuration = URLSessionConfiguration.ephemeral
        configuration.urlCredentialStorage = nil
        configuration.urlCache = nil
        configuration.timeoutIntervalForRequest = 40
        let jar = configuration.httpCookieStorage
        let session = URLSession(configuration: configuration, delegate: DirectOnly(), delegateQueue: nil)
        defer { session.finishTasksAndInvalidate() }
        let (data, response) = try await session.data(for: request)
        try Task.checkCancellation()
        let record = try Record(data: data)
        guard let http = response as? HTTPURLResponse else { throw APIError.unexpected }
        guard (200...299).contains(http.statusCode) else {
            if http.statusCode == 401 || record["code"].string == "sign_in_first" {
                throw EditFailure("Melde dich für diesen Kauf bitte an.")
            }
            throw APIError.service(http.statusCode, record["code"].string.nonempty)
        }
        if paying {
            let received = OvateoTransport.siteCookies(jar?.cookies(for: url) ?? [])
            credentials = try? NativeSession(cookies: received)
        } else if !record["desktop_guest_checkout"].bool {
            throw EditFailure("Dieser Server bietet für das Angebot noch keinen Gastkauf an. Bitte melde dich an.")
        }
        return record
    }
    func status(_ token: String, returned: Bool = false) async throws -> Record {
        guard token.count >= 20 && token.count <= 100 else { throw APIError.rejected }
        let request = try OvateoTransport.makeRequest(
            "/v1/checkout/" + token.segment + (returned ? "?returned=true" : ""), method: .get, body: nil,
            cookies: credentials?.cookies ?? [])
        let session = StreamSource.transport()
        defer { session.finishTasksAndInvalidate() }
        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse, http.statusCode == 200 else { throw APIError.unexpected }
        return try Record(data: data)
    }
    func activate(_ session: Session, status: Record) async throws {
        guard session.phase == .signedOut, session.member == nil,
            status["has_access"].bool, status["status"].string == "paid",
            let transport = session.api.transport as? OvateoTransport, let credentials
        else { throw APIError.expired }
        try transport.adoptGuest(credentials)
        await session.verify()
    }
}

/// A public campaign can request a confirmation email. Keep the guest request separate from account cookies.
struct GuestWaitlist {
    let purpose: AuthAction.ProofPurpose
    let email: String
    init(route: String, slug: String, email: String) throws {
        let parts = route.components(separatedBy: "/")
        guard parts.count == 5, parts[0].isEmpty, parts[1] == "creators", parts[3] == "campaigns",
              parts[2].range(of: #"^[A-Za-z0-9_-]{1,60}$"#, options: .regularExpression) != nil,
              parts[4].range(of: #"^[A-Za-z0-9_-]{1,100}$"#, options: .regularExpression) != nil,
              slug.isEmpty || slug == parts[4] else { throw APIError.rejected }
        guard let valid = GuestPurchase.email(email) else {
            throw EditFailure("Gib eine gültige E-Mail-Adresse ein oder melde dich an.")
        }
        self.purpose = .waitlist(handle: parts[2], slug: parts[4])
        self.email = valid
    }
    @MainActor func join() async throws -> MacWaitlistState {
        guard let url = Routes.url("/v1" + purpose.rawValue), Routes.primary(url) else { throw APIError.rejected }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.httpBody = try JSONEncoder().encode(["email": email])
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(Routes.origin, forHTTPHeaderField: "Origin")
        request.setValue(try await AuthAction.requestProof(for: purpose), forHTTPHeaderField: "X-Aera-Proof")
        if let language = MacLanguage.supported(UserDefaults.standard.string(forKey: MacLanguage.preference)) {
            request.setValue(language, forHTTPHeaderField: "Accept-Language")
        }
        let transport = StreamSource.transport()
        defer { transport.finishTasksAndInvalidate() }
        let (data, response) = try await transport.data(for: request)
        try Task.checkCancellation()
        guard let http = response as? HTTPURLResponse else { throw APIError.unexpected }
        let reply = try Record(data: data)
        guard http.statusCode == 202 else { throw APIError.service(http.statusCode, reply["code"].string.nonempty) }
        return try MacWaitlistState(reply: reply)
    }
}
