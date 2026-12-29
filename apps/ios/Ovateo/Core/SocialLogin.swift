import AuthenticationServices
import CryptoKit
import Foundation

struct LoginAttempt {
    enum Outcome: Equatable { case authorized(String), email, cancelled }
    static let scheme = "com.ovateo.members.auth"
    let state: String
    let verifier: String

    init() throws {
        state = try Self.random()
        verifier = try Self.random()
    }

    private static func random() throws -> String {
        var bytes = [UInt8](repeating: 0, count: 32)
        guard SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else { throw APIError.unexpected }
        return encode(Data(bytes))
    }

    private static func encode(_ bytes: Data) -> String {
        bytes.base64EncodedString().replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    var startURL: URL? { startURL(apple: false) }
    func startURL(apple: Bool) -> URL? {
        let challenge = Self.encode(Data(SHA256.hash(data: Data(verifier.utf8))))
        return Routes.url(Routes.query(apple ? "/v1/auth/oauth/apple/start" : "/v1/auth/oauth/google/start",
                                       [("ios_challenge", challenge), ("ios_state", state)]))
    }

    func read(_ url: URL) throws -> Outcome {
        guard let parts = URLComponents(url: url, resolvingAgainstBaseURL: false),
              parts.scheme == Self.scheme, parts.host == "signin", parts.path.isEmpty,
              parts.user == nil, parts.password == nil, parts.port == nil, parts.fragment == nil,
              let items = parts.queryItems, items.count == 2,
              items.first(where: { $0.name == "state" })?.value == state else { throw APIError.rejected }
        if let code = items.first(where: { $0.name == "code" })?.value,
           code.range(of: #"^[a-zA-Z0-9_-]{43}$"#, options: .regularExpression) != nil {
            return .authorized(code)
        }
        switch items.first(where: { $0.name == "error" })?.value {
        case "gesendet": return .email
        case "abgebrochen": return .cancelled
        case "gesperrt": throw APIError.service(403, "account_unavailable")
        default: throw APIError.unexpected
        }
    }
}

extension Data {
    var base64URL: String {
        base64EncodedString().replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
    init?(base64URL: String) {
        let value = base64URL.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        self.init(base64Encoded: value + String(repeating: "=", count: (4 - value.count % 4) % 4))
    }
}

private struct PasskeyChallenge: Decodable {
    struct Key: Decodable { let challenge: String; let rpId: String }
    let challenge_id: String
    let public_key: Key
}

@MainActor var authenticationWindow: ASPresentationAnchor? {
    #if os(macOS)
    NSApp.keyWindow ?? NSApp.mainWindow
    #else
    UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene })
        .first(where: { $0.activationState == .foregroundActive })?.keyWindow
    #endif
}

@MainActor private final class LoginAnchor: NSObject, ASWebAuthenticationPresentationContextProviding, ASAuthorizationControllerPresentationContextProviding {
    let window: ASPresentationAnchor
    init(_ window: ASPresentationAnchor) { self.window = window }
    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor { window }
    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor { window }
}

@MainActor @Observable final class SocialLogin: NSObject, ASAuthorizationControllerDelegate {
    enum Method { case apple, google, passkey }
    private enum Pending { case apple(String), passkey(String) }
    private var browser: ASWebAuthenticationSession?
    private var controller: ASAuthorizationController?
    private var anchor: LoginAnchor?
    private var pending: Pending?
    private weak var session: Session?
    private(set) var busy = false

    func start(_ method: Method, session: Session) {
        guard !busy, session.member == nil else { return }
        guard let key = authenticationWindow else { return }
        self.session = session
        anchor = LoginAnchor(key)
        busy = true
        Task {
            do {
                switch method {
                case .apple:
                    #if os(macOS)
                    try startOAuth(apple: true)
                    #else
                    struct Challenge: Decodable { let nonce: String }
                    let data = try await session.api.transport.authenticate(.appleChallenge)
                    let nonce = try JSONDecoder().decode(Challenge.self, from: data).nonce
                    let request = ASAuthorizationAppleIDProvider().createRequest()
                    request.requestedScopes = [.email]
                    request.nonce = nonce
                    authorize(request, for: .apple(nonce))
                    #endif
                case .passkey:
                    let data = try await session.api.transport.authenticate(.passkeyChallenge)
                    let challenge = try JSONDecoder().decode(PasskeyChallenge.self, from: data)
                    guard challenge.public_key.rpId == Routes.host,
                          let bytes = Data(base64URL: challenge.public_key.challenge) else { throw APIError.rejected }
                    let request = ASAuthorizationPlatformPublicKeyCredentialProvider(relyingPartyIdentifier: Routes.host)
                        .createCredentialAssertionRequest(challenge: bytes)
                    request.userVerificationPreference = .required
                    authorize(request, for: .passkey(challenge.challenge_id))
                case .google: try startOAuth()
                }
            } catch {
                session.issue = error.localizedDescription
                reset()
            }
        }
    }

    private func authorize(_ request: ASAuthorizationRequest, for pending: Pending) {
        guard session?.member == nil else { reset(); return }
        self.pending = pending
        let controller = ASAuthorizationController(authorizationRequests: [request])
        self.controller = controller
        controller.delegate = self
        controller.presentationContextProvider = anchor
        controller.performRequests()
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        guard controller === self.controller else { return }
        switch (pending, authorization.credential) {
        case let (.apple(nonce), credential as ASAuthorizationAppleIDCredential):
            guard let raw = credential.authorizationCode, let code = String(data: raw, encoding: .utf8), !code.isEmpty else {
                fail(); return
            }
            complete(.apple(code: code, nonce: nonce))
        case let (.passkey(challengeID), assertion as ASAuthorizationPlatformPublicKeyCredentialAssertion):
            let id = assertion.credentialID.base64URL
            let credential: [String: Any] = [
                "id": id, "rawId": id, "type": "public-key", "clientExtensionResults": [:],
                "response": ["clientDataJSON": assertion.rawClientDataJSON.base64URL,
                             "authenticatorData": assertion.rawAuthenticatorData.base64URL,
                             "signature": assertion.signature.base64URL, "userHandle": assertion.userID.base64URL]
            ]
            guard let body = try? JSONSerialization.data(withJSONObject: ["challenge_id": challengeID, "credential": credential]) else {
                fail(); return
            }
            complete(.passkey(body))
        default: fail()
        }
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        guard controller === self.controller else { return }
        if (error as? ASAuthorizationError)?.code == .canceled { reset() } else { fail() }
    }

    private func startOAuth(apple: Bool = false) throws {
        let attempt = try LoginAttempt()
        guard let start = attempt.startURL(apple: apple) else { throw APIError.unexpected }
        let flow = ASWebAuthenticationSession(url: start, callbackURLScheme: LoginAttempt.scheme) { [weak self] url, error in
            Task { @MainActor in
                guard let self else { return }
                if (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin { self.reset(); return }
                guard let url, error == nil else { self.fail(); return }
                do {
                    switch try attempt.read(url) {
                    case .authorized(let code): self.complete(.google(code: code, verifier: attempt.verifier))
                    case .email: self.session?.issue = SignInError.checkEmail.localizedDescription; self.reset()
                    case .cancelled: self.reset()
                    }
                } catch { self.fail() }
            }
        }
        browser = flow
        flow.presentationContextProvider = anchor
        guard flow.start() else { throw APIError.unexpected }
    }
    private func complete(_ action: AuthAction) {
        Task {
            defer { reset() }
            guard let session else { return }
            do { try await session.finishSignIn(action) }
            catch { session.issue = error.localizedDescription }
        }
    }
    private func fail() {
        session?.issue = "Die Anmeldung konnte nicht bestätigt werden. Versuche es erneut oder verwende deine E-Mail-Adresse."
        reset()
    }
    private func reset() {
        controller = nil
        pending = nil
        busy = false
        browser = nil
        anchor = nil
        session = nil
    }
}
