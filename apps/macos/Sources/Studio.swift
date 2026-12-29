import Charts
import SwiftUI

struct StudioOverview: View {
    let select: (String) -> Void
    @Environment(Session.self) private var session
    @State private var home = MemberResource()
    @State private var overview = MemberResource()
    @State private var wide = false
    @State private var days: Int
    init(select: @escaping (String) -> Void, days: Int = 7) {
        self.select = select
        _days = State(initialValue: days)
    }
    @State private var pins = [Record]()
    private var team: Member.Team? { session.member?.team }
    private func may(_ role: String) -> Bool { team?.roles.contains(role) ?? true }
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                ViewThatFits(in: .horizontal) {
                    HStack { heading; Spacer(); shortcuts }
                    VStack(alignment: .leading, spacing: 12) { heading; shortcuts }
                }
                if let error = home.problem { Retry(error: error) { await load() } }
                if let data = home.value {
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: wide && may("finance") ? 4 : 2), spacing: 10) {
                        figure("Neue Mitglieder", String(data["new_members_month"].number))
                        figure("Neue Follower", String(data["new_followers_month"].number))
                        if may("finance") {
                            figure("Umsatz heute", data["revenue_today"].array.map(\.money).joined(separator: " · "))
                            figure("Umsatz im Monat", data["revenue_month"].array.map(\.money).joined(separator: " · "))
                        }
                    }
                    ForEach(Array(data["tasks"].array.enumerated()), id: \.offset) { _, task in
                        StudioTaskLink(task: task)
                    }
                } else if home.loading {
                    ProgressView()
                }
                graph
                StudioUpdates(wide: wide, days: days, pins: $pins, select: select)
            }.frame(maxWidth: .infinity, alignment: .leading).padding(24)
        }.task { await load() }
        .onGeometryChange(for: Bool.self) { $0.size.width >= 730 } action: { wide = $0 }
    }
    private var heading: some View {
        Text(team?.name ?? "Creator-Studio").font(.largeTitle.bold()).lineLimit(2)
    }
    private var shortcuts: some View {
        HStack {
            if team == nil {
                Button("Seite bearbeiten", systemImage: "pencil") { select("/pages/home") }
                    .buttonStyle(.borderedProminent)
            }
            if may("editorial") {
                Button("Beiträge", systemImage: "doc.text") { select("/posts") }
            }
        }.controlSize(.large).fixedSize()
    }

    private func load() async { await home.fetch("/studio/home", session.api) }
    private func figure(_ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(LocalizedStringKey(label)).foregroundStyle(.secondary)
            Text(value.nonempty ?? "—").font(.title.bold().monospacedDigit()).lineLimit(2).minimumScaleFactor(0.7)
        }.padding(16).frame(maxWidth: .infinity, alignment: .leading)
            .deskSurface()
    }

    private var graph: some View {
        VStack(spacing: 18) {
            if let error = overview.problem {
                Retry(error: error) { await loadOverview() }
            } else if let data = overview.value {
                StudioTrends(data: data, days: $days, posts: pins,
                    zone: session.member?.editorialZone ?? .current, mayEdit: may("editorial"))
            } else {
                ProgressView().frame(height: 225)
            }
        }.padding(18).background(.background, in: .rect(cornerRadius: 16))
            .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(.quaternary))
            .task(id: days) { await loadOverview() }
    }

    private func loadOverview() async { await overview.fetch("/studio/overview?days=\(days)", session.api) }
}

struct TeamWorkspace: Identifiable {
    let row: Record
    var id: String { row.id }
    var creator: Record { row["creator"] }
    var invited: Bool { row["status"].string == "invited" }
    var active: Bool { row["status"].string == "active" }
    var available: Bool { row["available"].bool }
    var roles: [String] {
        let names = ["editorial": "Redaktion", "moderation": "Moderation", "inbox": "Postfach", "finance": "Finanzen"]
        return row["roles"].array.compactMap { names[$0.string] }
    }
    func canOpen(_ account: Record) -> Bool {
        active && available && !creator.id.isEmpty && !roles.isEmpty && account["mfa_verified"].bool
    }
    private var path: String { "/me/teams/" + id.segment }
    @MainActor func accept(_ session: Session) async throws {
        guard invited, available, !id.isEmpty else { throw APIError.rejected }
        _ = try await session.api.record(path + "/accept", .post)
    }
    @MainActor func remove(_ session: Session) async throws -> Bool {
        guard active || invited, !id.isEmpty else { throw APIError.rejected }
        let current = active && (row["current"].bool || session.member?.team?.creatorId == creator.id)
        _ = try await session.api.record(path, .delete)
        if current {
            // DELETE löscht den Teamkontext in allen Sitzungen bereits auf dem Server.
            session.api.clear()
            await session.verify()
        }
        return current
    }
    @MainActor static func select(_ target: TeamWorkspace?, account: Record, session: Session) async throws -> String {
        if let target, !target.canOpen(account) { throw APIError.rejected }
        let creator = target?.creator.id
        _ = try await session.api.record("/me/workspace", .put, ["creator_id": creator as Any? ?? NSNull()])
        session.api.clear()
        await session.verify()
        guard let member = session.member, member.team?.creatorId == creator else { throw APIError.unexpected }
        return creator != nil ? "/studio" : (member.creatorId != nil ? "/seite" : "/uebersicht")
    }
}

struct TeamSwitcher: View {
    @Environment(\.locale) private var locale
    @Environment(Session.self) private var session
    @Environment(MacNavigation.self) private var navigation
    @State private var account = Record()
    @State private var items = [TeamWorkspace]()
    @State private var notice = ""
    @State private var leaving: TeamWorkspace?
    @State private var issue: String?
    @State private var busy = false
    @State private var loading = false
    private var teams: [TeamWorkspace] { items.filter(\.active) }
    private var invitations: [TeamWorkspace] { items.filter(\.invited) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                HStack {
                    Text("Deine Teams").font(.largeTitle.bold())
                    Spacer()
                    if loading || busy { ProgressView().controlSize(.small) }
                    Button("Aktualisieren", systemImage: "arrow.clockwise") { Task { await load() } }.labelStyle(
                        .iconOnly)
                }
                Text("Hier wechselst du zwischen den Seiten, für die du arbeitest.").foregroundStyle(.secondary)
                if !notice.isEmpty {
                    Label(LocalizedStringKey(notice), systemImage: "checkmark.circle.fill").foregroundStyle(.green)
                }
                if account.exists {
                    if !invitations.isEmpty {
                        Text("Einladungen").font(.title2.bold())
                        ForEach(invitations) { memberRow($0) }
                    }
                    if !teams.isEmpty && !account["mfa_verified"].bool {
                        VStack(alignment: .leading, spacing: 9) {
                            Label("Schütze dein Konto", systemImage: "lock.shield").font(.headline)
                            Text("Um eine fremde Seite zu öffnen, brauchst du einen zweiten Faktor.")
                            if account["mfa_enabled"].bool {
                                Button("Zweiten Faktor bestätigen") { session.signInPage = .code }
                            } else {
                                NavigationLink("Zweiten Faktor einrichten") { AccountSecurity() }
                            }
                        }.padding(16).frame(maxWidth: .infinity, alignment: .leading).deskSurface()
                    }
                    if session.member?.team != nil || session.member?.creatorId != nil || !teams.isEmpty {
                        Text("Seiten").font(.title2.bold())
                        if session.member?.team != nil || session.member?.creatorId != nil {
                            HStack(spacing: 12) {
                                Image(systemName: "person.crop.circle").font(.title).frame(width: 44)
                                VStack(alignment: .leading) {
                                    Text(
                                        session.member?.creatorId != nil
                                            ? "Deine eigene Seite" : "Eigenes Konto verwenden"
                                    ).font(.headline)
                                    Text(session.member?.email ?? "").foregroundStyle(.secondary)
                                }
                                Spacer()
                                if session.member?.team == nil { Label("Aktiv", systemImage: "checkmark") }
                                ActionButton("Öffnen") { try await open(nil) }
                            }.padding(16).deskSurface()
                        }
                        ForEach(teams) { memberRow($0) }
                    }
                    if teams.isEmpty && invitations.isEmpty {
                        ContentUnavailableView(
                            "Du bist in keinem Team.", systemImage: "person.3",
                            description: Text("Prüfe, ob die Einladung an diese Adresse ging.") + Text(verbatim: " ")
                                + Text(session.member?.email ?? ""))
                    }
                }
            }.frame(maxWidth: .infinity, alignment: .leading).padding(24).disabled(busy || loading)
        }.navigationTitle("Team wechseln")
            .task(id: session.revision) { await load() }
            .refreshable { await load() }
            .problem($issue)
            .alert(
                "Team verlassen?", isPresented: Binding(get: { leaving != nil }, set: { if !$0 { leaving = nil } }),
                presenting: leaving
            ) { team in
                Button("Abbrechen", role: .cancel) {}
                Button("Verlassen", role: .destructive) {
                    Task { do { try await remove(team) } catch { issue = error.localizedDescription } }
                }
            } message: { team in
                Text(team.creator.name) + Text("\n\n")
                    + Text("Dein Zugang endet sofort. Zurück kommst du nur mit einer neuen Einladung.")
            }
    }

    private func memberRow(_ team: TeamWorkspace) -> some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 16) {
                identity(team).fixedSize(horizontal: true, vertical: false)
                Spacer()
                actions(team)
            }
            VStack(alignment: .leading, spacing: 12) {
                identity(team)
                actions(team)
            }
        }.padding(16).frame(maxWidth: .infinity, alignment: .leading).deskSurface()
    }
    private func identity(_ team: TeamWorkspace) -> some View {
        HStack(spacing: 12) {
            Picture(photo: try? team.creator["avatar"].decode(Photo.self), initials: team.creator.name)
                .frame(width: 44, height: 44).clipShape(Circle())
            VStack(alignment: .leading, spacing: 4) {
                Text(team.creator.name).font(.headline)
                Text(
                    team.roles.map { MacLanguage.text($0, locale.language.languageCode?.identifier ?? "de") }.joined(
                        separator: " · ")
                ).foregroundStyle(.secondary)
                if !team.available {
                    Label("Team nicht verfügbar", systemImage: "pause.circle").foregroundStyle(.orange)
                }
            }
        }
    }
    private func actions(_ team: TeamWorkspace) -> some View {
        HStack(spacing: 10) {
            if team.invited {
                ActionButton("Ablehnen", destructive: true) { try await remove(team) }
                ActionButton("Einladung annehmen", confirm: "Diesem Team beitreten?") {
                    guard !busy else { return }
                    busy = true
                    defer { busy = false }
                    try await team.accept(session)
                    notice = "Einladung angenommen."
                    await refreshMemberships()
                }.disabled(!team.available).buttonStyle(.borderedProminent)
            } else {
                if team.row["current"].bool { Label("Aktiv", systemImage: "checkmark").foregroundStyle(.green) }
                Button("Verlassen", role: .destructive) { leaving = team }
                if team.canOpen(account) {
                    ActionButton("Öffnen") { try await open(team) }.buttonStyle(.borderedProminent)
                }
            }
        }
    }
    private func open(_ team: TeamWorkspace?) async throws {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        let route = try await TeamWorkspace.select(team, account: account, session: session)
        navigation.go(route)
    }
    private func remove(_ team: TeamWorkspace) async throws {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        let current = try await team.remove(session)
        items.removeAll { $0.id == team.id }
        notice = team.invited ? "Einladung abgelehnt." : "Du hast das Team verlassen."
        if current {
            navigation.go("/uebersicht")
            if session.member?.team?.creatorId == team.creator.id {
                session.issue = APIError.unexpected.localizedDescription
            }
        } else {
            await refreshMemberships()
        }
    }
    private func refreshMemberships() async {
        let previous = session.revision
        await session.verify()
        // Bei erfolgreicher Prüfung lädt der an die Sitzung gebundene Task die neuen Einträge.
        if session.revision == previous { await load() }
    }
    private func load() async {
        loading = true
        defer { loading = false }
        do {
            let fresh = try await session.api.record("/me")
            let list = try await session.api.record("/me/teams")
            try Task.checkCancellation()
            account = fresh
            items = list.items.map { TeamWorkspace(row: $0) }
            issue = nil
        } catch { if !Task.isCancelled { issue = error.localizedDescription } }
    }
}

struct DeskArea: Identifiable {
    let name, path, icon: String
    var role: String?
    var id: String { path }
    init(_ name: String, _ path: String, _ icon: String, _ role: String? = nil) {
        self.name = name
        self.path = path
        self.icon = icon
        self.role = role
    }
    func permits(_ team: Member.Team?) -> Bool {
        guard let team else { return true }
        guard !DeskScope.recognizedRoles.isDisjoint(with: team.roles) else { return false }
        if path == "/studio/activity" { return !Set(team.roles).isDisjoint(with: ["finance", "inbox", "moderation"]) }
        if path == "/fm/studio" { return !Set(team.roles).isDisjoint(with: ["finance", "editorial", "moderation"]) }
        if path == "/creators/me/video-usage" && team.roles.contains("inbox") { return true }
        return role == "any" || role.map(team.roles.contains) == true
    }
    struct Group {
        let name: String
        let areas: [DeskArea]
        init(_ name: String, _ areas: [DeskArea]) {
            self.name = name
            self.areas = areas
        }
    }
    static var studio: [DeskArea] { sections.flatMap(\.areas) }
    static let sections = [
        Group(
            "Seite und Design",
            [
                .init("Als Fan ansehen", "/seite/ansicht", "eye"),
                .init("Beitragsansicht", "/studio/beitragsansicht", "rectangle.grid.2x2"),
                .init("Kaufbuttons", "/studio/knoepfe", "rectangle.and.hand.point.up.left"),
                .init("Suche und Teilen", "/studio/suche", "text.magnifyingglass"),
                .init("Profil und Vorgaben", "/creators/me", "person.crop.circle"),
                .init("Funktionen", "/creators/me/features", "switch.2"),
                .init("Website-Editor", "/creators/me/website", "macwindow"),
                .init("Erscheinungsbild", "/creators/me/theme", "paintpalette"),
                .init("Startseite", "/pages/home", "rectangle.grid.1x2"),
                .init("Link-Seite", "/pages/links", "link"),
                .init("Weitere Link-Seiten", "/link-pages", "square.stack"),
                .init("Kontaktformulare", "/link-page/requests", "envelope"),
                .init("Termine der Link-Seite", "/link-page/bookings", "calendar"),
                .init("Übersetzung", "/creators/me/translation", "character.bubble"),
                .init("Domains", "/domains", "globe"),
                .init("Avatar-Pakete", "/creators/me/avatar-packs", "face.smiling"),
            ]),
        Group(
            "Inhalte und Community",
            [
                .init("Beiträge und Medien", "/posts", "doc.richtext", "editorial"),
                .init("Redaktionskalender", "/studio/kalender", "calendar", "editorial"),
                .init("Wasserzeichen prüfen", "/creators/me/download-marks", "drop"),
                .init("Moderationszentrale", "/studio/forum/meldungen", "shield", "moderation"),
                .init("Sammlungen", "/collections", "rectangle.stack", "editorial"),
                .init("Schlagwörter", "/tags", "tag", "editorial"),
                .init("Gastbeiträge", "/guest-posts", "person.crop.square"),
                .init("Highlights", "/creators/me/highlights", "scissors", "editorial"),
                .init("Videospeicher", "/creators/me/video-usage", "externaldrive", "editorial"),
                .init("Vereinsheft", "/fm/studio", "sportscourt", "editorial"),
                .init("Folgen", "/episodes/studio", "play.rectangle.on.rectangle"),
                .init("Sponsoring", "/ecosystem/studio", "megaphone"),
                .init("Kommentare", "/comments", "text.bubble", "moderation"),
                .init("Foren", "/forums", "bubble.left.and.bubble.right", "moderation"),
                .init("Chats", "/forums?kind=chat", "bubble.left", "moderation"),
            ]),
        Group(
            "Mitgliedschaften und Shop",
            [
                .init("Angebote", "/studio/angebote", "square.grid.2x2"),
                .init("Stufen", "/tiers", "square.stack.3d.up"),
                .init("Zeitpässe", "/passes", "ticket"),
                .init("Preisvorlagen", "/pricing-templates", "tag", "editorial"),
                .init("Produkte", "/products", "shippingbox"),
                .init("Kurse", "/courses", "graduationcap"),
                .init("Pakete", "/bundles", "shippingbox.and.arrow.backward"),
                .init("Versand und Rückgabe", "/shop/settings", "truck.box"),
                .init("Bestellungen", "/shop/orders", "cart"),
                .init("Wunschliste", "/wishlist", "gift"),
                .init("Rabattcodes", "/promo-codes", "percent"),
                .init("Finanzierungsziele", "/funding-goals", "target"),
                .init("Kampagnen", "/campaigns", "flag"),
            ]),
        Group(
            "Mitglieder und Nachrichten",
            [
                .init("Mitglieder", "/members", "person.2"),
                .init("Segmente", "/segments", "person.3"),
                .init("Mitglieder importieren", "/imports", "square.and.arrow.down"),
                .init("Rundnachrichten", "/broadcasts", "paperplane", "inbox"),
                .init("Creator-Postfach", "/studio/postfach", "tray.full", "inbox"),
                .init("Postfach einstellen", "/inbox/settings", "envelope.badge", "inbox"),
                .init("Textvorlagen", "/inbox/templates", "text.quote", "inbox"),
                .init("Automationen", "/automations", "gearshape.2"),
                .init("Willkommensfolge", "/retention/welcome", "hand.wave"),
                .init("Treueprämien", "/retention/loyalty", "medal"),
                .init("Rückgewinnung", "/retention/win-back", "arrow.uturn.backward"),
                .init("Jahresangebote", "/retention/offers", "calendar.badge.clock"),
                .init("Empfehlungen", "/recommendations", "hand.thumbsup"),
                .init("Freunde werben", "/fan-referral-program", "person.badge.plus"),
                .init("Partnerprogramm", "/referrals", "person.2.wave.2"),
            ]),
        Group(
            "Anfragen und Termine",
            [
                .init("Anfrageangebote", "/request-types", "list.clipboard"),
                .init("Anfragen", "/requests?as=creator", "tray", "inbox"),
                .init("Terminarten", "/booking-types", "calendar.badge.plus"),
                .init("Verfügbarkeit", "/booking-settings", "clock"),
                .init("Einzeltermine", "/bookings?as=creator", "video"),
                .init("Gruppentermine", "/group-sessions?as=creator", "person.3"),
            ]),
        Group(
            "Streaming und Integrationen",
            [
                .init("Einblendungen", "/overlay-widgets", "rectangle.on.rectangle"),
                .init("Alerts", "/alert-widgets", "bell"),
                .init("Ereignisse", "/alert-events", "bolt"),
                .init("Stream-Nachrichten", "/stream-messages", "captions.bubble"),
                .init("Verknüpfte Kanäle", "/integrations", "cable.connector"),
                .init("Discord", "/discord", "headphones"),
            ]),
        Group(
            "Auswertung",
            [
                .init("Aktivität", "/studio/activity", "waveform.path.ecg", "any"),
                .init("Umsatz und Wachstum", "/analytics", "chart.line.uptrend.xyaxis", "finance"),
                .init("Kohorten", "/analytics/cohorts", "chart.bar", "finance"),
                .init("Forum-Statistik", "/analytics/forums", "bubble.left.and.text.bubble.right", "moderation"),
                .init("Link-Statistik", "/link-page/stats", "chart.bar.xaxis"),
                .init("Tracking-Links", "/tracking-links", "link.badge.plus"),
            ]),
        Group(
            "Finanzen und Verwaltung",
            [
                .init("Guthaben", "/balance", "banknote", "finance"),
                .init("Zahlungen", "/payments", "creditcard", "finance"),
                .init("Auszahlungen", "/payouts", "arrow.up.right.circle", "finance"),
                .init("Auszahlungskonto", "/payout-account", "building.columns", "finance"),
                .init("Abrechnungen", "/statements", "doc.text", "finance"),
                .init("Umsatzteilung", "/splits", "arrow.triangle.branch"),
                .init("Geteilte Einnahmen", "/me/split-income", "chart.pie"),
                .init("Exporte", "/exports", "square.and.arrow.up", "finance"),
                .init("Tarif und Rechnungen", "/creators/me/plan", "creditcard"),
                .init("Team", "/team", "person.3"),
            ]),
    ]
    static let moderation = [
        DeskArea("Meldungen", "/admin/reports", "flag"), DeskArea("Uploads", "/admin/scans", "photo"),
        DeskArea("Massnahmen", "/admin/moderation-actions", "shield"),
        DeskArea("Creator", "/admin/creators", "person.2"),
    ]
    static let administration = [
        DeskArea("Kennzahlen", "/admin/metrics", "chart.bar"),
        DeskArea("Serverstatus", "/admin/server", "server.rack"),
        DeskArea("Funktionsschalter", "/admin/feature-flags", "switch.2"),
        DeskArea("Gebührenregeln", "/admin/fee-rules", "percent"),
        DeskArea("Konten", "/admin/users", "person.text.rectangle"),
        DeskArea("Zahlungen", "/admin/payments", "creditcard"),
        DeskArea("Systemmeldungen", "/admin/system-messages", "megaphone"),
        DeskArea("Protokoll", "/admin/audit-log", "list.bullet.clipboard"),
    ]
}

struct AdminDesk: View {
    @Environment(Session.self) private var session
    var body: some View {
        List {
            Section("Moderation") { ForEach(DeskArea.moderation) { DeskLink(area: $0) } }
            if session.member?.roles?.contains("admin") == true {
                Section("Verwaltung") {
                    if let support = DeskLinkTarget("/admin/support") {
                        NavigationLink {
                            DeskLinkedView(target: support)
                        } label: {
                            Label("Support", systemImage: "person.badge.shield.checkmark")
                                .font(.headline).padding(12)
                        }
                    }
                    ForEach(DeskArea.administration) { DeskLink(area: $0) }
                }
            }
        }.navigationTitle("Administration")
    }
}

private struct DeskLink: View {
    let area: DeskArea
    var body: some View {
        NavigationLink {
            DeskDestination(area: area)
        } label: {
            HStack {
                Image(systemName: area.icon).font(.title3).foregroundStyle(Color.ovateo).frame(width: 25)
                Text(LocalizedStringKey(area.name)).font(.headline).lineLimit(2)
                Spacer()
                Image(systemName: "chevron.right").foregroundStyle(.tertiary)
            }.padding(12).frame(maxWidth: .infinity).contentShape(Rectangle())
        }
    }
}

struct DeskDestination: View {
    let area: DeskArea
    var opening = StudioPageQuery()
    @Environment(Session.self) private var session
    var body: some View {
        let scope = DeskScope(session.member)
        if scope.permits(area, member: session.member) {
            if area.requiresVerification && !scope.secondFactor {
                StudioVerification()
            } else {
                DeskPlanGate(area: area) { authorized }.id(scope)
            }
        } else {
            ContentUnavailableView("Kein Zugriff", systemImage: "lock")
        }
    }

    @ViewBuilder private var authorized: some View {
        if area.path == "/pages/home" {
            StudioProfile()
        } else if area.path == "/referrals" {
            CreatorReferrals()
        } else if area.path == "/imports" {
            PatreonMigrationStudio()
        } else if area.path == "/creators/me/website" {
            WebsiteStudio()
        } else if area.path == "/episodes/studio" {
            EpisodeStudio(start: opening["start"] == "1")
        } else if ["/alert-widgets", "/alert-events", "/overlay-widgets", "/stream-messages"].contains(area.base) {
            LiveSourceStudio(area: area)
        } else if area.base == "/booking-settings" {
            CallScheduleStudio()
        } else if area.path == "/creators/me/features" {
            StudioFeatures()
        } else if area.path == "/creators/me/theme" {
            DesignStudio(opening: opening)
        } else if area.path == "/courses" {
            CourseCatalog()
        } else if area.path == "/analytics/cohorts" {
            CohortReport()
        } else if area.path == "/shop/settings" {
            ShippingStudio()
        } else if area.path == "/shop/orders" {
            OrderStudio()
        } else if ["/analytics", "/analytics/forums", "/link-page/stats"].contains(area.path) {
            StudioReport(area: area, days: Int(opening["tage"]) ?? 30, filter: opening["forum"])
        } else if area.path == "/studio/angebote" {
            StudioOffers()
        } else if area.path == "/products" || area.path == "/tiers" {
            OfferShelf(products: area.path == "/products")
        } else if area.path == "/studio/kalender" {
            EditorialCalendar()
        } else if area.path == "/posts" {
            StudioPosts(opening: opening)
        } else if area.path == "/creators/me/translation" {
            StudioLanguages(target: opening["ziel"])
        } else if area.path == "/studio/activity" {
            StudioHistory(opening: opening)
        } else if area.path == "/comments" {
            StudioComments(opening: opening)
        } else if area.path == "/payments" {
            StudioIncome(area: area, opening: opening)
        } else if area.path == "/seite/ansicht" {
            FanPreview()
        } else if area.path == "/studio/beitragsansicht" {
            FanPreview(editing: true)
        } else if area.path == "/studio/knoepfe" {
            BuyButtonStudio()
        } else if area.path == "/studio/suche" {
            SEOStudio()
        } else if area.path == "/studio/postfach" {
            CreatorMail(filter: opening["filter"])
        } else if area.path == "/studio/forum/meldungen" {
            CommunityDesk()
        } else if area.path == "/creators/me/download-marks" {
            DownloadLookup()
        } else if area.path == "/creators/me/plan" {
            CreatorPlan()
        } else if area.path == "/fm/studio" {
            ClubStudio(opening: opening)
        } else if area.path == "/ecosystem/studio" {
            StudioExtensions(opening: opening)
        } else if area.path == "/pages/links" {
            StudioLinkPages(opening: opening)
        } else {
            DeskRecords(area: area, opening: opening)
        }
    }
}
