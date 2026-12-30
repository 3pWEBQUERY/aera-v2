#if os(iOS)
import PhotosUI
import SwiftUI

struct SocialChatView: View {
    let handle: String
    @Environment(Session.self) private var session
    @State private var channels = MemberResource()
    private var route: String { "/creators/" + handle.segment + "/forums?kind=chat" }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let issue = channels.problem {
                Retry(error: issue) { await channels.fetch(route, session.api) }
            } else if let value = channels.value {
                let active = value.items.filter { $0["kind"].string == "chat" && $0["can_read"].bool }
                if active.isEmpty { ContentUnavailableView("Keine Chats", systemImage: "bubble.left.and.bubble.right") }
                ForEach(active, id: \.id) { channel in
                    NavigationLink {
                        ClubChat(handle: handle, forumID: channel.id)
                    } label: {
                        HStack {
                            MemberRow(title: channel.name, subtitle: channel["description"].string,
                                      detail: channel["unread"].number > 0 ? "\(channel["unread"].number) ungelesen" : "",
                                      icon: "bubble.left.and.bubble.right")
                            Spacer()
                            Image(systemName: "chevron.right").foregroundStyle(.secondary)
                        }.padding().background(.background, in: RoundedRectangle(cornerRadius: 16))
                    }.buttonStyle(.plain)
                }
                if ["creator", "moderator"].contains(value["viewer"]["role"].string) {
                    NavigationLink(ClubWords(session.member?.locale).moderation) {
                        ClubModeration(handle: handle, viewer: value["viewer"])
                    }
                }
            } else { ProgressView() }
        }
        .task(id: [handle, session.member?.id ?? ""]) { await channels.fetch(route, session.api) }
    }
}

struct ClubChat: View {
    let handle: String
    let forumID: String
    var focus: String? = nil
    var parent: String? = nil
    @Environment(Session.self) private var session
    @Environment(\.scenePhase) private var phase
    @State private var boards = MemberResource()
    @State private var feed = MemberResource()
    @State private var text = ""
    @State private var author = ""
    @State private var images: [PhotosPickerItem] = []
    @State private var pending = false
    @State private var sending = false
    @State private var earlier: String?
    @State private var target: String?
    @State private var focusedStart: String?
    @State private var focusedParent: String?
    private var conversation: String? { parent ?? focusedParent }
    private var words: ClubWords { ClubWords(session.member?.locale) }
    private var route: String { "/chats/" + forumID.segment }
    private var path: String { route + "/messages" }
    private var listing: String { "/creators/" + handle.segment + "/forums?kind=chat" }
    private var messages: String {
        Routes.query(path, [("parent_id", conversation), ("before", earlier),
                            ("from", earlier == nil ? focusedStart : nil)])
    }
    private var access: ClubAccess? {
        guard let value = boards.value, boards.problem == nil,
              let forum = value.items.first(where: { $0.id == forumID && $0["kind"].string == "chat" && $0["can_read"].bool })
        else { return nil }
        return ClubAccess(forum: forum, viewer: value["viewer"])
    }

    var body: some View {
        ScrollViewReader { proxy in
            List {
                if let issue = boards.problem ?? feed.problem { Retry(error: issue) { await refresh() } }
                else if let access {
                    messagesView(access)
                } else if boards.loading || boards.value == nil { ProgressView() }
                else { ContentUnavailableView("Kanal nicht verfügbar", systemImage: "lock") }
            }
            .safeAreaInset(edge: .bottom) {
                if let access, feed.problem == nil {
                    if access.canComment { composer(access) }
                    else if let ban = access.ban { Label(ban, systemImage: "lock").padding() }
                }
            }
            .onChange(of: target) { _, id in
                if let id { proxy.scrollTo(id, anchor: .bottom); target = nil }
            }
            .navigationTitle(access?.forum.name ?? "Chat")
            .navigationBarTitleDisplayMode(.inline)
            .refreshable { await refresh() }
            .task(id: phase) {
                guard phase == .active else { return }
                await refresh()
                if access != nil, let focus, UUID(uuidString: focus) != nil,
                   !feed.rows.contains(where: { $0.id == focus }),
                   let message = try? await session.api.record(path + "/" + focus.segment),
                   message.id == focus, message["forum_id"].string == forumID {
                    focusedParent = message["parent_id"].string.nonempty
                    focusedStart = focus
                    earlier = nil
                    await load()
                }
                target = focus ?? feed.rows.last?.id
                if access?.signedIn == true, conversation == nil, earlier == nil,
                   focusedStart == nil, feed.problem == nil {
                    _ = try? await session.api.record(route + "/read", .put)
                }
                while !Task.isCancelled {
                    do { try await Task.sleep(for: .seconds(10)) } catch { return }
                    await refresh()
                }
            }
        }
    }

    @ViewBuilder private func messagesView(_ access: ClubAccess) -> some View {
        if (feed.value?["more"].bool == true || focusedStart != nil), let first = feed.rows.first {
            ActionButton("Ältere Nachrichten") {
                earlier = first.id
                await load()
            }
        }
        if earlier != nil || focusedStart != nil || focusedParent != nil {
            ActionButton("Neueste Nachrichten") {
                earlier = nil
                focusedStart = nil
                focusedParent = nil
                await load()
                target = feed.rows.last?.id
            }
        }
        if feed.loading && feed.rows.isEmpty { ProgressView() }
        if !feed.loading && feed.rows.isEmpty { Text("Noch keine Nachrichten").foregroundStyle(.secondary) }
        ForEach(feed.rows, id: \.id) { row in
            VStack(alignment: .leading, spacing: 10) {
                if row["status"].string == "visible" {
                    ClubByline(entry: row)
                    ContentBlocks(data: row)
                    if access.canComment || !row["reactions"].array.isEmpty { reactions(row, access) }
                    DisclosureGroup("Aktionen") {
                        ClubEntryActions(handle: handle, entry: row, comment: true, access: access, changed: refresh)
                    }
                } else if row["mine"].bool && row["status"].string == "pending" {
                    Text(words.pending)
                } else { Text("Nachricht entfernt").foregroundStyle(.secondary) }
                if conversation == nil && (row["reply_count"].number > 0 || (access.canComment && row["status"].string == "visible")) {
                    NavigationLink("\(words.reply) · \(row["reply_count"].number)") {
                        ClubChat(handle: handle, forumID: forumID, parent: row.id)
                    }
                }
            }.buttonStyle(.borderless).id(row.id)
        }
    }

    private func reactions(_ row: Record, _ access: ClubAccess) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack {
                ForEach(["👍", "❤️", "😂", "🎉", "😮", "😢", "🔥", "👏", "🙏", "👀"], id: \.self) { icon in
                    let reaction = row["reactions"].array.first { $0["emoji"].string == icon }
                    let mine = reaction?["mine"].bool == true
                    if access.canComment || reaction != nil {
                        ActionButton(icon + (reaction.map { " \($0["count"].number)" } ?? "")) {
                            _ = try await session.api.record(path + "/" + row.id.segment + "/reactions", .put, ["emoji": icon, "on": !mine])
                            await load()
                        }.frame(minWidth: 44, minHeight: 44)
                            .background(mine ? Color.accentColor.opacity(0.16) : Color.clear, in: Capsule())
                            .accessibilityAddTraits(mine ? .isSelected : [])
                            .disabled(!access.canComment)
                    }
                }
            }
        }
    }

    private func composer(_ access: ClubAccess) -> some View {
        VStack(spacing: 6) {
            if pending { Text(words.pending).font(.caption) }
            if access.needsName { TextField("Dein Name", text: $author) }
            HStack {
                PhotosPicker(selection: $images, maxSelectionCount: 4, matching: .images) {
                    Label(images.isEmpty ? "Bilder wählen" : "\(images.count) Bilder", systemImage: "photo")
                        .labelStyle(.iconOnly).frame(width: 44, height: 44)
                        .overlay(alignment: .topTrailing) {
                            if !images.isEmpty { Text(String(images.count)).font(.caption.bold()) }
                        }
                }
                TextField("Nachricht", text: $text, axis: .vertical).lineLimit(1...5)
                ActionButton(words.send, system: "paperplane") {
                    guard !sending else { return }
                    sending = true
                    defer { sending = false }
                    var body: [String: Any] = ["blocks": clubBlocks(text)]
                    if let conversation { body["parent_id"] = conversation }
                    if access.needsName { body["author_name"] = author.clubTrimmed }
                    var media: [String] = []
                    for image in images { media.append(try await session.api.clubPhoto(image, forumID: forumID)) }
                    if !media.isEmpty { body["media_ids"] = media }
                    let entry = try await session.api.record(path, .post, body)
                    pending = entry["status"].string == "pending"
                    text = ""; images = []; earlier = nil; focusedStart = nil
                    await refresh()
                    target = entry.id
                }.labelStyle(.iconOnly).frame(minWidth: 44, minHeight: 44)
                    .disabled((text.clubTrimmed.isEmpty && images.isEmpty) || text.utf16.count > 4_000 ||
                              (access.needsName && (author.clubTrimmed.isEmpty || author.utf16.count > 80)))
            }
        }.disabled(sending).textFieldStyle(.roundedBorder).padding(10).background(.bar)
    }

    private func load() async { await feed.fetch(messages, session.api) }
    private func refresh() async {
        await boards.fetch(listing, session.api)
        if access != nil { await load() }
    }
}
#endif
