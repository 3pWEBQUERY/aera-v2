import SwiftUI

struct LibraryView: View {
    private enum Filter: String, CaseIterable {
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
    @Environment(Session.self) private var session
    @Environment(Community.self) private var community
    @State private var library = Paged<LibraryItem>()
    @State private var filter = Filter.all
    @State private var creatorID: String?
    @State private var query = ""

    private var path: String {
        Routes.query("/library", [("limit", "24"), ("creator_id", creatorID), ("kind", filter.kind),
                                  ("state", filter == .resumed ? "in_progress" : nil), ("query", String(query.prefix(100)))])
    }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 14) {
                HStack {
                    NavigationLink { ReadingListView() } label: {
                        Label("Leseliste", systemImage: "bookmark").font(.subheadline.bold())
                    }
                    Spacer()
                    Menu {
                        Picker("Creator", selection: $creatorID) {
                            Text("Alle Creator").tag(String?.none)
                            ForEach(community.creators) { creator in Text(creator.name).tag(Optional(creator.id)) }
                        }
                    } label: {
                        Label(community.creators.first { $0.id == creatorID }?.name ?? "Alle Creator", systemImage: "line.3.horizontal.decrease.circle")
                            .lineLimit(1).font(.subheadline.weight(.medium))
                    }
                }.padding(16).panel()
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(Filter.allCases, id: \.self) { item in
                            Chip(title: item.rawValue, selected: item == filter) { filter = item }
                        }
                    }
                }
                if library.loaded && library.items.isEmpty {
                    EmptyPanel(icon: "books.vertical", title: "Keine Inhalte", detail: "Hier findest du freigeschaltete Beiträge, Produkte und Kurse. Prüfe auch deine Filter.")
                }
                ForEach(library.items) { item in LibraryRow(item: item) }
                PageEnd(page: library, path: path)
            }.padding(16).frame(maxWidth: 710).frame(maxWidth: .infinity)
        }.canvas().navigationTitle("Bibliothek")
        .searchable(text: $query, prompt: "Bibliothek durchsuchen")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Menu {
                    Button("Podcasts", systemImage: "headphones") { session.open("/bibliothek/podcasts", "Podcasts") }
                    Button("Bestellungen", systemImage: "shippingbox") { session.open("/bestellungen", "Bestellungen") }
                    Button("Käufe", systemImage: "bag") { session.open("/kaeufe", "Käufe") }
                    Button("Mitgliedschaften", systemImage: "person.2") { session.open("/mitgliedschaften", "Mitgliedschaften") }
                } label: { Label("Weitere Inhalte", systemImage: "ellipsis.circle") }
            }
        }
        .task(id: "\(path)-\(session.revision)-\(community.feedRevision)") {
            await library.fetch(session.api, path: path, debounce: !query.isEmpty)
        }
        .refreshable { await library.fetch(session.api, path: path); await community.reload() }
    }
}

struct LibraryRow: View {
    let item: LibraryItem
    @Environment(Session.self) private var session
    var body: some View {
        HStack(spacing: 4) {
            Button { session.open(item.path, item.title) } label: {
                HStack(spacing: 13) {
                    Picture(photo: item.cover, icon: item.kind == "course" ? "graduationcap" : item.kind == "product" ? "shippingbox" : "doc.text")
                        .frame(width: 76, height: 84).clipShape(RoundedRectangle(cornerRadius: 13))
                    VStack(alignment: .leading, spacing: 5) {
                        Text(item.creator.name).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                        Text(item.title).font(.headline).lineLimit(3)
                        if let fraction = item.fraction {
                            ProgressView(value: fraction)
                            if let count = item.lessons { Text("\(item.lessonsDone ?? 0) von \(count) Lektionen").font(.caption2) }
                        }
                    }
                    Spacer(minLength: 0)
                }.contentShape(Rectangle())
            }.buttonStyle(.plain).multilineTextAlignment(.leading)
            if item.kind == "post" || item.kind == nil { BookmarkButton(id: item.id) }
        }.padding(12).panel()
    }
}

struct ReadingListView: View {
    @Environment(Session.self) private var session
    @Environment(Community.self) private var community
    var body: some View {
        @Bindable var shelf = session.shelf
        ScrollView {
            LazyVStack(spacing: 14) {
                if !shelf.stored.isEmpty { NavigationLink { OfflineView() } label: { Label("Offline lesen", systemImage: "arrow.down.circle.fill") } }
                if let error = community.loadError {
                    Retry(error: error) { await community.reload() }
                } else if community.saved.isEmpty {
                    EmptyPanel(icon: "bookmark", title: "Noch nichts gemerkt", detail: "Tippe bei einem Beitrag auf das Lesezeichen, um ihn hier zu speichern.")
                }
                ForEach(community.saved) { item in
                    VStack(spacing: 0) {
                        LibraryRow(item: item)
                        Divider()
                        if let file = shelf.article(item) {
                            NavigationLink { OfflineArticle(url: file).navigationTitle(item.title).navigationBarTitleDisplayMode(.inline) } label: {
                                Label("Offline lesen", systemImage: "checkmark.circle")
                            }.padding(14)
                        } else if shelf.downloading.contains(item.id) { ProgressView().padding() }
                        else {
                            Button("Offline speichern", systemImage: "arrow.down.circle") {
                                Task { await shelf.save(item, api: session.api) }
                            }.padding(14)
                        }
                    }.font(.subheadline).panel()
                }
            }.padding(16).frame(maxWidth: 710).frame(maxWidth: .infinity)
        }.canvas().navigationTitle("Leseliste").problem($shelf.error)
            .refreshable { await community.reload() }
    }
}
