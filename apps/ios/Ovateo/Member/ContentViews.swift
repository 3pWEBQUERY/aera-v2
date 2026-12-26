import SwiftUI
import AVKit

struct ArticleView: View {
    let handle: String
    let slug: String
    let focusComments: Bool
    @Environment(Session.self) private var session
    var body: some View {
        MemberList(Routes.query("/creators/" + handle.segment + "/posts", [("slug", slug)])) { _, items, _ in
            if let row = items.first(where: { $0["slug"].string == slug }),
               let post = try? row.decode(Post.self) {
                if post.hasAccess {
                    if !focusComments {
                        Section {
                            VStack(alignment: .leading, spacing: 9) {
                                Text(post.title).font(.title.bold())
                                DateLabel(value: post.publishedAt)
                                if let excerpt = post.excerpt, !excerpt.isEmpty { Text(excerpt).font(.headline) }
                            }
                            .padding(.vertical, 6)
                            .listRowSeparator(.hidden)
                            ContentBlocks(data: row).listRowSeparator(.hidden)
                            if let link = URL(string: row["link_url"].string), Routes.secure(link) {
                                Link(destination: link) { Label(link.host ?? "Link öffnen", systemImage: "arrow.up.right.square") }
                            }
                            if !row["tags"].array.isEmpty {
                                Text(row["tags"].array.map { "#" + $0.string }.joined(separator: "  ")).font(.footnote).foregroundStyle(.secondary)
                            }
                            if let poll = post.poll { ArticlePoll(post: post, initial: poll) }
                            HStack {
                                ReactionPicker(post: post)
                                Spacer()
                                BookmarkButton(id: post.id)
                                if let url = Routes.url("/c/" + handle + "/beitrag/" + slug) {
                                    ShareLink(item: url) { Image(systemName: "square.and.arrow.up") }
                                }
                            }.buttonStyle(.borderless)
                        }
                    }
                    if row["comments_enabled"].bool { CommentsSection(postID: post.id) }
                    NavigationLink("Beitrag melden") { ReportView(type: "post", id: post.id) }
                } else {
                    Section {
                        Label("Zugang erforderlich", systemImage: "lock.fill")
                        Text(post.title).font(.title.bold())
                        if let excerpt = post.excerpt { Text(excerpt) }
                        if let source = Routes.url("/c/" + handle) {
                            NavigationLink("Angebote ansehen") { StoreView(handle: handle, section: "", slug: "", source: source) }
                        }
                        if let price = row["offer"]["prices"].array.first {
                            CheckoutLink(creatorID: row["creator_id"].string, kind: "post", item: row, price: price)
                        }
                    }
                }
            } else { ContentUnavailableView("Beitrag nicht verfügbar", systemImage: "doc") }
        }
    }
}

private struct ArticlePoll: View {
    let post: Post
    let initial: Post.Poll
    @Environment(Community.self) private var community
    var body: some View {
        PollCard(post: post, poll: community.polls[post.id] ?? initial).buttonStyle(.borderless)
    }
}

struct ContentBlocks: View {
    let data: Record
    var body: some View {
        let blocks = data["blocks"].array.filter { !$0["is_locked"].bool }
        let inline = Set(blocks.map { $0["content"]["media_id"].string })
        let media = data["media"].array.filter { !$0["is_locked"].bool }
        Records(media.filter { !inline.contains($0.id) }) { NativeMedia(item: $0) }
        Records(blocks) { block in
            let value = block["content"]
            let text = value["text"].string
            switch block["kind"].string {
            case "media":
                if let item = media.first(where: { $0.id == value["media_id"].string }) { NativeMedia(item: item) }
            case "heading": Text(text).font(.title2.bold())
            case "divider": Divider()
            case "quote": Text(text).italic().padding(.leading, 12).overlay(alignment: .leading) { Color.ovateo.frame(width: 3) }
            case "code": Text(text).font(.system(.body, design: .monospaced)).textSelection(.enabled)
            case "list":
                ForEach(Array(text.components(separatedBy: "\n").enumerated()), id: \.offset) { i, line in
                    Text((value["ordered"].bool ? "\(i + 1). " : "• ") + line)
                }
            default:
                if value["styles"].array.contains(where: { $0["type"].string == "spoiler" }) {
                    DisclosureGroup("Spoiler anzeigen") { Text(text) }
                } else if !text.isEmpty { Text(text).lineSpacing(4).textSelection(.enabled) }
            }
        }
    }
}

struct NativeMedia: View {
    let item: Record
    @Environment(Session.self) private var session
    @State private var image: UIImage?
    @State private var expanded = false
    @State private var error: String?
    @State private var player: AVPlayer?
    @State private var link: Record?
    @State private var playedSeconds = 0
    var body: some View {
        switch item["kind"].string {
        case "image":
            Group {
                if let image {
                    Button { expanded = true } label: {
                        Image(uiImage: image).resizable().scaledToFit().frame(maxWidth: .infinity).accessibilityLabel(item["alt_text"].string.nonempty ?? "Bild")
                    }.buttonStyle(.plain)
                    .fullScreenCover(isPresented: $expanded) {
                        NavigationStack {
                            ZoomImage(image: image).background(Color.black).ignoresSafeArea()
                                .toolbar {
                                    ToolbarItem(placement: .cancellationAction) { Button("Schliessen", systemImage: "xmark") { expanded = false } }
                                    ToolbarItem(placement: .primaryAction) { ShareLink(item: Image(uiImage: image), preview: SharePreview("Bild", image: Image(uiImage: image))) }
                                }
                        }
                    }
                } else if let error { Retry(error: error) { await load() } }
                else { ProgressView().frame(maxWidth: .infinity, minHeight: 110) }
            }.fullWidthMediaRow().task(id: item.id) { await load() }
        case "audio", "video":
            if let player {
                VideoPlayer(player: player).frame(minHeight: item["kind"].string == "audio" ? 105 : 225)
                    .onDisappear { player.pause(); Task { await save(player) } }
                    .task(id: item.id) {
                        while !Task.isCancelled {
                            do { try await Task.sleep(for: .seconds(1)) } catch { return }
                            if player.timeControlStatus == .playing { playedSeconds += 1 }
                            if playedSeconds >= 20 { await save(player) }
                        }
                    }
                Records(item["chapters"].array) { chapter in
                    Button(chapter.name) { player.seek(to: CMTime(value: Int64(chapter["starts_at_ms"].number), timescale: 1000)) }
                }
            } else {
                ActionButton(item["title"].string.nonempty ?? (item["kind"].string == "audio" ? "Audio anhören" : "Video abspielen"), system: "play.circle.fill") {
                    let access = try await session.api.record("/media/" + item.id.segment + "/link", .post)
                    guard let url = access.mediaURL else { throw APIError.unexpected }
                    link = access
                    let player = AVPlayer(url: url)
                    self.player = player
                    if item["progress_ms"].number > 0 { await player.seek(to: CMTime(value: Int64(item["progress_ms"].number), timescale: 1000)) }
                    player.play()
                }
            }
        default: FileButton(path: "/media/" + item.id.segment + "/link", title: item.name, media: true)
        }
    }
    private func load() async {
        do { image = try await session.api.image("/v1/images/" + item.id.segment + "/display"); error = nil }
        catch { if !Task.isCancelled { self.error = error.localizedDescription } }
    }
    private func save(_ player: AVPlayer) async {
        let elapsed = player.currentTime().seconds
        guard elapsed.isFinite, elapsed > 0, elapsed < 864000 else { return }
        // Vor- und Zurückspulen ändert nur den Lesestand, nie die abgespielten Sekunden.
        let duration = playedSeconds
        playedSeconds = 0
        _ = try? await session.api.record("/library/progress/" + item.id.segment, .put, ["position_ms": Int(elapsed * 1000)])
        if duration > 0, let token = link?["playback_token"].string.nonempty {
            _ = try? await session.api.record("/media/" + item.id.segment + "/playback", .post,
                                             ["playback_token": token, "seconds": duration])
        }
    }
}

private struct ZoomImage: UIViewRepresentable {
    let image: UIImage
    class Coordinator: NSObject, UIScrollViewDelegate {
        let picture = UIImageView()
        func viewForZooming(in scrollView: UIScrollView) -> UIView? { picture }
    }
    func makeCoordinator() -> Coordinator { Coordinator() }
    func makeUIView(context: Context) -> UIScrollView {
        let view = UIScrollView()
        view.maximumZoomScale = 5
        view.delegate = context.coordinator
        let picture = context.coordinator.picture
        picture.image = image
        picture.contentMode = .scaleAspectFit
        picture.frame = view.bounds
        picture.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(picture)
        return view
    }
    func updateUIView(_ uiView: UIScrollView, context: Context) {}
}

extension Record {
    var mediaURL: URL? {
        let path = self["url"].string
        guard !path.isEmpty, let url = path.hasPrefix("/") ? Routes.url(path) : URL(string: path), Routes.secure(url) else { return nil }
        return url
    }
}

struct SharedFile: Identifiable {
    let id = UUID()
    let url: URL
    init(_ data: Data, name: String) throws {
        let folder = FileManager.default.temporaryDirectory.appending(path: id.uuidString, directoryHint: .isDirectory)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.protectionKey: FileProtectionType.complete])
        let filename = (name as NSString).lastPathComponent
        guard !["", ".", "..", "/"].contains(filename) else { throw APIError.rejected }
        url = folder.appending(path: filename)
        try data.write(to: url, options: [.atomic, .completeFileProtection])
    }
}
struct FileShare: UIViewControllerRepresentable {
    let file: SharedFile
    func makeUIViewController(context: Context) -> UIActivityViewController {
        let controller = UIActivityViewController(activityItems: [file.url], applicationActivities: nil)
        controller.completionWithItemsHandler = { _, _, _, _ in try? FileManager.default.removeItem(at: file.url.deletingLastPathComponent()) }
        return controller
    }
    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}

struct FileButton: View {
    let path: String
    let title: String
    var media = false
    var linked = false
    @State private var file: SharedFile?
    @Environment(Session.self) private var session
    var body: some View {
        ActionButton(title.nonempty ?? "Datei sichern", system: "arrow.down.circle") {
            let data: Data
            if media || linked {
                var info = try await session.api.record(path, linked ? .get : .post)
                for _ in 0..<12 where info["preparing"].bool {
                    try await Task.sleep(for: .seconds(2))
                    info = try await session.api.record(path, .post)
                }
                guard let url = info.mediaURL else { throw APIError.unexpected }
                let result = try await URLSession(configuration: .ephemeral).data(from: url)
                guard let http = result.1 as? HTTPURLResponse, http.statusCode == 200 else { throw APIError.unexpected }
                data = result.0
            } else { data = try await session.api.data("/v1" + path) }
            file = try SharedFile(data, name: title.nonempty ?? "Ovateo")
        }.sheet(item: $file) { FileShare(file: $0) }
    }
}

struct CommentsSection: View {
    let postID: String
    @Environment(Session.self) private var session
    @State private var comments = MemberResource()
    @State private var draft = ""
    @State private var name = ""
    @State private var reply: Record?
    private var path: String { "/posts/" + postID.segment + "/comments" }
    var body: some View {
        Section("Kommentare") {
            if let error = comments.problem { Retry(error: error) { await load() } }
            if let data = comments.value, data["viewer"]["may_write"].bool {
                if let reply { Button("Antwort an " + reply["author"].name + " abbrechen") { self.reply = nil } }
                if data["viewer"]["needs_name"].bool { TextField("Anzeigename", text: $name) }
                TextField("Dein Kommentar", text: $draft, axis: .vertical).lineLimit(1...8)
                ActionButton("Kommentieren", system: "paperplane") {
                    var body: [String: Any] = ["body": draft]
                    if let reply { body["parent_id"] = reply["parent_id"].string.nonempty ?? reply.id }
                    if !name.isEmpty { body["author_name"] = name }
                    _ = try await session.api.record(path, .post, body)
                    draft = ""; reply = nil; await load()
                }.disabled(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || draft.count > 2000)
            }
            Records(comments.rows) { comment in
                VStack(alignment: .leading, spacing: 8) {
                    Text(comment["author"].name).font(.subheadline.bold())
                    Text(comment["body"].string).textSelection(.enabled)
                    Records(comment["media"].array) { NativeMedia(item: $0) }
                    HStack {
                        DateLabel(value: comment["created_at"].string)
                        Spacer()
                        if comments.value?["viewer"]["may_write"].bool == true {
                            Button("Antworten") { reply = comment }
                        }
                        Menu {
                            ForEach(["❤️","👍","😂","😮","😢","🔥","👏","🎉","🙏"], id: \.self) { emoji in
                                let mine = comment["reactions"].array.contains { $0["emoji"].string == emoji && $0["mine"].bool }
                                Button(emoji + (mine ? " entfernen" : "")) {
                                    Task {
                                        let route = "/comments/" + comment.id.segment + "/reaction"
                                        do {
                                            _ = try await session.api.record(mine ? Routes.query(route, [("emoji", emoji)]) : route,
                                                                             mine ? .delete : .put, mine ? nil : ["emoji": emoji])
                                            await load()
                                        } catch { comments.problem = error.localizedDescription }
                                    }
                                }
                            }
                        } label: { Label(String(comment["reactions"].array.reduce(0) { $0 + $1["count"].number }), systemImage: "heart") }
                    }.font(.caption)
                    if comment["mine"].bool {
                        ActionButton("Löschen", confirm: "Diesen Kommentar löschen?", destructive: true) {
                            _ = try await session.api.record("/comments/" + comment.id.segment, .delete); await load()
                        }.font(.caption)
                    } else { NavigationLink("Melden") { ReportView(type: "comment", id: comment.id) }.font(.caption) }
                }.buttonStyle(.borderless).padding(.leading, comment["parent_id"].exists ? 18 : 0)
            }
            if comments.cursor != nil { Button("Weitere Kommentare") { Task { await comments.fetch(path, session.api, more: true) } } }
        }.task(id: postID) { await load() }
    }
    private func load() async { await comments.fetch(path, session.api) }
}

struct ReportView: View {
    let type: String
    let id: String
    @Environment(Session.self) private var session
    @State private var category = "other"
    @State private var note = ""
    @State private var done = false
    var body: some View {
        List {
            if done { Label("Meldung eingegangen", systemImage: "checkmark.circle.fill") }
            else {
                Picker("Grund", selection: $category) {
                    Text("Belästigung").tag("harassment"); Text("Betrug").tag("fraud")
                    Text("Jugendschutz").tag("minor_safety"); Text("Spam").tag("spam")
                    Text("Rechtswidriger Inhalt").tag("illegal"); Text("Nicht jugendfrei").tag("adult")
                    Text("Sonstiges").tag("other")
                }
                TextField("Beschreibung", text: $note, axis: .vertical).lineLimit(3...10)
                ActionButton("Meldung senden", confirm: "Meldung an Ovateo übermitteln?") {
                    var fields: [String: Any] = ["target_type": type, "target_id": id, "category": category]
                    if !note.isEmpty { fields["description"] = note }
                    _ = try await session.api.record("/reports", .post, fields)
                    done = true
                }.disabled(id.isEmpty)
            }
        }.navigationTitle("Melden")
    }
}
