import SwiftUI

enum Partnership: String, CaseIterable {
    case split = "splits"
    case bundle = "bundle-offers"
    case guest = "guest-posts"
    var name: String {
        switch self {
        case .split: "Umsatzanteile"
        case .bundle: "Pakete"
        case .guest: "Gastbeiträge"
        }
    }
    var path: String { "/me/" + rawValue }
    func acceptance(_ row: Record, selection: Set<String>) throws -> [String: Any]? {
        guard row["status"].string == "invited", !row.id.isEmpty else { throw APIError.rejected }
        switch self {
        case .split: return nil
        case .bundle:
            guard (1...20).contains(selection.count), let invited = row["invited_at"].string.nonempty else {
                throw APIError.rejected
            }
            return ["invited_at": invited, "product_ids": selection.sorted()]
        case .guest:
            guard selection.count == 1, let id = selection.first else { throw APIError.rejected }
            return ["post_id": id]
        }
    }
}

struct IncomingPartnerships: View {
    @State private var category = Partnership.split
    var body: some View {
        VStack(spacing: 0) {
            Picker("Einladungen", selection: $category) {
                ForEach(Partnership.allCases, id: \.self) { Text($0.name).tag($0) }
            }.pickerStyle(.segmented).frame(maxWidth: 510).padding()
            Divider()
            PartnershipList(kind: category).id(category)
        }.navigationTitle("Beteiligungen")
    }
}

private struct PartnershipList: View {
    let kind: Partnership
    var body: some View {
        MemberList(kind.path) { data, rows, reload in
            if kind == .split && !rows.isEmpty && !data["payout_ready"].bool {
                Label(
                    data["has_page"].bool
                        ? "Richte zuerst dein Auszahlungskonto ein." : "Für eine Zusage brauchst du eine Creator-Seite.",
                    systemImage: "info.circle")
            }
            Records(rows, empty: "Keine Einladungen in diesem Bereich") { row in
                PartnershipCard(kind: kind, row: row, enabled: kind != .split || data["payout_ready"].bool, changed: reload)
                    .id(row.id + row["invited_at"].string + row["status"].string)
            }
        }
    }
}

private struct PartnershipCard: View {
    let kind: Partnership
    let row: Record
    let enabled: Bool
    let changed: () async -> Void
    @Environment(Session.self) private var session
    @State private var selection = Set<String>()
    @State private var names = [String: String]()
    @State private var showItems = false
    private var invited: Bool { row["status"].string == "invited" }
    private var partner: String { row[kind == .bundle ? "seller" : "partner"].name }
    private var share: String {
        (Decimal(row["share_bps"].number) / 10000).formatted(
            .percent.precision(.fractionLength(0...2)).locale(Locale(identifier: "de_CH")))
    }
    private var endpoint: String { kind.path + "/" + row.id.segment }
    private var choiceName: String { kind == .guest ? "Beitrag auswählen" : "Produkte auswählen" }
    private var chosen: String { selection.sorted().compactMap { names[$0] }.joined(separator: ", ") }
    private var prices: String { row["prices"].array.map(\.priceLabel).joined(separator: " · ") }
    private var subject: String {
        switch kind {
        case .guest: row["topic"].string
        case .split: row["target"].name.nonempty ?? DeskText.label(row["scope"].string)
        case .bundle: row.name
        }
    }
    var body: some View {
        Section(partner) {
            MemberRow(
                title: subject,
                subtitle: invited ? "Eingeladen" : row["status"].string == "submitted" ? "Eingereicht" : row.status,
                detail: share + " Umsatzanteil", icon: "person.2")
            if row["changed"].bool {
                Label("Die Konditionen wurden geändert. Bitte erneut prüfen.", systemImage: "exclamationmark.triangle")
            }
            if let role = row["role"].string.nonempty { LabeledContent("Rolle", value: role) }
            if let text = row.text("note", "description").nonempty { Text(text).textSelection(.enabled) }
            if !row["kinds"].array.isEmpty {
                LabeledContent(
                    "Gilt für", value: row["kinds"].array.map { DeskText.label($0.string) }.joined(separator: ", "))
            }
            if row["expires_at"].exists { LabeledContent("Gültig bis", value: row["expires_at"].date) }
            if !prices.isEmpty { LabeledContent("Verkaufspreise", value: prices) }
            Records(row["others"].array) { other in LabeledContent(other.name, value: other["creator_name"].string) }
            if row["post"].exists { LabeledContent("Beitrag", value: row["post"].name) }
            if invited {
                if kind != .split {
                    Button(choiceName, systemImage: "plus.circle") { showItems = true }.sheet(isPresented: $showItems) {
                        PartnershipSelection(kind: kind, selection: $selection, names: $names)
                    }
                    if !chosen.isEmpty { Text(chosen).foregroundStyle(.secondary) }
                    if kind == .guest {
                        Text(
                            "Beim Einreichen wird der Beitrag für \(partner) kopiert. Bis zur Veröffentlichung kannst du ihn zurückziehen."
                        ).font(.callout)
                    }
                }
                ActionButton(
                    kind == .guest ? "Einreichen" : "Annehmen",
                    confirm: [partner, subject, chosen, prices, share + " Umsatzanteil"].filter { !$0.isEmpty }.joined(
                        separator: " · ") + " – zusagen?"
                ) {
                    let body = try kind.acceptance(row, selection: selection)
                    _ = try await session.api.record(endpoint + (kind == .guest ? "/submit" : "/accept"), .post, body)
                    await changed()
                }.disabled(!enabled || (kind != .split && selection.isEmpty))
            }
            if invited || ["active", "submitted"].contains(row["status"].string) {
                let verb = invited ? "Einladung ablehnen" : kind == .guest ? "Beitrag zurückziehen" : "Beteiligung beenden"
                ActionButton(verb, confirm: verb + " – " + partner + "?", destructive: true) {
                    _ = try await session.api.record(endpoint, .delete)
                    await changed()
                }
            }
        }
    }
}

private struct PartnershipSelection: View {
    let kind: Partnership
    @Binding var selection: Set<String>
    @Binding var names: [String: String]
    @Environment(\.dismiss) private var dismiss
    @State private var draft = Set<String>()
    @State private var titles = [String: String]()
    @State private var status = "draft"
    var body: some View {
        VStack {
            if kind == .guest {
                Picker("Eigene Beiträge", selection: $status) {
                    Text("Entwürfe").tag("draft")
                    Text("Veröffentlicht").tag("published")
                    Text("Geplant").tag("scheduled")
                }.pickerStyle(.segmented)
            } else {
                Text("Veröffentlichte digitale Produkte").font(.headline)
            }
            MemberList(kind == .guest ? "/posts?status=" + status : "/products") { _, rows, _ in
                let matches = rows.filter {
                    kind == .guest
                        || ($0["status"].string == "published" && !["physical", "custom"].contains($0["kind"].string))
                }
                Records(matches, empty: "Keine passenden Inhalte auf dieser Seite") { item in
                    SelectionToggle(id: item.id, title: item.name, selection: $draft, multiple: kind == .bundle)
                        .onAppear { titles[item.id] = item.name }
                        .disabled(draft.count >= 20 && !draft.contains(item.id))
                }
            }
            HStack {
                Button("Abbrechen") { dismiss() }.keyboardShortcut(.cancelAction)
                Spacer()
                Button("Übernehmen (\(draft.count))") {
                    selection = draft
                    names = titles
                    dismiss()
                }
                .keyboardShortcut(.defaultAction).disabled(draft.isEmpty)
            }
        }.padding().frame(width: 500, height: 490).onAppear {
            draft = selection
            titles = names
        }
    }
}

struct PriceSuggestions: View {
    let field: StudioField
    let amount: StudioField
    let currency: StudioField
    @Environment(Session.self) private var session
    @State private var response = Record()
    var body: some View {
        if let minor = CreatorOptions.price(amount.text), !currency.text.isEmpty, let parent = field.parent,
            parent.type == "array"
        {
            ActionButton("Preise in anderen Währungen berechnen", system: "arrow.triangle.2.circlepath") {
                response = try await session.api.record(
                    "/price-suggestions", .post, ["amount": ["currency": currency.text, "amount_minor": minor]])
            }
            if response.exists {
                Text("EZB-Kurs vom " + response["rate_date"].string).font(.caption)
                Records(response["suggestions"].array) { option in
                    let interval = field.child("billing_interval")?.text
                    Button(option.money + " hinzufügen", systemImage: "plus") {
                        parent.append()
                        guard let added = parent.children.last else { return }
                        for (name, value) in [
                            "currency": option["currency"].string,
                            "amount_minor": NSDecimalNumber(decimal: Decimal(option["amount_minor"].number) / 100)
                                .stringValue, "billing_interval": interval ?? "",
                        ] {
                            if let part = added.child(name), !value.isEmpty {
                                part.text = value
                                part.edited = true
                                part.enabled = true
                            }
                        }
                    }.disabled(
                        parent.children.contains {
                            $0.child("currency")?.text == option["currency"].string
                                && $0.child("billing_interval")?.text == interval
                        }
                            || (parent.schema["maxItems"].exists
                                && parent.children.count >= parent.schema["maxItems"].number)
                    )
                }
            }
        }
    }
}

struct MacCancellation: View {
    let item: Record
    let path: String
    let changed: () async -> Void
    @Environment(Session.self) private var session
    @State private var reason = "not_using"
    @State private var comment = ""
    @State private var offer = Record()
    @State private var preview = Record()
    @State private var tierName = ""
    @State private var requestKey = UUID().uuidString
    @State private var price = ""
    private var feedback: [String: String] {
        guard let id = offer["feedback_id"].string.nonempty else { return [:] }
        return ["feedback_id": id]
    }
    private var description: String {
        switch offer["kind"].string {
        case "pause": return "Einen Monat pausieren. Die nächste Abbuchung verschiebt sich entsprechend."
        case "discount":
            let percent = StudioField.render(offer["percent_off"])
            return
                "\(percent) % Rabatt ab der nächsten Abbuchung für \(offer["duration_months"].number) Monat(e). Anschliessend gilt wieder \(item["price"].priceLabel)."
        default: return ""
        }
    }
    var body: some View {
        DisclosureGroup("Freiwilliges Feedback und Alternativen") {
            if !offer.exists {
                Picker("Grund", selection: $reason) {
                    Text("Zu teuer").tag("too_expensive")
                    Text("Zu wenig Inhalte").tag("not_enough_content")
                    Text("Nutze ich kaum").tag("not_using")
                    Text("Brauche eine Pause").tag("temporary")
                    Text("Technische Probleme").tag("technical")
                    Text("Sonstiges").tag("other")
                }
                TextField("Kommentar (optional)", text: $comment, axis: .vertical).lineLimit(2...6)
                ActionButton("Feedback senden und Angebote prüfen") {
                    offer = try await session.api.record(
                        path + "/cancel-reason", .post, ["reason": reason, "comment": comment])
                }.disabled(comment.count > 1000)
            } else {
                Label("Feedback gesendet", systemImage: "checkmark.circle")
                if !description.isEmpty {
                    Text(description)
                    if offer["kind"].string == "discount" {
                        let reduced = MembershipOptions(item: Record(item.object.merging(["discount": offer.raw]) { _, new in new }))
                        if let amount = reduced.discounted {
                            LabeledContent("Nächste Abbuchung", value: amount.money)
                        }
                    }
                    ActionButton("Angebot annehmen", confirm: description + " Kostenpflichtige Mitgliedschaft behalten?") {
                        _ = try await session.api.record(path + "/accept-offer", .post, feedback)
                        offer = Record()
                        await changed()
                    }
                } else if offer["price_id"].exists {
                    ActionButton("Tarif und Preis prüfen") {
                        let store = try await session.api.record("/creators/" + item["creator"]["handle"].string.segment)
                        guard let tier = store["tiers"].array.first(where: { $0.id == offer["tier_id"].string }),
                            let chosen = tier["prices"].array.first(where: { $0.id == offer["price_id"].string })
                        else {
                            throw EditFailure("Dieser Tarif ist nicht mehr verfügbar.")
                        }
                        preview = try await MacMembershipChange(api: session.api, path: path, choice: tariff).preview()
                        requestKey = UUID().uuidString
                        tierName = tier.name
                        price = chosen.priceLabel
                    }
                    if preview.exists {
                        LabeledContent(tierName, value: price)
                        LabeledContent("Jetzt fällig", value: preview["due_now"].money)
                        LabeledContent("Beginn", value: preview["effective_at"].date)
                        ActionButton(
                            "Kostenpflichtig wechseln",
                            confirm: "Zu \(tierName) für \(price) wechseln? Jetzt fällig sind \(preview["due_now"].money)."
                        ) {
                            // Use the exact price ID the member previewed, even if the next recommendation changes.
                            try await MacMembershipChange(api: session.api, path: path, choice: tariff)
                                .confirm(preview, key: requestKey)
                            preview = Record()
                            offer = Record()
                            await changed()
                        }
                    }
                } else {
                    Text("Aktuell gibt es kein weiteres Angebot.").foregroundStyle(.secondary)
                }
            }
        }
        ActionButton(
            "Mitgliedschaft kündigen", confirm: "Mitgliedschaft bei \(item["creator"].name) kündigen?", destructive: true
        ) {
            _ = try await session.api.record(path + "/cancel", .post, feedback)
            await changed()
        }
    }
    private var tariff: [String: String] { ["tier_id": offer["tier_id"].string, "price_id": offer["price_id"].string] }
}
