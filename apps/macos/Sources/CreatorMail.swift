import SwiftUI

struct CreatorMail: View {
    @State private var filter: String
    init(filter: String = "all") { _filter = State(initialValue: filter.nonempty ?? "all") }
    var body: some View {
        MemberList("/conversations?as=creator&groups=1&filter=" + filter) { data, rows, _ in
            Section {
                Picker("Anzeigen", selection: $filter) {
                    Text("Alle").tag("all")
                    Text("Ungelesen").tag("unread")
                    Text("Unbeantwortet").tag("unanswered")
                    Text("Bezahlt").tag("paid")
                    Text("Frist läuft ab").tag("due_soon")
                }.pickerStyle(.segmented)
                NavigationLink {
                    GroupEditor()
                } label: {
                    Label("Neue Gruppe", systemImage: "person.3.fill")
                }
            }
            if !data["groups"].array.isEmpty {
                Section("Deine Gruppen") {
                    Records(data["groups"].array) { row in
                        NavigationLink {
                            ConversationView(id: row.id, group: true).navigationTitle(row.name)
                        } label: {
                            HStack {
                                Text(row["icon"].string)
                                Text(row.name).font(.headline)
                                Spacer()
                                if row["unread"].number > 0 {
                                    Text("\(row["unread"].number) ungelesen").foregroundStyle(Color.ovateo)
                                }
                            }.padding(.vertical, 6)
                        }
                    }
                }
            }
            Section("Nachrichten") {
                Records(rows, empty: "Keine passenden Gespräche") { row in
                    let name = row["fan_name"].string.nonempty ?? "Mitglied"
                    NavigationLink {
                        ConversationView(id: row.id, group: false).navigationTitle(name)
                    } label: {
                        MemberRow(
                            title: name,
                            subtitle: row["blocked"].bool ? "Blockiert" : row["last_message"]["created_at"].date,
                            detail: row["has_open_paid_message"].bool ? "Antwort bis " + row["next_reply_due_at"].date : "",
                            icon: row["unread"].bool ? "envelope.badge.fill" : "envelope.open")
                    }
                }
            }
        }.navigationTitle("Creator-Postfach")
    }
}

struct MemberMessage: View {
    let userID: String
    @Environment(Session.self) private var session
    @State private var chat = PrivateChat()
    @State private var text = ""
    @State private var conversation: String?
    var body: some View {
        @Bindable var chat = chat
        Group {
            if let conversation {
                ConversationView(id: conversation, group: false)
            } else {
                List {
                    IdentityControls(chat: chat, refresh: prepare)
                    TextField("Persönliche Nachricht", text: $text, axis: .vertical).lineLimit(3...10)
                    ActionButton("Nachricht senden", system: "paperplane.fill") {
                        guard let identity = chat.identity, chat.ready else { throw ChatError.identity }
                        let seal = try identity.seal(body: text, room: chat.room, group: nil)
                        let result = try await session.api.record(
                            "/members/" + userID.segment + "/messages", .post, ["seal": seal])
                        conversation = result.id
                    }.disabled(
                        !chat.ready || text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || text.count > 2000)
                }.syncInbox().task(id: session.inboxSync.revision) { await prepare() }
            }
        }.problem($chat.problem).navigationTitle("Persönliche Nachricht")
    }
    private func prepare() async {
        do {
            await session.inboxSync.prepare(session)
            let directory = try await session.api.record("/inbox/directory?member_id=" + userID.segment)
            guard directory["admin"].bool, directory["fan"].string == userID else { throw ChatError.identity }
            try await chat.load(api: session.api, directory: directory, scope: ConversationView.directScope(directory))
        } catch { if !Task.isCancelled { chat.problem = error.localizedDescription } }
    }
}

struct GroupEditor: View {
    var group = Record()
    var update: (([String: Any]) async throws -> Void)?
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var details = ""
    @State private var icon = "💬"
    @State private var restricted = false
    private var settings: [String: Any] {
        [
            "name": name.trimmingCharacters(in: .whitespacesAndNewlines), "description": details, "icon": icon,
            "only_admins": restricted,
        ]
    }
    var body: some View {
        Form {
            Section("Gruppe") {
                TextField("Gruppenname", text: $name)
                TextField("Beschreibung", text: $details, axis: .vertical).lineLimit(2...6)
                Picker("Symbol", selection: $icon) {
                    ForEach(["💬", "🎧", "🎮", "🎨", "📷", "🎵", "🌿", "⚽", "❤️", "⭐", "🚀", "📚"], id: \.self) { Text($0).tag($0) }
                }
                Toggle("Nur die Gruppenleitung kann schreiben", isOn: $restricted)
            }
            Section {
                if let update {
                    ActionButton("Sichern") {
                        try await update(settings.merging(["action": "settings"]) { $1 })
                        dismiss()
                    }
                } else {
                    NavigationLink("Kontakte auswählen") { InviteContacts(settings: settings) }
                }
            }.disabled(
                name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || name.count > 80 || details.count > 400)
        }.formStyle(.grouped).navigationTitle(group.exists ? "Gruppeneinstellungen" : "Neue Gruppe")
            .task(id: group.id) {
                if group.exists {
                    name = group.name
                    details = group["description"].string
                    icon = group["icon"].string
                    restricted = group["only_admins"].bool
                }
            }
    }
}

struct InviteContacts: View {
    var groupID: String?
    var settings = [String: Any]()
    var update: (([String: Any]) async throws -> Void)?
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var search = ""
    @State private var selection = Set<String>()
    @State private var created: String?
    var body: some View {
        if let created {
            ConversationView(id: created, group: true).navigationTitle(Record(settings).name)
        } else {
            MemberList(Routes.query("/inbox/contacts", [("q", String(search.prefix(80))), ("group", groupID)])) {
                _, rows, _ in
                Records(rows, empty: "Keine weiteren Kontakte") { person in
                    SelectionToggle(id: person.id, title: person.name.nonempty ?? "Mitglied", selection: $selection)
                }
            }.searchable(text: $search, prompt: "Kontakte suchen").navigationTitle("Kontakte einladen")
                .safeAreaInset(edge: .bottom) {
                    HStack {
                        Text("\(selection.count) ausgewählt")
                        Spacer()
                        ActionButton(
                            groupID == nil ? "Gruppe erstellen" : "Einladen",
                            confirm: "\(selection.count) Personen einladen?"
                        ) {
                            let users = selection.sorted()
                            if let update {
                                try await update(["action": "invite", "users": users])
                                dismiss()
                            } else {
                                var payload = settings
                                payload["users"] = users
                                let result = try await session.api.record("/inbox/groups", .post, payload)
                                created = result.id
                            }
                        }.buttonStyle(.borderedProminent).disabled(selection.isEmpty || selection.count > 100)
                    }.padding().background(.bar)
                }
        }
    }
}

struct SelectionToggle: View {
    let id: String
    let title: String
    @Binding var selection: Set<String>
    var multiple = true
    var body: some View {
        Toggle(
            title,
            isOn: Binding(
                get: { selection.contains(id) },
                set: { value in
                    if !value { selection.remove(id) } else if multiple { selection.insert(id) } else { selection = [id] }
                })
        ).toggleStyle(.checkbox).padding(.vertical, 4)
    }
}

extension InboxIdentity {
    func paidAttachment(body: String, file: [String: Any], room: Record, reply: Record, currency: String, minor: Int) throws
        -> [String: Any]
    {
        guard room["admin"].bool, (100...100000).contains(minor), ["CHF", "EUR", "USD"].contains(currency),
            let id = file["id"] as? String, !id.isEmpty
        else { throw ChatError.unavailable }
        let post = UUID().uuidString.lowercased()
        let price = currency + "-" + String(minor)
        // The API releases the separate attachment envelope only to the creator and entitled accounts.
        return [
            "seal": try seal(body: body, room: room, group: nil, post: post, reply: reply, kind: "offer", price: price),
            "file_seal": try seal(
                body: "", files: [file], room: room, group: nil, post: post, reply: reply, kind: "files", price: price),
            "unlock_price": ["amount_minor": minor, "currency": currency],
        ]
    }
}
