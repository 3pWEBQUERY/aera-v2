import SwiftUI

struct ForumView: View {
    let handle: String
    let path: [String]
    var focusMessage: String?
    var wikiRevision: String?
    var source: URL?
    var profile: CreatorProfile?
    @Environment(Session.self) private var session
    @State private var sections = MemberResource()
    @State private var publisher: CreatorProfile?

    private var chat: Bool { path.first == "chat" }
    private var base: String { "/creators/" + handle.segment + "/forums" }
    private var listing: String { base + (chat ? "?kind=chat" : "") }
    private var slug: String { path.dropFirst().first ?? "" }
    private var thread: String { path.dropFirst(2).first ?? "" }

    var body: some View {
        if thread == "wiki" {
            ForumWiki(base: base, slug: slug, action: path.dropFirst(3).first, requested: wikiRevision)
        } else if !thread.isEmpty && thread != "neu" {
            ForumThread(base: base, section: slug, slug: thread, source: source)
        } else {
            Group {
                if let issue = sections.problem {
                    Retry(error: issue, action: reload)
                } else if let page = sections.value {
                    let viewer = page["viewer"]
                    if chat {
                        channels(viewer)
                    } else if !slug.isEmpty && !sections.rows.contains(where: { $0["slug"].string == slug }) {
                        ContentUnavailableView("Bereich nicht verfügbar", systemImage: "bubble.left")
                    } else if thread == "neu", let forum = sections.rows.first(where: { $0["slug"].string == slug }),
                        forum["can_read"].bool, forum["can_thread"].bool
                    {
                        MacTopicComposer(forum: forum, creator: viewer["role"].string == "creator", changed: reload)
                    } else {
                        ForumBoard(
                            handle: handle, initial: slug, profile: profile ?? publisher,
                            forums: sections.rows, viewer: viewer, refresh: reload, source: source
                        )
                        .id(listing + "/" + slug + (source?.absoluteString ?? ""))
                    }
                } else {
                    ProgressView()
                }
            }
            .task(id: listing) { await reload() }
            .task(id: handle) {
                guard !chat, profile == nil else { return }
                publisher = nil
                if let data = try? await session.api.record("/creators/" + handle.segment), !Task.isCancelled {
                    publisher = try? CreatorProfile.read(data, fallback: nil)
                }
            }
        }
    }

    private func reload() async { await sections.fetch(listing, session.api) }

    @ViewBuilder private func channels(_ viewer: Record) -> some View {
        let rows = sections.rows.filter { $0["kind"].string == "chat" }
        if slug.isEmpty {
            List {
                ForumBanNote(viewer: viewer)
                if ["creator", "moderator"].contains(viewer["role"].string) {
                    NavigationLink("Moderation") { CommunityDesk(communityHandle: handle) }
                }
                Records(rows, empty: "Keine Community-Bereiche") { forum in
                    if forum["can_read"].bool {
                        NavigationLink {
                            MacChannel(forum: forum, handle: handle, viewer: viewer)
                        } label: {
                            MemberRow(
                                title: forum.name, subtitle: forum["description"].string,
                                detail: forum["unread"].number > 0 ? "Ungelesen" : "",
                                icon: "bubble.left.and.bubble.right")
                        }
                    } else {
                        ForumAccess(
                            handle: handle, offer: forum["offers"]["read"], title: LocalizedStringKey(forum.name))
                    }
                }
            }.navigationTitle("Chat")
        } else if let forum = rows.first(where: { $0["slug"].string == slug }) {
            if forum["can_read"].bool {
                MacChannel(forum: forum, handle: handle, viewer: viewer, focus: focusMessage).id(forum.id)
            } else {
                ForumAccess(handle: handle, offer: forum["offers"]["read"])
            }
        } else {
            ContentUnavailableView("Bereich nicht verfügbar", systemImage: "bubble.left")
        }
    }
}

struct ForumWiki: View {
    let base, slug: String
    var action: String?
    var requested: String?
    @Environment(Session.self) private var session
    @State private var page = MemberResource()
    private var path: String { base + "/" + slug.segment + "/wiki" }

    var body: some View {
        Group {
            if let problem = page.problem {
                Retry(error: problem) { await page.fetch(path, session.api) }
            } else if let data = page.value {
                wiki(data)
            } else {
                ProgressView()
            }
        }.navigationTitle("Wiki").task(id: path) { await page.fetch(path, session.api) }
    }

    @ViewBuilder private func wiki(_ data: Record) -> some View {
        if action == "verlauf" || action == "bearbeiten" {
            if ["creator", "moderator"].contains(data["viewer"]["role"].string), let id = data["forum"].id.nonempty {
                WikiDesk(endpoint: "/forums/" + id.segment, action: action, requested: requested)
            } else if session.member == nil {
                Button("Anmelden") { session.signInPage = .email }
            } else {
                ContentUnavailableView("Keine Berechtigung", systemImage: "lock")
            }
        } else {
            List { WikiContent(response: data) }.refreshable { await page.fetch(path, session.api) }
        }
    }
}

struct ForumSelection {
    let forums: [Record]
    func resolve(_ slug: String) -> Record? {
        if !slug.isEmpty { return forums.first { $0["slug"].string == slug } }
        return forums.first { $0["can_read"].bool } ?? forums.first
    }

    static func search(base: String, query: String, saved: Bool, section: String?) -> String {
        Routes.query(
            String(base.dropLast("/forums".count)) + "/threads",
            [
                ("forum_id", section), ("query", String(query.trimmedMarketText.prefix(120))),
                ("saved", saved ? "true" : nil),
            ])
    }
}

struct ForumBoard: View {
    let handle, initial: String
    let profile: CreatorProfile?
    let forums: [Record]
    let viewer: Record
    let refresh: () async -> Void
    @Environment(Session.self) private var session
    @State private var selected: String?
    @State private var query = ""
    @State private var saved = false
    @State private var filters = ForumFilter()
    @State private var allSections = true
    @State private var alerts = false
    @State private var revision = 0
    @State private var initialCursor: String?

    init(
        handle: String, initial: String, profile: CreatorProfile?, forums: [Record], viewer: Record,
        refresh: @escaping () async -> Void, source: URL? = nil
    ) {
        self.handle = handle
        self.initial = initial
        self.profile = profile
        self.forums = forums
        self.viewer = viewer
        self.refresh = refresh
        let forum = forums.first { $0["slug"].string == initial } ?? Record()
        let state = ForumLinkSelection(source: source, forum: forum, signedIn: viewer["user_id"].exists)
        _query = State(initialValue: state.search)
        _saved = State(initialValue: state.saved)
        _filters = State(initialValue: state.filters)
        _initialCursor = State(initialValue: state.cursor)
        _allSections = State(initialValue: initial.isEmpty)
        _selected = State(initialValue: initial.nonempty)
    }
    private var signature: [String] {
        [selected ?? "", query, String(saved), String(allSections), filters.order, filters.period, filters.flair]
    }

    private var base: String { "/creators/" + handle.segment + "/forums" }
    private var current: Record? { ForumSelection(forums: forums).resolve(selected ?? initial) }
    private var moderator: Bool { ["creator", "moderator"].contains(viewer["role"].string) }
    private var searching: Bool { !query.trimmedMarketText.isEmpty || saved }
    @Environment(\.colorScheme) private var scheme
    private var accent: Color { (profile?.accent ?? .ovateo).creatorInk(in: scheme) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                header
                ForumBanNote(viewer: viewer)
                if !forums.isEmpty {
                    searchBar
                    if forums.count > 1 { sections }
                    if let forum = current {
                        if !searching || !allSections {
                            sectionHeader(forum)
                        }
                        if !forum["can_read"].bool && (!searching || !allSections) {
                            ForumAccess(handle: handle, offer: forum["offers"]["read"])
                        } else if !forum["can_thread"].bool && forum["offers"]["thread"].exists && !searching {
                            ForumAccess(handle: handle, offer: forum["offers"]["thread"], title: "Thema erstellen")
                        }
                        if (searching && allSections) || forum["can_read"].bool
                            || (!searching && forum["titles_public"].bool)
                        {
                            if initialCursor != nil { Button("Zur ersten Seite") { initialCursor = nil } }
                            topics(forum)
                        }
                    } else {
                        ContentUnavailableView("Bereich nicht verfügbar", systemImage: "bubble.left")
                    }
                } else {
                    ContentUnavailableView("Keine Community-Bereiche", systemImage: "bubble.left.and.bubble.right")
                }
            }
            .frame(maxWidth: 1020, alignment: .leading).padding(24).frame(maxWidth: .infinity)
        }
        .background(Color(nsColor: .windowBackgroundColor))
        .navigationTitle("Forum")
        .onChange(of: signature) { _, _ in initialCursor = nil }
        .refreshable {
            await refresh()
            revision += 1
        }
        .onAppear {
            if selected == nil && !initial.isEmpty {
                allSections = false
                selected = initial
            }
        }
    }

    private var header: some View {
        HStack(spacing: 15) {
            if let creator = profile?.creator {
                Avatar(creator: creator, size: 62).overlay(Circle().stroke(.white.opacity(0.8), lineWidth: 2))
            }
            VStack(alignment: .leading, spacing: 5) {
                Label("Forum", systemImage: "bubble.left.and.bubble.right.fill")
                    .font(.headline).foregroundStyle(.white.opacity(0.86))
                Text(profile?.creator.name ?? "@" + handle)
                    .font(.system(size: 27, weight: .bold)).tracking(-0.5)
                    .lineLimit(2).minimumScaleFactor(0.8).accessibilityAddTraits(.isHeader)
            }
            Spacer(minLength: 0)
        }
        .foregroundStyle(.white).padding(24).frame(minHeight: 140)
        .background {
            ZStack {
                profile?.accent ?? .ovateo
                if let cover = current?.offerPhoto ?? profile?.creator.cover {
                    Picture(photo: cover)
                }
                LinearGradient(
                    colors: [.black.opacity(0.77), .black.opacity(0.57), .black.opacity(0.09)],
                    startPoint: .leading, endPoint: .trailing)
            }.accessibilityHidden(true)
        }
        .clipShape(.rect(cornerRadius: 19))
    }

    private var searchBar: some View {
        HStack(spacing: 10) {
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
                TextField("In Themen und Antworten suchen", text: $query).textFieldStyle(.plain)
                    .accessibilityIdentifier("forum-search")
                if !query.isEmpty {
                    Button {
                        query = ""
                    } label: {
                        Image(systemName: "xmark.circle.fill")
                    }
                    .buttonStyle(.plain).foregroundStyle(.secondary).accessibilityLabel("Suche löschen")
                }
            }
            .padding(.horizontal, 13).frame(minHeight: 38)
            .background(Color(nsColor: .textBackgroundColor), in: .rect(cornerRadius: 11))
            .overlay(RoundedRectangle(cornerRadius: 11).strokeBorder(.primary.opacity(0.1)).allowsHitTesting(false))
            if session.member != nil {
                Toggle(isOn: $saved) {
                    Label("Lesezeichen", systemImage: saved ? "bookmark.fill" : "bookmark")
                }
                .toggleStyle(.button).controlSize(.large).help("Nur gespeicherte Themen")
            }
            if moderator {
                NavigationLink {
                    CommunityDesk(communityHandle: handle)
                } label: {
                    Label("Moderation", systemImage: "shield").labelStyle(.iconOnly)
                }.buttonStyle(.bordered).controlSize(.large).help("Moderation")
            }
        }
    }

    private var sections: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                if searching {
                    Button("Alle Bereiche") { allSections = true }.buttonStyle(.bordered).tint(
                        allSections ? accent : nil)
                }
                ForEach(forums, id: \.id) { row in
                    let active = current?.id == row.id && (!searching || !allSections)
                    Button {
                        selected = row["slug"].string
                        allSections = false
                        filters = ForumFilter()
                        alerts = false
                    } label: {
                        HStack(spacing: 7) {
                            if !row["can_read"].bool { Image(systemName: "lock.fill") }
                            Text(row.name).fontWeight(active ? .semibold : .regular)
                            Text(row["thread_count"].number, format: .number).font(.caption.monospacedDigit())
                        }
                        .padding(.horizontal, 13).padding(.vertical, 9)
                        .foregroundStyle(active ? Color(nsColor: .textBackgroundColor) : .primary)
                        .background(active ? Color.primary : Color.secondary.opacity(0.10), in: Capsule())
                        .contentShape(Capsule())
                    }.buttonStyle(.plain).accessibilityAddTraits(active ? .isSelected : [])
                }
            }.padding(.vertical, 2)
        }
    }

    private func sectionHeader(_ forum: Record) -> some View {
        VStack(alignment: .leading, spacing: 13) {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 5) {
                    HStack(alignment: .firstTextBaseline, spacing: 9) {
                        Text(forum.name).font(.title2.bold()).accessibilityAddTraits(.isHeader)
                        Text(forum["thread_count"].number, format: .number).font(.callout.monospacedDigit())
                            .foregroundStyle(.secondary)
                    }
                    if let info = forum["description"].string.nonempty {
                        Text(info).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                    }
                }
                Spacer()
                if forum["can_read"].bool && forum["can_thread"].bool {
                    NavigationLink {
                        MacTopicComposer(forum: forum, creator: viewer["role"].string == "creator") {
                            await refresh()
                            revision += 1
                        }
                    } label: {
                        Label("Thema erstellen", systemImage: "square.and.pencil")
                    }
                    .buttonStyle(.borderedProminent).controlSize(.large)
                }
            }
            if forum["can_read"].bool {
                HStack(spacing: 10) {
                    if !searching { ForumFiltering(forum: forum, filters: $filters) }
                    Spacer()
                    if forum["has_wiki"].bool || moderator {
                        NavigationLink {
                            ForumWiki(base: base, slug: forum["slug"].string)
                        } label: {
                            Label("Wiki", systemImage: "book").labelStyle(.iconOnly)
                        }.help("Wiki")
                    }
                    if forum["show_ranking"].bool || moderator {
                        NavigationLink {
                            ForumRanking(forum: forum)
                        } label: {
                            Label("Rangliste", systemImage: "medal").labelStyle(.iconOnly)
                        }.help("Rangliste")
                    }
                    if session.member != nil {
                        Button("Benachrichtigungen", systemImage: "bell") { alerts.toggle() }
                            .labelStyle(.iconOnly).help("Benachrichtigungen")
                            .popover(isPresented: $alerts) { ForumAlerts(forum: forum).padding().id(forum.id) }
                    }
                }.buttonStyle(.bordered).controlSize(.regular)
                if let rules = forum["rules"].string.nonempty {
                    DisclosureGroup("Regeln") {
                        Text(rules).frame(maxWidth: .infinity, alignment: .leading).padding(.top, 6)
                    }
                    .font(.callout)
                }
            }
        }
    }

    private func topics(_ forum: Record) -> some View {
        let route =
            searching
            ? ForumSelection.search(base: base, query: query, saved: saved, section: allSections ? nil : forum.id)
            : filters.path(forum.id, base: base, query: "")
        return ForumFeed(
            route: route, base: base, section: forum["slug"].string, searching: searching,
            debounce: !query.trimmedMarketText.isEmpty, accent: accent, initialCursor: initialCursor
        )
        .id(route + "#" + String(revision) + "#" + (initialCursor ?? ""))
    }
}

private struct ForumFeed: View {
    let route, base, section: String
    let searching, debounce: Bool
    let accent: Color
    @Environment(Session.self) private var session
    let initialCursor: String?
    @State private var topics = MemberResource()
    private var endpoint: String { initialCursor.map { route.studioCursor($0) } ?? route }

    var body: some View {
        LazyVStack(spacing: 12) {
            if let issue = topics.problem { Retry(error: issue, action: load) }
            if topics.value == nil && topics.problem == nil {
                ProgressView().controlSize(.small).padding()
            } else if topics.value != nil && topics.rows.isEmpty {
                if searching {
                    ContentUnavailableView("Keine Treffer", systemImage: "magnifyingglass")
                } else {
                    ContentUnavailableView("Keine Themen", systemImage: "bubble.left")
                }
            }
            ForEach(topics.rows, id: \.topicID) { hit in
                let topic = hit["thread"].exists ? hit["thread"] : hit
                let slug = topic["forum"]["slug"].string.nonempty ?? section
                NavigationLink {
                    ForumThread(
                        base: base, section: slug, slug: topic["slug"].string,
                        source: hit["comment"].id.nonempty.flatMap { Routes.url("/forum?ast=" + $0.segment) })
                } label: {
                    ForumPreview(topic: topic, hit: hit["comment"], section: searching, accent: accent)
                }
                .buttonStyle(.plain)
            }
            if topics.cursor != nil {
                Button("Mehr laden") { Task { await topics.fetch(endpoint, session.api, more: true) } }.disabled(
                    topics.loading)
            }
        }.task(id: route) {
            if debounce { do { try await Task.sleep(for: .milliseconds(280)) } catch { return } }
            await load()
        }
    }

    private func load() async { await topics.fetch(endpoint, session.api) }
}

extension Record {
    fileprivate var topicID: String { self["thread"].exists ? self["thread"].id : id }
}

struct ForumByline: View {
    let topic: Record
    var body: some View {
        HStack(spacing: 9) {
            Picture(photo: try? topic["author"]["avatar"].decode(Photo.self), initials: topic["author"].name)
                .frame(width: 32, height: 32).clipShape(Circle()).accessibilityHidden(true)
            Text(topic["author"].name).fontWeight(.semibold).lineLimit(1)
            if let created = topic["created_at"].string.apiDate {
                Text(created, format: .dateTime.day().month(.abbreviated).year().hour().minute())
                    .font(.callout).foregroundStyle(.secondary)
            }
            Spacer(minLength: 0)
            if topic["pinned"].bool { Image(systemName: "pin.fill").help("Angeheftet") }
            if topic["saved"].bool { Image(systemName: "bookmark.fill").help("Gespeichert") }
            if topic["closed"].bool { Image(systemName: "lock.fill").help("Geschlossen") }
        }
    }
}

struct ForumPreview: View {
    let topic, hit: Record
    let section: Bool
    let accent: Color
    @State private var hovering = false

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            ForumByline(topic: topic)
            Text(topic.name).font(.system(size: 18, weight: .semibold))
                .fixedSize(horizontal: false, vertical: true).multilineTextAlignment(.leading)
            if let summary = hit["excerpt"].string.nonempty ?? topic["excerpt"].string.nonempty {
                Text(summary).lineSpacing(3).lineLimit(3).foregroundStyle(.secondary).multilineTextAlignment(.leading)
            }
            HStack(spacing: 15) {
                Label(String(topic["score"].number), systemImage: "arrow.up").help("Punkte")
                Label(String(topic["comment_count"].number), systemImage: "bubble.left").help("Antworten")
                if topic["answered"].bool {
                    Label("Beantwortet", systemImage: "checkmark.circle").foregroundStyle(.green)
                }
                if let label = topic["flair"].name.nonempty { Text(label).lineLimit(1).foregroundStyle(accent) }
                Spacer()
                if section { Text(topic["forum"].name).lineLimit(1) }
                Image(systemName: "chevron.right")
            }.font(.callout.weight(.medium)).foregroundStyle(.secondary)
        }
        .padding(19).frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(nsColor: .textBackgroundColor), in: .rect(cornerRadius: 15))
        .overlay(RoundedRectangle(cornerRadius: 15).strokeBorder(hovering ? accent : .primary.opacity(0.10)))
        .contentShape(.rect(cornerRadius: 15)).onHover { hovering = $0 }
    }
}
