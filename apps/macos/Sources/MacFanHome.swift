import SwiftUI

/// Resolve the web filter keys without passing arbitrary query fields to the API.
struct FanLink {
    private let items: [URLQueryItem]

    init(_ url: URL?) {
        var parts = url.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: true) }
        // Web URLSearchParams writes spaces as + and literal plus signs as %2B.
        let query = parts?.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%20")
        parts?.percentEncodedQuery = query
        items = parts?.queryItems ?? []
    }

    subscript(key: String) -> String? {
        items.first { $0.name == key }?.value?.trimmingCharacters(in: .whitespacesAndNewlines).nonempty
    }

    var query: String { String((self["suche"] ?? "").prefix(100)) }
    var cursor: String? { self["cursor"].flatMap { $0.utf8.count <= 1024 ? $0 : nil } }
    var topic: String? {
        guard let key = self["thema"] else { return nil }
        return Topic.allCases.first { $0.rawValue.components(separatedBy: ",").first == key }?.rawValue
    }
}

struct FanSuggestions: Decodable {
    let newest: [Creator]
    let popular: [Creator]

    @MainActor static func load(_ api: API) async throws -> Self {
        do { return try await api.get("/feed/creators") }
        catch {
            try Task.checkCancellation()
            // Older installations only return a single suggestion list.
            let page: Page<Creator> = try await api.get("/creators?suggested=true&limit=6")
            return FanSuggestions(newest: [], popular: page.items)
        }
    }
}

struct HomeView: View {
    @Environment(Session.self) private var session
    @Environment(Community.self) private var community
    @State private var feed = Paged<FeedEntry>()
    @State private var suggestions: FanSuggestions?
    @State private var error: String?
    @State private var cursor: String?
    let discover: () -> Void

    init(initialURL: URL? = nil, discover: @escaping () -> Void) {
        _cursor = State(initialValue: FanLink(initialURL).cursor)
        self.discover = discover
    }

    private var feedPath: String { Routes.query("/feed", [("limit", "10"), ("cursor", cursor)]) }
    private var online: [Creator] { community.creators.filter { $0.online == true } }

    var body: some View {
        GeometryReader { geo in
            let compact = geo.size.width < 860
            ScrollView {
                HStack(alignment: .top, spacing: 26) {
                    LazyVStack(alignment: .leading, spacing: 16) {
                        if let issue = community.loadError { Retry(error: issue) { await community.reload() } }
                        if !online.isEmpty {
                            Text("Jetzt online").font(.headline)
                            CreatorStrip(creators: online)
                        }
                        if compact { recommendations(compact: true) }
                        HStack {
                            Text("Neue Beiträge").font(.title.bold())
                            Spacer()
                            if cursor != nil { Button("Neueste Beiträge") { cursor = nil } }
                            Button("Alle entdecken", action: discover)
                        }
                        if feed.loaded && feed.items.isEmpty {
                            EmptyPanel(icon: "sparkles", title: community.creators.isEmpty ? "Dein Feed beginnt hier" : "Du bist auf dem Laufenden",
                                       detail: "Hier erscheinen neue Beiträge der Creator, denen du folgst.")
                        }
                        ForEach(feed.items) { item in
                            PostCard(creator: item.creator, post: item.post).padding(.top, 16).deskSurface()
                        }
                        PageEnd(page: feed, path: feedPath)
                    }
                    .frame(maxWidth: .infinity)
                    if !compact {
                        VStack(alignment: .leading, spacing: 22) {
                            recommendations(compact: false)
                            if !community.creators.isEmpty {
                                creatorGroup("Meine Creator", icon: "person.2", creators: community.creators, compact: false)
                            }
                        }.frame(width: min(308, geo.size.width * 0.30))
                    }
                }
                .padding(24).frame(maxWidth: 1240).frame(maxWidth: .infinity)
            }
        }
        .canvas()
        .task(id: "\(session.revision)-\(community.feedRevision)-\(feedPath)") { await load() }
        .refreshable { await community.reload(); await load(); await community.refreshBadges() }
    }

    @ViewBuilder private func recommendations(compact: Bool) -> some View {
        if let suggestions {
            creatorGroup("Neu auf Ovateo", icon: "sparkles", creators: suggestions.newest, compact: compact)
            creatorGroup("Beliebt", icon: "heart", creators: suggestions.popular, compact: compact)
        }
        if let error { Retry(error: error) { await loadSuggestions() } }
    }

    @ViewBuilder private func creatorGroup(_ title: LocalizedStringKey, icon: String, creators: [Creator], compact: Bool) -> some View {
        if !creators.isEmpty {
            VStack(alignment: .leading, spacing: 14) {
                Label(title, systemImage: icon).font(.headline).foregroundStyle(.primary).labelStyle(.titleAndIcon)
                if compact {
                    CreatorStrip(creators: creators)
                } else {
                    ForEach(creators) { creator in
                        NavigationLink(value: creator) {
                            HStack(spacing: 10) {
                                Avatar(creator: creator, size: 37)
                                VStack(alignment: .leading, spacing: 3) {
                                    Text(creator.name).fontWeight(.semibold)
                                    Text("@" + creator.handle).font(.callout).foregroundStyle(.secondary)
                                }.lineLimit(1)
                                Spacer()
                                Image(systemName: "chevron.right").font(.caption).foregroundStyle(.tertiary)
                            }.contentShape(Rectangle())
                        }.buttonStyle(.plain)
                    }
                }
            }.padding(16).deskSurface()
        }
    }

    private func loadSuggestions() async {
        do {
            let value = try await FanSuggestions.load(session.api)
            try Task.checkCancellation()
            suggestions = value
            error = nil
        } catch { if !Task.isCancelled { self.error = error.localizedDescription } }
    }

    private func load() async {
        async let posts: Void = feed.fetch(session.api, path: feedPath)
        await loadSuggestions()
        await posts
    }
}

extension Post {
    var inlineMedia: [Media] {
        guard hasAccess else { return [] }
        return media.filter {
            ["audio", "video", "file"].contains($0.kind) && ($0.status == nil || $0.status == "ready")
        }
    }
}

extension Post.Media {
    var nativeItem: Record {
        Record(["id": id, "kind": kind, "title": title ?? "", "file_name": fileName ?? "",
                "progress_ms": progressMs ?? 0,
                "chapters": (chapters ?? []).map { ["starts_at_ms": $0.startsAtMs, "title": $0.title] as [String: Any] },
                "captions": (captions ?? []).map { ["id": $0.id, "language": $0.language, "label": $0.label] }] as [String: Any])
    }
}

struct MacSystemMessages: View {
    struct Message: Decodable, Identifiable {
        let id, body, severity: String
        let endsAt: String?
    }

    @Environment(Session.self) private var session
    @Environment(\.scenePhase) private var scenePhase
    @State private var messages: [Message] = []

    private var banners: some View {
        VStack(spacing: 0) {
            ForEach(messages) { message in
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Image(systemName: message.severity == "info" ? "info.circle.fill" : "exclamationmark.triangle.fill")
                        .foregroundStyle(color(message))
                    Text(message.body).textSelection(.enabled)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                .font(.callout.weight(.medium)).padding(.vertical, 9).padding(.horizontal, 18)
                .background(color(message).opacity(0.1))
            }
        }
    }

    var body: some View {
        VStack(spacing: 0) {
            if !messages.isEmpty {
                ViewThatFits(in: .vertical) {
                    banners.fixedSize(horizontal: false, vertical: true)
                    ScrollView { banners }
                }.frame(maxHeight: 126)
            }
        }
        .task(id: "\(session.revision)-\(scenePhase)") {
            guard scenePhase == .active else { return }
            do {
                let result: Page<Message> = try await session.api.get("/system-messages")
                try Task.checkCancellation()
                messages = result.items
                while let next = messages.compactMap({ $0.endsAt?.apiDate }).min() {
                    try await Task.sleep(for: .seconds(max(0, next.timeIntervalSinceNow)))
                    messages.removeAll { ($0.endsAt?.apiDate ?? .distantFuture) <= Date() }
                }
            } catch { if !Task.isCancelled { messages = [] } }
        }
    }

    private func color(_ message: Message) -> Color {
        switch message.severity {
        case "warning": .orange
        case "critical": .red
        default: .ovateo
        }
    }
}
