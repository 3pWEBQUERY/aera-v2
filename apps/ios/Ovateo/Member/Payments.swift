import SwiftUI
#if os(iOS)
import StripePaymentSheet
#endif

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

#if os(iOS)
@MainActor enum StripeFlow {
    static let callback = "com.ovateo.members.payment://stripe-redirect"
    static let returned = Notification.Name("OvateoCheckoutReturned")
    static func handle(_ url:URL) -> Bool {
        // Der Rücksprung löst nur eine Statusabfrage aus. Der Server prüft den Zahlungseingang.
        if url.absoluteString == "com.ovateo.members.payment://checkout/return" {
            NotificationCenter.default.post(name: returned, object: nil)
            return true
        }
        guard url.scheme == "com.ovateo.members.payment", url.host == "stripe-redirect" else { return false }
        return StripeAPI.handleURLCallback(with:url)
    }
    static func sameMoney(_ left: Record, _ right: Record) -> Bool {
        guard let amount = left["amount_minor"].raw as? Int, amount >= 0,
              let other = right["amount_minor"].raw as? Int,
              ["CHF", "EUR", "USD"].contains(left["currency"].string) else { return false }
        return amount == other && left["currency"].string == right["currency"].string
    }
    static func sameQuote(_ reviewed: Record, _ latest: Record) -> Bool {
        guard sameMoney(reviewed["total"], latest["total"]),
              reviewed["trial"].exists == latest["trial"].exists else { return false }
        return !reviewed["trial"].exists || (
            reviewed["trial"]["days"].number == latest["trial"]["days"].number &&
            sameMoney(reviewed["trial"]["then"], latest["trial"]["then"])
        )
    }
    static func hostedInfo(_ quote: Record) throws -> [String: Any] {
        let total = quote["total"]
        guard quote["desktop_checkout"].bool, let amount = total["amount_minor"].raw as? Int, amount >= 0,
              ["CHF", "EUR", "USD"].contains(total["currency"].string) else { throw PaymentIssue.unavailable }
        return ["platform": "ios", "currency": total["currency"].string, "amount_minor": amount]
    }
    static func checkoutURL(_ order: Record, reviewed: Record) throws -> URL {
        guard sameMoney(order["total"], reviewed["total"]) else { throw PaymentIssue.changed }
        guard order["requires_payment"].bool, !order["uses_saved_method"].bool,
              !order["client_secret"].exists, !order["checkout_token"].string.isEmpty,
              let target = URLComponents(string: order["checkout_url"].string),
              target.scheme == "https", target.host == "checkout.stripe.com", target.port == nil,
              target.user == nil, target.password == nil,
              target.percentEncodedPath.range(of: #"^/c/pay/cs_[A-Za-z0-9_]+$"#, options: .regularExpression) != nil,
              let url = target.url else { throw PaymentIssue.unavailable }
        return url
    }
    static func open(_ order: Record, reviewed: Record) async throws {
        let url = try checkoutURL(order, reviewed: reviewed)
        guard await UIApplication.shared.open(url, options: [:]) else { throw PaymentIssue.unavailable }
    }
    static func confirmSetup(_ secret: String, delayed: Bool = false) async throws -> Bool {
        let key = MemberInfo.values["stripe"].string
        guard key.hasPrefix("pk_"), secret.hasPrefix("seti_"),
              let window = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene })
                .first(where: { $0.activationState == .foregroundActive })?.keyWindow,
              var presenter = window.rootViewController else { throw PaymentIssue.unavailable }
        while let other = presenter.presentedViewController { presenter = other }
        var config = PaymentSheet.Configuration()
        config.merchantDisplayName = "Ovateo"
        config.returnURL = callback
        config.allowsDelayedPaymentMethods = delayed
        config.apiClient = STPAPIClient(publishableKey: key)
        let sheet = PaymentSheet(setupIntentClientSecret: secret, configuration: config)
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

#endif

struct PaymentMethods: View {
    @Environment(Session.self) private var session
    @State private var currency = "CHF"
    @State private var method = "card"
    @State private var pending = false
    #if os(macOS)
    @State private var knownMethods = Set<String>()
    @State private var pendingCurrency = ""
    @State private var checkRevision = 0
    @State private var late = false
    init(initialCurrency: String? = nil) {
        let selected = initialCurrency?.uppercased() ?? ""
        _currency = State(initialValue: ["CHF", "EUR", "USD"].contains(selected) ? selected : "CHF")
    }
    #endif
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
                    #if os(macOS)
                    let expired = MacSavedMethod(data: method).expired()
                    if expired { Label("Abgelaufen", systemImage: "exclamationmark.triangle").foregroundStyle(.orange) }
                    #else
                    let expired = false
                    #endif
                    MemberRow(title: method.paymentLabel, subtitle:method["currency"].string + (method["is_default"].bool && !expired ? " · Standard" : ""),
                              detail:method["exp_month"].exists ? "Gültig bis \(method["exp_month"].number)/\(method["exp_year"].number)" : "",
                              icon:"creditcard")
                    if !method["is_default"].bool && !expired {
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
                #if os(macOS)
                if MemberInfo.values["stripe"].string.hasPrefix("pk_test_") {
                    Label("Stripe-Testmodus · Eingabe im Standardbrowser", systemImage: "testtube.2").font(.footnote)
                }
                #else
                if MemberInfo.values["stripe"].string.hasPrefix("pk_test_") {
                    Label("Stripe-Testmodus",systemImage:"testtube.2").font(.footnote)
                }
                #endif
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
                #if os(macOS)
                if pending {
                    if late { Text("Die Bestätigung steht noch aus. Prüfe den Status später erneut.") }
                    else { Text("Bestätigung ausstehend. Nach der Rückkehr wird die Liste aktualisiert.").foregroundStyle(.secondary) }
                    Button("Status prüfen") { checkRevision += 1 }
                }
                ActionButton("Bei Stripe hinzufügen", system: "arrow.up.forward.app",
                             confirm: "Deine Zahlungsdaten gibst du im Standardbrowser bei Stripe ein. Offene Rechnungen können dabei erneut belastet werden.") {
                    let selectedCurrency = currency
                    guard Self.choices(selectedCurrency).contains(method) else { throw APIError.rejected }
                    let value = try await session.api.record("/me/payment-methods", .post, ["currency":selectedCurrency, "type":method, "desktop": true])
                    try MacCheckout.open(value)
                    knownMethods = Set(items.map(\.id))
                    pendingCurrency = selectedCurrency
                    pending = true
                    late = false
                }.disabled(full)
                #else
                if pending {
                    Text("Bestätigung ausstehend. Ziehe die Liste zum Aktualisieren nach unten.").font(.footnote)
                }
                ActionButton("Zahlungsart hinzufügen", system:"plus.circle") {
                    let type = method
                    guard Self.choices(currency).contains(type) else { throw APIError.rejected }
                    let response = try await session.api.record("/me/payment-methods", .post, ["currency":currency, "type":type])
                    if try await StripeFlow.confirmSetup(response["client_secret"].string,delayed:type == "sepa_debit") {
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
                #endif
            }
            #if os(macOS)
            .onChange(of: items.map(\.id)) {
                if pending && items.contains(where: { $0["currency"].string == pendingCurrency && !knownMethods.contains($0.id) }) {
                    pending = false
                }
            }
            .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in
                if pending { checkRevision += 1 }
            }
            .onReceive(NotificationCenter.default.publisher(for: MacCheckout.returned)) { _ in
                if pending { checkRevision += 1 }
            }
            .task(id: checkRevision) {
                guard pending else { return }
                late = false
                for _ in 0..<20 {
                    guard pending && !Task.isCancelled else { return }
                    await reload()
                    do { try await Task.sleep(for: .seconds(1)) } catch { return }
                }
                late = pending
            }
            #else
            .onChange(of:items.map(\.id)) { _,_ in pending = false }
            #endif
        }
    }
}

extension Record {
    var paymentLabel: String {
        #if os(macOS)
        MacSavedMethod(data: self).label
        #else
        (self["brand"].string.nonempty ?? self["type"].string.uppercased()) + (self["last4"].string.nonempty.map { " •••• " + $0 } ?? "")
        #endif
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
    @State private var delayed = false
    @State private var statusRevision = 0
    #if os(macOS)
    @Environment(\.purchaseOrigin) private var origin
    @Environment(\.publicSource) private var publicSource
    @Environment(MacNavigation.self) private var navigation
    @State private var buyer = MacAppointmentBuyer()
    @State private var didLoadCode = false
    @State private var alternative: Record?
    @State private var serverPrices: [Record] = []
    private var chosenPrice: Record { alternative ?? price }
    private var choices: MacPriceSelection {
        MacPriceSelection(kind: kind, price: chosenPrice, available: serverPrices.isEmpty ? item["prices"].array : serverPrices)
    }
    private var orderProcess: MacOrderProcess {
        MacOrderProcess(api: session.api, guest: anonymous ? guest : nil, booking: marketBooking)
    }
    private func choosePrice(_ new: Record) {
        alternative = new
        if kind != "tip" {
            amount = Market.input(max(new["amount_minor"].number, new["suggested_minor"].number))
        }
        if !promoAllowed { coupon = "" }
    }
    @State private var guest = GuestPurchase()
    @State private var guestMail = ""
    @State private var purchaseNote = PurchaseNote()
    private var amountNeeded: Bool { kind == "tip" || chosenPrice["model"].string == "pay_what_you_want" }
    private var minimum: Int { kind == "tip" ? 100 : max(100, chosenPrice["amount_minor"].number) }
    private var validAmount: Bool { !amountNeeded || MacCheckout.amount(amount, minimum: minimum) != nil }
    private var promoAllowed: Bool {
        MacPriceSelection.priced.contains(kind) && !amountNeeded && marketBooking == nil
    }
    private var redeemAsGuest: Bool { anonymous && quote?["gift_code_id"].exists == true }
    private var anonymous: Bool { session.member == nil }
    private var loginRequired: Bool { anonymous && (!GuestPurchase.allowed(kind) || marketBooking != nil) }
    private var guestCheckout: some View {
        Section {
            if !loginRequired {
                TextField("E-Mail für die Lieferung", text: $guestMail).textContentType(.emailAddress).privacySensitive()
                Text("Du erhältst den Zugang per E-Mail. Für eine neue Adresse erstellt Ovateo beim Kauf ein Gastkonto.")
                    .font(.caption).foregroundStyle(.secondary)
            } else {
                Text("Für dieses Angebot benötigst du ein Konto.")
            }
            Button("Mit meinem Konto anmelden") {
                navigation.afterLogin = MacPriceSelection.resume(publicSource, promo: coupon)
                session.signInPage = .email
            }
        } header: { Text(LocalizedStringKey(loginRequired ? "Konto" : "Als Gast bestellen")) }
    }
    #else
    private var chosenPrice: Record { price }
    #endif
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
                    let stateIcon = ["paid": "checkmark.circle", "failed": "xmark.circle", "expired": "clock.badge.exclamationmark"]
                    MemberRow(title: status.status, subtitle: item.name, icon: stateIcon[status["status"].string] ?? "clock")
                    if let gift = status["gift_code"].string.nonempty, let url = Routes.url("/geschenk/" + gift.segment) {
                        ShareLink("Geschenk teilen", item: url)
                        #if os(macOS)
                        Text(url.absoluteString).textSelection(.enabled).privacySensitive()
                        #endif
                    }
                    if status["failure_code"].string == "canceled" {
                        Label("Die Zahlung wurde abgebrochen.", systemImage: "xmark.circle")
                    }
                    if ["failed", "expired"].contains(status["status"].string) {
                        Button("Erneut versuchen") {
                            self.status = nil
                            transaction = nil
                            quote = nil
                            method = ""
                            consent = false
                            accepted = false
                            key = UUID().uuidString
                        }
                    }
                    #if os(macOS)
                    if status["status"].string == "paid", status["has_access"].bool,
                       let campaign = marketBooking?.campaign, let thread = marketBooking?.thread {
                        NavigationLink("Auftrag der Bewerbung zuordnen") {
                            ProposalView(id: campaign, thread: thread)
                        }
                    }
                    if anonymous && status["status"].string == "paid" {
                        if status["has_access"].bool {
                            ActionButton("Gastzugang auf diesem Mac öffnen") {
                                if let target = Routes.url(status["target_path"].string), Routes.allowed(target) {
                                    navigation.afterLogin = target.absoluteString
                                }
                                try await guest.activate(session, status: status)
                            }
                        } else { Text("Öffne die E-Mail von Ovateo oder melde dich mit der beim Kauf verwendeten Adresse an.") }
                    } else if status["shipping"].bool && status["has_access"].bool {
                        Button("Bestellungen") { session.open("/bestellungen", "Bestellungen") }
                    } else { contentLink(status) }
                    #else
                    contentLink(status)
                    #endif
                    if status["status"].string == "processing" {
                        if delayed {
                            Text("Die Bestätigung steht noch aus. Prüfe den Status später erneut.")
                        }
                        #if os(macOS)
                        if let transaction, transaction["checkout_url"].exists,
                           let quote, MacCheckout.sameMoney(transaction["total"], quote["total"]) {
                            Text("Wir warten auf die Zahlungsbestätigung. Nach einem Abbruch kannst du dieselbe Zahlung fortsetzen.")
                            ActionButton("Bei Stripe fortsetzen", system: "arrow.up.forward.app") { try MacCheckout.open(transaction) }
                        }
                        #else
                        if let transaction, let quote, (try? StripeFlow.checkoutURL(transaction, reviewed: quote)) != nil {
                            Text("Nach einem Abbruch kannst du dieselbe Zahlung fortsetzen.")
                            ActionButton("Bei Stripe fortsetzen", system: "arrow.up.forward.app") {
                                try await StripeFlow.open(transaction, reviewed: quote)
                            }
                        }
                        #endif
                        ActionButton("Status prüfen") { try await refresh() }
                    }
                }
            } else if let quote {
                Section("Bestellübersicht") {
                    #if os(macOS)
                    if redeemAsGuest {
                        Button("Zum Einlösen anmelden") {
                            navigation.afterLogin = MacPriceSelection.resume(publicSource, promo: coupon)
                            session.signInPage = session.phase == .confirmation ? .code : .email
                        }
                    } else if anonymous { LabeledContent("Lieferung an", value: guestMail).privacySensitive() }
                    if kind == "cart" {
                        LabeledContent("Lieferadresse", value: MacCheckout.address(Record(extra["address"]))).privacySensitive()
                        if Record(extra["billing"]).exists {
                            LabeledContent("Rechnungsadresse", value: MacCheckout.address(Record(extra["billing"]))).privacySensitive()
                        }
                    }
                    MacQuoteDetails(quote: quote, kind: kind, note: purchaseNote, price: chosenPrice)
                    #endif
                    MemberRow(title: quote["item_label"].string, subtitle: chosenPrice.priceLabel)
                    if quote["delivery"].exists {
                        Records(quote["delivery"]["lines"].array) { line in
                            let variant = line["label"].string.nonempty.map { " · " + $0 } ?? ""
                            LabeledContent(String(line["qty"].number) + " × " + line.name + variant, value: Record(["amount_minor":line["amount"].number,"currency":quote["total"]["currency"].string]).money)
                        }
                        LabeledContent("Versand",value:Record(["amount_minor":quote["delivery"]["postage"].number,"currency":quote["total"]["currency"].string]).money)
                    }
                    if quote["discount"].exists { LabeledContent("Rabatt",value:quote["discount"].money) }
                    if quote["credit"].exists { LabeledContent("Guthaben",value:quote["credit"].money) }
                    LabeledContent("Gesamtbetrag", value: quote["total"].money)
                    LabeledContent("Enthaltene Steuer", value: quote["tax"].money)
                    if quote["trial"].exists { Text("Probezeit · " + quote["trial"]["ends_at"].date) }
                    if !quote["saved_methods"].array.isEmpty {
                        Picker("Zahlung", selection: $method) {
                            Text(quote["desktop_checkout"].bool ? "Neue Zahlungsart bei Stripe" : "Bitte wählen").tag("")
                            #if os(macOS)
                            Records(quote["saved_methods"].array.filter { !MacSavedMethod(data: $0).expired() }) {
                                Text($0.paymentLabel).tag($0.id)
                            }
                            #else
                            Records(quote["saved_methods"].array) { Text($0.paymentLabel).tag($0.id) }
                            #endif
                        }.disabled(transaction != nil)
                    }
                    Text(quote["legal_name"].string + "\n" + quote["legal_address"].string).font(.caption)
                }
                Section {
                    if !quote["buyer"]["age_confirmed"].bool { Toggle("Ich bin mindestens 16 Jahre alt.", isOn: $age) }
                    NavigationLink("Nutzungsbedingungen") { LegalView(name: "nutzungsbedingungen") }
                    NavigationLink("Datenschutzerklärung") { LegalView(name: "datenschutz") }
                    Toggle("Ich akzeptiere die Nutzungsbedingungen.", isOn: $accepted)
                    #if os(macOS)
                    if requiresConsent {
                        if kind == "cart" {
                            Toggle("Ich möchte die Downloads sofort erhalten und verliere mit der Freischaltung mein Widerrufsrecht für die Downloads.", isOn: $consent)
                        } else { Toggle(waiver, isOn: $consent) }
                    }
                    #else
                    Toggle(waiver, isOn: $consent)
                    #endif
                    #if os(macOS)
                    if !MacCheckout.supports(quote, method: method, kind: kind) {
                        Text(quote["saved_methods"].array.isEmpty ? "Die Mac-Zahlung ist auf diesem Server noch nicht verfügbar." : "Wähle eine gespeicherte Zahlungsart.").foregroundStyle(.secondary)
                    } else if method.isEmpty && (quote["desktop_checkout"].bool || quote["desktop_guest_checkout"].bool) && (quote["total"]["amount_minor"].number > 0 || quote["trial"].exists) {
                        Label("Zahlungsdaten gibst du im Standardbrowser bei Stripe ein.", systemImage: "arrow.up.forward.app")
                    }
                    #endif
                    #if os(macOS)
                    Button { submit() } label: {
                        if quote["gift_code_id"].exists { Text("Geschenk einlösen") }
                        else if quote["trial"].exists { Text("Kostenlos starten") }
                        else { Text("Verbindlich bestellen · " + quote["total"].money) }
                    }
                    .disabled(redeemAsGuest || !MacCheckout.supports(quote, method: method, kind: kind)
                              || !accepted || (requiresConsent && !consent) || !(age || quote["buyer"]["age_confirmed"].bool))
                    #else
                    if !quote["desktop_checkout"].bool {
                        Text("Die Zahlung ist auf diesem Server noch nicht verfügbar.").foregroundStyle(.secondary)
                    } else if method.isEmpty && (quote["total"]["amount_minor"].number > 0 || quote["trial"].exists) {
                        Label("Zahlungsdaten gibst du im Standardbrowser bei Stripe ein.", systemImage: "arrow.up.forward.app")
                    }
                    Button("Verbindlich bestellen · " + quote["total"].money) { submit() }
                        .disabled(!quote["desktop_checkout"].bool || !accepted || !consent || !(age || quote["buyer"]["age_confirmed"].bool))
                    #endif
                    if transaction == nil {
                        Button("Angaben ändern") { self.quote = nil; method = ""; accepted = false; consent = false }
                    }
                }
            } else {
                #if os(macOS)
                if anonymous { guestCheckout }
                #endif
                Section(item.name) {
                    if !chosenPrice.priceLabel.isEmpty { Text(chosenPrice.priceLabel) }
                    #if os(macOS)
                    MacBuyerFields(buyer: $buyer, kind: kind)
                    #endif
                    if kind == "booking" {
                        Picker("Termin", selection: $start) {
                            Text("Bitte wählen").tag("")
                            #if os(macOS)
                            Records(slots) { Text(MacAppointment.time($0, zone: buyer.zone.nonempty ?? session.member?.timeZone)).tag($0.string) }
                            #else
                            Records(slots) { Text($0.date).tag($0.string) }
                            #endif
                        }
                        TextField("Thema", text: $topic, axis: .vertical)
                    }
                    if kind == "request" {
                        Records(item["fields"].array) { field in
                            let label = field["label"].string + (field["required"].bool ? " (Pflichtfeld)" : "")
                            TextField(label, text: Binding(get: { answer[field.id] ?? "" }, set: { answer[field.id] = $0 }), axis: .vertical)
                                .keyboardType(field["type"].string == "link" ? .URL : .default)
                                .accessibilityLabel(label)
                            #if os(macOS)
                            if field["type"].string == "link", let value = answer[field.id]?.trimmedMarketText.nonempty, MacAppointment.link(value) == nil {
                                Text("Bitte eine gültige Webadresse eingeben.").foregroundStyle(.red)
                            }
                            #endif
                        }
                    }
                    #if os(macOS)
                    if marketBooking == nil { MacPricePicker(choices: choices, choose: choosePrice) }
                    if kind == "tip" {
                        HStack {
                            ForEach([300, 500, 1000, 2000], id: \.self) { value in
                                Button(Market.money(value, chosenPrice["currency"].string)) { amount = Market.input(value) }
                            }
                        }.buttonStyle(.bordered)
                    }
                    if kind == "gift" || kind == "tip" {
                        PurchaseNoteFields(kind: kind, note: $purchaseNote)
                    }
                    if amountNeeded {
                        TextField("Betrag in " + chosenPrice["currency"].string, text: $amount)
                        if !validAmount {
                            Text(Market.money(minimum, chosenPrice["currency"].string) + " – " + Market.money(100_000, chosenPrice["currency"].string))
                                .font(.footnote).foregroundStyle(.red)
                        }
                    }
                    if promoAllowed {
                        HStack {
                            TextField("Gutscheincode", text: $coupon).autocorrectionDisabled()
                            if !coupon.isEmpty {
                                Button("Entfernen", systemImage: "xmark.circle.fill") { coupon = "" }
                                    .labelStyle(.iconOnly).buttonStyle(.borderless)
                            }
                        }
                        if !MacPriceSelection.valid(coupon) {
                            Text("3 bis 30 Zeichen, nur Buchstaben, Zahlen und Bindestriche.").foregroundStyle(.red)
                        }
                    } else if marketBooking?.campaign != nil {
                        Text("Für die Zuordnung muss der Gesamtbetrag dem ausgewählten Paketpreis entsprechen.").font(.footnote)
                    }
                    #else
                    if kind == "tip" || chosenPrice["model"].string == "pay_what_you_want" {
                        TextField("Betrag in " + chosenPrice["currency"].string, text: $amount).keyboardType(.decimalPad)
                    }
                    if marketBooking?.campaign == nil {
                        TextField("Gutscheincode", text: $coupon).textInputAutocapitalization(.characters).autocorrectionDisabled()
                    } else {
                        Text("Für die Zuordnung muss der Gesamtbetrag dem ausgewählten Paketpreis entsprechen.").font(.footnote)
                    }
                    #endif
                }
                ActionButton("Bestellung prüfen") {
                    let body = try payload()
                    #if os(macOS)
                    let fields = buyer.updates(kind: kind, member: session.member)
                    if !fields.isEmpty { _ = try await session.savePreferences(fields) }
                    #endif
                    let value = try await requestQuote(body)
                    if marketBooking?.campaign != nil { try marketBooking?.checkTotal(value) }
                    #if os(macOS)
                    serverPrices = value["prices"].array
                    #endif
                    quote = value
                    key = UUID().uuidString
                }.disabled((kind == "booking" && start.isEmpty) || missingAnswers)
                #if os(macOS)
                .disabled(!buyer.valid(kind: kind, member: session.member, topic: topic) || loginRequired || (promoAllowed && !MacPriceSelection.valid(coupon)) || !purchaseNote.valid || !validAmount || (anonymous && GuestPurchase.email(guestMail) == nil))
                #endif
            }
        }
        .disabled(busy).overlay { if busy { ProgressView().padding().background(.regularMaterial, in: Capsule()) } }
        .navigationTitle("Bestellung").problem($issue)
        #if os(macOS)
        .onAppear {
            if !didLoadCode {
                if creatorID == origin?.creatorID && promoAllowed { coupon = origin?.promo ?? "" }
                if kind == "tip" {
                    let proposed = chosenPrice["suggested_minor"].number
                    amount = Market.input([300, 500, 1000].contains(proposed) ? proposed : 500)
                }
                else if amountNeeded { amount = Market.input(max(minimum, chosenPrice["suggested_minor"].number)) }
                didLoadCode = true
            }
        }
        #endif
        .task(id: (status?["status"].string ?? "") + String(statusRevision)) {
            guard status?["status"].string == "processing" else { return }
            delayed = false
            for delay in [1, 1, 1, 2, 3, 4, 6, 8, 10, 12, 12] {
                do { try await Task.sleep(for: .seconds(delay)) } catch { return }
                guard status?["status"].string == "processing" else { return }
                try? await refresh()
            }
            if !Task.isCancelled { delayed = status?["status"].string == "processing" }
        }
        #if os(macOS)
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in recheck() }
        .onReceive(NotificationCenter.default.publisher(for: MacCheckout.returned)) { _ in recheck(returned: true) }
        #else
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.didBecomeActiveNotification)) { _ in recheck() }
        .onReceive(NotificationCenter.default.publisher(for: StripeFlow.returned)) { _ in recheck() }
        #endif
        .task {
            guard kind == "booking" else { return }
            do { slots = try await session.api.record("/booking-types/" + item.id.segment + "/slots")["slots"].array }
            catch { issue = error.localizedDescription }
        }
    }
    private func recheck(returned: Bool = false) {
        guard status?["status"].string == "processing" else { return }
        statusRevision += 1
        Task { try? await refresh(returned: returned) }
    }
    @ViewBuilder private func contentLink(_ status: Record) -> some View {
        if status["has_access"].bool, let path = status["target_path"].string.nonempty, let url = Routes.url(path), Routes.allowed(url) {
            NavigationLink("Inhalt öffnen") { MemberDetail(url: url, title: item.name) }
        }
    }
    private func requestQuote(_ body: [String: Any]) async throws -> Record {
        #if os(macOS)
        return try await orderProcess.review(body)
        #else
        return try await session.api.record("/checkout/quote", .post, body)
        #endif
    }
    private var missingAnswers: Bool {
        kind == "request" && item["fields"].array.contains { field in
            let value = answer[field.id] ?? ""
            #if os(macOS)
            if field["type"].string == "link", !value.trimmedMarketText.isEmpty, MacAppointment.link(value) == nil { return true }
            #endif
            return !value.marketLength(field["required"].bool ? 1 : 0, 1000)
        }
    }
    private var requiresConsent: Bool {
        #if os(macOS)
        MacCheckout.needsWaiver(kind: kind, extra: extra)
        #else
        true
        #endif
    }
    private var waiver: String {
        switch kind {
        case "cart": "Ich bestätige meine Bestellung und die Lieferadresse."
        case "wish", "gift", "tip": "Ich bestätige diese Zahlung."
        case "booking", "group_session": "Ich buche diesen Termin verbindlich."
        case "request": "Die Arbeit soll sofort beginnen. Mir ist klar, dass ich mein Widerrufsrecht bei Lieferung verliere."
        case "paid_message", "question": "Sofort zustellen. Mir ist klar, dass ich mein Widerrufsrecht bei Erhalt der Antwort verliere."
        default: "Ich möchte sofort Zugang. Mir ist klar, dass ich mein Widerrufsrecht mit der Freischaltung verliere."
        }
    }
    private func payload() throws -> [String: Any] {
        var entry = extra
        entry["kind"] = kind
        if !["tip","paid_message","cart"].contains(kind) { entry["id"] = item.id }
        if kind == "cart", let delivery = quote?["delivery"], delivery.exists {
            entry["expected"] = delivery["postage"].number + delivery["lines"].array.reduce(0) { $0 + $1["amount"].number }
        }
        if kind == "tier" { entry["price_id"] = chosenPrice.id }
        if kind == "request" { entry["answers"] = answer }
        if kind == "booking" { entry["start"] = start; entry["topic"] = topic }
        #if os(macOS)
        guard purchaseNote.valid else { throw APIError.service(422, nil) }
        for (key, value) in purchaseNote.fields(for: kind) { entry[key] = value }
        if amountNeeded {
            guard let value = MacCheckout.amount(amount, minimum: minimum) else { throw APIError.service(422, nil) }
            entry["amount_minor"] = value
        }
        #else
        if kind == "tip" || chosenPrice["model"].string == "pay_what_you_want" {
            guard let decimal = Decimal(string: amount.replacingOccurrences(of: ",", with: ".")), decimal > 0, decimal < 1000000 else { throw APIError.service(422, nil) }
            entry["amount_minor"] = NSDecimalNumber(decimal: decimal * 100).intValue
        }
        #endif
        var result: [String: Any] = ["creator_id": creatorID, "item": entry, "currency": chosenPrice["currency"].string,
                                    "age_confirmed": age || quote?["buyer"]["age_confirmed"].bool == true, "withdrawal_waiver": requiresConsent && consent]
        #if os(macOS)
        if anonymous {
            guard !loginRequired, let email = GuestPurchase.email(guestMail) else { throw APIError.rejected }
            result["email"] = email
        }
        if marketBooking == nil, let origin {
            result.merge(origin.purchaseFields(for: creatorID)) { current, _ in current }
        }
        #endif
        #if os(macOS)
        if promoAllowed, let code = MacPriceSelection.clean(coupon).nonempty { result["promo_code"] = code }
        #else
        if !coupon.isEmpty { result["promo_code"] = coupon }
        #endif
        if !method.isEmpty { result["payment_method_id"] = method }
        if let giftCode = quote?["gift_code_id"].string.nonempty { result["gift_code_id"] = giftCode }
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
                    #if os(macOS)
                    guard let reviewed = quote else { throw PaymentIssue.incomplete }
                    switch try await orderProcess.submit(body, reviewed: reviewed, key: key) {
                    case .changed(let latest):
                        quote = latest
                        consent = false
                        accepted = false
                        method = ""
                        key = UUID().uuidString
                        throw PaymentIssue.changed
                    case .submitted(let order):
                        transaction = order
                        status = Record(["status": "processing"])
                    }
                    #else
                    try await marketBooking?.recheck(session.api, creator: creatorID)
                    let latest = try await requestQuote(body)
                    if marketBooking?.campaign != nil { try marketBooking?.checkTotal(latest) }
                    guard let reviewed = quote, StripeFlow.sameQuote(reviewed, latest) else {
                        quote = latest; consent = false; accepted = false; method = ""; key = UUID().uuidString
                        throw PaymentIssue.changed
                    }
                    var submission = body
                    submission["desktop"] = try StripeFlow.hostedInfo(latest)
                    transaction = try await session.api.record("/checkout", .post, submission, key: key)
                    status = Record(["status": "processing"])
                    #endif
                }
                guard let transaction else { throw PaymentIssue.unavailable }
                if transaction["requires_payment"].bool && !transaction["uses_saved_method"].bool {
                    guard transaction["total"].money == quote?["total"].money else { throw PaymentIssue.changed }
                    #if os(macOS)
                    try MacCheckout.open(transaction)
                    #else
                    guard let quote else { throw PaymentIssue.incomplete }
                    try await StripeFlow.open(transaction, reviewed: quote)
                    #endif
                }
                try await refresh()
            } catch { issue = error.localizedDescription }
        }
    }
    private func refresh(returned: Bool = false) async throws {
        guard let token = transaction?["checkout_token"].string.nonempty else { throw PaymentIssue.incomplete }
        let value: Record
        #if os(macOS)
        value = try await orderProcess.status(token, returned: returned)
        #else
        value = try await session.api.record("/checkout/" + token.segment)
        guard !Task.isCancelled, transaction?["checkout_token"].string == token,
              status?["status"].string == "processing" else { return }
        #endif
        #if os(macOS)
        guard MacOrderProcess.accepts(token: token, current: transaction, previous: status, response: value) else { return }
        if kind == "cart" && status?["status"].string != "paid" && (value["has_access"].bool || anonymous) && value["status"].string == "paid",
           let purchased = extra["lines"] as? [[String:Any]] {
            session.cart.removePaid(purchased, seller: creatorID)
        }
        #endif
        if status?["status"].string != "paid" { status = value }
    }
}
