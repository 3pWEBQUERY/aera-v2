import SwiftUI

extension FanPreview {
    init(link: String) {
        let params = URLComponents(string: link)?.queryItems ?? []
        func value(_ name: String) -> String { params.first { $0.name == name }?.value ?? "" }
        let role = value("als")
        let lang = value("sprache")
        let detail = [
            ("beitrag", "posts"), ("produkt", "products"), ("bundle", "bundles"), ("kurs", "courses"),
        ].first {
            !value($0.0).isEmpty
        }
        let audience = PreviewAudience(
            role: role == "follower" || UUID(uuidString: role) != nil ? role : "visitor",
            locale: ["de", "en", "es", "fr", "it", "nl", "pt"].contains(lang) ? lang : "de")
        self.init(
            initial: audience, target: detail?.1 ?? "", slug: detail.map { value($0.0) } ?? "",
            small: value("breite") == "handy", origin: URL(string: link))
    }
}

@MainActor struct DeskLinkTarget {
    static let adminRoutes = [
        "meldungen": "/admin/reports", "uploads": "/admin/scans",
        "massnahmen": "/admin/moderation-actions",
        "creator": "/admin/creators", "kennzahlen": "/admin/metrics", "server": "/admin/server",
        "plattform": "/admin/feature-flags", "plattform/gebuehren": "/admin/fee-rules",
        "konten": "/admin/users", "support": "/admin/users",
        "zahlungen": "/admin/payments", "plattform/hinweise": "/admin/system-messages",
        "protokoll": "/admin/audit-log",
    ]
    let area: DeskArea
    let id: String?
    let group: Bool
    let admin: Bool
    let adminQuery: AdminPageQuery
    let support: Bool
    let create: Bool
    init?(_ path: String) {
        adminQuery = AdminPageQuery(path)
        let path = path.hasPrefix("/admin/") ? String(path.prefix { $0 != "?" }) : path
        guard path.hasPrefix("/studio/") || path.hasPrefix("/admin/"), !path.contains("//") else {
            return nil
        }
        var parts = path.split(separator: "/").map(String.init)
        admin = parts.removeFirst() == "admin"
        if !admin, parts.count == 4, parts.prefix(2).elementsEqual(["calls", "gruppen"]), parts.last == "bearbeiten",
            UUID(uuidString: parts[2]) != nil
        {
            parts.removeLast()
        }
        id = UUID(uuidString: parts.last ?? "") == nil ? nil : parts.removeLast()
        group = !admin && parts == ["postfach", "gruppe"]
        if group { parts.removeLast() }
        create = !admin && parts.last == "neu" && id == nil
        if create { parts.removeLast() }
        let base = parts.joined(separator: "/")
        support = admin && base == "support"
        if admin {
            guard id == nil || ["creator", "konten", "meldungen", "support"].contains(base),
                let route = Self.adminRoutes[base],
                let match = (DeskArea.administration + DeskArea.moderation).first(where: {
                    $0.path == route
                })
            else { return nil }
            area = match
        } else {
            let creatable = [
                "forum", "chat", "anfragen/angebote", "calls/angebote", "calls/gruppen", "rundnachrichten",
            ]
            let details =
                creatable + ["anfragen", "calls", "mitglieder", "kurse", "highlights", "auswertungen", "postfach"]
            guard !create || !group,
                create ? creatable.contains(base) : id != nil && details.contains(base),
                let match = MacNavigation.studioTool("/studio/" + base)
            else { return nil }
            area = match
        }
    }
    func permits(isCreator: Bool, team: Member.Team?, roles: [String]) -> Bool {
        if admin {
            return DeskScope.permitsAdmin(area.path, roles: roles, team: team)
        }
        if area.path == "/analytics", id != nil, let team {
            return isCreator && team.roles.contains("editorial")
        }
        if area.base == "/forums" && team != nil { return false }
        if create,
            !area.topActions(Record()).contains(where: {
                $0.operation == "post " + area.recordPath && $0.allowed(team)
            })
        {
            return false
        }
        return isCreator && area.permits(team)
    }
}

struct DeskLinkedView: View {
    let target: DeskLinkTarget
    var opening = StudioPageQuery()
    var body: some View {
        let area = target.area
        if target.support {
            LinkedSupport(area: area, id: target.id, account: target.adminQuery.account)
        } else if target.create || ["/forums", "/booking-types", "/request-types"].contains(area.base) {
            LinkedRecord(area: area, id: target.id, opening: opening)
        } else if let id = target.id {
            if area.path == "/studio/postfach" {
                ConversationView(id: id, group: target.group)
            } else if area.base == "/courses" {
                CourseWorkshop(id: id)
            } else if area.base == "/analytics" {
                StudioReport(
                    area: DeskArea("Beitragsstatistik", "/posts/" + id.segment + "/stats", "chart.bar"))
            } else {
                DeskDetail(area: area, row: Record([area.base == "/members" ? "user_id" : "id": id]))
            }
        } else if target.admin {
            DeskRecords(area: area, admin: target.adminQuery)
        } else {
            DeskDestination(area: area, opening: opening)
        }
    }
}

private struct LinkedRecord: View {
    @Environment(\.locale) private var locale
    let area: DeskArea
    let id: String?
    let opening: StudioPageQuery
    @Environment(Session.self) private var session
    @State private var source = MemberResource()
    @State private var created: String?
    @State private var action: StudioAction?
    var body: some View {
        Group {
            if let channel = id ?? created {
                if area.details(Record(["id": channel])) != nil {
                    DeskDetail(area: area, row: Record(["id": channel]))
                } else if let row = source.rows.first(where: { $0.id.lowercased() == channel.lowercased() }) {
                    DeskDetail(area: area, row: row)
                } else if let error = source.problem {
                    Retry(error: error) { await source.fetch(area.path, session.api) }
                } else if source.value == nil {
                    ProgressView()
                } else {
                    ContentUnavailableView("Eintrag nicht gefunden", systemImage: area.icon)
                }
            } else if let create = area.topActions(Record()).first(where: {
                $0.operation == "post " + area.recordPath && $0.allowed(session.member?.team)
            }) {
                Button(create.title) { action = create }.buttonStyle(.borderedProminent).onAppear {
                    action = create
                }
            } else {
                ContentUnavailableView("Kein Zugriff", systemImage: "lock")
            }
        }
        .task(id: id ?? created) {
            if let entry = id ?? created, area.details(Record(["id": entry])) == nil {
                await source.fetch(area.path, session.api)
            }
        }.sheet(item: $action) { entry in
            StudioEditor(opening.prefill(entry, locale: locale)) { saved in created = saved.id.nonempty }
        }
    }
}

private struct LinkedSupport: View {
    let area: DeskArea
    let id: String?
    let account: String
    @State private var opened: String?
    @State private var ended = false
    @State private var action: StudioAction?
    var body: some View {
        List {
            if let opened {
                SupportSession(id: opened) {
                    self.opened = nil
                    ended = true
                }
            } else if ended {
                Label("Zugriff beendet", systemImage: "lock")
            } else if let id {
                Button("Protokollierten Supportzugriff öffnen") { opened = id }
            } else if let start = area.topActions(Record()).first(where: {
                $0.path == "/admin/support-sessions"
            }) {
                Button(LocalizedStringKey(start.title)) {
                    var entry = start
                    entry.seed = Record(["account": account])
                    action = entry
                }
                Text(
                    "Für den zeitlich begrenzten Lesezugriff sind ein Konto und eine Begründung erforderlich."
                )
                .foregroundStyle(.secondary)
            }
        }.navigationTitle("Support").sheet(item: $action) { entry in
            StudioEditor(entry) { result in opened = result.id.nonempty }
        }
    }
}
