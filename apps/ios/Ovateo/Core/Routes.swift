import Foundation

enum Routes {
    static let host = "ovateo.com"
    static let origin = "https://" + host
    static let legal = ["impressum", "datenschutz", "nutzungsbedingungen", "inhaltsrichtlinie"]
    private static let sections: Set<String> = [
        "kooperationen", "uebersicht", "fan-pass", "entdecken", "bibliothek", "leseliste", "postfach", "nachricht",
        "mitteilungen", "anfragen", "calls", "termin", "mitgliedschaften", "kaeufe",
        "bestellungen", "empfehlen", "konto", "folgen", "melden", "geschenk", "einladung",
        "warteliste", "mein-heft", "fm", "hilfe", "einwilligung"
    ]
    private static let creatorSections: Set<String> = [
        "beitrag", "produkt", "bundle", "kurs", "aktion", "kaufen", "chat", "forum", "links", "vereinsheft"
    ]
    static func url(_ path: String) -> URL? {
        guard path.hasPrefix("/"), !path.hasPrefix("//"), !path.contains("\\") else { return nil }
        return URL(string: origin + path)
    }
    static func primary(_ url: URL) -> Bool {
        secure(url) && url.host?.lowercased() == host
    }
    static func secure(_ url: URL) -> Bool {
        url.scheme?.lowercased() == "https" && url.user == nil && url.password == nil && (url.port == nil || url.port == 443)
    }
    static let sponsoring = URL(string: "https://sponsoring.ovateo.com/")!
    static func sponsoringPortal(_ url: URL) -> Bool {
        guard secure(url) else { return false }
        if primary(url) { return url.path == "/sponsoring" }
        guard url.host?.lowercased() == sponsoring.host else { return false }
        return url.path.isEmpty || url.path == "/" || ["/kampagnen", "/pakete", "/plan"].contains(url.path) || url.path.range(of: "^/kit/[a-z0-9-]{1,40}$", options: .regularExpression) != nil
    }
    // Import only public portal identifiers. Never forward a portal URL to the authenticated transport.
    static func marketLink(_ value: String) -> URL? {
        guard let input = URL(string: value.trimmingCharacters(in: .whitespacesAndNewlines)),
              sponsoringPortal(input), input.host?.lowercased() == sponsoring.host,
              let source = URLComponents(url: input, resolvingAgainstBaseURL: false) else { return nil }
        let items = source.queryItems ?? []
        switch input.path {
        case "/kampagnen":
            if items.isEmpty { return url("/kooperationen") }
            guard items.count == 1, items[0].name == "id", let id = items[0].value, UUID(uuidString: id) != nil else { return nil }
            return url(query("/kooperationen", [("kampagne", id.lowercased())]))
        case "/pakete":
            return items.isEmpty ? url("/kooperationen?pakete=1") : nil
        case "/plan":
            guard items.count == 1, items[0].name == "plan", let plan = items[0].value,
                  PackagePlan.validQuery(plan) else { return nil }
            return url(query("/kooperationen", [("plan", plan)]))
        default:
            guard input.path.hasPrefix("/kit/"), items.isEmpty else { return nil }
            return url(query("/kooperationen", [("kit", input.lastPathComponent)]))
        }
    }
    static func belongsToOvateo(_ url: URL) -> Bool {
        guard let domain = url.host?.lowercased() else { return false }
        return domain == host || domain.hasSuffix("." + host)
    }

    private static func creatorPath(_ path: ArraySlice<String>) -> Bool {
        guard let area = path.first else { return true }
        if area == "serie" {
            return path.count == 2 && UUID(uuidString: path.last ?? "") != nil
        }
        #if os(macOS)
        if path.count == 1 && WebsiteSchema.subpage(area) { return true }
        #else
        if path.count == 1 && SocialLink.isSubpage(area) { return true }
        #endif
        return creatorSections.contains(area)
    }

    static func allowed(_ url: URL) -> Bool {
        guard secure(url), belongsToOvateo(url), let hostName = url.host?.lowercased() else { return false }
        let path = url.path(percentEncoded: false)
        let parts = path.split(separator: "/").map(String.init)
        guard !path.contains("\\"), !parts.contains(".."), !parts.contains(".") else { return false }
        let root = parts.first ?? ""
        if primary(url) {
            if legal.contains(root) { return parts.count == 1 }
            if root == "konto" && parts.dropFirst().first == "seite" { return false }
            if root == "c" {
                return parts.count >= 2 && creatorPath(parts.dropFirst(2))
            }
            if root == "v1" { return downloadable(path) }
            return sections.contains(root)
        }
        if ["help.ovateo.com", "fm.ovateo.com"].contains(hostName) { return true }
        // Das Sponsoring-Portal öffnet im Browser und hat kein Creator-Profil.
        if hostName == "sponsoring.ovateo.com" { return false }
        guard hostName.split(separator: ".").count == 3, hostName != "hilfe.ovateo.com" else { return false }
        return creatorPath(parts[...]) || downloadable(path)
    }
    static func document(_ url: URL) -> String? {
        guard primary(url), allowed(url), legal.contains(url.lastPathComponent) else { return nil }
        return url.lastPathComponent
    }
    static func downloadable(_ path: String) -> Bool {
        ["/v1/downloads/", "/v1/media/", "/v1/images/", "/v1/files/", "/v1/library/", "/v1/me/export", "/v1/orders/", "/v1/purchases/", "/v1/me/payments/", "/v1/fm/pdf", "/v1/discord/join/"].contains { path.hasPrefix($0) }
    }
    static func memberLink(_ value: String) -> URL? {
        guard let source = URL(string: value.trimmingCharacters(in: .whitespacesAndNewlines)),
              allowed(source), !source.path.hasPrefix("/v1/"), !source.path.hasPrefix("/abmelden") else { return nil }
        return source
    }
    // Rücksprungziele aus der E-Mail werden nicht übernommen.
    static func signInLink(_ value: String) -> URL? {
        guard let source = URL(string: value.trimmingCharacters(in: .whitespacesAndNewlines)),
              primary(source), source.path == "/anmelden/link", let token = source.fragment,
              token.range(of: #"^[A-Za-z0-9_-]{1,200}$"#, options: .regularExpression) != nil else { return nil }
        return url("/anmelden/link?weiter=%2Fuebersicht#" + token)
    }

    static func query(_ path: String, _ items: [(String, String?)]) -> String {
        var parts = URLComponents()
        parts.path = path
        let values = items.compactMap { name, value in
            value.flatMap { $0.isEmpty ? nil : URLQueryItem(name: name, value: $0) }
        }
        if !values.isEmpty { parts.queryItems = values }
        return (parts.string ?? path).replacingOccurrences(of: "+", with: "%2B")
    }
}

struct Destination: Identifiable {
    let id = UUID()
    let url: URL
    let title: String
    init(_ url: URL, title: String) {
        self.url = url
        self.title = title
    }
}
