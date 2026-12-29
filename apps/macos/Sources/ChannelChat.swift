import SwiftUI
import UniformTypeIdentifiers

struct ChannelMessages {
    static let emoji = ["👍", "❤️", "😂", "🎉", "😮", "😢", "🔥", "👏", "🙏", "👀"]
    static func page(_ forum: String, parent: String?, before: String?) -> String {
        Routes.query("/chats/" + forum.segment + "/messages", [("parent_id", parent), ("before", before)])
    }
    static func toggle(_ emoji: String, in row: Record) -> [String: Any] {
        ["emoji": emoji, "on": !row["reactions"].array.contains { $0["emoji"].string == emoji && $0["mine"].bool }]
    }
    static func payload(text: String, files: [String], parent: String?, author: String?) throws -> [String: Any] {
        let value = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !value.isEmpty || !files.isEmpty, value.utf16.count <= 4000, files.count <= 4,
            Set(files).count == files.count
        else {
            throw EditFailure("Wähle bis zu vier Bilder oder schreibe eine Nachricht mit höchstens 4’000 Zeichen.")
        }
        var body: [String: Any] = [
            "blocks": value.isEmpty ? [] : [["kind": "paragraph", "content": ["text": value]]],
            "media_ids": files,
        ]
        body["parent_id"] = parent
        body["author_name"] = author?.trimmingCharacters(in: .whitespacesAndNewlines).nonempty
        return body
    }
}

/// A message permalink starts with context on both sides. Replies belong to
/// a separate thread, so the timeline is always anchored on their root.
struct ChannelOpening {
    let rows: [Record]
    let older: Bool
    let newer: Bool
    let root: Record
    let openReplies: Bool

    @MainActor static func load(forum: String, focus: String, api: API) async throws -> Self {
        guard UUID(uuidString: focus) != nil else { throw APIError.rejected }
        let route = "/chats/" + forum.segment + "/messages"
        let message = try await api.record(route + "/" + focus.segment)
        let rootID = message["parent_id"].string.nonempty ?? message.id
        guard UUID(uuidString: rootID) != nil else { throw APIError.unexpected }
        let earlier = try await api.record(route + "?before=" + rootID.segment + "&limit=20")
        let later = try await api.record(route + "?from=" + rootID.segment)
        guard let root = later.items.first(where: { $0.id == rootID }) else { throw APIError.unexpected }
        return Self(
            rows: earlier.items + later.items, older: earlier["more"].bool, newer: later["more"].bool,
            root: root, openReplies: rootID != message.id || message["reply_count"].number > 0)
    }
}

struct MacChannel: View {
    let forum: Record
    let handle: String
    let viewer: Record
    var focus: String? = nil
    var parent: Record? = nil
    @Environment(Session.self) private var session
    @Environment(\.scenePhase) private var phase
    @State private var feed = MemberResource()
    @State private var opening: ChannelOpening?
    @State private var useLink = true
    @State private var presentedLink = false
    private var linked: Bool { useLink && selected != nil && parent == nil && before == nil }
    private var visibleRows: [Record] { linked ? opening?.rows ?? [] : feed.rows }
    private var older: Bool { linked ? opening?.older == true : feed.value?["more"].bool == true }
    @State private var before: String?
    @State private var history = [String?]()
    @State private var readThrough: String?
    @State private var scrollToEnd = 0
    @State private var problem: String?
    @State private var reply: Reply?
    private struct Reply: Identifiable {
        let item: Record
        var id: String { item.id }
    }
    private var canWrite: Bool { session.member != nil && forum["can_comment"].bool }
    private var root: String { "/chats/" + forum.id.segment }
    private var page: String {
        let route = ChannelMessages.page(forum.id, parent: parent?.id, before: before)
        return parent != nil ? route + "&limit=100" : route
    }
    private var selected: String? {
        guard let focus, UUID(uuidString: focus) != nil else { return nil }
        return focus.lowercased()
    }
    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Label(parent == nil ? forum.name : "Antworten", systemImage: "bubble.left.and.bubble.right")
                    .font(.headline)
                Spacer()
                if session.member != nil && parent == nil {
                    Menu("Kanal") {
                        ForumAlerts(forum: forum)
                        if ["moderator", "creator"].contains(viewer["role"].string) {
                            NavigationLink("Moderation") { CommunityDesk(communityHandle: handle) }
                        }
                    }.fixedSize()
                }
                if before != nil { Button("Neuere") { before = history.popLast() ?? nil } }
                if before != nil || linked {
                    Button("Aktuell") {
                        useLink = false
                        before = nil
                        history = []
                    }
                }
            }.padding()
            Divider()
            ScrollViewReader { scroll in
                List {
                    if parent == nil {
                        ForumBanNote(viewer: viewer)
                        if let rules = forum["rules"].string.nonempty {
                            DisclosureGroup("Regeln") { Text(rules).textSelection(.enabled) }
                        }
                        if !canWrite && session.member != nil && !viewer["ban"].exists
                            && forum["offers"]["comment"].exists
                        {
                            ForumAccess(handle: handle, offer: forum["offers"]["comment"], title: "Antwort schreiben")
                        }
                    }
                    if let parent { Section("Nachricht") { row(parent, original: true) } }
                    if let problem = feed.problem { Retry(error: problem) { await load() } }
                    if older, let first = visibleRows.first {
                        Button("Ältere Nachrichten") {
                            history.append(before)
                            before = first.id
                        }
                    }
                    if !linked && feed.value != nil && feed.rows.isEmpty {
                        Text(parent == nil ? "Noch keine Nachrichten" : "Noch keine Antworten").foregroundStyle(
                            .secondary)
                    }
                    ForEach(visibleRows, id: \.id) { item in
                        row(item).id(item.id).listRowBackground(
                            item.id == selected ? Color.ovateo.opacity(0.12) : Color.clear)
                    }
                }
                .onChange(of: scrollToEnd) { _, _ in
                    if let latest = feed.rows.last?.id { scroll.scrollTo(latest, anchor: .bottom) }
                }
                .onChange(of: visibleRows.last?.id) { prior, next in
                    guard prior == nil, before == nil, let next else { return }
                    if let selected {
                        if visibleRows.contains(where: { $0.id == selected }) {
                            scroll.scrollTo(selected, anchor: .center)
                        } else if let opening, linked {
                            scroll.scrollTo(opening.root.id, anchor: .center)
                        } else {
                            scroll.scrollTo(next, anchor: .bottom)
                        }
                    } else {
                        scroll.scrollTo(next, anchor: .bottom)
                    }
                }
            }
            if canWrite {
                ChannelComposer(forum: forum.id, parent: parent?.id, needsName: viewer["needs_name"].bool) {
                    history = []
                    useLink = false
                    before = nil
                    await load()
                    scrollToEnd += 1
                }
            }
            if let problem { Text(problem).foregroundStyle(.red).padding(8) }
        }.navigationTitle(forum.name)
            .task(id: page + (linked ? selected ?? "" : "") + String(describing: phase)) {
                guard phase == .active else { return }
                while !Task.isCancelled {
                    await load()
                    do { try await Task.sleep(for: .seconds(15)) } catch { return }
                }
            }
            .task(id: handle + forum.id + MacRealtime.account(session)) {
                await MacRealtime.listen(session, creator: handle) { event in
                    if phase == .active && event == .chat(forum.id.lowercased()) { await load() }
                }
            }
            .sheet(item: $reply, onDismiss: { Task { await load() } }) { row in
                NavigationStack {
                    AnyView(
                        MacChannel(
                            forum: forum, handle: handle, viewer: viewer,
                            focus: row.item.id == opening?.root.id ? selected : nil, parent: row.item)
                    )
                    .toolbar { Button("Fertig") { reply = nil }.keyboardShortcut(.cancelAction) }
                }.frame(minWidth: 580, minHeight: 510)
            }
    }

    @ViewBuilder private func row(_ item: Record, original: Bool = false) -> some View {
        let author = item["author"]
        let visible = item["status"].string == "visible"
        VStack(alignment: .leading, spacing: 7) {
            HStack {
                if let id = author["user_id"].string.nonempty, session.member != nil {
                    NavigationLink(author.name) {
                        MemberList("/creators/" + handle.segment + "/community/members/" + id.segment) {
                            profile, _, _ in
                            DeskFacts(row: profile)
                        }.navigationTitle(author.name)
                    }.fixedSize()
                } else {
                    Text(author.name.nonempty ?? "Nachricht").bold()
                }
                if let badge = author["badge"]["tier"].string.nonempty {
                    Text(badge).font(.caption).foregroundStyle(Color.ovateo)
                }
                if let flair = author["flair"]["label"].string.nonempty { Text(flair).font(.caption) }
                Spacer()
                if item["edited"].bool { Text("Bearbeitet").font(.caption).foregroundStyle(.secondary) }
                Text(item["created_at"].date).font(.caption).foregroundStyle(.secondary)
            }
            if !visible {
                Text(item["status"].string == "pending" ? "In Prüfung" : "Entfernt").font(.caption).foregroundStyle(
                    .secondary)
                if let reason = item["status_reason"].string.nonempty { Text(reason) }
            }
            ContentBlocks(data: item)
            if !original {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack {
                        ForEach(item["reactions"].array, id: \.nameForEmoji) { reaction in
                            let emoji = reaction["emoji"].string
                            ActionButton(emoji + " " + String(reaction["count"].number)) {
                                try await react(emoji, to: item)
                            }
                            .tint(reaction["mine"].bool ? Color.ovateo : .secondary).disabled(!visible || !canWrite)
                        }
                        if canWrite && visible {
                            Menu("Reagieren") {
                                ForEach(ChannelMessages.emoji, id: \.self) { emoji in
                                    Button(emoji) {
                                        Task {
                                            do { try await react(emoji, to: item) } catch {
                                                problem = error.localizedDescription
                                            }
                                        }
                                    }
                                }
                            }.fixedSize()
                        }
                        if parent == nil && !item["parent_id"].exists
                            && ((canWrite && visible) || item["reply_count"].number > 0)
                        {
                            Button("Antworten · " + String(item["reply_count"].number)) { reply = Reply(item: item) }
                        }
                        if let link = Routes.url(
                            "/c/" + handle.segment + "/chat/" + forum["slug"].string.segment + "?nachricht="
                                + item.id.segment)
                        {
                            ShareLink(item: link) { Image(systemName: "square.and.arrow.up") }.help("Nachricht teilen")
                        }
                    }
                }
                if session.member != nil && author.exists {
                    if item["mine"].bool {
                        ForumTools(
                            item: item, topic: Record(), viewer: viewer, forum: forum, comment: true, changed: load)
                    } else if visible {
                        LocalReport(id: item.id, comment: true)
                    }
                }
            }
        }.padding(.vertical, 6)
    }

    private func react(_ emoji: String, to item: Record) async throws {
        _ = try await session.api.record(
            root + "/messages/" + item.id.segment + "/reactions", .put, ChannelMessages.toggle(emoji, in: item))
        await load()
    }
    private func load() async {
        let requested = page
        if linked, let selected {
            do {
                let context = try await ChannelOpening.load(forum: forum.id, focus: selected, api: session.api)
                guard !Task.isCancelled, linked else { return }
                opening = context
                if !presentedLink, context.openReplies { reply = Reply(item: context.root) }
                presentedLink = true
                problem = nil
            } catch {
                guard !Task.isCancelled, linked else { return }
                useLink = false
                problem = "Die verlinkte Nachricht ist nicht verfügbar."
            }
            return
        }
        await feed.fetch(requested, session.api)
        guard requested == page, !Task.isCancelled, feed.problem == nil else { return }
        if parent == nil, before == nil, phase == .active, session.member != nil, let newest = feed.rows.last?.id,
            newest != readThrough
        {
            do {
                _ = try await session.api.record(root + "/read", .put)
                readThrough = newest
            } catch {}
        }
    }
}

extension Record {
    fileprivate var nameForEmoji: String { self["emoji"].string }
}

private struct ChannelComposer: View {
    let forum: String
    let parent: String?
    let needsName: Bool
    let changed: () async -> Void
    @Environment(Session.self) private var session
    @State private var writing = ForumWriting()
    @State private var author = ""
    @State private var files = [(id: String, name: String)]()
    @State private var busy = false
    @State private var problem: String?
    @State private var picker = false

    var body: some View {
        VStack(alignment: .leading, spacing: 7) {
            if needsName { TextField("Anzeigename", text: $author) }
            ForEach(files, id: \.id) { file in
                HStack {
                    Text(file.name).lineLimit(1)
                    Button("Entfernen") { files.removeAll { $0.id == file.id } }
                }
            }
            HStack(alignment: .bottom) {
                Button("Bild", systemImage: "photo") { picker = true }.disabled(files.count >= 4)
                ForumFields(
                    forum: forum, writing: $writing, compact: true, prompt: parent == nil ? "Nachricht" : "Antwort")
                Button("Senden") {
                    busy = true
                    Task {
                        defer { busy = false }
                        do {
                            var body = try ChannelMessages.payload(
                                text: writing.plain, files: files.map(\.id), parent: parent,
                                author: needsName ? author : nil)
                            body["blocks"] = try writing.payload(maximum: 4000)
                            _ = try await session.api.record("/chats/" + forum.segment + "/messages", .post, body)
                            files = []
                            writing = ForumWriting()
                            problem = nil
                            await changed()
                        } catch { problem = error.localizedDescription }
                    }
                }.keyboardShortcut(.return, modifiers: .command).buttonStyle(.borderedProminent)
                    .disabled(
                        (files.isEmpty && writing.empty)
                            || writing.plain.utf16.count > 4000
                            || (needsName && author.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty))
            }
            if busy { ProgressView().controlSize(.small) }
            if let problem { Text(problem).foregroundStyle(.red) }
        }.padding().background(.bar).disabled(busy)
            .fileImporter(isPresented: $picker, allowedContentTypes: [.image]) { result in
                guard case .success(let url) = result else { return }
                busy = true
                Task {
                    defer { busy = false }
                    do {
                        let id = try await session.api.uploadStudio(
                            url, field: "media_ids", path: "/chats/" + forum.segment + "/messages")
                        files.append((id, url.lastPathComponent))
                        problem = nil
                    } catch { problem = error.localizedDescription }
                }
            }
    }
}
