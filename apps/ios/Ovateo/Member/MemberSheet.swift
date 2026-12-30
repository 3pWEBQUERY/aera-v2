import SwiftUI

struct MemberSheet: View {
    let page: Destination
    @State private var community: Community
    @Environment(\.dismiss) private var dismiss
    @Environment(Session.self) private var session

    @MainActor init(page: Destination, session: Session) {
        self.page = page
        _community = State(initialValue: Community(api: session.api, shelf: session.shelf))
    }

    var body: some View {
        @Bindable var community = community
        NavigationStack {
            MemberDetail(url: page.url, title: page.title)
                .navigationDestination(for: Creator.self) { CreatorView(original: $0) }
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Schliessen", systemImage: "xmark") { dismiss() }
                    }
                }
        }
        .memberSurface()
        .environment(community)
        .task { if session.member != nil { await community.reload() } }
        .problem($community.failure)
    }
}

struct MemberDetail: View {
    let url: URL
    let title: String
    @Environment(Session.self) private var session
    var body: some View {
        content.navigationTitle(title).navigationBarTitleDisplayMode(.inline)
    }
    private var parts: [String] {
        var path = url.path(percentEncoded: false).split(separator: "/").map(String.init)
        if let host = url.host, host != Routes.host {
            if host == "help.ovateo.com" { return ["hilfe"] }
            if host == "fm.ovateo.com" { return ["mein-heft"] + path }
            if let handle = host.components(separatedBy: ".").first { path = ["c", handle] + path }
        }
        return path
    }
    @ViewBuilder private var content: some View {
        let route = parts
        let key = route.first ?? ""
        let second = route.dropFirst().first ?? ""
        let third = route.dropFirst(2).first ?? ""
        let slug = route.dropFirst(3).first ?? ""
        let token = second.nonempty ?? url.fragment ?? ""
        switch key {
        #if os(macOS)
        case "uebersicht": HomeView(initialURL: url) { session.open("/entdecken", "Entdecken") }
        case "entdecken": Discover(initialURL: url)
        #else
        case "uebersicht": HomeView { session.open("/entdecken", "Entdecken") }
        case "entdecken": DiscoveryView()
        #endif
        case "kooperationen": PartnershipDestination(url: url)
        case "fan-pass": FanPassView()
        case "bibliothek":
            switch second {
            #if os(macOS)
            case "kurs": CourseReader(id: third, initial: CourseStudy.lessonID(url)).id(url)
            #else
            case "kurs": CourseReader(id: third)
            #endif
            case "produkt": DeliveryView(id: third)
            case "podcasts": PodcastsView()
            #if os(macOS)
            default: LibraryView(initialURL: url)
            #else
            default: LibraryView()
            #endif
            }
        case "leseliste": ReadingListView()
        #if os(macOS)
        case "postfach":
            if second.isEmpty { InboxView() }
            else { ConversationView(id: second == "gruppe" ? third : second, group: second == "gruppe", returnedCheckout: FanLink(url)["kasse"]) }
        case "nachricht": ComposeView(handle: second, returnedCheckout: FanLink(url)["kasse"])
        case "mitteilungen": NoticesView(initialCursor: FanLink(url).cursor)
        case "einwilligung" where second == "ausweis": GuardianReturn()
        #else
        case "postfach":
            if second.isEmpty { InboxView() }
            else { ConversationView(id: second == "gruppe" ? third : second, group: second == "gruppe") }
        case "nachricht": ComposeView(handle: second)
        case "mitteilungen": NoticesView()
        #endif
        #if os(macOS)
        case "konto", "einwilligung": AccountView(section: key == "konto" ? second : "datenschutz", initialCurrency: FanLink(url)["waehrung"])
        #else
        case "konto", "einwilligung": AccountView(section: key == "konto" ? second : "datenschutz")
        #endif
        #if os(macOS)
        case "calls" where second == "neu" && route.count == 4,
             "anfragen" where second == "neu" && route.count == 4:
            MacOfferOrder(url: url)
        case "calls" where (third == "raum" && route.count == 3) || (second == "gruppe" && slug == "raum" && route.count == 4):
            let group = second == "gruppe"
            let id = group ? third:second
            if UUID(uuidString:id) != nil {
                MacRoomEntry(id: id, group: group)
            } else { ContentUnavailableView("Ungültiger Anruflink",systemImage:"video.slash") }
        #endif
        case "mitgliedschaften", "kaeufe", "bestellungen", "anfragen", "calls", "empfehlen", "termin":
            ActivityView(section: key, id: second == "gruppe" ? third : second, group: second == "gruppe", url: url)
        case "c":
            switch third {
            #if os(macOS)
            case "" where route.count == 2:
                CreatorView(original: Creator(id: "", handle: second, name: "@" + second), websiteSource: url)
            case let name where route.count == 3 && WebsiteSchema.subpage(name):
                CreatorView(original: Creator(id: "", handle: second, name: "@" + second), websiteSlug: name, websiteSource: url)
            #else
            case let name where route.count == 3 && SocialLink.isSubpage(name):
                CreatorView(original: Creator(id: "", handle: second, name: "@" + second), socialURL: url)
            case "": CreatorView(original: Creator(id: "", handle: second, name: "@" + second), socialURL: url)
            #endif
            #if os(macOS)
            case "kaufen": BuyLinkDestination(handle: second, target: slug)
            case "produkt", "kurs", "bundle":
                DirectOffer(handle: second, section: third, slug: slug)
            #endif
            case "links": CreatorLinks(handle: second, slug: slug)
            case "beitrag": ArticleView(handle: second, slug: slug, focusComments: url.fragment == "kommentare")
            case "serie": EpisodeView(handle: second, id: slug)
            #if os(macOS)
            case "forum" where slug == "moderation": CommunityDesk(communityHandle:second, initialView: FanLink(url)["ansicht"], initialCursor: FanLink(url).cursor)
            #endif
            #if os(macOS)
            case "forum", "chat":
                ForumView(handle: second, path: Array(route.dropFirst(2)), focusMessage: FanLink(url)["nachricht"], wikiRevision: FanLink(url)["fassung"], source: url)
            #else
            case "forum", "chat":
                ForumView(handle: second, path: Array(route.dropFirst(2)),
                          focusMessage: URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "nachricht" }?.value)
            #endif
            #if os(macOS)
            case "vereinsheft" where ClubPreview.link(url) != nil:
                if let preview = ClubPreview.link(url) {
                    ClubPreview(handle: second, slug: slug, stand: preview.stand, initial: preview.role, source: url)
                }
            #endif
            case "vereinsheft": FootballView(handle: second, slug: slug, source: url)
            default: StoreView(handle: second, section: third, slug: slug, source: url)
            }
        #if os(macOS)
        case "folgen": FollowLanding(handle: second)
        #else
        case "folgen": CreatorView(original:Creator(id:"",handle:second,name:"@" + second))
        #endif
        case "geschenk", "einladung", "warteliste": InvitationView(kind: key, token: token, source: url)
        case "mein-heft", "fm": FootballView(handle: second, slug: third, source: url)
        #if os(macOS)
        case "hilfe": MacHelp(route: HelpRoute(url))
        #else
        case "hilfe": HelpView()
        #endif
        #if os(macOS)
        case "melden" where second.isEmpty: ReportAddress(url: url)
        #endif
        case "melden": ReportView(type: second, id: third)
        case "impressum", "datenschutz", "nutzungsbedingungen", "inhaltsrichtlinie": LegalView(name: key)
        case "v1": List { FileButton(path: String(url.path.dropFirst(3)), title: title) }
        default: ContentUnavailableView("Link nicht mehr verfügbar", systemImage: "link")
        }
    }
}

enum MemberInfo {
    static let values: Record = {
        guard let url = Bundle.main.url(forResource: "MemberInfo", withExtension: "json"),
              let data = try? Data(contentsOf: url), let record = try? Record(data: data) else { return Record() }
        return record
    }()
}

struct DocumentLinks: ViewModifier {
    @Environment(Session.self) private var session
    @State private var document: String?
    func body(content: Content) -> some View {
        content
            .environment(\.openURL, OpenURLAction { url in
                if let key = Routes.document(url) {
                    document = key
                    return .handled
                }
                if Routes.belongsToOvateo(url) {
                    guard session.phase == .signedIn, let target = Routes.memberLink(url.absoluteString) else { return .discarded }
                    session.present(target, "Ovateo")
                    return .handled
                }
                return Routes.secure(url) || url.scheme == "mailto" ? .systemAction : .discarded
            })
            .navigationDestination(item: $document) { LegalView(name: $0) }
    }
}

struct LegalView: View {
    let name: String
    private var page: Record { MemberInfo.values["pages"][name] }
    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 16) {
                Text(page.name).font(.largeTitle.bold())
                Text("Stand vom " + MemberInfo.values["version"].string).font(.caption).foregroundStyle(.secondary)
                paragraph(page["lead"].string)
                Records(page["sections"].array) { section in
                    Text(section.name).font(.title2.bold()).padding(.top, 8)
                    Records(section["body"].array) { block in
                        if !block.string.isEmpty { paragraph(block.string) }
                        Records(block["list"].array) { line in HStack(alignment: .top) { Text("•"); paragraph(line.string) } }
                        Records(block["table"].array) { row in
                            VStack(alignment: .leading) {
                                if let heading = row.array.first { paragraph(heading.string).bold() }
                                if let value = row.array.last { paragraph(value.string) }
                            }
                            Divider()
                        }
                    }
                }
            }.frame(maxWidth: 700).padding(22).textSelection(.enabled)
        }
        .modifier(DocumentLinks())
    }
    private func paragraph(_ value: String) -> Text {
        let text = value.replacingOccurrences(of: "](/", with: "](https://ovateo.com/")
        return Text((try? AttributedString(markdown: text, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace))) ?? AttributedString(text))
    }
}

struct HelpView: View {
    var body: some View {
        List {
            Section("Mitgliedskonto") {
                NavigationLink("Sicherheit und Anmeldung") { AccountView(section: "sicherheit") }
                NavigationLink("Benachrichtigungen") { NotificationSettings() }
                NavigationLink("Datenschutz und Datenexport") { AccountView(section: "datenschutz") }
            }
            Section("Kontakt") {
                if let address = URL(string: "mailto:" + MemberInfo.values["contact"].string) {
                    Link("Support kontaktieren", destination: address)
                }
            }
            Section("Rechtliches") {
                ForEach(Routes.legal, id: \.self) { key in
                    NavigationLink(MemberInfo.values["pages"][key].name) { LegalView(name: key) }
                }
            }
        }
    }
}
