import SwiftUI

/// Uses the same layout and block ordering as Studio. Only this public surface
/// has destinations that can follow, purchase, unlock, contact or record clicks.
struct PublicLinkDirectory: View {
    let handle: String
    let slug: String
    @Environment(Session.self) private var session
    @State private var resource = MemberResource()
    @State private var posts: [Record] = []
    @State private var form: LinkFormTarget?
    @AppStorage(MacLanguage.preference) private var language = ""
    private var base: String { "/creators/" + handle.segment }
    private var locale: String? { MacLanguage.supported(language) ?? session.member?.locale }
    private var path: String { Routes.query(base, [("page", "links"), ("slug", slug), ("locale", locale)]) }

    private struct LinkFormTarget: Identifiable {
        let block: Record
        var id: String { block.id }
    }

    var body: some View {
        Group {
            if let error = resource.problem { Retry(error: error) { await load() } }
            else if let data = resource.value, let creator = try? data["creator"].decode(Creator.self) {
                let settings = data["page"]["settings"]
                if let target = Record(["url":settings["redirect_url"].string]).mediaURL {
                    // Never launch an arbitrary third-party app automatically on receipt of a deep link.
                    ContentUnavailableView {
                        Label(creator.name, systemImage: "arrow.up.right.square")
                    } description: {
                        Text(target.absoluteString).textSelection(.enabled)
                    } actions: {
                        Link("Link öffnen", destination: target).buttonStyle(.borderedProminent)
                        NavigationLink("Zur ganzen Seite", value: creator)
                    }
                } else {
                    GeometryReader { geometry in
                        directory(data, creator, desktop: geometry.size.width >= 620)
                    }.creatorVisit(.links(handle, slug))
                }
            } else if resource.value != nil {
                ContentUnavailableView("Link nicht mehr verfügbar", systemImage: "link")
            } else { ProgressView() }
        }
        .task(id: path) { await load() }
        .refreshable { await load() }
        .sheet(item: $form) { LinkGuestForm(block: $0.block) }
    }

    private func load() async {
        posts = []
        await resource.fetch(path, session.api)
        guard !Task.isCancelled, let data = resource.value,
              data["page"]["settings"]["redirect_url"].string.isEmpty,
              data["page"]["sections"].array.contains(where: { $0["kind"].string == "posts" && $0["is_visible"].bool })
        else { return }
        let list = Routes.query(base + "/posts", [("limit", "3"), ("locale", locale)])
        let fetched = try? await session.api.record(list)
        if !Task.isCancelled { posts = fetched?.items ?? [] }
    }

    private func directory(_ data: Record, _ creator: Creator, desktop: Bool) -> some View {
        let page = data["page"]
        let sections = page["sections"].array
        let settings = page["settings"]
        let style = LinkPreviewStyle(settings: settings, theme: data["theme"], desktop: desktop)
        let contents = LinkPreviewDirectory(blocks: sections, page: data, posts: posts,
                                             tools: !settings["hide_tools"].bool, publicPage: true)
        let share = LinkStudioRoute.address(handle, slug: slug, site: data["url"].string)
        let key = [session.member?.id ?? "guest", creator.id, page.id.nonempty ?? slug].joined(separator: ".")
        return LinkPreviewSurface(
            creator: data["creator"], directory: contents, style: style,
            live: { item in AnyView(entry(item, data: data, creator: creator, style: style, url: share)) },
            liveHeader: { AnyView(header(creator, sections: sections, home: !settings["hide_home"].bool)) },
            liveFooter: { AnyView(footer(data["theme"])) }, storageKey: key, shareURL: share
        ).id(key)
    }

    private func header(_ creator: Creator, sections: [Record], home: Bool) -> some View {
        VStack(spacing: 8) {
            HStack {
                FollowButton(creator: creator)
                if home {
                    NavigationLink(value: creator) {
                        Label("Zur ganzen Seite", systemImage: "house").padding(.horizontal, 12).padding(.vertical, 8)
                            .overlay(Capsule().strokeBorder(.secondary.opacity(0.4)))
                    }.buttonStyle(.plain)
                }
            }
            ForEach(sections.filter { $0["kind"].string == "socials" && $0["is_visible"].bool }, id: \.id) { section in
                CreatorChannels(channels: CreatorChannel.links(section["content"]["items"].array), blockID: section.id)
            }
        }
    }

    private func footer(_ theme: Record) -> some View {
        HStack(spacing: 14) {
            NavigationLink("Impressum") { LegalView(name: "impressum") }
            NavigationLink("Datenschutz") { LegalView(name: "datenschutz") }
            if !theme["hide_platform_badge"].bool {
                NavigationLink("Ovateo") { PlatformHome() }
            }
        }.buttonStyle(.plain).font(.caption).padding(.vertical, 10)
    }

    @ViewBuilder private func entry(_ item: LinkPreviewDirectory.Item, data: Record, creator: Creator,
                                    style: LinkPreviewStyle, url: URL?) -> some View {
        let id = String(item.id.prefix { $0 != "/" })
        let block = Record(["id": id, "kind": item.kind, "content": item.data.raw] as [String: Any])
        let label = LinkPreviewBlock(item: item, creator: data["creator"], style: style)
        if let kind = OfferKind(rawValue: item.kind) {
            NavigationLink {
                List { OfferSection(creator: data["creator"], kind: kind.payment, item: item.data) }
                    .navigationTitle(item.data.name)
            } label: { label }.buttonStyle(.plain).creatorClick(id)
        } else {
            switch item.kind {
            case "link" where item.data["lock"].string == "follow" && item.data.mediaURL == nil:
                NavigationLink { FollowLanding(handle: handle) } label: { label }.buttonStyle(.plain)
            case "link" where item.data["lock"].exists && item.data.mediaURL == nil:
                LockedLink(block: block).linkPreviewTile(style)
            case "folder", "link", "spotlight", "embed":
                if let destination = item.data.mediaURL {
                    if let target = Routes.marketLink(destination.absoluteString) {
                        NavigationLink { PartnershipDestination(url: target) } label: { label }.buttonStyle(.plain).creatorClick(id)
                    } else if Routes.allowed(destination) {
                        NavigationLink { LinkedContent(url: destination, title: item.data.name) } label: { label }
                            .buttonStyle(.plain).creatorClick(id)
                    } else if !Routes.belongsToOvateo(destination) || Routes.sponsoringPortal(destination) {
                        Link(destination: destination) { label }.buttonStyle(.plain).help(destination.absoluteString).creatorClick(id)
                    }
                }
            case "tip": WebsiteTipChoices(creator: data["creator"]).creatorClick(id)
            case "posts":
                NavigationLink {
                    ArticleView(handle: handle, slug: item.data["slug"].string, focusComments: false)
                } label: { label }.buttonStyle(.plain).creatorClick(id)
            case "form", "booking":
                Button { form = LinkFormTarget(block: block) } label: { label }.buttonStyle(.plain).creatorClick(id)
            case "follow":
                NavigationLink { FollowLanding(handle: creator.handle) } label: { label }.buttonStyle(.plain).creatorClick(id)
            case "contact", "pictures", "dates", "code", "countdown":
                LinkElement(block: block, page: url).linkPreviewTile(style)
            default: label
            }
        }
    }
}
