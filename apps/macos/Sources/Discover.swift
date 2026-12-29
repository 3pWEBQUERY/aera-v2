import SwiftUI

struct Discover: View {
    @Environment(Session.self) private var session
    @Environment(MacNavigation.self) private var sharedNavigation
    @State private var linkedNavigation: MacNavigation?
    @State private var cursor: String?
    private var navigation: MacNavigation { linkedNavigation ?? sharedNavigation }

    init(initialURL: URL? = nil) {
        if let initialURL {
            let link = FanLink(initialURL)
            let scoped = MacNavigation()
            scoped.query = link.query
            scoped.category = link.topic
            _linkedNavigation = State(initialValue: scoped)
            _cursor = State(initialValue: link.cursor)
        }
    }
    @State private var results = Paged<Creator>()
    @Environment(\.locale) private var locale
    @FocusState private var searching: Bool
    @AppStorage("discover.compact") private var compact = false

    static let topics = ["streamer": "Streaming", "gaming": "Gaming", "video": "Video", "podcast": "Podcast",
        "music": "Musik", "art": "Kunst", "photography": "Fotografie", "education": "Bildung",
        "writing": "Schreiben", "fitness": "Fitness", "coaching": "Coaching", "community": "Community"]
    static func path(query: String, type: String?, cursor: String? = nil) -> String {
        Routes.query("/creators", [("limit", "24"), ("query", String(query.trimmingCharacters(in: .whitespacesAndNewlines).prefix(100))), ("types", type), ("cursor", cursor)])
    }
    private var path: String { Self.path(query: navigation.query, type: navigation.category, cursor: cursor) }
    var body: some View {
        @Bindable var navigation = navigation
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                if navigation.query.isEmpty && navigation.category == nil { DiscoverBanner() }
                HStack(spacing: 14) {
                    Text("Creator").font(.system(size: 24, weight: .bold)).tracking(-0.65)
                    Spacer()
                    HStack(spacing: 7) {
                        Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
                        TextField("Creator suchen", text: $navigation.query)
                            .textFieldStyle(.plain).focused($searching)
                        if !navigation.query.isEmpty {
                            Button("Suche löschen", systemImage: "xmark.circle.fill") { navigation.query = "" }
                                .buttonStyle(.plain).labelStyle(.iconOnly).foregroundStyle(.secondary)
                        }
                    }
                    .padding(.horizontal, 10).frame(minWidth: 130, maxWidth: 260, minHeight: 32)
                    .background(.quaternary.opacity(0.55), in: .rect(cornerRadius: 9))
                    .overlay(RoundedRectangle(cornerRadius: 9).strokeBorder(searching ? Color.ovateo : .secondary.opacity(0.12)))
                    Menu {
                        Button("Alle Themen") { navigation.category = nil }
                        Divider()
                        ForEach(Topic.allCases, id: \.rawValue) { topic in
                            Button { navigation.category = topic.rawValue } label: {
                                if topic.rawValue == navigation.category { Label(localized(topic.label), systemImage: "checkmark") }
                                else { Text(localized(topic.label)) }
                            }
                        }
                        Divider()
                        ForEach((results.types ?? Array(Self.topics.keys)).filter({ Topic(rawValue: $0) == nil }).sorted(by: { label($0) < label($1) }), id: \.self) { key in
                            Button { navigation.category = key } label: {
                                if key == navigation.category { Label(label(key), systemImage: "checkmark") }
                                else { Text(label(key)) }
                            }
                        }
                    } label: { Label(navigation.category.map(label) ?? localized("Alle Themen"), systemImage: "line.3.horizontal.decrease") }
                        .fixedSize().controlSize(.large)
                    Picker("Darstellung", selection: $compact) {
                        Image(systemName: "square.grid.2x2").tag(false).accessibilityLabel("Raster")
                        Image(systemName: "list.bullet").tag(true).accessibilityLabel("Liste")
                    }.pickerStyle(.segmented).labelsHidden().fixedSize().help("Darstellung wechseln")
                }
                HStack {
                    if cursor != nil { Button("Zur ersten Seite") { cursor = nil } }
                    Spacer()
                    NavigationLink { SponsorDirectory() } label: {
                        Label("Marken-Marktplatz", systemImage: "briefcase")
                    }.buttonStyle(.link)
                }
                if results.loaded && results.items.isEmpty && !results.loading {
                    ContentUnavailableView {
                        Label("Keine passenden Creator", systemImage: "magnifyingglass")
                    } description: { Text("Versuche einen anderen Namen oder ändere das Thema.") } actions: {
                        Button("Alle anzeigen") { navigation.query = ""; navigation.category = nil }
                    }.frame(minHeight: 240)
                }
                if compact {
                    LazyVStack(spacing: 0) {
                        ForEach(results.items) { creator in
                            MacCreatorRow(creator: creator, compact: true)
                            Divider()
                        }
                    }
                } else {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 254), spacing: 18)], spacing: 20) {
                        ForEach(results.items) { creator in MacCreatorRow(creator: creator, compact: false) }
                    }
                }
                PageEnd(page: results, path: path)
            }
            .frame(maxWidth: 1460)
            .padding(.horizontal, 28).padding(.top, 18).padding(.bottom, 32)
            .frame(maxWidth: .infinity)
        }
        .background(Color(nsColor: .textBackgroundColor))
        .task(id: path + String(session.revision)) {
            await results.fetch(session.api, path: path, debounce: !navigation.query.isEmpty)
        }
        .onChange(of: navigation.category) { cursor = nil }
        .onChange(of: navigation.query) { cursor = nil }
        .onChange(of: navigation.focusSearch, initial: true) { _, value in
            if value > 0 { searching = true }
        }
    }
    private func localized(_ name: String) -> String {
        MacLanguage.text(name, locale.language.languageCode?.identifier ?? "de")
    }
    private func label(_ topic: String) -> String { (Topic(rawValue: topic)?.label ?? Self.topics[topic]).map(localized) ?? topic.capitalized }
}

private struct DiscoverBanner: View {
    static let photo = Bundle.main.url(forResource: "discover", withExtension: "webp").flatMap { NSImage(contentsOf: $0) }
    var body: some View {
        GeometryReader { geo in
            let narrow = geo.size.width < 710
            ZStack(alignment: .leading) {
                Color(red: 0.62, green: 0.833, blue: 1)
                if let image = Self.photo {
                    Image(nsImage: image).resizable().scaledToFill()
                        .frame(width: geo.size.width * 0.56, height: geo.size.height)
                        .clipped()
                        .mask(LinearGradient(stops: [.init(color: .clear, location: 0), .init(color: .black, location: 0.29)], startPoint: .leading, endPoint: .trailing))
                        .frame(maxWidth: .infinity, alignment: .trailing)
                }
                VStack(alignment: .leading, spacing: 11) {
                    Text("Entdecken").font(.system(size: narrow ? 34 : 45, weight: .bold)).tracking(-1.7)
                    Text("Finde Menschen, die deine Interessen teilen.").font(.system(size: narrow ? 15 : 17, weight: .medium))
                        .lineSpacing(3).frame(maxWidth: narrow ? 220 : 320, alignment: .leading)
                }
                .foregroundStyle(Color(red: 0.025, green: 0.12, blue: 0.265))
                .padding(.leading, narrow ? 26 : 38)
            }
        }
        .frame(height: 198).clipShape(.rect(cornerRadius: 21))
        .accessibilityElement(children: .combine)
    }
}

private struct MacCreatorRow: View {
    let creator: Creator
    let compact: Bool
    @Environment(Session.self) private var session
    @State private var hovered = false
    private var category: String? { creator.creatorTypes?.first.flatMap { Discover.topics[$0] } }
    var body: some View {
        NavigationLink(value: creator) {
            if compact {
                HStack(spacing: 15) {
                    Avatar(creator: creator, size: 54)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(creator.name).font(.headline).lineLimit(1)
                        Text(creator.bio?.nonempty ?? "@" + creator.handle).foregroundStyle(.secondary).lineLimit(1)
                    }
                    Spacer()
                    if let category { Text(category).foregroundStyle(.secondary) }
                    Image(systemName: "chevron.right").foregroundStyle(.tertiary)
                }.padding(12).contentShape(Rectangle()).background(hovered ? Color.ovateo.opacity(0.06) : .clear)
            } else {
                VStack(alignment: .leading, spacing: 0) {
                    CreatorBanner(creator: creator, height: 120)
                    VStack(alignment: .leading, spacing: 6) {
                        Text(creator.name).font(.system(size: 17, weight: .semibold)).lineLimit(1)
                        HStack(spacing: 5) {
                            Text("@" + creator.handle).lineLimit(1).truncationMode(.tail)
                            if let category { Text("·"); Text(category).fixedSize() }
                        }.font(.callout).foregroundStyle(.secondary)
                        Text(creator.bio ?? "").font(.system(size: 13)).lineSpacing(2).lineLimit(2, reservesSpace: true)
                            .foregroundStyle(.primary.opacity(0.77)).padding(.top, 3)
                    }.padding(.horizontal, 17).padding(.top, 11).padding(.bottom, 18)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color(nsColor: .textBackgroundColor))
                .clipShape(.rect(cornerRadius: 17))
                .overlay(RoundedRectangle(cornerRadius: 17).strokeBorder(hovered ? Color.ovateo.opacity(0.7) : .secondary.opacity(0.2)))
                .shadow(color: .black.opacity(hovered ? 0.1 : 0.035), radius: hovered ? 9 : 4, y: 3)
                .contentShape(.rect(cornerRadius: 17))
            }
        }
        .buttonStyle(.plain)
        .onHover { hovered = $0 }
        .accessibilityIdentifier("creator-" + creator.handle)
        .contextMenu {
            if let link = Routes.url(creator.site) {
                ShareLink(item: link)
                Button("Profil-Link kopieren") {
                    NSPasteboard.general.clearContents()
                    NSPasteboard.general.setString(link.absoluteString, forType: .string)
                }
            }
        }
    }
}
