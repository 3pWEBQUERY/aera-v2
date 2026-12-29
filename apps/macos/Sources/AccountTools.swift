import SwiftUI

struct DiscordMemberships: View {
    @Environment(Session.self) private var session
    @Environment(\.scenePhase) private var phase
    @State private var state = MemberResource()
    @State private var disconnected = false
    static func joinURL(_ handle: String) -> URL? {
        guard CreatorOptions.validHandle(handle) else { return nil }
        return Routes.url("/v1/discord/join/" + handle)
    }
    var body: some View {
        Section {
            if state.value == nil && state.problem == nil && session.member?.team == nil {
                ProgressView("Discord-Verbindungen laden").controlSize(.small)
            }
            if let problem = state.problem { Retry(error: problem) { await load() } }
            if let data = state.value, data["account"].exists || !data.items.isEmpty {
                Text("Discord").font(.headline)
                ForEach(data.items, id: \.discordHandle) { item in
                    HStack {
                        MemberRow(title: item["server"].string, subtitle: item["creator"].name, icon: "headphones")
                        Spacer()
                        if item["joined"].bool {
                            Label("Beigetreten", systemImage: "checkmark.circle")
                        } else if let url = Self.joinURL(item.discordHandle) {
                            ActionButton(
                                "Beitreten", system: "arrow.up.forward.app",
                                confirm:
                                    "Discord im Standardbrowser verbinden? Melde dich dort mit demselben Ovateo-Konto an."
                            ) {
                                guard NSWorkspace.shared.open(url) else { throw APIError.rejected }
                            }
                        }
                    }
                }
                if data["account"].exists {
                    LabeledContent("Verknüpft", value: data["account"].name)
                    ActionButton(
                        "Discord trennen", confirm: "Verknüpfung mit Discord aufheben? Mitgliedsrollen werden entfernt.",
                        destructive: true
                    ) {
                        _ = try await session.api.record("/me/discord", .delete)
                        disconnected = true
                        await load()
                    }
                }
            }
            if disconnected && state.value?["account"].exists == false {
                Label("Discord wurde getrennt.", systemImage: "checkmark.circle")
            }
        }.task(id: phase) { if (phase == .active || state.value == nil) && session.member?.team == nil { await load() } }
    }
    private func load() async { await state.fetch("/me/discord", session.api) }
}

extension Record {
    fileprivate var discordHandle: String { self["creator"]["handle"].string }
}

struct ExtensionProbe: View {
    let token: String
    let scopes: [String]
    @State private var result: Record?
    static let endpoint = Routes.origin + "/v1/extensions/feed"
    static func request(_ key: String) throws -> URLRequest {
        guard key.range(of: "^ov_ext_[A-Za-z0-9_-]{43}$", options: .regularExpression) != nil,
            key.count == 50, let url = URL(string: endpoint)
        else { throw APIError.rejected }
        var request = URLRequest(url: url)
        request.httpShouldHandleCookies = false
        request.setValue("Bearer " + key, forHTTPHeaderField: "Authorization")
        return request
    }
    static func matches(_ data: Record, _ scopes: [String]) -> Bool {
        data["version"].number == 1 && !scopes.isEmpty
            && Set(scopes).isSubset(of: ["profile", "activity", "sponsoring", "episodes"])
            && Set(data.object.keys) == Set(scopes + ["version"])
    }
    var body: some View {
        Text(Self.endpoint).font(.system(.callout, design: .monospaced)).textSelection(.enabled)
        ActionButton("Zugriff prüfen", system: "checkmark.shield") {
            let api = StreamSource.transport()
            defer { api.invalidateAndCancel() }
            let (body, response) = try await api.data(for: Self.request(token))
            let status = (response as? HTTPURLResponse)?.statusCode
            guard status == 200 else {
                throw EditFailure("Der Schlüssel ist inaktiv oder die Seite ist noch nicht veröffentlicht.")
            }
            let data = try Record(data: body)
            guard Self.matches(data, scopes) else {
                throw EditFailure("Die gelieferten Bereiche weichen von den erteilten Rechten ab.")
            }
            result = data
        }
        if let result {
            Label("Zugriff bestätigt", systemImage: "checkmark.shield.fill").foregroundStyle(.green)
            if scopes.contains("profile") { LabeledContent("Profil", value: "@" + result["profile"]["handle"].string) }
            if scopes.contains("episodes") { LabeledContent("Folgen", value: String(result["episodes"].array.count)) }
            if scopes.contains("activity") {
                LabeledContent("Follower", value: String(result["activity"]["followers"].number))
            }
            if scopes.contains("sponsoring") {
                LabeledContent(
                    "Sponsoring",
                    value: result["sponsoring"].exists
                        ? "\(result["sponsoring"]["packages"].array.count) Pakete" : "Privates Media-Kit")
            }
        }
    }
}

struct AdminFilter {
    let key: String
    let label: String
    var options: [(String, String)] = []
    static func fields(_ path: String) -> [AdminFilter] {
        let bool = [("true", "Ja"), ("false", "Nein")]
        let query = Self(key: "query", label: "Suche")
        switch path {
        case "/admin/scans":
            return [
                Self(
                    key: "result", label: "Status",
                    options: [
                        ("pending", "Offen"), ("clean", "Freigegeben"), ("flagged", "Beanstandet"), ("error", "Fehler"),
                    ]),
                Self(
                    key: "kind", label: "Prüfung",
                    options: [
                        ("virus", "Viren"), ("prohibited_content", "Verbotene Inhalte"), ("manual_sample", "Stichprobe"),
                    ]),
            ]
        case "/admin/users":
            return [
                query,
                Self(
                    key: "group", label: "Gruppe",
                    options: [
                        ("creator", "Creator"), ("member", "Mitglieder"), ("guest", "Gäste"), ("team", "Team"),
                        ("suspended", "Gesperrt"),
                    ]),
            ]
        case "/admin/creators":
            return [
                query,
                Self(
                    key: "review_status", label: "Prüfung",
                    options: [("pending", "Offen"), ("approved", "Bestätigt"), ("rejected", "Abgelehnt")]),
            ]
        case "/admin/payments":
            return [
                Self(key: "receipt_number", label: "Belegnummer"),
                Self(
                    key: "risk_level", label: "Risiko",
                    options: [("normal", "Normal"), ("elevated", "Erhöht"), ("highest", "Sehr hoch"), ("elevated,highest", "Verdacht")]),
                Self(key: "has_dispute", label: "Zahlungskonflikt", options: bool),
                Self(key: "has_refund", label: "Rückzahlung", options: bool),
            ]
        case "/admin/reports":
            return [
                Self(
                    key: "status", label: "Stand",
                    options: [
                        ("open,in_review", "Offene Fälle"), ("actioned,dismissed", "Erledigt"), ("open", "Neu"), ("in_review", "In Prüfung"),
                        ("actioned", "Massnahme"), ("dismissed", "Abgewiesen"),
                    ]),
                Self(
                    key: "category", label: "Kategorie",
                    options: [
                        ("minor_safety", "Jugendschutz"), ("illegal", "Rechtswidrig"), ("copyright", "Urheberrecht"),
                        ("harassment", "Belästigung"), ("fraud", "Betrug"), ("adult", "Erwachseneninhalte"),
                        ("spam", "Spam"), ("other", "Sonstiges"),
                    ]),
            ]
        case "/admin/audit-log":
            return [
                Self(key: "actor_user_id", label: "Benutzer-ID"), Self(key: "target_id", label: "Ziel-ID"),
                Self(key: "action", label: "Aktion"),
            ]
        case "/admin/moderation-actions": return [Self(key: "target_id", label: "Ziel-ID")]
        default: return []
        }
    }
    static func route(_ path: String, values: [String: String]) -> String {
        Routes.query(path, fields(path).map { ($0.key, values[$0.key]) })
    }
}
struct AdminQuery: View {
    let area: DeskArea
    @Binding var values: [String: String]
    @State private var open = false
    @State private var fields = [String: String]()
    var body: some View {
        Button(
            "Filter",
            systemImage: values.isEmpty ? "line.3.horizontal.decrease.circle" : "line.3.horizontal.decrease.circle.fill"
        ) {
            fields = values
            open = true
        }.popover(isPresented: $open) {
            VStack {
                Form {
                    ForEach(AdminFilter.fields(area.base), id: \.key) { field in
                        let selected = Binding(
                            get: { fields[field.key] ?? (field.key == "result" ? "pending" : "") },
                            set: { fields[field.key] = $0 })
                        if field.options.isEmpty {
                            TextField(field.label, text: selected)
                        } else {
                            Picker(field.label, selection: selected) {
                                if field.key != "result" { Text("Alle").tag("") }
                                ForEach(field.options, id: \.0) { Text($0.1).tag($0.0) }
                            }
                        }
                    }
                }.formStyle(.grouped)
                HStack {
                    Button("Zurücksetzen") {
                        values = [:]
                        open = false
                    }
                    Spacer()
                    Button("Anwenden") {
                        values = fields.filter { !$0.value.isEmpty }
                        open = false
                    }.keyboardShortcut(.defaultAction)
                }.padding()
            }.frame(width: 405, height: CGFloat(165 + 52 * AdminFilter.fields(area.base).count))
        }
    }
}

struct ScanApprovals: View {
    let rows: [Record]
    let reload: () -> Void
    @Environment(Session.self) private var session
    @State private var chosen = Set<String>()
    private var pending: [Record] { rows.filter { $0["result"].string == "pending" && $0["media_id"].exists } }
    private var ids: [String] { pending.map(\.id).filter(chosen.contains) }
    var body: some View {
        if !pending.isEmpty {
            DisclosureGroup("Mehrere Uploads prüfen") {
                ForEach(pending, id: \.id) { row in
                    HStack {
                        if let url = row["preview_url"].string.nonempty, let path = Photo(url: url, alt: nil).path {
                            ContentPhoto(photo: Photo(url: path, alt: nil)).frame(width: 85, height: 62).clipped()
                        }
                        Toggle(
                            row["media"]["file_name"].string.nonempty ?? row["creator_name"].string,
                            isOn: Binding(
                                get: { chosen.contains(row.id) },
                                set: { value in if value { chosen.insert(row.id) } else { chosen.remove(row.id) } })
                        )
                        .disabled(ids.count >= 100 && !chosen.contains(row.id))
                    }
                }
                let selected = ids
                ActionButton(
                    "Auswahl freigeben (\(selected.count))",
                    confirm: "\(selected.count) ausgewählte Uploads als geprüft freigeben?"
                ) {
                    _ = try await session.api.record("/admin/scans/approve", .post, ["ids": selected])
                    chosen.removeAll()
                    reload()
                }.disabled(selected.isEmpty)
            }
        }
    }
}

/// The QR stays local. Codes only go to the pasteboard on explicit user action.
struct MacAuthenticatorSetup: View {
    let setup: Record
    @State private var copied = false
    @State private var qr: NSImage?

    static func parse(_ raw: String) -> (url: URL, key: String)? {
        guard let parts = URLComponents(string: raw), parts.scheme == "otpauth", parts.host == "totp",
              let url = parts.url, let key = parts.queryItems?.first(where: { $0.name == "secret" })?.value?.nonempty else { return nil }
        return (url, key)
    }

    var body: some View {
        if let data = Self.parse(setup["otpauth_url"].string) {
            Text("Scanne den QR-Code mit deiner Authenticator-App.")
            if let qr {
                Image(nsImage: qr).interpolation(.none).resizable().scaledToFit()
                    .frame(width: 184, height: 184).padding(15).background(.white, in: .rect(cornerRadius: 12))
                    .accessibilityLabel("QR-Code").privacySensitive()
            }
            Link("In Authenticator-App einrichten", destination: data.url)
                .task(id: data.url) { qr = StreamCard.qr(data.url) }
            Text(data.key).font(.body.monospaced()).textSelection(.enabled).privacySensitive()
        }
        let codes = setup["recovery_codes"].strings
        if !codes.isEmpty {
            Text("Bewahre deine Wiederherstellungscodes sicher auf. Sie werden nur einmal angezeigt.")
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 135), alignment: .leading)], alignment: .leading, spacing: 8) {
                ForEach(codes, id: \.self) { code in Text(code).textSelection(.enabled) }
            }.font(.body.monospaced()).privacySensitive()
            Button(copied ? "Kopiert" : "Wiederherstellungscodes kopieren", systemImage: copied ? "checkmark" : "doc.on.doc") {
                let pasteboard = NSPasteboard.general
                pasteboard.prepareForNewContents(with: .currentHostOnly)
                guard pasteboard.setString(codes.joined(separator: "\n"), forType: .string) else { return }
                copied = true
                let revision = pasteboard.changeCount
                Task { @MainActor in
                    try? await Task.sleep(for: .seconds(60))
                    if pasteboard.changeCount == revision { pasteboard.clearContents() }
                    copied = false
                }
            }
        }
    }
}

struct MacNotificationSettings: View {
    @Environment(Session.self) private var session
    @State private var options: NotificationOptions?
    @State private var query = ""
    @State private var issue: String?
    @State private var generation = 0

    static func matching(_ creators: [Creator], query: String) -> [Creator] {
        let text = query.trimmingCharacters(in: .whitespacesAndNewlines)
        return text.isEmpty ? creators : creators.filter { ($0.name + " @" + $0.handle).localizedStandardContains(text) }
    }

    var body: some View {
        List {
            MacNotificationControls(device: session.push)
            if let issue { Retry(error: issue) { await load() } }
            if let options {
                if options.prefs.isEmpty {
                    Section {
                        Text("Sobald du Creatorn folgst, kannst du ihre Mitteilungen hier einzeln einstellen.")
                            .foregroundStyle(.secondary)
                        Button("Creator entdecken") { session.open("/entdecken", "Entdecken") }
                    }
                } else {
                    if options.creators.count > 3 || !query.isEmpty {
                        HStack {
                            Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
                            TextField("Creator suchen", text: $query).textFieldStyle(.plain)
                            if !query.isEmpty {
                                Button("Suche löschen", systemImage: "xmark.circle.fill") { query = "" }
                                    .buttonStyle(.plain).labelStyle(.iconOnly)
                            }
                        }.padding(.vertical, 7)
                    }
                    let creators = Self.matching(options.creators, query: query)
                    if creators.isEmpty { Text("Keine passenden Creator").foregroundStyle(.secondary) }
                    ForEach(creators) { creator in
                        let entries = options.prefs.filter { $0.creatorId == creator.id && $0.title != nil }
                        if !entries.isEmpty { channels(creator, entries: entries) }
                    }
                }
            } else if issue == nil { ProgressView() }
        }.navigationTitle("Benachrichtigungen")
        .task(id: session.revision) { await load() }
        .refreshable { await load() }
    }

    private func channels(_ creator: Creator, entries: [NotificationOptions.Entry]) -> some View {
        Section {
            ForEach(entries) { entry in
                HStack {
                    Text(LocalizedStringKey(entry.title ?? "")).frame(maxWidth: .infinity, alignment: .leading)
                    channel(entry, push: false)
                    channel(entry, push: true)
                }
            }
        } header: {
            HStack {
                Avatar(creator: creator, size: 32)
                VStack(alignment: .leading) {
                    Text(creator.name).font(.headline)
                    Text("@" + creator.handle).font(.caption).foregroundStyle(.secondary)
                }.lineLimit(1)
                Spacer()
                Text("E-Mail").frame(width: 74)
                Text("Push").frame(width: 74)
            }.textCase(nil)
        }
    }

    @ViewBuilder private func channel(_ entry: NotificationOptions.Entry, push: Bool) -> some View {
        Group {
            if push ? entry.offersPush : entry.offersEmail {
                NotificationSwitch(entry: entry, push: push, update: updated)
            } else { Text("—").foregroundStyle(.tertiary).accessibilityHidden(true) }
        }.frame(width: 74)
    }

    // Merge only the saved field. Another channel can complete in a different
    // order, and a full replacement could revert that channel's newer value.
    private func updated(_ value: NotificationOptions.Entry, _ push: Bool) {
        guard let options else { return }
        self.options = Self.merging(options, value: value, push: push)
    }

    static func merging(_ options: NotificationOptions, value: NotificationOptions.Entry, push: Bool) -> NotificationOptions {
        NotificationOptions(creators: options.creators, prefs: options.prefs.map { previous in
            guard previous.id == value.id else { return previous }
            return NotificationOptions.Entry(kind: previous.kind, creatorId: previous.creatorId,
                pushEnabled: push ? value.pushEnabled : previous.pushEnabled,
                emailEnabled: push ? previous.emailEnabled : value.emailEnabled)
        })
    }

    private func load() async {
        generation += 1
        let current = generation
        do {
            let result: NotificationOptions = try await session.api.get("/me/notification-prefs")
            guard current == generation, !Task.isCancelled else { return }
            options = result
            issue = nil
        } catch { if !Task.isCancelled && current == generation { issue = error.localizedDescription } }
    }
}

private struct NotificationSwitch: View {
    let entry: NotificationOptions.Entry
    let push: Bool
    let update: (NotificationOptions.Entry, Bool) -> Void
    @Environment(Session.self) private var session
    @Environment(Community.self) private var community
    @State private var pending: Bool?
    @State private var issue: String?

    var body: some View {
        let value = push ? entry.pushEnabled : entry.emailEnabled
        Toggle(isOn: Binding(get: { pending ?? value }, set: save)) {
            Text((push ? "Push · " : "E-Mail · ") + (entry.title ?? ""))
        }.labelsHidden().toggleStyle(.switch).controlSize(.small)
            .disabled(pending != nil)
            .accessibilityIdentifier((push ? "push-" : "email-") + entry.id)
            .problem($issue)
    }

    private func save(_ enabled: Bool) {
        guard pending == nil else { return }
        pending = enabled
        Task {
            defer { pending = nil }
            do {
                let change = push ? PreferenceChange(entry, push: enabled) : PreferenceChange(entry, email: enabled)
                let data = try await session.api.data("/v1/me/notification-prefs", method: .put, body: try JSONEncoder().encode(change))
                let options = try Record(data: data).decode(NotificationOptions.self)
                guard let confirmed = options.prefs.first(where: { $0.id == entry.id }) else { throw APIError.unexpected }
                update(confirmed, push)
                if entry.kind == "new_post" && !push { await community.reload() }
            } catch { if !Task.isCancelled { issue = error.localizedDescription } }
        }
    }
}
