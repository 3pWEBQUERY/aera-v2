import SwiftUI

enum StudioExtensionArea: String, CaseIterable {
    case community, sponsoring, api
    init(_ query: StudioPageQuery) {
        self = Self(rawValue: query["bereich"]) ?? .community
    }
    var title: LocalizedStringKey {
        switch self {
        case .community: "Community-Ziele"
        case .sponsoring: "Sponsoring"
        case .api: "Entwicklerzugänge"
        }
    }
}

struct StudioExtensions: View {
    let opening: StudioPageQuery
    @State private var area: StudioExtensionArea
    @Environment(Session.self) private var session

    init(opening: StudioPageQuery) {
        self.opening = opening
        _area = State(initialValue: StudioExtensionArea(opening))
    }

    var body: some View {
        if DeskScope(session.member).isOwner {
            VStack(spacing: 0) {
                Picker("Erweiterungen", selection: $area) {
                    ForEach(StudioExtensionArea.allCases, id: \.self) { Text($0.title).tag($0) }
                }.labelsHidden().pickerStyle(.segmented).frame(maxWidth: 630).padding()
                Divider()
                switch area {
                case .community: ExtensionCommunity()
                case .sponsoring: SponsoringStudio()
                case .api: DeveloperAccess()
                }
            }.navigationTitle("Erweiterungen").id(DeskScope(session.member))
                .onChange(of: opening) { _, value in area = StudioExtensionArea(value) }
        } else {
            ContentUnavailableView("Kein Zugriff", systemImage: "lock")
        }
    }
}

struct ExtensionGoal {
    let setup: Record
    static func count(_ text: String) -> Int? {
        let value = text.trimmedMarketText
        guard !value.isEmpty, value.allSatisfy({ $0.isASCII && $0.isNumber }),
              let count = Int(value), (0...1_000_000).contains(count) else { return nil }
        return count
    }
    func body(_ text: String) throws -> [String: Any] {
        guard let goal = Self.count(text) else { throw APIError.rejected }
        // Preserve the exact published kit, including temporarily unavailable packages.
        let current = try setup.decode(KitSettings.self)
        var fields = try Record(data: current.data()).object
        fields["challenge_goal"] = goal
        return fields
    }
    @MainActor func save(_ text: String, api: API) async throws -> Int {
        let result = try await api.record("/ecosystem/setup", .put, body(text))
        guard result["revision"].number == setup["revision"].number + 1 else { throw APIError.unexpected }
        return result["revision"].number
    }
}

private struct ExtensionCommunity: View {
    @Environment(MacNavigation.self) private var navigation
    @Environment(Session.self) private var session
    @State private var goal = ""
    @State private var saved = false

    var body: some View {
        MemberList("/ecosystem/studio") { data, _, reload in
            let setup = data["setup"]
            let count = setup["challenge_goal"].number
            Section("Community-Ziele") {
                HStack {
                    TextField("Abschlüsse pro Folge", text: $goal).frame(maxWidth: 400)
                        .onChange(of: goal) { _, _ in saved = false }
                    ActionButton("Ziel speichern", system: "checkmark") {
                        _ = try await ExtensionGoal(setup: setup).save(goal, api: session.api)
                        await reload()
                        saved = true
                    }.disabled(ExtensionGoal.count(goal) == nil || ExtensionGoal.count(goal) == count)
                    if saved { Label("Gespeichert", systemImage: "checkmark.circle").foregroundStyle(.green) }
                }
                Text("Ein Abschluss pro Fan und Folge. Mit 0 blendest du das Ziel aus.").foregroundStyle(.secondary)
                if ExtensionGoal.count(goal) == nil { Text("0 – 1 000 000").foregroundStyle(.red) }
                HStack {
                    Button("Folgen bearbeiten", systemImage: "pencil") { navigation.go("/studio/serien") }
                    NavigationLink("Community in OBS") { LiveDirector() }
                    Button("Aktualisieren", systemImage: "arrow.clockwise") {
                        Task { await reload(); saved = false }
                    }
                }.buttonStyle(.borderless)
            }.onChange(of: setup["revision"].number, initial: true) { _, _ in goal = String(count) }

            Section("Fortschritt je Folge") {
                Records(data["activity"].array, empty: "Noch keine Folgen mit Schritten") { row in
                    Button {
                        session.open("/c/" + data["handle"].string.segment + "/serie/" + row.id.segment, row.name)
                    } label: {
                        VStack(alignment: .leading, spacing: 6) {
                            MemberRow(title: row.name, detail: count > 0 ? "\(row["completed"].number) / \(count)" : "",
                                      icon: "checklist")
                            HStack {
                                Text("Gespeichert")
                                Text(String(row["saved"].number)).bold()
                                Text("Abgeschlossen")
                                Text(String(row["completed"].number)).bold()
                            }.font(.caption).foregroundStyle(.secondary)
                            if count > 0 {
                                ProgressView(value: Double(min(count, row["completed"].number)), total: Double(count))
                            }
                        }.contentShape(Rectangle()).padding(.vertical, 6)
                    }.buttonStyle(.plain)
                }
            }
        }
    }
}

struct StudioSponsoringLinks: View {
    let data: KitStudioData
    @Environment(\.locale) private var locale
    @Environment(MacNavigation.self) private var navigation
    @State private var copied = false
    static func embed(handle: String, language: String) -> String? {
        guard CreatorOptions.validHandle(handle) else { return nil }
        let widget = Routes.sponsoring.appending(path: "einbetten/" + handle)
            .appending(queryItems: [URLQueryItem(name: "lang", value: language == "de" ? "de" : "en")])
        return #"<iframe src="\#(widget.absoluteString)" title="Ovateo Media-Kit" loading="lazy" width="100%" height="420" style="border:0" referrerpolicy="no-referrer" sandbox="allow-popups allow-popups-to-escape-sandbox"></iframe>"#
    }

    var body: some View {
        Section("Sponsoring") {
            NavigationLink("Verzeichnis") { SponsorDirectory() }
            NavigationLink("Offene Kampagnen") { PublicCampaigns() }
            NavigationLink("Meine Bewerbungen") { PartnershipDesk(tab: "creator") }
            NavigationLink("Meine Kampagnen") { PartnershipDesk(tab: "brand") }
            NavigationLink("Briefing importieren") { ImportedSponsorBrief() }
            Button("Alle Anfragen") { navigation.go("/studio/anfragen") }
            if data.inbox {
                Button("Paket erstellen", systemImage: "plus") { navigation.go("/studio/anfragen/angebote/neu?art=sponsoring") }
            } else {
                NavigationLink("Postfach aktivieren") { StudioFeatures() }
            }
        }
        if data.setup.listed, data.online,
           let embed = Self.embed(handle: data.handle, language: locale.language.languageCode?.identifier ?? "en") {
            Section("Media-Kit auf deiner Website") {
                Text(verbatim: embed).font(.callout.monospaced()).textSelection(.enabled)
                Button(copied ? "Kopiert" : "Einbettungscode kopieren", systemImage: "doc.on.doc") {
                    NSPasteboard.general.clearContents()
                    copied = NSPasteboard.general.setString(embed, forType: .string)
                }
                NavigationLink("Vorschau") { PublicMediaKit(handle: data.handle, own: true) }
            }
        }
    }
}

struct ExtensionAccessDraft {
    static let scopes = ["profile", "episodes", "activity", "sponsoring"]
    var name = ""
    var selected = Set<String>()
    func body(existing: Int) throws -> [String: Any] {
        guard existing < 12, name.marketLength(1, 68), !selected.isEmpty, selected.isSubset(of: Set(Self.scopes))
        else { throw APIError.rejected }
        return ["name": name.trimmedMarketText, "scopes": Self.scopes.filter { selected.contains($0) }]
    }

    @MainActor func create(existing: Int, api: API) async throws -> ExtensionAccessKey {
        let fields = try body(existing: existing)
        let data = try await api.record("/extensions/create", .post, fields)
        return try ExtensionAccessKey(data, scopes: Record(fields)["scopes"].array.map(\.string))
    }
    @MainActor static func rotate(_ row: Record, api: API) async throws -> ExtensionAccessKey {
        guard UUID(uuidString: row.id) != nil else { throw APIError.rejected }
        let data = try await api.record("/extensions/rotate", .post, ["id": row.id])
        guard data.id != row.id else { throw APIError.unexpected }
        return try ExtensionAccessKey(data, scopes: row["scopes"].array.map(\.string))
    }
    @MainActor static func revoke(_ row: Record, api: API) async throws {
        guard UUID(uuidString: row.id) != nil else { throw APIError.rejected }
        let result = try await api.record("/extensions/revoke", .post, ["id": row.id])
        guard result["removed"].bool else { throw APIError.unexpected }
    }
}

struct ExtensionAccessKey: Identifiable {
    let id: String
    let token: String
    let scopes: [String]
    @MainActor init(_ data: Record, scopes: [String]) throws {
        guard UUID(uuidString: data.id) != nil, !scopes.isEmpty,
              Set(scopes).isSubset(of: Set(ExtensionAccessDraft.scopes)) else { throw APIError.unexpected }
        id = data.id
        token = data["token"].string
        _ = try ExtensionProbe.request(token)
        self.scopes = scopes
    }
}

private struct DeveloperAccess: View {
    @Environment(Session.self) private var session
    @State private var draft = ExtensionAccessDraft()
    @State private var issued: ExtensionAccessKey?
    @State private var busy = false
    private static let labels = [
        "profile": "Name, Handle und Link", "episodes": "Veröffentlichte Folgen und Live-Status",
        "activity": "Follower, Beiträge und Fortschritt als Summen", "sponsoring": "Öffentliches Media-Kit und buchbare Pakete",
    ]
    var body: some View {
        MemberList("/ecosystem/studio") { data, _, reload in
            let apps = data["apps"].array
            Section("Eigene Anwendung verbinden") {
                TextField("Name der Anwendung", text: $draft.name)
                ForEach(ExtensionAccessDraft.scopes, id: \.self) { right in
                    Toggle(LocalizedStringKey(Self.labels[right] ?? right), isOn: Binding(
                        get: { draft.selected.contains(right) },
                        set: { if $0 { draft.selected.insert(right) } else { draft.selected.remove(right) } }
                    ))
                }
                ActionButton("Zugang erstellen", system: "key", confirm: "Der neue Zugang darf die ausgewählten Daten lesen.") {
                    busy = true
                    defer { busy = false }
                    issued = try await draft.create(existing: apps.count, api: session.api)
                    draft = ExtensionAccessDraft()
                }.disabled((try? draft.body(existing: apps.count)) == nil || issued != nil)
                LabeledContent("Verbundene Anwendungen", value: "\(apps.count) / 12")
            }
            Section("Verbundene Anwendungen") {
                ForEach(apps, id: \.id) { row in
                    VStack(alignment: .leading, spacing: 8) {
                        Text(row.name).font(.headline)
                        EpisodeExtensionScopes(row: row)
                        HStack {
                            ActionButton("Zugang erneuern", confirm: "Den bisherigen Schlüssel für diese Anwendung ungültig machen?") {
                                busy = true
                                defer { busy = false }
                                issued = try await ExtensionAccessDraft.rotate(row, api: session.api)
                            }
                            ActionButton("Widerrufen", confirm: "Zugang widerrufen?", destructive: true) {
                                busy = true
                                defer { busy = false }
                                try await ExtensionAccessDraft.revoke(row, api: session.api)
                                await reload()
                            }
                        }.buttonStyle(.borderless)
                    }.padding(.vertical, 5)
                }
            }
            Section {
                LabeledContent("Feed-Adresse") { Text(ExtensionProbe.endpoint).textSelection(.enabled) }
                EpisodeExtensionGuide()
            }.sheet(item: $issued, onDismiss: { Task { await reload() } }) { key in
                IssuedExtensionView(key: key, online: data["online"].bool)
            }
        }.disabled(busy)
    }
}

private struct IssuedExtensionView: View {
    let key: ExtensionAccessKey
    let online: Bool
    @Environment(\.dismiss) private var dismiss
    @State private var copied = false
    var body: some View {
        VStack(spacing: 16) {
            Text("Privater Zugang. Bewahre ihn sicher auf. Er wird nur jetzt angezeigt.").font(.headline)
            Text(verbatim: key.token).font(.body.monospaced()).textSelection(.enabled).privacySensitive()
            Button(copied ? "Kopiert" : "In die Zwischenablage kopieren", systemImage: "doc.on.doc") {
                let board = NSPasteboard.general
                board.prepareForNewContents(with: .currentHostOnly)
                copied = board.setString(key.token, forType: .string)
                let count = board.changeCount
                Task { @MainActor in
                    try? await Task.sleep(for: .seconds(60))
                    if board.changeCount == count { board.clearContents() }
                }
            }
            if online {
                ExtensionProbe(token: key.token, scopes: key.scopes)
            } else { Text("Veröffentliche zuerst deine Creator-Seite.") }
            Button("Fertig") { dismiss() }.keyboardShortcut(.defaultAction)
        }.padding(26).frame(minWidth: 580)
    }
}
