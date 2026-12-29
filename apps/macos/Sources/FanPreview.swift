import SwiftUI

struct PreviewAudience: Equatable {
    var role = "visitor"
    var locale = "de"
    var parameters: [(String, String?)] {
        let tier = UUID(uuidString: role) != nil
        return [
            ("preview_as", tier ? "tier" : role == "follower" ? "follower" : "visitor"), ("tier_id", tier ? role : nil),
            ("locale", locale),
        ]
    }
    func path(_ base: String, _ extra: [(String, String?)] = []) -> String { Routes.query(base, parameters + extra) }
}

struct PostAppearance: Equatable {
    static let details = ["author", "date", "excerpt", "type", "price", "reactions", "comments", "tags"]
    var view = "grid", ratio = "auto", title = "below", frame = "auto", corners = "round", spacing = "normal",
        sort = "newest"
    var columns = 0, phone = 2, count = 24
    var showSearch = true, showCollections = true
    var visible = Set(details)
    init(_ data: Record = Record()) {
        guard data.exists else { return }
        view = data["view"].string.nonempty ?? view
        ratio = data["ratio"].string.nonempty ?? ratio
        title = data["title"].string.nonempty ?? title
        frame = data["frame"].string.nonempty ?? frame
        corners = data["corners"].string.nonempty ?? corners
        spacing = data["spacing"].string.nonempty ?? spacing
        sort = data["sort"].string.nonempty ?? sort
        columns = data["columns"].number
        phone = data["phone_columns"].number == 1 ? 1 : 2
        if [6, 12, 24, 48].contains(data["per_page"].number) { count = data["per_page"].number }
        if data["details"].exists { visible = Set(data["details"].array.map(\.string)) }
        if data["show_search"].exists { showSearch = data["show_search"].bool }
        if data["show_collections"].exists { showCollections = data["show_collections"].bool }
    }
    var payload: [String: Any] {
        [
            "view": view, "ratio": ratio, "title": title, "frame": frame, "corners": corners, "spacing": spacing,
            "sort": sort,
            "columns": Record(columns == 0 ? nil : columns).raw, "phone_columns": phone, "per_page": count,
            "show_search": showSearch,
            "show_collections": showCollections, "details": Self.details.filter(visible.contains),
        ]
    }
    var gap: CGFloat { spacing == "tight" ? 7 : spacing == "wide" ? 24 : 14 }
    var radius: CGFloat { corners == "square" ? 0 : corners == "soft" ? 8 : 16 }
    func grid(_ narrow: Bool) -> [GridItem] {
        let number = ["list", "feed"].contains(view) ? 1 : narrow ? phone : columns
        return number == 0
            ? [GridItem(.adaptive(minimum: 200), spacing: gap)]
            : Array(
                repeating: GridItem(.flexible(minimum: 60), spacing: gap, alignment: .top),
                count: max(1, min(number, 4)))
    }
}

struct FanPreview: View {
    var editing = false
    var initial = PreviewAudience()
    var target = ""
    var slug = ""
    var small = false
    var origin: URL?
    @Environment(Session.self) private var session
    @State private var creator = Record()
    @State private var tiers = [Record]()
    @State private var display = PostAppearance()
    @State private var baseline = PostAppearance()
    @State private var audience = PreviewAudience()
    @State private var phone = false
    @State private var error: String?
    @State private var saving = false
    @State private var saved = false
    private var root: String { "/creators/" + creator["handle"].string.segment }
    var body: some View {
        VStack(spacing: 0) {
            if let error {
                Retry(error: error) { await load() }
            } else if creator.exists {
                HStack {
                    Picker("Rolle", selection: $audience.role) {
                        Text("Besucher").tag("visitor")
                        Text("Follower").tag("follower")
                        ForEach(tiers, id: \.id) { Text($0.name).tag($0.id) }
                    }.frame(maxWidth: 260)
                    Picker("Sprache", selection: $audience.locale) {
                        ForEach(["de", "en", "es", "fr", "it", "nl", "pt"], id: \.self) {
                            Text($0.uppercased()).tag($0)
                        }
                    }.labelsHidden().frame(width: 70)
                    Spacer()
                    Picker("Ansicht", selection: $phone) {
                        Label("Computer", systemImage: "desktopcomputer").tag(false)
                        Label("Handy", systemImage: "iphone").tag(true)
                    }.pickerStyle(.segmented).labelsHidden().frame(width: 102)
                }.padding(14)
                Divider()
                HStack(spacing: 0) {
                    if editing {
                        controls.frame(width: 260)
                        Divider()
                    }
                    Group {
                        if !target.isEmpty && !slug.isEmpty {
                            FanDetail(root: root, audience: audience, target: target, slug: slug)
                        } else {
                            FanSurface(root: root, audience: audience, display: display, phone: phone, origin: origin, editing: editing)
                        }
                    }.id(audience.path(root)).frame(maxWidth: phone ? 390 : .infinity)
                        .background(Color(nsColor: .textBackgroundColor))
                        .frame(maxWidth: .infinity).background(Color(nsColor: .windowBackgroundColor))
                }
            } else {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }.navigationTitle(editing ? "Beitragsansicht" : "Als Fan ansehen").task { if !creator.exists { await load() } }
    }
    private func load() async {
        error = nil
        do {
            let me = try await session.api.record("/creators/me")
            let theme = try await session.api.record("/creators/me/theme")
            let visitor = try await session.api.record(
                PreviewAudience().path("/creators/" + me["handle"].string.segment))
            tiers = visitor["tiers"].array
            audience = initial
            if audience.role != "follower" && !tiers.contains(where: { $0.id == audience.role }) {
                audience.role = "visitor"
            }
            phone = small
            display = PostAppearance(theme["post_display"])
            baseline = display
            creator = me
        } catch { if !Task.isCancelled { self.error = error.localizedDescription } }
    }
    private func pick(_ label: String, _ value: Binding<String>, _ choices: [(String, String)]) -> some View {
        Picker(label, selection: value) { ForEach(choices, id: \.0) { item in Text(item.1).tag(item.0) } }
    }
    private var controls: some View {
        Form {
            Section("Layout") {
                pick(
                    "Ansicht", $display.view,
                    [
                        ("grid", "Raster"), ("list", "Liste"), ("magazine", "Magazin"), ("gallery", "Galerie"),
                        ("feed", "Feed"),
                    ])
                if !["list", "feed"].contains(display.view) {
                    Picker("Spalten", selection: $display.columns) {
                        Text("Automatisch").tag(0)
                        ForEach(2...4, id: \.self) { Text(String($0)).tag($0) }
                    }
                    Picker("Mobil", selection: $display.phone) {
                        Text("1 Spalte").tag(1)
                        Text("2 Spalten").tag(2)
                    }
                    pick(
                        "Titel", $display.title, [("below", "Darunter"), ("over", "Im Bild"), ("hidden", "Ausblenden")])
                }
                if display.view != "gallery" {
                    pick(
                        "Bilder", $display.ratio,
                        [
                            ("auto", "Automatisch"), ("landscape", "Querformat"), ("wide", "Breit"),
                            ("square", "Quadratisch"), ("portrait", "Hochformat"), ("original", "Original"),
                        ])
                    pick("Rahmen", $display.frame, [("auto", "Automatisch"), ("none", "Keiner"), ("card", "Karte")])
                }
                pick("Ecken", $display.corners, [("round", "Rund"), ("soft", "Weich"), ("square", "Eckig")])
                pick("Abstand", $display.spacing, [("tight", "Klein"), ("normal", "Normal"), ("wide", "Gross")])
            }
            Section("Details") {
                ForEach(PostAppearance.details, id: \.self) { key in
                    SelectionToggle(
                        id: key,
                        title: [
                            "author": "Autor", "date": "Datum", "excerpt": "Auszug", "type": "Beitragsart",
                            "price": "Preis",
                            "reactions": "Reaktionen", "comments": "Kommentare", "tags": "Schlagwörter",
                        ][key] ?? key, selection: $display.visible)
                }
            }
            Section("Navigation") {
                pick(
                    "Sortierung", $display.sort, [("newest", "Neueste"), ("oldest", "Älteste"), ("popular", "Beliebt")])
                Picker("Pro Seite", selection: $display.count) {
                    ForEach([6, 12, 24, 48], id: \.self) { Text(String($0)).tag($0) }
                }
                Toggle("Suche", isOn: $display.showSearch)
                Toggle("Sammlungen", isOn: $display.showCollections)
                Button("Standard wiederherstellen") { display = PostAppearance() }
            }
        }.formStyle(.grouped).disabled(saving).safeAreaInset(edge: .bottom) {
            HStack {
                Button("Zurücksetzen") { display = baseline }.disabled(saving || display == baseline)
                Spacer()
                ActionButton(saved && display == baseline ? "Gesichert" : "Sichern") {
                    let next = display
                    saving = true
                    defer { saving = false }
                    _ = try await session.api.record("/creators/me/theme", .patch, ["post_display": next.payload])
                    baseline = next
                    saved = true
                }.disabled(display == baseline).buttonStyle(.borderedProminent).keyboardShortcut("s")
            }.padding(12).background(.bar)
        }
    }
}

private struct FanSurface: View {
    let root: String
    let audience: PreviewAudience
    let display: PostAppearance
    let phone: Bool
    @Environment(Session.self) private var session
    @State private var profile = MemberResource()
    @State private var posts = MemberResource()
    @State private var collections = MemberResource()
    let origin: URL?
    let editing: Bool
    @State private var listMode = false
    @State private var selectedArchive = false
    @State private var active = WebsiteArchiveFilter()
    @State private var filter = ""
    @State private var loaded = false
    private var first: WebsiteArchiveFilter { WebsiteArchiveFilter(origin) }
    private var archive: Bool { (selectedArchive || FanLink(origin)["seite"] == "beitraege") && active.tag.isEmpty && filter.isEmpty }
    private var collectionID: String {
        guard !first.collection.isEmpty else { return "" }
        return collections.rows.first { $0["slug"].string == first.collection }?.id ?? ""
    }
    private var route: String {
        let cursor = active == first && filter == collectionID ? first.cursor : ""
        let fields: [(String, String?)] = [
            ("sort", active.sort.nonempty ?? display.sort), ("limit", String(display.count)),
            ("query", String(active.search.prefix(100))), ("collection", filter), ("tag", active.tag), ("cursor",cursor),
        ]
        return audience.path(root + "/posts", fields + (archive ? active.parameters : []))
    }
    var body: some View {
        Group {
            if !editing, !listMode, !archive, !WebsiteArchiveFilter.hasFilters(origin),
               let data = profile.value, let page = try? CreatorProfile.read(data, fallback: nil),
               page.page["website"]["site"].exists {
                FanWebsite(profile: page, audience: audience, root: root, source: origin) { slug in
                    selectedArchive = slug == "beitraege"
                    filter = collections.rows.first { $0["slug"].string == (slug ?? "") }?.id ?? ""
                    listMode = true
                }
            } else {
                feed
            }
        }.task(id: loaded ? route : "") {
            guard loaded else { return }
            if !active.search.isEmpty { do { try await Task.sleep(for: .milliseconds(320)) } catch { return } }
            await posts.fetch(route, session.api)
        }.task {
            await profile.fetch(audience.path(root), session.api)
            await collections.fetch(audience.path(root + "/collections", [("limit", "100")]), session.api)
            active = first
            filter = collectionID
            loaded = true
        }
    }
    private var feed: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: display.gap) {
                if listMode {
                    Button("Zurück",systemImage:"chevron.backward") {
                        active = first
                        filter = collectionID
                        selectedArchive = false
                        listMode = false
                    }
                }
                if let error = profile.problem {
                    Retry(error: error) { await profile.fetch(audience.path(root), session.api) }
                }
                if let data = profile.value, let page = try? CreatorProfile.read(data, fallback: nil) {
                    HStack(spacing: 14) {
                        Avatar(creator: page.creator, size: 60)
                        VStack(alignment: .leading, spacing: 4) {
                            Text(page.creator.name).font(
                                CreatorTypeface.font(page.page["theme"]["font"].string, title: true))
                            Text(page.creator.bio ?? "").foregroundStyle(.secondary)
                        }
                        Spacer()
                    }.padding(16).background(page.accent.opacity(0.09), in: .rect(cornerRadius: 18))
                    ForEach(OfferKind.allCases, id: \.self) { kind in
                        let values = data[kind.rawValue].array
                        if !values.isEmpty {
                            DisclosureGroup(kind.title + " (\(values.count))") {
                                Records(values) { entry in
                                    if ["products", "courses", "bundles"].contains(kind.rawValue),
                                        !entry["slug"].string.isEmpty
                                    {
                                        NavigationLink {
                                            FanDetail(
                                                root: root, audience: audience, target: kind.rawValue,
                                                slug: entry["slug"].string)
                                        } label: {
                                            Label(entry.name, systemImage: kind.symbol)
                                        }.padding(.vertical, 5)
                                    } else {
                                        MemberRow(
                                            title: entry.name, subtitle: entry["prices"].array.first?.priceLabel ?? "",
                                            icon: kind.symbol)
                                    }
                                }
                            }
                        }
                    }
                    Divider()
                    if archive {
                        WebsiteArchiveControls(filter: $active, data: posts.value ?? Record(), profile: page)
                    }
                    if display.showSearch || !first.search.isEmpty || archive {
                        TextField("Beiträge durchsuchen", text: $active.search).textFieldStyle(.roundedBorder)
                    }
                    if !active.tag.isEmpty {
                        Button("#" + active.tag, systemImage: "xmark.circle") { active.tag = "" }
                    }
                    if !first.cursor.isEmpty && active.cursor == first.cursor {
                        Button("Zur ersten Seite") { active.cursor = "" }
                    }
                    if (display.showCollections || !first.collection.isEmpty) && !collections.rows.isEmpty {
                        Picker("Sammlung", selection: $filter) {
                            Text("Alle").tag("")
                            ForEach(collections.rows, id: \.id) { Text($0.name).tag($0.id) }
                        }
                    }
                    if let issue = posts.problem {
                        Retry(error: issue) { await posts.fetch(route, session.api) }
                    } else if posts.loading {
                        ProgressView()
                    } else if posts.rows.isEmpty {
                        ContentUnavailableView("Keine Beiträge", systemImage: "doc.text")
                    }
                    if display.view == "magazine", let first = posts.rows.first {
                        card(first, author: page.creator.name)
                    }
                    LazyVGrid(columns: display.grid(phone), alignment: .leading, spacing: display.gap) {
                        ForEach(Array(posts.rows.dropFirst(display.view == "magazine" ? 1 : 0)), id: \.id) { row in
                            card(row, author: page.creator.name)
                        }
                    }
                    if posts.cursor != nil {
                        Button("Mehr laden") { Task { await posts.fetch(route, session.api, more: true) } }.disabled(
                            posts.loading)
                    }
                } else if profile.loading {
                    ProgressView()
                }
            }.padding(18)
        }
    }
    private func card(_ row: Record, author: String) -> some View {
        NavigationLink {
            FanDetail(root: root, audience: audience, target: "posts", slug: row["slug"].string)
        } label: {
            FanCard(row: row, author: author, display: display)
        }.buttonStyle(.plain)
    }
}

private struct FanCard: View {
    let row: Record
    let author: String
    let display: PostAppearance
    var accent: Color = .ovateo
    private var over: Bool { display.title == "over" || (display.view == "gallery" && display.title != "hidden") }
    private var ratio: CGFloat {
        ["square": 1.0, "landscape": 4.0 / 3, "wide": 16.0 / 9, "portrait": 0.8][display.ratio] ?? 1.6
    }
    var body: some View {
        if display.view == "list" {
            ProfilePostRow(row: row, author: author, display: display, accent: accent)
        } else {
            card
        }
    }
    private var card: some View {
        VStack(alignment: .leading, spacing: 8) {
            Group {
                if let post = try? row.decode(Post.self), let photo = post.hasAccess ? post.cover : post.locked?.preview
                {
                    if display.ratio == "original" || display.view == "gallery" {
                        ContentPhoto(photo: photo)
                    } else {
                        PreviewImage(photo: photo, ratio: ratio)
                    }
                } else {
                    RoundedRectangle(cornerRadius: display.radius).fill(Color.ovateo.opacity(0.1)).aspectRatio(
                        ratio, contentMode: .fit
                    )
                    .overlay {
                        Image(systemName: row["has_access"].bool ? "doc.text" : "lock.fill").font(.title)
                            .foregroundStyle(
                                Color.ovateo)
                    }
                }
            }.frame(maxWidth: .infinity)
                .overlay(alignment: .bottomLeading) {
                    if over {
                        Text(row.name).font(.headline).padding(8).frame(maxWidth: .infinity, alignment: .leading)
                            .background(
                                .black.opacity(0.55)
                            ).foregroundStyle(.white)
                    }
                }
                .clipShape(.rect(cornerRadius: display.radius))
            VStack(alignment: .leading, spacing: 5) {
                if !over && display.title != "hidden" { Text(row.name).font(.headline).lineLimit(3) }
                let info = [
                    display.visible.contains("author") ? author : "",
                    display.visible.contains("date") ? row["published_at"].date : "",
                    display.visible.contains("type") ? DeskText.label(row["type"].string) : "",
                ].filter { !$0.isEmpty }
                if !info.isEmpty { Text(info.joined(separator: " · ")).font(.caption).foregroundStyle(.secondary) }
                if !row["has_access"].bool {
                    Label(
                        display.visible.contains("price")
                            ? row["locked"]["cheapest_offer"]["price"].money.nonempty ?? "Geschützt" : "Geschützt",
                        systemImage: "lock"
                    ).font(.callout)
                }
                if display.visible.contains("excerpt"), !row["excerpt"].string.isEmpty {
                    Text(row["excerpt"].string).lineLimit(display.view == "feed" ? 10 : 3)
                }
                if display.visible.contains("tags") {
                    Text(row["tags"].array.map(\.string).joined(separator: " · ")).font(.caption).foregroundStyle(
                        .secondary)
                }
                HStack {
                    if display.visible.contains("comments") {
                        Label(String(row["comment_count"].number), systemImage: "bubble.left")
                    }
                    if display.visible.contains("reactions") {
                        Label(
                            String(row["reactions"].array.reduce(0) { $0 + $1["count"].number }), systemImage: "heart")
                    }
                }.font(.caption).foregroundStyle(.secondary)
            }.padding(6)
        }.padding(display.frame == "card" ? 8 : 0)
            .background(
                display.frame == "card" ? Color(nsColor: .controlBackgroundColor) : .clear,
                in: .rect(cornerRadius: display.radius)
            )
            .contentShape(Rectangle())
    }
}

private struct PreviewImage: View {
    let photo: Photo
    let ratio: CGFloat
    @State private var image: NSImage?
    @Environment(Session.self) private var session
    var body: some View {
        Color.secondary.opacity(0.08).aspectRatio(ratio, contentMode: .fit).overlay {
            if let image { FittedPhoto(image: image, crop: photo.crop) }
        }.clipped().task(id: photo.url) {
            image = nil
            if let path = photo.path { image = try? await session.api.image(path) }
        }
    }
}

struct FanDetail: View {
    let root: String
    let audience: PreviewAudience
    let target: String
    let slug: String
    var body: some View {
        let post = target == "posts"
        let path =
            post
            ? audience.path(root + "/posts", [("slug", slug)]) : audience.path(root + "/" + target + "/" + slug.segment)
        MemberList(path) { data, rows, _ in
            let item = post ? rows.first ?? Record() : data
            if item.exists {
                Text(item.name).font(.largeTitle.bold())
                if post && !item["has_access"].bool { Label("Für diese Rolle gesperrt", systemImage: "lock.fill") }
                if let photo = try? item["cover"].decode(Photo.self) { ContentPhoto(photo: photo) }
                if !item["description"].string.isEmpty { Text(item["description"].string) }
                if !post || item["has_access"].bool {
                    ContentBlocks(data: item)
                } else if !item["excerpt"].string.isEmpty {
                    Text(item["excerpt"].string)
                }
                Records(item["prices"].array) { Text($0.priceLabel).font(.headline) }
                Records(item["modules"].array) { module in
                    Section(module.name) {
                        Records(module["lessons"].array) { Label($0.name, systemImage: "play.rectangle") }
                    }
                }
            } else {
                ContentUnavailableView("Nicht verfügbar", systemImage: "eye.slash")
            }
        }.navigationTitle("Vorschau")
    }
}

/// Uses the same tiles and layout as the editor, without any preview parameters.
struct PublishedPosts: View {
    let profile: CreatorProfile
    let display: PostAppearance
    @Environment(Session.self) private var session
    @Environment(Community.self) private var community
    @State private var posts = MemberResource()
    @State private var collections = MemberResource()
    @State private var selection = ""
    @State private var search = ""
    @State private var tag = ""
    @State private var order = ""
    private let archive: Bool
    private let initial: WebsiteArchiveFilter
    @State private var filtersState: WebsiteArchiveFilter
    @State private var reading: Bool
    @Environment(\.colorScheme) private var scheme
    private var accent: Color { profile.accent.creatorInk(in: scheme) }
    init(profile: CreatorProfile, display: PostAppearance, reading: Bool = false, archive: Bool = false, url: URL? = nil) {
        self.archive = archive
        let seed = WebsiteArchiveFilter(url)
        self.initial = seed
        _filtersState = State(initialValue: seed)
        _search = State(initialValue: seed.search)
        _order = State(initialValue: seed.sort)
        _tag = State(initialValue: seed.tag)
        self.profile = profile
        self.display = display
        _reading = State(initialValue: reading)
    }
    private var base: String { "/creators/" + profile.creator.handle.segment }
    private var route: String {
        let initialID = initial.collection.isEmpty ? "" : collections.rows.first { $0["slug"].string == initial.collection }?.id ?? ""
        let cursor = search == initial.search && tag == initial.tag && order == initial.sort && initial == filtersState && selection == initialID ? initial.cursor : ""
        let parameters: [(String, String?)] = [
                ("sort", order.nonempty ?? display.sort), ("limit", String(display.count)),
                ("query", String(search.prefix(archive ? 100:120))), ("collection", selection), ("tag", tag), ("cursor", cursor),
            ]
        return Routes.query(base + "/posts", parameters + (archive && tag.isEmpty && selection.isEmpty ? filtersState.parameters : []))
    }
    var body: some View {
        LazyVStack(alignment: .leading, spacing: display.gap) {
            controls
            if archive {
                WebsiteArchiveControls(filter: $filtersState, data: posts.value ?? Record(), profile: profile)
            }
            if !tag.isEmpty { Button("#" + tag, systemImage: "xmark.circle") { tag = "" } }
            if let issue = posts.problem {
                Retry(error: issue) { await posts.fetch(route, session.api) }
            } else if posts.rows.isEmpty && !posts.loading {
                ContentUnavailableView("Keine Beiträge", systemImage: "doc.text")
            }
            if reading {
                ForEach(posts.rows, id: \.id) { row in
                    if let post = try? row.decode(Post.self) {
                        CreatorReadingPost(creator: profile.creator, post: post, accent: accent) { tag = $0 }
                    } else {
                        tile(row)
                    }
                }
            } else if archive && display.view == "slider" {
                WebsiteSlider(rows: posts.rows, block: profile.page["website"]["site"]["article"], card: tile)
            } else if display.view == "list" || (archive && display.view == "card") {
                ForEach(posts.rows, id: \.id) { tile($0) }
            } else {
                if display.view == "magazine", let first = posts.rows.first { tile(first) }
                LazyVGrid(columns: display.grid(false), alignment: .leading, spacing: display.gap) {
                    ForEach(Array(posts.rows.dropFirst(display.view == "magazine" ? 1 : 0)), id: \.id) { tile($0) }
                }
            }
            if posts.loading { ProgressView().frame(maxWidth: .infinity) }
            if posts.cursor != nil {
                Button("Mehr laden") { Task { await posts.fetch(route, session.api, more: true) } }.disabled(
                    posts.loading)
            }
        }.padding(.horizontal, 16)
            .task(id: route + String(session.revision) + "-" + String(community.feedRevision)) {
                if !search.isEmpty { do { try await Task.sleep(for: .milliseconds(320)) } catch { return } }
                await posts.fetch(route, session.api)
            }
            .task(id: base) {
                if display.showCollections || !initial.collection.isEmpty {
                    await collections.fetch(base + (initial.collection.isEmpty ? "/collections" : "/collections?limit=100"), session.api)
                    if !initial.collection.isEmpty {
                        selection = collections.rows.first { $0["slug"].string == initial.collection }?.id ?? ""
                        if selection.isEmpty { posts.problem = "Sammlung nicht verfügbar" }
                    }
                }
            }
    }
    private var controls: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 12) {
                if display.showSearch { searchBox.frame(minWidth: 210) } else { Spacer() }
                filters.fixedSize()
                mode.fixedSize()
            }
            VStack(spacing: 10) {
                if display.showSearch { searchBox }
                ViewThatFits(in: .horizontal) {
                    HStack { filters.fixedSize(); Spacer(); mode.fixedSize() }
                    VStack(alignment: .leading, spacing: 10) { filters; mode }
                }
            }
        }.frame(maxWidth: .infinity, alignment: .leading).controlSize(.large)
    }
    private var searchBox: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
            TextField("Beiträge durchsuchen", text: $search).textFieldStyle(.plain)
                .accessibilityIdentifier("profile-post-search")
            if !search.isEmpty {
                Button { search = "" } label: { Image(systemName: "xmark.circle.fill") }
                    .buttonStyle(.plain).foregroundStyle(.secondary).accessibilityLabel("Suche löschen")
            }
        }.padding(.horizontal, 12).frame(height: 36)
            .background(Color(nsColor: .textBackgroundColor), in: .rect(cornerRadius: 10))
            .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(.primary.opacity(0.14)).allowsHitTesting(false))
    }
    private var filters: some View {
        HStack(spacing: 10) {
            if display.showCollections && !collections.rows.isEmpty {
                Menu {
                    Picker("Sammlung", selection: $selection) {
                        Text("Alle").tag("")
                        ForEach(collections.rows, id: \.id) { row in Text(row.name).tag(row.id) }
                    }.pickerStyle(.inline)
                    if collections.cursor != nil {
                        Button("Weitere") { Task { await collections.fetch(base + "/collections", session.api, more: true) } }
                    }
                } label: {
                    if let row = collections.rows.first(where: { $0.id == selection }) {
                        Label(row.name, systemImage: "rectangle.stack.fill").lineLimit(1)
                    } else { Label("Sammlung", systemImage: "rectangle.stack") }
                }.frame(maxWidth: 200)
            }
            Picker("Sortierung", selection: $order) {
                Text("Vorgabe").tag("")
                Text("Neueste zuerst").tag("newest")
                Text("Älteste zuerst").tag("oldest")
                Text("Beliebteste").tag("popular")
                if archive { Text("Meiste Kommentare").tag("comments") }
            }.labelsHidden().fixedSize()
        }
    }
    private var mode: some View {
        Picker("Ansicht", selection: $reading) {
            Label("Seitenlayout", systemImage: display.view == "list" ? "list.bullet" : "square.grid.2x2").tag(false)
            Label("Lesemodus", systemImage: "book").tag(true)
        }.pickerStyle(.segmented).labelsHidden().accessibilityIdentifier("profile-reading-mode")
    }
    private func tile(_ item: Record) -> some View {
        NavigationLink {
            ArticleView(handle: profile.creator.handle, slug: item["slug"].string, focusComments: false)
        } label: {
            FanCard(row: item, author: profile.creator.name, display: display, accent: accent)
                .frame(maxWidth: .infinity, alignment: .leading)
        }.buttonStyle(.plain)
    }
}
