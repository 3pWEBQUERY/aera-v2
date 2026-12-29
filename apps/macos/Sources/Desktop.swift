import SwiftUI

@MainActor @Observable final class MacNavigation {
    static let shortcuts = ["/uebersicht", "/entdecken", "/bibliothek", "/postfach", "/mitteilungen", "/kooperationen"]
        .compactMap { path in MemberLink.overview.first { $0.path == path } }
    var selection = "/entdecken"
    var stack = NavigationPath()
    var afterLogin: String?
    var pendingCampaign: MarketListing?
    var referredBy: String?
    var reload = 0
    var focusSearch = 0
    var enterLink = false
    var stream: StreamSource?
    var query = ""
    var category: String?

    private static let studioLinks = [
        "calls/zeiten": "/booking-settings", "calls/angebote": "/booking-types",
        "calls/gruppen": "/group-sessions?as=creator", "anfragen/angebote": "/request-types",
        "knoepfe": "/studio/knoepfe", "suche": "/studio/suche", "beitragsansicht": "/studio/beitragsansicht",
        "forum/auswertung": "/analytics/forums", "forum/meldungen": "/studio/forum/meldungen",
        "aktionsseiten": "/campaigns", "aktivitaet": "/studio/activity", "anfragen": "/requests?as=creator",
        "angebote": "/studio/angebote", "auswertungen": "/analytics", "automationen": "/automations",
        "website": "/creators/me/website",
        "avatare": "/creators/me/avatar-packs",
        "bestellungen": "/shop/orders", "bindung": "/retention/loyalty", "calls": "/bookings?as=creator",
        "chat": "/forums?kind=chat", "design": "/creators/me/theme", "discord": "/discord", "domain": "/domains",
        "einnahmen": "/payments", "einstellungen": "/creators/me", "empfehlungen": "/recommendations",
        "erweiterungen": "/ecosystem/studio",
        "exporte": "/exports", "forum": "/forums", "highlights": "/creators/me/highlights",
        "kalender": "/studio/kalender",
        "kanaele": "/integrations", "kommentare": "/comments", "kurse": "/courses", "kurzlinks": "/tracking-links",
        "links": "/pages/links", "mitglieder": "/members", "postfach": "/studio/postfach", "rabatte": "/promo-codes",
        "rundnachrichten": "/broadcasts", "sammlungen": "/collections", "serien": "/episodes/studio",
        "sprachen": "/creators/me/translation", "stream-alerts": "/alert-widgets", "tarif": "/creators/me/plan",
        "team": "/team", "umzug": "/imports", "vereinsheft": "/fm/studio", "versand": "/shop/settings",
        "werben": "/referrals", "wunschliste": "/wishlist", "ziel": "/funding-goals",
    ]
    static func studioTool(_ selection: String) -> DeskArea? {
        let prefix = "/studio/"
        guard selection.hasPrefix(prefix) else { return nil }
        let name = String(selection.dropFirst(prefix.count))
        let route = studioLinks[name] ?? name
        return DeskArea.studio.first { $0.path == route }
    }

    static func workspace(_ url: URL) -> String? {
        guard Routes.primary(url) else { return nil }
        switch url.path {
        case "/studio", "/studio/beitraege", "/seite": return StudioPageQuery(url: url).link
        case "/beteiligungen", "/admin", "/regie", "/studio/kooperationen": return url.path
        case "/studio/auswertungen":
            if let days = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: {
                $0.name == "tage"
            })?.value,
                let number = Int(days), StudioPeriod.choices.contains(number)
            {
                return url.path + "?tage=" + String(number)
            }
            return url.path
        case "/studio/kalender":
            if let month = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: {
                $0.name == "monat"
            })?.value,
                EditorialMonth.parse(month, zone: .current) != nil
            {
                return "/studio/kalender?monat=" + month
            }
            return url.path
        case "/seite/ansicht": return url.path + (url.query.map { "?" + $0 } ?? "")
        case "/admin/zugang": return "/admin"
        case "/team": return "/teams"
        case "/konto/seite": return "/konto/seite"
        default:
            guard !url.path.contains("//"), studioTool(url.path) != nil || DeskLinkTarget(url.path) != nil else { return nil }
            return url.path.hasPrefix("/admin/") ? AdminPageQuery.link(url) : StudioPageQuery(url: url).link
        }
    }
    func go(_ path: String) {
        stack = NavigationPath()
        selection = path
    }
    func search() {
        go("/entdecken")
        focusSearch += 1
    }
}

struct MacPage: Hashable {
    let url: URL
    let title: String
}

struct Desktop: View {
    @Environment(Session.self) private var session
    @Environment(MacNavigation.self) private var navigation
    @State private var community: Community
    @State private var websiteDraft = WebsiteModel()
    @State private var pageDraft = CreatorPageDraft()
    private var social: SocialLogin { session.login.social }
    private let extras = [
        MemberLink("Fan-Pass", "ticket", "/fan-pass"), MemberLink("Offline", "arrow.down.circle", "/offline"),
    ]
    private let studio = [
        MemberLink("Creator-Studio", "slider.horizontal.3", "/studio"),
        MemberLink("Live-Regie", "dot.radiowaves.left.and.right", "/regie"),
    ]
    private var guest: Bool { session.member == nil }
    private var scope: DeskScope { DeskScope(session.member) }
    private var creator: Bool { scope.studio }
    private var title: String {
        if let name = [
            "/sponsoring": "Sponsoring", "/warenkorb": "Warenkorb", "/lieferungen": "Lieferungen",
            "/beteiligungen": "Beteiligungen",
        ][
            navigation.selection]
        {
            return name
        }
        let links = MemberLink.overview + MemberLink.activity + MemberLink.info + extras + studio
        return links.first { $0.path == navigation.selection }?.name ?? "Ovateo"
    }
    @MainActor init(session: Session) {
        _community = State(initialValue: Community(api: session.api, shelf: session.shelf))
    }

    var body: some View {
        @Bindable var community = community
        NavigationSplitView {
            sidebar.navigationSplitViewColumnWidth(min: 194, ideal: 225, max: 290)
        } detail: {
            detail.id(scope)
        }
        .onChange(of: scope) { before, after in
            navigation.stack = NavigationPath()
            if before.teamID != after.teamID || before.ownerID != after.ownerID {
                websiteDraft = WebsiteModel()
                pageDraft = CreatorPageDraft()
            }
        }
        .navigationSplitViewStyle(.balanced)
        .environment(community)
        .environment(websiteDraft)
        .environment(pageDraft)
        .problem($community.failure)
        .onChange(of: session.destination?.id) { _, _ in
            guard let page = session.destination else { return }
            session.destination = nil
            navigation.stack.append(MacPage(url: page.url, title: page.title))
        }
        .onChange(of: session.push.pendingURL, initial: true) { _, url in
            guard let url, !guest else { return }
            session.push.pendingURL = nil
            if let area = MacNavigation.workspace(url) {
                navigation.go(area)
            } else if url.query == nil, ["/mitteilungen", "/postfach", "/uebersicht", "/mein-heft"].contains(url.path) {
                navigation.go(url.path)
            } else {
                session.present(url, "Ovateo")
            }
        }
        .onChange(of: session.showNotices) { _, show in
            if show {
                session.showNotices = false
                navigation.go("/mitteilungen")
            }
        }
        .task(id: session.member?.id) {
            guard let user = session.member else {
                await session.login.load(session.api)
                return
            }
            session.push.bind(user.id, api: session.api)
            await session.inboxSync.prepare(session)
        }
        .task(id: "\(session.revision)-\(navigation.reload)") {
            guard !guest else { return }
            await community.reload()
        }
        .task(id: MacRealtime.account(session)) {
            session.push.creatorUnread = false
            await MacRealtime.listen(session) { change in
                switch change {
                case .community: session.push.conversation = nil
                case .conversation(let id): session.push.conversation = id
                case .chat: return
                }
                session.push.revision += 1
            }
        }
        .task(id: MacRealtime.account(session) + String(session.push.revision)) {
            guard let user = session.member else { return }
            do { try await Task.sleep(for: .milliseconds(250)) } catch { return }
            while !Task.isCancelled {
                await community.refreshBadges()
                if creator && (user.team?.roles.contains("inbox") ?? true),
                    let inbox = try? await session.api.record(
                        "/conversations?as=creator&filter=unread&limit=1&groups=1"),
                    !Task.isCancelled
                {
                    session.push.creatorUnread = !inbox.items.isEmpty || !inbox["groups"].array.isEmpty
                }
                guard !Task.isCancelled, user.id == session.member?.id else { return }
                await session.push.update(
                    notices: community.noticeCount, unread: community.unread || session.push.creatorUnread)
                do { try await Task.sleep(for: .seconds(45)) } catch { return }
            }
        }
    }

    private var sidebar: some View {
        VStack(spacing: 0) {
            Button {
                navigation.go(guest ? "/entdecken" : "/uebersicht")
            } label: {
                Wordmark(size: 25).frame(maxWidth: .infinity, alignment: .leading)
            }.buttonStyle(.plain).padding(.leading, 19).padding(.vertical, 14)
            List(
                selection: Binding<String?>(
                    get: { navigation.selection }, set: { if let path = $0 { navigation.go(path) } })
            ) {
                Section("Ovateo") {
                    ForEach(MacNavigation.shortcuts) { link in
                        Label(LocalizedStringKey(link.name), systemImage: link.icon)
                            .badge(badge(for: link.path)).tag(link.path)
                    }
                }
                Section("Deine Sammlung") {
                    ForEach(
                        MemberLink.overview.filter { ["/leseliste", "/bibliothek/podcasts"].contains($0.path) } + extras
                    ) { item in
                        Label(LocalizedStringKey(item.name), systemImage: item.icon).tag(item.path)
                    }
                    if community.football { Label("Mein Heft", systemImage: "soccerball").tag("/mein-heft") }
                }
                Section("Aktivitäten") {
                    Label("Sponsoring", systemImage: "briefcase").tag("/sponsoring")
                    if !guest || session.cart.totalQuantity > 0 {
                        Label("Warenkorb", systemImage: "cart").badge(session.cart.totalQuantity).tag("/warenkorb")
                    }
                    if !guest {
                        Label("Lieferungen", systemImage: "truck.box").tag("/lieferungen")
                        if session.member?.team == nil {
                            Label("Beteiligungen", systemImage: "person.2.crop.square.stack").tag("/beteiligungen")
                        }
                    }
                    ForEach(MemberLink.activity) { item in
                        Label(LocalizedStringKey(item.name), systemImage: item.icon).tag(item.path)
                    }
                }
                if !guest {
                    Section("Verwaltung") {
                        if creator {
                            ForEach(studio.filter { scope.isOwner || $0.path != "/regie" }) { item in
                                Label(LocalizedStringKey(item.name), systemImage: item.icon).tag(item.path)
                            }
                        }
                        if !creator { Label("Creator werden", systemImage: "sparkles").tag("/studio") }
                        if (session.member?.teamCount ?? 0) > 0 || session.member?.team != nil {
                            Label("Team wechseln", systemImage: "person.2").tag("/teams")
                        }
                        if scope.canManage {
                            Label("Administration", systemImage: "shield").tag("/admin")
                        }
                    }
                }
            }
            .listStyle(.sidebar)
            .environment(\.defaultMinListRowHeight, 30)
            Divider().padding(.horizontal, 12)
            HStack(spacing: 10) {
                Button {
                    navigation.go("/profil")
                } label: {
                    HStack(spacing: 9) {
                        if let user = session.member {
                            Picture(photo: user.avatar, initials: user.name).frame(width: 34, height: 34).clipShape(
                                Circle())
                            Text(user.name).lineLimit(1).fontWeight(.medium)
                        } else {
                            Image(systemName: "person.crop.circle").font(.title)
                            Text("Mein Konto").fontWeight(.medium)
                        }
                    }.contentShape(Rectangle())
                }.buttonStyle(.plain)
                Spacer()
                LanguageMenu()
                Menu {
                    Button("Über Ovateo") { navigation.go("/") }
                    Button("Inhalt melden") { navigation.go("/melden") }
                    Button("Hilfe & Kontakt") { navigation.go("/hilfe") }
                    ForEach(MemberLink.info.dropFirst()) { item in
                        Button(LocalizedStringKey(item.name)) { navigation.go(item.path) }
                    }
                    if !guest {
                        Divider()
                        Button("Abmelden") { Task { await session.logout() } }
                    }
                } label: {
                    Image(systemName: "ellipsis.circle").font(.title3)
                }
                .menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize().help("Hilfe und Konto")
            }.padding(16)
        }
    }

    private func badge(for path: String) -> Int {
        switch path {
        case "/mitteilungen": community.noticeCount
        case "/postfach": community.unread || session.push.creatorUnread ? 1 : 0
        case "/kooperationen": community.partnerships.unread ? 1 : 0
        default: 0
        }
    }

    private var detail: some View {
        @Bindable var navigation = navigation
        return NavigationStack(path: $navigation.stack) {
            content
                .id(navigation.selection + "-\(navigation.reload)")
                .navigationTitle(LocalizedStringKey(title))
                .navigationDestination(for: Creator.self) { creator in
                    CreatorView(original: creator)
                }
                .navigationDestination(for: MacPage.self) { page in
                    if let route = HelpRoute(page.url) {
                        MacHelp(route: route)
                    } else if let link = SponsorLink(page.url) {
                        PublicSponsoring(link: link).frame(maxWidth: 1080)
                    } else {
                        LinkedContent(url: page.url, title: page.title)
                    }
                }
                .toolbar {
                    ToolbarItem(placement: .automatic) {
                        Button("Aktualisieren", systemImage: "arrow.clockwise") { navigation.reload += 1 }
                            .help("Aktualisieren (⌘R)")
                    }
                    if guest {
                        ToolbarItem(placement: .primaryAction) {
                            Menu {
                                Button("Mit E-Mail anmelden", action: signIn)
                                if session.login.apple {
                                    Button("Mit Apple anmelden") { social.start(.apple, session: session) }
                                }
                                if session.login.google {
                                    Button("Mit Google anmelden") { social.start(.google, session: session) }
                                }
                                Divider()
                                Button("Anmeldelink einfügen") { session.signInPage = .paste }
                                Button("Mitglied werden") { session.signInPage = .register }
                            } label: {
                                Text("Anmelden")
                            } primaryAction: {
                                signIn()
                            }
                            .disabled(social.busy)
                        }
                    }
                }
        }
        .safeAreaInset(edge: .top, spacing: 0) { MacSystemMessages() }
        .formStyle(.grouped)
        .environment(\.defaultMinListRowHeight, 40)
        .background(Color(nsColor: .textBackgroundColor))
    }

    @ViewBuilder private var content: some View {
        let path = navigation.selection
        let opening = StudioPageQuery(path)
        let page = path.hasPrefix("/studio//") ? path : String(path.prefix { $0 != "?" })
        if path == "/" {
            PlatformHome()
        } else if path == "/entdecken" {
            Discover()
        } else if Routes.legal.contains(String(path.dropFirst())) {
            LegalView(name: String(path.dropFirst())).frame(maxWidth: 780)
        } else if path == "/sponsoring" {
            SponsorDirectory().frame(maxWidth: 1080)
        } else if path == "/kooperationen", guest {
            PublicCampaigns()
        } else if path == "/warenkorb" {
            CartView()
        } else if path == "/melden", let url = Routes.url(path) {
            ReportAddress(url: url)
        } else if path == "/hilfe" {
            MacHelp()
        } else if let user = session.member {
            switch path {
            case let link
            where (link == "/admin" || link.hasPrefix("/admin/")) && scope.canManage
                && !scope.secondFactor:
                ContentUnavailableView {
                    Label("Zweiter Faktor erforderlich", systemImage: "checkmark.shield")
                } description: {
                    Text("Richte einen zweiten Faktor für die Administration ein.")
                } actions: {
                    NavigationLink("Sicherheit einrichten") { AccountSecurity() }.buttonStyle(.borderedProminent)
                }
            case "/uebersicht": HomeView { navigation.go("/entdecken") }
            case "/profil": ProfileView(user: user)
            case "/offline": OfflineView()
            case "/lieferungen": Shipments()
            case "/beteiligungen" where user.team == nil: IncomingPartnerships()
            case let link where user.team != nil && !creator && (link == "/studio" || link.hasPrefix("/studio/")):
                ContentUnavailableView("Kein Zugriff", systemImage: "lock")
            case "/start" where user.team != nil: TeamSwitcher()
            case "/konto/seite": AccountView(section: "seite")
            case _ where page == "/studio" || page == "/start":
                if user.team != nil { Studio(opening: opening) }
                else if !creator && user.mfaMethods?.isEmpty == false && !scope.secondFactor { StudioVerification() }
                else {
                    CreatorSetup(opening: opening, start: page == "/start")
                        .onAppear {
                            if page == "/start", let url = Routes.url(path), let code = PublicShortcut(url)?.code.nonempty {
                                navigation.referredBy = code
                            }
                        }
                }
            case "/studio/kooperationen" where scope.isOwner: MacCreatorCollaboration()
            case _ where page == "/studio/beitraege" && creator && (user.team?.roles.contains("editorial") ?? true):
                Studio(initial: "/posts", opening: opening)
            case let link
            where link.hasPrefix("/studio/auswertungen?tage=") && creator
                && (user.team?.roles.contains("finance") ?? true):
                StudioReport(
                    area: DeskArea("Umsatz und Wachstum", "/analytics", "chart.line.uptrend.xyaxis", "finance"),
                    days: Int(link.split(separator: "=").last ?? "") ?? 30
                ).id(link)
            case let link
            where link.hasPrefix("/studio/kalender?monat=") && creator
                && (user.team?.roles.contains("editorial") ?? true):
                EditorialCalendar(
                    initial: EditorialMonth.parse(String(link.suffix(7)), zone: user.editorialZone) ?? .now)
            case let link
            where (link == "/seite/ansicht" || link.hasPrefix("/seite/ansicht?")) && creator && user.team == nil:
                FanPreview(link: link).id(link)
            case _ where page == "/seite" && scope.isOwner:
                if let task = PageTaskLanding.task(from: Routes.url(path)) {
                    PageTaskLanding(task: task)
                } else { Studio(initial: "/pages/home") }
            case _ where page == "/seite" || page == "/studio/beitraege":
                if user.team == nil { CreatorSetup() } else { ContentUnavailableView("Kein Zugriff", systemImage: "lock") }
            case "/regie" where scope.isOwner: LiveDirector()
            case "/regie": ContentUnavailableView("Kein Zugriff", systemImage: "lock")
            case "/admin" where scope.canManage: AdminDesk()
            case "/teams": TeamSwitcher()
            default:
                if let area = MacNavigation.studioTool(page), creator, area.permits(user.team) {
                    Studio(initial: area.path, opening: opening)
                } else if let target = DeskLinkTarget(page.hasPrefix("/admin/") ? path : page) {
                    if target.permits(isCreator: creator, team: user.team, roles: user.roles ?? []) {
                        if target.area.requiresVerification && !scope.secondFactor {
                            StudioVerification()
                        } else {
                            DeskPlanGate(area: target.area) { DeskLinkedView(target: target, opening: opening) }.id(path)
                        }
                    } else {
                        ContentUnavailableView("Kein Zugriff", systemImage: "lock")
                    }
                } else if path.hasPrefix("/studio/") || path.hasPrefix("/seite/") || path.hasPrefix("/admin") {
                    ContentUnavailableView("Kein Zugriff", systemImage: "lock")
                } else if let url = path.hasPrefix("/") ? Routes.url(path) : Routes.memberLink(path) {
                    LinkedContent(url: url, title: title)
                }
            }
        } else {
            VStack(spacing: 16) {
                Image(systemName: "person.crop.circle").font(.system(size: 52)).foregroundStyle(Color.ovateo)
                Text("Dein Ovateo").font(.largeTitle.bold())
                Text("Melde dich an, um auf deine Inhalte, Nachrichten und Mitgliedschaften zuzugreifen.")
                    .multilineTextAlignment(.center).foregroundStyle(.secondary).fixedSize(
                        horizontal: false, vertical: true)
                Button("Mit E-Mail anmelden", action: signIn).buttonStyle(.borderedProminent).keyboardShortcut(
                    .defaultAction)
                if session.login.apple { Button("Mit Apple anmelden") { social.start(.apple, session: session) } }
                if session.login.google {
                    Button("Mit Google anmelden") { social.start(.google, session: session) }
                }
                if MacCapabilities.passkeys {
                    Button("Passkey verwenden") { social.start(.passkey, session: session) }
                }
                HStack {
                    Button("Mitglied werden") { session.signInPage = .register }
                    Divider().frame(height: 16)
                    Button("Anmeldelink einfügen") { session.signInPage = .paste }
                }.buttonStyle(.link)
                if social.busy { ProgressView().controlSize(.small) }
            }.disabled(social.busy).controlSize(.large).frame(width: 370)
                .onAppear { navigation.afterLogin = path }
                .onDisappear { if session.member == nil { navigation.afterLogin = nil } }
        }
    }

    private func signIn() { session.signInPage = session.phase == .confirmation ? .code : .email }
}
