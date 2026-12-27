import SwiftUI

struct ProposalView: View {
    let id: String
    let thread: String
    @Environment(Session.self) private var session
    @Environment(Community.self) private var community
    @State private var loader = MarketLoader<MarketDetail>()
    @State private var busy = false
    @State private var note = ""

    var body: some View {
        List {
            if let issue = loader.errorText { Retry(error: issue) { await load() } }
            if let detail = loader.value {
                if let proposal = detail.proposals.first(where: { $0.id == thread }) {
                    summary(detail, proposal)
                    if let order = proposal.order {
                        Section("Auftrag") {
                            NavigationLink {
                                RequestDetail(id: order.id)
                            } label: {
                                MemberRow(title: proposal.status, subtitle: order.due.map { "Fällig am " + Record($0).date } ?? "", icon: "shippingbox")
                            }
                        }
                    }
                    if detail.row.writable && proposal.active {
                        decisions(detail, proposal)
                        if detail.owner && proposal.state == "selected" { booking(detail.row, proposal) }
                    }
                    if proposal.discussion || !proposal.notes.isEmpty { conversation(detail, proposal) }
                } else {
                    ContentUnavailableView("Bewerbung nicht verfügbar", systemImage: "lock")
                }
            }
        }
        .overlay { if loader.value == nil && loader.loading { ProgressView() } }
        .scrollDismissesKeyboard(.immediately)
        .navigationTitle("Bewerbung").navigationBarTitleDisplayMode(.inline)
        .disabled(busy)
        .task(id: thread) { await load() }
        .refreshable { await load() }
    }

    @ViewBuilder private func summary(_ detail: MarketDetail, _ p: BrandProposal) -> some View {
        let row = detail.row
        Section(row.listing.title) {
            MemberRow(title: p.name, subtitle: "@\(p.handle) · \(Record(p.created).date)", detail: p.status)
            if detail.owner {
                NavigationLink { PublicMediaKit(handle: p.handle) } label: {
                    Label("Media-Kit ansehen", systemImage: "person.text.rectangle")
                }
            }
            MemberRow(title: p.packageTitle, subtitle: Market.delivery(p.days), detail: p.price(row))
            Text(p.pitch).textSelection(.enabled)
            if p.unread {
                ActionButton("Als gelesen markieren", system: "checkmark.circle") {
                    try await perform(.decide(.read, id, p))
                }
            }
        }
    }

    @ViewBuilder private func decisions(_ detail: MarketDetail, _ p: BrandProposal) -> some View {
        let row = detail.row
        Section {
            if !p.current {
                Label("Dieses Paket ist zu den eingereichten Konditionen nicht mehr verfügbar.", systemImage: "exclamationmark.triangle")
            }
            if detail.owner {
                if p.state == "submitted" {
                    ActionButton("In die engere Auswahl", system: "star") {
                        try await perform(.decide(.shortlist, id, p))
                    }
                }
                if p.pending {
                    LabeledContent("Verfügbar", value: row.remaining)
                    if p.amount > row.available { Text("Das Paket übersteigt das verfügbare Budget.").font(.footnote) }
                    ActionButton("Auswählen · " + p.price(row), system: "checkmark.circle",
                                 confirm: "\(p.price(row)) für \(p.name) reservieren? Die Buchung erfolgt separat.") {
                        try await perform(.decide(.select, id, p))
                    }.disabled(!p.canSelect(row))
                }
                ActionButton("Absagen", confirm: "Bewerbung endgültig ablehnen und eine allfällige Reservierung aufheben?", destructive: true) {
                    try await perform(.decide(.decline, id, p))
                }
            } else {
                if p.state == "selected" {
                    Text("Die Marke hat Budget für dich reserviert. Warte auf den bezahlten Auftrag, bevor du loslegst.")
                }
                ActionButton("Bewerbung zurückziehen", confirm: "Endgültig zurückziehen? Eine weitere Bewerbung ist ausgeschlossen.", destructive: true) {
                    try await perform(.decide(.withdraw, id, p))
                }
            }
        }
    }

    @ViewBuilder private func booking(_ row: BrandCampaign, _ p: BrandProposal) -> some View {
        Section {
            if p.candidates.isEmpty {
                if p.current {
                    NavigationLink {
                        PackageBookingView(booking: MarketBooking(row: row, proposal: p))
                    } label: {
                        Label("Buchung prüfen · " + p.price(row), systemImage: "bag")
                    }
                }
                Text("Schon bezahlt? Ziehe zum Aktualisieren nach unten. Hier erscheinen passende bezahlte Aufträge ab dem Zeitpunkt der Auswahl.")
                    .foregroundStyle(.secondary).font(.footnote)
            } else {
                ForEach(p.candidates) { candidate in
                    NavigationLink { RequestDetail(id: candidate.id) } label: {
                        MemberRow(title: Market.status(candidate.state), subtitle: Record(candidate.date).date,
                                  detail: "Auftrag " + String(candidate.id.suffix(8)))
                    }
                    ActionButton("Auftrag zuordnen", system: "link",
                                 confirm: "Auftrag \(candidate.id.suffix(8)) vom \(Record(candidate.date).date) endgültig mit dieser Bewerbung verknüpfen?") {
                        try await perform(.link(id, p, candidate.id))
                    }
                }
            }
        } header: { Text("Buchung & Zuordnung") }
    }

    @ViewBuilder private func conversation(_ detail: MarketDetail, _ p: BrandProposal) -> some View {
        Section {
            ForEach(p.notes.indices, id: \.self) { index in
                let message = p.notes[index]
                let own = message.fromBrand == detail.owner
                VStack(alignment: .leading, spacing: 5) {
                    Text(own ? "Du" : (message.fromBrand ? detail.row.listing.brand : p.name))
                        .font(.subheadline.bold()).foregroundStyle(own ? Color.ovateo : Color.primary)
                    Text(message.body).textSelection(.enabled)
                    Text(Record(message.date).date).foregroundStyle(.secondary).font(.caption)
                }.padding(.vertical, 4)
            }
            if p.discussion && detail.row.writable {
                MarketTextField(title: "Nachricht", text: $note, min: 1, max: 800, hint: "Details zum Briefing klären")
                ActionButton("Senden", system: "paperplane") {
                    try await perform(.note(id, p, note))
                    note = ""
                }.disabled(!note.marketLength(1, 800))
            }
        } header: { Text("Private Rückfragen") }
        footer: { Text("Nur für diese Marke und den beteiligten Creator sichtbar.") }
    }
    private func load() async { await loader.fetch(Market.detail(id, thread: thread), api: session.api) }
    private func perform(_ action: MarketAction) async throws {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        try await session.api.manage(action)
        await load()
        await community.refreshPartnerships()
    }
}

struct MarketBooking {
    let handle, package, title, currency: String
    let amount, days: Int
    var campaign: String?
    var thread: String?

    func match(_ info: Record) throws -> (creator: String, item: Record, price: Record) {
        let creator = info["creator"]
        guard creator["handle"].string == handle, !creator.id.isEmpty,
              let item = info["request_offers"].array.first(where: { $0.id == package }),
              item.name == title, item["delivery_days"].number == days,
              let price = item["prices"].array.first(where: {
                  $0["currency"].string == currency && $0["amount_minor"].number == amount
              }) else { throw APIError.service(409, "offer_changed") }
        return (creator.id, item, price)
    }
    func checkTotal(_ quote: Record) throws {
        guard quote["total"]["currency"].string == currency, quote["total"]["amount_minor"].number == amount else {
            throw APIError.service(409, "offer_changed")
        }
    }
    @MainActor func recheck(_ api: API, creator: String) async throws {
        let page = try await api.record("/creators/" + handle.segment)
        guard try match(page).creator == creator else { throw APIError.service(409, "offer_changed") }
        if let campaign, let thread {
            let detail: MarketDetail = try await api.get(Market.detail(campaign, thread: thread))
            guard detail.owner, detail.row.writable, detail.row.listing.currency == currency,
                  let p = detail.proposals.first(where: { $0.id == thread }),
                  p.state == "selected", p.current, p.candidates.isEmpty, p.packageId == package,
                  p.amount == amount, p.days == days, p.packageTitle == title, p.handle == handle else {
                throw APIError.service(409, "revision_changed")
            }
        }
    }
}

extension MarketBooking {
    init(row: BrandCampaign, proposal: BrandProposal) {
        self.init(handle: proposal.handle, package: proposal.packageId, title: proposal.packageTitle,
                  currency: row.listing.currency, amount: proposal.amount, days: proposal.days,
                  campaign: row.id, thread: proposal.id)
    }
}

struct PackageBookingView: View {
    let booking: MarketBooking
    var body: some View {
        MemberList("/creators/" + booking.handle.segment) { info, _, _ in
            if let offer = try? booking.match(info) {
                Section {
                    MemberRow(title: booking.title, subtitle: info["creator"].name, detail: Market.money(booking.amount, booking.currency))
                    if let description = offer.item["description"].string.nonempty { Text(description) }
                    LabeledContent("Lieferzeit", value: Market.delivery(booking.days))
                    NavigationLink {
                        CheckoutView(creatorID: offer.creator, kind: "request", item: offer.item, price: offer.price,
                                     marketBooking: booking)
                    } label: { Label("Weiter zur Bestellung", systemImage: "bag") }
                } footer: {
                    if booking.campaign != nil { Text("Kehre nach der Zahlung zur Bewerbung zurück und ordne den Auftrag zu.") }
                }
            } else {
                ContentUnavailableView("Paket nicht mehr verfügbar", systemImage: "bag",
                                       description: Text("Prüfe die aktuellen Konditionen im Media-Kit."))
            }
        }.navigationTitle("Paket prüfen").navigationBarTitleDisplayMode(.inline)
    }
}
