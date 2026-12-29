import SwiftUI

struct HandleAvailability: View {
    @Binding var handle: String
    @Environment(Session.self) private var session
    @State private var result = Record()
    var body: some View {
        Group {
            if result["handle"].string == handle {
                if result["available"].bool {
                    Label("Adresse verfügbar", systemImage: "checkmark.circle").foregroundStyle(.green)
                } else {
                    Label("Diese Adresse ist bereits vergeben oder reserviert.", systemImage: "info.circle")
                    ForEach(result["suggestions"].array.map(\.string), id: \.self) { idea in
                        Button(idea) { handle = idea }
                    }
                }
            }
        }.task(id: handle) {
            let value = handle
            do {
                try await Task.sleep(for: .milliseconds(500))
                let reply = try await session.api.record("/handles/" + value.segment)
                if !Task.isCancelled && handle == value { result = reply }
            } catch { if !Task.isCancelled { result = Record() } }
        }
    }
}

struct LinkEntry: View {
    let open: (URL) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var text = ""
    private var url: URL? {
        let value = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let url = URL(string: value),
            MacLinks.accepts(url)
        else { return nil }
        return url
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Label("Ovateo-Link öffnen", systemImage: "link").font(.title2.bold())
            Text(
                "Füge den vollständigen Link aus einer Nachricht oder E-Mail ein. Private Links bleiben bei der Eingabe verborgen."
            )
            SecureField("https://ovateo.com/…", text: $text).textFieldStyle(.roundedBorder)
            if url == nil, let custom = CustomCreatorDomain(text) {
                Text("Ovateo prüft nur den Domainnamen. Zusätzliche Linkparameter werden verworfen.").foregroundStyle(
                    .secondary)
                ActionButton("Eigene Creator-Domain prüfen und öffnen", system: "globe") {
                    let before = text
                    let link = try await custom.resolve()
                    guard text == before else { return }
                    text = ""
                    dismiss()
                    await Task.yield()
                    open(link)
                }
            } else if url == nil && !text.isEmpty {
                Text("Überprüfe, ob der Link vollständig ist und zu Ovateo gehört.").foregroundStyle(.secondary)
            }
            HStack {
                Button("Abbrechen") {
                    text = ""
                    dismiss()
                }.keyboardShortcut(.cancelAction)
                Spacer()
                Button("Öffnen") {
                    guard let url else { return }
                    text = ""
                    dismiss()
                    Task { @MainActor in
                        await Task.yield()
                        open(url)
                    }
                }.keyboardShortcut(.defaultAction).disabled(url == nil)
            }
        }.padding(24).frame(width: 470)
    }
}

struct MacPrivateLink: Identifiable {
    enum Kind: String {
        case consent = "/einwilligung"
        case payout = "/einwilligung/auszahlung"
        case unsubscribe = "/abmelden"
        case waitlist = "/warteliste"
        case appointment = "/termin"
        case moderation = "/stream-freigabe"
        var title: String {
            switch self {
            case .consent: "Einwilligung"
            case .payout: "Auszahlung einrichten"
            case .unsubscribe: "E-Mails abbestellen"
            case .waitlist: "Warteliste"
            case .appointment: "Termin"
            case .moderation: "Stream-Moderation"
            }
        }
    }
    let id = UUID()
    let kind: Kind
    private let token: String
    init?(_ url: URL) {
        guard Routes.primary(url), url.query == nil, let kind = Kind(rawValue: url.path),
            let fragment = url.fragment,
            fragment.range(of: #"^[A-Za-z0-9_-]{1,200}$"#, options: .regularExpression) != nil
        else { return nil }
        self.kind = kind
        token = fragment
    }
    enum Action {
        case view, grant, decline, unsubscribe, payout, join, leave, cancelAppointment
        case decide(String, Bool)
    }
    func request(_ action: Action) throws -> URLRequest {
        let path: String
        var body: [String: Any]? = ["token": token]
        switch (kind, action) {
        case (.consent, .view): path = "/guardian-consents/view"
        case (.consent, .grant), (.consent, .decline):
            path = "/guardian-consents/decide"
            if case .grant = action { body?["decision"] = "grant" } else { body?["decision"] = "decline" }
        case (.payout, .view): path = "/guardian-payouts/view"
        case (.payout, .payout): path = "/guardian-payouts/link"
        case (.appointment, .view): path = "/link-bookings/view"
        case (.appointment, .cancelAppointment): path = "/link-bookings/cancel"
        case (.waitlist, .join): path = "/waitlist/confirm"
        case (.waitlist, .leave): path = "/waitlist/leave"
        case (.unsubscribe, .unsubscribe): path = "/email-unsubscribe"
        case (.moderation, .view):
            path = "/stream-moderation"
            body = nil
        case (.moderation, .decide(let id, let approve)):
            guard UUID(uuidString: id) != nil else { throw APIError.rejected }
            path = "/stream-moderation/" + id + "/decision"
            body = ["approve": approve]
        default: throw APIError.rejected
        }
        guard let url = Routes.url("/v1" + path), Routes.primary(url) else { throw APIError.rejected }
        var result = URLRequest(url: url)
        result.httpShouldHandleCookies = false
        result.httpMethod = body == nil ? "GET" : "POST"
        result.setValue(Routes.origin, forHTTPHeaderField: "Origin")
        if kind == .moderation { result.setValue(token, forHTTPHeaderField: "x-moderation-token") }
        if let body {
            result.httpBody = try JSONSerialization.data(withJSONObject: body)
            result.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        return result
    }

    // A shared link authorizes only this action. Do not attach account cookies or follow redirects.
    @MainActor func perform(_ action: Action, using exchange: ExternalPageRequest? = nil) async throws -> Record {
        let query = try request(action)
        let data: Data
        let http: HTTPURLResponse
        if let exchange {
            (data, http) = try await exchange(query)
        } else {
            let config = URLSessionConfiguration.ephemeral
            config.httpShouldSetCookies = false
            config.httpCookieStorage = nil
            config.urlCredentialStorage = nil
            config.urlCache = nil
            config.timeoutIntervalForRequest = 20
            let transport = URLSession(configuration: config, delegate: DirectOnly(), delegateQueue: nil)
            defer { transport.finishTasksAndInvalidate() }
            let (bytes, response) = try await transport.data(for: query)
            guard let output = response as? HTTPURLResponse else { throw APIError.unexpected }
            data = bytes
            http = output
        }
        guard (200..<300).contains(http.statusCode) else {
            if [401, 403, 404, 410, 422].contains(http.statusCode) {
                throw EditFailure("Dieser Link ist ungültig oder abgelaufen. Fordere bei Bedarf einen neuen an.")
            }
            throw APIError.service(http.statusCode, (try? Record(data: data))?["code"].string)
        }
        return try Record(data: data)
    }
}

@MainActor @Observable final class MacPrivatePage {
    let link: MacPrivateLink
    private let exchange: ExternalPageRequest?
    var data = Record()
    private(set) var issue: String?
    private(set) var expired = false
    private var latest = 0
    var canContinuePayout: Bool {
        link.kind == .payout && ["verifying", "requirements_due"].contains(data["status"].string) && !expired
    }

    init(_ link: MacPrivateLink, exchange: ExternalPageRequest? = nil) {
        self.link = link
        self.exchange = exchange
    }

    func perform(_ action: MacPrivateLink.Action) async throws -> Record {
        try await link.perform(action, using: exchange)
    }

    func load() async {
        guard !expired, link.kind != .waitlist, link.kind != .unsubscribe else { return }
        latest += 1
        let current = latest
        do {
            let next = try await perform(.view)
            guard !Task.isCancelled && current == latest else { return }
            data = next
            issue = nil
        } catch {
            guard !Task.isCancelled && current == latest else { return }
            expired = error is EditFailure
            if expired { data = Record() }
            issue = error.localizedDescription
        }
    }
}

struct PrivateLinkView: View {
    @State private var page: MacPrivatePage
    private var link: MacPrivateLink { page.link }
    private var data: Record { page.data }
    init(link: MacPrivateLink) { _page = State(initialValue: MacPrivatePage(link)) }
    init(page: MacPrivatePage) { _page = State(initialValue: page) }
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var phase
    @State private var done = ""
    @State private var handling = false
    @State private var confirmed = false
    var body: some View {
        NavigationStack {
            Form {
                if !done.isEmpty {
                    Label(done, systemImage: "checkmark.circle.fill").foregroundStyle(.green)
                    if link.kind == .waitlist, let handle = data["handle"].string.nonempty,
                       let slug = data["slug"].string.nonempty, let url = Routes.url("/c/" + handle.segment + "/aktion/" + slug.segment) {
                        Text(data["creator_name"].string)
                        Text(data["starts_at"].date).foregroundStyle(.secondary)
                        NavigationLink("Aktionsseite") { LinkedContent(url: url, title: data.name) }
                    }
                } else if link.kind == .waitlist {
                    ActionButton("Teilnahme bestätigen", confirm: "Auf der Warteliste eintragen?") {
                        let reply = try await page.perform(.join)
                        page.data = reply
                        done = "Teilnahme bestätigt · " + reply.name
                    }
                    ActionButton("Austragen", confirm: "Von der Warteliste entfernen?", destructive: true) {
                        page.data = try await page.perform(.leave)
                        done = "Du hast dich von der Warteliste abgemeldet."
                    }
                } else if link.kind == .unsubscribe {
                    Text(
                        "Der Link bezieht sich auf die Benachrichtigungen aus der betreffenden E-Mail. Deine Mitgliedschaft bleibt bestehen."
                    )
                    ActionButton("E-Mails abbestellen", confirm: "Diese E-Mails abbestellen?") {
                        _ = try await page.perform(.unsubscribe)
                        done = "Diese E-Mails sind abbestellt."
                    }
                } else {
                    if let issue = page.issue {
                        if page.expired { Text(issue) } else { Retry(error: issue) { await page.load() } }
                    } else if !data.exists {
                        ProgressView()
                    } else {
                        Section(data["creator_name"].string) {
                            switch link.kind {
                            case .appointment: appointment
                            case .consent: consent
                            case .payout: payout
                            case .moderation: moderation
                            case .unsubscribe, .waitlist: EmptyView()
                            }
                        }
                    }
                }
            }.formStyle(.grouped).navigationTitle(link.kind.title)
                .toolbar { Button("Schliessen") { dismiss() }.keyboardShortcut(.cancelAction) }
        }.frame(width: 560, height: 520)
            .task(id: phase) {
                guard (phase == .active || !data.exists) && link.kind != .unsubscribe && link.kind != .waitlist && done.isEmpty else {
                    return
                }
                await page.load()
                while phase == .active && !Task.isCancelled && link.kind == .moderation && !page.expired {
                    do { try await Task.sleep(for: .seconds(5)) } catch { return }
                    if !handling { await page.load() }
                }
            }
    }
    @ViewBuilder private var appointment: some View {
        Text(data.name).font(.title2.bold())
        if let date = data["starts_at"].string.apiDate, let zone = TimeZone(identifier: data["time_zone"].string) {
            Text(date, format: .dateTime.day().month(.wide).year().hour().minute().timeZone())
                .environment(\.timeZone, zone)
        } else { Text(data["starts_at"].date) }
        switch data["status"].string {
        case "booked":
            ActionButton("Termin absagen", confirm: "Diesen Termin verbindlich absagen?", destructive: true) {
                _ = try await page.perform(.cancelAppointment)
                done = "Der Termin wurde abgesagt."
            }
        case "past": Text("Der Termin ist vorbei.")
        default: Text("Der Termin wurde abgesagt.")
        }
    }
    @ViewBuilder private var consent: some View {
        if data["status"].string == "requested" {
            Text(
                "Als gesetzliche Vertretung entscheidest du über die Seite @\(data["handle"].string). Dort sind Beiträge, Mitgliedschaften, Dateiverkäufe und Trinkgelder möglich."
            )
            Text(
                "Bis zum 18. Geburtstag laufen Auszahlungen über dich. Bezahlte Nachrichten bleiben gesperrt. Stripe prüft deine Identität anhand eines Ausweises."
            )
            NavigationLink("Nutzungsbedingungen lesen") { LegalView(name: "nutzungsbedingungen") }
            Toggle("Ich bin die gesetzliche Vertretung und habe die Bedingungen gelesen.", isOn: $confirmed)
            ActionButton("Zustimmen und ausweisen", confirm: "Der Seite zustimmen und zur Identitätsprüfung wechseln?")
            {
                guard !handling else { return }
                handling = true
                defer { handling = false }
                let result = try await page.perform(.grant)
                if result["identity_check_url"].exists {
                    try openStripe(result["identity_check_url"].string, host: "verify.stripe.com")
                }
                done = "Die Einwilligung wird nach erfolgreicher Identitätsprüfung wirksam."
            }.disabled(!confirmed || handling)
            ActionButton("Ablehnen", confirm: "Einwilligung für diese Seite ablehnen?", destructive: true) {
                guard !handling else { return }
                handling = true
                defer { handling = false }
                _ = try await page.perform(.decline)
                done = "Einwilligung abgelehnt."
            }.disabled(handling)
        } else {
            Text("Für diese Anfrage ist keine weitere Entscheidung erforderlich.")
        }
    }
    @ViewBuilder private var payout: some View {
        switch data["status"].string {
        case "active": Label("Das Auszahlungskonto ist eingerichtet.", systemImage: "checkmark.circle")
        case "verifying": Text("Stripe prüft deine Angaben.")
        default:
            Text(
                "Bis zum 18. Geburtstag erhältst du als gesetzliche Vertretung die Auszahlungen auf dein Konto. Deine Bankverbindung und Ausweisdaten gibst du direkt bei Stripe ein."
            )
        }
        if page.canContinuePayout {
            ActionButton("Bei Stripe fortfahren") {
                let result = try await page.perform(.payout)
                try openStripe(result["url"].string, host: "connect.stripe.com")
            }
        }
        Button("Status prüfen") { Task { await page.load() } }
    }
    private func openStripe(_ address: String, host: String) throws {
        guard let url = URL(string: address), Routes.secure(url), url.host == host, NSWorkspace.shared.open(url) else {
            throw APIError.rejected
        }
    }
    @ViewBuilder private var moderation: some View {
        Records(data["pending"].array, empty: "Keine Nachrichten warten auf Freigabe") { row in
            VStack(alignment: .leading, spacing: 7) {
                MemberRow(
                    title: row.name.nonempty ?? "Anonym", subtitle: row["created_at"].date, detail: row["amount"].money)
                Text(row["message"].string)
                HStack {
                    ActionButton("Freigeben", confirm: "Diese Nachricht im Stream anzeigen?") {
                        try await decide(row.id, true)
                    }
                    ActionButton("Ablehnen", confirm: "Nachricht ablehnen?", destructive: true) {
                        try await decide(row.id, false)
                    }
                }.disabled(handling)
            }
        }
        Button("Aktualisieren", systemImage: "arrow.clockwise") { Task { await page.load() } }
    }
    private func decide(_ id: String, _ approve: Bool) async throws {
        guard !handling else { return }
        handling = true
        defer { handling = false }
        _ = try await page.perform(.decide(id, approve))
        await page.load()
    }
}

enum CalendarSubscription {
    static func url(_ input: String) -> URL? {
        guard let source = URL(string: input), Routes.primary(source), source.fragment == nil, source.query == nil,
            source.path == "/v1/calendars/" + source.lastPathComponent, StreamSource.valid(source.lastPathComponent),
            var parts = URLComponents(url: source, resolvingAgainstBaseURL: false)
        else { return nil }
        parts.scheme = "webcals"
        return parts.url
    }
}

/// Only query Ovateo for a verified domain. The original URL is never fetched.
struct CustomCreatorDomain {
    let hostname: String
    private let path: String
    init?(_ input: String) {
        guard let url = URL(string: input.trimmingCharacters(in: .whitespacesAndNewlines)),
            Routes.secure(url), !Routes.belongsToOvateo(url), let domain = url.host?.lowercased(),
            domain.count <= 253,
            domain.range(of: #"^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$"#, options: .regularExpression)
                != nil,
            !url.path(percentEncoded: false).contains("\\"),
            !url.path(percentEncoded: false).split(separator: "/").contains(where: { $0 == "." || $0 == ".." })
        else { return nil }
        hostname = domain
        path = url.path(percentEncoded: true)
    }
    func destination(_ handle: String) -> URL? {
        guard CreatorOptions.validHandle(handle) else { return nil }
        return Routes.memberLink(Routes.origin + "/c/" + handle + path)
    }
    func resolve() async throws -> URL {
        let client = StreamSource.transport()
        defer { client.invalidateAndCancel() }
        guard let url = Routes.url("/v1/hosts/" + hostname.segment) else { throw APIError.rejected }
        let (data, response) = try await client.data(from: url)
        guard (response as? HTTPURLResponse)?.statusCode == 200,
            let link = try destination(Record(data: data)["handle"].string)
        else {
            throw EditFailure("Die Domain oder diese Seite ist bei Ovateo nicht verfügbar.")
        }
        return link
    }
}
