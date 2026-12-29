import SwiftUI

struct FootballReader: View {
    let handle, slug: String
    let requested: String?
    let start: FootballIssue.Page
    var entry: String?
    #if os(macOS)
    var source: URL?
    private var selectedSource: URL? { useCurrent || selection != nil ? nil : source }
    private var readOnly: Bool { ClubReadLink(selectedSource).readOnly || reading.issue?.retained == true }
    #else
    private var readOnly: Bool { false }
    #endif
    @Environment(Session.self) private var session
    @State private var reading = FootballReading()
    @State private var selection: String?
    @State private var useCurrent = false
    @State private var preferences = false
    @State private var page: FootballIssue.Page?
    @State private var draft: FootballEleven?

    private var readingEntry: String? {
        #if os(macOS)
        return reading.context["shared"].id.nonempty
        #else
        return nil
        #endif
    }
    private var stand: String? { useCurrent ? nil : selection ?? requested }
    var body: some View {
        VStack(spacing: 0) {
            if let issue = reading.issue {
                magazine(issue)
                    #if os(macOS)
                    .background {
                        if !readOnly { Color.clear.creatorVisit(.football(handle, issue.book.id)) }
                    }
                    #endif
                    .navigationTitle(issue.book.name)
                    .toolbar {
                        ToolbarItem(placement: .topBarTrailing) {
                            Menu {
                                if session.member != nil && !readOnly {
                                    Button("Lesestand und Hinweise", systemImage: "bookmark") { preferences = true }
                                }
                                if !issue.retained, !readOnly, let url = issue.shareURL {
                                    ShareLink(item: url, subject: Text(issue.headline)) {
                                        Label("Ausgabe teilen", systemImage: "square.and.arrow.up")
                                    }
                                }
                            } label: {
                                Image(systemName: "ellipsis")
                            }.accessibilityLabel("Optionen zum Vereinsheft")
                        }
                    }
                    .sheet(isPresented: $preferences) {
                        ReadingSettings(issue: issue) { changes in
                            try await reading.save(changes.payload(issue), session: session)
                            if changes.episode != issue.reader["episode"].number && changes.episode != issue.frame["episode"].number {
                                if stand == nil { await reload() } else { latest() }
                            } else { await reload() }
                        }
                    }
            } else if reading.loading {
                ProgressView("Ausgabe laden …")
            } else {
                ScrollView {
                    ContentUnavailableView(
                        reading.locked.isEmpty ? "Ausgabe nicht verfügbar" : "Geschützte Ausgabe",
                        systemImage: reading.locked.isEmpty ? "newspaper" : "lock"
                    )
                    FootballLocks(rows: reading.locked)
                    if let error = reading.error { Retry(error: error) { await reload() } }
                    if stand != nil { Button("Zum aktuellen Heft") { latest() } }
                }
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .task(id: stand) { await reload() }
        .refreshable { await reload() }
        .onChange(of: reading.issue?.frame.id) { _, _ in draft = nil }
    }

    private func reload() async {
        #if os(macOS)
        reading.source = selectedSource
        #endif
        await reading.load(session, handle: handle, slug: slug, stand: stand)
    }
    private func latest() {
        useCurrent = true
        selection = nil
        page = .journal
    }
    private func turn(_ target: String) {
        guard !reading.writing else { return }
        useCurrent = false
        selection = target
        page = .journal
    }

    private func magazine(_ issue: FootballIssue) -> some View {
        let section = page ?? start
        let selected = issue.pages.contains(section) ? section : .journal
        return ScrollViewReader { scroll in
            ScrollView {
                VStack(spacing: 0) {
                    FootballCover(issue: issue, turn: turn).id("cover")
                    if let game = issue.featured {
                        NavigationLink {
                            FootballReport(issue: issue, game: game)
                        } label: {
                            FootballScore(issue: issue, game: game, interactive: true)
                        }.buttonStyle(.plain)
                    }
                    if issue.pages.count > 1 {
                        FootballSections(pages: issue.pages, selected: selected) { value in
                            page = value
                            scroll.scrollTo("sections", anchor: .top)
                        }.id("sections")
                    }
                    VStack(alignment: .leading, spacing: 24) {
                        #if os(macOS)
                        ClubReadDetails(issue: issue, response: reading.context, source: selectedSource, reload: reload)
                        #endif
                        switch selected {
                        case .journal:
                            FootballJournal(issue: issue, handle: handle, slug: slug, vote: { body in
                                try await reading.save(body, session: session)
                                await reload()
                            }) { target in
                                page = target
                                scroll.scrollTo("sections", anchor: .top)
                            }.disabled(readOnly)
                        case .matches: FootballFixtures(issue: issue)
                        case .table: FootballTable(issue: issue)
                        case .squad: FootballSquad(issue: issue)
                        case .eleven:
                            FootballPitch(issue: issue, initial: draft, entry: entry ?? readingEntry, changed: { draft = $0 }) { squad in
                                guard let body = issue.lineupPayload(squad) else { throw APIError.rejected }
                                try await reading.save(body, session: session)
                                await reload()
                            }
                            .disabled(readOnly)
                        }
                        FootballLocks(rows: issue.locked).disabled(readOnly)
                        if let next = issue.next {
                            Button { turn(next) } label: {
                                Label("Nächste Ausgabe", systemImage: "arrow.right").frame(maxWidth: .infinity)
                            }.buttonStyle(.borderedProminent).controlSize(.large)
                        }
                        if session.member != nil && !readOnly {
                            Button { preferences = true } label: {
                                Label("Lesestand und Hinweise", systemImage: issue.reader.exists ? "bookmark.fill" : "bookmark")
                                    .frame(maxWidth: .infinity)
                            }
                        }
                    }
                    .frame(maxWidth: 710, alignment: .leading)
                    .padding(.horizontal, 20).padding(.top, 22).padding(.bottom, 36)
                }.frame(maxWidth: 840).frame(maxWidth: .infinity)
            }
            .id(issue.frame.id)
            .onAppear {
                if selected != .journal { scroll.scrollTo("sections", anchor: .top) }
            }
        }
    }
}

private struct FootballSections: View {
    let pages: [FootballIssue.Page]
    let selected: FootballIssue.Page
    let choose: (FootballIssue.Page) -> Void
    var body: some View {
        ScrollViewReader { bar in
            ScrollView(.horizontal) {
                HStack(spacing: 23) {
                    ForEach(pages) { page in
                        Button {
                            choose(page)
                        } label: {
                            Text(page.rawValue).font(.subheadline.bold()).fixedSize().frame(minHeight: 52)
                                .foregroundStyle(page == selected ? Color.primary : Color.secondary)
                                .overlay(alignment: .bottom) {
                                    if page == selected { Capsule().fill(Color.ovateo).frame(height: 3) }
                                }
                        }
                        .buttonStyle(.plain).id(page)
                        .accessibilityAddTraits(page == selected ? .isSelected : [])
                    }
                }.padding(.horizontal, 20)
            }.scrollIndicators(.hidden)
            .overlay(alignment: .bottom) { Divider() }
            .onChange(of: selected, initial: true) { _, page in bar.scrollTo(page, anchor: .center) }
        }
    }
}

struct FootballLocks: View {
    let rows: [Record]
    var body: some View {
        if !rows.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                Label("Nur für Berechtigte", systemImage: "lock.fill").font(.headline)
                ForEach(Array(Set(rows.compactMap { $0["teaser"].string.nonempty })).sorted(), id: \.self) {
                    Text($0).font(.subheadline)
                }
            }.frame(maxWidth: .infinity, alignment: .leading).padding().background(.quaternary, in: .rect(cornerRadius: 16))
        }
    }
}

private struct ReadingSettings: View {
    let issue: FootballIssue
    let save: (FootballPreferences) async throws -> Void
    @State private var preferences: FootballPreferences
    @Environment(\.dismiss) private var dismiss
    @State private var busy = false
    @State private var error: String?
    init(issue: FootballIssue, save: @escaping (FootballPreferences) async throws -> Void) {
        self.issue = issue
        self.save = save
        _preferences = State(initialValue: FootballPreferences(issue))
    }
    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Stepper("Bis Folge \(preferences.episode)", value: $preferences.episode, in: 1...1_000_000)
                    if preferences.episode != issue.frame["episode"].number {
                        Button("Bei dieser Ausgabe weiterlesen") { preferences.episode = issue.frame["episode"].number }
                    }
                    if !issue.retained { Toggle("Zu Favoriten hinzufügen", isOn: $preferences.favorite) }
                } header: { Text(issue.book.name) } footer: {
                    Text("Der Lesestand gilt auch im Web. Spätere Folgen bleiben verborgen. Erhöhe die Nummer, sobald du weiterlesen möchtest.")
                }
                if !issue.retained {
                    Section("Mitteilungen") {
                        topic("edition", "Neue Ausgaben")
                        topic("result", "Ergebnisse")
                        topic("sponsor", "Patenschaften")
                        topic("digest", "Zusammenfassung")
                        topic("push", "Auch als Push-Mitteilung")
                    }
                }
            }
            .navigationTitle("Lesestand und Hinweise").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Speichern") {
                        busy = true
                        Task {
                            defer { busy = false }
                            do { try await save(preferences); dismiss() }
                            catch { self.error = error.localizedDescription }
                        }
                    }
                }
            }
            .disabled(busy).interactiveDismissDisabled(busy).problem($error)
        }
    }
    private func topic(_ value: String, _ label: String) -> some View {
        Toggle(label, isOn: Binding(get: { preferences.topics.contains(value) }, set: { enabled in
            if enabled { preferences.topics.insert(value) } else { preferences.topics.remove(value) }
        }))
    }
}

private extension Record {
    var footballAlbumID: String { self["stand"].string }
}

struct FootballLibrary: View {
    #if os(macOS)
    var before: String?
    static func path(_ before: String?) -> String {
        guard let before, UUID(uuidString: before) != nil else { return "/fm/library" }
        return "/fm/library?before=" + before.segment
    }
    #endif
    @State private var resource = MemberResource()
    @Environment(Session.self) private var session
    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 22) {
                NavigationLink {
                    FootballDiscovery()
                } label: {
                    Label("Vereinshefte entdecken", systemImage: "newspaper")
                        .font(.headline).frame(maxWidth: .infinity, minHeight: 30)
                }.buttonStyle(.borderedProminent).controlSize(.large)
                if let issue = resource.problem { Retry(error: issue) { await refresh() } }
                if let library = resource.value {
                    #if os(macOS)
                    if session.member != nil {
                        PersonalClub(data:library["personal"],refresh:refresh)
                        ClubLibraryActivity(library: library, reload: refresh)
                    }
                    #endif
                    let books = library["books"].array
                    let albums = library["albums"].array
                    let cards = library["entries"].array.filter { $0["card"].exists || $0["kind"].string == "lineup" }
                    if !books.isEmpty {
                        Text("Weiterlesen").font(.title2.bold())
                        ForEach(books.sorted { $0["favorite"].bool && !$1["favorite"].bool }, id: \.id) { book in
                            FootballBookTile(book: book)
                        }
                    } else if albums.isEmpty {
                        ContentUnavailableView("Noch kein Heft gespeichert", systemImage: "bookmark",
                            description: Text("Öffne ein Heft und speichere deinen Lesestand, um hier weiterzulesen."))
                    }
                    if !albums.isEmpty {
                        Text("Meine Sammelalben").font(.title2.bold())
                        ForEach(albums, id: \.footballAlbumID) { item in
                            NavigationLink {
                                FootballAlbumView(handle: item["handle"].string, slug: item["slug"].string,
                                    stand: item["stand"].string, collectedOnly: true)
                            } label: {
                                HStack {
                                    MemberRow(title: item.name, subtitle: item["season"].string + " · @" + item["handle"].string,
                                        detail: "Folge \(item["episode"].number) · \(FootballIssue.date(item["day"].string))",
                                        icon: "rectangle.stack.fill")
                                    Spacer()
                                    Image(systemName: "chevron.right").font(.caption.bold()).foregroundStyle(.secondary)
                                }
                                .contentShape(Rectangle())
                            }.buttonStyle(.plain)
                        }
                    }
                    if !cards.isEmpty {
                        Text("Meine Beiträge").font(.title2.bold())
                        ForEach(cards, id: \.id) { item in
                            if let book = books.first(where: { $0.id == item["book_id"].string }) {
                                FootballContribution(book: book, item: item)
                            }
                        }
                    }
                    #if os(macOS)
                    if let next = library["before"].string.nonempty, UUID(uuidString: next) != nil, next != before {
                        NavigationLink("Ältere Beiträge") { FootballLibrary(before: next) }
                    }
                    #endif
                } else if resource.loading { ProgressView().frame(maxWidth: .infinity) }
            }
            .padding().frame(maxWidth: 710).frame(maxWidth: .infinity)
        }
        .task { await refresh() }
        .refreshable { await refresh() }
    }
    private func refresh() async {
        #if os(macOS)
        await resource.fetch(Self.path(before), session.api)
        #else
        await resource.fetch("/fm/library", session.api)
        #endif
    }
}

private struct FootballContribution: View {
    let book: Record
    let item: Record
    var body: some View {
        let card = item["card"]
        let lineup = item["kind"].string == "lineup"
        let target = lineup ? item["snapshot_id"].string : card["stand"].string
        let title = lineup ? "Meine Elf · " + item["body"]["formation"].string : card.name
        NavigationLink {
            FootballReader(handle: book["handle"].string, slug: book["slug"].string,
                           requested: target, start: lineup ? .eleven : .journal,
                           entry: lineup ? item.id : nil)
        } label: {
            HStack {
                MemberRow(title: title, subtitle: book.name, detail: detail,
                          icon: lineup ? "tshirt.fill" : "checkmark.seal.fill")
                Spacer()
                Image(systemName: "chevron.right").font(.caption.bold()).foregroundStyle(.secondary)
            }.contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
    private var detail: String {
        let card = item["card"]
        if let outcome = card["outcome"].string.nonempty { return outcome }
        if let score = card["points"].raw as? Int { return score == 1 ? "1 Punkt" : "\(score) Punkte" }
        return item["created_at"].date
    }
}

struct FootballDiscovery: View {
    @Environment(Session.self) private var session
    @State private var resource = MemberResource()
    @State private var search = ""
    var body: some View {
        ScrollView {
            LazyVStack(spacing: 20) {
                if let error = resource.problem { Retry(error: error) { await load() } }
                if let library = resource.value {
                    let matches = library.items.filter {
                        search.isEmpty || $0.name.localizedStandardContains(search) ||
                            $0["handle"].string.localizedStandardContains(search)
                    }
                    if matches.isEmpty {
                        ContentUnavailableView("Keine Hefte gefunden", systemImage: "newspaper")
                    }
                    ForEach(matches, id: \.id) { item in FootballBookTile(book: item) }
                } else if resource.loading { ProgressView() }
            }
            .padding().frame(maxWidth: 710).frame(maxWidth: .infinity)
        }
        .navigationTitle("Vereinshefte")
        .searchable(text: $search, prompt: "Heft oder Creator suchen")
        .task { await load() }
        .refreshable { await load() }
    }
    private func load() async { await resource.fetch("/fm/index", session.api) }
}

private struct FootballBookTile: View {
    let book: Record
    var body: some View {
        NavigationLink {
            FootballView(handle: book["handle"].string, slug: book["slug"].string)
        } label: {
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    if book["favorite"].bool {
                        Image(systemName: "star.fill").foregroundStyle(FootballIssue.gold).accessibilityLabel("Favorit")
                    }
                    Spacer()
                    if book["episode"].number > 0 {
                        Text("Folge \(book["episode"].number)").font(.caption.bold())
                            .padding(.horizontal, 12).padding(.vertical, 7).background(.black.opacity(0.6), in: Capsule())
                    }
                }
                Spacer(minLength: 68)
                Text("@" + book["handle"].string).font(.subheadline.bold()).foregroundStyle(FootballIssue.gold)
                HStack {
                    Text(book.name).font(.title.bold().width(.condensed)).multilineTextAlignment(.leading)
                    Spacer()
                    Image(systemName: "arrow.up.right")
                }
            }
            .padding(18).frame(maxWidth: .infinity, minHeight: 196, alignment: .bottomLeading).foregroundStyle(.white)
            .background {
                GeometryReader { box in
                    ClubPhoto(id: book["cover"].string.nonempty) {
                        PitchLines().stroke(.white.opacity(0.34), lineWidth: 1.5)
                            .rotationEffect(.degrees(-16)).scaleEffect(1.4)
                    }
                    .frame(width: box.size.width, height: box.size.height)
                    .background(Color.ovateo)
                    .overlay(LinearGradient(colors: [.black.opacity(0.1), .clear, FootballIssue.night.opacity(0.87), FootballIssue.night],
                                            startPoint: .top, endPoint: .bottom))
                }
            }
            .clipShape(.rect(cornerRadius: 18))
        }
        .buttonStyle(.plain)
    }
}
