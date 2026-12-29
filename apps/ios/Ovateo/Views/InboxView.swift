import SwiftUI

struct InboxView: View {
    @Environment(Session.self) private var session
    @Environment(Community.self) private var community
    @Environment(\.scenePhase) private var scene
    @State private var conversations: [Conversation] = []
    @State private var groups: [GroupChat] = []
    @State private var onlyUnread = false
    @State private var busy = false
    @State private var cursor: String?
    @State private var error: String?
    @State private var request = 0

    var body: some View {
        List {
            InboxSyncPanel()
            #if os(macOS)
            if session.member?.team?.roles.contains("inbox") ?? (session.member?.creatorId != nil) {
                NavigationLink { CreatorMail() } label: {
                    Label("Creator-Postfach", systemImage: "tray.full").font(.headline)
                }
            }
            #endif
            Section {
                Picker("Nachrichten anzeigen", selection: $onlyUnread) {
                    Text("Alle").tag(false)
                    Text("Ungelesen").tag(true)
                }.pickerStyle(.segmented)
            }.listRowSeparator(.hidden).listRowBackground(Color.clear)
            if !groups.isEmpty {
                Section("Gruppen") {
                    ForEach(groups) { group in
                        Button {
                            session.open("/postfach/gruppe/" + group.id, group.name)
                        } label: {
                            HStack(spacing: 12) {
                                Image(systemName: group.encrypted ? "lock.fill" : "person.3.fill")
                                    .frame(width: 46, height: 46).foregroundStyle(Color.ovateo)
                                    .background(Color.ovateo.opacity(0.1), in: Circle())
                                label(group.name, group.preview, unread: group.unread > 0 || group.invited)
                            }
                        }.buttonStyle(.plain)
                    }
                }
            }
            if !conversations.isEmpty {
                Section("Direktnachrichten") {
                    ForEach(conversations) { chat in
                        Button {
                            session.open("/postfach/" + chat.id, chat.creator.name)
                        } label: {
                            HStack(spacing: 12) {
                                Avatar(creator: chat.creator, size: 46)
                                label(chat.creator.name, chat.blocked ? "Blockiert" : chat.lastMessage?.preview ?? "Gespräch öffnen", unread: chat.unread)
                            }
                        }.buttonStyle(.plain)
                    }
                }
            }
            if let error { Retry(error: error) { await load() } }
            else if busy && conversations.isEmpty && groups.isEmpty { ProgressView().frame(maxWidth: .infinity) }
            else if groups.isEmpty && conversations.isEmpty {
                EmptyPanel(icon: "envelope.open", title: onlyUnread ? "Alles gelesen" : "Dein Postfach",
                           detail: onlyUnread ? "Keine neuen Nachrichten." : "Öffne das Profil eines Creators, um eine Nachricht zu schreiben.")
                    .listRowBackground(Color.clear)
            }
            if cursor != nil && error == nil { Button("Mehr laden") { Task { await load(more: true) } }.disabled(busy) }
        }
        .syncInbox()
        .navigationTitle("Postfach")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                NavigationLink { NewMessageView() } label: { Label("Nachricht schreiben", systemImage: "square.and.pencil") }
                    .accessibilityIdentifier(session.inboxSync.hasIdentity ? "inbox-compose-ready" : "inbox-compose")
            }
        }
        .task(id: "\(onlyUnread)-\(session.revision)-\(session.push.revision)-\(scene == .active)") {
            guard scene != .background else { return }
            await load()
            guard scene == .active else { return }
            while !Task.isCancelled {
                do { try await Task.sleep(for: .seconds(30)) } catch { return }
                if !busy && conversations.count <= 24 && session.destination == nil { await load() }
            }
        }
        .refreshable { await load(); await community.refreshBadges() }
    }

    private func label(_ title: String, _ preview: String, unread: Bool) -> some View {
        HStack {
            VStack(alignment: .leading, spacing: 5) {
                Text(title).font(.headline).lineLimit(1)
                Text(preview).font(.subheadline).lineLimit(2).foregroundStyle(.secondary)
            }.padding(.vertical, 5)
            Spacer()
            if unread {
                Circle().fill(Color.ovateo).frame(width: 10, height: 10).accessibilityLabel("Ungelesen")
            }
        }.contentShape(Rectangle())
    }

    private func load(more: Bool = false) async {
        request += 1
        let number = request
        busy = true
        error = nil
        defer { if number == request { busy = false } }
        do {
            let path = Routes.query("/conversations", [("as", "fan"), ("filter", onlyUnread ? "unread" : "all"),
                                                       ("groups", more ? nil : "1"), ("limit", "24"), ("cursor", more ? cursor : nil)])
            let page: Inbox = try await session.api.get(path)
            guard number == request else { return }
            if !more { conversations = []; groups = page.groups ?? [] }
            let known = Set(conversations.map(\.id))
            conversations += page.items.filter { !known.contains($0.id) }
            cursor = page.nextCursor
        } catch { if number == request && !Task.isCancelled { self.error = error.localizedDescription } }
    }
}

private struct NewMessageView: View {
    @Environment(Session.self) private var session
    @Environment(Community.self) private var community
    @State private var search = ""
    @State private var results = Paged<Creator>()
    private var path: String { Routes.query("/creators", [("query", String(search.prefix(100))), ("limit", "24")]) }

    var body: some View {
        List {
            if search.isEmpty && !community.creators.isEmpty {
                Section("Deine Creator") { ForEach(community.creators) { row($0) } }
            }
            Section("Creator finden") {
                ForEach(results.items) { row($0) }
                if results.loaded && results.items.isEmpty { Text("Keine Treffer").foregroundStyle(.secondary) }
                PageEnd(page: results, path: path)
            }
        }.navigationTitle("Neue Nachricht").navigationBarTitleDisplayMode(.inline)
            .searchable(text: $search, prompt: "Creator suchen")
            .task(id: path) { await results.fetch(session.api, path: path, debounce: !search.isEmpty) }
    }
    @ViewBuilder private func row(_ creator: Creator) -> some View {
        if creator.id != session.member?.creatorId {
            NavigationLink {
                ComposeView(handle: creator.handle, initialRecipient: creator)
                    .navigationTitle("Nachricht").navigationBarTitleDisplayMode(.inline)
            } label: {
                HStack(spacing: 12) {
                    Avatar(creator: creator)
                    Text(creator.name)
                }.frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
            }
        }
    }
}

#if os(iOS)
struct NoticesView: View {
    @Environment(Session.self) private var session
    @Environment(Community.self) private var community
    @State private var entries: [Notices.Notice] = []
    @State private var cursor: String?
    @State private var error: String?
    @State private var loading = false
    var body: some View {
        List {
            if community.noticeCount > 0 {
                Button("Alle als gelesen markieren", systemImage: "checkmark.circle") {
                    Task { await markRead() }
                }.disabled(loading)
            }
            ForEach(entries) { notice in
                Button {
                    session.open(notice.creator.site + notice.path, notice.creator.name)
                } label: {
                    VStack(alignment: .leading, spacing: 6) {
                        HStack {
                            if !notice.read { Circle().fill(Color.ovateo).frame(width: 9, height: 9).accessibilityLabel("Ungelesen") }
                            Text(notice.actor ?? notice.creator.name).font(.subheadline.weight(.medium))
                            Spacer()
                            DateLabel(value: notice.createdAt)
                        }
                        Text(notice.title).font(.headline)
                        if !notice.excerpt.isEmpty { Text(notice.excerpt).font(.subheadline).lineLimit(3) }
                        if let reason = notice.reason { Text(reason).font(.footnote).foregroundStyle(.secondary) }
                    }.padding(.vertical, 5)
                }.buttonStyle(.plain)
            }
            if let error { Retry(error: error) { await load() } }
            else if loading { ProgressView().frame(maxWidth: .infinity) }
            else if entries.isEmpty {
                EmptyPanel(icon: "bell", title: "Keine Mitteilungen", detail: "Hier erscheinen Antworten und Erwähnungen aus deinen Communities.")
                    .listRowSeparator(.hidden)
            } else if cursor != nil {
                Button("Ältere Mitteilungen") { Task { await load(more: true) } }
            }
        }.navigationTitle("Mitteilungen")
            .toolbar {
                NavigationLink { NotificationSettings() } label: { Label("Benachrichtigungen", systemImage: "gearshape") }
            }
            .task(id: "\(session.revision)-\(session.push.revision)") { await load() }
            .refreshable { await load() }
    }
    private func markRead() async {
        do {
            try await session.api.change(.post, "/community-notices/read", values: [:])
            community.noticeCount = 0
            await load()
        } catch { self.error = error.localizedDescription }
    }
    private func load(more: Bool = false) async {
        loading = true
        defer { loading = false }
        error = nil
        do {
            let page: Notices = try await session.api.get(Routes.query("/community-notices", [("cursor", more ? cursor : nil)]))
            entries = (more ? entries : []) + page.items
            community.noticeCount = page.unread
            cursor = page.nextCursor
        } catch { if !Task.isCancelled { self.error = error.localizedDescription } }
    }
}
#endif
