import SwiftUI

enum LibrarySection: String, CaseIterable {
    case all = "Alle", resumed = "Fortsetzen", posts = "Beiträge", courses = "Kurse", products = "Produkte"

    var kind: String? {
        switch self {
        case .all, .resumed: nil
        case .posts: "post"
        case .products: "product"
        case .courses: "course"
        }
    }
}

struct LibrarySelection: Equatable {
    var section: LibrarySection = .all { didSet { cursor = nil } }
    var handle: String? { didSet { cursor = nil } }
    var query: String { didSet { cursor = nil } }
    var cursor: String?

    init(_ url: URL? = nil) {
        let link = FanLink(url)
        section = ["beitraege": LibrarySection.posts, "kurse": .courses, "produkte": .products][link["art"] ?? ""] ?? .all
        handle = link["creator"]
        query = link.query
        cursor = link.cursor
    }

    func path(creator: Creator?) -> String? {
        guard handle == creator?.handle else { return nil }
        return Routes.query("/library", [
            ("limit", "24"), ("creator_id", creator?.id), ("kind", section.kind),
            ("state", section == .resumed ? "in_progress" : nil),
            ("query", String(query.trimmingCharacters(in: .whitespacesAndNewlines).prefix(100))), ("cursor", cursor)
        ])
    }

    @MainActor static func available(_ api: API, section: LibrarySection, creatorID: String?) async -> Bool {
        guard let kind = section.kind else { return true }
        let path = Routes.query("/library", [("kind", kind), ("limit", "1"), ("creator_id", creatorID)])
        let response: Page<LibraryItem>? = try? await api.get(path)
        // Keep the filter usable if the probe failed.
        return response?.items.isEmpty != true
    }
}

struct LibraryEntry: Decodable, Identifiable {
    let item: LibraryItem
    let source, addedAt: String?
    var id: String { item.id }

    init(from decoder: Decoder) throws {
        struct Access: Decodable { let source, addedAt: String? }
        item = try LibraryItem(from: decoder)
        let access = try Access(from: decoder)
        source = access.source
        addedAt = access.addedAt
    }
}

struct LibraryView: View {
    @Environment(Session.self) private var session
    @Environment(Community.self) private var community
    @Environment(\.locale) private var locale
    @State private var library = Paged<LibraryEntry>()
    @State private var resume = Paged<LibraryEntry>()
    @State private var selection: LibrarySelection
    @State private var available = LibrarySection.allCases
    @State private var refresh = 0

    init(initialURL: URL? = nil) {
        _selection = State(initialValue: LibrarySelection(initialURL))
    }

    private var creator: Creator? { community.creators.first { $0.handle == selection.handle } }
    private var path: String? { selection.path(creator: creator) }
    private var revision: String { "\(session.revision)-\(community.feedRevision)-\(refresh)" }
    private let columns = [GridItem(.adaptive(minimum: 225), spacing: 16, alignment: .top)]

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 20) {
                header
                if let error = community.loadError { Retry(error: error) { await community.reload() } }
                if !community.creators.isEmpty { people }
                if let creator { selectedCreator(creator) }
                if selection == LibrarySelection(), !resume.items.isEmpty {
                    HStack {
                        Text("Fortsetzen").font(.title2.bold())
                        Spacer()
                        Button("Alle anzeigen") { selection.section = .resumed }.buttonStyle(.link)
                    }
                    LazyVGrid(columns: columns, spacing: 16) {
                        ForEach(resume.items) { entry in LibraryTile(item: entry.item, compact: true) }
                    }
                }
                filters
                if let path {
                    if library.loaded && library.items.isEmpty {
                        EmptyPanel(icon: "books.vertical", title: "Keine Inhalte",
                                   detail: "Hier findest du freigeschaltete Beiträge, Produkte und Kurse. Prüfe auch deine Filter.")
                    }
                    LazyVGrid(columns: columns, spacing: 16) {
                        ForEach(library.items) { entry in
                            LibraryTile(item: entry.item, purchased: entry.source == "order", date: entry.addedAt)
                        }
                    }
                    PageEnd(page: library, path: path)
                } else {
                    ContentUnavailableView {
                        Label("Creator nicht gefunden", systemImage: "person.crop.circle.badge.questionmark")
                    } actions: {
                        Button("Alle Creator") { selection.handle = nil }
                    }
                }
            }.padding(24).frame(maxWidth: 1440).frame(maxWidth: .infinity)
        }
        .canvas().navigationTitle("Bibliothek")
        .task(id: "\(path ?? "")-\(revision)") {
            if let path { await library.fetch(session.api, path: path, debounce: !selection.query.isEmpty) }
        }
        .task(id: "\(selection == LibrarySelection())-\(revision)") {
            if selection == LibrarySelection() {
                await resume.fetch(session.api, path: "/library?state=in_progress&limit=3")
            }
        }
        .task(id: "\(creator?.id ?? "")-\(revision)") { await updateFilters() }
        .refreshable { await community.reload(); refresh += 1 }
    }

    private var header: some View {
        HStack(spacing: 14) {
            Text("Bibliothek").font(.largeTitle.bold()).lineLimit(1)
            Spacer()
            NavigationLink { ReadingListView() } label: { Label("Leseliste", systemImage: "bookmark") }
            NavigationLink { FanPassView() } label: { Label("Fan-Pass", systemImage: "wallet.bifold") }
            Menu {
                Button("Podcasts", systemImage: "headphones") { session.open("/bibliothek/podcasts", "Podcasts") }
                Button("Bestellungen", systemImage: "shippingbox") { session.open("/bestellungen", "Bestellungen") }
                Button("Käufe", systemImage: "bag") { session.open("/kaeufe", "Käufe") }
                Button("Mitgliedschaften", systemImage: "person.2") { session.open("/mitgliedschaften", "Mitgliedschaften") }
            } label: { Label("Weitere Inhalte", systemImage: "ellipsis.circle") }
            .menuStyle(.borderlessButton).fixedSize().labelStyle(.iconOnly).help("Weitere Inhalte")
        }.controlSize(.large)
    }

    private var people: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            LazyHStack(spacing: 10) {
                Button { selection.handle = nil } label: {
                    Label("Alle Creator", systemImage: "square.grid.2x2")
                        .padding(.horizontal, 14).frame(height: 46).deskSurface(radius: 23, highlighted: selection.handle == nil)
                }
                ForEach(community.creators) { person in
                    Button { selection.handle = person.handle } label: {
                        HStack(spacing: 8) {
                            Avatar(creator: person, size: 32)
                            Text(person.name).lineLimit(1)
                        }.padding(.leading, 7).padding(.trailing, 14).frame(height: 46)
                            .deskSurface(radius: 23, highlighted: selection.handle == person.handle)
                    }.accessibilityAddTraits(selection.handle == person.handle ? .isSelected : [])
                }
            }.buttonStyle(.plain)
        }
    }

    private func selectedCreator(_ creator: Creator) -> some View {
        HStack(spacing: 12) {
            Avatar(creator: creator, size: 48)
            VStack(alignment: .leading, spacing: 4) {
                Text(creator.name).font(.headline)
                Group {
                    if creator.online == false { Text("Offline") }
                    else if let tier = creator.membership { Text(tier) }
                    else if creator.following == true { Text("Gefolgt") }
                    else { Text("@" + creator.handle) }
                }.foregroundStyle(.secondary)
            }
            Spacer()
            if creator.isMember { Button("Verwalten") { session.open("/mitgliedschaften", "Mitgliedschaften") } }
            if creator.online != false { NavigationLink("Zum Profil", value: creator) }
        }.padding().deskSurface()
    }

    private var filters: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 16) { tabs.fixedSize(); Spacer(); search.frame(minWidth: 165, maxWidth: 270) }
            VStack(alignment: .leading, spacing: 12) {
                search
                ScrollView(.horizontal, showsIndicators: false) { tabs }
            }
        }
    }

    private var tabs: some View {
        HStack(spacing: 6) {
            ForEach(LibrarySection.allCases.filter { available.contains($0) || $0 == selection.section }, id: \.self) { section in
                Chip(title: MacLanguage.text(section.rawValue, locale.language.languageCode?.identifier ?? "de"),
                     selected: section == selection.section) { selection.section = section }
            }
            if selection.cursor != nil { Button("Zur ersten Seite") { selection.cursor = nil } }
        }
    }

    private var search: some View {
        HStack(spacing: 7) {
            Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
            TextField("Bibliothek durchsuchen", text: $selection.query).textFieldStyle(.plain)
            if !selection.query.isEmpty {
                Button("Suche löschen", systemImage: "xmark.circle.fill") { selection.query = "" }
                    .buttonStyle(.plain).labelStyle(.iconOnly).foregroundStyle(.secondary)
            }
        }.padding(10).deskSurface(radius: 10)
    }

    private func updateFilters() async {
        guard path != nil else { return }
        let id = creator?.id
        async let posts = LibrarySelection.available(session.api, section: .posts, creatorID: id)
        async let courses = LibrarySelection.available(session.api, section: .courses, creatorID: id)
        async let products = LibrarySelection.available(session.api, section: .products, creatorID: id)
        let found = await (posts, courses, products)
        guard !Task.isCancelled else { return }
        var sections = [LibrarySection.all, .resumed]
        if found.0 { sections.append(.posts) }
        if found.1 { sections.append(.courses) }
        if found.2 { sections.append(.products) }
        available = sections
    }
}

private struct LibraryTile: View {
    let item: LibraryItem
    var purchased = false
    var date: String?
    var compact = false
    @Environment(Session.self) private var session

    private var icon: String {
        switch item.kind {
        case "product": "bag"
        case "course": "graduationcap"
        default: ["audio": "headphones", "video": "play.rectangle", "file": "doc"][item.postType ?? ""] ?? "doc.text"
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button { session.open(item.path, item.title) } label: {
                VStack(alignment: .leading, spacing: 0) {
                    if !compact {
                        Picture(photo: item.cover, icon: icon).aspectRatio(16 / 9, contentMode: .fit)
                    }
                    HStack(spacing: 12) {
                        if compact { Picture(photo: item.cover, icon: icon).frame(width: 54, height: 54).clipShape(.rect(cornerRadius: 10)) }
                        VStack(alignment: .leading, spacing: 5) {
                            Text(item.creator.name).font(.callout).foregroundStyle(.secondary).lineLimit(1)
                            Text(item.title).font(.headline).lineLimit(2, reservesSpace: true)
                        }.frame(maxWidth: .infinity, alignment: .leading)
                    }.padding(14)
                    if let fraction = item.fraction {
                        VStack(alignment: .leading, spacing: 5) {
                            ProgressView(value: fraction).progressViewStyle(.linear)
                            if let count = item.lessons {
                                Text("\(item.lessonsDone ?? 0) von \(count) Lektionen")
                            } else if let duration = item.durationMs, duration > (item.progressMs ?? 0) {
                                let left = Duration.milliseconds(duration - (item.progressMs ?? 0))
                                Label(left.formatted(.time(pattern: .hourMinuteSecond)), systemImage: "timer")
                            }
                        }.font(.caption).foregroundStyle(.secondary).padding([.horizontal, .bottom], 14)
                    }
                }.contentShape(Rectangle())
            }.buttonStyle(.plain).multilineTextAlignment(.leading)
            if !compact {
                Divider()
                HStack(spacing: 8) {
                    Image(systemName: icon).foregroundStyle(.secondary)
                    if purchased { Text("Gekauft").font(.caption) }
                    if let date { DateLabel(value: date) }
                    Spacer()
                    if item.kind == "post" || item.kind == nil { BookmarkButton(id: item.id) }
                }.padding(.horizontal, 14).frame(minHeight: 44)
            }
        }.clipShape(.rect(cornerRadius: 16)).deskSurface()
    }
}

extension OfflineShelf {
    /// Sequential downloads keep large reading lists from competing for memory.
    func cacheReadingList(_ items: [LibraryItem], api: API) async {
        for item in items {
            guard !Task.isCancelled else { return }
            guard item.kind == "post" || item.kind == nil, article(item) == nil else { continue }
            await save(item, api: api)
        }
    }
}

struct ReadingListView: View {
    @Environment(Session.self) private var session
    @Environment(Community.self) private var community
    @State private var refresh = 0
    var body: some View {
        @Bindable var shelf = session.shelf
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 18) {
                HStack {
                    Text("Leseliste").font(.largeTitle.bold())
                    Spacer()
                    if !shelf.stored.isEmpty {
                        NavigationLink { OfflineView() } label: { Label("Offline lesen", systemImage: "arrow.down.circle.fill") }
                    }
                }
                if let error = community.loadError { Retry(error: error) { await community.reload() } }
                else if community.saved.isEmpty {
                    EmptyPanel(icon: "bookmark", title: "Noch nichts gemerkt",
                               detail: "Tippe bei einem Beitrag auf das Lesezeichen, um ihn hier zu speichern.")
                }
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 230), spacing: 16, alignment: .top)], spacing: 18) {
                    ForEach(community.saved) { item in
                        VStack(spacing: 10) {
                            LibraryTile(item: item)
                            Group {
                                if let file = shelf.article(item) {
                                    NavigationLink { OfflineArticle(url: file).navigationTitle(item.title) } label: {
                                        Label("Offline lesen", systemImage: "checkmark.circle")
                                    }
                                } else if shelf.downloading.contains(item.id) { ProgressView().controlSize(.small) }
                                else {
                                    Button("Offline speichern", systemImage: "arrow.down.circle") {
                                        Task { await shelf.save(item, api: session.api) }
                                    }
                                }
                            }.frame(height: 28)
                        }
                    }
                }
            }.padding(24).frame(maxWidth: 1440).frame(maxWidth: .infinity)
        }
        .canvas().navigationTitle("Leseliste").problem($shelf.error)
        .task(id: ReadingRevision(items: community.saved, refresh: refresh)) {
            guard community.loadError == nil else { return }
            await shelf.cacheReadingList(community.saved, api: session.api)
        }
        .refreshable { await community.reload(); refresh += 1 }
    }

    private struct ReadingRevision: Equatable { let items: [LibraryItem]; let refresh: Int }
}

/// The private feed stays on this Mac until the member chooses an app or copies it.
struct PodcastDestinations {
    let pocketCasts, overcast: URL
    init?(_ url: URL) {
        guard Routes.primary(url), url.query == nil, url.fragment == nil,
              url.path.range(of: #"^/v1/podcast/[A-Za-z0-9_-]{65}$"#, options: .regularExpression) != nil,
              let pocket = URL(string: "pktc://subscribe/" + Routes.host + url.path),
              let encoded = url.absoluteString.addingPercentEncoding(withAllowedCharacters: .alphanumerics.union(CharacterSet(charactersIn: "-_.~"))),
              let overcast = URL(string: "overcast://x-callback-url/add?url=" + encoded) else { return nil }
        self.pocketCasts = pocket
        self.overcast = overcast
    }
}

struct MacPodcastLink: View {
    let url: URL
    @State private var qr: NSImage?
    @State private var copied = false
    @State private var unavailable = false
    @State private var revealed = false

    var body: some View {
        if let apps = PodcastDestinations(url) {
            VStack(alignment: .leading, spacing: 11) {
                HStack(spacing: 10) {
                    Button(copied ? "Kopiert" : "Link kopieren", systemImage: copied ? "checkmark" : "doc.on.doc") {
                        let board = NSPasteboard.general
                        board.prepareForNewContents(with: .currentHostOnly)
                        copied = board.setString(url.absoluteString, forType: .string)
                    }
                    Button("Pocket Casts") { unavailable = !NSWorkspace.shared.open(apps.pocketCasts) }
                    Button("Overcast") { unavailable = !NSWorkspace.shared.open(apps.overcast) }
                    ShareLink(item: url) { Label("Persönlichen Feed teilen", systemImage: "square.and.arrow.up") }
                        .labelStyle(.iconOnly)
                }.buttonStyle(.bordered)
                if unavailable { Text("Diese Podcast-App ist auf diesem Mac nicht verfügbar.").foregroundStyle(.secondary) }
                DisclosureGroup("Privaten Link und QR-Code anzeigen", isExpanded: $revealed) {
                    if revealed {
                        VStack(alignment: .leading, spacing: 12) {
                            Text(url.absoluteString).font(.callout.monospaced()).textSelection(.enabled)
                            if let qr {
                                Image(nsImage: qr).interpolation(.none).resizable().scaledToFit()
                                    .frame(width: 175, height: 175).padding(15).background(.white, in: .rect(cornerRadius: 12))
                                    .accessibilityLabel("QR-Code")
                            }
                            Text("Scanne den QR-Code oder füge den kopierten Link in deiner Podcast-App als neuen RSS-Feed ein.")
                                .foregroundStyle(.secondary)
                        }.privacySensitive().task(id: url) { qr = StreamCard.qr(url) }
                    }
                }
            }
        } else {
            Text("Ungültiger Link").foregroundStyle(.secondary)
        }
    }
}
