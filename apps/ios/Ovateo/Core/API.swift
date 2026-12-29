import Foundation
import CryptoKit
#if os(iOS)
import UIKit
#else
import AppKit
#endif

enum APIError: LocalizedError, Equatable {
    case expired, secondFactor, rejected, unexpected, service(Int, String?)
    var errorDescription: String? {
        switch self {
        case .expired: "Bitte melde dich erneut an."
        case .secondFactor: "Bestätige die Anmeldung mit deinem zweiten Faktor."
        case .rejected: "Dieses Ziel gehört nicht zum Mitgliederbereich."
        case .unexpected: "Die Antwort von Ovateo konnte nicht gelesen werden."
        case .service(_, "episode_changed"), .service(_, "episode_live"): "Die Regie hat sich geändert. Prüfe die aktuelle Folge, bevor du erneut sendest."
        case .service(_, "poll_missing"): "Diese Folge hat keine Abstimmung."
        case .service(_, "goal_missing"): "Das Community-Ziel ist nicht mehr aktiv."
        case .service(_, "stream_off"): "Aktiviere die Stream-Werkzeuge und veröffentliche deine Creator-Seite."
        case .service(_, "account_unavailable"): "Dein Konto ist aktuell nicht verfügbar."
        case .service(_, "email_missing"): "Apple hat keine bestätigte E-Mail-Adresse übermittelt. Bitte melde dich per E-Mail an."
        case .service(_, "apple_login_failed"), .service(_, "login_expired"): "Die Bestätigung ist abgelaufen oder ungültig. Starte die Anmeldung bitte erneut."
        case .service(_, "link_invalid"): "Dieser Anmeldelink wurde schon benutzt oder ist abgelaufen. Fordere einen neuen Link an."
        case .service(_, "passkey_unknown"), .service(_, "passkey_invalid"): "Dieser Passkey konnte nicht bestätigt werden."
        case .service(_, "birth_date_locked"): "Nach der Einrichtung einer Creator-Seite ist das Geburtsdatum gesperrt. Die übrigen Änderungen kannst du separat speichern."
        case .service(_, "slot_taken"): "Dieser Termin wurde inzwischen gebucht. Bitte wähle eine andere Zeit."
        case .service(_, "placement_changed"): "Die Folge oder der Auftrag hat sich geändert. Aktualisiere die Ansicht und prüfe den Stand."
        case .service(_, "revision_changed"): "Der Stand hat sich geändert. Lade die Ansicht neu und prüfe deine Eingaben."
        case .service(_, "page_offline"): "Veröffentliche zuerst deine Creator-Seite."
        case .service(_, "account_ineligible"): "Du brauchst ein bestätigtes, volljähriges Konto ohne laufende Löschung."
        case .service(_, "offer_changed"): "Dieses Paket hat sich geändert. Lade die aktuellen Konditionen neu."
        case .service(_, "terms_required"): "Bitte bestätige zuerst die Buchungsbedingungen."
        case .service(_, "category_reserved"): "Für diese Branche besteht bereits eine exklusive Vereinbarung."
        case .service(_, "insufficient_budget"): "Das verfügbare Budget reicht für dieses Paket nicht mehr."
        case .service(_, "already_applied"): "Du hast dich bereits beworben. Deine Bewerbung findest du unter Bewerbungen."
        case .service(_, "already_reported"): "Du hast diese Kampagne schon gemeldet."
        case .service(_, "market_limit"): "Das Limit für diese Aktion ist erreicht."
        case .service(_, "invalid_deadline"): "Wähle eine Frist zwischen heute und 366 Tagen ab heute."
        case .service(_, "pending_orders"): "Schliesse offene Aufträge ab oder löse die Auswahl auf, bevor du archivierst."
        case .service(_, "campaign_closed"): "Diese Kampagne ist nicht mehr bearbeitbar."
        case .service(_, "price_changed"): "Der Preis hat sich geändert. Prüfe bitte nochmals die Bestellung."
        case .service(_, "checkout_in_progress"): "Für diese Bestellung läuft bereits eine Zahlung. Prüfe den Stand in deinen Käufen."
        case .service(_, "plan_required"): "Dein aktueller Creator-Tarif enthält diese Funktion nicht."
        case .service(_, "not_for_sale"): "Dieses Angebot ist derzeit nicht erhältlich."
        case .service(_, "out_of_stock"): "Die gewünschte Menge ist nicht mehr verfügbar."
        case .service(_, "team_role_required"): "Für diese Aktion benötigst du zusätzliche Teamrechte."
        case .service(422, _): "Prüfe deine Eingabe und versuche es nochmals."
        case .service(_, "reading_list_full"): "Die Leseliste ist voll. Entferne zuerst einen Beitrag."
        case .service(_, "own_page"): "Du kannst deiner eigenen Seite nicht folgen."
        case .service(403, _): "Du hast zurzeit keinen Zugriff darauf."
        case .service(404, _): "Dieser Inhalt ist nicht mehr verfügbar."
        case .service(429, _): "Zu viele Anfragen. Warte bitte kurz und versuche es erneut."
        case .service: "Ovateo ist gerade nicht erreichbar. Versuche es später noch einmal."
        }
    }
}

enum HTTPMethod: String { case get = "GET", post = "POST", patch = "PATCH", put = "PUT", delete = "DELETE" }

@MainActor protocol Transport {
    func sessionMarker() async -> String?
    func authenticate(_ action: AuthAction) async throws -> Data
    func request(_ path: String, method: HTTPMethod, body: Data?, key: String?) async throws -> Data
    func erase() async
}

// Keine Weiterleitung einer Anfrage mit Sitzung oder CSRF-Header an andere Adressen.
final class DirectOnly: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

@MainActor final class OvateoTransport: Transport {
    private var cookies = NativeSession.load()
    private let session: URLSession

    init() {
        let config = URLSessionConfiguration.ephemeral
        config.httpCookieStorage = nil
        config.httpShouldSetCookies = false
        #if os(macOS)
        config.httpAdditionalHeaders = ["User-Agent": "OvateoMac/1.0 (Macintosh)"]
        #endif
        config.urlCache = nil
        config.timeoutIntervalForRequest = 25
        session = URLSession(configuration: config, delegate: DirectOnly(), delegateQueue: nil)
    }

    static func siteCookies(_ all: [HTTPCookie]) -> [HTTPCookie] {
        all.filter {
            ($0.domain == Routes.host || $0.domain == "." + Routes.host)
                && $0.path == "/" && ($0.expiresDate ?? .distantFuture) > Date()
        }
    }

    func sessionMarker() async -> String? {
        guard let cookie = Self.siteCookies(cookies).first(where: { $0.name == "session" }) else { return nil }
        // Bindet den Offline-Speicher an diese Sitzung, ohne das Anmelde-Cookie zu kopieren.
        return Data(SHA256.hash(data: Data(cookie.value.utf8))).base64EncodedString()
    }

    static func makeRequest(_ path: String, method: HTTPMethod, body: Data?, cookies: [HTTPCookie]) throws -> URLRequest {
        guard let url = Routes.url(path), Routes.primary(url),
              ["/v1/", "/avatare/"].contains(where: { url.path.hasPrefix($0) }),
              !url.path(percentEncoded: false).split(separator: "/").contains("..") else { throw APIError.rejected }
        var request = URLRequest(url: url)
        request.httpMethod = method.rawValue
        request.httpBody = body
        let cookies = siteCookies(cookies)
        request.allHTTPHeaderFields = HTTPCookie.requestHeaderFields(with: cookies)
        #if os(macOS)
        if let language = MacLanguage.supported(UserDefaults.standard.string(forKey: MacLanguage.preference)) {
            request.setValue(language, forHTTPHeaderField: "Accept-Language")
        }
        #endif
        if body != nil { request.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        if method != .get {
            guard let csrf = cookies.first(where: { $0.name == "csrf" }) else { throw APIError.expired }
            request.setValue(csrf.value.removingPercentEncoding ?? csrf.value, forHTTPHeaderField: "X-CSRF-Token")
            request.setValue(Routes.origin, forHTTPHeaderField: "Origin")
        }
        return request
    }

    func request(_ path: String, method: HTTPMethod, body: Data?, key: String?) async throws -> Data {
        var request = try Self.makeRequest(path, method: method, body: body, cookies: cookies)
        if method != .get { request.setValue(key ?? UUID().uuidString, forHTTPHeaderField: "Idempotency-Key") }
        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw APIError.unexpected }
        guard (200..<300).contains(http.statusCode) else {
            struct Problem: Decodable { let code: String? }
            let code = (try? JSONDecoder().decode(Problem.self, from: data))?.code
            if http.statusCode == 401 || code == "csrf_token_invalid" {
                if request.value(forHTTPHeaderField: "Cookie") == HTTPCookie.requestHeaderFields(with: cookies)["Cookie"] {
                    await erase()
                }
                throw APIError.expired
            }
            if code == "mfa_required" { throw APIError.secondFactor }
            throw APIError.service(http.statusCode, code)
        }
        return data
    }

    func authenticate(_ action: AuthAction) async throws -> Data {
        let request = try await action.makeRequest()
        let config = URLSessionConfiguration.ephemeral
        #if os(macOS)
        config.httpAdditionalHeaders = ["User-Agent": "OvateoMac/1.0 (Macintosh)"]
        #endif
        config.urlCache = nil
        config.timeoutIntervalForRequest = 25
        let cookies = config.httpCookieStorage
        let exchange = URLSession(configuration: config, delegate: DirectOnly(), delegateQueue: nil)
        defer { exchange.finishTasksAndInvalidate() }
        let (data, response) = try await exchange.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw APIError.unexpected }
        guard (200..<300).contains(http.statusCode) else {
            struct Problem: Decodable { let code: String? }
            throw APIError.service(http.statusCode, (try? JSONDecoder().decode(Problem.self, from: data))?.code)
        }
        guard action.createsSession else { return data }
        if http.statusCode == 202 { throw SignInError.checkEmail }
        guard let url = request.url else { throw APIError.unexpected }
        let received = Self.siteCookies(cookies?.cookies(for: url) ?? [])
        let credentials = try NativeSession(cookies: received)
        try Task.checkCancellation()
        try SecureStorage.save(JSONEncoder().encode(credentials), as: NativeSession.key)
        self.cookies = credentials.cookies
        return data
    }

    #if os(macOS)
    func adoptGuest(_ credentials: NativeSession) throws {
        guard Self.siteCookies(cookies).isEmpty, NativeSession.load().isEmpty, !credentials.cookies.isEmpty else { throw APIError.rejected }
        try SecureStorage.save(JSONEncoder().encode(credentials), as: NativeSession.key)
        self.cookies = credentials.cookies
    }
    #endif

    func erase() async {
        cookies = []
        SecureStorage.remove(NativeSession.key)
    }

    func socket(_ path: String) throws -> URLSessionWebSocketTask {
        var request = try Self.makeRequest(path, method: .get, body: nil, cookies: cookies)
        guard let url = request.url, Routes.primary(url),
              var parts = URLComponents(url: url, resolvingAgainstBaseURL: false) else { throw APIError.rejected }
        parts.scheme = "wss"
        request.url = parts.url
        request.setValue(Routes.origin, forHTTPHeaderField: "Origin")
        return session.webSocketTask(with: request)
    }

}

@MainActor final class API {
    let transport: Transport
    var invalidated: ((APIError) -> Void)?
    private let images = NSCache<NSString, UIImage>()
    private var generation = 0

    init(_ transport: Transport) {
        self.transport = transport
        images.totalCostLimit = 32 * 1024 * 1024
    }

    func clear() {
        generation += 1
        images.removeAllObjects()
    }

    func data(_ path: String, method: HTTPMethod = .get, body: Data? = nil, key: String? = nil) async throws -> Data {
        let current = generation
        do {
            let data = try await transport.request(path, method: method, body: body, key: key)
            try Task.checkCancellation()
            guard current == generation else { throw CancellationError() }
            return data
        } catch let error as APIError {
            if current == generation && (error == .expired || error == .secondFactor) { invalidated?(error) }
            throw error
        }
    }

    func get<T: Decodable>(_ path: String) async throws -> T {
        let data = try await data("/v1" + path)
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        do { return try decoder.decode(T.self, from: data) }
        catch { throw APIError.unexpected }
    }

    func change(_ method: HTTPMethod, _ path: String, values: [String: Bool]? = nil) async throws {
        let payload = try values.map { try JSONEncoder().encode($0) }
        _ = try await data("/v1" + path, method: method, body: payload)
    }

    func image(_ path: String) async throws -> UIImage {
        if let image = images.object(forKey: path as NSString) { return image }
        let bytes = try await data(path)
        #if os(macOS)
        let thumbnail = await Task.detached(priority: .userInitiated) {
            guard let source = CGImageSourceCreateWithData(bytes as CFData, nil) else { return nil as CGImage? }
            return CGImageSourceCreateThumbnailAtIndex(source, 0, [
                kCGImageSourceCreateThumbnailFromImageAlways: true,
                kCGImageSourceCreateThumbnailWithTransform: true,
                kCGImageSourceThumbnailMaxPixelSize: 1800,
                kCGImageSourceShouldCacheImmediately: true
            ] as CFDictionary)
        }.value
        guard let thumbnail else { throw APIError.unexpected }
        let small = NSImage(cgImage: thumbnail, size: .zero)
        #else
        guard let image = UIImage(data: bytes) else { throw APIError.unexpected }
        let small = await image.byPreparingThumbnail(ofSize: CGSize(width: 1200, height: 1200)) ?? image
        #endif
        try Task.checkCancellation()
        images.setObject(small, forKey: path as NSString, cost: Int(small.size.width * small.size.height * 4))
        return small
    }
}
