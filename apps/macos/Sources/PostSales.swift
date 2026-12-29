import SwiftUI

struct PostSalesEditor: View {
    @Bindable var draft: Publication
    @Environment(Session.self) private var session
    @State private var name = ""
    @State private var notice = ""
    var body: some View {
        Form {
            if !draft.templates.isEmpty {
                Section("Preisvorlagen") {
                    Menu("Vorlage anwenden") {
                        ForEach(draft.templates, id: \.id) { row in
                            Button(row.name) {
                                draft.sale = PublicationAccess(row)
                                notice = row.name
                            }
                        }
                    }
                    if !notice.isEmpty { Text(notice).foregroundStyle(.secondary) }
                }
            }
            Section {
                ForEach($draft.sale.gates) { $gate in
                    let gateID = gate.id
                    GateChoice(gate: $gate, tiers: draft.tiers, removable: draft.sale.gates.count > 1) {
                        draft.sale.gates.removeAll { $0.id == gateID }
                    }
                }
                Button("Weiteren Zugang hinzufügen", systemImage: "plus") {
                    draft.sale.gates.append(PostGate(kind: draft.sale.purchase ? "tier" : "purchase"))
                }.disabled(draft.sale.gates.count >= 50)
            } header: {
                Text("Zugang")
            } footer: {
                Text("Jeder der ausgewählten Zugänge genügt. Mindestens ein Zugang muss sofort gelten.")
            }
            if draft.sale.purchase {
                OfferPrices(prices: $draft.sale.prices, currency: draft.currency, required: true)
            }
            if !draft.sale.open {
                Section("Ohne Zugang") {
                    Picker("Darstellung", selection: $draft.sale.visibility) {
                        Text("Milchglas").tag("blurred")
                        Text("Nur Titel").tag("title_only")
                        Text("Ausblenden").tag("hidden")
                    }
                    TextField("Hinweis zum Freischalten", text: $draft.lockMessage, axis: .vertical).lineLimit(1...4)
                }
            }
            if let field = draft.sale.rules { Section { StudioControl(field: field).id(field.id) } }
            Section {
                TextField("Vorlagenname", text: $name)
                HStack {
                    ActionButton("Als Vorlage sichern") {
                        var fields = try draft.sale.request(template: true)
                        fields["name"] = name.trimmedMarketText
                        _ = try await session.api.record("/pricing-templates", .post, fields)
                        name = ""
                        draft.templates = try await session.api.publicationRows("/pricing-templates")
                        notice = "Vorlage gesichert"
                    }.disabled(!name.marketLength(1, 60))
                    if session.member?.team == nil {
                        ActionButton(
                            "Als Standard verwenden",
                            confirm: "Diese Zugangs- und Preisregeln für neue Beiträge übernehmen?"
                        ) {
                            let fields = try draft.sale.request(template: true)
                            _ = try await session.api.record("/creators/me", .patch, ["post_defaults": fields])
                            notice = "Standard gespeichert"
                        }
                    }
                }
                if !notice.isEmpty { Text(notice).foregroundStyle(.secondary) }
            } header: {
                Text("Wiederverwenden")
            } footer: {
                Text("Vorlagen und Vorgaben enthalten nur sofort verfügbare Zugänge und keine festen Angebotsdaten.")
            }
        }
    }
}

struct OfferPrices: View {
    @Binding var prices: [PostPrice]
    var currency: String
    var required = false
    var body: some View {
        Section("Einzelkauf") {
            ForEach($prices) { $price in
                let priceID = price.id
                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        Picker("Währung", selection: $price.currency) {
                            ForEach(Market.currencies, id: \.self) { Text($0).tag($0) }
                        }.fixedSize()
                        Picker("Preismodell", selection: $price.flexible) {
                            Text("Festpreis").tag(false)
                            Text("Freier Betrag").tag(true)
                        }.labelsHidden()
                        Button("Entfernen", systemImage: "minus.circle", role: .destructive) {
                            prices.removeAll { $0.id == priceID }
                        }.labelStyle(.iconOnly)
                    }
                    TextField(price.flexible ? "Mindestpreis" : "Preis", text: $price.amount)
                    if price.flexible { TextField("Preisvorschlag", text: $price.suggestion) }
                }.padding(.vertical, 4)
            }
            Button("Preis hinzufügen", systemImage: "plus") { addPrice() }.disabled(
                prices.count >= 3)
        }.onAppear { if required && prices.isEmpty { addPrice() } }
    }
    private func addPrice() {
        if let next = ([currency] + Market.currencies).first(where: { code in
            !prices.contains(where: { $0.currency == code })
        }) {
            prices.append(PostPrice(currency: next))
        }
    }
}

private struct GateChoice: View {
    @Binding var gate: PostGate
    let tiers: [Record]
    let removable: Bool
    let remove: () -> Void
    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            HStack {
                Picker("Zugang", selection: $gate.kind) {
                    Text("Öffentlich").tag("public")
                    Text("Follower").tag("follower")
                    Text("Mitgliedsstufe").tag("tier")
                    Text("Einzelkauf").tag("purchase")
                }.labelsHidden()
                    .onChange(of: gate.kind) { _, kind in
                        if kind == "tier" && gate.tier.isEmpty { gate.tier = tiers.first?.id ?? "" }
                        if kind == "purchase" { gate.available = nil }
                    }
                if gate.kind == "tier" {
                    Picker("Stufe", selection: $gate.tier) {
                        Text("Stufe wählen").tag("")
                        if !gate.tier.isEmpty && !tiers.contains(where: { $0.id == gate.tier }) {
                            Text("Bisherige Stufe").tag(gate.tier)
                        }
                        ForEach(tiers, id: \.id) { tier in Text(tier.name).tag(tier.id) }
                    }.labelsHidden()
                }
                if removable {
                    Button("Entfernen", systemImage: "minus.circle", role: .destructive, action: remove).labelStyle(
                        .iconOnly)
                }
            }
            if gate.kind != "purchase" {
                HStack {
                    Toggle(
                        "Später freigeben",
                        isOn: Binding(
                            get: { gate.available != nil },
                            set: { gate.available = $0 ? Date.now.addingTimeInterval(86400) : nil }))
                    if let date = Binding($gate.available) { DatePicker("Ab", selection: date) }
                }
            }
        }.padding(.vertical, 6)
    }
}

struct PostAudiencePreview: View {
    let draft: Publication
    @State private var audience = "visitor"
    private var readable: Bool {
        draft.sale.gates.contains { $0.includes(audience, now: draft.schedule ? draft.date : .now) }
    }
    private var settings: Record {
        if let field = draft.preview, field.enabled, let value = try? field.value() { return Record(value) }
        return draft.creator["preview_defaults"]
    }
    private var teaserCount: Int {
        guard !readable && draft.sale.visibility == "blurred" && draft.blocks.allSatisfy(\.locked) else { return 0 }
        return min(2000, max(0, settings["teaser_length"].number))
    }
    var body: some View {
        VStack(spacing: 0) {
            Picker("Ansehen als", selection: $audience) {
                Text("Gast").tag("visitor")
                Text("Follower").tag("follower")
                ForEach(draft.tiers.filter { $0["status"].string == "published" }, id: \.id) { tier in
                    Text(tier.name).tag(tier.id)
                }
            }.fixedSize().padding(12)
            Divider()
            if !readable && draft.sale.visibility == "hidden" {
                ContentUnavailableView("Für diese Zielgruppe ausgeblendet", systemImage: "eye.slash")
            } else {
                ScrollView {
                    VStack(alignment: .leading, spacing: 16) {
                        if readable || draft.sale.visibility == "title_only" || !settings["show"].exists
                            || settings["show"].array.contains(where: { $0.string == "title" })
                        {
                            Text(draft.title.nonempty ?? "Ohne Titel").font(.title.bold())
                        }
                        if readable || draft.sale.visibility != "title_only" {
                            ForEach(draft.files) { file in
                                if !readable && file.locked {
                                    Label(
                                        file.details && file.kind == "file" ? file.name : "Geschütztes Medium",
                                        systemImage: "lock.fill"
                                    ).foregroundStyle(.secondary)
                                } else if file.kind == "image" {
                                    StudioPreview(path: "/v1/images/" + file.id.segment + "/display")
                                } else {
                                    Label(file.title.nonempty ?? file.name, systemImage: "paperclip")
                                }
                            }
                            if teaserCount > 0 {
                                let plain = draft.blocks.map(\.text).joined(separator: "\n")
                                Text(String(decoding: plain.utf16.prefix(teaserCount), as: UTF16.self))
                            }
                            ForEach(draft.blocks) { block in
                                if readable || !block.locked {
                                    StyledBlock(kind: block.kind, content: block.content)
                                } else {
                                    VStack(alignment: .leading, spacing: 5) {
                                        ForEach(0..<min(12, 1 + block.text.utf16.count / 64), id: \.self) { _ in
                                            Capsule().fill(.quaternary).frame(height: 11)
                                        }
                                    }.blur(radius: ["light": 1.0, "strong": 4.0][settings["blur"].string] ?? 2)
                                        .accessibilityLabel("Geschützter Text")
                                }
                            }
                        }
                        if readable {
                            if !draft.link.isEmpty { Label(draft.link, systemImage: "link") }
                            if let poll = draft.poll {
                                Text(poll.question).font(.headline)
                                ForEach(poll.choices.indices, id: \.self) { index in
                                    Label(poll.choices[index], systemImage: poll.multiple ? "square" : "circle")
                                }
                            }
                        } else {
                            Label(draft.lockMessage.nonempty ?? "Zum Freischalten anmelden", systemImage: "lock").font(
                                .headline)
                            if draft.sale.purchase {
                                ForEach(draft.sale.prices) { price in
                                    if let value = try? price.data() { Text(Record(value).money) }
                                }
                            }
                        }
                    }.frame(maxWidth: 680, alignment: .leading).padding(24).frame(maxWidth: .infinity)
                }
            }
        }
    }
}
