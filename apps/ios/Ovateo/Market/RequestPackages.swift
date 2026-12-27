import SwiftUI

struct CreatorRequestActions: View {
    let data: Record
    let reload: () async -> Void
    @Environment(Session.self) private var session
    @State private var reply = ""
    @State private var explanation = ""
    @State private var busy = false
    var body: some View {
        let status = data["status"].string
        Section("Auftraggeber") {
            Text(data["fan"]["display_name"].string.nonempty ?? "Mitglied")
            if status == "open" {
                LabeledContent("Antwort bis", value: data["decide_by"].date)
                ActionButton("Auftrag annehmen", confirm: "Die Lieferung zu diesen Konditionen zusagen?") {
                    try await send("accept")
                }
            }
            if status == "accepted" {
                MarketTextField(title: "Lieferung", text: $reply, min: 1, max: 2000, hint: "Ergebnis oder Link zur fertigen Arbeit")
                ActionButton("Verbindlich liefern", system: "paperplane", confirm: "Diese Nachricht als endgültige Lieferung senden und den Auftrag abschliessen?") {
                    try await send("deliver", ["body": reply.trimmedMarketText])
                }.disabled(!reply.marketLength(1, 2000))
            }
            if ["open", "accepted"].contains(status) {
                DisclosureGroup("Auftrag ablehnen") {
                    MarketTextField(title: "Begründung (optional)", text: $explanation, min: 0, max: 500)
                    ActionButton("Ablehnen und erstatten", confirm: "Auftrag beenden und die Rückerstattung auslösen?", destructive: true) {
                        try await send("decline", ["note": explanation.trimmedMarketText])
                    }.disabled(!explanation.marketLength(0, 500))
                }
            }
        }.disabled(busy)
    }
    private func send(_ action: String, _ payload: [String: Any]? = nil) async throws {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        _ = try await session.api.record("/requests/" + data.id.segment + "/" + action, .post, payload)
        await reload()
    }
}

struct RequestPackage: Decodable, Identifiable {
    struct Question: Codable, Identifiable, Equatable {
        var id = UUID().uuidString.lowercased()
        var label = ""
        var type = "short"
        var required = false
    }
    let id, kind, title, status: String
    let description: String?
    let deliveryDays: Int
    let fields: [Question]
    let prices: [KitPrice]
}

struct RequestPackageDraft: Equatable {
    var title: String
    var description: String
    var kind: String
    var deliveryDays: Int
    var fields: [RequestPackage.Question]
    var prices: [String: String]
    var published: Bool

    init(_ offer: RequestPackage? = nil) {
        title = offer?.title ?? ""
        kind = offer?.kind ?? "other"
        description = offer?.description ?? ""
        deliveryDays = offer?.deliveryDays ?? 7
        fields = offer?.fields ?? []
        prices = [:]
        for price in offer?.prices ?? [] { prices[price.currency] = Market.input(price.amountMinor) }
        published = offer?.status == "published"
    }
    var valid: Bool {
        let amounts = prices.values.filter { !$0.isEmpty }
        return title.marketLength(1, 80) && description.marketLength(0, 600)
            && (1...30).contains(deliveryDays) && fields.count <= 8
            && fields.allSatisfy { $0.label.marketLength(1, 120) }
            && (!published || !amounts.isEmpty)
            && amounts.allSatisfy { (100...100_000).contains(Market.minor($0) ?? 0) }
    }
    func payload() throws -> [String: Any] {
        guard valid else { throw APIError.service(422, nil) }
        let values: [[String: Any]] = Market.currencies.compactMap { currency in
            guard let value = Market.minor(prices[currency] ?? "") else { return nil }
            return ["currency": currency, "amount_minor": value]
        }
        return ["title": title.trimmedMarketText, "kind": kind, "description": description.trimmedMarketText,
                "delivery_days": deliveryDays, "published": published, "prices": values,
                "fields": try JSONSerialization.jsonObject(with: JSONEncoder().encode(fields))]
    }
}

struct RequestPackages: View {
    var body: some View {
        MemberList("/request-types") { _, rows, _ in
            Section {
                NavigationLink { PackageEditor(offer: nil) } label: { Label("Neues Paket", systemImage: "plus") }
                    .disabled(rows.count >= 20)
            } footer: {
                Text("Veröffentlichte Pakete sind auch auf deiner Creator-Seite buchbar. Wähle sie danach im Media-Kit aus.")
            }
            ForEach(rows, id: \.id) { row in
                if let offer = try? row.decode(RequestPackage.self) {
                    NavigationLink { PackageEditor(offer: offer) } label: {
                        MemberRow(title: offer.title, subtitle: Market.status(offer.status), detail: offer.prices.map(\.label).joined(separator: " · "))
                    }
                }
            }
        }.navigationTitle("Meine Pakete")
    }
}

private struct PackageEditor: View {
    let offer: RequestPackage?
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var draft: RequestPackageDraft
    @State private var busy = false
    @State private var key = UUID().uuidString

    init(offer: RequestPackage?) {
        self.offer = offer
        _draft = State(initialValue: RequestPackageDraft(offer))
    }
    var body: some View {
        Form {
            Section("Leistung") {
                TextField("Titel · bis 80 Zeichen", text: $draft.title)
                Picker("Format", selection: $draft.kind) {
                    Text("Video").tag("video")
                    Text("Feedback").tag("feedback")
                    Text("Gruss").tag("greeting")
                    Text("Sonstiges").tag("other")
                }
                MarketTextField(title: "Beschreibung", text: $draft.description, min: 0, max: 600)
                Stepper("Lieferzeit · " + Market.delivery(draft.deliveryDays), value: $draft.deliveryDays, in: 1...30)
            }
            Section {
                ForEach(Market.currencies, id: \.self) { currency in
                    HStack {
                        Text(currency)
                        TextField("Preis", text: Binding(get: { draft.prices[currency] ?? "" }, set: { draft.prices[currency] = $0 }))
                            .keyboardType(.decimalPad).multilineTextAlignment(.trailing).accessibilityLabel("Preis in " + currency)
                    }
                }
            } header: { Text("Preise") }
            footer: { Text("1 bis 1000 je Währung. Lass ungenutzte Währungen leer. Mindestens ein Preis ist zur Veröffentlichung nötig.") }
            Section("Fragen bei der Buchung") {
                ForEach($draft.fields) { $question in
                    VStack(alignment: .leading) {
                        TextField("Frage · bis 120 Zeichen", text: $question.label)
                        Picker("Antwort", selection: $question.type) {
                            Text("Kurz").tag("short")
                            Text("Lang").tag("long")
                            Text("Link").tag("link")
                        }
                        Toggle("Pflichtfeld", isOn: $question.required)
                    }
                }.onDelete { draft.fields.remove(atOffsets: $0) }
                Button("Frage hinzufügen", systemImage: "plus") { draft.fields.append(.init()) }
                    .disabled(draft.fields.count >= 8)
            }
            Section {
                Toggle("Paket veröffentlichen", isOn: $draft.published)
                ActionButton("Paket speichern", system: "checkmark",
                             confirm: draft.published || offer?.status == "published" ? "Buchbarkeit und Konditionen auf der Creator-Seite und im Media-Kit aktualisieren?" : nil) {
                    busy = true
                    defer { busy = false }
                    let path = "/request-types" + (offer.map { "/" + $0.id.segment } ?? "")
                    _ = try await session.api.record(path, offer == nil ? .post : .put, draft.payload(), key: key)
                    dismiss()
                }.disabled(!draft.valid)
                if let offer {
                    ActionButton("Paket entfernen", confirm: "Dieses Paket aus dem Verkauf nehmen? Bestehende Aufträge bleiben erhalten.", destructive: true) {
                        busy = true
                        defer { busy = false }
                        _ = try await session.api.record("/request-types/" + offer.id.segment, .delete)
                        dismiss()
                    }
                }
            }
        }
        .scrollDismissesKeyboard(.immediately)
        .disabled(busy).navigationTitle(offer == nil ? "Neues Paket" : "Paket bearbeiten")
        .navigationBarTitleDisplayMode(.inline)
        .onChange(of: draft) { key = UUID().uuidString }
    }
}
