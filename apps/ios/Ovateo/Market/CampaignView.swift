import SwiftUI

struct CampaignView: View {
    let id: String
    @Environment(Session.self) private var session
    @Environment(Community.self) private var community
    @Environment(\.dismiss) private var dismiss
    @State private var loader = MarketLoader<MarketDetail>()
    @State private var editing: BrandCampaign?
    @State private var authorized = false
    @State private var accepted = false
    @State private var busy = false
    @State private var selectedOffer = ""
    @State private var pitch = ""
    @State private var reason = ""
    @State private var filter = "all"

    var body: some View {
        List {
            if let issue = loader.errorText { Retry(error: issue) { await load() } }
            if let detail = loader.value {
                CampaignBrief(row: detail.row)
                if detail.owner {
                    controls(detail)
                    if !detail.proposals.isEmpty { overview(detail) }
                    if detail.row.state != "draft" { applications(detail) }
                } else {
                    if detail.proposals.isEmpty {
                        apply(detail)
                    } else {
                        Section("Deine Bewerbung") {
                            ForEach(detail.proposals) { proposal in
                                ProposalLink(row: detail.row, proposal: proposal)
                            }
                        }
                    }
                    if detail.row.state == "open" { report(detail) }
                }
            }
        }
        .scrollDismissesKeyboard(.immediately)
        .navigationTitle("Kampagne").navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if let row = loader.value?.row, row.state == "open" {
                ShareLink(item: Market.share(id)).accessibilityLabel("Öffentliche Kampagne teilen")
            }
        }
        .overlay { if loader.loading && loader.value == nil { ProgressView() } }
        .disabled(busy)
        .sheet(item: $editing, onDismiss: { Task { await load() } }) { row in
            CampaignEditor(row: row) { _ in authorized = false }
        }
        .task(id: id) { await load() }
        .refreshable { await load() }
    }

    @ViewBuilder private func controls(_ detail: MarketDetail) -> some View {
        let row = detail.row
        switch row.state {
        case "draft":
            Section {
                Button("Entwurf bearbeiten", systemImage: "pencil") { editing = row }
                Toggle("Ich darf die Marke vertreten.", isOn: $authorized)
                ActionButton("Veröffentlichen", system: "megaphone",
                             confirm: "Briefing und Budget öffentlich machen? Danach lassen sich die Konditionen nicht mehr ändern.") {
                    try await perform(.campaign(.publish, row))
                }.disabled(!authorized || !row.listing.validDeadline)
                ActionButton("Entwurf löschen", confirm: "Entwurf endgültig löschen?", destructive: true) {
                    try await perform(.campaign(.delete, row), leaving: true)
                }
            } footer: {
                if !row.listing.validDeadline { Text("Aktualisiere zuerst die Bewerbungsfrist im Entwurf.") }
            }
        case "open":
            Section {
                ActionButton("Bewerbungsphase beenden", confirm: "Neue Bewerbungen stoppen? Vorhandene Bewerbungen kannst du weiter bearbeiten.") {
                    try await perform(.campaign(.close, row))
                }
            }
        case "closed", "expired":
            Section {
                ActionButton("Archivieren", confirm: "Kampagne archivieren und allen verbleibenden Bewerbungen absagen?", destructive: true) {
                    try await perform(.campaign(.archive, row))
                }.disabled(detail.archiveBlocked)
            } footer: {
                if detail.archiveBlocked { Text("Schliesse zuerst die offenen Aufträge ab oder löse noch bestehende Auswahlen auf.") }
            }
        default: EmptyView()
        }
    }
    private func overview(_ detail: MarketDetail) -> some View {
        let orders = detail.orders
        return Section("Kampagnenübersicht") {
            LabeledContent("Zur Auswahl", value: detail.proposals.filter(\.pending).count.formatted())
            LabeledContent("Geliefert", value: "\(orders.filter { $0.state == "delivered" }.count) / \(orders.count)")
            if let paid = detail.paid {
                LabeledContent("Bezahlt", value: Market.money(paid, detail.row.listing.currency))
            }
            if let results = detail.results, results.episodes > 0 {
                LabeledContent("Folgen", value: results.episodes.formatted())
                LabeledContent("Einblendungen", value: results.impressions.formatted())
                if detail.row.listing.destination != nil {
                    LabeledContent("Klicks", value: results.clicks.formatted())
                }
            }
            ForEach(detail.proposals.filter { $0.canBook(detail.row) }) { proposal in
                NavigationLink {
                    ProposalView(id: id, thread: proposal.id)
                } label: {
                    Label("Buchung prüfen", systemImage: "bag")
                    Text("\(proposal.name) · \(proposal.nextMonth)/\(detail.row.listing.duration)")
                }
            }
        }
    }
    @ViewBuilder private func applications(_ detail: MarketDetail) -> some View {
        let proposals = detail.proposals
        let items = proposals.filter { filter == "all" || (filter == "unread" ? $0.unread : $0.state == filter) }
        Section("Bewerbungen · \(proposals.count)") {
            if !proposals.isEmpty {
                Picker("Anzeige", selection: $filter) {
                    Text("Alle").tag("all")
                    Text("Ungelesen").tag("unread")
                    ForEach(["submitted", "shortlisted", "selected", "ordered", "declined", "withdrawn"], id: \.self) {
                        Text(Market.status($0)).tag($0)
                    }
                }
            }
            if items.isEmpty { Text(proposals.isEmpty ? "Noch keine Bewerbungen." : "Keine Treffer in dieser Auswahl.").foregroundStyle(.secondary) }
            ForEach(items) { ProposalLink(row: detail.row, proposal: $0) }
        }
    }
    @ViewBuilder private func apply(_ detail: MarketDetail) -> some View {
        let row = detail.row
        Section {
            if detail.canApply && !detail.offers.isEmpty {
                ForEach(detail.offers) { offer in
                    Button {
                        if selectedOffer != offer.id { accepted = false }
                        selectedOffer = offer.id
                    } label: {
                        HStack {
                            Image(systemName: selectedOffer == offer.id ? "checkmark.circle.fill" : "circle")
                            MemberRow(title: offer.packageTitle,
                                      subtitle: Market.delivery(offer.days),
                                      detail: Market.money(offer.amount, row.listing.currency))
                        }
                    }.accessibilityAddTraits(selectedOffer == offer.id ? .isSelected : [])
                }
                MarketTextField(title: "Dein Vorschlag", text: $pitch, min: 20, max: 1200, hint: "Wie würdest du die Kampagne umsetzen?")
                let offer = detail.offers.first { $0.id == selectedOffer }
                if let offer, row.listing.requiresTerms {
                    LabeledContent("Gesamtpreis", value: row.listing.charge(offer.amount))
                    Toggle("Ich akzeptiere die Buchungsbedingungen dieser Kampagne.", isOn: $accepted)
                }
                ActionButton("Bewerbung senden", system: "paperplane", confirm: "Profilname, Paket und Vorschlag an \(row.listing.brand) senden? Du kannst dich nur einmal bewerben.") {
                    guard let offer else { return }
                    guard !row.listing.requiresTerms || accepted else { return }
                    try await perform(.apply(id, offer, pitch, accepted: accepted && row.listing.requiresTerms))
                }.disabled(offer == nil || !pitch.marketLength(20, 1200) || (row.listing.requiresTerms && !accepted))
            } else if row.available < row.listing.duration {
                Text("Das Budget ist bereits vergeben.")
            } else if detail.creator {
                Text("Wähle im öffentlichen Media-Kit ein buchbares Paket bis \(Market.money(row.available / row.listing.duration, row.listing.currency)).")
                NavigationLink("Media-Kit einrichten") { SponsoringStudio() }
            } else {
                Text("Für Bewerbungen brauchst du eine veröffentlichte Creator-Seite und ein buchbares Paket im öffentlichen Media-Kit.")
            }
        } header: { Text("Mit einem Paket bewerben") }
        footer: {
            if detail.canApply { Text("Erst die Buchung durch die Marke führt zu einem bezahlten Auftrag.") }
        }
    }
    @ViewBuilder private func report(_ detail: MarketDetail) -> some View {
        Section {
            if detail.reported {
                Label("Meldung eingereicht", systemImage: "checkmark.circle")
            } else {
                DisclosureGroup("Kampagne melden") {
                    MarketTextField(title: "Grund der Meldung", text: $reason, min: 8, max: 500)
                    ActionButton("Zur Prüfung senden", confirm: "Meldung an Ovateo senden?") {
                        try await perform(.report(id, reason))
                    }.disabled(!reason.marketLength(8, 500))
                }
            }
        }
    }
    private func load() async {
        let previous = loader.value?.row.revision
        let offer = loader.value?.offers.first { $0.id == selectedOffer }
        await loader.fetch(Market.detail(id), api: session.api)
        if previous != loader.value?.row.revision { authorized = false; accepted = false }
        if let offer, loader.value?.offers.contains(offer) != true { selectedOffer = ""; accepted = false }
    }
    private func perform(_ action: MarketAction, leaving: Bool = false) async throws {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        try await session.api.manage(action)
        if case .apply = action { selectedOffer = ""; pitch = ""; accepted = false }
        if case .report = action { reason = "" }
        if leaving { dismiss() } else { await load() }
        await community.refreshPartnerships()
    }
}

struct ProposalLink: View {
    let row: BrandCampaign
    let proposal: BrandProposal
    var body: some View {
        NavigationLink {
            ProposalView(id: row.id, thread: proposal.id)
        } label: {
            VStack(alignment: .leading, spacing: 5) {
                HStack {
                    Text(proposal.name).font(.headline)
                    if proposal.unread { Label("Neu", systemImage: "circle.fill").font(.caption.bold()).foregroundStyle(Color.ovateo) }
                }
                Text(proposal.status).font(.subheadline.bold()).foregroundStyle(Color.ovateo)
                Text(proposal.packageTitle + " · " + proposal.price(row)).font(.subheadline)
                if proposal.noteCount > 0 {
                    Label("\(proposal.noteCount) · Zuletzt von " + (proposal.lastByBrand == true ? row.listing.brand : proposal.name),
                          systemImage: "bubble.left").font(.footnote).foregroundStyle(.secondary)
                }
            }.padding(.vertical, 4)
        }
    }
}
