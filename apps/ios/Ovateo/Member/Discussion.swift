import PhotosUI
import SwiftUI

@MainActor @Observable final class Discussion {
    struct Attachment: Identifiable {
        let id = UUID()
        let image: UIImage
        var mediaID: String?
    }
    private(set) var postID = ""
    private(set) var rows = [Record]()
    private(set) var viewer = Record()
    private(set) var loaded = false
    private(set) var loading = false
    private(set) var cursor: String?
    private(set) var sending = false
    private(set) var updating: Set<String> = []
    private var version = 0
    var issue: String?
    var loadError: String?
    var reply: Record?
    var draft = ""
    var authorName = ""
    var attachments: [Attachment] = []
    var preparing = false
    var scrollTo: String?
    var count: Int?
    private var path: String { "/posts/" + postID.segment + "/comments" }
    var canWrite: Bool { viewer["may_write"].bool && !postID.isEmpty }
    var needsName: Bool { viewer["needs_name"].bool }
    var cleanName: String { authorName.trimmingCharacters(in: .whitespacesAndNewlines) }
    var text: String { draft.trimmingCharacters(in: .whitespacesAndNewlines) }
    var canSubmit: Bool {
        canWrite && !sending && !preparing && !loading && (!text.isEmpty || !attachments.isEmpty)
            && text.utf16.count <= 2000 && (!needsName || (1...80).contains(cleanName.utf16.count))
    }

    func load(_ id: String, count initialCount: Int?, api: API, more: Bool = false) async {
        guard !id.isEmpty, !sending else { return }
        if more && (loading || cursor == nil || id != postID) { return }
        if postID != id {
            postID = id
            rows = []
            cursor = nil
            loaded = false
            reply = nil
            draft = ""
            authorName = ""
            attachments = []
            viewer = Record()
        }
        version += 1
        let current = version
        loading = true
        loadError = nil
        defer { if current == version { loading = false } }
        do {
            let target = more ? Routes.query(path, [("cursor", cursor)]) : path
            let data = try await api.record(target)
            guard version == current, !Task.isCancelled else { return }
            viewer = data["viewer"]
            if !more {
                rows = []
                count = initialCount
            }
            let seen = Set(rows.map(\.id))
            rows += data.items.filter { !seen.contains($0.id) }
            loaded = true
            cursor = data["next_cursor"].string.nonempty
            if cursor == nil { count = rows.count }
        } catch {
            if version == current && !Task.isCancelled { loadError = error.localizedDescription }
        }
    }

    func send(_ api: API) async -> Bool {
        guard canSubmit else { return false }
        sending = true
        issue = nil
        defer { sending = false }
        do {
            var body: [String: Any] = ["body": text]
            // The API resolves the root thread and keeps the addressed author.
            if let reply { body["parent_id"] = reply.id }
            if needsName { body["author_name"] = cleanName }
            for i in attachments.indices where attachments[i].mediaID == nil {
                let photo = attachments[i]
                let mediaID = try await api.uploadPhoto(photo.image, commentPostID: postID)
                guard attachments.indices.contains(i), attachments[i].id == photo.id else { throw APIError.unexpected }
                attachments[i].mediaID = mediaID
            }
            if !attachments.isEmpty { body["media_ids"] = attachments.compactMap(\.mediaID) }
            let result = try await api.record(path, .post, body)
            guard !result.id.isEmpty else { throw APIError.unexpected }
            if let parent = result["parent_id"].string.nonempty,
               let index = rows.lastIndex(where: { $0.id == parent || $0["parent_id"].string == parent }) {
                rows.insert(result, at: index + 1)
            } else {
                rows.insert(result, at: rows.prefix(while: { $0["pinned"].bool }).count)
            }
            let named = needsName
            if named { viewer = Record(viewer.object.merging(["needs_name": false]) { _, new in new }) }
            count = count.map { $0 + 1 }
            draft = ""
            reply = nil
            attachments.removeAll()
            scrollTo = result.id
            return true
        } catch {
            issue = error.localizedDescription
            return false
        }
    }

    func remove(_ item: Record, api: API) async {
        guard item["mine"].bool, updating.insert(item.id).inserted else { return }
        defer { updating.remove(item.id) }
        do {
            _ = try await api.record("/comments/" + item.id.segment, .delete)
            let previous = rows.count
            rows.removeAll { $0.id == item.id || $0["parent_id"].string == item.id }
            count = count.map { max(0, $0 - (previous - rows.count)) }
            if let reply, !rows.contains(where: { $0.id == reply.id }) { self.reply = nil }
        } catch { issue = error.localizedDescription }
    }

    func edit(_ item: Record, text: String, api: API) async throws {
        guard item["mine"].bool, updating.insert(item.id).inserted else { throw APIError.rejected }
        defer { updating.remove(item.id) }
        let result = try await api.record("/comments/" + item.id.segment, .patch, ["body": text])
        guard result.id == item.id else { throw APIError.unexpected }
        if let i = rows.firstIndex(where: { $0.id == item.id }) { rows[i] = result }
    }

    func toggle(_ emoji: String, on item: Record, api: API) async {
        guard updating.insert(item.id).inserted else { return }
        defer { updating.remove(item.id) }
        let path = "/comments/" + item.id.segment + "/reaction"
        let mine = item["reactions"].array.contains { $0["emoji"].string == emoji && $0["mine"].bool }
        do {
            _ = try await api.record(mine ? Routes.query(path, [("emoji", emoji)]) : path,
                                     mine ? .delete : .put, mine ? nil : ["emoji": emoji])
            let fresh = try await api.record("/comments/" + item.id.segment)
            if fresh.id == item.id, let i = rows.firstIndex(where: { $0.id == item.id }) { rows[i] = fresh }
        } catch { issue = error.localizedDescription }
    }
}

struct CommentThread: View {
    let thread: Discussion
    let post: Post
    @Environment(Session.self) private var session
    var body: some View {
        HStack(spacing: 8) {
            Text("Kommentare").font(.title3.bold())
            if let count = thread.count ?? post.commentCount {
                Text(count, format: .number).font(.subheadline.weight(.semibold)).foregroundStyle(.secondary)
            }
            Spacer()
            if thread.loading { ProgressView().controlSize(.small) }
        }.padding(.top, 8).listRowSeparator(.hidden).accessibilityElement(children: .combine)
        if let error = thread.loadError {
            Retry(error: error) {
                await thread.load(post.id, count: post.commentCount, api: session.api, more: thread.cursor != nil)
            }
        } else if thread.loaded && thread.rows.isEmpty {
            EmptyPanel(icon: "text.bubble.fill", title: "Noch keine Kommentare",
                       detail: thread.canWrite ? "Was denkst du über diesen Beitrag?" : "Hier erscheinen die Kommentare zum Beitrag.")
                .listRowSeparator(.hidden)
        }
        ForEach(thread.rows, id: \.id) { item in
            CommentRow(item: item, thread: thread)
                .id(item.id).listRowSeparator(.hidden)
                .listRowInsets(EdgeInsets(top: 6, leading: 16, bottom: 6, trailing: 14))
        }
        if thread.cursor != nil && thread.loadError == nil {
            Button {
                Task { await thread.load(post.id, count: post.commentCount, api: session.api, more: true) }
            } label: {
                Label("Weitere Kommentare", systemImage: "chevron.down").font(.subheadline.weight(.semibold))
                    .frame(maxWidth: .infinity, minHeight: 44)
            }.disabled(thread.loading || thread.sending).listRowSeparator(.hidden)
        }
    }
}

private struct CommentRow: View {
    let item: Record
    let thread: Discussion
    @Environment(Session.self) private var session
    @State private var confirm = false
    @State private var editing = false
    private var author: Record { item["author"] }
    private var nested: Bool { item["parent_id"].exists }
    private var reactions: [Record] { item["reactions"].array }
    private let emoji = ["❤️","👍","😂","😮","😢","🔥","👏","🎉","🙏"]
    private var time: String {
        guard let date = item["created_at"].string.apiDate else { return "" }
        if date.timeIntervalSinceNow > -60 { return "Jetzt" }
        let formatter = RelativeDateTimeFormatter()
        formatter.locale = Locale(identifier: "de_CH")
        formatter.unitsStyle = .abbreviated
        return formatter.localizedString(for: date, relativeTo: Date())
    }

    var body: some View {
        HStack(alignment: .top, spacing: 11) {
            Picture(photo: try? author["avatar"].decode(Photo.self), initials: author.name.nonempty ?? "?")
                .frame(width: nested ? 30 : 39, height: nested ? 30 : 39).clipShape(Circle())
            VStack(alignment: .leading, spacing: 6) {
                if item["pinned"].bool {
                    Label("Angeheftet", systemImage: "pin.fill").font(.caption.weight(.semibold)).foregroundStyle(Color.ovateo)
                }
                HStack(alignment: .firstTextBaseline, spacing: 5) {
                    Text(author.name.nonempty ?? "Mitglied").font(.subheadline.bold()).lineLimit(2)
                    if author["is_creator"].bool {
                        Image(systemName: "checkmark.seal.fill").foregroundStyle(Color.ovateo)
                            .font(.caption).accessibilityLabel("Creator")
                    }
                    Text(time).font(.caption).lineLimit(1).foregroundStyle(.secondary)
                    Spacer(minLength: 0)
                    options
                }
                if let name = item["reply_to"].name.nonempty {
                    Label(name, systemImage: "arrowshape.turn.up.left.fill").font(.caption.weight(.medium)).foregroundStyle(Color.ovateo)
                }
                if let body = item["body"].string.nonempty {
                    Text(body).font(.body).lineSpacing(2).fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
                }
                Records(item["media"].array) { NativeMedia(item: $0) }
                if item["media_pending"].bool { Label("Medium wird verarbeitet", systemImage: "clock").font(.caption) }
                if item["hidden"].bool { Label("Ausgeblendet", systemImage: "eye.slash").font(.caption) }
                if item["edited"].bool { Text("Bearbeitet").font(.caption2).foregroundStyle(.secondary) }
                actions
            }
        }
        .padding(.leading, nested ? 40 : 0)
        .overlay(alignment: .leading) {
            if nested {
                Image(systemName: "arrow.turn.down.right").font(.subheadline.weight(.medium)).foregroundStyle(.tertiary)
                    .padding(.leading, 10).frame(maxHeight: .infinity, alignment: .top).padding(.top, 7)
            }
        }
        .buttonStyle(.borderless)
        .confirmationDialog("Diesen Kommentar löschen?", isPresented: $confirm, titleVisibility: .visible) {
            Button("Löschen", role: .destructive) { Task { await thread.remove(item, api: session.api) } }
            Button("Abbrechen", role: .cancel) {}
        }
        .sheet(isPresented: $editing) { EditComment(item: item, thread: thread) }
    }

    private var options: some View {
        Menu {
            if item["mine"].bool {
                if thread.canWrite {
                    Button("Bearbeiten", systemImage: "pencil") { editing = true }
                }
                Button("Löschen", systemImage: "trash", role: .destructive) { confirm = true }
            } else {
                NavigationLink { ReportView(type: "comment", id: item.id) } label: {
                    Label("Kommentar melden", systemImage: "flag")
                }
            }
        } label: {
            Image(systemName: "ellipsis").font(.body.weight(.semibold)).foregroundStyle(.secondary)
                .frame(width: 40, height: 30).contentShape(Rectangle())
        }
        .accessibilityLabel("Kommentaroptionen")
        .disabled(thread.updating.contains(item.id) || thread.sending)
    }

    private var actions: some View {
        HStack(spacing: 14) {
            if thread.canWrite {
                Button { thread.reply = item } label: {
                    Text("Antworten").frame(minHeight: 40).contentShape(Rectangle())
                }
                    .disabled(thread.sending).accessibilityLabel("Antwort an " + author.name)
            }
            if thread.updating.contains(item.id) { ProgressView().controlSize(.small) }
            else if !thread.viewer["ban"].exists {
                Menu {
                    ForEach(emoji, id: \.self) { value in
                        let mine = reactions.contains { $0["emoji"].string == value && $0["mine"].bool }
                        Button(value + (mine ? " entfernen" : "")) {
                            Task { await thread.toggle(value, on: item, api: session.api) }
                        }
                    }
                } label: {
                    Image(systemName: "face.smiling").font(.body)
                        .frame(width: 36, height: 40).contentShape(Rectangle())
                }.accessibilityLabel("Reagieren")
            }
            if !reactions.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 5) {
                        ForEach(reactions.indices, id: \.self) { i in
                            let reaction = reactions[i]
                            let mine = reaction["mine"].bool
                            Button {
                                Task { await thread.toggle(reaction["emoji"].string, on: item, api: session.api) }
                            } label: {
                                Text(reaction["emoji"].string + " " + String(reaction["count"].number))
                                    .padding(.horizontal, 9).padding(.vertical, 5)
                                    .background(Color.ovateo.opacity(mine ? 0.11 : 0), in: Capsule())
                                    .overlay(Capsule().strokeBorder(mine ? Color.ovateo.opacity(0.6) : Color.primary.opacity(0.15)))
                            }.disabled(thread.viewer["ban"].exists || thread.updating.contains(item.id))
                        }
                    }
                }
            }
        }
        .font(.footnote.weight(.semibold))
        .tint(Color.primary.opacity(0.72))
        .frame(minHeight: 40)
    }
}

private struct EditComment: View {
    let item: Record
    let thread: Discussion
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var text: String
    @State private var saving = false
    @State private var error: String?
    init(item: Record, thread: Discussion) {
        self.item = item
        self.thread = thread
        _text = State(initialValue: item["body"].string)
    }
    var body: some View {
        NavigationStack {
            TextEditor(text: $text).padding(16)
                .navigationTitle("Kommentar bearbeiten").navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { dismiss() } }
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Sichern") {
                            saving = true
                            Task {
                                defer { saving = false }
                                do {
                                    try await thread.edit(item, text: text, api: session.api)
                                    dismiss()
                                } catch { self.error = error.localizedDescription }
                            }
                        }.disabled(text == item["body"].string || text.utf16.count > 2000 ||
                            (text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && item["media"].array.isEmpty))
                    }
                }
                .disabled(saving).problem($error)
        }.presentationDetents([.medium, .large]).interactiveDismissDisabled(saving)
    }
}

struct CommentComposer: View {
    @Bindable var thread: Discussion
    @Environment(Session.self) private var session
    @FocusState private var focus: Field?
    @State private var selected: [PhotosPickerItem] = []
    private enum Field { case name, message }

    var body: some View {
        VStack(spacing: 10) {
            Divider()
            if let target = thread.reply {
                HStack(spacing: 10) {
                    Image(systemName: "arrowshape.turn.up.left.fill").foregroundStyle(Color.ovateo)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Antwort an " + target["author"].name).font(.caption.bold())
                        Text(target["body"].string).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                    }
                    Spacer()
                    Button { thread.reply = nil } label: {
                        Image(systemName: "xmark.circle.fill").symbolRenderingMode(.hierarchical)
                            .font(.title3).foregroundStyle(.secondary).frame(width: 36, height: 36)
                    }.accessibilityLabel("Antwort abbrechen")
                }.padding(.horizontal, 16)
            }
            if thread.needsName {
                HStack {
                    Image(systemName: "person.crop.circle").foregroundStyle(.secondary)
                    TextField("Öffentlicher Anzeigename", text: $thread.authorName)
                        .focused($focus, equals: .name).textContentType(.name)
                        .submitLabel(.next).onSubmit { focus = .message }
                    if thread.cleanName.utf16.count > 80 { Text("Max. 80 Zeichen").font(.caption).foregroundStyle(.red) }
                }.font(.subheadline).padding(.horizontal, 18)
                if focus == .name {
                    Text("Der Name wird beim Senden in deinem Profil gespeichert.")
                        .font(.caption).foregroundStyle(.secondary).padding(.horizontal, 16)
                }
            }
            if !thread.attachments.isEmpty || thread.preparing {
                HStack(spacing: 12) {
                    ForEach(thread.attachments) { item in
                        Image(uiImage: item.image).resizable().scaledToFill()
                            .frame(width: 53, height: 53).clipShape(RoundedRectangle(cornerRadius: 10))
                            .overlay(alignment: .topTrailing) {
                                Button { thread.attachments.removeAll { $0.id == item.id } } label: {
                                    Image(systemName: "xmark.circle.fill").symbolRenderingMode(.palette)
                                        .foregroundStyle(Color.white, Color.black).font(.title3).padding(3)
                                }.accessibilityLabel("Foto entfernen")
                            }
                    }
                    if thread.preparing { ProgressView() }
                    Spacer(minLength: 0)
                }.padding(.horizontal, 16)
            }
            HStack(alignment: .bottom, spacing: 9) {
                if let user = session.member {
                    Picture(photo: user.avatar, initials: user.name).frame(width: 35, height: 35)
                        .clipShape(Circle()).padding(.bottom, 5)
                }
                HStack(alignment: .bottom, spacing: 4) {
                    TextField(thread.reply == nil ? "Kommentar schreiben …" : "Antwort schreiben …",
                              text: $thread.draft, axis: .vertical)
                        .lineLimit(1...5).focused($focus, equals: .message)
                        .padding(.vertical, 12).padding(.leading, 15)
                        .accessibilityIdentifier("comment-draft")
                    if thread.attachments.count < 4 {
                        PhotosPicker(selection: $selected, maxSelectionCount: 4 - thread.attachments.count,
                                     selectionBehavior: .ordered, matching: .images) {
                            Image(systemName: "photo.on.rectangle.angled")
                                .font(.system(size: 18, weight: .medium)).frame(width: 42, height: 44)
                        }.tint(Color.primary).accessibilityLabel("Fotos hinzufügen").disabled(thread.preparing)
                    }
                }
                .padding(.trailing, 4)
                .overlay(RoundedRectangle(cornerRadius: 22).strokeBorder(
                    focus == .message ? Color.ovateo : Color.primary.opacity(0.2), lineWidth: 1))
                Button {
                    let requiredName = thread.needsName
                    Task {
                        if await thread.send(session.api) {
                            focus = nil
                            if requiredName { await session.verify() }
                        }
                    }
                } label: {
                    Group {
                        if thread.sending { ProgressView().tint(.white) }
                        else { Image(systemName: "arrow.up").font(.title3.bold()) }
                    }
                    .foregroundStyle(.white).frame(width: 40, height: 40)
                    .background(thread.canSubmit || thread.sending ? Color.blue : Color.blue.opacity(0.42), in: Circle())
                    .frame(width: 44, height: 46)
                }
                .buttonStyle(.plain)
                .disabled(!thread.canSubmit).accessibilityLabel("Kommentar senden")
                .accessibilityIdentifier("send-comment")
            }.padding(.horizontal, 14)
            if thread.text.utf16.count > 1800 {
                Text("\(thread.text.utf16.count) / 2000").font(.caption.monospacedDigit())
                    .foregroundStyle(thread.text.utf16.count > 2000 ? Color.red : Color.secondary)
            }
        }
        .disabled(thread.sending)
        .padding(.bottom, 9).background(Color(uiColor: .systemBackground))
        .onChange(of: thread.reply?.id) { _, id in
            if id != nil { focus = thread.needsName && thread.cleanName.isEmpty ? .name : .message }
        }
        .task(id: selected) {
            guard !selected.isEmpty else { return }
            thread.preparing = true
            defer { thread.preparing = false; selected = [] }
            for item in selected.prefix(4 - thread.attachments.count) {
                do {
                    guard let data = try await item.loadTransferable(type: Data.self),
                          let image = UIImage(data: data),
                          let small = await image.byPreparingThumbnail(ofSize: CGSize(width: 1600, height: 1600))
                    else { throw APIError.unexpected }
                    try Task.checkCancellation()
                    thread.attachments.append(.init(image: small))
                } catch {
                    if !Task.isCancelled { thread.issue = "Ein Foto konnte nicht geladen werden." }
                }
            }
        }
    }
}
