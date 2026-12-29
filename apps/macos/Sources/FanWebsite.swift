import SwiftUI

/// Preview navigation stays in the selected audience and has no checkout action.
struct FanWebsite: View {
    let profile: CreatorProfile
    let audience: PreviewAudience
    let root: String
    let source: URL?
    let list: (String?) -> Void
    @State private var destination = ""
    @State private var stack = [String]()
    @State private var books = MemberResource()
    @Environment(Session.self) private var session
    @Environment(\.openURL) private var openURL
    private var website: Record { profile.page["website"] }
    private var site: Record { website["site"] }
    private var targets: [Record] { website["targets"].array }
    private var context: WebsiteContext {
        WebsiteContext(
            site: site, targets: targets, profile: profile, episodes: profile.page["episodes"].array, books: books.rows,
            preview: true)
    }
    static func selected(_ site: Record, source: URL?) -> String {
        let page = FanLink(source)["seite"] ?? ""
        if let key = WebsiteSchema.resolve(site, page) { return key }
        if let match = site["targets"].array.first(where: {
            $0["path"].string == "/" + page && $0.siteKey.hasPrefix("tier:")
        }) {
            return match.siteKey
        }
        return page.isEmpty ? "page:home" : ""
    }
    private var key: String { destination.nonempty ?? Self.selected(website, source: source) }
    private var target: Record { targets.first { $0.siteKey == key } ?? Record() }
    private var area: String { key.hasPrefix("tier:") ? "club" : String(key.dropFirst(4)) }
    var body: some View {
        VStack(spacing: 0) {
            if !stack.isEmpty {
                HStack {
                    Button("Zurück", systemImage: "chevron.backward") { destination = stack.removeLast() }
                    Spacer()
                }.padding(10)
            }
            content.id(key)
        }.task { await books.fetch("/fm/index?handle=" + profile.creator.handle.segment, session.api) }
    }
    @ViewBuilder private var content: some View {
        if key.hasPrefix("page:") || key.hasPrefix("anchor:") {
            let parts = key.components(separatedBy: ":")
            let anchor = parts.count > 2 ? parts[2] : destination.isEmpty ? source?.fragment : nil
            WebsiteCanvas(
                context: context, pageID: parts[1], fragment: anchor, navigate: go, showProfile: { list(nil) })
        } else if ["hub:club", "hub:shop", "hub:courses"].contains(key) || key.hasPrefix("tier:") {
            ScrollView {
                WebsiteOffers(
                    profile: profile, area: area, options: site["hubs"][area], open: { _ in },
                    previewTargets: key.hasPrefix("tier:") ? [target] : targets
                ).padding(18)
            }
        } else if let item = Self.detail(target) {
            FanDetail(root: root, audience: audience, target: item.kind, slug: item.slug)
        } else {
            ContentUnavailableView("Bereich nicht verfügbar", systemImage: "rectangle.slash")
        }
    }
    static func detail(_ target: Record) -> (kind: String, slug: String)? {
        let path = target["path"].string.split(separator: "/")
        guard path.count == 2,
            let kind = ["beitrag": "posts", "produkt": "products", "kurs": "courses", "bundle": "bundles"][
                String(path[0])]
        else { return nil }
        return (kind, String(path[1]))
    }
    private func go(_ next: String) {
        if next == "hub:posts" {
            list("beitraege")
            return
        }
        if next == "profile" || next == "hub:message" {
            list(nil)
            return
        }
        if next.hasPrefix("collection:"), let row = targets.first(where: { $0.siteKey == next }) {
            list(FanLink(URL(string: row["path"].string))["sammlung"])
            return
        }
        if next.hasPrefix("url:") {
            if let url = MacTextFormat.address(String(next.dropFirst(4))) { openURL(url) }
            return
        }
        if next != key {
            stack.append(destination)
            destination = next
        }
    }
}
