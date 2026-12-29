import SwiftUI

struct PartnershipDestination: View {
    let url: URL
    private func value(_ key: String) -> String? {
        URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == key }?.value
    }
    var body: some View {
        if let id = value("kampagne"), UUID(uuidString: id) != nil {
            if let thread = value("beitrag"), UUID(uuidString: thread) != nil {
                ProposalView(id: id, thread: thread)
            } else {
                CampaignView(id: id)
            }
        } else if let handle = value("kit"), handle.range(of: "^[a-z0-9-]{1,40}$", options: .regularExpression) != nil {
            PublicMediaKit(handle: handle)
        } else if let plan = value("plan"), PackagePlan.validQuery(plan) {
            SharedBudget(query: plan)
        } else if value("pakete") == "1" {
            PackageCatalog()
        } else if value("neu") == "1" {
            #if os(macOS)
            if SponsorBriefTransfer.validTicket(value("entwurf")) {
                ImportedSponsorBrief()
            } else { NewSponsorCampaign() }
            #else
            PartnershipDesk(tab: "brand", create: true)
            #endif
        } else if value("tab") == nil, value("seite") != nil {
            PartnershipDesk(tab: "brand", page: Int(value("seite") ?? "") ?? 1)
        } else if let tab = value("tab"), ["creator", "review", "brand"].contains(tab) {
            PartnershipDesk(tab: tab, page: Int(value("seite") ?? "") ?? 1)
        } else {
            BrandMarketView()
        }
    }
}

struct MarketPaging: View {
    @Binding var page: Int
    let more: Bool
    var body: some View {
        if page > 1 || more {
            HStack {
                Button("Zurück", systemImage: "chevron.left") { page -= 1 }.disabled(page == 1)
                Spacer()
                Text("Seite \(page)").font(.subheadline.monospacedDigit())
                Spacer()
                Button("Weiter", systemImage: "chevron.right") { page += 1 }.disabled(!more || page == 10_000)
            }.buttonStyle(.borderless)
        }
    }
}

struct BrandMarketView: View {
    @Environment(Community.self) private var community
    @Environment(Session.self) private var session
    @State private var showNew = false
    @State private var savedID: String?
    @State private var newCampaign: String?

    var body: some View {
        MarketBrowser(BrandCampaign.self, packages: false) {
            Section {
                NavigationLink { PartnershipDesk(tab: community.partnerships.creator && !community.partnerships.brand ? "creator" : "brand") } label: {
                    HStack {
                        Label("Meine Kooperationen", systemImage: "tray.full")
                        Spacer()
                        if community.partnerships.unread {
                            Text("Neu").font(.caption.bold()).foregroundStyle(Color.ovateo)
                        }
                    }
                }
                #if os(macOS)
                NavigationLink { SponsorDirectory() } label: {
                    Label("Sponsoring", systemImage: "person.2")
                }
                NavigationLink { SponsorBriefEditor() } label: {
                    Label("Briefing vorbereiten", systemImage: "doc.text")
                }
                #endif
                NavigationLink { PackageCatalog() } label: {
                    Label("Pakete & Budgetplan", systemImage: "square.stack.3d.up")
                }
                if session.member?.creatorId != nil {
                    NavigationLink { SponsoringStudio() } label: {
                        Label("Mein Media-Kit", systemImage: "person.text.rectangle")
                    }
                }
            }
        } results: { data, page, filtered in
            if data.items.isEmpty {
                if filtered {
                    ContentUnavailableView("Keine Treffer", systemImage: "magnifyingglass",
                        description: Text("Ändere die Suche oder setze die Filter zurück."))
                        .listRowBackground(Color.clear)
                } else {
                    ContentUnavailableView {
                        Label("Noch keine offenen Kampagnen", systemImage: "briefcase")
                    } description: {
                        Text("Lege als Marke dein Briefing, dein Budget und die Bewerbungsfrist fest. Du kannst zuerst einen privaten Entwurf speichern.")
                    } actions: {
                        Button("Kampagne erstellen") { showNew = true }.buttonStyle(.borderedProminent)
                    }.listRowBackground(Color.clear)
                }
            }
            ForEach(data.items) { row in
                NavigationLink { CampaignView(id: row.id) } label: { CampaignSummary(row: row) }
            }
            MarketPaging(page: page, more: data.more)
        }
        .navigationTitle("Marken-Marktplatz")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            Button("Kampagne erstellen", systemImage: "plus") { showNew = true }
                .accessibilityIdentifier("market-create")
        }
        .sheet(isPresented: $showNew, onDismiss: { newCampaign = savedID; savedID = nil }) {
            CampaignEditor { savedID = $0 }
        }
        .navigationDestination(item: $newCampaign) { CampaignView(id: $0) }
        .task { await community.refreshPartnerships() }
    }
}

struct MarketBrowser<Item: Identifiable & Decodable, Header: View, Results: View>: View {
    @Environment(Session.self) private var session
    @State private var loader = MarketLoader<MarketPage<Item>>()
    let packages: Bool
    let header: Header
    let results: (MarketPage<Item>, Binding<Int>, Bool) -> Results
    @State private var filter: MarketFilter
    @State private var page = 1
    @State private var editing = false

    init(_ type: Item.Type, packages: Bool, initialFilter: MarketFilter? = nil, initialPage: Int = 1, @ViewBuilder header: () -> Header,
         @ViewBuilder results: @escaping (MarketPage<Item>, Binding<Int>, Bool) -> Results) {
        self.packages = packages
        self.header = header()
        self.results = results
        _filter = State(initialValue: initialFilter ?? (packages ? .packages : MarketFilter()))
        _page = State(initialValue: initialPage)
    }
    private var path: String { filter.path(packages: packages) + "&page=\(page)" }
    private var active: Bool {
        var baseline: MarketFilter = packages ? .packages : MarketFilter()
        baseline.text = filter.text
        return filter != baseline
    }
    var body: some View {
        List {
            if filter.text.isEmpty && page == 1 { header }
            Section {
                if !filter.valid {
                    Label("Kürze die Suche auf höchstens 80 Zeichen.", systemImage: "magnifyingglass")
                } else {
                    if let issue = loader.errorText { Retry(error: issue) { await load() } }
                    if let data = loader.value {
                        results(data, $page, active || !filter.text.isEmpty || page > 1)
                        #if os(macOS)
                        if packages && data.items.isEmpty {
                            MarketAlternatives(currency: filter.currency, filtered: active || !filter.text.isEmpty || page > 1) {
                                filter = MarketFilter(currency: $0, sort: "price")
                                page = 1
                            }
                        }
                        #endif
                    }
                    else if loader.loading { ProgressView("Wird geladen").listRowBackground(Color.clear) }
                }
            } header: {
                HStack {
                    Text(packages ? "Pakete" : "Offene Kampagnen")
                    Spacer()
                    Button {
                        editing = true
                    } label: {
                        Label(active ? "Filter aktiv" : "Filter", systemImage: active ? "line.3.horizontal.decrease.circle.fill" : "line.3.horizontal.decrease.circle")
                            .font(.subheadline.weight(.medium)).textCase(nil).frame(minHeight: 44)
                    }
                }
            }
        }
        .searchable(text: $filter.text, prompt: packages ? "Paket oder Creator" : "Marke oder Kampagne")
        .autocorrectionDisabled()
        .onChange(of: filter) { page = 1 }
        .id(page)
        .task(id: path) { await load(debounce: !filter.text.isEmpty) }
        .refreshable { await load() }
        .sheet(isPresented: $editing) {
            MarketFilters(packages: packages, draft: filter) { filter = $0 }
        }
    }
    private func load(debounce: Bool = false) async {
        guard filter.valid else { return }
        await loader.fetch(path, api: session.api, debounce: debounce)
    }
}

private struct MarketFilters: View {
    @Environment(\.dismiss) private var dismiss
    let packages: Bool
    @State var draft: MarketFilter
    let apply: (MarketFilter) -> Void
    var body: some View {
        NavigationStack {
            Form {
                Picker("Sortieren nach", selection: $draft.sort) {
                    if packages {
                        Text("Preis").tag("price")
                        Text("Lieferzeit").tag("time")
                    } else {
                        Text("Bewerbungsfrist").tag("deadline")
                        Text("Verfügbarem Budget").tag("budget")
                        Text("Neueste zuerst").tag("new")
                    }
                }
                MarketFieldPicker(field: $draft.field, placeholder: "Alle")
                Section {
                    Picker("Währung", selection: $draft.currency) {
                        if !packages { Text("Alle").tag("") }
                        ForEach(Market.currencies, id: \.self) { Text($0) }
                    }.pickerStyle(.segmented)
                        .onChange(of: draft.currency) { if draft.currency.isEmpty { draft.limit = "" } }
                    TextField(packages ? "Höchstpreis" : "Mindestens verfügbar", text: $draft.limit)
                        .keyboardType(.decimalPad).disabled(draft.currency.isEmpty)
                    if packages {
                        Picker("Lieferzeit", selection: $draft.days) {
                            Text("Beliebig").tag(0)
                            ForEach(1...30, id: \.self) { Text("Bis \(Market.delivery($0))") }
                        }
                    }
                } footer: {
                    if draft.currency.isEmpty { Text("Wähle eine Währung, um einen Mindestbetrag festzulegen.") }
                    else if !draft.limit.isEmpty && Market.sponsorMinor(draft.limit) == nil { Text("Gib einen Betrag von 0,01 bis 999999,99 ein.") }
                }
                Button("Filter zurücksetzen") {
                    let text = draft.text
                    draft = packages ? .packages : MarketFilter()
                    draft.text = text
                }
            }
            .scrollDismissesKeyboard(.immediately)
            .navigationTitle("Filter").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Anwenden") { apply(draft); dismiss() }.disabled(!draft.valid)
                }
            }
        }
    }
}

struct MarketFieldPicker: View {
    @Binding var field: String
    let placeholder: String
    var body: some View {
        Picker("Bereich", selection: $field) {
            Text(placeholder).tag("")
            ForEach(Market.fields, id: \.0) { Text($0.1).tag($0.0) }
        }
    }
}

struct CampaignSummary: View {
    let row: BrandCampaign
    var state: String?
    var unread = false
    var body: some View {
        let terms = row.listing
        VStack(alignment: .leading, spacing: 7) {
            HStack {
                Text(terms.brand).font(.subheadline.weight(.medium)).foregroundStyle(.secondary)
                if unread { Label("Neu", systemImage: "circle.fill").font(.caption.bold()).foregroundStyle(Color.ovateo) }
            }
            Text(terms.title).font(.headline)
            if let state {
                Text(Market.status(state)).font(.subheadline.weight(.medium)).foregroundStyle(Color.ovateo)
                if let count = row.count, row.state != "draft" {
                    Text(count == 1 ? "1 Bewerbung" : "\(count) Bewerbungen").font(.subheadline)
                }
            } else {
                Text(terms.deliverables).lineLimit(2).font(.subheadline)
            }
            ViewThatFits(in: .horizontal) {
                HStack { facts }
                VStack(alignment: .leading, spacing: 5) { facts }
            }.font(.footnote)
            HStack {
                Text(Market.field(terms.field))
                if terms.duration > 1 || terms.exclusive == true { Text(terms.durationText) }
                if terms.exclusive == true { Label("Branchenexklusivität", systemImage: "lock.shield") }
            }.foregroundStyle(.secondary).font(.caption)
        }.padding(.vertical, 6).accessibilityElement(children: .combine)
    }
    @ViewBuilder private var facts: some View {
        Text(row.remaining + " frei").fontWeight(.semibold).foregroundStyle(Color.ovateo)
        Label(Market.deadline(row.listing.deadline), systemImage: "calendar").foregroundStyle(.secondary)
    }
}
