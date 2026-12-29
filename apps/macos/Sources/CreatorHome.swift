import SwiftUI

struct HomeNavigation: View {
    let tabs: [HomeTab]
    let jump: (HomeKind) -> Void
    var body: some View {
        if !tabs.isEmpty {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    ForEach(Array(tabs.enumerated()), id: \.offset) { _, tab in
                        if tab.kind == .link, let url = tab.address {
                            Link(destination: url) { Label(tab.title, systemImage: "arrow.up.right") }
                                .help(url.absoluteString)
                        } else {
                            Button(LocalizedStringKey(tab.title)) { jump(tab.kind) }
                        }
                    }
                }.buttonStyle(.bordered).controlSize(.large)
            }
        }
    }
}

struct HomeText: View {
    let part: HomePart
    var body: some View {
        switch part.kind {
        case .about:
            Text(part.text).lineSpacing(4).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading)
        case .events:
            ForEach(part.entries) { entry in
                HStack(alignment: .firstTextBaseline, spacing: 16) {
                    Label(ProfileDate.label(entry.date), systemImage: "calendar").monospacedDigit().foregroundStyle(
                        .secondary)
                    Text(entry.title).font(.headline).textSelection(.enabled)
                }.frame(maxWidth: .infinity, alignment: .leading)
            }
        case .faq:
            ForEach(part.entries) { entry in
                DisclosureGroup {
                    Text(entry.answer).frame(maxWidth: .infinity, alignment: .leading).textSelection(.enabled).padding(
                        .vertical, 6)
                } label: {
                    Text(entry.title).font(.headline)
                }
            }
        default: EmptyView()
        }
    }
}

struct CreatorHome: View {
    let profile: CreatorProfile
    let scroll: ScrollViewProxy
    let open: (OfferRoute) -> Void
    private var page: Record { profile.page }
    private var layout: HomeLayout { HomeLayout(page["page"]) }
    private func offers(_ kind: HomeKind) -> CreatorProfile {
        var data = page.object
        for offer in OfferKind.allCases where !kind.offers.contains(offer) { data[offer.rawValue] = nil }
        if kind != .offers { data["tips_enabled"] = false }
        return CreatorProfile(creator: profile.creator, page: Record(data))
    }
    var body: some View {
        let home = layout
        let parts = home.published(page)
        let tabs = home.menu(parts, banner: page["theme"]["layout"].string == "banner")
        HomeNavigation(tabs: tabs) { target in
            withAnimation { scroll.scrollTo(target, anchor: .top) }
        }.padding(.horizontal, 16)
        ForEach(parts, id: \.kind) { part in
            VStack(alignment: .leading, spacing: 14) {
                if part.kind != .courses {
                    Text(LocalizedStringKey(part.name)).font(.title2.bold()).padding(.horizontal, 16)
                        .accessibilityAddTraits(.isHeader)
                }
                contents(part)
            }.padding(.vertical, 9).id(part.kind)
        }
    }
    @ViewBuilder private func contents(_ part: HomePart) -> some View {
        switch part.kind {
        case .offers, .shop, .courses:
            ProfileOffers(profile: offers(part.kind), open: open, heading: part.kind == .courses ? part.name : nil)
        case .about, .events, .faq: HomeText(part: part).padding(.horizontal, 16)
        case .posts:
            PublishedPosts(profile: profile, display: PostAppearance(page["theme"]["post_display"]))
        case .wishlist:
            NavigationLink {
                PublicWishes(creator: page["creator"], list: page["wishlist"])
            } label: {
                Label("Wünsche ansehen", systemImage: "gift")
            }.padding(.horizontal, 16)
        case .goal:
            let goal = page["funding_goal"]
            VStack(alignment: .leading, spacing: 9) {
                Text(goal.name).font(.headline)
                Text(goal["text"].string).textSelection(.enabled)
                let target = goal["target_minor"].number
                ProgressView(value: Double(min(goal["raised_minor"].number, target)), total: Double(max(1, target)))
                HStack {
                    Text(money(goal, "raised_minor") + " / " + money(goal, "target_minor")).fontWeight(.semibold)
                    Spacer()
                    Label(String(goal["supporters"].number), systemImage: "person.2")
                }
            }.padding(16).background(.quaternary.opacity(0.45), in: .rect(cornerRadius: 14)).padding(.horizontal, 16)
        case .recommendations:
            Records(page["recommendations"].array) { item in CreatorRecommendation(row: item).padding(.horizontal, 16) }
        default: EmptyView()
        }
    }
    private func money(_ goal: Record, _ key: String) -> String {
        Record(["amount_minor": goal[key].number, "currency": goal["currency"].string]).money
    }
}
