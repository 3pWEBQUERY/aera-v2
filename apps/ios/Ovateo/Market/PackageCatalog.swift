import SwiftUI

struct CatalogPackage: Decodable, Identifiable {
    let id, currency, handle, name, title: String
    let amountMinor, deliveryDays: Int
    let description: String?
    let fields: [String]
    var price: String { Market.money(amountMinor, currency) }
    var booking: MarketBooking {
        MarketBooking(handle: handle, package: id, title: title, currency: currency, amount: amountMinor, days: deliveryDays)
    }
}

struct PackagePlan {
    private(set) var entries: [CatalogPackage] = []
    #if os(macOS)
    var budget: SponsorBudget?
    #endif
    static let limit = 8

    static func validQuery(_ value: String) -> Bool {
        guard value.utf8.count <= limit * 41 else { return false }
        let entries = value.split(separator: ",", omittingEmptySubsequences: false)
        var ids = Set<UUID>()
        guard (1...limit).contains(entries.count) else { return false }
        for entry in entries {
            let pair = entry.split(separator: ":", omittingEmptySubsequences: false)
            guard pair.count == 2, let id = UUID(uuidString: String(pair[0])),
                  Market.currencies.contains(String(pair[1])), ids.insert(id).inserted else { return false }
        }
        return true
    }
    mutating func add(_ package: CatalogPackage) {
        if let index = entries.firstIndex(where: { $0.id == package.id }) {
            entries[index] = package
        } else if entries.count < Self.limit {
            entries.append(package)
        }
    }
    mutating func remove(_ id: String) { entries.removeAll { $0.id == id } }
    var query: String { entries.map { $0.id + ":" + $0.currency }.joined(separator: ",") }
    var share: URL { Routes.sponsoring.appending(path: "plan").appending(queryItems: [.init(name: "plan", value: query)]) }
    var totals: [KitPrice] {
        Market.currencies.compactMap { currency in
            let amounts = entries.filter { $0.currency == currency }.map(\.amountMinor)
            return amounts.isEmpty ? nil : KitPrice(currency: currency, amountMinor: amounts.reduce(0, +))
        }
    }
}

struct PackageCatalog: View {
    var initialFilter: MarketFilter = .packages
    var initialPage = 1
    @Environment(Session.self) private var session
    var body: some View {
        MarketBrowser(CatalogPackage.self, packages: true, initialFilter: initialFilter, initialPage: initialPage) {
            NavigationLink {
                PackageBudget()
            } label: {
                MemberRow(title: "Budgetplan · \(session.packagePlan.entries.count) von 8",
                          subtitle: session.packagePlan.entries.isEmpty ? "Pakete für diese Sitzung vergleichen" : "",
                          detail: session.packagePlan.totals.map(\.label).joined(separator: " · "), icon: "list.bullet.clipboard")
            }
        } results: { data, page, filtered in
            if data.items.isEmpty {
                ContentUnavailableView {
                    Label("Keine passenden Pakete", systemImage: "shippingbox")
                } description: {
                    Text(filtered ? "Ändere die Suchbegriffe, die Währung oder die Preisgrenze." :
                        "In CHF ist gerade kein Paket verfügbar. Wähle unter Filter eine andere Währung.")
                } actions: {
                    if session.member?.creatorId != nil {
                        NavigationLink("Eigene Pakete anbieten") { SponsoringStudio() }.buttonStyle(.bordered)
                    }
                }.listRowBackground(Color.clear)
            }
            ForEach(data.items) { item in
                CatalogRow(item: item)
            }
            MarketPaging(page: page, more: data.more)
        }
        .navigationTitle("Sponsoring-Pakete").navigationBarTitleDisplayMode(.inline)
        .toolbar {
            NavigationLink { PackageBudget() } label: {
                Label("Budgetplan", systemImage: "list.bullet.clipboard")
            }
        }
    }
}

struct CatalogRow: View {
    @Environment(Session.self) private var session
    let item: CatalogPackage
    var body: some View {
        let current = session.packagePlan.entries.first { $0.id == item.id }
        let included = current?.currency == item.currency
        VStack(alignment: .leading, spacing: 10) {
            NavigationLink {
                PublicMediaKit(handle: item.handle)
            } label: {
                MemberRow(title: item.title, subtitle: item.name + " · " + Market.delivery(item.deliveryDays), detail: item.price)
            }
            if let description = item.description { Text(description).lineLimit(3).font(.subheadline) }
            Button {
                if included { session.packagePlan.remove(item.id) } else { session.packagePlan.add(item) }
            } label: {
                Label(included ? "Aus Plan entfernen" : (current != nil ? "Währung im Plan wechseln" : "Zum Budgetplan"),
                      systemImage: included ? "minus.circle" : "plus.circle")
            }
            .buttonStyle(.borderless)
            .disabled(current == nil && session.packagePlan.entries.count >= PackagePlan.limit)
        }.padding(.vertical, 5)
    }
}

struct PackageBudget: View {
    @Environment(Session.self) private var session
    @State private var loader = MarketLoader<MarketPage<CatalogPackage>>()
    private var plan: PackagePlan { session.packagePlan }
    private var checked: PackagePlan {
        var next = PackagePlan()
        for original in plan.entries {
            if let item = loader.value?.items.first(where: { $0.id == original.id && $0.currency == original.currency }) {
                next.add(item)
            }
        }
        return next
    }
    var body: some View {
        List {
            #if os(macOS)
            if plan.entries.isEmpty || (loader.value != nil && !loader.loading && loader.errorText == nil) {
                SponsorCalculator(plan: checked)
                NavigationLink("Briefing vorbereiten") { SponsorBriefEditor() }
            }
            #endif
            if plan.entries.isEmpty {
                ContentUnavailableView("Dein Plan ist leer", systemImage: "list.bullet.clipboard",
                                       description: Text("Wähle bis zu acht Pakete im Katalog.")).listRowBackground(Color.clear)
            } else {
                if let issue = loader.errorText { Retry(error: issue) { await refresh() } }
                if loader.value != nil && !loader.loading && loader.errorText == nil {
                    Section {
                        ForEach(checked.totals, id: \.currency) { total in
                            LabeledContent(total.currency) { Text(total.label).font(.headline.monospacedDigit()) }
                        }
                        if !checked.entries.isEmpty {
                            ShareLink("Plan teilen", item: checked.share)
                        }
                    } header: { Text("Aktuelle Paketpreise") }
                    footer: { Text("Nur verfügbare Pakete zählen. Der Link enthält öffentliche Paket-IDs und Währungen. Dein Plan bleibt bis zur Abmeldung oder zum Beenden der App erhalten.") }
                    ForEach(plan.entries) { original in
                        Section {
                            if let item = checked.entries.first(where: { $0.id == original.id }) {
                                MemberRow(title: item.title, subtitle: item.name + " · " + Market.delivery(item.deliveryDays), detail: item.price)
                                if item.amountMinor != original.amountMinor || item.deliveryDays != original.deliveryDays || item.title != original.title {
                                    Label("Konditionen seit der Auswahl geändert", systemImage: "exclamationmark.triangle")
                                    Button("Neue Konditionen übernehmen") { session.packagePlan.add(item) }
                                } else {
                                    NavigationLink("Buchung prüfen") { PackageBookingView(booking: item.booking) }
                                }
                                NavigationLink("Media-Kit") { PublicMediaKit(handle: item.handle) }
                            } else {
                                MemberRow(title: original.title, subtitle: "Nicht mehr verfügbar")
                            }
                            Button("Entfernen", role: .destructive) { session.packagePlan.remove(original.id) }
                        }
                    }
                }
            }
        }
        .overlay { if loader.loading { ProgressView() } }
        .navigationTitle("Budgetplan")
        .task(id: plan.query) { await refresh() }
        .refreshable { await refresh() }
    }
    private func refresh() async {
        guard !plan.entries.isEmpty else { return }
        await loader.fetch(Routes.query("/sponsoring/packages", [("plan", plan.query)]), api: session.api)
    }
}

struct SharedBudget: View {
    let query: String
    @Environment(Session.self) private var session
    @State private var loader = MarketLoader<MarketPage<CatalogPackage>>()
    var body: some View {
        List {
            if let issue = loader.errorText { Retry(error: issue) { await load() } }
            if let data = loader.value {
                Section("Geteilter Plan") {
                    ForEach(totals(data.items), id: \.currency) { price in
                        LabeledContent(price.currency, value: price.label)
                    }
                    if data.items.count < query.split(separator: ",").count {
                        Text("Ein oder mehrere Pakete sind nicht mehr verfügbar.").foregroundStyle(.secondary)
                    }
                    NavigationLink("Mein Budgetplan") { PackageBudget() }
                }
                #if os(macOS)
                SponsorCalculator(plan: verified(data.items))
                #endif
                ForEach(data.items) { item in CatalogRow(item: item) }
            }
        }
        .navigationTitle("Geteilter Plan")
        .overlay { if loader.loading { ProgressView() } }
        .task(id: query) { await load() }.refreshable { await load() }
    }
    private func totals(_ items: [CatalogPackage]) -> [KitPrice] { verified(items).totals }
    private func verified(_ items: [CatalogPackage]) -> PackagePlan {
        var plan = PackagePlan()
        for item in items { plan.add(item) }
        return plan
    }
    private func load() async {
        await loader.fetch(Routes.query("/sponsoring/packages", [("plan", query)]), api: session.api)
    }
}
