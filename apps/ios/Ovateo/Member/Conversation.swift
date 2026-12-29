import SwiftUI
import UniformTypeIdentifiers

@MainActor @Observable final class PrivateChat {
    private(set) var owner = ""
    private(set) var expected = ""
    private(set) var room = Record()
    private(set) var identity: InboxIdentity?
    private(set) var change = false
    var problem: String?
    var ready: Bool { identity != nil && !change && room["waiting"].number == 0 && !room["peers"].array.isEmpty }
    var fingerprints: [String] { room["peers"].array.map { ($0["admin"].bool ? "a." : "m.") + $0["kid"].string }.sorted() }
    private var trust = ""

    func load(api: API, directory: Record, scope: String) async throws {
        let current = try await api.record("/inbox/key")
        let owner = current["owner"].string
        guard !owner.isEmpty, !directory.exists || directory["owner"].string == owner else { throw ChatError.identity }
        self.owner = owner
        expected = current["key"]["kid"].string
        room = directory
        identity = try InboxIdentity.load(owner, expected: expected)
        trust = "inbox.pins." + owner + "." + scope
        guard identity != nil, readyToPin else { return }
        if let data = try SecureStorage.read(trust) {
            let pins = try JSONDecoder().decode([String].self, from: data)
            change = pins != fingerprints
        } else { try accept() }
    }
    private var readyToPin: Bool { room["waiting"].number == 0 && !fingerprints.isEmpty }
    func accept() throws {
        guard readyToPin else { throw ChatError.unavailable }
        try SecureStorage.save(JSONEncoder().encode(fingerprints), as: trust)
        change = false
    }
}

struct IdentityControls: View {
    let chat: PrivateChat
    let refresh: () async -> Void
    @Environment(Session.self) private var session
    @State private var password = ""
    @State private var importer = false
    @State private var shared: SharedFile?
    @State private var restoring = false
    var body: some View {
        if !chat.owner.isEmpty {
            InboxSyncPanel()
            if chat.identity == nil {
                if case .stopped = session.inboxSync.status, !chat.expected.isEmpty {
                    DisclosureGroup("Mit einer vorhandenen Sicherung wiederherstellen") {
                        SecureField("Passwort der Sicherung", text: $password)
                        Button("Sicherung wiederherstellen", systemImage: "key") { importer = true }.disabled(password.isEmpty || restoring)
                            .fileImporter(isPresented: $importer, allowedContentTypes: [.data]) { result in
                                Task {
                                    restoring = true
                                    defer { restoring = false; password = "" }
                                    do {
                                        let url = try result.get()
                                        let scoped = url.startAccessingSecurityScopedResource()
                                        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
                                        guard url.pathExtension.lowercased() == "ovkey", (try url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? Int.max) < 32000 else { throw ChatError.password }
                                        let data = try Data(contentsOf: url)
                                        let expected = chat.expected
                                        let phrase = password
                                        let pair = try await Task.detached { try InboxIdentity.restore(data, password: phrase, expected: expected) }.value
                                        try pair.persist(owner: chat.owner)
                                        await session.inboxSync.retry(session)
                                        await refresh()
                                    } catch { chat.problem = ChatError.password.localizedDescription }
                                }
                            }
                    }
                }
            } else if chat.change {
                Text("Die Schlüssel der Teilnehmenden haben sich geändert. Vergleiche die Kennungen auf einem zweiten Weg.")
                ForEach(chat.fingerprints, id: \.self) { Text($0).font(.caption.monospaced()).textSelection(.enabled) }
                ActionButton("Schlüssel bestätigen", confirm: "Geprüfte Schlüssel als vertrauenswürdig speichern?") {
                    try chat.accept(); await refresh()
                }
            } else if let key = chat.identity {
                DisclosureGroup("Ende-zu-Ende verschlüsselt") {
                    Text("Dein Schlüssel").font(.caption)
                    Text(key.kid).font(.caption.monospaced()).textSelection(.enabled)
                    ForEach(chat.fingerprints, id: \.self) { Text($0).font(.caption.monospaced()).textSelection(.enabled) }
                    SecureField("Passwort mit mindestens 14 Zeichen", text: $password)
                    ActionButton("Verschlüsselte Sicherung erstellen", system: "square.and.arrow.up") {
                        let phrase = password
                        let data = try await Task.detached { try key.backup(password: phrase) }.value
                        password = ""
                        shared = try SharedFile(data, name: "Ovateo-" + key.kid.prefix(8) + ".ovkey")
                    }.disabled(password.count < 14)
                }.sheet(item: $shared) { FileShare(file: $0) }
                if chat.room["waiting"].number > 0 { Text("Andere Teilnehmende müssen zuerst ihre Verschlüsselung einrichten.").font(.caption) }
            }
        }
    }
}

struct ComposeView: View {
    let handle: String
    var initialRecipient: Creator?
    #if os(macOS)
    var returnedCheckout: String? = nil
    @State private var premium = false
    @State private var ownPage = false
    private var joins: Bool { MacMessageOptions(contact: contact).follow }
    private var showDetails: Bool { creator.exists && !ownPage }
    private var free: Bool { joins || (contact["can_write_free"].bool && !premium) }
    #else
    private var joins: Bool { false }
    private var showDetails: Bool { creator.exists }
    private var free: Bool { contact["can_write_free"].bool }
    #endif
    @Environment(Session.self) private var session
    @State private var chat = PrivateChat()
    @State private var creator = Record()
    @State private var contact = Record()
    @State private var bodyText = ""
    @State private var existing: String?
    @State private var paid: String?
    var body: some View {
        @Bindable var chat = chat
        Group {
            if let existing {
                #if os(macOS)
                ConversationView(id: existing, group: false, returnedCheckout: returnedCheckout)
                #else
                ConversationView(id: existing, group: false)
                #endif
            } else {
                List {
                    if let recipient = (try? creator.decode(Creator.self)) ?? initialRecipient {
                        HStack(spacing: 12) {
                            Avatar(creator: recipient, size: 52)
                            MemberRow(title: recipient.name, subtitle: "@" + recipient.handle)
                        }
                        .accessibilityElement(children: .combine)
                        .accessibilityIdentifier("message-recipient")
                    } else { ProgressView() }
                    #if os(macOS)
                    if ownPage {
                        if session.member?.team == nil {
                            NavigationLink("Creator-Postfach") { CreatorMail() }
                        } else {
                            NavigationLink("Team wechseln") { TeamSwitcher() }
                        }
                    }
                    #endif
                    if showDetails {
                        IdentityControls(chat: chat, refresh: load)
                        if let needs = contact["needs"].string.nonempty {
                            Text(needs == "follow" ? "Folge dem Creator, um kostenlos zu schreiben." : "Eine Mitgliedschaft ist für kostenlose Nachrichten erforderlich.")
                            if let source = Routes.url("/c/" + handle) {
                                NavigationLink("Creator ansehen") { StoreView(handle: handle, section: "", slug: "", source: source) }
                            }
                        }
                        if chat.ready && (free || contact["paid_messages_enabled"].bool) {
                            #if os(macOS)
                            if MacMessageOptions(contact: contact).paid {
                                MacMessagePayment(contact: contact, creator: creator, seal: nil, chosen: $premium)
                            }
                            #endif
                            TextField("Nachricht", text: $bodyText, axis: .vertical).lineLimit(3...10)
                                .onChange(of: bodyText) { _, _ in paid = nil }
                            if free {
                                ActionButton(joins ? "Folgen und senden" : "Senden", system: "paperplane.fill") {
                                    guard let identity = chat.identity else { throw ChatError.identity }
                                    let seal = try identity.seal(body: bodyText, room: chat.room, group: nil)
                                    #if os(macOS)
                                    if joins {
                                        _ = try await session.api.record("/creators/" + handle.segment + "/follow", .post,
                                                                         ["email_opt_in": false])
                                    }
                                    #endif
                                    let response = try await session.api.record("/conversations", .post, ["creator_id": creator.id, "seal": seal])
                                    existing = response.id
                                }.disabled(bodyText.isEmpty || bodyText.count > 2000)
                            } else if let paid {
                                Records(contact["prices"].array) { price in
                                    CheckoutLink(creatorID: creator.id, kind: "paid_message", item: creator, price: price, extra: ["seal": paid])
                                }
                            } else {
                                ActionButton("Kostenpflichtige Nachricht vorbereiten") {
                                    paid = try chat.identity?.seal(body: bodyText, room: chat.room, group: nil, kind: "paid")
                                }.disabled(bodyText.isEmpty || bodyText.count > 2000)
                            }
                        }
                    }
                }.task { await load() }.refreshable { await load() }
                    .syncInbox()
                    .onChange(of: session.inboxSync.revision) { _, _ in
                        if !chat.owner.isEmpty && chat.identity == nil { Task { await load() } }
                    }
            }
        }.problem($chat.problem)
    }
    private func load() async {
        do {
            let path = "/creators/" + handle.segment
            #if os(macOS)
            if session.member?.creatorId != nil {
                let page = try await session.api.record(path)["creator"]
                if page.id == session.member?.creatorId {
                    ownPage = true
                    creator = page
                    return
                }
                creator = page
            }
            #endif
            contact = try await session.api.record(path + "/contact")
            if let id = contact["conversation_id"].string.nonempty { existing = id; return }
            #if os(macOS)
            if !creator.exists { creator = try await session.api.record(path)["creator"] }
            #else
            creator = try await session.api.record(path)["creator"]
            #endif
            await session.inboxSync.prepare(session)
            try Task.checkCancellation()
            let room = try await session.api.record("/inbox/directory?creator_id=" + creator.id.segment)
            try await chat.load(api: session.api, directory: room, scope: "dm." + creator.id)
        } catch { if !Task.isCancelled { chat.problem = error.localizedDescription } }
    }
}

struct ConversationView: View {
    let id: String
    let group: Bool
    #if os(macOS)
    var returnedCheckout: String? = nil
    @State private var options = Record()
    @State private var premium = false
    @State private var paymentSeal: String?
    private var fan: Bool { !group && !chat.room["admin"].bool }
    private var rules: MacMessageOptions { MacMessageOptions(contact: options) }
    private var paidReply: Bool { fan && rules.paid && (premium || !rules.free) }
    #endif
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var phase
    @State private var chat = PrivateChat()
    @State private var info = Record()
    @State private var messages = [Record]()
    @State private var draft = ""
    @State private var before: String?
    @State private var busy = false
    @State private var sending = false
    @State private var picker = false
    @State private var attachment: [String: Any]?
    #if os(macOS)
    @State private var priced = false
    @State private var filePrice = ""
    @State private var fileCurrency = "CHF"
    #endif
    @State private var reply: Record?
    @State private var editing: Record?
    @State private var editText = ""
    @State private var showMembers = false
    @State private var ready = false
    @State private var jump = UUID()
    private var path: String { (group ? "/inbox/groups/" : "/conversations/") + id.segment }
    private var scope: String { group ? id : "dm:" + id }
    static func directScope(_ room: Record) -> String {
        let page = "dm." + room["creator"].string
        return room["admin"].bool ? page + "." + room["fan"].string : page
    }
    private var writable: Bool {
        chat.ready && !info["blocked"].bool && !info["invited"].bool && (!group || (info["enabled"].bool && (!info["only_admins"].bool || info["admin"].bool)))
    }
    var body: some View {
        @Bindable var chat = chat
        ScrollViewReader { proxy in
            List {
                if !ready { ProgressView() }
                if info["invited"].bool {
                    ActionButton("Einladung annehmen", confirm: "Dieser Gruppe beitreten?") { try await modify(["action":"accept"]) }
                } else {
                    IdentityControls(chat: chat, refresh: { await load() })
                    if before != nil { Button("Ältere Nachrichten") { Task { await load(older: true) } }.disabled(busy) }
                    ForEach(messages, id: \.id) { message in
                        MessageBubble(message: message, path: path, scope: scope, mine: group ? message["mine"].bool : (message["from_creator"].bool == chat.room["admin"].bool),
                                      creatorID: chat.room["creator"].string, writable: writable, group: group,
                                      moderator: info["admin"].bool, onReply: { reply = message },
                                      onReaction: { emoji in Task { await react(message, emoji) } },
                                      onEdit: { editText = message["body"].string; editing = message },
                                      onDelete: { try await remove(message) })
                            .listRowSeparator(.hidden).id(message.id)
                    }
                }
            }
            .listStyle(.plain)
            .refreshable { await load() }
            .onChange(of: jump) { _, _ in if let last = messages.last { proxy.scrollTo(last.id, anchor: .bottom) } }
        }
        .safeAreaInset(edge: .bottom) {
            #if os(macOS)
            VStack(spacing: 4) {
                if !group { MacMessageReturn(token: returnedCheckout) { await load() } }
                if writable {
                    if fan && rules.paid {
                        MacMessagePayment(contact: options, creator: info["creator"], seal: paymentSeal, chosen: $premium)
                            .padding(.horizontal)
                    }
                    if fan && options.exists && !rules.free && !rules.paid {
                        if let handle = info["creator"]["handle"].string.nonempty,
                           let source = Routes.url("/c/" + handle.segment) {
                            NavigationLink("Creator ansehen") { StoreView(handle: handle, section: "", slug: "", source: source) }
                                .padding(10)
                        }
                    } else {
                        composer
                    }
                }
            }
            .onChange(of: draft) { _, _ in paymentSeal = nil }
            .onChange(of: reply?.id) { _, _ in paymentSeal = nil }
            .onChange(of: premium) { _, _ in paymentSeal = nil }
            #else
            if writable { composer }
            #endif
        }
        .toolbar {
            if ready {
                ToolbarItem(placement: .primaryAction) {
                    Menu {
                        if group {
                            if !info["invited"].bool {
                                Button("Gruppenmitglieder", systemImage: "person.2") { showMembers = true }
                                if !info["admin"].bool {
                                    Button(info["muted"].bool ? "Ton aktivieren" : "Stummschalten") {
                                        Task {
                                            do { try await modify(["action":"mute","muted":!info["muted"].bool]) }
                                            catch { chat.problem = error.localizedDescription }
                                        }
                                    }
                                }
                            }
                            if !info["admin"].bool { Button("Gruppe verlassen", role: .destructive) { leave = true } }
                        } else { Button(info["blocked"].bool ? "Blockierung aufheben" : "Blockieren") { leave = true } }
                    } label: { Image(systemName: "ellipsis.circle") }
                }
            }
        }
        .sheet(isPresented: $showMembers) {
            NavigationStack {
                List {
                    if let text = info["description"].string.nonempty { Text(text) }
                    #if os(macOS)
                    if info["admin"].bool {
                        NavigationLink("Gruppeneinstellungen") { GroupEditor(group: info, update: modify) }
                        NavigationLink("Personen einladen") { InviteContacts(groupID: id, update: modify) }
                    }
                    #endif
                    Records(info["members"].array) { row in
                        MemberRow(title: row["me"].bool ? "Du" : row.name.nonempty ?? "Mitglied",
                                  subtitle: row["pending"].bool ? "Eingeladen" : "", icon: "person.crop.circle")
                        #if os(macOS)
                        if info["admin"].bool && !row.id.isEmpty {
                            ActionButton("Entfernen", confirm: "\(row.name) aus der Gruppe entfernen?", destructive: true) {
                                try await modify(["action":"remove", "user_id":row.id])
                            }
                        }
                        #endif
                    }
                }
                .navigationTitle(info.name)
                .toolbar { Button("Fertig") { showMembers = false } }
            }
            #if os(macOS)
            .frame(minWidth: 480, minHeight: 460)
            #endif
        }
        .sheet(isPresented: Binding(get: { editing != nil }, set: { if !$0 { editing = nil } })) {
            NavigationStack {
                List {
                    TextField("Nachricht", text: $editText, axis: .vertical).lineLimit(3...12)
                    ActionButton("Änderung speichern") {
                        guard let editing else { throw ChatError.unavailable }
                        try await update(editing)
                    }.disabled(editText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || editText.count > 2000)
                }
                .navigationTitle("Nachricht bearbeiten")
                .toolbar { Button("Abbrechen") { editing = nil } }
            }
        }
        .confirmationDialog(group ? "Gruppe verlassen?" : "Blockierung ändern?", isPresented: $leave) {
            Button("Bestätigen", role: .destructive) {
                Task {
                    do {
                        if group { _ = try await session.api.record(path, .patch, ["action":"leave"]); dismiss() }
                        else { _ = try await session.api.record(path + "/block", info["blocked"].bool ? .delete : .put); await load() }
                    } catch { chat.problem = error.localizedDescription }
                }
            }
        }
        .problem($chat.problem)
        .syncInbox()
        #if os(macOS)
        .onChange(of: session.push.revision) { _, _ in
            guard phase == .active, !sending, session.push.conversation == nil || session.push.conversation == id.lowercased() else { return }
            Task { await load() }
        }
        #endif
        .onChange(of: session.inboxSync.revision) { _, _ in
            if chat.identity == nil { Task { await load() } }
        }
        .task(id: phase) {
            guard phase == .active else { return }
            await load()
            while !Task.isCancelled {
                do { try await Task.sleep(for: .seconds(12)) } catch { return }
                guard chat.problem == nil && !sending else { continue }
                await load()
            }
        }
    }
    @State private var leave = false
    private var composer: some View {
        VStack {
            if let reply {
                Button("Antwort abbrechen · " + reply["body"].string.prefix(42)) { self.reply = nil }.font(.caption)
            }
            if let attachment {
                Button("Entfernen · " + (attachment["name"] as? String ?? "Datei")) {
                    self.attachment = nil
                    #if os(macOS)
                    paymentSeal = nil
                    priced = false
                    #endif
                }
                #if os(macOS)
                if !group && chat.room["admin"].bool {
                    HStack {
                        Toggle("Kostenpflichtiger Anhang", isOn: $priced)
                        if priced {
                            TextField("Betrag", text: $filePrice).frame(width: 90)
                            Picker("Währung", selection: $fileCurrency) {
                                ForEach(["CHF","EUR","USD"], id: \.self) { Text($0).tag($0) }
                            }.labelsHidden().frame(width: 90)
                            Text("Der Nachrichtentext bleibt sichtbar.").font(.caption)
                        }
                    }
                }
                #endif
            }
            HStack {
                Button("Anhang", systemImage: "paperclip") { picker = true }.labelStyle(.iconOnly)
                    #if os(macOS)
                    .disabled(fan && !rules.attach)
                    #endif
                TextField("Nachricht", text: $draft, axis: .vertical).lineLimit(1...5).textFieldStyle(.roundedBorder)
                #if os(macOS)
                if paidReply {
                    Button("Kostenpflichtige Nachricht vorbereiten") { Task { await send() } }
                        .disabled(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || draft.count > 2000)
                } else {
                    sendButton
                }
                #else
                sendButton
                #endif
            }
        }.padding().background(.bar).disabled(sending)
        .fileImporter(isPresented: $picker, allowedContentTypes: [.data]) { result in
            Task {
                sending = true
                defer { sending = false }
                do {
                    let url = try result.get()
                    #if os(macOS)
                    paymentSeal = nil
                    #endif
                    let access = url.startAccessingSecurityScopedResource()
                    defer { if access { url.stopAccessingSecurityScopedResource() } }
                    let values = try url.resourceValues(forKeys: [.fileSizeKey, .contentTypeKey])
                    guard let size = values.fileSize, size > 0, size <= 50 * 1024 * 1024 else { throw APIError.service(422,nil) }
                    let bytes = try Data(contentsOf: url)
                    let dest = try await session.api.record(path + "/files", .post, ["bytes": bytes.count + 16])
                    guard let upload = dest.mediaURL else { throw APIError.rejected }
                    let encrypted = try InboxIdentity.encryptFile(bytes, scope: scope, id: dest.id, name: url.lastPathComponent,
                                                                  mime: values.contentType?.preferredMIMEType ?? "application/octet-stream")
                    var request = URLRequest(url: upload)
                    request.httpMethod = "PUT"
                    request.setValue("application/octet-stream", forHTTPHeaderField: "Content-Type")
                    let result = try await URLSession(configuration: .ephemeral).upload(for: request, from: encrypted.0)
                    guard let status = result.1 as? HTTPURLResponse, (200..<300).contains(status.statusCode) else { throw APIError.unexpected }
                    attachment = encrypted.1
                } catch { chat.problem = error.localizedDescription }
            }
        }
    }
    private func modify(_ body: [String: Any]) async throws {
        _ = try await session.api.record(path, .patch, body)
        await load()
    }
    private func editRow(_ message: Record, values: [String:Any]) {
        if let i = messages.firstIndex(where: { $0.id == message.id }) {
            messages[i] = Record(messages[i].object.merging(values) { _, next in next })
        }
    }
    private func update(_ message: Record) async throws {
        guard writable, group, message["mine"].bool, let key = chat.identity, message["sender"]["kid"].string == key.kid,
              messages.first(where: { $0.id == message.id })?["revision"].number == message["revision"].number else { throw ChatError.changed }
        let revision = message["revision"].number + 1
        let seal = try key.seal(body: editText, files: message["private_files"].array.map(\.object), room: chat.room,
                                group: id, post: message.id, reply: message["reply_seq"], revision: revision, before: message["seq"].number)
        _ = try await session.api.record(path, .patch, ["action":"edit", "seq":message["seq"].number, "seal":seal])
        editRow(message, values: ["body":editText, "seal":seal, "edited":true, "revision":revision])
        editing = nil
        editText = ""
        await load()
    }
    private func remove(_ message: Record) async throws {
        guard group, message["mine"].bool || info["admin"].bool else { throw APIError.rejected }
        _ = try await session.api.record(path, .patch, ["action":"delete", "seq":message["seq"].number])
        editRow(message, values: ["deleted":true, "body":NSNull(), "private_files":[], "visible_reactions":[]])
        await load()
    }
    private func react(_ message: Record, _ emoji: String?) async {
        guard let key = chat.identity, writable, !sending else { return }
        sending = true
        defer { sending = false }
        do {
            var fields: [String:Any] = ["seal":NSNull()]
            if let emoji {
                fields["seal"] = try key.seal(body: emoji, room: chat.room, group: group ? id : nil,
                                                post: message.id, kind: "reaction", before: group ? message["seq"].number : nil)
            }
            if group {
                fields["seq"] = message["seq"].number
                fields["action"] = "react"
                _ = try await session.api.record(path, .patch, fields)
            } else {
                _ = try await session.api.record(path + "/messages/" + message.id.segment + "/reaction", .put, fields)
            }
            var reactions = message["visible_reactions"].array.map(\.string)
            if let i = reactions.firstIndex(of: message["my_reaction"].string) { reactions.remove(at: i) }
            if let emoji { reactions.append(emoji) }
            editRow(message, values: ["visible_reactions":reactions, "my_reaction":emoji ?? ""])
            await load()
        } catch { chat.problem = error.localizedDescription }
    }

    private var sendButton: some View {
        Button { Task { await send() } } label: { Image(systemName: "arrow.up.circle.fill").font(.title) }
            .disabled((draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && attachment == nil) || draft.count > 2000)
            .accessibilityLabel("Senden")
    }

    private func send() async {
        guard let key = chat.identity, writable, !sending else { return }
        sending = true
        defer { sending = false }
        do {
            let reference = group ? reply?["seq"] : reply?["id"]
            var fields: [String:Any] = [:]
            #if os(macOS)
            if paidReply {
                paymentSeal = try key.seal(body: draft, files: attachment.map { [$0] } ?? [], room: chat.room,
                                           group: nil, reply: reference ?? Record(), kind: "paid")
                return
            }
            if priced {
                guard !group, let attachment, let minor = CreatorOptions.price(filePrice),
                      !draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
                    throw EditFailure("Schreibe eine Nachricht und gib einen Preis zwischen 1 und 1’000 ein.")
                }
                fields = try key.paidAttachment(body: draft, file: attachment, room: chat.room,
                    reply: reference ?? Record(), currency: fileCurrency, minor: minor)
            }
            #endif
            if fields.isEmpty {
                fields["seal"] = try key.seal(body: draft, files: attachment.map { [$0] } ?? [], room: chat.room,
                                              group: group ? id : nil, reply: reference ?? Record())
            }
            if !group, let reply { fields["reply_to_id"] = reply.id }
            _ = try await session.api.record(path + "/messages", .post, fields)
            draft = ""; attachment = nil; reply = nil
            #if os(macOS)
            priced = false; filePrice = ""
            #endif
            await load()
        } catch { chat.problem = error.localizedDescription }
    }

    private func load(older: Bool = false) async {
        guard !busy else { return }
        busy = true
        defer { busy = false; ready = true }
        do {
            let page: Record
            let directory: Record
            if group {
                page = try await session.api.record(Routes.query(path, [("before", older ? before : nil)]))
                info = page
                directory = page["security"]
            } else {
                info = try await session.api.record(path)
                directory = try await session.api.record("/inbox/directory?conversation_id=" + id.segment)
                #if os(macOS)
                if !directory["admin"].bool, let handle = info["creator"]["handle"].string.nonempty, !older {
                    options = (try? await session.api.record("/creators/" + handle.segment + "/contact")) ?? Record()
                }
                #endif
                page = try await session.api.record(Routes.query(path + "/messages", [("cursor", older ? before : nil)]))
            }
            if !info["invited"].bool { try await chat.load(api: session.api, directory: directory, scope: group ? id : ConversationView.directScope(directory)) }
            var updates = [Record]()
            for row in page.items.reversed() {
                var fields = row.object
                if row["seal"].exists {
                    fields["body"] = nil
                    if !chat.change, let key = chat.identity, let plain = try? key.open(row, room: directory, group: group ? id : nil) {
                        fields["body"] = plain["body"].string
                        fields["private_files"] = plain["files"].raw
                        if row["file_seal"].exists && (directory["admin"].bool || row["unlock"]["unlocked"].bool), let unlocked = try? key.open(row, room: directory, group: nil, fileSeal: true) {
                            fields["private_files"] = unlocked["files"].raw
                        }
                    }
                }
                var reactions = [String]()
                for r in row["reactions"].array {
                    let emoji: String?
                    if r["seal"].exists {
                        guard !chat.change, let key = chat.identity else { continue }
                        emoji = try? key.reaction(r, post: row.id, room: directory, group: group ? id : nil)
                    } else { emoji = row["seal"].exists ? nil : r["emoji"].string }
                    guard let emoji, InboxIdentity.reactions.contains(emoji) else { continue }
                    reactions.append(emoji)
                    if group ? r["mine"].bool : (r["from_creator"].bool == chat.room["admin"].bool) { fields["my_reaction"] = emoji }
                }
                fields["visible_reactions"] = reactions
                updates.append(Record(fields))
            }
            let old = messages.last?.id
            if older || messages.isEmpty {
                before = group ? (page["more"].bool ? updates.first.map { String($0["seq"].number) } : nil) : page["next_cursor"].string.nonempty
            }
            let ids = Set(updates.map(\.id))
            let kept = chat.change || info["invited"].bool ? [] : messages.filter { !ids.contains($0.id) }
            messages = older ? updates + kept : kept + updates
            if old != messages.last?.id { jump = UUID() }
            if !older, let last = messages.last, old != last.id {
                if group && !info["invited"].bool {
                    _ = try? await session.api.record(path, .patch, ["action":"read", "seq": last["seq"].number])
                } else if !group && info["unread"].bool { _ = try? await session.api.record(path + "/read", .post) }
            }
        } catch { if !Task.isCancelled { chat.problem = error.localizedDescription } }
    }
}

private struct MessageBubble: View {
    let message: Record
    let path: String
    let scope: String
    let mine: Bool
    let creatorID: String
    let writable: Bool
    let group: Bool
    let moderator: Bool
    let onReply: () -> Void
    let onReaction: (String?) -> Void
    let onEdit: () -> Void
    let onDelete: () async throws -> Void
    @State private var deleting = false
    @State private var issue: String?
    @Environment(Session.self) private var session
    @State private var shared: SharedFile?
    var body: some View {
        HStack {
            if mine { Spacer(minLength: 36) }
            VStack(alignment: .leading, spacing: 6) {
                if !mine, let author = message["author"].string.nonempty ?? message["author"].name.nonempty { Text(author).font(.caption.bold()) }
                if message["deleted"].bool { Text("Nachricht gelöscht").italic() }
                else if message["seal"].exists && !message["body"].exists {
                    Label("Auf diesem Gerät nicht lesbar", systemImage: "lock")
                } else {
                    if let body = message["body"].string.nonempty { Text(body).textSelection(.enabled) }
                    Records(message["private_files"].array) { file in
                        ActionButton(file["name"].string, system: "paperclip") {
                            let access = try await session.api.record(path + "/files/" + file.id.segment)
                            guard let url = access.mediaURL else { throw ChatError.invalid }
                            let (bytes, _) = try await URLSession(configuration: .ephemeral).data(from: url)
                            let plain = try InboxIdentity.decryptFile(bytes, scope: scope, file: file)
                            shared = try SharedFile(plain, name: file["name"].string)
                        }
                    }
                    Records(message["attachments"].array.filter { !$0["locked"].bool && $0["media"].exists }) { NativeMedia(item: $0["media"]) }
                    if message["unlock"].exists {
                        let unlock = message["unlock"]
                        if mine {
                            Label(unlock["price"].money, systemImage: unlock["unlocked"].bool ? "lock.open" : "lock")
                        } else if !unlock["unlocked"].bool {
                            CheckoutLink(creatorID: creatorID, kind: "message_unlock", item: unlock, price: unlock["price"])
                        }
                    }
                }
                if !message["deleted"].bool, !message["visible_reactions"].array.isEmpty {
                    Text(message["visible_reactions"].array.map(\.string).joined(separator: " ")).font(.callout)
                }
                Text(message["created_at"].date + (message["edited"].bool ? " · Bearbeitet" : ""))
                    .font(.caption2).foregroundStyle(.secondary)
            }
            .padding(12).background(mine ? Color.ovateo.opacity(0.12) : Color.secondary.opacity(0.1), in: RoundedRectangle(cornerRadius: 18))
            .contextMenu {
                if !message["deleted"].bool {
                    if writable {
                        Button("Antworten", systemImage: "arrowshape.turn.up.left", action: onReply)
                        Menu("Reagieren", systemImage: "face.smiling") {
                            ForEach(InboxIdentity.reactions, id: \.self) { emoji in
                                Button(emoji) { onReaction(emoji) }
                            }
                            if message["my_reaction"].string.nonempty != nil {
                                Button("Reaktion entfernen", role: .destructive) { onReaction(nil) }
                            }
                        }
                        if group && mine && message["seal"].exists && message["body"].exists {
                            Button("Bearbeiten", systemImage: "pencil", action: onEdit)
                        }
                    }
                    if group && (mine || moderator) { Button("Löschen", systemImage: "trash", role: .destructive) { deleting = true } }
                    if !mine { Button("Melden", systemImage: "flag") { session.open("/melden/message/" + message.id, "Melden") } }
                }
            }
            .confirmationDialog("Nachricht für alle löschen?", isPresented: $deleting) {
                Button("Löschen", role: .destructive) {
                    Task { do { try await onDelete() } catch { issue = error.localizedDescription } }
                }
            }
            .problem($issue)
            if !mine { Spacer(minLength: 36) }
        }.buttonStyle(.borderless).sheet(item: $shared) { FileShare(file: $0) }
    }
}
