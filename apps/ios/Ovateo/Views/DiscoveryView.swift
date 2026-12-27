import SwiftUI

struct DiscoveryView: View {
    @Environment(Session.self) private var session
    @Environment(Community.self) private var community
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
                }.contentMargins(.horizontal, 16, for: .scrollContent)
                if results.loaded && results.items.isEmpty {
                    EmptyPanel(icon: "magnifyingglass", title: "Keine Treffer", detail: "Ändere den Suchbegriff oder wähle ein anderes Thema.")
                }
                ForEach(results.items) { creator in CreatorCard(creator: creator) }
                PageEnd(page: results, path: path)
            }.padding(.vertical, 12).frame(maxWidth: .infinity)
        }
        .canvas().navigationTitle("Entdecken")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                NavigationLink {
                    BrandMarketView()
                } label: {
                    Label("Marken-Marktplatz", systemImage: "briefcase")
                        .overlay(alignment: .topTrailing) {
                            if community.partnerships.unread { Circle().fill(.red).frame(width: 9, height: 9) }
                        }
                }
                .accessibilityValue(community.partnerships.unread ? "Neue Aktivität" : "")
                .accessibilityIdentifier("brand-market")
            }
        }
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
            }.buttonStyle(.plain).accessibilityIdentifier("creator-card")
            HStack {
                NavigationLink(value: creator) {
                    Text("@\(creator.handle)").font(.subheadline).lineLimit(1)
                }.foregroundStyle(.secondary)
                Spacer()
                FollowButton(creator: creator)
            }.padding(.horizontal, 16).padding(.vertical, 12)
            Divider()
        }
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
                .background(Color(uiColor: .systemBackground), in: Circle())
                .overlay(Circle().stroke(Color(uiColor: .systemBackground), lineWidth: 4))
                .padding(.leading, 18)
            if creator.isMember {
                Text(creator.membership ?? "Mitglied").font(.caption.bold())
                    .padding(.horizontal, 12).padding(.vertical, 7).background(.regularMaterial, in: Capsule())
                    .frame(maxWidth: .infinity, alignment: .trailing).padding(.trailing, 12).padding(.bottom, 36)
            }
        }
    }
}
