import SwiftUI
import StripePaymentSheet

enum PaymentIssue: LocalizedError {
    case incomplete, unavailable, changed
    var errorDescription: String? {
        switch self {
        case .incomplete: "Die Zahlung wurde nicht abgeschlossen. Prüfe den Status in deinen Käufen."
        case .unavailable: "Die Zahlung ist zurzeit nicht möglich."
        case .changed: "Der Gesamtbetrag hat sich geändert. Bitte prüfe das Angebot erneut."
        }
    }
}

@MainActor enum StripeFlow {
    static let callback = "com.ovateo.members.payment://stripe-redirect"
    static func handle(_ url:URL) -> Bool {
        guard url.scheme == "com.ovateo.members.payment", url.host == "stripe-redirect" else { return false }
        return StripeAPI.handleURLCallback(with:url)
    }
    static func confirm(_ secret: String, delayed: Bool = false) async throws -> Bool {
        let key = MemberInfo.values["stripe"].string
        guard key.hasPrefix("pk_"), !secret.isEmpty,
              let window = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene })
                .first(where: { $0.activationState == .foregroundActive })?.keyWindow,
              var presenter = window.rootViewController else { throw PaymentIssue.unavailable }
        while let other = presenter.presentedViewController { presenter = other }
        var config = PaymentSheet.Configuration()
        config.merchantDisplayName = "Ovateo"
        config.returnURL = callback
        config.allowsDelayedPaymentMethods = delayed
        config.apiClient = STPAPIClient(publishableKey: key)
        let sheet = secret.hasPrefix("seti_") ? PaymentSheet(setupIntentClientSecret: secret, configuration: config)
            : PaymentSheet(paymentIntentClientSecret: secret, configuration: config)
        return try await withCheckedThrowingContinuation { callback in
            sheet.present(from: presenter) { [sheet] result in
                _ = sheet
                switch result {
                case .completed: callback.resume(returning: true)
                case .canceled: callback.resume(returning: false)
                case .failed: callback.resume(throwing: PaymentIssue.incomplete)
                }
            }
        }
    }
}

struct PaymentMethods: View {
    @Environment(Session.self) private var session
    @State private var currency = "CHF"
    @State private var method = "card"
    @State private var pending = false
    static func choices(_ currency: String) -> [String] {
        switch currency {
        case "CHF": ["card","twint"]
        case "EUR": ["card","sepa_debit"]
        default: ["card"]
        }
    }
    var body: some View {
        MemberList("/me/payment-methods") { _, items, reload in
            Section("Zahlungsarten") {
                Records(items, empty: "Keine Zahlungsart hinterlegt") { method in
                    let path = "/me/payment-methods/" + method.id.segment
                    MemberRow(title: method.paymentLabel, subtitle:method["currency"].string + (method["is_default"].bool ? " · Standard" : ""),
                              detail:method["exp_month"].exists ? "Gültig bis \(method["exp_month"].number)/\(method["exp_year"].number)" : "",
                              icon:"creditcard")
                    if !method["is_default"].bool {
                        ActionButton("Als Standard verwenden", confirm: "Als Standard für diese Währung festlegen?") {
                            _ = try await session.api.record(path, .patch, ["is_default": true]); await reload()
                        }
                    }
                    ActionButton("Entfernen", confirm: "Diese Zahlungsart entfernen?", destructive: true) {
                        _ = try await session.api.record(path, .delete); await reload()
                    }
                }
            }
            Section("Zahlungsart hinzufügen") {
                if MemberInfo.values["stripe"].string.hasPrefix("pk_test_") {
                    Label("Stripe-Testmodus",systemImage:"testtube.2").font(.footnote)
                }
                Picker("Währung", selection: $currency) {
                    ForEach(["CHF","EUR","USD"], id: \.self) { Text($0).tag($0) }
                }.pickerStyle(.segmented).onChange(of:currency) { _, new in
                    if !Self.choices(new).contains(method) { method = "card" }
                }
                Picker("Zahlungsart",selection:$method) {
                    ForEach(Self.choices(currency), id:\.self) { value in
                        Text(["card":"Karte","twint":"TWINT","sepa_debit":"SEPA-Lastschrift"][value] ?? value).tag(value)
                    }
                }
                let full = items.filter { $0["currency"].string == currency }.count >= 2
                if full { Text("Für diese Währung sind bereits zwei Zahlungsarten gespeichert.").font(.footnote) }
                if pending {
                    Text("Bestätigung ausstehend. Ziehe die Liste zum Aktualisieren nach unten.").font(.footnote)
                }
                ActionButton("Zahlungsart hinzufügen", system:"plus.circle") {
                    let type = method
                    guard Self.choices(currency).contains(type) else { throw APIError.rejected }
                    let response = try await session.api.record("/me/payment-methods", .post, ["currency":currency, "type":type])
                    if try await StripeFlow.confirm(response["client_secret"].string,delayed:type == "sepa_debit") {
                        let known = Set(items.map(\.id))
                        pending = true
                        for _ in 0..<5 {
                            let updated = try await session.api.record("/me/payment-methods")
                            if updated.items.contains(where: { !known.contains($0.id) }) { pending = false; break }
                            try await Task.sleep(for:.seconds(1))
                        }
                        await reload()
                    }
                }.disabled(full)
            }.onChange(of:items.map(\.id)) { _,_ in pending = false }
        }
    }
}

extension Record {
    var paymentLabel: String {
        (self["brand"].string.nonempty ?? self["type"].string.uppercased()) + (self["last4"].string.nonempty.map { " •••• " + $0 } ?? "")
    }
    var priceLabel: String {
        let suffix = ["month": " pro Monat", "year": " pro Jahr"][self["billing_interval"].string] ?? ""
        return money + suffix
    }
}

struct CheckoutLink: View {
    let creatorID: String
    let kind: String
    let item: Record
    let price: Record
    var extra: [String: Any] = [:]
    var invite: String?
    var body: some View {
        NavigationLink {
            CheckoutView(creatorID: creatorID, kind: kind, item: item, price: price, extra: extra, invite: invite)
        } label: {
            Label(price.priceLabel.nonempty ?? "Angebot prüfen", systemImage: "bag")
        }
    }
}

struct CheckoutView: View {
    let creatorID: String
    let kind: String
    let item: Record
    let price: Record
    var extra: [String: Any] = [:]
    var invite: String?
    var marketBooking: MarketBooking?
    @Environment(Session.self) private var session
    @State private var age = false
    @State private var consent = false
    @State private var accepted = false
    @State private var coupon = ""
    @State private var answer = [String: String]()
    @State private var start = ""
    @State private var topic = ""
    @State private var slots: [Record] = []
    @State private var quote: Record?
    @State private var key = UUID().uuidString
    @State private var status: Record?
    @State private var transaction: Record?
    @State private var method = ""
    @State private var amount = ""
    @State private var issue: String?
    @State private var busy = false
    var body: some View {
        List {
            if MemberInfo.values["stripe"].string.hasPrefix("pk_test_") {
                Label("Stripe-Testmodus", systemImage: "testtube.2").font(.footnote)
            }
            if let status {
                Section {
                    MemberRow(title: status.status, subtitle: item.name, icon: status["status"].string == "paid" ? "checkmark.circle" : "clock")
                    if let gift = status["gift_code"].string.nonempty, let url = Routes.url("/geschenk/" + gift.segment) {
                        ShareLink("Geschenk teilen", item: url)
                    }
                    if let path = status["target_path"].string.nonempty, let url = Routes.url(path), Routes.allowed(url) {
                        NavigationLink("Inhalt öffnen") { MemberDetail(url: url, title: item.name) }
                    }
                    if status["status"].string == "processing" {
                        ActionButton("Status prüfen") { try await refresh() }
                    }
                }
            } else if let quote {
                Section("Bestellübersicht") {
                    MemberRow(title: quote["item_label"].string, subtitle: price.priceLabel)
                    LabeledContent("Gesamtbetrag", value: quote["total"].money)
                    LabeledContent("Enthaltene Steuer", value: quote["tax"].money)
                    if quote["trial"].exists { Text("Probezeit · " + quote["trial"]["ends_at"].date) }
                    if !quote["saved_methods"].array.isEmpty {
                        Picker("Zahlung", selection: $method) {
                            Text("Neue Zahlungsart").tag("")
                            Records(quote["saved_methods"].array) { Text($0.paymentLabel).tag($0.id) }
                        }.disabled(transaction != nil)
                    }
                    Text(quote["legal_name"].string + "\n" + quote["legal_address"].string).font(.caption)
                }
                Section {
                    if !quote["buyer"]["age_confirmed"].bool { Toggle("Ich bin mindestens 16 Jahre alt.", isOn: $age) }
                    NavigationLink("Nutzungsbedingungen") { LegalView(name: "nutzungsbedingungen") }
                    NavigationLink("Datenschutzerklärung") { LegalView(name: "datenschutz") }
                    Toggle("Ich akzeptiere die Nutzungsbedingungen.", isOn: $accepted)
                    Toggle(waiver, isOn: $consent)
                    Button("Verbindlich bestellen · " + quote["total"].money) { submit() }
                        .disabled(!accepted || !consent || !(age || quote["buyer"]["age_confirmed"].bool))
                    if transaction == nil {
                        Button("Angaben ändern") { self.quote = nil; method = ""; accepted = false; consent = false }
                    }
                }
            } else {
                Section(item.name) {
                    Text(price.priceLabel)
                    if kind == "booking" {
                        Picker("Termin", selection: $start) {
                            Text("Bitte wählen").tag("")
                            Records(slots) { Text($0.date).tag($0.string) }
                        }
                        TextField("Thema", text: $topic, axis: .vertical)
                    }
                    if kind == "request" {
                        Records(item["fields"].array) { field in
                            let label = field["label"].string + (field["required"].bool ? " (Pflichtfeld)" : "")
                            TextField(label, text: Binding(get: { answer[field.id] ?? "" }, set: { answer[field.id] = $0 }), axis: .vertical)
                                .keyboardType(field["type"].string == "link" ? .URL : .default)
                                .accessibilityLabel(label)
                        }
                    }
                    if kind == "tip" || price["model"].string == "pay_what_you_want" {
                        TextField("Betrag in " + price["currency"].string, text: $amount).keyboardType(.decimalPad)
                    }
                    if marketBooking?.campaign == nil {
                        TextField("Gutscheincode", text: $coupon).textInputAutocapitalization(.characters).autocorrectionDisabled()
                    } else {
                        Text("Für die Zuordnung muss der Gesamtbetrag dem ausgewählten Paketpreis entsprechen.").font(.footnote)
                    }
                }
                ActionButton("Bestellung prüfen") {
                    let body = try payload()
                    let value = try await session.api.record("/checkout/quote", .post, body)
                    if marketBooking?.campaign != nil { try marketBooking?.checkTotal(value) }
                    quote = value
                    key = UUID().uuidString
                }.disabled((kind == "booking" && start.isEmpty) || missingAnswers)
            }
        }
        .disabled(busy).overlay { if busy { ProgressView().padding().background(.regularMaterial, in: Capsule()) } }
        .navigationTitle("Bestellung").problem($issue)
        .task {
            guard kind == "booking" else { return }
            do { slots = try await session.api.record("/booking-types/" + item.id.segment + "/slots")["slots"].array }
            catch { issue = error.localizedDescription }
        }
    }
    private var missingAnswers: Bool {
        kind == "request" && item["fields"].array.contains { field in
            !(answer[field.id] ?? "").marketLength(field["required"].bool ? 1 : 0, 1000)
        }
    }
    private var waiver: String {
        switch kind {
        case "booking", "group_session": "Ich buche diesen Termin verbindlich."
        case "request": "Die Arbeit soll sofort beginnen. Mir ist klar, dass ich mein Widerrufsrecht bei Lieferung verliere."
        case "paid_message", "question": "Sofort zustellen. Mir ist klar, dass ich mein Widerrufsrecht bei Erhalt der Antwort verliere."
        default: "Ich möchte sofort Zugang. Mir ist klar, dass ich mein Widerrufsrecht mit der Freischaltung verliere."
        }
    }
    private func payload() throws -> [String: Any] {
        var entry = extra
        entry["kind"] = kind
        if !["tip","paid_message"].contains(kind) { entry["id"] = item.id }
        if kind == "tier" { entry["price_id"] = price.id }
        if kind == "request" { entry["answers"] = answer }
        if kind == "booking" { entry["start"] = start; entry["topic"] = topic }
        if kind == "tip" || price["model"].string == "pay_what_you_want" {
            guard let decimal = Decimal(string: amount.replacingOccurrences(of: ",", with: ".")), decimal > 0, decimal < 1000000 else { throw APIError.service(422, nil) }
            entry["amount_minor"] = NSDecimalNumber(decimal: decimal * 100).intValue
        }
        var result: [String: Any] = ["creator_id": creatorID, "item": entry, "currency": price["currency"].string,
                                    "age_confirmed": age || quote?["buyer"]["age_confirmed"].bool == true, "withdrawal_waiver": consent]
        if !coupon.isEmpty { result["promo_code"] = coupon }
        if !method.isEmpty { result["payment_method_id"] = method }
        if let invite { result["invite_token"] = invite }
        return result
    }
    private func submit() {
        guard !busy else { return }
        busy = true
        Task {
            defer { busy = false }
            do {
                if transaction == nil {
                    let body = try payload()
                    try await marketBooking?.recheck(session.api, creator: creatorID)
                    let latest = try await session.api.record("/checkout/quote", .post, body)
                    if marketBooking?.campaign != nil { try marketBooking?.checkTotal(latest) }
                    guard latest["total"].money == quote?["total"].money else {
                        quote = latest; consent = false; accepted = false; throw PaymentIssue.changed
                    }
                    transaction = try await session.api.record("/checkout", .post, body, key: key)
                }
                guard let transaction else { throw PaymentIssue.unavailable }
                if transaction["requires_payment"].bool && !transaction["uses_saved_method"].bool {
                    guard transaction["total"].money == quote?["total"].money else { throw PaymentIssue.changed }
                    guard try await StripeFlow.confirm(transaction["client_secret"].string) else { return }
                }
                try await refresh()
            } catch { issue = error.localizedDescription }
        }
    }
    private func refresh() async throws {
        guard let token = transaction?["checkout_token"].string.nonempty else { throw PaymentIssue.incomplete }
        status = try await session.api.record("/checkout/" + token.segment)
    }
}
