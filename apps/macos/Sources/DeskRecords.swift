import Charts
import SwiftUI

struct DeskRecords: View {
    let area: DeskArea
    let admin: AdminPageQuery
    let opening: StudioPageQuery
    @State private var pageCursor: String
    init(area: DeskArea, admin: AdminPageQuery? = nil, opening: StudioPageQuery = StudioPageQuery()) {
        self.opening = opening
        _pageCursor = State(initialValue: opening["cursor"])
        _state = State(initialValue: opening["cursor"].isEmpty ? "open" : "done")
        _memberFilter = State(initialValue: opening.memberFilter)
        let start = admin ?? AdminPageQuery([
            "/admin/reports": "/admin/meldungen", "/admin/creators": "/admin/creator",
            "/admin/scans": "/admin/uploads", "/admin/payments": "/admin/zahlungen",
        ][area.base] ?? "")
        self.area = area
        self.admin = start
        _days = State(initialValue: start.days)
        _adminFilters = State(initialValue: start.filters)
    }

    @Environment(Session.self) private var session
    @State private var query = ""
    @State private var memberFilter = Record()
    @State private var adminFilters = [String: String]()
    @State private var state = "open"
    @State private var days = 30
    @State private var revision = 0
    @State private var action: StudioAction?
    @State private var support: String?
    @State private var cursor = ""
    @State private var history = [String]()
    private var appointments: Bool { ["/requests", "/bookings", "/group-sessions"].contains(area.base) }
    private var route: String {
        if area.base.hasPrefix("/admin/") {
            return admin.route(area.base, values: adminFilters)
        }
        if area.base == "/members" { return StudioAudience.path("/members", memberFilter.object).studioCursor(pageCursor) }
        if appointments { return (area.path + "&state=" + state).studioCursor(pageCursor) }
        if area.base == "/broadcasts" { return area.path.studioCursor(pageCursor) }
        if area.dated {
            let from = Calendar.current.date(byAdding: .day, value: 1 - days, to: Date.now) ?? Date.now
            return area.path + "?from=" + StudioField.day(from) + "&to=" + StudioField.day(Date.now)
        }
        if !cursor.isEmpty { return area.path + "?before=" + cursor.segment }
        return area.path
    }
    private func entries(_ data: Record, _ rows: [Record]) -> [Record] {
        if area.base == "/retention/loyalty" { return data["rules"].array }
        if area.base == "/stream-messages" { return data["pending"].array }
        return rows.isEmpty ? data.array : rows
    }
    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Label(LocalizedStringKey(area.name), systemImage: area.icon).font(.title2.bold())
                Spacer()
                if appointments {
                    Picker("Status", selection: $state) {
                        Text("Offen").tag("open")
                        Text("Erledigt").tag("done")
                    }.labelsHidden().pickerStyle(.segmented).fixedSize()
                }
                if area.dated {
                    Picker("Zeitraum", selection: $days) {
                        ForEach(area.base == "/admin/metrics" ? StudioPeriod.choices : [7, 30, 90], id: \.self) { Text("Letzte \($0) Tage").tag($0) }
                    }.labelsHidden().fixedSize()
                } else if area.base != "/members" {
                    TextField("Einträge filtern", text: $query).textFieldStyle(.roundedBorder).frame(maxWidth: 210)
                }
                if !AdminFilter.fields(area.base).isEmpty { AdminQuery(area: area, values: $adminFilters) }
                Button("Aktualisieren", systemImage: "arrow.clockwise") { revision += 1 }.labelStyle(.iconOnly).help(
                    "Aktualisieren")
            }.padding()
            if area.base == "/members" { MemberFilterBar(filter: $memberFilter, action: $action).id(revision) }
            if !pageCursor.isEmpty { Button("Zur ersten Seite") { pageCursor = "" }.padding(.bottom, 8) }
            Divider()
                .onChange(of: state) { pageCursor = "" }
                .onChange(of: StudioAudience.path("/members", memberFilter.object)) { pageCursor = "" }
            if area.base == "/admin/metrics" {
                AdminMetrics(days: days).id("\(days)-\(revision)")
            } else {
                records
            }
        }.navigationTitle(LocalizedStringKey(area.name))
    }

    private var records: some View {
        MemberList(route) { value, rows, _ in
                let actions = area.topActions(value).filter { $0.permitted(by: session.member) }
                if area.base == "/admin/fee-rules", let creator = admin.creator {
                    AdminFeeException(creator: creator, action: $action)
                }
                if area.base == "/admin/users", value["total"].exists {
                    LabeledContent("Konten", value: value["total"].number.formatted())
                }
                if !actions.isEmpty { DeskButtons(actions: actions, pending: $action) }
                if area.base == "/team" && !DeskScope(session.member).secondFactor {
                    NavigationLink("Sicherheit einrichten") { AccountSecurity() }
                }
                if let support { SupportSession(id: support) { self.support = nil } }
                if area.base == "/payout-account", session.member?.team == nil,
                    value["review_status"].string == "rejected"
                {
                    Section("Überprüfung der Seite") {
                        if let reason = value["review_reason"].string.nonempty { Text(reason) }
                        ActionButton(
                            "Erneute Prüfung beantragen",
                            confirm: "Deine überarbeitete Seite erneut zur Prüfung einreichen?"
                        ) {
                            _ = try await session.api.record("/creators/me/review-request", .post)
                            revision += 1
                        }
                    }
                }
                if area.base == "/creators/me/theme" && session.member?.team == nil {
                    SocialConnections { revision += 1 }
                }
                if area.base == "/integrations" || area.base == "/discord" {
                    if !opening["fehler"].isEmpty || (!opening["discord"].isEmpty && opening["discord"] != "verbunden") {
                        Label("Verbindung fehlgeschlagen", systemImage: "exclamationmark.triangle").foregroundStyle(.orange)
                    } else if area.base == "/discord", opening["discord"] == "verbunden", value["server"]["status"].string == "active" {
                        Label(value["server"].name, systemImage: "checkmark.circle.fill").foregroundStyle(.green)
                    } else if let linked = opening["verknuepft"].nonempty,
                              let fresh = rows.first(where: { $0.id == linked && $0["status"].string == "active" }) {
                        Label(fresh.name, systemImage: "checkmark.circle.fill").foregroundStyle(.green)
                    }
                    ExternalConnections(info: value, discord: area.base == "/discord") { revision += 1 }
                }
                if area.base == "/wishlist" {
                    if !value["proposals"].array.isEmpty {
                        Section("Vorschläge") {
                            Records(value["proposals"].array) { wish in
                                HStack {
                                    Text(wish.name)
                                    Spacer()
                                    Button("Übernehmen") {
                                        action = StudioAction(
                                            title: "Vorschlag übernehmen", operation: "post /wishlist/items",
                                            path: "/wishlist/items",
                                            seed: Record([
                                                "suggestion_id": wish.id, "title": wish.name, "url": wish["url"].raw,
                                            ]))
                                    }
                                }
                            }
                        }
                    }
                    if !value["contributions"].array.isEmpty {
                        Section("Beiträge") { DeskFacts(row: value["contributions"]) }
                    }
                }
                if area.base == "/posts" { NavigationLink("Schnelleditor und Planung") { StudioPosts() } }
                if area.base == "/ecosystem/studio" { ExtensionsDesk(value: value, pending: $action) }
                if area.base == "/forums" { NavigationLink("Community moderieren") { CommunityDesk() } }
                if area.base == "/creators/me/highlights" {
                    NavigationLink("Verfügbare Videos") {
                        DeskRecords(
                            area: DeskArea("Videoquellen", "/creators/me/highlight-sources", "film", "editorial"))
                    }
                }
                let list = entries(value, rows)
                let visible = list.filter {
                    query.isEmpty || DeskText.search($0).localizedCaseInsensitiveContains(query)
                }
                if value["items"].exists || value.raw is [Any]
                    || ["/retention/loyalty", "/stream-messages"].contains(area.base)
                {
                    if area.base == "/team", value["limit"].exists {
                        LabeledContent("Teamplätze", value: "\(list.count) von \(value["limit"].number)")
                    }
                    if area.base == "/admin/scans" { ScanApprovals(rows: visible) { revision += 1 }.id(route) }
                    Records(visible, empty: query.isEmpty ? "Noch keine Einträge" : "Keine Treffer") { row in
                        NavigationLink {
                            DeskDetail(area: area, row: row)
                        } label: {
                            DeskRow(area: area, row: row)
                        }
                    }
                    if value["next"].exists || !history.isEmpty {
                        HStack {
                            Button("Zurück") { cursor = history.removeLast() }.disabled(history.isEmpty)
                            Spacer()
                            Button("Weitere Bestellungen") {
                                history.append(cursor)
                                cursor = value["next"].string
                            }.disabled(!value["next"].exists)
                        }
                    }
                } else {
                    DeskFacts(row: value)
                }
            }.id(revision)
            .sheet(item: $action) { selection in
                StudioEditor(selection) { row in
                    if selection.path == "/admin/support-sessions" { support = row.id }
                    revision += 1
                }
            }
    }
}

struct DeskButtons: View {
    let actions: [StudioAction]
    @Binding var pending: StudioAction?
    var body: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 192))], alignment: .leading, spacing: 8) {
            ForEach(actions) { action in
                Button(role: action.destructive ? .destructive : nil) {
                    pending = action
                } label: {
                    Label(
                        LocalizedStringKey(action.title),
                        systemImage: action.destructive
                            ? "minus.circle" : action.title == "Bearbeiten" ? "pencil" : "arrow.right.circle"
                    )
                    .frame(maxWidth: .infinity, alignment: .leading)
                }.controlSize(.large)
            }
        }.padding(.vertical, 6)
    }
}

struct DeskRow: View {
    let area: DeskArea
    let row: Record
    var body: some View {
        let label = DeskText.title(row, fallback: area.name)
        HStack(spacing: 12) {
            Image(systemName: area.icon).foregroundStyle(Color.ovateo).font(.title3).frame(width: 34, height: 34)
                .background(Color.ovateo.opacity(0.1), in: .rect(cornerRadius: 9))
            VStack(alignment: .leading, spacing: 4) {
                Text(label).font(.headline).lineLimit(2)
                let text = DeskText.subtitle(row, except: label)
                if !text.isEmpty { Text(text).foregroundStyle(.secondary).lineLimit(2) }
            }
            Spacer()
            if row["enabled"].exists {
                Text(row["enabled"].bool ? "Aktiv" : "Aus").foregroundStyle(
                    row["enabled"].bool ? Color.green : .secondary)
            } else if !row.status.isEmpty {
                Text(row.status).foregroundStyle(.secondary)
            }
        }.padding(.vertical, 5).contentShape(Rectangle())
    }
}

struct DeskDetail: View {
    let area: DeskArea
    let row: Record
    @Environment(Session.self) private var session
    @State private var resource = MemberResource()
    @State private var action: StudioAction?
    @State private var call = false
    @Environment(\.dismiss) private var dismiss
    @State private var close = false
    private var endpoint: String { area.recordPath + "/" + area.rowID(row).segment }
    var body: some View {
        List {
            if let error = resource.problem { Retry(error: error) { await load() } }
            if area.details(row) == nil || resource.value != nil {
                let info = resource.value ?? row
                let actions = detailActions(info)
                if !actions.isEmpty { DeskButtons(actions: actions, pending: $action) }
                tools(info)
                DeskFacts(row: info)
            } else if resource.loading {
                ProgressView()
            }
        }.navigationTitle(DeskText.title(row, fallback: area.name)).task { await load() }
            .sheet(item: $action, onDismiss: { if close { dismiss() } }) { selection in
                StudioEditor(selection) { _ in
                    if area.details(row) == nil || (!area.base.hasPrefix("/admin/")
                        && (selection.path == endpoint || selection.path.hasSuffix("/cancel"))) {
                        close = true
                    } else {
                        await load()
                    }
                }
            }
            .sheet(isPresented: $call) {
                CallView(route: endpoint, group: area.base == "/group-sessions").frame(minWidth: 750, minHeight: 530)
            }
    }
    private func detailActions(_ info: Record) -> [StudioAction] {
        var actions = area.rowActions(row, detail: info)
        if area.base == "/admin/reports", let member = session.member {
            actions = AdminDecision.reportActions(
                info, userID: member.id, admin: member.roles?.contains("admin") == true
            ) + actions
        }
        return actions.filter { $0.permitted(by: session.member) }
    }
    private func load() async {
        if let path = area.details(row) { await resource.fetch(path, session.api) }
    }
    @ViewBuilder private func tools(_ info: Record) -> some View {
        switch area.base {
        case "/posts":
            Records(info["media"].array) { item in
                let media = item["media"]
                NavigationLink {
                    MediaDesk(mediaID: media.id)
                } label: {
                    MemberRow(title: item.name.nonempty ?? media.name, subtitle: media.status, icon: "paperclip")
                }
            }
            NavigationLink("Beitragsstatistik") {
                StudioReport(area: DeskArea("Statistik", endpoint + "/stats", "chart.bar"))
            }
        case "/link-pages":
            NavigationLink("Link-Statistik") {
                StudioReport(
                    area: DeskArea("Link-Statistik", "/link-page/stats", "chart.bar"), filter: row["slug"].string)
            }
            NavigationLink("Seite gestalten") {
                DeskRecords(area: DeskArea(row.name, "/pages/links?slug=" + row["slug"].string.segment, "link"))
            }
        case "/statements":
            FileButton(path: endpoint + "/pdf", title: "Abrechnung-" + row["period_start"].string + ".pdf")
        case "/exports" where row["status"].string == "ready":
            FileButton(path: endpoint + "/download", title: "Ovateo-" + row["kind"].string, linked: true)
        case "/imports":
            NavigationLink("Importierte Mitglieder") {
                DeskRecords(area: DeskArea("Import", endpoint + "/members", "person.2"))
            }
        case "/promo-codes": MacPromoTools(promo: info)
        case "/requests": MacCreatorAppointmentLinks(item: info)
        case "/bookings", "/group-sessions":
            MacCreatorAppointmentLinks(item: info)
            if area.base == "/group-sessions" {
                NavigationLink("Teilnehmende") {
                    DeskRecords(area: DeskArea("Teilnehmende", endpoint + "/seats", "person.3"))
                }
            }
            Button("Call öffnen", systemImage: "video") { call = true }
        case "/courses":
            ForEach(info["modules"].array.map(DeskItem.init)) { item in
                Section(item.value.name) {
                    children([item.value], "modules", name: "Modul")
                    children(item.value["lessons"].array, "lessons", name: "Lektion")
                }
            }
        case "/members":
            if session.member?.team == nil {
                NavigationLink("Persönliche Nachricht schreiben") { MemberMessage(userID: area.rowID(row)) }
            }
            Section("Notizen") { children(info["notes"].array, "notes", name: "Notiz") }
            Section("Zugänge") { children(info["access"].array, "access", name: "Zugang") }
        case "/bundles": children(info["partners"].array, "partners", name: "Partner")
        case "/creators/me/highlights": HighlightCuts(run: info, reload: load)
        case "/creators/me/highlight-sources":
            Button("Highlights erzeugen") {
                action = StudioAction(
                    title: "Highlights erzeugen", operation: "post /creators/me/highlights",
                    path: "/creators/me/highlights",
                    seed: Record(["media_id": row.id]))
            }
        case "/forums":
            if row["kind"].string == "forum" && session.member?.team == nil {
                NavigationLink("Thema oder Fragerunde veröffentlichen") {
                    MacTopicComposer(forum: row, creator: true, changed: {})
                }
            }
            NavigationLink("Wiki und Versionsverlauf") { WikiDesk(endpoint: endpoint) }
            NavigationLink("Mitglieder") {
                DeskRecords(area: DeskArea("Mitglieder", endpoint + "/members", "person.2"))
            }
            NavigationLink("Rangliste") { DeskRecords(area: DeskArea("Rangliste", endpoint + "/ranking", "medal")) }
        case "/admin/scans":
            if let link = URL(string: row["preview_url"].string), Routes.primary(link) {
                StudioPreview(path: link.path)
            }
        case "/admin/creators" where session.member?.roles?.contains("admin") == true:
            if let fees = DeskLinkTarget("/admin/plattform/gebuehren?creator=" + row.id.segment) {
                NavigationLink("Gebührenregeln") { DeskLinkedView(target: fees) }
            }
        case "/admin/users" where !info["own"].bool:
            if let support = DeskLinkTarget("/admin/support?konto=" + row.id.segment) {
                NavigationLink("Supportzugriff starten") { DeskLinkedView(target: support) }
            }
        default: EmptyView()
        }
    }
    private func children(_ rows: [Record], _ group: String, name: String) -> some View {
        Records(rows) { child in
            let clips = group == "clips"
            let base = clips ? "/creators/me/highlight-clips/:id" : area.base + "/:id/" + group + "/:id"
            let url =
                (clips ? "/creators/me/highlight-clips" : endpoint + "/" + group) + "/"
                + child.text("id", "entitlement_id").segment
            HStack {
                Text(DeskText.title(child, fallback: name)).lineLimit(2)
                Spacer()
                if StudioAction.catalog["patch " + base].exists {
                    ActionButton("Bearbeiten") {
                        let full = group == "lessons" ? try await session.api.record(url) : child
                        action = StudioAction(
                            title: name + " bearbeiten", operation: "patch " + base, path: url, seed: full)
                    }
                }
                if clips { FileButton(path: url + "/download", title: child.name + ".mp4", media: true) }
                Button("Entfernen", role: .destructive) {
                    action = StudioAction(
                        title: name + " entfernen", operation: "delete " + base, path: url,
                        message: name + " wirklich entfernen?", destructive: true)
                }
            }
        }
    }
}

private struct DeskItem: Identifiable {
    let value: Record
    var id: String { value.id }
    init(_ value: Record) { self.value = value }
}

struct DeskFacts: View {
    @Environment(\.locale) private var locale
    let row: Record
    var depth = 0
    var body: some View {
        if row.object.isEmpty {
            if row.array.isEmpty {
                Text(DeskText.value(row)).textSelection(.enabled)
            } else {
                DeskArray(items: row.array, depth: depth)
            }
        } else {
            ForEach(DeskText.visible(row), id: \.self) { key in
                let value = row[key]
                let label = MacLanguage.label(DeskText.label(key), locale)
                if !value.money.isEmpty {
                    LabeledContent(label, value: value.money)
                } else if value.raw is [Any] {
                    if !value.array.isEmpty {
                        DisclosureGroup(label + " · " + String(value.array.count)) {
                            AnyView(DeskArray(items: value.array, depth: depth + 1))
                        }
                    }
                } else if !value.object.isEmpty {
                    DisclosureGroup(label) { AnyView(DeskFacts(row: value, depth: depth + 1)) }
                } else if let url = URL(string: value.string), Routes.secure(url), url.host != nil,
                    ["url", "link_url", "tracking_url", "stripe_url"].contains(key)
                {
                    Link(label, destination: url)
                } else if value.string.hasPrefix("data:image/jpeg;base64,"),
                    let bytes = Data(base64Encoded: String(value.string.dropFirst(23))),
                    let image = NSImage(data: bytes)
                {
                    Image(nsImage: image).resizable().scaledToFit().frame(maxHeight: 260)
                } else if key.hasSuffix("_minor"),
                    let currency = row["currency"].string.nonempty ?? row["amount"]["currency"].string.nonempty
                {
                    LabeledContent(label, value: Record(["amount_minor": value.number, "currency": currency]).money)
                } else {
                    let text = DeskText.value(value)
                    if text.count > 70 {
                        VStack(alignment: .leading, spacing: 5) {
                            Text(label).foregroundStyle(.secondary)
                            Text(text).textSelection(.enabled)
                        }
                    } else {
                        LabeledContent(label, value: text).textSelection(.enabled)
                    }
                }
            }
        }
    }
}

private struct DeskArray: View {
    let items: [Record]
    let depth: Int
    var body: some View {
        if items.count > 3 && items.allSatisfy({ $0.raw is NSNumber }) {
            Chart(Array(items.enumerated()), id: \.offset) { index, item in
                BarMark(x: .value("Position", index + 1), y: .value("Wert", item.number)).foregroundStyle(
                    Color.ovateo.gradient)
            }.frame(height: 145)
        } else {
            Records(items) { item in
                if !item.money.isEmpty {
                    Text(item.money)
                } else if item.object.isEmpty {
                    Text(DeskText.value(item)).textSelection(.enabled)
                } else {
                    DisclosureGroup(DeskText.title(item, fallback: "Details")) {
                        AnyView(DeskFacts(row: item, depth: depth + 1))
                    }
                }
            }
        }
    }
}
