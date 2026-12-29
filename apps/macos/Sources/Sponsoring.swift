import SwiftUI

/// Public portal URLs map to local views. Only typed search criteria reach the API.
struct SponsorLink {
    enum Area: Equatable {
        case directory
        case kit(String)
        case offers, campaigns
        case campaign(String)
        case plan(String)
    }
    let area: Area
    var filter: MarketFilter
    var page: Int
    var selection: [String] = []
    var plan: String?

    init?(_ url: URL) {
        guard Routes.sponsoringPortal(url), let parts = URLComponents(url: url, resolvingAgainstBaseURL: false) else {
            return nil
        }
        let items = parts.queryItems ?? []
        func value(_ key: String) -> String {
            let matches = items.filter { $0.name == key }
            return matches.count == 1 ? matches.first?.value ?? "" : ""
        }
        let handle = url.path.hasPrefix("/kit/") ? url.lastPathComponent : value("creator")
        let section = Routes.primary(url) ? value("bereich") : url.lastPathComponent
        let planText = value("plan")
        if PackagePlan.validQuery(planText) { plan = planText }
        if !handle.isEmpty {
            guard CreatorOptions.validHandle(handle) else { return nil }
            area = .kit(handle)
        } else if section == "plan" {
            guard plan != nil || !items.contains(where: { $0.name == "plan" }) else { return nil }
            area = .plan(plan ?? "")
        } else if section == "kampagnen" {
            let id = value("id")
            guard id.isEmpty || UUID(uuidString: id) != nil else { return nil }
            area = id.isEmpty ? .campaigns : .campaign(id)
        } else if section == "pakete" {
            area = .offers
        } else {
            area = .directory
        }
        let offers = area == .offers
        filter = offers ? .packages : MarketFilter()
        filter.text = String(value("q").prefix(80)).trimmedMarketText
        guard filter.text.marketLength(0, 80) else { return nil }
        if Market.fields.contains(where: { $0.0 == value("branche") }) { filter.field = value("branche") }
        if Market.currencies.contains(value("waehrung")) { filter.currency = value("waehrung") }
        let sort = value("sortierung")
        if (offers ? ["time", "price"] : ["budget", "new", "deadline"]).contains(sort) { filter.sort = sort }
        if offers, let days = Int(value("tage")), (1...30).contains(days) { filter.days = days }
        if area == .campaigns || offers {
            filter.limit = value(offers ? "preis" : "minimum")
            guard filter.valid else { return nil }
        }
        let n = Int(value("seite")) ?? 1
        page = (1...10000).contains(n) ? n : 1
        for name in value("auswahl").prefix(122).split(separator: ",").map(String.init)
        where CreatorOptions.validHandle(name) && !selection.contains(name) && selection.count < 3 {
            selection.append(name)
        }
    }
}

struct PublicSponsoring: View {
    let link: SponsorLink
    @Environment(Session.self) private var session
    @ViewBuilder var body: some View {
        switch link.area {
        case .directory: SponsorDirectory(link: link)
        case .kit(let handle): PublicMediaKit(handle: handle)
        case .offers: PackageCatalog(initialFilter: link.filter, initialPage: link.page)
        case .plan(let text):
            if text.isEmpty { PackageBudget() } else { SharedBudget(query: text) }
        case .campaigns: PublicCampaigns(filter: link.filter, page: link.page)
        case .campaign(let id):
            if session.member != nil { CampaignView(id: id) } else { PublicCampaign(id: id) }
        }
    }
}

private struct DirectoryRow: Decodable, Identifiable {
    let handle, name, pitch: String
    let fields: [String]
    var id: String { handle }
}

struct SponsorDirectory: View {
    @Environment(Session.self) private var session
    @State private var loader = MarketLoader<MarketPage<DirectoryRow>>()
    @State private var query: String
    @State private var field: String
    @State private var page: Int
    @State private var names: [String]
    private let plan: String?
    init(link: SponsorLink? = nil) {
        _query = State(initialValue: link?.filter.text ?? "")
        _field = State(initialValue: link?.filter.field ?? "")
        _page = State(initialValue: link?.page ?? 1)
        _names = State(initialValue: link?.selection ?? [])
        plan = link?.plan
    }
    private var path: String {
        Routes.query("/sponsoring", [("q", query.trimmedMarketText), ("field", field), ("page", String(page))])
    }
    private var share: URL {
        var items = [URLQueryItem(name: "seite", value: String(page))]
        if !field.isEmpty { items.append(.init(name: "branche", value: field)) }
        if !query.isEmpty { items.append(.init(name: "q", value: query)) }
        if !names.isEmpty { items.append(.init(name: "auswahl", value: names.joined(separator: ","))) }
        if let plan { items.append(.init(name: "plan", value: plan)) }
        return Routes.sponsoring.appending(queryItems: items)
    }
    var body: some View {
        List {
            Section {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 157), spacing: 10)], spacing: 10) {
                    NavigationLink("Kampagnen") { PublicCampaigns() }
                    NavigationLink("Pakete") { PackageCatalog() }
                    NavigationLink("Budgetplan") { PackageBudget() }
                    NavigationLink("Briefing vorbereiten") { SponsorBriefEditor() }
                    SponsorCampaignButton()
                    if session.member?.creatorId != nil {
                        NavigationLink("Mein Media-Kit") { SponsoringStudio() }
                    }
                    NavigationLink("So funktioniert die Zusammenarbeit") { SponsorGuide() }
                    if let plan { NavigationLink("Geteilter Plan") { SharedBudget(query: plan) } }
                    ShareLink("Auswahl teilen", item: share).disabled(!query.marketLength(0, 80))
                }.buttonStyle(.bordered)
            }
            SponsorSavedCreators()
            if !names.isEmpty {
                Section("Vergleich") {
                    Button("Auswahl leeren") { names.removeAll() }.buttonStyle(.borderless)
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 188), spacing: 12, alignment: .top)], spacing: 12) {
                        ForEach(names, id: \.self) { name in
                            ComparisonColumn(name: name) { names.removeAll { $0 == name } }
                        }
                    }
                }
            }
            Section {
                HStack {
                    TextField("Name, Thema oder Creator", text: $query).textFieldStyle(.roundedBorder)
                    Picker("Branche", selection: $field) {
                        Text("Alle Themen").tag("")
                        ForEach(Market.fields, id: \.0) { item in
                            Text(LocalizedStringKey(item.1)).tag(item.0)
                        }
                    }.fixedSize()
                    if !query.isEmpty || !field.isEmpty || page > 1 {
                        Button("Zurücksetzen") {
                            field = ""
                            query = ""
                            page = 1
                        }
                    }
                }
                if !query.marketLength(0, 80) {
                    Text("Kürze die Suche auf höchstens 80 Zeichen.")
                } else if let error = loader.errorText {
                    Retry(error: error) { await load() }
                } else if let data = loader.value {
                    if data.items.isEmpty { ContentUnavailableView("Keine Treffer", systemImage: "magnifyingglass") }
                    ForEach(data.items) { row in
                        let included = names.contains(row.handle)
                        HStack(spacing: 16) {
                            NavigationLink {
                                PublicMediaKit(handle: row.handle)
                            } label: {
                                MemberRow(
                                    title: row.name,
                                    subtitle: "@" + row.handle + " · "
                                        + row.fields.map(Market.field).joined(separator: " · "), detail: row.pitch)
                            }
                            Spacer()
                            SponsorFavourite(handle: row.handle)
                            Button {
                                if included {
                                    names.removeAll { $0 == row.handle }
                                } else if names.count < 3 {
                                    names.append(row.handle)
                                }
                            } label: {
                                if included {
                                    Label("Entfernen", systemImage: "minus.circle")
                                } else {
                                    Label("Vergleichen", systemImage: "plus.circle")
                                }
                            }.buttonStyle(.bordered).disabled(!included && names.count == 3)
                        }.padding(.vertical, 4)
                    }
                    MarketPaging(page: $page, more: data.more)
                } else {
                    ProgressView()
                }
            } header: {
                Text("Media-Kits")
            }
        }
        .navigationTitle("Sponsoring")
        .onChange(of: query) { page = 1 }.onChange(of: field) { page = 1 }
        .task(id: path) { await load() }
    }
    private func load() async {
        guard query.marketLength(0, 80) else { return }
        await loader.fetch(path, api: session.api, debounce: !query.isEmpty)
    }
}

private struct ComparisonColumn: View {
    let name: String
    let remove: () -> Void
    @Environment(Session.self) private var session
    @State private var loader = MarketLoader<PublishedKit>()
    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            HStack {
                Text("@" + name).font(.headline).lineLimit(1)
                Spacer()
                Button("Entfernen", systemImage: "xmark.circle", action: remove).labelStyle(.iconOnly).buttonStyle(
                    .plain)
            }
            if let value = loader.value {
                Text(value.name).bold()
                Text(value.pitch).font(.callout).foregroundStyle(.secondary).lineLimit(4)
                if let stats = value.stats {
                    LabeledContent("Follower", value: stats.followers.formatted())
                    LabeledContent("Beiträge", value: stats.posts.formatted())
                    LabeledContent("Folgen", value: stats.episodes.formatted())
                }
                if let reach = value.audience { AudienceMetrics(reach: reach) }
                ForEach(value.channels.indices, id: \.self) { index in
                    LabeledContent(value.channels[index].platform, value: value.channels[index].title)
                }
                ForEach(value.packages) { item in
                    Divider()
                    Text(item.title).fontWeight(.medium)
                    ForEach(item.prices, id: \.currency) { price in
                        SponsorKitPrice(kit: value, package: item, price: price)
                    }
                    Text(Market.delivery(item.deliveryDays)).foregroundStyle(.secondary)
                }
                NavigationLink("Media-Kit") { PublicMediaKit(handle: name) }.buttonStyle(.bordered)
            } else if let issue = loader.errorText {
                Retry(error: issue) { await load() }
            } else {
                ProgressView()
            }
        }.padding(14).frame(maxWidth: .infinity, alignment: .leading).background(
            .quaternary.opacity(0.45), in: .rect(cornerRadius: 12)
        )
        .task(id: name) { await load() }
    }
    private func load() async {
        await loader.fetch(Routes.query("/sponsoring/kit", [("handle", name)]), api: session.api)
    }
}

struct PublicCampaigns: View {
    var filter = MarketFilter()
    var page = 1
    @Environment(Session.self) private var session
    var body: some View {
        MarketBrowser(BrandCampaign.self, packages: false, initialFilter: filter, initialPage: page) {
            if session.member != nil {
                NavigationLink("Meine Kooperationen") { BrandMarketView() }
            }
            NavigationLink("Briefing vorbereiten") { SponsorBriefEditor() }
            SponsorCampaignButton()
        } results: { data, page, _ in
            if data.items.isEmpty { ContentUnavailableView("Keine offenen Kampagnen", systemImage: "briefcase") }
            ForEach(data.items) { row in
                NavigationLink {
                    if session.member == nil { PublicCampaign(id: row.id) } else { CampaignView(id: row.id) }
                } label: {
                    CampaignSummary(row: row)
                }
            }
            MarketPaging(page: page, more: data.more)
        }.navigationTitle("Kampagnen")
    }
}

private struct PublicCampaign: View {
    let id: String
    @Environment(Session.self) private var session
    @Environment(MacNavigation.self) private var navigation
    @State private var loader = MarketLoader<MarketPage<BrandCampaign>>()
    var body: some View {
        List {
            if let error = loader.errorText {
                Retry(error: error) { await load() }
            } else if let row = loader.value?.items.first {
                CampaignBrief(row: row)
                Section {
                    Button("Zum Bewerben anmelden") {
                        navigation.afterLogin = Routes.query("/kooperationen", [("kampagne", id)])
                        session.signInPage = session.phase == .confirmation ? .code : .email
                    }
                    ShareLink("Kampagne teilen", item: Market.share(id))
                }
            } else {
                ProgressView()
            }
        }.task(id: id) { await load() }.navigationTitle("Kampagne")
    }
    private func load() async {
        await loader.fetch(Routes.query("/sponsoring/campaigns", [("id", id)]), api: session.api)
    }
}

struct SponsorBrief: Equatable {
    static let labels = [
        "Marke oder Produkt", "Ziel der Kampagne", "Zielgruppe", "Formate und Inhalte", "Zeitraum",
        "Budget mit Währung", "Nutzungsrechte und Freigabe",
    ]
    var values = Array(repeating: "", count: labels.count)
    var field = ""
    var valid: Bool {
        (field.isEmpty || Market.fields.contains { $0.0 == field })
            && values.allSatisfy { !$0.contains("\0") && $0.utf16.count <= 1200 }
    }
    var empty: Bool { field.isEmpty && values.allSatisfy { $0.trimmedMarketText.isEmpty } }
    func text(language: String) -> String {
        var rows = zip(Self.labels, values).compactMap { key, value in
            value.trimmedMarketText.nonempty.map { MacLanguage.text(key, language) + "\n" + $0 }
        }
        if !field.isEmpty {
            rows.append(MacLanguage.text("Branche", language) + "\n" + MacLanguage.text(Market.field(field), language))
        }
        return ([MacLanguage.text("Kampagnenbriefing", language)] + rows).joined(separator: "\n\n")
    }
}

struct SponsorBriefEditor: View {
    var initialDraft: SponsorBrief?
    var onHandoff: (() -> Void)?
    @Environment(Session.self) private var session
    @Environment(\.locale) private var locale
    @State private var draft = SponsorBrief()
    @State private var replaceExisting = false
    @State private var discardChanges = false
    @State private var feedback = ""
    @State private var clear = false
    @State private var initialized = false
    @State private var consent = false
    @State private var search: SponsorBrief?
    var body: some View {
        Form {
            Section {
                MarketFieldPicker(field: $draft.field, placeholder: "Alle")
                ForEach(SponsorBrief.labels.indices, id: \.self) { index in
                    TextField(
                        LocalizedStringKey(SponsorBrief.labels[index]), text: $draft.values[index], axis: .vertical
                    ).lineLimit(1...7)
                    if draft.values[index].utf16.count > 1200 {
                        Text("Bitte auf 1200 Zeichen kürzen.").foregroundStyle(.red)
                    }
                }
            } footer: {
                Text("Der gespeicherte Entwurf bleibt bis zum Abmelden oder Beenden auf diesem Mac.")
            }
            Section {
                SponsorFileExport(document: .brief(draft))
                if onHandoff == nil {
                    NavigationLink("Briefing importieren") { ImportedSponsorBrief() }
                }
            } footer: {
                Text("Öffne die Datei später per Doppelklick oder lade das Briefing im Web.")
            }
            suggestions
            handoff
            Section {
                HStack {
                    Button("Entwurf sichern") {
                        if initialDraft != nil && !session.sponsorBrief.empty && session.sponsorBrief != draft {
                            replaceExisting = true
                        } else { saveDraft() }
                    }
                    .disabled(!draft.valid || draft.empty)
                    .confirmationDialog("Gespeichertes Briefing ersetzen?", isPresented: $replaceExisting, titleVisibility: .visible) {
                        Button("Ersetzen", role: .destructive) { saveDraft() }
                    }
                    Button("Briefing kopieren") {
                        let board = NSPasteboard.general
                        board.clearContents()
                        if board.setString(
                            draft.text(language: locale.language.languageCode?.identifier ?? "de"), forType: .string)
                        {
                            feedback = "Kopiert"
                        }
                    }.disabled(!draft.valid || draft.empty)
                    SponsorTextExport(filename: "Ovateo-Briefing.txt", content: draft.text(language: locale.language.languageCode?.identifier ?? "de"))
                        .disabled(!draft.valid || draft.empty)
                    Spacer()
                    Button("Entwurf löschen", role: .destructive) { clear = true }
                        .disabled(draft.empty && session.sponsorBrief.empty)
                }
                if !feedback.isEmpty { Text(LocalizedStringKey(feedback)).foregroundStyle(.secondary) }
            }
        }.formStyle(.grouped).navigationTitle("Kampagnenbriefing")
            .onAppear {
                if !initialized { draft = initialDraft ?? session.sponsorBrief; initialized = true }
            }
            .onChange(of: draft) { feedback = ""; consent = false; search = nil }
            .confirmationDialog("Entwurf löschen?", isPresented: $clear) {
                Button("Löschen", role: .destructive) {
                    if initialDraft == nil || session.sponsorBrief == draft { session.sponsorBrief = SponsorBrief() }
                    draft = SponsorBrief()
                }
            }
            .toolbar {
                if let onHandoff {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Schließen") {
                            if draft != initialDraft && draft != session.sponsorBrief { discardChanges = true }
                            else { onHandoff() }
                        }
                        .confirmationDialog("Änderungen verwerfen?", isPresented: $discardChanges, titleVisibility: .visible) {
                            Button("Verwerfen", role: .destructive) { onHandoff() }
                        }
                    }
                }
            }
            .interactiveDismissDisabled(onHandoff != nil && draft != initialDraft && draft != session.sponsorBrief)
    }

    private func saveDraft() {
        session.sponsorBrief = draft
        feedback = "Entwurf gesichert"
    }

    private var suggestions: some View {
        Section {
            if let budget = session.packagePlan.budget, budget.cap != nil {
                Button("Gespeichertes Budget übernehmen") { draft.values[5] = budget.amount + " " + budget.currency }
            }
            if draft.invalidBudget {
                Text("Gib das Budget z. B. als 1’500 CHF ein.").foregroundStyle(.red)
            }
            Button("Passende Creator finden", systemImage: "sparkle.magnifyingglass") { search = draft }
                .disabled(!draft.valid || draft.empty || draft.invalidBudget)
            if let search { SponsorMatches(brief: search) }
        } header: {
            Text("Passende Pakete")
        } footer: {
            Text("Die Suche übermittelt nur Branche, Währung und Budget. Stichwörter bleiben auf diesem Mac. Ohne Währung gilt CHF.")
        }
    }

    private var handoff: some View {
        Section {
            if draft.tooLong {
                Text("Bitte kürzen. Marke bis 80, Ziel und Zielgruppe bis 1600, Inhalte und Termine bis 650, Rechte bis 450 Zeichen.")
                    .foregroundStyle(.red)
            }
            Toggle("Briefing ins Kampagnenformular übernehmen. Es wird noch nichts veröffentlicht.", isOn: $consent)
                .disabled(!draft.canImport)
            SponsorCampaignButton(imported: draft.campaign, onHandoff: onHandoff)
                .disabled(!consent || !draft.canImport)
        }
    }
}
