import SwiftUI

/// The optional areas of a published website are independent of its custom page blocks.
struct WebsiteExtraLayout {
    let kind: String
    let options: Record
    let appearance: Record
    let width: CGFloat
    init(site: Record, kind: String, width: CGFloat) {
        self.kind = kind
        options = site["hubs"][kind]
        appearance = site["extraStyles"][kind]
        self.width = width
    }
    var columns: Int {
        guard options["view"].string == "grid" else { return 1 }
        let limit = width.isFinite ? Int(min(4, max(1, (width + 14) / 285))) : 1
        return min(limit, max(1, options["cols"].raw as? Int ?? 3))
    }
    static func live(_ page: Record) -> [Record] {
        var seen = Set<URL>()
        return page["live"].array.filter { row in
            guard let url = row.mediaURL, url.scheme == "https", url.host != nil,
                url.user == nil, url.password == nil, seen.insert(url).inserted else { return false }
            return true
        }
    }
}

private struct WebsiteAreaRows<Row: View>: View {
    let layout: WebsiteExtraLayout
    let title: String
    let context: WebsiteContext
    let rows: [Record]
    @ViewBuilder let row: (Record) -> Row
    private var entries: [Record] {
        rows.enumerated().map { index, item in
            item.setting("key", layout.kind + "-" + String(index) + "-" + item.id)
        }
    }
    var body: some View {
        if !rows.isEmpty {
            VStack(alignment: .leading, spacing: 14) {
                if layout.appearance.flag("sectionDivider",context.style["sectionDivider"].bool) { Divider() }
                Text(LocalizedStringKey(title))
                    .font(context.type(layout.appearance.points("titleSize", 24), title:true))
                    .accessibilityAddTraits(.isHeader)
                if layout.options["view"].string == "slider" {
                    WebsiteSlider(rows:entries,block:layout.options,card:card)
                } else {
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible(),spacing:14,alignment:.top),
                                             count:layout.columns),spacing:14) {
                        ForEach(entries,id:\.siteKey) { entry in card(entry) }
                    }
                }
            }.padding(.vertical,context.style.points("gap",24)/2)
        }
    }
    private func card(_ entry: Record) -> some View {
        let style = layout.appearance
        let border = style.flag("cardBorder", context.style["cardBorder"].bool)
        let fill = style.flag("cardBackground",true)
        let shape = RoundedRectangle(cornerRadius:context.radius)
        return row(entry)
            .frame(maxWidth:.infinity,alignment:.leading)
            .padding(border || fill ? 12 : 0)
            .background(context.ink.opacity(fill ? 0.045 : 0),in:shape)
            .overlay { if border {shape.strokeBorder(context.ink.opacity(0.15)).allowsHitTesting(false)} }
            .disabled(context.preview)
    }
}

struct WebsiteExtras: View {
    @Environment(Session.self) private var session
    let context: WebsiteContext
    let profile: CreatorProfile
    let width: CGFloat
    let navigate: (String) -> Void
    private var site: Record { context.site }
    private var page: Record { profile.page }
    private var managed: Set<String> {
        Set(site["managedAreas"].strings + site["pages"].array.flatMap { $0["blocks"].array.map(\.siteKind) })
    }
    private func layout(_ kind:String) -> WebsiteExtraLayout {
        WebsiteExtraLayout(site:site,kind:kind,width:width)
    }
    var body: some View {
        VStack(alignment:.leading,spacing:12){
            if page["sponsoring"].bool {
                NavigationLink {
                    PublicMediaKit(handle: profile.creator.handle, own: session.member?.creatorId == profile.creator.id)
                } label: {
                    Label("Media-Kit & Kooperationen",systemImage:"briefcase")
                }.disabled(context.preview)
            }
            if page["wishlist"]["enabled"].bool && !managed.contains("wishlist") {
                NavigationLink {
                    PublicWishes(creator:page["creator"],list:page["wishlist"])
                } label:{ Label("Wunschliste",systemImage:"gift") }.disabled(context.preview)
            }
            if !context.books.isEmpty && !managed.contains("football") {
                WebsiteSection(block:site["hubs"]["football"].setting("kind","football").setting("title","Vereinshefte"),
                               context:context,width:width,inset:0,navigate:navigate)
            }
            WebsiteAreaRows(layout:layout("episodes"),title:"Serien",context:context,rows:context.episodes) { row in
                EpisodeLinks(handle:profile.creator.handle,items:[row])
            }
            liveArea
            WebsiteAreaRows(layout:layout("recommendations"),title:"Empfehlungen",context:context,rows:page["recommendations"].array) { row in
                CreatorRecommendation(row:row)
            }
            let goal = page["funding_goal"]
            if goal["target_minor"].number > 0 {
                goalArea(goal)
            }
            WebsiteHomeLinks(profile: profile, preview: context.preview, hasHero: WebsiteSchema.homeHero(site) != nil)
        }.frame(maxWidth:.infinity,alignment:.leading)
    }
    @ViewBuilder private var liveArea: some View {
        let rows = WebsiteExtraLayout.live(page)
        if !rows.isEmpty {
            WebsiteAreaRows(layout:layout("live"),title:"Jetzt live",context:context,rows:rows) { row in
                if let url = row.mediaURL {
                    Link(destination:url) {
                        HStack(spacing:10) {
                            Image(systemName:"play.circle.fill").font(.largeTitle).foregroundStyle(context.accent)
                            VStack(alignment:.leading,spacing:4) {
                                Text(row.name.nonempty ?? row["channel"].string).font(context.type(17,title:true)).lineLimit(2)
                                Label(row["platform"].string.capitalized,systemImage:"dot.radiowaves.left.and.right")
                                    .foregroundStyle(.secondary)
                            }
                            Spacer()
                            Image(systemName:"arrow.up.right")
                        }.contentShape(Rectangle())
                    }.buttonStyle(.plain).help(url.host ?? "")
                }
            }
            HStack {
                if page["tips_enabled"].bool {
                    NavigationLink {
                        CheckoutView(creatorID:profile.creator.id,kind:"tip",item:Record(["title":"Trinkgeld"]),
                                     price:Record(["currency":page["creator"]["default_currency"].string]))
                    } label: { Label("Trinkgeld geben",systemImage:"heart.fill") }
                }
                if context.targets.contains(where: { $0.siteKey == "hub:club" }) && !page["tiers"].array.isEmpty && !page["creator"]["membership_tier_id"].exists {
                    Button("Mitglied werden") { navigate("hub:club") }.buttonStyle(.borderedProminent)
                }
            }.disabled(context.preview)
        }
    }
    private func goalArea(_ goal:Record) -> some View {
        let appearance=layout("goal").appearance
        let amount=max(0,goal["raised_minor"].number)
        let target=goal["target_minor"].number
        return VStack(alignment:.leading,spacing:10) {
            if appearance.flag("sectionDivider",context.style["sectionDivider"].bool) { Divider() }
            Text(goal.name).font(context.type(appearance.points("titleSize",24),title:true)).accessibilityAddTraits(.isHeader)
            if !goal["text"].string.isEmpty { Text(goal["text"].string) }
            ProgressView(value: Double(min(amount,target)),total:Double(target))
            Text(Double(amount)/Double(target),format:.percent.precision(.fractionLength(0))).monospacedDigit()
        }.padding(.vertical,12)
    }
}
