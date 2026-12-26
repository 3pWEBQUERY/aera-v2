import Foundation
import CryptoKit

enum SignInError: LocalizedError {
    case checkEmail
    var errorDescription: String? {
        "Bestätige deine E-Mail-Adresse über den Link, den Ovateo dir soeben geschickt hat."
    }
}

enum AuthAction {
    case appleChallenge
    case apple(code: String, nonce: String)
    case google(code: String, verifier: String)
    case requestEmail(String)
    case email(token: String)
    case passkeyChallenge
    case passkey(Data)

    var createsSession: Bool {
        switch self {
        case .apple, .google, .email, .passkey: true
        default: false
        }
    }

    @MainActor func makeRequest() async throws -> URLRequest {
        let route: String
        var values: [String: String] = [:]
        var body: Data?
        var proof: String?
        switch self {
        case .appleChallenge: route = "ios/apple/challenge"
        case .apple(let code, let nonce):
            route = "ios/apple"
            values = ["code": code, "nonce": nonce]
        case .google(let code, let verifier):
            route = "ios/exchange"
            values = ["code": code, "verifier": verifier]
        case .requestEmail(let address):
            route = "email-link"
            values = ["email": address, "redirect_path": "/uebersicht"]
            proof = try await Self.emailProof()
        case .email(let token):
            route = "email-link/verify"
            values = ["token": token]
        case .passkeyChallenge: route = "passkeys/challenge"
        case .passkey(let response):
            route = "passkeys/verify"
            body = response
        }
        guard let url = Routes.url("/v1/auth/" + route) else { throw APIError.rejected }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(Routes.origin, forHTTPHeaderField: "Origin")
        request.setValue(proof, forHTTPHeaderField: "X-Aera-Proof")
        request.httpBody = try body ?? JSONEncoder().encode(values)
        return request
    }

    // Gemeinsames Anmeldeprotokoll aus packages/core/src/proof.ts.
    // Die Berechnung erhält weder die E-Mail-Adresse noch Anmeldedaten.
    private static func emailProof() async throws -> String {
        try Task.checkCancellation()
        let task = Task.detached(priority: .userInitiated) {
            let timestamp = Int64(Date().timeIntervalSince1970 * 1000)
            let random = String(UInt32.random(in: .min ... .max)) + String(UInt32.random(in: .min ... .max))
            let prefix = String(timestamp) + "." + random + "."
            var count = 0
            while true {
                try Task.checkCancellation()
                let proof = prefix + String(count)
                let digest = SHA256.hash(data: Data(("/auth/email-link." + proof).utf8))
                if digest.withUnsafeBytes({ $0[0] == 0 && $0[1] < 2 }) { return proof }
                count += 1
            }
        }
        return try await withTaskCancellationHandler { try await task.value } onCancel: { task.cancel() }
    }
}

extension Session {
    func finishSignIn(_ action: AuthAction) async throws {
        guard member == nil, action.createsSession, !signingOut else { throw APIError.rejected }
        _ = try await api.transport.authenticate(action)
        await verify()
        if phase == .signedOut { throw APIError.expired }
    }

    func signInLink(_ url: URL) async {
        guard let token = Routes.signInLink(url.absoluteString)?.fragment, member == nil else { return }
        do { try await finishSignIn(.email(token: token)) }
        catch { issue = error.localizedDescription }
    }
}
