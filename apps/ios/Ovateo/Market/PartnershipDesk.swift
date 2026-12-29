import SwiftUI

struct PartnershipDesk: View {
    @Environment(Session.self) private var session
    @Environment(Community.self) private var community
    @State private var tab: String
    @State private var page = 1
    @State private var loader = MarketLoader<PartnershipWorkspace>()
    @State private var newCampaign: String?
    @State private var savedID: String?
    @State private var showNew = false
    @State private var staff = false
    @State private var creator = false
    @State private var busy = false

    init(tab: String, page: Int = 1, create: Bool = false) {
        _tab = State(initialValue: tab)
        _page = State(initialValue: (1...10000).contains(page) ? page : 1)
        _showNew = State(initialValue: create)
    }
    private var path: String { "/me/partnerships?tab=\(tab)&page=\(page)" }
    var body: some View {
        List {
            if creator || staff || session.member?.creatorId != nil || tab != "brand" {
                Picker("Ansicht", selection: $tab) {
                    Text(community.partnerships.brand ? "Marke •" : "Marke").tag("brand")
                    if creator || session.member?.creatorId != nil || tab == "creator" {
                        Text(community.partnerships.creator ? "Bewerbungen •" : "Bewerbungen").tag("creator")
                    }
                    if staff || tab == "review" { Text("Prüfung").tag("review") }
                }.pickerStyle(.segmented).listRowBackground(Color.clear)
            }
            if let issue = loader.errorText { Retry(error: issue) { await reload() } }
            if tab == "brand" {
                Button("Kampagne erstellen", systemImage: "plus") { showNew = true }
                #if os(macOS)
                NavigationLink { ImportedSponsorBrief() } label: {
                    Label("Briefing importieren", systemImage: "square.and.arrow.down")
                }
                #endif
            } else if tab == "creator", creator {
                NavigationLink("Media-Kit verwalten") { SponsoringStudio() }
            }
            if let data = loader.value {
                if tab == "review" {
                    if data.reports.isEmpty { Text("Keine offenen Meldungen.") }
                    ForEach(data.reports) { report in
                        Section {
                            NavigationLink { List { CampaignBrief(row: report.row) }.navigationTitle("Meldung prüfen") }
                            label: { CampaignSummary(row: report.row, state: report.row.state) }
                            ForEach(report.reasons.indices, id: \.self) { Text(report.reasons[$0]) }
                            ActionButton("Meldungen schliessen", confirm: "Alle Meldungen zu dieser Kampagne schliessen?") {
                                try await moderate(.clear, report.row)
                            }
                            ActionButton("Kampagne ausblenden", confirm: "Ausblenden und laufende Bewerbungen beenden?", destructive: true) {
                                try await moderate(.hide, report.row)
                            }
                        }
                    }
                } else {
                    Section(tab == "brand" ? "Meine Kampagnen" : "Meine Bewerbungen") {
                        if data.items.isEmpty {
                            Text(tab == "brand" ? "Hier findest du deine Entwürfe und veröffentlichten Kampagnen." :
                                 "Sobald du dich bewirbst, siehst du hier die Antwort der Marke.").foregroundStyle(.secondary)
                        }
                        ForEach(data.items) { item in
                            NavigationLink { CampaignView(id: item.row.id) } label: {
                                CampaignSummary(row: item.row, state: item.state, unread: item.unread)
                            }
                        }
                    }
                }
                MarketPaging(page: $page, more: data.more)
            }
        }
        .id(page)
        .navigationTitle("Kooperationen")
        .overlay { if loader.loading && loader.value == nil { ProgressView() } }
        .disabled(busy)
        .onChange(of: tab) { page = 1 }
        .task(id: path) { await reload() }
        .refreshable { await reload() }
        .sheet(isPresented: $showNew, onDismiss: { newCampaign = savedID; savedID = nil }) {
            CampaignEditor { savedID = $0 }
        }
        .navigationDestination(item: $newCampaign) { CampaignView(id: $0) }
    }
    private func reload() async {
        await loader.fetch(path, api: session.api)
        if let workspace = loader.value {
            staff = workspace.staff
            creator = workspace.creator
        }
        await community.refreshPartnerships()
    }
    private func moderate(_ action: MarketAction.Campaign, _ row: BrandCampaign) async throws {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        try await session.api.manage(.campaign(action, row))
        if loader.value?.reports.count == 1 && page > 1 { page -= 1 } else { await reload() }
    }
}

struct CampaignBrief: View {
    let row: BrandCampaign
    var body: some View {
        let terms = row.listing
        Section {
            VStack(alignment: .leading, spacing: 8) {
                Text(terms.brand).foregroundStyle(.secondary).font(.headline)
                Text(terms.title).font(.title2.bold())
                Text(Market.field(terms.field) + " · " + Market.status(row.state)).font(.subheadline.weight(.medium)).foregroundStyle(Color.ovateo)
            }.padding(.vertical, 4)
            VStack(alignment: .leading, spacing: 10) {
                LabeledContent("Verfügbar") { Text(row.remaining).fontWeight(.bold).foregroundStyle(.primary) }
                ProgressView(value: Double(row.available), total: Double(max(1, terms.budget)))
                    .accessibilityLabel("Verfügbares Budget")
                LabeledContent("Gesamtbudget", value: Market.money(terms.budget, terms.currency)).font(.subheadline)
            }.padding(.vertical, 5)
            LabeledContent("Bewerbung bis", value: Market.deadline(terms.deadline) + " (UTC)")
        }
        Section {
            briefLine("Briefing", terms.brief)
            briefLine("Leistungen", terms.deliverables)
            briefLine("Nutzungsrechte", terms.rights)
            LabeledContent("Laufzeit", value: terms.durationText)
            if terms.duration > 1 {
                Text("Ab Auswahl jeden Monat separat buchen und bezahlen.").font(.callout).foregroundStyle(.secondary)
            }
            if terms.exclusive == true {
                Label("Exklusiv für diese Branche auf Ovateo ab Auswahl.", systemImage: "lock.shield")
            }
            if let url = terms.destinationURL {
                Link(destination: url) {
                    Label(url.absoluteString, systemImage: "arrow.up.right.square")
                }.accessibilityLabel(Text("Werbelink") + Text(" · " + url.absoluteString))
            }
        }
    }
    private func briefLine(_ title: String, _ text: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title).font(.headline)
            Text(text).textSelection(.enabled)
        }.padding(.vertical, 4)
    }
}

struct MarketTextField: View {
    let title: String
    @Binding var text: String
    let min: Int
    let max: Int
    var hint: String = ""
    @FocusState private var focused: Bool
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(title).font(.subheadline.bold())
                Spacer()
                if focused {
                    Button("Fertig") { focused = false }
                        .font(.subheadline.weight(.medium)).buttonStyle(.borderless)
                        .accessibilityLabel("Tastatur schliessen")
                }
            }
            TextField(hint.isEmpty ? title : hint, text: $text, axis: .vertical)
                .lineLimit(2...10).accessibilityLabel(title)
                .focused($focused)
            Text("\(text.trimmedMarketText.utf16.count) / \(max) · mindestens \(min) Zeichen")
                .font(.caption.monospacedDigit())
                .foregroundStyle(!text.isEmpty && !text.marketLength(min, max) ? Color.red : Color.secondary)
        }.padding(.vertical, 4)
    }
}

struct CampaignEditor: View {
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    let row: BrandCampaign?
    let saved: (String) -> Void
    @State private var draft: MarketListing
    @State private var amount: String
    @State private var date: Date
    @State private var key = UUID().uuidString
    @State private var busy = false
    @State private var issue: String?
    @State private var discard = false
    private let initial: MarketListing

    init(row: BrandCampaign? = nil, imported: MarketListing? = nil, saved: @escaping (String) -> Void) {
        self.row = row
        self.saved = saved
        let data = row?.listing ?? imported ?? MarketListing()
        initial = data
        _draft = State(initialValue: data)
        _amount = State(initialValue: data.budget == 0 ? "" : Market.input(data.budget))
        let start = Market.date(data.deadline) ?? .now
        _date = State(initialValue: max(Market.dates().lowerBound, min(start, Market.dates().upperBound)))
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Marke", text: $draft.brand)
                    TextField("Kampagnentitel", text: $draft.title)
                    MarketFieldPicker(field: $draft.field, placeholder: "Bitte wählen")
                } footer: { Text("Marke und Titel brauchen mindestens 2 und höchstens 80 bzw. 100 Zeichen.") }
                Section("Zusammenarbeit") {
                    MarketTextField(title: "Briefing", text: $draft.brief, min: 20, max: 1600, hint: "An wen richtet sich die Kampagne?")
                    MarketTextField(title: "Leistungen", text: $draft.deliverables, min: 5, max: 650, hint: "Formate, Anzahl und Termine")
                    MarketTextField(title: "Nutzungsrechte", text: $draft.rights, min: 3, max: 450, hint: "Kanäle, Länder und Dauer")
                }
                Section {
                    Picker("Laufzeit", selection: Binding(get: { draft.duration }, set: { draft.months = $0 })) {
                        ForEach(1...12, id: \.self) { month in
                            Text(Market.months(month))
                                .tag(month)
                        }
                    }.pickerStyle(.menu)
                    Toggle("Branchenexklusivität", isOn: Binding(
                        get: { draft.exclusive == true }, set: { draft.exclusive = $0 }))
                    TextField("Werbelink", text: Binding(
                        get: { draft.destination ?? "" }, set: { draft.destination = $0.trimmedMarketText.nonempty }),
                        prompt: Text("https://…"))
                        .autocorrectionDisabled()
                    if draft.destination != nil && draft.destinationURL == nil {
                        Text("Bitte eine HTTPS-Adresse ohne Zugangsdaten eingeben (max. 500 Zeichen).")
                            .font(.footnote).foregroundStyle(.red)
                    }
                } header: {
                    Text("Buchungsbedingungen")
                } footer: {
                    if draft.duration > 1 { Text("Ab Auswahl jeden Monat separat buchen und bezahlen.") }
                    if draft.exclusive == true { Text("Exklusiv für diese Branche auf Ovateo ab Auswahl.") }
                }
                Section {
                    Picker("Währung", selection: $draft.currency) {
                        ForEach(Market.currencies, id: \.self) { Text($0) }
                    }.pickerStyle(.segmented)
                    TextField("Gesamtbudget", text: $amount).keyboardType(.decimalPad)
                        .onChange(of: amount) { draft.budget = Market.sponsorMinor(amount) ?? 0 }
                    if !amount.isEmpty && draft.budget == 0 {
                        Text("Gib einen Betrag von 0,01 bis 999999,99 ein.").font(.footnote).foregroundStyle(.red)
                    }
                    DatePicker("Bewerbung bis", selection: $date, in: Market.dates(), displayedComponents: .date)
                        .environment(\.timeZone, .gmt)
                        .onChange(of: date, initial: true) { draft.deadline = Market.day(date) }
                } footer: {
                    Text("Die Frist endet um Mitternacht UTC. Der Entwurf bleibt bis zur Veröffentlichung privat.")
                }
                #if os(macOS)
                Section {
                    SponsorFileExport(document: .campaign(draft))
                        .disabled(!amount.isEmpty && draft.budget == 0)
                } footer: {
                    Text("Du erstellst eine neue Kopie. Die ursprüngliche Kampagne bleibt unverändert.")
                }
                #endif
            }
            #if os(macOS)
            .formStyle(.grouped)
            .frame(minWidth: 540, idealWidth: 640, minHeight: 470, idealHeight: 622)
            #endif
            .disabled(busy)
            .scrollDismissesKeyboard(.immediately)
            .navigationTitle(row == nil ? "Neue Kampagne" : "Entwurf bearbeiten").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Abbrechen") { if draft == initial { dismiss() } else { discard = true } }.disabled(busy)
                }
                ToolbarItem(placement: .confirmationAction) {
                    if busy { ProgressView() } else {
                        Button("Speichern") { save() }.disabled(!draft.valid)
                    }
                }
            }
            .onChange(of: draft) { key = UUID().uuidString }
            .interactiveDismissDisabled(busy || draft != initial)
            .confirmationDialog("Änderungen verwerfen?", isPresented: $discard, titleVisibility: .visible) {
                Button("Verwerfen", role: .destructive) { dismiss() }
            }
            .problem($issue)
        }
    }
    private func save() {
        guard !busy, draft.valid else { return }
        busy = true
        Task {
            defer { busy = false }
            do {
                let id = try await session.api.manage(.save(draft, prior: row), key: key)
                saved(id)
                dismiss()
            } catch { issue = error.localizedDescription }
        }
    }
}
