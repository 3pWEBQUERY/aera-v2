import SwiftUI

struct StudioOfferSnapshot {
    let creator: Record
    let version = UUID()
    var features: Set<String>
    let tiers, products, courses, bundles, passes: [Record]
    let paid: Bool
    var currency: String { creator["default_currency"].string }
    var showBundles: Bool {
        (features.contains("shop") && !products.isEmpty) || (features.contains("courses") && !courses.isEmpty)
    }
    var canBundle: Bool {
        (products.filter { !$0["goods"].exists } + courses).contains { $0["status"].string == "published" }
    }
    var showRetention: Bool { features.contains("memberships") && !tiers.isEmpty }
    var empty: Bool { features.isDisjoint(with: ["memberships", "shop", "tips", "courses"]) }
    var sortedTiers: [Record] {
        tiers.sorted { monthlyPrice($0)["amount_minor"].number < monthlyPrice($1)["amount_minor"].number }
    }
    func monthlyPrice(_ tier: Record) -> Record {
        tier["prices"].array.first { $0["currency"].string == currency && $0["billing_interval"].string == "month" }
            ?? Record()
    }

    @MainActor static func load(_ api: API) async throws -> StudioOfferSnapshot {
        let creator = try await api.record("/creators/me")
        guard Market.currencies.contains(creator["default_currency"].string) else { throw APIError.unexpected }
        let features = Set(
            try await api.record("/creators/me/features").items.filter { $0["enabled"].bool }.map { $0["key"].string })
        let paid = try await api.record("/creators/me/publish-state")["paid_offers_visible"].bool
        let tiers = features.contains("memberships") ? try await api.record("/tiers?limit=100").items : []
        let posts = features.contains("posts") ? try await api.record("/passes").items : []
        let store = features.contains("shop") || features.contains("courses")
        let products = store ? try await api.record("/products?limit=100").items : []
        let courses = store ? try await api.record("/courses?limit=100").items : []
        let bundles = store ? try await api.record("/bundles?limit=100").items : []
        return StudioOfferSnapshot(
            creator: creator, features: features, tiers: tiers, products: products, courses: courses, bundles: bundles,
            passes: posts, paid: paid)
    }
    static func count(_ product: Record) -> (label: String, value: Int) {
        if product["available"].exists { return ("Verfügbar", product["available"].array.map(\.number).reduce(0, +)) }
        if product["license_keys_left"].exists { return ("Schlüssel", product["license_keys_left"].number) }
        return ("Dateien", product["files"].array.count)
    }
}

struct StudioPassPrice: Identifiable, Equatable {
    let id: Int
    var active: Bool
    var amount: String
    private let initial: Int?
    private let published: Bool
    private let existed: Bool
    init(hours: Int, passes: [Record], currency: String) {
        id = hours
        let row = passes.first { $0["hours"].number == hours } ?? Record()
        existed = row.exists
        published = row["status"].string == "published"
        initial = row["prices"].array.first { $0["currency"].string == currency }?["amount_minor"].number
        amount = initial.map(Market.input) ?? ""
        active = published
    }
    var price: Int? { CreatorOptions.price(amount.trimmedMarketText) }
    var changed: Bool { active != published || ((active || existed) && price != initial) }
    func request(currency: String) throws -> [String: Any]? {
        guard [24, 168].contains(id), Market.currencies.contains(currency), !active || price != nil else {
            throw EditFailure("Gib einen Betrag zwischen 1 und 1000 ein.")
        }
        guard changed else { return nil }
        let prices: [[String: Any]] =
            price.map { [["currency": currency, "model": "fixed", "amount_minor": $0, "billing_interval": "once"]] }
            ?? []
        return ["prices": prices, "status": active ? "published" : "draft"]
    }
}

struct StudioOfferDiscount: Equatable {
    var percent, months: Int
    init(_ creator: Record) {
        let discount = creator["retention_discount"]
        percent = discount["percent"].number
        months = discount["months"].exists ? discount["months"].number : 3
    }
    func payload() throws -> [String: Any] {
        guard (0...50).contains(percent), (1...12).contains(months) else { throw APIError.rejected }
        if percent == 0 { return ["retention_discount": NSNull()] }
        return ["retention_discount": ["percent": percent, "months": months]]
    }
}

private struct StudioOfferSelection: Identifiable {
    enum Kind { case tier, product, license, bundle }
    let id = UUID()
    let kind: Kind
    let row: Record
    init(_ kind: Kind, _ row: Record = Record()) {
        self.kind = kind
        self.row = row
    }
}

struct StudioOffers: View {
    @Environment(Session.self) private var session
    @State private var snapshot: StudioOfferSnapshot?
    @State private var editor: StudioOfferSelection?
    @State private var problem: String?
    @State private var loading = false
    @State private var revision = 0
    @State private var updated = false
    @State private var filter = ""
    private var allowed: Bool { session.member?.team == nil && session.member?.creatorId != nil }
    var body: some View {
        GeometryReader { geometry in
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    HStack(spacing: 12) {
                        Text("Angebote").font(.largeTitle.bold())
                        if loading { ProgressView().controlSize(.small) }
                        Spacer()
                        NavigationLink {
                            StudioFeatures()
                        } label: {
                            Label("Funktionen", systemImage: "switch.2")
                        }
                        Button("Aktualisieren", systemImage: "arrow.clockwise") { revision += 1 }.labelStyle(.iconOnly)
                    }.controlSize(.large)
                    if let problem { Retry(error: problem, action: load) }
                    if let data = snapshot, allowed {
                        if data.empty {
                            VStack(alignment: .leading, spacing: 10) {
                                Text("Mitgliedschaften, Produkte und Trinkgeld sind ausgeschaltet").font(.title3.bold())
                                NavigationLink("Funktionen wählen") { StudioFeatures() }
                            }.padding(18).frame(maxWidth: .infinity, alignment: .leading).deskSurface()
                        }
                        if data.features.contains("memberships") {
                            tiers(data, width: max(1, geometry.size.width - 44))
                        }
                        let hasListings = data.features.contains("shop") || data.showBundles
                        let wide = geometry.size.width >= 808 && hasListings
                        let layout =
                            wide
                            ? AnyLayout(HStackLayout(alignment: .top, spacing: 18))
                            : AnyLayout(VStackLayout(alignment: .leading, spacing: 18))
                        layout {
                            if hasListings { listings(data) }
                            OfferSettings(data: data) { enabled in
                                guard snapshot?.version == data.version else { return }
                                if enabled {
                                    snapshot?.features.insert("tips")
                                } else {
                                    snapshot?.features.remove("tips")
                                }
                            }.id(data.version).frame(width: wide ? min(370, geometry.size.width * 0.38) : nil)
                        }
                        shortcuts
                    } else if !allowed {
                        ContentUnavailableView("Kein Zugriff", systemImage: "lock")
                    }
                }.padding(22).disabled(loading)
            }.refreshable { await load() }
        }.navigationTitle("Angebote").task(id: revision) { await load() }
            .sheet(
                item: $editor,
                onDismiss: {
                    if updated {
                        updated = false
                        revision += 1
                    }
                }
            ) { selection in
                if let data = snapshot, allowed {
                    switch selection.kind {
                    case .tier: TierEditor(row: selection.row, currency: data.currency) { updated = true }
                    case .product: ProductEditor(row: selection.row, currency: data.currency) { updated = true }
                    case .license: LicenseEditor(product: selection.row) { updated = true }
                    case .bundle: StudioBundleEditor(data: data, row: selection.row) { updated = true }
                    }
                }
            }
    }
    private func load() async {
        guard allowed, !loading else { return }
        loading = true
        defer { loading = false }
        do {
            let value = try await StudioOfferSnapshot.load(session.api)
            guard !Task.isCancelled, allowed else { return }
            snapshot = value
            problem = nil
        } catch { if !Task.isCancelled { problem = error.localizedDescription } }
    }
    private var shortcuts: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Mitgliedschaften und Shop").font(.title3.bold())
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 187), spacing: 10)], spacing: 10) {
                let areas =
                    DeskArea.sections.first { $0.areas.contains(where: { $0.path == "/products" }) }?.areas ?? []
                ForEach(areas.filter { $0.path != "/studio/angebote" && $0.permits(session.member?.team) }) { item in
                    NavigationLink {
                        DeskDestination(area: item)
                    } label: {
                        HStack {
                            Image(systemName: item.icon).frame(width: 20).foregroundStyle(Color.ovateo)
                            Text(LocalizedStringKey(item.name)).multilineTextAlignment(.leading)
                            Spacer()
                            Image(systemName: "chevron.right").font(.caption).foregroundStyle(.secondary)
                        }.padding(12).frame(minHeight: 48).deskSurface(radius: 12).contentShape(Rectangle())
                    }.buttonStyle(.plain)
                }
            }
        }
    }
    private func tiers(_ data: StudioOfferSnapshot, width: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("Mitgliedschaften").font(.title2.bold())
                Text(String(data.tiers.count)).foregroundStyle(.secondary)
                Spacer()
                Button("Neue Stufe", systemImage: "plus") { editor = StudioOfferSelection(.tier) }.buttonStyle(
                    .borderedProminent)
            }
            if data.tiers.isEmpty {
                Button("Stufe anlegen", systemImage: "person.badge.plus") { editor = StudioOfferSelection(.tier) }
                    .frame(maxWidth: .infinity, minHeight: 84).deskSurface()
            } else {
                ScrollView(.horizontal) {
                    OfferGrid(viewport: min(width, CGFloat(data.tiers.count) * 360)) {
                        ForEach(data.sortedTiers, id: \.id) { row in
                            Button {
                                editor = StudioOfferSelection(.tier, row)
                            } label: {
                                StudioTierSummary(row: row, price: data.monthlyPrice(row))
                            }.buttonStyle(.plain)
                        }
                    }.scrollTargetLayout().padding(.bottom, 8)
                }.scrollTargetBehavior(.viewAligned)
            }
        }
    }
    private func listings(_ data: StudioOfferSnapshot) -> some View {
        VStack(alignment: .leading, spacing: 18) {
            if data.features.contains("shop") {
                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        Text("Produkte").font(.title2.bold())
                        Text(String(data.products.count)).foregroundStyle(.secondary)
                        Spacer()
                        Button("Neues Produkt", systemImage: "plus") { editor = StudioOfferSelection(.product) }
                    }
                    if data.products.count > 5 || !filter.isEmpty {
                        TextField("Suchen", text: $filter).textFieldStyle(.roundedBorder)
                    }
                    let rows = data.products.filter { filter.isEmpty || $0.name.localizedStandardContains(filter) }
                    if rows.isEmpty { Text("Keine Angebote").foregroundStyle(.secondary) }
                    ForEach(rows, id: \.id) { row in
                        Divider()
                        HStack {
                            Button {
                                editor = StudioOfferSelection(.product, row)
                            } label: {
                                StudioListing(row: row, bundle: false)
                            }.buttonStyle(.plain).disabled(row["status"].string == "blocked")
                            if row["kind"].string == "license_key" {
                                Button("Schlüssel", systemImage: "key") { editor = StudioOfferSelection(.license, row) }
                                    .labelStyle(.iconOnly).disabled(row["status"].string == "blocked")
                            }
                        }
                    }
                }.padding(18).frame(maxWidth: .infinity, alignment: .leading).deskSurface()
            }
            if data.showBundles {
                VStack(alignment: .leading, spacing: 12) {
                    HStack {
                        Text("Pakete").font(.title2.bold())
                        Spacer()
                        if data.canBundle {
                            Button("Bundle anlegen", systemImage: "plus") { editor = StudioOfferSelection(.bundle) }
                        }
                    }
                    if data.bundles.isEmpty {
                        if data.canBundle {
                            Text(
                                "Verkaufe mehrere Produkte und Kurse zusammen zu einem Preis, auf Wunsch gemeinsam mit anderen Creatorn."
                            )
                        } else {
                            Text("Dafür brauchst du mindestens ein veröffentlichtes Produkt oder einen Kurs.")
                        }
                    }
                    ForEach(data.bundles, id: \.id) { row in
                        Divider()
                        Button {
                            editor = StudioOfferSelection(.bundle, row)
                        } label: {
                            StudioListing(row: row, bundle: true)
                        }.buttonStyle(.plain)
                    }
                    NavigationLink("Gemeinsame Bundles") { IncomingPartnerships() }
                }.padding(18).frame(maxWidth: .infinity, alignment: .leading).deskSurface()
            }
        }.frame(maxWidth: .infinity, alignment: .leading)
    }
}

private struct StudioTierSummary: View {
    let row, price: Record
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            OfferArtwork(photo: try? row["image"].decode(Photo.self), membership: true)
                .aspectRatio(16 / 7, contentMode: .fit).overlay(alignment: .topLeading) {
                    if row["status"].string == "draft" {
                        Text("Entwurf").font(.caption.bold()).padding(.horizontal, 9).padding(.vertical, 5)
                            .background(.regularMaterial, in: Capsule()).padding(10)
                    }
                }
            VStack(alignment: .leading, spacing: 8) {
                Text(row.name).font(.title3.bold()).fixedSize(horizontal: false, vertical: true)
                if price.exists {
                    HStack(alignment: .firstTextBaseline) {
                        Text(price.money).font(.title2.bold())
                        Text("/ Monat").foregroundStyle(.secondary)
                    }
                }
                if row["benefits"].array.isEmpty {
                    Text("Es fehlen noch Vorteile. Was bekommen Mitglieder?").foregroundStyle(.secondary)
                }
                ForEach(Array(row["benefits"].array.enumerated()), id: \.offset) { _, benefit in
                    Label(benefit.string, systemImage: "checkmark.circle.fill").font(.callout).foregroundStyle(
                        .secondary)
                }
                if row["trial_days"].number > 0 { Label("\(row["trial_days"].number) Tage", systemImage: "gift") }
                if row["member_limit"].exists {
                    HStack {
                        Text("Plätze")
                        Text(String(row["member_limit"].number)).monospacedDigit()
                    }
                }
                Spacer(minLength: 4)
                Label("Stufe bearbeiten", systemImage: "pencil").foregroundStyle(Color.ovateo).font(.headline)
            }.padding(16)
        }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .deskSurface().clipShape(.rect(cornerRadius: 16)).contentShape(Rectangle())
    }
}

private struct StudioListing: View {
    let row: Record
    let bundle: Bool
    var body: some View {
        HStack(spacing: 12) {
            OfferArtwork(photo: try? row["cover"].decode(Photo.self), membership: false)
                .frame(width: 65, height: 58).clipShape(.rect(cornerRadius: 9))
            VStack(alignment: .leading, spacing: 4) {
                Text(row.name).font(.headline)
                if row["status"].string != "published" {
                    Text(LocalizedStringKey(row.status)).foregroundStyle(.secondary)
                }
                if bundle {
                    let partners = row["partners"].array
                    let total = row["product_ids"].array.count + partners.reduce(0) { $0 + $1["products"].array.count }
                    HStack {
                        Text("Produkte")
                        Text(String(total))
                        Text("Kurse")
                        Text(String(row["course_ids"].array.count))
                    }
                    if !partners.isEmpty { Text(partners.map { $0["partner"].name }.joined(separator: ", ")) }
                    if partners.contains(where: { $0["status"].string == "invited" }) {
                        Text("Ruht, bis alle zugesagt haben.").foregroundStyle(.orange)
                    } else if !row["complete"].bool && row["status"].string == "published" {
                        Text("Ruht, weil etwas darin nicht veröffentlicht ist.").foregroundStyle(.orange)
                    }
                } else {
                    let stock = StudioOfferSnapshot.count(row)
                    HStack {
                        Text(LocalizedStringKey(stock.label))
                        Text(String(stock.value)).fontWeight(.medium)
                    }
                }
                Text(row["prices"].array.map(\.priceLabel).joined(separator: " · ")).foregroundStyle(.secondary)
            }.font(.callout)
            Spacer(minLength: 0)
            Image(systemName: "pencil").foregroundStyle(.secondary)
        }.contentShape(Rectangle()).padding(.vertical, 3)
    }
}

private struct OfferSettings: View {
    let data: StudioOfferSnapshot
    let tipsChanged: (Bool) -> Void
    private var tips: Bool { data.features.contains("tips") }
    @State private var pass: [StudioPassPrice]
    @State private var discount: StudioOfferDiscount
    @State private var previous: StudioOfferDiscount
    @State private var busy = false
    @State private var issue: String?
    @State private var notice = ""
    @Environment(Session.self) private var session
    init(data: StudioOfferSnapshot, tipsChanged: @escaping (Bool) -> Void) {
        self.data = data
        self.tipsChanged = tipsChanged
        _pass = State(
            initialValue: [24, 168].map { StudioPassPrice(hours: $0, passes: data.passes, currency: data.currency) })
        let saved = StudioOfferDiscount(data.creator)
        _discount = State(initialValue: saved)
        _previous = State(initialValue: saved)
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            VStack(alignment: .leading, spacing: 12) {
                Toggle(isOn: Binding(get: { tips }, set: changeTips)) {
                    Label("Trinkgeld", systemImage: "heart").font(.title3.bold())
                }.toggleStyle(.switch)
                Text("Fans geben, wann sie wollen").foregroundStyle(.secondary)
                if tips {
                    ViewThatFits(in: .horizontal) {
                        HStack { amounts }
                        VStack(alignment: .leading) { amounts }
                    }
                }
            }.padding(18).frame(maxWidth: .infinity, alignment: .leading).deskSurface()
            if data.features.contains("posts") { timePasses }
            if data.showRetention { retention }
            if !notice.isEmpty {
                Label(LocalizedStringKey(notice), systemImage: "checkmark.circle.fill").foregroundStyle(.green)
            }
        }.frame(maxWidth: .infinity, alignment: .leading).disabled(busy).problem($issue)
    }
    private var amounts: some View {
        ForEach([300, 500, 1000], id: \.self) { amount in
            Text(Record(["currency": data.currency, "amount_minor": amount]).money)
                .font(.callout.bold()).padding(8).background(Color.ovateo.opacity(0.08), in: Capsule()).fixedSize()
        }
    }
    private func changeTips(_ enabled: Bool) {
        guard !busy, session.member?.team == nil else { return }
        busy = true
        notice = ""
        Task {
            defer { busy = false }
            do {
                _ = try await session.api.record("/creators/me/features/tips", .patch, ["enabled": enabled])
                tipsChanged(enabled)
            } catch { issue = error.localizedDescription }
        }
    }
    private var timePasses: some View {
        VStack(alignment: .leading, spacing: 12) {
            Label("Zeitpass", systemImage: "ticket").font(.title3.bold())
            Text(
                "Fans zahlen einmal und lesen für diese Zeit alle deine Beiträge. Produkte gehören nicht dazu. Einzelne Beiträge nimmst du im Editor unter «Weitere Regeln» aus."
            ).font(.callout).foregroundStyle(.secondary)
            ForEach($pass) { $entry in
                HStack {
                    Toggle(entry.id == 24 ? "24 Stunden" : "7 Tage", isOn: $entry.active)
                    Spacer()
                    Text(data.currency).foregroundStyle(.secondary)
                    TextField("Preis", text: $entry.amount).textFieldStyle(.roundedBorder).frame(width: 85)
                        .disabled(!entry.active)
                }
                if entry.active && entry.price == nil {
                    Text("Gib einen Betrag zwischen 1 und 1000 ein.").font(.caption).foregroundStyle(.red)
                }
            }
            if !data.paid { Text("Fans sehen ihn, sobald deine Auszahlung bestätigt ist.").font(.callout) }
            ActionButton("Speichern", system: "checkmark") {
                guard !busy, session.member?.team == nil else { return }
                let changes = try pass.map { try $0.request(currency: data.currency) }
                busy = true
                notice = ""
                defer { busy = false }
                for (i, body) in changes.enumerated() {
                    guard let body else { continue }
                    let hours = pass[i].id
                    let fresh = try await session.api.record("/passes/" + String(hours), .put, body)
                    pass[i] = StudioPassPrice(hours: hours, passes: [fresh], currency: data.currency)
                }
                notice = "Zeitpass gespeichert."
            }.disabled(!pass.contains(where: \.changed) || pass.contains { $0.active && $0.price == nil })
        }.padding(18).frame(maxWidth: .infinity, alignment: .leading).deskSurface()
    }
    private var retention: some View {
        VStack(alignment: .leading, spacing: 12) {
            Label("Rabatt beim Kündigen", systemImage: "percent").font(.title3.bold())
            Text(
                "Wer kündigt, weil es zu teuer ist, bekommt diesen Rabatt einmal angeboten. Ohne Rabatt schlägt der Ablauf eine tiefere Stufe oder die jährliche Zahlung vor."
            )
            .font(.callout).foregroundStyle(.secondary)
            Picker("Rabatt", selection: $discount.percent) {
                Text("Kein Rabatt").tag(0)
                ForEach(Array(Set([10, 20, 30, 40, 50, previous.percent]).subtracting([0])).sorted(), id: \.self) {
                    value in Text("\(value) %").tag(value)
                }
            }
            Picker("Dauer", selection: $discount.months) {
                ForEach(Array(Set([1, 2, 3, 6, 12, previous.months])).sorted(), id: \.self) { value in
                    if value == 1 { Text("1 Monat").tag(value) } else { Text("\(value) Monate").tag(value) }
                }
            }.disabled(discount.percent == 0)
            Text(
                "Gilt nur für monatliche Mitgliedschaften und höchstens einmal in zwölf Monaten. Du trägst ihn selbst."
            ).font(.caption).foregroundStyle(.secondary)
            ActionButton("Rabatt speichern", system: "checkmark") {
                guard !busy, session.member?.team == nil else { return }
                busy = true
                notice = ""
                defer { busy = false }
                _ = try await session.api.record("/creators/me", .patch, discount.payload())
                previous = discount
                notice = discount.percent == 0 ? "Rabatt ausgeschaltet" : "Rabatt gespeichert"
            }.disabled(discount == previous)
        }.padding(18).frame(maxWidth: .infinity, alignment: .leading).deskSurface()
    }
}

struct StudioBundleDraft {
    var name, summary, image: String
    var published: Bool
    var products, courses: [String]
    var prices: [String: String] = [:]
    init(_ row: Record) {
        name = row.name
        summary = row["description"].string
        image = row["cover"]["media_id"].string
        published = row["status"].string == "published"
        products = row["product_ids"].array.map(\.string)
        courses = row["course_ids"].array.map(\.string)
        for price in row["prices"].array {
            prices[price["currency"].string] = Market.input(price["amount_minor"].number)
        }
    }
    static func share(_ raw: String, existing: [Record]) throws -> Int {
        guard let bps = CreatorOptions.price(raw.trimmedMarketText), existing.count < 5,
            bps + existing.reduce(0, { $0 + $1["share_bps"].number }) <= 9000
        else {
            throw EditFailure("Gerechnet von dem, was nach allen Gebühren bleibt. Alle zusammen höchstens 90.")
        }
        return bps
    }
    func payload(data: StudioOfferSnapshot, original: Record) throws -> [String: Any] {
        guard name.marketLength(1, 60), summary.marketLength(0, 2000) else {
            throw EditFailure("Gib dem Bundle einen Namen.")
        }
        let partners = original["partners"].array
        let count = products.count + courses.count
        guard Set(products).count == products.count, Set(courses).count == courses.count,
            count + partners.reduce(0, { $0 + $1["products"].array.count }) <= 20
        else {
            throw EditFailure("Mehr als 20 gehen nicht.")
        }
        if published {
            let readyProducts = Set(
                data.products.filter { !$0["goods"].exists && $0["status"].string == "published" }.map(\.id))
            let readyCourses = Set(data.courses.filter { $0["status"].string == "published" }.map(\.id))
            guard count >= (partners.isEmpty ? 2 : 1), Set(products).isSubset(of: readyProducts),
                Set(courses).isSubset(of: readyCourses)
            else {
                throw EditFailure("Wähle mindestens zwei veröffentlichte Produkte oder Kurse.")
            }
            guard CreatorOptions.price(prices[data.currency]?.trimmedMarketText ?? "") != nil else {
                throw EditFailure("Gib einen Betrag zwischen 1 und 1000 ein.")
            }
        }
        let amounts = try Market.currencies.compactMap { currency -> [String: Any]? in
            guard let text = prices[currency]?.trimmedMarketText.nonempty else { return nil }
            guard let amount = CreatorOptions.price(text) else {
                throw EditFailure("Gib einen Betrag zwischen 1 und 1000 ein.")
            }
            return ["currency": currency, "model": "fixed", "amount_minor": amount, "billing_interval": "once"]
        }
        var body: [String: Any] = [
            "name": name.trimmedMarketText, "description": summary.trimmedMarketText.nonempty as Any? ?? NSNull(),
            "cover_media_id": image.nonempty as Any? ?? NSNull(), "product_ids": products, "course_ids": courses,
            "status": published ? "published" : "draft",
        ]
        if !original.exists || prices != StudioBundleDraft(original).prices { body["prices"] = amounts }
        return body
    }
}

private struct StudioBundleEditor: View {
    let data: StudioOfferSnapshot
    let changed: () -> Void
    @State private var item: Record
    @State private var draft: StudioBundleDraft
    @State private var uploading = false
    @State private var pending = false
    @State private var handle = ""
    @State private var percentage = ""
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    private var partners: [Record] { item["partners"].array }
    private var unfinishedInvite: Bool { !handle.trimmedMarketText.isEmpty || !percentage.trimmedMarketText.isEmpty }
    private var path: String { "/bundles/" + item.id.segment }
    init(data: StudioOfferSnapshot, row: Record, changed: @escaping () -> Void) {
        self.data = data
        self.changed = changed
        _item = State(initialValue: row)
        _draft = State(initialValue: StudioBundleDraft(row))
    }
    var body: some View {
        OfferEditor(
            title: item.exists ? "Bundle bearbeiten" : "Bundle anlegen",
            enabled: !pending && !unfinishedInvite && !draft.name.trimmedMarketText.isEmpty,
            uploading: uploading,
            save: {
                guard session.member?.team == nil else { throw APIError.rejected }
                _ = try await session.api.record(
                    item.exists ? path : "/bundles", item.exists ? .patch : .post,
                    draft.payload(data: data, original: item))
                changed()
            }
        ) {
            Section {
                TextField("Name des Bundles", text: $draft.name)
                TextField("Beschreibung", text: $draft.summary, axis: .vertical).lineLimit(3...8)
                Toggle("Veröffentlicht", isOn: $draft.published)
            }
            OfferCover(id: $draft.image, uploading: $uploading, route: "/bundles")
            Section("Inhalt des Bundles") {
                Text("Wähle 2 bis 20 Produkte oder Kurse, die veröffentlicht sind.").foregroundStyle(.secondary)
                choices(data.products.filter { !$0["goods"].exists }, selection: $draft.products, icon: "shippingbox")
                choices(data.courses, selection: $draft.courses, icon: "graduationcap")
                Text("Wer das Bundle schon gekauft hat, behält den Inhalt von damals.").font(.callout)
            }
            Section("Preise") {
                ForEach([data.currency] + Market.currencies.filter { $0 != data.currency }, id: \.self) { currency in
                    TextField(
                        currency,
                        text: Binding(get: { draft.prices[currency] ?? "" }, set: { draft.prices[currency] = $0 }))
                }
                if !partners.isEmpty {
                    Text("Änderst du den Preis, ruht das Bundle, bis alle nochmals zugesagt haben.")
                }
            }
            collaborators
            if item.exists {
                ActionButton(
                    "Archivieren", system: "archivebox", confirm: "Angebot archivieren und aus dem Verkauf nehmen?",
                    destructive: true
                ) {
                    guard session.member?.team == nil else { throw APIError.rejected }
                    _ = try await session.api.record(path, .delete)
                    changed()
                    dismiss()
                }
            }
        }.disabled(pending)
    }
    private func choices(_ rows: [Record], selection: Binding<[String]>, icon: String) -> some View {
        ForEach(rows.filter { $0["status"].string == "published" || selection.wrappedValue.contains($0.id) }, id: \.id)
        { row in
            Toggle(
                isOn: Binding(
                    get: { selection.wrappedValue.contains(row.id) },
                    set: { selected in
                        if selected {
                            selection.wrappedValue.append(row.id)
                        } else {
                            selection.wrappedValue.removeAll { $0 == row.id }
                        }
                    })
            ) {
                HStack {
                    Label(row.name, systemImage: icon)
                    if row["status"].string != "published" { Text("Entwurf").foregroundStyle(.orange) }
                    Spacer()
                    Text(row["prices"].array.first(where: { $0["currency"].string == data.currency })?.money ?? "")
                }
            }
        }
    }
    private var collaborators: some View {
        Section("Gemeinsam mit anderen") {
            Text(
                "Lade andere Creator ein, eigene Produkte beizusteuern. Ihr Anteil geht bei jedem Verkauf automatisch an sie."
            )
            ForEach(partners, id: \.id) { partner in
                HStack {
                    VStack(alignment: .leading) {
                        Text(partner["partner"].name)
                        if partner["status"].string == "invited" {
                            Text("wartet auf Zusage").foregroundStyle(.secondary)
                        }
                        Text(partner["products"].array.map(\.name).joined(separator: ", ")).font(.caption)
                    }
                    Spacer()
                    Text(Market.input(partner["share_bps"].number) + " %").monospacedDigit()
                    ActionButton(
                        "Entfernen", system: "minus.circle",
                        confirm: "Partner entfernen und das Paket aus dem Verkauf nehmen?", destructive: true
                    ) {
                        guard !pending, session.member?.team == nil else { throw APIError.rejected }
                        pending = true
                        defer { pending = false }
                        item = try await session.api.record(path + "/partners/" + partner.id.segment, .delete)
                        draft.published = false
                        changed()
                    }.labelStyle(.iconOnly)
                }
            }
            if partners.count < 5 {
                TextField("Adresse der Seite", text: $handle)
                TextField("Anteil in Prozent", text: $percentage)
                Text("Gerechnet von dem, was nach allen Gebühren bleibt. Alle zusammen höchstens 90.").foregroundStyle(
                    .secondary)
                Text("Bis alle zugesagt haben, ruht das Bundle. Rabattcodes und Aktionen gelten dafür nicht.")
                if !item.exists {
                    Text("Beim Einladen wird das Paket als Entwurf gespeichert.").foregroundStyle(.secondary)
                }
                if unfinishedInvite {
                    HStack {
                        Text("Versende die Einladung oder leere beide Felder.").font(.callout)
                        Button("Zurücksetzen") {
                            handle = ""
                            percentage = ""
                        }
                    }
                }
                ActionButton(
                    "Partner einladen", system: "person.badge.plus", confirm: "Diese Umsatzbeteiligung anbieten?"
                ) {
                    guard !pending, session.member?.team == nil, handle.marketLength(1, 254) else {
                        throw APIError.rejected
                    }
                    pending = true
                    defer { pending = false }
                    let share = try StudioBundleDraft.share(percentage, existing: partners)
                    if !item.exists {
                        var initial = draft
                        initial.published = false
                        item = try await session.api.record(
                            "/bundles", .post, initial.payload(data: data, original: item))
                        changed()
                    }
                    guard !item.id.isEmpty else { throw APIError.unexpected }
                    item = try await session.api.record(
                        path + "/partners", .post, ["to": handle.trimmedMarketText, "share_bps": share])
                    handle = ""
                    percentage = ""
                    changed()
                }.disabled(
                    uploading || handle.trimmedMarketText.isEmpty || percentage.isEmpty
                        || draft.name.trimmedMarketText.isEmpty)
            }
        }
    }
}
