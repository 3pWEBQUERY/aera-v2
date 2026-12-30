import SwiftUI
import AVKit

#if os(iOS)
struct ArticleView: View {
    let handle: String
    let slug: String
    let focusComments: Bool
    var allowDiscussion = true
    @Environment(Session.self) private var session
    @State private var thread = Discussion()
    @State private var showCheckout = false
    @State private var row: Record?
    @State private var post: Post?
    @State private var issue: String?
    private var commentsVisible: Bool { post?.hasAccess == true && allowDiscussion && post?.commentsEnabled == true }

    var body: some View {
        @Bindable var thread = thread
        ScrollViewReader { reader in
            List {
                if let issue { Retry(error: issue) { await load() } }
                else if let post, let row {
                    if !post.hasAccess { locked(post, row) }
                    else {
                        if !focusComments { article(post, row) }
                        if commentsVisible {
                            CommentThread(thread: thread, post: post)
                        } else if focusComments {
                            ContentUnavailableView("Kommentare deaktiviert", systemImage: "bubble.left")
                        }
                    }
                } else { ProgressView().frame(maxWidth: .infinity).listRowSeparator(.hidden) }
            }
            .listStyle(.plain)
            .scrollDismissesKeyboard(.interactively)
            .safeAreaInset(edge: .bottom, spacing: 0) {
                if commentsVisible, thread.canWrite, issue == nil {
                    CommentComposer(thread: thread)
                }
            }
            .onChange(of: thread.scrollTo) { _, id in
                guard let id else { return }
                withAnimation { reader.scrollTo(id, anchor: .center) }
                thread.scrollTo = nil
            }
            .refreshable { await load() }
        }
        .toolbar {
            if let post {
                ToolbarItem(placement: .topBarTrailing) {
                    Menu {
                        if let url = Routes.url("/c/" + handle + "/beitrag/" + slug) {
                            ShareLink(item: url) { Label("Beitrag teilen", systemImage: "square.and.arrow.up") }
                        }
                        NavigationLink { ReportView(type: "post", id: post.id) } label: {
                            Label("Beitrag melden", systemImage: "flag")
                        }
                    } label: { Label("Mehr", systemImage: "ellipsis") }
                }
            }
        }
        .navigationDestination(isPresented: $showCheckout) {
            if let row, let selection = PostCheckout(row: row) {
                CheckoutView(creatorID: selection.creatorID, kind: selection.kind,
                             item: selection.item, price: selection.price)
            }
        }
        .problem($thread.issue)
        .task(id: handle + "/" + slug) { await load() }
    }

    private func load() async {
        guard !thread.sending else { return }
        issue = nil
        do {
            let path = Routes.query("/creators/" + handle.segment + "/posts", [("slug", slug)])
            let result = try await session.api.record(path)
            guard let entry = result.items.first(where: { $0["slug"].string == slug }) else { throw APIError.service(404, nil) }
            let data = try entry.decode(Post.self)
            try Task.checkCancellation()
            row = entry
            post = data
            if allowDiscussion && data.hasAccess && data.commentsEnabled == true {
                await thread.load(data.id, count: data.commentCount, api: session.api)
            }
        } catch { if !Task.isCancelled { issue = error.localizedDescription } }
    }

    @ViewBuilder private func locked(_ post: Post, _ row: Record) -> some View {
        if let lock = post.locked, let preview = lock.preview {
            LockedPicture(photo: preview, lock: lock).fullWidthMediaRow()
        }
        VStack(alignment: .leading, spacing: 12) {
            Label("Geschützter Beitrag", systemImage: "lock.fill")
                .font(.subheadline.weight(.semibold)).foregroundStyle(Color.ovateo)
            if let sponsor = post.sponsorName { Text("Anzeige · \(sponsor)").font(.subheadline.bold()) }
            Text(post.title).font(.title.bold())
            if let excerpt = post.excerpt?.nonempty { Text(excerpt) }
            if let message = post.locked?.message?.nonempty { Text(message).foregroundStyle(.secondary) }
            if let opens = row["locked"]["opens"]["at"].date.nonempty {
                Label("Verfügbar ab " + opens, systemImage: "calendar").font(.subheadline)
            }
        }.padding(.vertical, 8).listRowSeparator(.hidden)
        if let selection = PostCheckout(row: row) {
            Button { showCheckout = true } label: {
                HStack(spacing: 8) {
                    Image(systemName: selection.kind == "tier" ? "star.circle.fill" : "lock.open.fill")
                    Text(post.locked?.action ?? "Freischalten")
                    Spacer(minLength: 0)
                    Text(post.locked?.cheapestOffer?.price?.label ?? selection.price.priceLabel)
                }
                .font(.subheadline.bold()).padding(.horizontal, 16).padding(.vertical, 13)
                .frame(maxWidth: .infinity, minHeight: 50)
                .foregroundStyle(Color(uiColor: .systemBackground))
                .background(Color.primary, in: RoundedRectangle(cornerRadius: 16))
            }
            .buttonStyle(.plain).accessibilityIdentifier("post-offer").listRowSeparator(.hidden)
        } else if let price = post.locked?.cheapestOffer?.price {
            Text(price.label).font(.headline).listRowSeparator(.hidden)
        }
        NavigationLink {
            CreatorView(original: Creator(id: row["creator_id"].string, handle: handle, name: handle),
                        initialSection: post.locked?.cheapestOffer?.kind == "follow" ? "Beiträge" : "Angebote")
        } label: {
            Label(post.locked?.cheapestOffer?.kind == "follow" ? "Zum Creator" : "Angebote ansehen",
                  systemImage: "person.crop.circle.badge.plus")
        }
    }

    @ViewBuilder private func article(_ post: Post, _ row: Record) -> some View {
        VStack(alignment: .leading, spacing: 9) {
            if let sponsor = post.sponsorName { Text("Anzeige · \(sponsor)").font(.subheadline.bold()) }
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

#endif

/// The public post carries the selected price under locked.cheapest_offer.
struct PostCheckout {
    let creatorID: String
    let kind: String
    let item: Record
    let price: Record

    init?(row: Record) {
        let offer = row["locked"]["cheapest_offer"]
        creatorID = row["creator_id"].string
        price = offer["price"]
        guard !row["has_access"].bool, !creatorID.isEmpty, !price.money.isEmpty else { return nil }
        switch offer["kind"].string {
        case "purchase" where row["offer"]["state"].string == "open" && !row.id.isEmpty:
            kind = "post"
            item = row
        case "tier" where !offer["tier_id"].string.isEmpty && !price.id.isEmpty:
            kind = "tier"
            item = Record(["id": offer["tier_id"].string, "title": "Mitgliedschaft"])
        default: return nil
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
        #if os(macOS)
        let blocks = ArticleContent.visibleBlocks(data)
        #else
        let blocks = data["blocks"].array.filter { !$0["is_locked"].bool }
        #endif
        let inline = Set(blocks.map { $0["content"]["media_id"].string })
        let media = data["media"].array.filter { !$0["is_locked"].bool }
        Records(media.filter { !inline.contains($0.id) }) { NativeMedia(item: $0) }
        Records(blocks) { block in
            let value = block["content"]
            let text = value["text"].string
            switch block["kind"].string {
            case "media":
                if let item = media.first(where: { $0.id == value["media_id"].string }) { NativeMedia(item: item) }
            #if os(macOS)
            case "heading", "paragraph", "quote", "list":
                StyledBlock(kind: block["kind"].string, content: value)
            #else
            case "heading": Text(text).font(.title2.bold())
            case "quote": Text(text).italic().padding(.leading, 12).overlay(alignment: .leading) { Color.ovateo.frame(width: 3) }
            case "list":
                ForEach(Array(text.components(separatedBy: "\n").enumerated()), id: \.offset) { i, line in
                    Text((value["ordered"].bool ? "\(i + 1). " : "• ") + line)
                }
            #endif
            case "divider": Divider()
            case "code": Text(text).font(.system(.body, design: .monospaced)).textSelection(.enabled)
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
                #if os(macOS)
                DesktopPlayback(player: player, item: item, link: $link)
                #else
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
                #endif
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

#if os(iOS)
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

#endif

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
#if os(iOS)
struct FileShare: UIViewControllerRepresentable {
    let file: SharedFile
    func makeUIViewController(context: Context) -> UIActivityViewController {
        let controller = UIActivityViewController(activityItems: [file.url], applicationActivities: nil)
        controller.completionWithItemsHandler = { _, _, _, _ in try? FileManager.default.removeItem(at: file.url.deletingLastPathComponent()) }
        return controller
    }
    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}

#endif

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

struct ReportView: View {
    let type: String
    let id: String
    @Environment(Session.self) private var session
    @State private var category = "other"
    @State private var note = ""
    @State private var done = false
    #if os(macOS)
    @State private var contact = ""
    @State private var claim = RightsClaim()
    private var canSubmit: Bool {
        UUID(uuidString: id) != nil && note.utf16.count <= 3000 &&
        (category != "copyright" || claim.payload != nil) &&
        (session.member != nil || GuestPurchase.email(contact) != nil)
    }
    #endif
    var body: some View {
        List {
            if done { Label("Meldung eingegangen", systemImage: "checkmark.circle.fill") }
            else {
                #if os(macOS)
                if type == "message" { Text("Die Moderation sieht nur diese Nachricht samt Anhängen, sonst nichts aus eurem Gespräch.") }
                if session.member == nil { TextField("Deine E-Mail", text: $contact) }
                #endif
                Picker("Grund", selection: $category) {
                    Text("Belästigung").tag("harassment"); Text("Betrug").tag("fraud")
                    Text("Jugendschutz").tag("minor_safety"); Text("Spam").tag("spam")
                    Text("Rechtswidriger Inhalt").tag("illegal"); Text("Nicht jugendfrei").tag("adult")
                    #if os(macOS)
                    Text("Verletzt mein Urheberrecht").tag("copyright")
                    #endif
                    Text("Sonstiges").tag("other")
                }
                TextField("Beschreibung", text: $note, axis: .vertical).lineLimit(3...10)
                #if os(macOS)
                if category == "copyright" {
                    TextField("Wem gehört das Werk?", text: $claim.holder)
                    TextField("Welches Werk ist es?", text: $claim.work, axis: .vertical).lineLimit(2...8)
                    TextField("Adresse des Originals", text: $claim.original)
                    Toggle("Ich bin sicher, dass diese Nutzung nicht erlaubt ist, und darf für die Rechte an diesem Werk handeln.", isOn: $claim.confirmed)
                    TextField("Dein voller Name als Unterschrift", text: $claim.signature)
                }
                #endif
                ActionButton("Meldung senden", confirm: "Meldung an Ovateo übermitteln?") {
                    var fields: [String: Any] = ["target_type": type, "target_id": id, "category": category]
                    #if os(macOS)
                    guard canSubmit else { throw APIError.rejected }
                    if category == "copyright" { fields["copyright_claim"] = claim.payload }
                    if session.member == nil { fields["email"] = GuestPurchase.email(contact) }
                    #endif
                    if !note.isEmpty { fields["description"] = note }
                    _ = try await session.api.record("/reports", .post, fields)
                    done = true
                }.disabled(id.isEmpty)
                #if os(macOS)
                .disabled(!canSubmit)
                #endif
            }
        }.navigationTitle("Melden")
    }
}
