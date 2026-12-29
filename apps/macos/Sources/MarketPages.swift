import SwiftUI

struct MacCreatorCollaboration: View {
    @Environment(Session.self) private var session
    var body: some View {
        if session.member?.creatorId != nil, session.member?.team == nil {
            List {
                Section("Kooperationen") {
                    NavigationLink { IncomingPartnerships() } label: {
                        Label("Beteiligungen", systemImage: "tray.and.arrow.down")
                    }
                    NavigationLink { CreatorRevenueShares() } label: {
                        Label("Umsatzteilung", systemImage: "arrow.triangle.branch")
                    }
                    ForEach([
                        DeskArea("Gastbeiträge", "/guest-posts", "person.crop.square"),
                        DeskArea("Pakete", "/bundles", "shippingbox")
                    ]) { area in
                        NavigationLink { DeskDestination(area: area) } label: {
                            Label(area.name, systemImage: area.icon)
                        }
                    }
                }
                if session.member?.mfaVerified == true {
                    NavigationLink {
                        MemberList("/me/split-income?limit=50") { _, rows, _ in
                            Records(rows, empty: "Keine Einnahmen") { row in
                                MemberRow(title: row.name.nonempty ?? DeskText.label(row["kind"].string),
                                          subtitle: [row["creator_name"].string, row["role"].string, row["paid_at"].date].filter { !$0.isEmpty }.joined(separator: " · "),
                                          detail: CreatorShareDraft.net(row))
                                if let status = row["transfer_status"].string.nonempty {
                                    LabeledContent("Status", value: DeskText.label(status))
                                }
                                if row["returned_minor"].number > 0 {
                                    LabeledContent("Erstattet", value: Market.money(row["returned_minor"].number, row["currency"].string))
                                }
                            }
                        }
                    } label: { Label("Geteilte Einnahmen", systemImage: "chart.pie") }
                }
            }.navigationTitle("Kooperationen")
        } else {
            ContentUnavailableView("Kein Zugriff", systemImage: "lock")
        }
    }
}

struct MacOfferLink {
    let booking: Bool
    let handle: String
    let id: String
    let currency: String?
    init?(_ url: URL) {
        let path = url.pathComponents.filter { $0 != "/" }
        guard path.count == 4, ["anfragen", "calls"].contains(path[0]), path[1] == "neu",
              CreatorOptions.validHandle(path[2]), UUID(uuidString: path[3]) != nil else { return nil }
        booking = path[0] == "calls"
        handle = path[2]
        id = path[3]
        currency = booking ? nil : FanLink(url)["waehrung"].flatMap { Market.currencies.contains($0) ? $0 : nil }
    }
    func price(_ row: Record, fallback: String) -> Record? {
        let prices = row["prices"].array
        if let currency { return prices.first { $0["currency"].string == currency } }
        return prices.first { $0["currency"].string == fallback } ?? prices.first
    }
}

struct MacOfferOrder: View {
    let url: URL
    @Environment(Session.self) private var session
    @Environment(MacNavigation.self) private var navigation
    var body: some View {
        if let link = MacOfferLink(url) {
            MemberList("/creators/" + link.handle.segment) { data, _, _ in
                let creator = data["creator"]
                if creator.id == session.member?.creatorId {
                    Button("Studio") { navigation.go(link.booking ? "/studio/calls" : "/studio/anfragen") }
                } else if let row = data[link.booking ? "call_offers" : "request_offers"].array.first(where: { $0.id == link.id }),
                          let price = link.price(row, fallback: creator["default_currency"].string) {
                    MemberRow(title: row.name, subtitle: creator.name, detail: price.money, icon: link.booking ? "video" : "envelope")
                    if let description = row["description"].string.nonempty { Text(description) }
                    if link.booking {
                        LabeledContent("Minuten", value: String(row["minutes"].number))
                    } else {
                        LabeledContent("Lieferfrist in Tagen", value: String(row["delivery_days"].number))
                    }
                    NavigationLink("Weiter") {
                        CheckoutView(creatorID: creator.id, kind: link.booking ? "booking" : "request", item: row, price: price)
                    }
                } else { ContentUnavailableView("Angebot nicht verfügbar", systemImage: "calendar") }
                Button(creator.name) { session.open("/c/" + link.handle.segment, creator.name) }
            }
        } else { ContentUnavailableView("Unvollständiger Link", systemImage: "link") }
    }
}

struct MacAppointment {
    let row: Record
    let group: Bool
    var creator: Bool { group ? row["side"].string == "creator" : row["fan"].exists }
    var seat: Record { group ? row["seat"] : row }
    var booked: Bool { seat["status"].string == "booked" }
    var canLeave: Bool { !creator && booked && seat[group ? "can_leave" : "can_cancel"].bool }
    var canBuy: Bool {
        guard !creator, group, row["status"].string == "published", row["seats_left"].number > 0 else { return false }
        return !seat.exists || (seat["status"].string == "canceled" && seat["canceled_by"].string != "creator")
    }
    var price: Record? {
        if booked { return seat["price"] }
        let prices = row["prices"].array
        return prices.first { $0["currency"].string == row["creator"]["default_currency"].string } ?? prices.first
    }
    static func link(_ value: String) -> URL? {
        let text = value.trimmingCharacters(in: .whitespacesAndNewlines)
        let withScheme = text.range(of: #"^[A-Za-z][A-Za-z0-9+.-]*:"#, options: .regularExpression) != nil
        guard let url = URL(string: withScheme ? text : "https://" + text),
              ["https", "http"].contains(url.scheme?.lowercased() ?? ""), url.host?.contains(".") == true,
              url.user == nil, url.password == nil else { return nil }
        return url
    }
    static func time(_ value: Record, zone: String?) -> String {
        guard let date = value.string.apiDate, let zone, let tz = TimeZone(identifier: zone) else { return value.date }
        let format = DateFormatter()
        format.timeZone = tz
        format.dateStyle = .medium
        format.timeStyle = .short
        return format.string(from: date) + " " + (tz.abbreviation(for: date) ?? zone)
    }
}

struct MacRoomEntry: View {
    let id: String
    let group: Bool
    @Environment(Session.self) private var session
    @State private var window: MacCallWindow?
    @State private var errorMessage: String?
    var path: String { (group ? "/group-sessions/" : "/bookings/") + id.segment }
    var body: some View {
        Group {
            if let window {
                if !group || window.row["side"].string == "creator" || ["booked", "completed"].contains(window.row["seat"]["status"].string) {
                    CallView(route: path, group: group)
                } else { MacBooking(id: id, group: group) }
            } else if let errorMessage { Retry(error: errorMessage) { await load() } }
            else { ProgressView() }
        }.task(id: path) { await load() }
    }
    private func load() async {
        window = nil
        errorMessage = nil
        do { window = try await MacCallWindow.load(path, group: group, api: session.api) }
        catch { if !Task.isCancelled { errorMessage = error.localizedDescription } }
    }
}

struct MacBooking: View {
    let id: String
    let group: Bool
    @Environment(Session.self) private var session
    @Environment(MacNavigation.self) private var navigation
    @State private var room = false
    @State private var moving = false
    private var path: String { (group ? "/group-sessions/" : "/bookings/") + id.segment }
    var body: some View {
        MemberList(path) { row, _, reload in
            let booking = MacAppointment(row: row, group: group)
            let creator = row["creator"]
            MemberRow(title: row.name, subtitle: creator.name + " · " + row.status, detail: booking.seat["price"].money, icon: "video")
            LabeledContent("Beginn", value: MacAppointment.time(row["starts_at"], zone: session.member?.timeZone))
            LabeledContent("Ende", value: MacAppointment.time(row["ends_at"], zone: session.member?.timeZone))
            if let text = row.text("topic", "description").nonempty { Text(text) }
            if let note = row["note"].string.nonempty { Text(note) }
            if booking.creator {
                Button("Studio") { navigation.go("/studio/calls/" + (group ? "gruppen/" : "") + id.segment) }
            } else {
                if group {
                    LabeledContent("Freie Plätze", value: "\(row["seats_left"].number) / \(row["seats"].number)")
                    if booking.seat.exists { LabeledContent("Status", value: booking.seat.status) }
                    if booking.canBuy, let price = booking.price {
                        LabeledContent("Kostenlose Stornierung bis (Stunden vor Beginn)", value: String(row["cancel_hours"].number))
                        NavigationLink {
                            CheckoutView(creatorID: creator.id, kind: "group_session", item: row, price: price)
                        } label: { MemberRow(title: booking.seat.exists ? "Erneut buchen" : "Platz buchen", detail: price.money) }
                    }
                }
                if booking.booked {
                    if booking.canLeave {
                        LabeledContent("Kostenlos absagbar bis", value: MacAppointment.time(booking.seat["free_until"], zone: session.member?.timeZone))
                    }
                    TimelineView(.periodic(from: .now, by: 5)) { context in
                        switch MacCallWindow(row: row, group: group).phase(context.date) {
                        case .open: Button("Am Call teilnehmen", systemImage: "video") { room = true }
                        case .early: LabeledContent("Raum öffnet", value: MacAppointment.time(row["room_opens_at"], zone: session.member?.timeZone))
                        case .closed: EmptyView()
                        }
                    }
                    if !group && row["move_asked"].bool { Label("Verschiebung angefragt", systemImage: "calendar.badge.clock") }
                    if !group && row["can_move"].bool {
                        Button("Termin verschieben") { moving = true }
                            .sheet(isPresented: $moving) {
                                VStack {
                                    MemberList(path + "/slots") { times, _, refresh in
                                        Records(times["slots"].array, empty: "Keine freien Termine") { slot in
                                            let when = MacAppointment.time(slot, zone: session.member?.timeZone)
                                            ActionButton(when, confirm: "Auf \(when) verschieben?") {
                                                do {
                                                    _ = try await session.api.record(path + "/move", .post, ["start": slot.string])
                                                    await reload()
                                                    moving = false
                                                } catch { await refresh(); throw error }
                                            }
                                        }
                                    }
                                    Button("Schließen") { moving = false }.keyboardShortcut(.cancelAction)
                                }.padding().frame(width: 490, height: 420)
                            }
                    }
                    if booking.canLeave {
                        ActionButton("Termin absagen", confirm: "Termin verbindlich absagen? Es gelten die Bedingungen der Buchung.", destructive: true) {
                            _ = try await session.api.record(path + (group ? "/leave" : "/cancel"), .post, group ? nil : [:])
                            await reload()
                        }
                    }
                }
                if let handle = creator["handle"].string.nonempty {
                    Button(creator.name) { session.open("/c/" + handle.segment, creator.name) }
                }
            }
        }.navigationTitle("Call")
            .sheet(isPresented: $room) { CallView(route: path, group: group).frame(minWidth: 750, minHeight: 530) }
    }
}

enum MacHistory: Equatable {
    case requests, calls, groups, payments
    func route(done: Bool, cursor: String?) -> String {
        if self == .payments { return Routes.query("/me/payments", [("limit", "30"), ("cursor", cursor)]) }
        let path = self == .requests ? "/requests" : self == .calls ? "/bookings" : "/group-sessions"
        return Routes.query(path, [("as", self == .groups ? nil : "fan"), ("state", done ? "done" : "open"),
                                   ("limit", done ? "20" : nil), ("cursor", done ? cursor : nil)])
    }
    static func followed(_ creators: [Record], subscriptions: [Record]) -> [Record] {
        let subscribed = Set(subscriptions.filter { $0["status"].string != "canceled" }.map { $0["creator"].id })
        return creators.filter { ($0["following"].bool || $0["membership"].exists) && !subscribed.contains($0.id) }
    }
    static func giftURL(_ gift: Record) -> URL? {
        let handle = gift["creator"]["handle"].string
        guard gift["mine"].bool, gift["status"].string == "redeemed", CreatorOptions.validHandle(handle) else { return nil }
        let root = "/c/" + handle.segment
        if gift["kind"].string == "tier" { return Routes.url(root) }
        let path = gift["target_path"].string
        let parts = path.components(separatedBy: "/")
        guard parts.count == 3, parts[0].isEmpty, parts[1] == "beitrag", !parts[2].segment.isEmpty else { return nil }
        return Routes.url(root + "/beitrag/" + parts[2].segment)
    }
}

struct MacAppointments: View {
    let url: URL
    let requests: Bool
    @State private var group: Bool
    @State private var done: Bool
    init(url: URL, requests: Bool) {
        self.url = url
        self.requests = requests
        let link = FanLink(url)
        let groups = !requests && link["gruppen"] != nil
        _group = State(initialValue: groups)
        _done = State(initialValue: groups || link.cursor != nil)
    }
    var body: some View {
        VStack {
            HStack {
                if !requests {
                    Picker("Calls", selection: $group) {
                        Text("Einzelcalls").tag(false)
                        Text("Gruppen").tag(true)
                    }
                }
                Picker("Status", selection: $done) {
                    Text("Offen").tag(false)
                    Text("Abgeschlossen").tag(true)
                }
            }.pickerStyle(.segmented).labelsHidden().padding(.horizontal)
            let kind: MacHistory = requests ? .requests : group ? .groups : .calls
            MacHistoryList(kind: kind, done: done, link: FanLink(url)).id("\(kind)-\(done)")
        }
    }
}

struct MacHistoryList: View {
    let kind: MacHistory
    let done: Bool
    @Environment(Session.self) private var session
    @State private var cursor: String?
    @State private var resource = MemberResource()
    init(kind: MacHistory, done: Bool, link: FanLink) {
        self.kind = kind
        self.done = done
        let initial = kind == .groups ? link["gruppen"] : link.cursor
        _cursor = State(initialValue: done && (initial?.utf8.count ?? 0) <= 1024 ? initial : nil)
    }
    private var path: String { kind.route(done: done, cursor: cursor) }
    private func reload() async { await resource.fetch(path, session.api) }
    var body: some View {
        List {
            if kind == .payments { NavigationLink("Bestellungen") { Shipments() } }
            if cursor != nil { Button("Zur ersten Seite") { cursor = nil } }
            if let problem = resource.problem { Retry(error: problem) { await reload() } }
            if resource.value != nil {
                switch kind {
                case .payments:
                    Records(resource.rows, empty: "Noch keine Käufe") { item in purchase(item) }
                case .requests:
                    Records(resource.rows, empty: "Keine Anfragen") { item in
                        NavigationLink { RequestDetail(id: item.id) } label: {
                            MemberRow(title: item.name, subtitle: item["creator"].name + " · " + item.status,
                                      detail: item["created_at"].date, icon: "text.bubble")
                        }
                    }
                default:
                    Records(resource.rows, empty: "Keine Termine") { item in
                        NavigationLink { MacBooking(id: item.id, group: kind == .groups) } label: {
                            MemberRow(title: item.name, subtitle: item["creator"].name + " · " + (kind == .groups ? item["seat"].status : item.status),
                                      detail: MacAppointment.time(item["starts_at"], zone: session.member?.timeZone), icon: "video")
                        }
                    }
                }
                if let next = resource.cursor, next != cursor, done {
                    Button("Nächste Seite") { cursor = next }
                }
            }
        }.id(path).task(id: path) { await reload() }.refreshable { await reload() }
            .overlay { if resource.loading { ProgressView() } }
    }
    @ViewBuilder private func purchase(_ item: Record) -> some View {
        let details = [item["creator"].name, MacAppointment.time(item["paid_at"], zone: session.member?.timeZone),
                       DeskText.label(item["method"].string), item["status"].string == "succeeded" ? "" : item.status]
        Section {
            MemberRow(title: item.name, subtitle: details.filter { !$0.isEmpty }.joined(separator: " · "), detail: item["amount"].money)
            if item["receipt_number"].exists {
                FileButton(path: "/me/payments/" + item.id.segment + "/receipt", title: "Beleg-" + item["receipt_number"].string + ".pdf")
            }
            if let code = item["gift_code"].string.nonempty, let link = Routes.url("/geschenk/" + code.segment) {
                NavigationLink("Geschenk öffnen") { InvitationView(kind: "geschenk", token: code, source: link) }
                ShareLink("Geschenk teilen", item: link)
            }
        }
    }
}

struct MacFollowedPlans: View {
    let subscriptions: [Record]
    let link: FanLink
    @Environment(Session.self) private var session
    @State private var library = MemberResource()
    @State private var page: Int?
    var body: some View {
        let creators = MacHistory.followed(library.rows, subscriptions: subscriptions)
        let pages = max(1, (creators.count + 5) / 6)
        let current = min(pages, max(1, page ?? Int(link["seite"] ?? "") ?? 1))
        Group {
            if library.value == nil && library.problem == nil { ProgressView().controlSize(.small).task { await reload() } }
            if let problem = library.problem { Retry(error: problem) { await reload() } }
            if !creators.isEmpty {
                Section("Meine Creator") {
                    ForEach(Array(creators.dropFirst((current - 1) * 6).prefix(6)), id: \.id) { creator in
                        MacFollowedCreator(item: creator)
                    }
                    if pages > 1 {
                        HStack {
                            Button("Zurück") { page = current - 1 }.disabled(current <= 1)
                            Text("\(current) / \(pages)").monospacedDigit()
                            Button("Weiter") { page = current + 1 }.disabled(current >= pages)
                        }.buttonStyle(.borderless)
                    }
                }
            }
            if let result = link["discord"] {
                if result == "beigetreten" { Label("Beigetreten", systemImage: "checkmark.circle") }
                else { Label("Discord-Verbindung fehlgeschlagen", systemImage: "exclamationmark.triangle") }
            }
        }
    }
    private func reload() async { await library.fetch("/library/creators", session.api) }
}

private struct MacFollowedCreator: View {
    let item: Record
    @Environment(Session.self) private var session
    @State private var resource = MemberResource()
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                MemberRow(title: item.name, subtitle: item["membership"].string.nonempty ?? "Kostenlos", icon: "person.circle")
                Spacer()
                if item["online"].bool {
                    Button("Profil öffnen") { session.open("/c/" + item["handle"].string.segment, item.name) }
                        .buttonStyle(.borderless)
                } else { Text("Offline") }
            }
            if let error = resource.problem { Retry(error: error) { await reload() } }
            if let data = resource.value, data["creator"].id == item.id, !data["creator"]["membership_tier_id"].exists {
                ForEach(data["tiers"].array, id: \.id) { tier in
                    NavigationLink {
                        List { OfferSection(creator: data["creator"], kind: "tier", item: tier) }
                    } label: {
                        let monthly = tier["prices"].array.filter { $0["billing_interval"].string == "month" }
                        let price = monthly.first { $0["currency"].string == data["creator"]["default_currency"].string } ?? monthly.first
                        MemberRow(title: tier.name, subtitle: tier["benefits"].array.map(\.string).joined(separator: " · "),
                                  detail: price?.priceLabel ?? "", icon: "star")
                    }
                }
            }
        }.padding(.vertical, 5).task(id: item["handle"].string) { await reload() }
    }
    private func reload() async {
        guard item["online"].bool, !item["membership"].exists, CreatorOptions.validHandle(item["handle"].string) else { return }
        let path = Routes.query("/creators/" + item["handle"].string, [("locale", session.member?.locale)])
        await resource.fetch(path, session.api)
    }
}

struct MacAppointmentBuyer {
    var displayName = ""
    var zone = ""
    func needsName(kind: String, member: Member?) -> Bool {
        ["request", "booking", "group_session"].contains(kind) && member != nil && member?.displayName?.nonempty == nil
    }
    func valid(kind: String, member: Member?, topic: String) -> Bool {
        (!needsName(kind: kind, member: member) || displayName.marketLength(1, 80)) &&
        (kind != "booking" || topic.utf16.count <= 1000)
    }
    func updates(kind: String, member: Member?) -> [String: Any] {
        var fields = [String: Any]()
        if needsName(kind: kind, member: member) { fields["display_name"] = displayName.trimmedMarketText }
        if kind == "booking", member != nil, member?.creatorId == nil, !zone.isEmpty,
           zone != member?.timeZone, TimeZone(identifier: zone) != nil { fields["time_zone"] = zone }
        return fields
    }
}

struct MacBuyerFields: View {
    @Binding var buyer: MacAppointmentBuyer
    let kind: String
    @Environment(Session.self) private var session
    var body: some View {
        if buyer.needsName(kind: kind, member: session.member) {
            TextField("Anzeigename", text: $buyer.displayName)
        }
        if kind == "booking", let user = session.member, user.creatorId == nil {
            Picker("Zeitzone", selection: $buyer.zone) {
                Text(user.timeZone ?? TimeZone.current.identifier).tag("")
                ForEach(TimeZone.knownTimeZoneIdentifiers.filter { $0 != user.timeZone }, id: \.self) { Text($0).tag($0) }
            }.pickerStyle(.menu)
        }
        if !buyer.updates(kind: kind, member: session.member).isEmpty {
            Text("Beim Prüfen der Bestellung werden die geänderten Profildaten gespeichert.")
                .font(.caption).foregroundStyle(.secondary)
        }
    }
}

struct MacLicenseKey: View {
    let value: String
    @State private var copied = false
    var body: some View {
        HStack {
            Text(value).textSelection(.enabled).font(.body.monospaced()).privacySensitive()
            Spacer()
            Button {
                let board = NSPasteboard.general
                board.prepareForNewContents(with: .currentHostOnly)
                copied = board.setString(value, forType: .string)
                let count = board.changeCount
                Task { @MainActor in
                    try? await Task.sleep(for: .seconds(60))
                    if board.changeCount == count { board.clearContents() }
                    copied = false
                }
            } label: {
                Label("Kopieren", systemImage: copied ? "checkmark" : "doc.on.doc")
            }.buttonStyle(.borderless)
        }
    }
}

struct MacPromoTools: View {
    let promo: Record
    static func code(_ item: Record) -> String? {
        guard ["active", "scheduled"].contains(item["status"].string) else { return nil }
        return item["code"].string.nonempty
    }
    var body: some View {
        if let code = Self.code(promo) {
            HStack {
                Button("Code kopieren", systemImage: "doc.on.doc") {
                    NSPasteboard.general.clearContents()
                    NSPasteboard.general.setString(code, forType: .string)
                }
                if let url = promo.mediaURL {
                    ShareLink(item: url, message: Text(code + " · " + String(promo["percent"].number) + " %")) {
                        Label("Teilen", systemImage: "square.and.arrow.up")
                    }
                }
            }.buttonStyle(.borderless)
        }
        let cap = promo["max_redemptions"]
        LabeledContent("Einlösungen", value: String(promo["redemptions"].number) + (cap.exists ? " / " + String(cap.number) : ""))
        Records(promo["revenue"].array) { LabeledContent("Umsatz", value: $0.money) }
    }
}

struct MacCreatorAppointmentLinks: View {
    let item: Record
    @Environment(MacNavigation.self) private var navigation
    var body: some View {
        if let fan = item["fan"]["user_id"].string.nonempty, UUID(uuidString: fan) != nil {
            Button("Mitglied öffnen", systemImage: "person.crop.circle") { navigation.go("/studio/mitglieder/" + fan) }
        }
        if let conversation = item["conversation_id"].string.nonempty, UUID(uuidString: conversation) != nil {
            Button("Gespräch öffnen", systemImage: "bubble.left.and.bubble.right") { navigation.go("/studio/postfach/" + conversation) }
        }
        if item["side"].string == "creator", item["status"].string != "draft", UUID(uuidString: item.id) != nil {
            DisclosureGroup("Teilnehmende") {
                NavigationLink("Mitglieder") {
                    MemberList("/group-sessions/" + item.id.segment + "/seats") { _, rows, _ in
                        Records(rows, empty: "Keine Teilnehmenden") { seat in
                            let fan = seat["fan"]
                            MemberRow(title: fan.name, subtitle: seat.status, detail: seat["booked_at"].date, icon: seat["joined"].bool ? "video.fill" : "person")
                            if UUID(uuidString: fan["user_id"].string) != nil {
                                Button("Mitglied öffnen") { navigation.go("/studio/mitglieder/" + fan["user_id"].string) }
                            }
                        }
                    }
                }
            }
        }
    }
}
