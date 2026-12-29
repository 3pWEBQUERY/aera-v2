import SwiftUI
import UniformTypeIdentifiers

struct StudioPosts: View {
    @State private var pageCursor: String
    init(opening: StudioPageQuery = StudioPageQuery()) {
        _pageCursor = State(initialValue: opening["cursor"])
        _status = State(initialValue: opening["status"])
        _search = State(initialValue: opening["suche"])
    }
    @State private var search = ""
    @State private var status = ""
    @State private var editor: PublicationTarget?
    @State private var quick: EditorTarget?
    @State private var version = 0
    @State private var selecting = false
    @State private var selected = Set<String>()
    @State private var batch: PostBatch?
    @Environment(Session.self) private var session
    private let area = DeskArea("Beiträge und Medien", "/posts", "doc.richtext", "editorial")
    private var path: String {
        Routes.query("/posts", [("query", String(search.prefix(120))), ("status", status.nonempty)]).studioCursor(pageCursor)
    }
    private struct EditorTarget: Identifiable {
        let id = UUID()
        var post: Record?
    }
    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text("Beiträge").font(.title2.bold())
                Spacer()
                NavigationLink {
                    EditorialCalendar()
                } label: {
                    Label("Kalender", systemImage: "calendar")
                }
                Menu("Weitere Aktionen") {
                    Button(selecting ? "Auswahl beenden" : "Mehrere auswählen") {
                        selecting.toggle()
                        selected = []
                    }
                    Button("Schnellentwurf") { quick = EditorTarget() }
                }.fixedSize()
                Button("Neuer Beitrag", systemImage: "plus") { editor = PublicationTarget() }.buttonStyle(
                    .borderedProminent)
            }.padding(16)
            Picker("Status", selection: $status) {
                Text("Alle").tag("")
                Text("Entwürfe").tag("draft")
                Text("Geplant").tag("scheduled")
                Text("Veröffentlicht").tag("published")
                Text("Archiv").tag("archived")
            }.pickerStyle(.segmented).labelsHidden().padding(.horizontal, 16).padding(.bottom, 12)
            .onChange(of: status) { pageCursor = "" }
            .onChange(of: search) { pageCursor = "" }
            if !pageCursor.isEmpty { Button("Zur ersten Seite") { pageCursor = "" }.padding(.bottom, 8) }
            Divider()
            MemberList(path) { _, rows, reload in
                if selecting {
                    let usable = rows.filter { $0["status"].string != "blocked" }
                    HStack {
                        Button("Alle auswählen") { selected = Set(usable.prefix(100).map(\.id)) }.disabled(
                            usable.isEmpty)
                        Button("Aufheben") { selected = [] }
                        Spacer()
                        Text("\(selected.count) / 100").monospacedDigit().foregroundStyle(.secondary)
                        Button("Auswahl bearbeiten …") {
                            batch = PostBatch(rows: usable.filter { selected.contains($0.id) })
                        }.disabled(selected.isEmpty)
                    }.buttonStyle(.bordered)
                }
                Records(rows, empty: "Keine Beiträge") { item in
                    HStack(spacing: 12) {
                        if selecting {
                            Toggle(
                                "Auswählen",
                                isOn: Binding(
                                    get: { selected.contains(item.id) },
                                    set: { value in
                                        if value { selected.insert(item.id) } else { selected.remove(item.id) }
                                    })
                            ).labelsHidden().disabled(
                                item["status"].string == "blocked"
                                    || (!selected.contains(item.id) && selected.count >= 100))
                        } else {
                            Image(
                                systemName: item["pinned"].bool
                                    ? "pin.fill" : item["status"].string == "scheduled" ? "calendar" : "doc.text"
                            ).foregroundStyle(Color.ovateo)
                        }
                        VStack(alignment: .leading, spacing: 5) {
                            Text(item.name.nonempty ?? "Ohne Titel").font(.headline).lineLimit(1)
                            let date = EditorialMonth.time(item) ?? item["updated_at"].string.apiDate
                            Text(
                                item.status + " · "
                                    + (date.map {
                                        EditorialMonth.stamp($0, zone: session.member?.editorialZone ?? .current)
                                    } ?? "")
                            )
                            .font(.caption).foregroundStyle(.secondary)
                            if item["counts"].exists {
                                HStack {
                                    Label(String(item["counts"]["views"].number), systemImage: "eye")
                                    Label(String(item["counts"]["likes"].number), systemImage: "heart")
                                    Label(String(item["counts"]["comments"].number), systemImage: "bubble.left")
                                }.font(.caption.monospacedDigit()).foregroundStyle(.secondary)
                            }
                        }
                        Spacer()
                        if !selecting {
                            if ["draft", "published", "scheduled"].contains(item["status"].string) {
                                Button("Bearbeiten") { editor = PublicationTarget(post: item) }.buttonStyle(.bordered)
                            }
                            NavigationLink {
                                DeskDetail(area: area, row: item)
                            } label: {
                                Label("Details", systemImage: "ellipsis.circle")
                            }
                            .labelStyle(.iconOnly).buttonStyle(.borderless).help("Details, Medien und Aktionen")
                        }
                    }.padding(.vertical, 7)
                }
            }.id(version)
        }.navigationTitle("Beiträge").searchable(text: $search, prompt: "Titel oder Tag")
            .onChange(of: path) { selected = [] }
            .sheet(item: $editor, onDismiss: { version += 1 }) { target in PostEditor(target) }
            .sheet(item: $quick, onDismiss: { version += 1 }) { target in
                DraftEditor(post: target.post).frame(minWidth: 570, idealWidth: 720, minHeight: 470, idealHeight: 600)
            }
            .sheet(
                item: $batch,
                onDismiss: {
                    selected = []
                    selecting = false
                    version += 1
                }
            ) { group in
                PostBatchEditor(group: group)
            }
    }
}

struct PostBatch: Identifiable {
    let id = UUID()
    let rows: [Record]
    func fields(_ input: [String: Any]) throws -> [String: Any] {
        let ids = rows.map(\.id)
        let allowed: Set<String> = [
            "access", "prices", "locked_visibility", "sales_rules", "pricing_template_id", "preview_settings",
        ]
        guard (1...100).contains(ids.count), Set(ids).count == ids.count,
            ids.allSatisfy({ UUID(uuidString: $0) != nil }),
            !rows.contains(where: { $0["status"].string == "blocked" }), !input.isEmpty,
            Set(input.keys).isSubset(of: allowed)
        else { throw EditFailure("Wähle Beiträge und mindestens eine Änderung aus.") }
        var result = input
        result["post_ids"] = ids
        return result
    }
    func errors(_ result: Record) -> [String] {
        result["failed"].array.map { error in
            let title = rows.first { $0.id == error.id }?.name.nonempty ?? "Ohne Titel"
            return title + " · " + DeskText.label(error["code"].string)
        }
    }
}

private struct PostBatchEditor: View {
    let group: PostBatch
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var root = StudioAction(title: "Auswahl", operation: "patch /posts", path: "/posts").fields()
    @State private var pending: [String: Any]?
    @State private var issue: String?
    @State private var result: Record?
    @State private var working = false
    var body: some View {
        VStack {
            HStack {
                Text("\(group.rows.count) Beiträge").font(.title2.bold())
                Spacer()
                Button(result == nil ? "Abbrechen" : "Fertig") { dismiss() }
                if result == nil {
                    Button("Änderungen prüfen") {
                        do { pending = try group.fields(changes()) } catch { issue = error.localizedDescription }
                    }.buttonStyle(.borderedProminent)
                }
            }.padding([.horizontal, .top])
            Form {
                if let result {
                    LabeledContent("Aktualisiert", value: String(result["updated"].number))
                    if !result["failed"].array.isEmpty {
                        Section("Nicht geändert") {
                            ForEach(Array(group.errors(result).enumerated()), id: \.offset) { _, error in Text(error) }
                        }
                    }
                } else {
                    DisclosureGroup("Ausgewählte Beiträge") {
                        ForEach(group.rows, id: \.id) { row in Text(row.name.nonempty ?? "Ohne Titel") }
                    }
                    Section("Nur geänderte Einstellungen werden übernommen") {
                        ForEach(root.children.filter { $0.key != "post_ids" }) { field in StudioControl(field: field) }
                    }
                }
            }.formStyle(.grouped)
        }.frame(minWidth: 600, minHeight: 460).disabled(working).interactiveDismissDisabled(working)
            .problem($issue)
            .confirmationDialog(
                "Änderungen für alle ausgewählten Beiträge übernehmen?",
                isPresented: Binding(get: { pending != nil }, set: { if !$0 { pending = nil } }),
                titleVisibility: .visible
            ) {
                if let payload = pending {
                    Button("Übernehmen") { submit(payload) }
                }
                Button("Abbrechen", role: .cancel) {}
            } message: {
                Text(
                    "Geänderte Zugänge können geschützte Inhalte öffentlich machen. Prüfe auch den Zugriff und die Preise aus der gewählten Vorlage."
                )
            }
    }
    private func changes() throws -> [String: Any] {
        var values = [String: Any]()
        for field in root.children where field.key != "post_ids" && field.changed {
            values[field.key] = try field.value()
        }
        return values
    }
    private func submit(_ body: [String: Any]) {
        guard !working else { return }
        working = true
        Task {
            defer { working = false }
            do { result = try await session.api.record("/posts", .patch, body) } catch {
                issue = error.localizedDescription
            }
        }
    }
}

struct StudioDraft {
    var title = ""
    var text = ""
    var followers = false
    var comments = true
    var imageID: String?
    var plainText: Bool
    let originalText: String
    init(_ post: Record?) {
        let blocks = post?["blocks"].array ?? []
        plainText = blocks.allSatisfy {
            $0["kind"].string == "paragraph" && !$0["is_locked"].bool && $0["content"]["styles"].array.isEmpty
        }
        originalText = blocks.map { $0["content"]["text"].string }.joined(separator: "\n\n")
        text = originalText
        if let post {
            title = post.name
            comments = post["comments_enabled"].bool
        }
    }
    var valid: Bool {
        !title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && title.utf16.count <= 120
            && text.utf16.count <= 50000
    }
    func payload(new: Bool) -> [String: Any] {
        var result: [String: Any] = ["title": title, "comments_enabled": comments]
        if new {
            result["type"] = imageID == nil ? "text" : "image"
            result["access"] = [["kind": followers ? "follower" : "public"]]
            if let imageID { result["media"] = [["media_id": imageID, "is_locked": followers]] }
        }
        // A partial update must preserve formatted blocks, access rules and paid media.
        if plainText && (new || originalText != text) {
            result["blocks"] = text.components(separatedBy: "\n\n").compactMap { paragraph -> [String: Any]? in
                let value = paragraph.trimmingCharacters(in: .whitespacesAndNewlines)
                return value.isEmpty ? nil : ["kind": "paragraph", "content": ["text": value]]
            }
        }
        return result
    }
}

private struct DraftEditor: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(Session.self) private var session
    @State private var post: Record?
    @State private var draft: StudioDraft
    @State private var image: NSImage?
    @State private var issue: String?
    @State private var busy = false
    @State private var schedule = false
    @State private var date = Date.now.addingTimeInterval(3600)
    @State private var confirm = false
    @State private var key = UUID().uuidString
    private var editable: Bool { post == nil || post?["status"].string == "draft" }
    init(post: Record?) {
        _post = State(initialValue: post)
        _draft = State(initialValue: StudioDraft(post))
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                Button("Schliessen") { dismiss() }.keyboardShortcut(.cancelAction)
                Spacer()
                if editable {
                    if busy { ProgressView().controlSize(.small) }
                    Button("Entwurf sichern") { save(publish: false) }.keyboardShortcut("s").disabled(!draft.valid)
                    Button(schedule ? "Planen …" : "Veröffentlichen …") { confirm = true }
                        .buttonStyle(.borderedProminent).disabled(!draft.valid || schedule && date <= Date.now)
                }
            }
            Divider()
            TextField("Beitragstitel", text: $draft.title).font(.title.bold()).textFieldStyle(.plain).disabled(
                !editable)
            if !draft.plainText {
                Label("Formatierte oder geschützte Abschnitte bleiben unverändert.", systemImage: "lock")
                    .foregroundStyle(.secondary)
            }
            TextEditor(text: $draft.text).font(.system(size: 16)).padding(9)
                .background(.background, in: .rect(cornerRadius: 9))
                .disabled(!editable || !draft.plainText).accessibilityLabel("Beitragstext")
            if post == nil {
                HStack {
                    if let image {
                        Image(nsImage: image).resizable().scaledToFit().frame(width: 84, height: 48)
                        Button("Entfernen") {
                            self.image = nil
                            draft.imageID = nil
                        }
                    } else {
                        Button("Foto hinzufügen …", systemImage: "photo", action: pick)
                    }
                    Spacer()
                    Picker("Zugang", selection: $draft.followers) {
                        Text("Öffentlich").tag(false)
                        Text("Follower").tag(true)
                    }.fixedSize()
                }
            }
            if editable {
                HStack {
                    Toggle("Kommentare", isOn: $draft.comments)
                    Spacer()
                    Toggle("Zeitpunkt planen", isOn: $schedule)
                    if schedule { DatePicker("Zeitpunkt", selection: $date, in: Date.now...).labelsHidden() }
                }
            }
            if let issue { Text(issue).foregroundStyle(.red).textSelection(.enabled) }
        }.padding(24).disabled(busy).interactiveDismissDisabled(busy)
            .confirmationDialog(
                schedule ? "Für \(date.formatted()) planen?" : "Beitrag jetzt veröffentlichen?", isPresented: $confirm
            ) {
                Button(schedule ? "Veröffentlichung planen" : "Jetzt veröffentlichen") { save(publish: true) }
            } message: {
                Text(
                    post == nil
                        ? (draft.followers ? "Sichtbar für Follower." : "Öffentlich sichtbar.")
                        : "Die bestehenden Zugangsregeln und Versandeinstellungen bleiben erhalten.")
            }
    }
    private func pick() {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.jpeg, .png, .heic, .webP]
        guard panel.runModal() == .OK, let url = panel.url else { return }
        guard let value = NSImage(contentsOf: url) else {
            issue = "Dieses Bild lässt sich nicht lesen."
            return
        }
        image = value
    }
    private func save(publish: Bool) {
        guard !busy, draft.valid, editable else { return }
        busy = true
        issue = nil
        Task {
            defer { busy = false }
            do {
                let api = session.api
                if let image, draft.imageID == nil {
                    draft.imageID = try await api.uploadPhoto(image, forPost: true)
                }
                let saved: Record
                if let post {
                    let path = "/posts/" + post.id.segment
                    let current = try await api.record(path + "/draft")
                    guard current["status"].string == "draft", current["updated_at"].string == post["updated_at"].string
                    else {
                        issue =
                            "Dieser Beitrag wurde inzwischen geändert. Kopiere deinen Text und öffne den aktuellen Entwurf."
                        return
                    }
                    saved = try await api.record(path, .patch, draft.payload(new: false))
                } else {
                    saved = try await api.record("/posts", .post, draft.payload(new: true), key: key)
                }
                guard !saved.id.isEmpty else { throw APIError.unexpected }
                post = saved
                if publish {
                    let options: [String: Any] = schedule ? ["publish_at": date.ISO8601Format()] : [:]
                    _ = try await api.record("/posts/" + saved.id.segment + "/publish", .post, options)
                }
                dismiss()
            } catch { issue = error.localizedDescription }
        }
    }
}
