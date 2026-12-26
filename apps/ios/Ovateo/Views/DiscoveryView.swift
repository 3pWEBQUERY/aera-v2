import SwiftUI

struct DiscoveryView: View {
    @Environment(Session.self) private var session
    @State private var results = Paged<Creator>()
    @State private var search = ""
    @State private var topic: Topic?

    private var path: String {
        Routes.query("/creators", [("limit", "24"), ("query", String(search.trimmingCharacters(in: .whitespacesAndNewlines).prefix(100))), ("types", topic?.rawValue)])
    }
    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 16) {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        Chip(title: "Alle", selected: topic == nil) { topic = nil }
                        ForEach(Topic.allCases, id: \.self) { type in
                            if topic == type || results.types.map(type.matches) != false {
                                Chip(title: type.label, selected: topic == type) { topic = type == topic ? nil : type }
                            }
                        }
                    }
                }
                if results.loaded && results.items.isEmpty {
                    EmptyPanel(icon: "magnifyingglass", title: "Keine Treffer", detail: "Ändere den Suchbegriff oder wähle ein anderes Thema.")
                }
                ForEach(results.items) { creator in CreatorCard(creator: creator) }
                PageEnd(page: results, path: path)
            }.padding(16).frame(maxWidth: 710).frame(maxWidth: .infinity)
        }
        .canvas().navigationTitle("Entdecken")
        .searchable(text: $search, placement: .navigationBarDrawer(displayMode: .always), prompt: "Creator suchen")
        .autocorrectionDisabled()
        .task(id: path + String(session.revision)) {
            await results.fetch(session.api, path: path, debounce: !search.isEmpty)
        }
        .refreshable { await results.fetch(session.api, path: path) }
    }
}

struct CreatorCard: View {
    let creator: Creator
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            NavigationLink(value: creator) {
                VStack(alignment: .leading, spacing: 0) {
                    CreatorBanner(creator: creator, height: 128)
                    VStack(alignment: .leading, spacing: 7) {
                        Text(creator.name).font(.title3.bold()).lineLimit(2)
                        if let bio = creator.bio, !bio.isEmpty {
                            Text(bio).font(.subheadline).lineLimit(3).foregroundStyle(.secondary)
                        }
                    }.padding(.horizontal, 16).padding(.top, 10)
                }.multilineTextAlignment(.leading)
            }.buttonStyle(.plain)
            HStack {
                NavigationLink(value: creator) {
                    Text("@\(creator.handle)").font(.subheadline).lineLimit(1)
                }.foregroundStyle(.secondary)
                Spacer()
                FollowButton(creator: creator)
            }.padding(.horizontal, 16).padding(.vertical, 12)
        }.panel()
    }
}

struct CreatorBanner: View {
    let creator: Creator
    let height: CGFloat
    var body: some View {
        ZStack(alignment: .bottomLeading) {
            ZStack {
                if let photo = creator.cover ?? creator.avatar { Picture(photo: photo) }
                else {
                    LinearGradient(colors: [.indigo.opacity(0.86), .teal.opacity(0.6)], startPoint: .topLeading, endPoint: .bottomTrailing)
                    Wordmark(size: 25).foregroundStyle(.white.opacity(0.85))
                }
            }.frame(height: height).clipped().padding(.bottom, 26)
            Avatar(creator: creator, size: 68)
                .background(Color(uiColor: .secondarySystemGroupedBackground), in: Circle())
                .overlay(Circle().stroke(Color(uiColor: .secondarySystemGroupedBackground), lineWidth: 4))
                .padding(.leading, 18)
            if creator.isMember {
                Text(creator.membership ?? "Mitglied").font(.caption.bold())
                    .padding(.horizontal, 12).padding(.vertical, 7).background(.regularMaterial, in: Capsule())
                    .frame(maxWidth: .infinity, alignment: .trailing).padding(.trailing, 12).padding(.bottom, 36)
            }
        }
    }
}

struct CreatorView: View {
    let original: Creator
    @Environment(Session.self) private var session
    @Environment(Community.self) private var community
    @State private var details: CreatorPage?
    @State private var posts = Paged<Post>()
    @State private var error: String?
    private var creator: Creator { details?.creator ?? original }
    private var path: String { "/creators/" + original.handle + "/posts?limit=10" }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 16) {
                VStack(alignment: .leading, spacing: 0) {
                    CreatorBanner(creator: creator, height: 182)
                    VStack(alignment: .leading, spacing: 12) {
                        Text(creator.name).font(.title.bold())
                        if let bio = creator.bio, !bio.isEmpty { Text(bio).font(.subheadline) }
                        HStack {
                            FollowButton(creator: creator)
                            if details?.messagesEnabled == true {
                                Button("Nachricht", systemImage: "envelope") {
                                    session.open("/nachricht/" + creator.handle, "Nachricht")
                                }.buttonStyle(.bordered).buttonBorderShape(.capsule).labelStyle(.iconOnly)
                            }
                            Spacer()
                            if let url = Routes.url(creator.site) { ShareLink(item: url).labelStyle(.iconOnly) }
                        }
                        if community.following(creator) {
                            Toggle("Updates per E-Mail", isOn: Binding(
                                get: { community.email(creator) },
                                set: { enabled in
                                    Task { await community.follow(creator, active: true, email: enabled) }
                                }
                            )).font(.subheadline).disabled(community.pending.contains(creator.id))
                        }
                        Divider()
                        Button { session.open(creator.site, creator.name) } label: {
                            HStack {
                                Label("Seite & Angebote", systemImage: "rectangle.grid.2x2")
                                Spacer()
                                Image(systemName: "chevron.right")
                            }.frame(minHeight: 36)
                        }
                        if details?.forumEnabled == true || details?.chatEnabled == true {
                            HStack(spacing: 22) {
                                if details?.forumEnabled == true {
                                    Button("Forum", systemImage: "bubble.left.and.bubble.right") {
                                        session.open(creator.site + "/forum", "Forum")
                                    }
                                }
                                if details?.chatEnabled == true {
                                    Button("Chat", systemImage: "message") { session.open(creator.site + "/chat", "Chat") }
                                }
                            }.padding(.vertical, 6)
                        }
                    }.padding(16)
                }.panel()
                if let error { Retry(error: error) { await load() } }
                if !posts.items.isEmpty { Text("Beiträge").font(.title2.bold()) }
                ForEach(posts.items) { post in PostCard(creator: creator, post: post, showCreator: false) }
                PageEnd(page: posts, path: path)
            }.padding(16).frame(maxWidth: 710).frame(maxWidth: .infinity)
        }.canvas()
        .navigationTitle("@" + creator.handle).navigationBarTitleDisplayMode(.inline)
        .task(id: "\(session.revision)-\(community.feedRevision)") { await load() }
        .refreshable { await load() }
    }
    private func load() async {
        error = nil
        async let result: Void = posts.fetch(session.api, path: path)
        do { details = try await session.api.get("/creators/" + original.handle) }
        catch { if !Task.isCancelled { self.error = error.localizedDescription } }
        await result
    }
}
