import SwiftUI

struct TierDraft {
    let row: Record
    var name: String
    var summary: String
    var benefits: String
    var limit: String
    var trialDays: Int
    var trialText: String
    var giftable: Bool
    var image: String
    var placement: String
    var crop: CreatorImageCrop
    var live: Bool
    var prices: [String: String]
    static func slot(_ code: String, _ interval: String) -> String { code + "-" + interval }
    init(_ row: Record) {
        self.row = row
        name = row.name
        summary = row["description"].string
        benefits = row["benefits"].array.map(\.string).joined(separator: "\n")
        limit = row["member_limit"].exists ? String(row["member_limit"].number) : ""
        trialDays = row["trial_days"].number
        trialText = row["trial_text"].string
        giftable = row["giftable"].bool
        image = row["image"]["media_id"].string
        crop = CreatorImageCrop(row["image"]["crop"])
        placement = row["image_placement"].string.nonempty ?? "top"
        live = row["status"].string == "published"
        prices = [:]
        for price in row["prices"].array {
            prices[Self.slot(price["currency"].string, price["billing_interval"].string)] = Market.input(
                price["amount_minor"].number)
        }
    }
    var list: [String] {
        benefits.split(whereSeparator: \.isNewline).compactMap { String($0).trimmedMarketText.nonempty }
    }
    func data(currency: String) throws -> [String: Any] {
        guard name.marketLength(1, 40), summary.marketLength(0, 500), list.count <= 12,
            list.allSatisfy({ $0.marketLength(1, 80) })
        else {
            throw EditFailure(
                "Erlaubt sind 40 Zeichen für den Namen, 500 für die Beschreibung und 12 Vorteile mit je 80 Zeichen.")
        }
        guard (0...14).contains(trialDays), trialText.marketLength(0, 180) else {
            throw EditFailure("Die Probezeit dauert höchstens 14 Tage. Der Hinweis darf 180 Zeichen lang sein.")
        }
        var values: [String: Any] = [
            "name": name.trimmedMarketText, "benefits": list, "giftable": giftable,
            "status": live ? "published" : "draft", "image_placement": placement,
        ]
        values["description"] = summary.trimmedMarketText.nonempty as Any? ?? NSNull()
        values["member_limit"] = NSNull()
        if !limit.trimmedMarketText.isEmpty {
            guard let number = Int(limit.trimmedMarketText), (1...1_000_000).contains(number) else {
                throw EditFailure("Wähle zwischen 1 und 1 000 000 Plätzen oder lasse das Feld frei.")
            }
            values["member_limit"] = number
        }
        values["trial_days"] = trialDays == 0 ? NSNull() : trialDays as Any
        values["trial_text"] = trialDays == 0 ? NSNull() : (trialText.trimmedMarketText.nonempty as Any? ?? NSNull())
        if image != row["image"]["media_id"].string || crop != CreatorImageCrop(row["image"]["crop"]) {
            values["image_media_id"] = image.nonempty as Any? ?? NSNull()
            if !image.isEmpty { values["image_crop"] = crop.payload }
        }
        var amounts = [[String: Any]]()
        for code in Market.currencies {
            for period in ["month", "year"] {
                guard let raw = prices[Self.slot(code, period)]?.trimmedMarketText.nonempty else { continue }
                guard let cents = CreatorOptions.price(raw) else {
                    throw EditFailure("Gib einen Preis zwischen 1 und 1 000 mit höchstens zwei Nachkommastellen ein.")
                }
                amounts.append(["model": "fixed", "amount_minor": cents, "currency": code, "billing_interval": period])
            }
        }
        if live
            && (list.isEmpty
                || !amounts.contains(where: {
                    $0["currency"] as? String == currency && $0["billing_interval"] as? String == "month"
                }))
        {
            throw EditFailure(
                "Zum Veröffentlichen braucht die Stufe einen Vorteil und den Monatspreis in " + currency + ".")
        }
        if prices != TierDraft(row).prices { values["prices"] = amounts }
        return values
    }
}

struct TierEditor: View {
    @Environment(Session.self) private var session
    let currency: String
    let saved: () -> Void
    @State private var draft: TierDraft
    @State private var uploading = false
    @State private var page = 0
    init(row: Record, currency: String, saved: @escaping () -> Void) {
        self.currency = currency
        self.saved = saved
        _draft = State(initialValue: TierDraft(row))
    }
    var body: some View {
        OfferEditor(
            title: draft.row.exists ? "Stufe bearbeiten" : "Neue Stufe", enabled: !draft.name.trimmedMarketText.isEmpty,
            uploading: uploading, save: save
        ) {
            Picker("Bereich", selection: $page) {
                Text("Angebot").tag(0)
                Text("Preise & Probezeit").tag(1)
                Text("Kartenbild").tag(2)
                Text("Vorschau").tag(3)
            }.labelsHidden().pickerStyle(.segmented).disabled(uploading)
            switch page {
            case 0:
                Section {
                    TextField("Name", text: $draft.name)
                    TextField("Beschreibung", text: $draft.summary, axis: .vertical).lineLimit(2...8)
                    Text("Je ein Vorteil pro Zeile").foregroundStyle(.secondary)
                    TextEditor(text: $draft.benefits).frame(minHeight: 108).accessibilityLabel("Vorteile")
                    TextField("Maximale Mitglieder", text: $draft.limit, prompt: Text("Unbegrenzt"))
                    Toggle("Als Geschenk anbieten", isOn: $draft.giftable)
                    Toggle("Veröffentlicht", isOn: $draft.live)
                }
            case 1:
                Section("Preise") {
                    ForEach([currency] + Market.currencies.filter { $0 != currency }, id: \.self) { code in
                        HStack {
                            Text(code).fontWeight(.semibold).frame(width: 42)
                            price(code, "month", label: "Monat")
                            price(code, "year", label: "Jahr")
                        }
                    }
                    Text(
                        "Leere Felder entfernen die jeweilige Preisoption. Laufende Abos behalten ihren bisherigen Preis."
                    ).foregroundStyle(.secondary)
                }
                Section("Probezeit") {
                    Stepper("Probetage · \(draft.trialDays)", value: $draft.trialDays, in: 0...14)
                    if draft.trialDays > 0 {
                        TextField("Text zur Probezeit", text: $draft.trialText, axis: .vertical).lineLimit(1...4)
                    }
                }
            case 2:
                OfferCover(id: $draft.image, uploading: $uploading, route: "/tiers")
                    .onChange(of: draft.image) { _, _ in draft.crop = CreatorImageCrop() }
                if !draft.image.isEmpty {
                    Picker("Bildposition", selection: $draft.placement) {
                        Text("Oben").tag("top")
                        Text("Hintergrund").tag("background")
                    }
                    image
                    Slider(value: $draft.crop.zoom, in: 100...400, step: 1) { Text("Zoom") }
                    Slider(value: $draft.crop.x, in: 0...100) { Text("Horizontal") }
                    Slider(value: $draft.crop.y, in: 0...100) { Text("Vertikal") }
                    Button("Zurücksetzen") { draft.crop = CreatorImageCrop() }
                }
            default:
                Section {
                    VStack(alignment: .leading, spacing: 10) {
                        if !draft.image.isEmpty && draft.placement == "top" { image }
                        Text(draft.name).font(.title.bold())
                        Text(draft.summary)
                        ForEach(Array(draft.list.enumerated()), id: \.offset) { _, item in
                            Label(item, systemImage: "checkmark")
                        }
                        if let price = draft.prices[TierDraft.slot(currency, "month")] {
                            Text(currency + " " + price + " / Monat").font(.headline)
                        }
                        if draft.trialDays > 0 {
                            Text("Probetage · \(draft.trialDays)").font(.headline)
                            Text(draft.trialText)
                        }
                    }.padding().frame(maxWidth: .infinity, alignment: .leading).background {
                        if draft.placement == "background" && !draft.image.isEmpty { photo.opacity(0.22) }
                    }.clipShape(.rect(cornerRadius: 12))
                }
            }
        }
    }
    private func price(_ code: String, _ period: String, label: LocalizedStringKey) -> some View {
        let slot = TierDraft.slot(code, period)
        return TextField(label, text: Binding(get: { draft.prices[slot] ?? "" }, set: { draft.prices[slot] = $0 }))
            .textFieldStyle(.roundedBorder)
    }
    private var photo: some View {
        Picture(photo: Photo(crop: draft.crop.crop, url: "/v1/images/" + draft.image.segment + "/display", alt: nil))
    }
    private var image: some View { photo.frame(height: 185).clipShape(.rect(cornerRadius: 10)) }
    private func save() async throws {
        let row = draft.row
        _ = try await session.api.record(
            row.exists ? "/tiers/" + row.id.segment : "/tiers", row.exists ? .patch : .post,
            draft.data(currency: currency))
        saved()
    }
}
