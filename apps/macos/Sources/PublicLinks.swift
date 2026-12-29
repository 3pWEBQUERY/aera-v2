import SwiftUI

/// All commerce context stays in the current navigation branch, never in persistent storage.
struct PurchaseOrigin: Equatable {
    let handle: String
    let code: String?
    let referral: String?
    let promo: String?
    let invitation: String?
    let campaign: [String: String]
    var creatorID: String?
    static let parameters = ["l", "von", "rabatt", "einladung", "utm_source", "utm_medium", "utm_campaign"]

    static func publicHandle(_ url: URL) -> String? {
        guard Routes.memberLink(url.absoluteString) != nil, let host = url.host?.lowercased() else { return nil }
        let path = url.path(percentEncoded: false).split(separator: "/").map(String.init)
        let handle: String
        let rest: [String]
        if Routes.primary(url) {
            guard path.count >= 2, path.first == "c" else { return nil }
            handle = path[1]
            rest = Array(path.dropFirst(2))
        } else {
            guard host.hasSuffix("." + Routes.host), let first = host.split(separator: ".").first else { return nil }
            handle = String(first)
            guard !["fm", "help", "sponsoring", "www", "api", "hilfe"].contains(handle) else { return nil }
            rest = path
        }
        guard CreatorOptions.validHandle(handle),
            !(rest.first == "forum" && (rest.dropFirst().first == "moderation" || rest.last == "neu")),
            !(rest.first == "vereinsheft"
                && URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.contains(where: {
                    $0.name == "draft"
                }) == true)
        else { return nil }
        return handle
    }

    init?(_ url: URL) {
        guard let handle = Self.publicHandle(url) else { return nil }
        self.handle = handle
        let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        func value(_ key: String, limit: Int) -> String? {
            let items = query.filter { $0.name == key }
            guard items.count == 1, let content = items.first?.value?.nonempty,
                content.utf16.count <= limit, content.rangeOfCharacter(from: .controlCharacters) == nil
            else { return nil }
            return content
        }
        code = value("l", limit: 40)
        referral = value("von", limit: 40)
        invitation = value("einladung", limit: 200)
        promo = value("rabatt", limit: 60)?.filter { !$0.isWhitespace }.uppercased().nonempty
        campaign = Dictionary(
            uniqueKeysWithValues: ["utm_source", "utm_medium", "utm_campaign"].compactMap { key in
                value(key, limit: 200).map { (key, $0) }
            })
    }
    var hasContext: Bool { code != nil || referral != nil || invitation != nil || promo != nil || !campaign.isEmpty }
    func purchaseFields(for id: String) -> [String: Any] {
        guard id == creatorID, !id.isEmpty else { return [:] }
        var fields = [String: Any]()
        fields["referral_code"] = referral
        fields["tracking_code"] = code
        fields["invite_token"] = invitation
        if !campaign.isEmpty { fields["utm"] = campaign }
        return fields
    }
    func visitFields(for name: String) -> [String: Any] {
        guard name == handle else { return [:] }
        var fields = [String: Any]()
        fields["tracking_code"] = code
        if let source = campaign["utm_source"] { fields["utm"] = ["utm_source": source] }
        return fields
    }
}

private struct PurchaseKey: EnvironmentKey { static let defaultValue: PurchaseOrigin? = nil }
private struct SourceLinkKey: EnvironmentKey { static let defaultValue: URL? = nil }
extension EnvironmentValues {
    var purchaseOrigin: PurchaseOrigin? {
        get { self[PurchaseKey.self] }
        set { self[PurchaseKey.self] = newValue }
    }
    var publicSource: URL? {
        get { self[SourceLinkKey.self] }
        set { self[SourceLinkKey.self] = newValue }
    }
}

struct LinkedContent: View {
    let url: URL
    let title: String
    @Environment(Session.self) private var session
    @State private var origin: PurchaseOrigin?
    @State private var problem: String?
    static func contentWidth(for url: URL) -> CGFloat {
        let parts = url.path(percentEncoded: false).split(separator: "/")
        if let last = parts.last, WebsiteSchema.subpage(String(last)),
           Routes.primary(url) ? (parts.count == 3 && parts.first == "c") : (parts.count == 1 && PurchaseOrigin.publicHandle(url) != nil) {
            return .infinity
        }
        if Routes.primary(url) {
            return parts.count == 2 && (parts.first == "c" || parts.first == "folgen") ? .infinity : 980
        }
        return parts.isEmpty && PurchaseOrigin.publicHandle(url) != nil ? .infinity : 980
    }
    var body: some View {
        Group {
            if let problem {
                Retry(error: problem) { await resolve() }
            } else if PurchaseOrigin(url)?.hasContext == true && origin == nil {
                ProgressView()
            } else {
                MemberDetail(url: url, title: title)
                    .environment(\.purchaseOrigin, origin)
                    .environment(\.publicSource, PurchaseOrigin.publicHandle(url) == nil ? nil : url)
            }
        }.frame(maxWidth: Self.contentWidth(for: url)).task(id: url) { await resolve() }
    }

    private func resolve() async {
        origin = nil
        problem = nil
        guard var context = PurchaseOrigin(url), context.hasContext else { return }
        do {
            let profile = try await session.api.record("/creators/" + context.handle.segment)
            guard let id = profile["creator"].id.nonempty else { throw APIError.unexpected }
            context.creatorID = id
            origin = context
        } catch { if !Task.isCancelled { problem = error.localizedDescription } }
    }
}

/// Resolve only known Ovateo short links. No authenticated headers or automatic redirects.
struct PublicShortcut {
    enum Kind: String {
        case tracking = "l"
        case referral = "e"
        case creator = "w"
        case start
    }
    let kind: Kind
    let code: String
    init?(_ url: URL) {
        guard Routes.primary(url), url.fragment == nil, !url.path.contains("//") else { return nil }
        let parts = url.path.split(separator: "/").map(String.init)
        guard let segment = parts.first, let kind = Kind(rawValue: segment) else { return nil }
        self.kind = kind
        if kind == .start {
            guard parts.count == 1 else { return nil }
            code =
                URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "werber" }?
                .value ?? ""
            if code.isEmpty { return }
        } else {
            guard parts.count == 2 else { return nil }
            code = parts[1]
        }
        guard code.range(of: "^[A-Za-z0-9_-]{1,40}$", options: .regularExpression) != nil else { return nil }
    }
    func destination(_ url: URL) async throws -> URL {
        guard Routes.secure(url) else { throw APIError.rejected }
        if PurchaseOrigin.publicHandle(url) != nil { return url }
        guard let custom = CustomCreatorDomain(url.absoluteString) else { throw APIError.rejected }
        let authorized = try await custom.resolve()
        var parts = URLComponents(url: authorized, resolvingAgainstBaseURL: false)
        parts?.queryItems = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.filter {
            PurchaseOrigin.parameters.contains($0.name)
        }
        guard let destination = parts?.url, PurchaseOrigin.publicHandle(destination) != nil else {
            throw APIError.rejected
        }
        return destination
    }
    func resolve() async throws -> URL {
        guard kind == .tracking || kind == .referral, let link = Routes.url("/" + kind.rawValue + "/" + code) else {
            throw APIError.rejected
        }
        let client = StreamSource.transport()
        defer { client.invalidateAndCancel() }
        let (_, response) = try await client.data(from: link)
        guard let http = response as? HTTPURLResponse, (301...303).contains(http.statusCode),
            let location = http.value(forHTTPHeaderField: "Location"), let target = URL(string: location)
        else {
            throw EditFailure("Der Kurzlink ist nicht mehr verfügbar.")
        }
        return try await destination(target)
    }
}

struct DirectOffer: View {
    let handle, section, slug: String
    @Environment(Session.self) private var session
    @State private var creator = MemberResource()
    @AppStorage(MacLanguage.preference) private var language = ""
    var body: some View {
        Group {
            if let problem = creator.problem {
                Retry(error: problem) { await load() }
            } else if let page = creator.value,
                let kind = ["produkt": "product", "kurs": "course", "bundle": "bundle"][section], !slug.isEmpty
            {
                MemberList(
                    Routes.query(
                        "/creators/" + handle.segment + "/" + kind + "s/" + slug.segment,
                        [("locale", MacLanguage.supported(language) ?? session.member?.locale)])
                ) { offer, _, _ in
                    OfferSection(creator: page["creator"], kind: kind, item: offer)
                }
            } else if slug.isEmpty, let url = Routes.url("/c/" + handle.segment) {
                StoreView(handle: handle, section: section, slug: slug, source: url)
            } else {
                ProgressView()
            }
        }.task(id: handle) { await load() }
    }
    private func load() async { await creator.fetch("/creators/" + handle.segment, session.api) }
}

@MainActor struct MacLoginLink {
    let page: SignInPage
    let destination: String
    init?(_ url: URL) {
        guard Routes.primary(url), url.fragment == nil,
            ["/anmelden", "/registrieren", "/anmelden/bestaetigen", "/anmelden/fertig"].contains(url.path)
        else { return nil }
        let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        page = url.path == "/registrieren" ? .register : .email
        let creator = page == .register && !query.contains { $0.name == "als" && $0.value == "mitglied" }
        // Never accept external redirects, credentials, or private actions as a sign-in destination.
        let next = query.filter { $0.name == "weiter" }
        if next.count == 1, let path = next.first?.value, let target = Routes.url(path),
            target.fragment == nil, Routes.primary(target), let workspace = MacNavigation.workspace(target)
        {
            destination = workspace
        } else if next.count == 1, let path = next.first?.value, let target = Routes.url(path),
            let shortcut = PublicShortcut(target), shortcut.kind == .start {
            destination = Routes.query("/start", [("werber", shortcut.code)])
        } else if next.count == 1, let path = next.first?.value, let target = Routes.url(path),
            Routes.primary(target), target.fragment == nil,
            Routes.memberLink(target.absoluteString) != nil, !target.path.hasPrefix("/einwilligung")
        {
            destination = path
        } else {
            destination = creator ? "/studio" : "/uebersicht"
        }
    }
}

/// Shared by paste, universal links and the page inventory test.
@MainActor enum MacLinks {
    static func home(_ url: URL) -> Bool { Routes.primary(url) && (url.path == "/" || url.path.isEmpty) }
    static func identification(_ url: URL) -> Bool {
        Routes.primary(url) && url.path == "/einwilligung/ausweis" && url.fragment == nil
    }
    static func accepts(_ url: URL) -> Bool {
        home(url) || identification(url) || StreamSource(url) != nil || MacPrivateLink(url) != nil
            || MacLoginLink(url) != nil || PublicShortcut(url) != nil || SponsorLink(url) != nil
            || Routes.signInLink(url.absoluteString) != nil || Routes.marketLink(url.absoluteString) != nil
            || Routes.memberLink(url.absoluteString) != nil || MacNavigation.workspace(url) != nil
    }
    static func publicInvitation(_ url: URL) -> Bool {
        guard Routes.primary(url) else { return false }
        let items = url.path.split(separator: "/")
        if items.count == 2, items.first == "geschenk" { return items[1].count <= 200 }
        return url.path == "/einladung" && url.fragment?.isEmpty == false
    }
}
