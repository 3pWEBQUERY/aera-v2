import SwiftUI

struct SupportSession: View {
    let id: String
    let done: () -> Void
    @Environment(Session.self) private var session
    @State private var source = MemberResource()
    private var path: String { "/admin/support-sessions/" + id.segment }
    var body: some View {
        Section("Protokollierter Supportzugriff") {
            ActionButton("Zugriff beenden") {
                _ = try await session.api.record(path, .delete)
                done()
            }
            if let error = source.problem { Text(error) }
            if let data = source.value { DeskFacts(row: data) }
        }.task {
            await source.fetch(path + "/account", session.api)
            if let end = source.value?["session"]["expires_at"].string.apiDate {
                do { try await Task.sleep(for: .seconds(max(0, end.timeIntervalSinceNow))) } catch { return }
                done()
            }
        }.onDisappear {
            let current = path
            Task { _ = try? await session.api.record(current, .delete) }
        }
    }
}

struct ExtensionsDesk: View {
    let value: Record
    @Binding var pending: StudioAction?
    var body: some View {
        LabeledContent("Feed-Adresse") { Text(ExtensionProbe.endpoint).textSelection(.enabled) }
        Records(value["apps"].array) { row in
            HStack {
                Text(row.name)
                EpisodeExtensionScopes(row: row)
                Spacer()
                Button("Zugang erneuern") {
                    pending = StudioAction(
                        title: "Zugang erneuern", operation: "post /extensions/rotate", path: "/extensions/rotate",
                        seed: row, message: "Den bisherigen Schlüssel für diese Anwendung ungültig machen?")
                }
                Button("Widerrufen", role: .destructive) {
                    pending = StudioAction(
                        title: "Widerrufen", operation: "post /extensions/revoke", path: "/extensions/revoke",
                        seed: row, message: "Zugang widerrufen?", destructive: true)
                }
            }
        }
        EpisodeExtensionGuide()
    }
}

struct WikiDesk: View {
    let endpoint: String
    var action: String?
    var requested: String?
    @Environment(Session.self) private var session
    @State private var history = MemberResource()
    @State private var selected: Record?
    @State private var draft: WikiDraft?
    @State private var issue: String?
    private var path: String { endpoint + "/wiki" }
    private var current: Int { history.rows.first?["revision"].number ?? 0 }

    static func version(_ input: String?) -> Int? {
        guard let input, (1...9).contains(input.count), input.allSatisfy({ $0.isASCII && $0.isNumber }),
              let value = Int(input), value > 0 else { return nil }
        return value
    }

    var body: some View {
        List {
            if let problem = history.problem { Retry(error: problem) { await load() } }
            else if history.loading { ProgressView() }
            else if history.value != nil {
                if let issue { Retry(error: issue) { await load() } }
                if let selected {
                    Section {
                        ContentBlocks(data: selected)
                        Button("Bearbeiten") { edit(selected) }
                    } header: { Text("Version " + String(selected["revision"].number)) }
                }
                Section("Versionsverlauf") {
                    if history.rows.isEmpty { Button("Wiki anlegen") { edit(Record()) } }
                    ForEach(history.rows, id: \.wikiNumber) { row in
                        HStack {
                            MemberRow(title: "Version " + String(row.wikiNumber), subtitle: row["created_at"].date,
                                      detail: row["author"].string)
                            Spacer()
                            ActionButton("Ansehen") { selected = try await version(row.wikiNumber) }
                            ActionButton(current == row.wikiNumber ? "Bearbeiten" : "Version übernehmen") {
                                let source = try await version(row.wikiNumber)
                                edit(source)
                            }
                        }
                    }
                }
            }
        }
        .navigationTitle("Wiki")
        .task(id: path) { await load() }
        .refreshable { await load(initial: false) }
        .sheet(item: $draft) { draft in
            WikiComposer(path: path, draft: draft) { await load(initial: false) }
        }
    }

    private func load(initial: Bool = true) async {
        issue = nil
        selected = nil
        await history.fetch(path + "/revisions", session.api)
        guard history.problem == nil, initial, !Task.isCancelled else { return }
        do {
            if let asked = Self.version(requested) { selected = try await version(asked) }
            if action == "bearbeiten" {
                if let selected { edit(selected) }
                else if current == 0 { edit(Record()) }
                else { edit(try await version(current)) }
            }
        } catch { if !Task.isCancelled { issue = error.localizedDescription } }
    }

    private func version(_ number: Int) async throws -> Record {
        try await session.api.record(path + "/revisions/" + String(number))
    }

    private func edit(_ value: Record) {
        draft = WikiDraft(current: current, source: value)
    }
}

private extension Record {
    var wikiNumber: Int { self["revision"].number }
}

struct WikiDraft: Identifiable {
    let id = UUID()
    let current: Int
    let source: Record
    func payload(_ writing: ForumWriting) throws -> [String: Any] {
        // The latest revision stays the precondition even when restoring an older draft.
        ["revision": current, "blocks": try writing.payload()]
    }
}

private struct WikiComposer: View {
    let path: String
    let draft: WikiDraft
    let reload: () async -> Void
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var writing: ForumWriting
    @State private var saving = false
    @State private var issue: String?
    @State private var discard = false
    private var changed: Bool {
        guard let blocks = try? writing.payload() else { return true }
        return !NSArray(array: blocks).isEqual(to: draft.source["blocks"].array.map(\.raw))
    }

    init(path: String, draft: WikiDraft, reload: @escaping () async -> Void) {
        self.path = path
        self.draft = draft
        self.reload = reload
        _writing = State(initialValue: ForumWriting(draft.source["blocks"].array))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Wiki bearbeiten").font(.title2.bold())
            if draft.source.wikiNumber > 0 && draft.source.wikiNumber != draft.current {
                Label("Version " + String(draft.source.wikiNumber), systemImage: "clock.arrow.circlepath")
            }
            ScrollView {
                ForumFields(forum: path.components(separatedBy: "/").dropFirst(2).first ?? "", writing: $writing)
                    .disabled(saving)
            }
            HStack {
                Button("Abbrechen") { if changed { discard = true } else { dismiss() } }
                    .keyboardShortcut(.cancelAction).disabled(saving)
                Spacer()
                if saving { ProgressView().controlSize(.small) }
                Button("Veröffentlichen") { save() }
                    .buttonStyle(.borderedProminent).keyboardShortcut(.defaultAction)
                    .disabled(saving || (!changed && draft.source.wikiNumber == draft.current))
            }
        }
        .padding(22).frame(minWidth: 570, idealWidth: 660, minHeight: 440, idealHeight: 570)
        .interactiveDismissDisabled(changed || saving).problem($issue)
        .confirmationDialog("Änderungen verwerfen?", isPresented: $discard) {
            Button("Verwerfen", role: .destructive) { dismiss() }
        }
    }

    private func save() {
        guard !saving else { return }
        saving = true
        Task {
            defer { saving = false }
            do {
                _ = try await session.api.record(path, .put, draft.payload(writing))
                await reload()
                dismiss()
            } catch { issue = error.localizedDescription }
        }
    }
}

struct CommunityDesk: View {
    var communityHandle: String?
    var initialView: String?
    var initialCursor: String?
    @State private var forumIDs = [String]()
    @State private var ownsPage = false
    @Environment(Session.self) private var session
    @State private var creator = MemberResource()
    @State private var pending: StudioAction?
    @State private var revision = 0
    @State private var selected = "queue?status=pending"
    @State private var channel = ""
    @State private var chosen = Set<String>()
    var body: some View {
        VStack {
            Picker("Bereich", selection: $selected) {
                Text("Offen").tag("queue?status=pending")
                Text("Gemeldet").tag("queue?status=reported")
                Text("Entfernt").tag("queue?status=removed")
                Text("Sperren").tag("bans")
                Text("Wortfilter").tag("word-filters")
                if ownsPage { Text("Moderation").tag("moderators") }
                Text("Verlauf").tag("log")
            }.labelsHidden().pickerStyle(.segmented).padding()
            if selected.hasPrefix("queue?") {
                Picker("Kanal", selection: $channel) {
                    Text("Alle").tag("")
                    Text("Forum").tag("forum")
                    Text("Chat").tag("chat")
                }.labelsHidden().pickerStyle(.segmented).fixedSize()
            }
            if let issue = creator.problem { Retry(error: issue) { await load() } }
            if let handle = communityHandle?.nonempty ?? creator.value?["handle"].string.nonempty {
                let prefix = "/creators/" + handle.segment + "/moderation/"
                if selected == "moderators" && ownsPage {
                    ModeratorDirectory(path: prefix + "moderators", forumIDs: forumIDs)
                } else if selected == "log" {
                    ModerationHistoryLog(prefix:prefix, handle:handle, initial:initialCursor)
                } else { queue(prefix) }
            } else if creator.loading {
                ProgressView()
            }
        }.navigationTitle("Community moderieren").task { await load() }
            .onChange(of: selected) { chosen.removeAll() }
            .onChange(of: channel) { chosen.removeAll() }
            .onChange(of: revision) { chosen.removeAll() }
            .sheet(item: $pending) { item in StudioEditor(item) { _ in revision += 1 } }
    }
    private func load() async {
        let tabs = ["wartend": "queue?status=pending", "gemeldet": "queue?status=reported",
                    "entfernt": "queue?status=removed", "gesperrt": "bans", "bans": "bans", "woerter": "word-filters", "verlauf": "log"]
        if let initialView, let tab = tabs[initialView] { selected = tab }
        if communityHandle == nil { await creator.fetch("/creators/me", session.api) }
        guard session.member?.team == nil,
              let handle = communityHandle?.nonempty ?? creator.value?["handle"].string.nonempty else { return }
        let base = "/creators/" + handle.segment + "/forums"
        guard let forums = try? await session.api.record(base), forums["viewer"]["role"].string == "creator" else { return }
        let chats = try? await session.api.record(base + "?kind=chat")
        guard !Task.isCancelled else { return }
        forumIDs = Array(Set((forums.items + (chats?.items ?? [])).map(\.id).filter { !$0.isEmpty })).sorted()
        ownsPage = true
        if initialView == "team" { selected = "moderators" }
    }
    private func queue(_ prefix: String) -> some View {
        let scoped = selected.hasPrefix("queue?") && !channel.isEmpty ? selected + "&channel=" + channel : selected
        return MemberList(prefix + scoped) { value, rows, reload in
            if selected.hasPrefix("queue?"), rows.count > 1 {
                ModerationBatch(rows: rows, selection: $chosen, status: selected, path: prefix + "decisions", reload: reload)
            }
            if selected == "word-filters" {
                Button("Wortfilter bearbeiten") {
                    pending = StudioAction(
                        title: "Wortfilter", operation: "put /creators/:id/moderation/word-filters", path: prefix + selected,
                        seed: value)
                }
            }
            if selected == "bans" {
                Button("Sperre hinzufügen") { ban(prefix, Record()) }
            }
            Records(rows, empty: "Keine Einträge") { row in
                if selected.hasPrefix("queue?"), rows.count > 1 {
                    Toggle(isOn: Binding(get: { chosen.contains(row.id) }, set: { enabled in
                        if enabled { chosen.insert(row.id) } else { chosen.remove(row.id) }
                    })) {
                        HStack {
                            Text(row["thread"].name).font(.headline).lineLimit(1)
                            Spacer()
                            Text(row["forum"].name).foregroundStyle(.secondary)
                            Text(row["author"].name).foregroundStyle(.secondary)
                        }
                    }.toggleStyle(.checkbox)
                }
                DisclosureGroup(DeskText.title(row, fallback: row.text("word", "excerpt").nonempty ?? "Details")) {
                    DeskFacts(row: row)
                    if selected.hasPrefix("queue") {
                        HStack {
                            Button("Entscheiden") {
                                let type = row["type"].string
                                let seed = Record([
                                    "thread_ids": type == "thread" ? [row.id] : [],
                                    "comment_ids": type == "comment" ? [row.id] : [],
                                ])
                                pending = StudioAction(
                                    title: "Entscheiden", operation: "post /creators/:id/moderation/decisions",
                                    path: prefix + "decisions", seed: seed, message: "Moderationsentscheidung speichern?")
                            }
                            Button("Sperre hinzufügen") {
                                ban(prefix, Record(["user_id": row["author"].text("id", "user_id")]))
                            }
                        }
                    } else if selected == "bans" {
                        ActionButton("Aufheben", confirm: "Sperre aufheben?") {
                            _ = try await session.api.record(prefix + "bans/" + row.id.segment, .delete)
                            await reload()
                        }
                    }
                }
            }
        }.id(revision)
    }
    private func ban(_ prefix: String, _ seed: Record) {
        pending = StudioAction(
            title: "Sperre hinzufügen", operation: "post /creators/:id/moderation/bans", path: prefix + "bans", seed: seed,
            message: "Diese Person in der Community sperren?")
    }
}

struct StudioPreview: View {
    let path: String
    @Environment(Session.self) private var session
    @State private var photo: NSImage?
    @State private var issue: String?
    var body: some View {
        Group {
            if let photo {
                Image(nsImage: photo).resizable().scaledToFit().frame(maxHeight: 360)
            } else if let issue {
                Text(issue)
            } else {
                ProgressView()
            }
        }.task(id: path) {
            do { photo = try await session.api.image(path) } catch { issue = error.localizedDescription }
        }
    }
}

struct ExternalConnections: View {
    let info: Record
    let discord: Bool
    let refresh: () -> Void
    @State private var waiting = false
    private var platforms: [String] {
        discord ? (info["available"].bool ? ["discord"] : []) : info["platforms"].array.map(\.string)
    }
    var body: some View {
        if !platforms.isEmpty {
            Section("Konten verbinden") {
                Text("Melde dich im Standardbrowser mit demselben Ovateo-Konto an. Die Freigabe erfolgt beim Anbieter.")
                    .foregroundStyle(.secondary)
                ForEach(platforms, id: \.self) { platform in
                    ActionButton(
                        platform.capitalized + " verbinden", system: "arrow.up.forward.app",
                        confirm: "Im Standardbrowser die Verbindung für das dort angemeldete Konto starten?"
                    ) {
                        let path = discord ? "/v1/discord/start" : "/v1/integrations/" + platform.segment + "/start"
                        guard let url = Routes.url(path), NSWorkspace.shared.open(url) else { throw APIError.rejected }
                        waiting = true
                    }
                }
            }.onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in
                if waiting {
                    waiting = false
                    refresh()
                }
            }
        }
    }
}

struct SocialConnections: View {
    var refresh: () -> Void
    @State private var source = MemberResource()
    @State private var pending = false
    @Environment(Session.self) private var session
    @Environment(\.scenePhase) private var phase
    var body: some View {
        Group {
            if let data = source.value, !data["networks"].array.isEmpty {
                Section("Profile verbinden") {
                    Text(
                        "Autorisiere das Netzwerk im Standardbrowser mit derselben Ovateo-Seite und bestätige dort das Profil. Die App aktualisiert danach die Übersicht."
                    ).foregroundStyle(.secondary)
                    ForEach(data["networks"].array.map(\.string), id: \.self) { network in
                        ActionButton(DeskText.label(network), system: "arrow.up.forward.app") {
                            guard let url = Routes.url("/v1/social-profiles/" + network.segment + "/start"),
                                NSWorkspace.shared.open(url)
                            else { throw APIError.rejected }
                            pending = true
                        }
                    }
                }
            }
        }.task { await source.fetch("/social-profiles", session.api) }
            .onChange(of: phase) { _, next in
                if next == .active && pending {
                    pending = false
                    refresh()
                }
            }
    }
}

struct EpisodeStudioLink: View {
    @Environment(Session.self) private var session
    var body: some View {
        let area = DeskArea("Folgen", "/episodes/studio", "play.rectangle.on.rectangle")
        if area.topActions(Record()).contains(where: { $0.allowed(session.member?.team) }) {
            NavigationLink {
                EpisodeStudio()
            } label: {
                Label("Folgen im Studio öffnen", systemImage: "play.rectangle.on.rectangle")
            }
        }
    }
}

struct ModeratorDirectory: View {
    let path: String
    let forumIDs: [String]
    @Environment(Session.self) private var session
    @State private var query = ""
    @State private var results: [Record]?
    @State private var searching = false
    @State private var problem: String?

    static func candidates(_ people: [Record], excluding team: [Record]) -> [Record] {
        var seen = Set(team.map { $0["user_id"].string })
        return people.filter { person in
            let id = person["user_id"].string
            return UUID(uuidString: id) != nil && !["creator", "moderator"].contains(person["role"].string)
                && seen.insert(id).inserted
        }
    }

    private var term: String { String(query.trimmingCharacters(in: .whitespacesAndNewlines).prefix(80)) }
    var body: some View {
        MemberList(path) { _, rows, reload in
            Section("Moderation") {
                Records(rows, empty: "Keine Einträge") { member in
                    HStack {
                        MemberRow(title: member.name, subtitle: member["created_at"].date, icon: "person.badge.shield.checkmark")
                        Spacer()
                        ActionButton("Moderationsrechte entfernen", confirm: "Rechte entziehen?", destructive: true) {
                            try await assign(member, enabled: false, reload: reload)
                        }
                    }
                }
            }
            Section("Moderation hinzufügen") {
                HStack {
                    TextField("Mitglieder suchen", text: $query).onSubmit(search)
                    if searching { ProgressView().controlSize(.small) }
                    Button("Suchen", systemImage: "magnifyingglass", action: search)
                        .disabled(searching || term.isEmpty || forumIDs.isEmpty)
                }.onChange(of: query) { results = nil }
                if let problem { Text(problem).foregroundStyle(.secondary) }
                if let results {
                    Records(Self.candidates(results, excluding: rows), empty: "Keine passenden Mitglieder") { person in
                        HStack {
                            MemberRow(title: person.name, icon: "person")
                            Spacer()
                            ActionButton("Ernennen", confirm: "Dieser Person Moderationsrechte erteilen?") {
                                try await assign(person, enabled: true, reload: reload)
                            }
                        }
                    }
                }
            }
        }
    }

    private func search() {
        let sought = term
        guard !searching, !sought.isEmpty, !forumIDs.isEmpty else { return }
        searching = true
        problem = nil
        results = nil
        Task {
            defer { searching = false }
            var people = [Record]()
            for id in forumIDs {
                guard sought == term, !Task.isCancelled else { return }
                let endpoint = Routes.query("/forums/" + id.segment + "/members", [("query", sought)])
                do {
                    let response = try await session.api.record(endpoint)
                    people.append(contentsOf: response.items)
                } catch { if sought == term { problem = error.localizedDescription } }
            }
            if sought == term { results = people }
        }
    }

    private func assign(_ person: Record, enabled: Bool, reload: () async -> Void) async throws {
        let id = person["user_id"].string
        guard UUID(uuidString: id) != nil else { throw APIError.rejected }
        _ = try await session.api.record(path + "/" + id.segment, .put, ["moderator": enabled])
        results = nil
        await reload()
    }
}

struct ModerationBatch: View {
    let rows: [Record]
    @Binding var selection: Set<String>
    let status: String
    let path: String
    let reload: () async -> Void
    @Environment(Session.self) private var session
    @State private var removing = false
    @State private var reason = ""
    @State private var working = false
    private var chosen: [Record] { rows.filter { selection.contains($0.id) } }

    static func payload(_ items: [Record], remove: Bool, reason: String = "") throws -> [String:Any] {
        let valid = items.allSatisfy { UUID(uuidString: $0.id) != nil && ["thread", "comment"].contains($0["type"].string) }
        let threads = items.filter { $0["type"].string == "thread" }.map(\.id)
        let comments = items.filter { $0["type"].string == "comment" }.map(\.id)
        let text = reason.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !items.isEmpty, valid, threads.count <= 50, comments.count <= 50, text.utf16.count <= 500 else { throw APIError.rejected }
        var result: [String:Any] = ["thread_ids": threads, "comment_ids": comments, "action":remove ? "remove" : "approve"]
        if remove && !text.isEmpty { result["reason"] = text }
        return result
    }

    var body: some View {
        HStack {
            Toggle("Alle auswählen", isOn: Binding(
                get: { chosen.count == rows.count },
                set: { selection = $0 ? Set(rows.map(\.id)) : [] }
            )).toggleStyle(.checkbox)
            Text("\(chosen.count) / \(rows.count)").monospacedDigit()
            Spacer()
            ActionButton(status.hasSuffix("reported") ? "Behalten" : "Freigeben", confirm: "Ausgewählte Einträge freigeben?") {
                try await decide(remove: false)
            }.disabled(chosen.isEmpty)
            if !status.hasSuffix("removed") {
                Button("Entfernen", role: .destructive) { removing = true }
                    .disabled(chosen.isEmpty)
                    .popover(isPresented: $removing) {
                        VStack(alignment: .leading, spacing: 14) {
                            Text("Grund (optional)").font(.headline)
                            TextField("Grund", text: $reason, axis: .vertical).lineLimit(3...6)
                            ActionButton("Entfernen", confirm: "Ausgewählte Einträge entfernen?", destructive: true) {
                                try await decide(remove: true)
                            }.disabled(reason.utf16.count > 500 || chosen.isEmpty)
                        }.frame(width: 330).padding(18)
                    }
            }
        }.disabled(working)
        .onChange(of: selection) { reason = ""; removing = false }
    }

    private func decide(remove: Bool) async throws {
        guard !working else { return }
        working = true
        defer { working = false }
        let body = try Self.payload(chosen, remove: remove, reason: remove ? reason : "")
        _ = try await session.api.record(path,.post,body)
        removing = false
        reason = ""
        selection.removeAll()
        await reload()
    }
}
