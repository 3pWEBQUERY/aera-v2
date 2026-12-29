import SwiftUI

struct ShippingAddress {
    var name = "", street = "", city = "", zip = "", country = "CH"
    var valid: Bool {
        name.marketLength(1, 80) && street.marketLength(2, 160) && city.marketLength(1, 80)
            && zip.marketLength(2, 16)
            && country.range(of: "^[A-Za-z]{2}$", options: .regularExpression) != nil
    }
    var data: [String: String] {
        ["name": name, "street": street, "zip": zip, "city": city, "country": country.uppercased()]
            .mapValues { $0.trimmedMarketText }
    }
}

extension Record {
    func cartPrice(currency: String) -> Record? {
        guard !self["owned"].bool, self["kind"].string != "license_key", !self["goods"].exists else { return nil }
        return self["prices"].array.first {
            $0["currency"].string == currency && $0["model"].string == "fixed" && !$0["sale"].exists
        }
    }
    func cartVariant(_ selected: String) -> Record {
        let variants = self["goods"]["variants"].array
        return variants.first { $0.id == selected } ?? variants.first { $0["left"].number > 0 } ?? variants.first ?? Record()
    }
    func shippingRates(box: Bool) -> [Record] {
        self["rates"].array.filter { !box || (!$0["express"].bool && !$0["pickup"].bool) }
    }
}

struct CartLine: Identifiable {
    let id = UUID()
    let product: Record
    let variant: Record
    let answers: [String: String]
    var count: Int
    var currency: String?
    var digital: Bool { !product["goods"].exists }
    var data: [String: Any] {
        ["product": product.id, "variant": digital ? NSNull() as Any : variant.id,
         "qty": count, "answers": answers.mapValues { $0.trimmedMarketText }]
    }
    var base: Int {
        let prices = product["prices"].array
        let selected = prices.first { $0["currency"].string == currency } ?? prices.first
        return variant["price"].raw as? Int ?? selected?["amount_minor"].number ?? 0
    }
    var extras: Int {
        product["goods"]["options"].array.reduce(0) { sum, item in
            sum + ((answers[item.id]?.trimmedMarketText.isEmpty ?? true) ? 0 : item["extra"].number)
        }
    }
    var validAnswers: Bool {
        let options = product["goods"]["options"].array
        return answers.keys.allSatisfy { key in options.contains { $0.id == key } }
            && options.allSatisfy { option in
                let value = answers[option.id]?.trimmedMarketText ?? ""
                if value.isEmpty { return !option["required"].bool }
                switch option["kind"].string {
                case "choice": return option["choices"].array.contains { $0.string == value }
                case "check": return value == "yes"
                case "image": return value.hasPrefix("data:image/jpeg;base64,/9j/") && value.utf8.count <= 110000
                default: return value.marketLength(1, 500)
                }
            }
    }
    var unit: Int {
        if digital { return base }
        let goods = product["goods"]
        let discount = goods["member"].bool ? goods["discount"].number : 0
        let total = min(base, goods["sale"].raw as? Int ?? base) + extras
        return max(100, (total * (100 - discount) + 50) / 100)
    }
}

@Observable final class Cart {
    private struct Basket {
        let creator: Record
        let origin: PurchaseOrigin?
        let lines: [CartLine]
    }
    private var stored = [String: Basket]()
    var sellers: [Record] {
        (stored.values.map(\.creator) + (lines.isEmpty ? [] : [creator]))
            .sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
    }
    var totalQuantity: Int {
        stored.values.reduce(lines.reduce(0) { $0 + $1.count }) { sum, basket in
            sum + basket.lines.reduce(0) { $0 + $1.count }
        }
    }
    var creator = Record()
    private(set) var origin: PurchaseOrigin?
    var lines: [CartLine] = [] {
        didSet { if lines.isEmpty { origin = nil } }
    }
    var currency: String {
        creator["default_currency"].string.nonempty ?? lines.first?.product["prices"].array.first?["currency"].string
            ?? "CHF"
    }
    var goods: Record { lines.first { !$0.digital }?.product["goods"] ?? Record() }
    var subtotal: Int { lines.reduce(0) { $0 + $1.unit * $1.count } }
    func postage(_ rate: Record) -> Int {
        if rate["pickup"].bool || (goods["member"].bool && goods["member_free"].bool) { return 0 }
        if rate["free_from"].exists && subtotal >= rate["free_from"].number { return 0 }
        let grams = lines.reduce(0) { $0 + $1.product["goods"]["grams"].number * $1.count }
        return rate["price"].number + ((grams + 999) / 1000) * rate["per_kg"].number
    }
    func money(_ minor: Int) -> String { Record(["currency": currency, "amount_minor": minor]).money }
    func select(_ id: String) {
        guard let basket = stored.removeValue(forKey: id) else { return }
        if !lines.isEmpty { stored[creator.id] = Basket(creator: creator, origin: origin, lines: lines) }
        creator = basket.creator
        origin = basket.origin
        lines = basket.lines
    }
    func addToSeller(_ line: CartLine, seller: Record, source: PurchaseOrigin? = nil) throws {
        if creator.id == seller.id && !lines.isEmpty {
            try add(line, seller: seller, source: source)
            return
        }
        // Validate the other creator's basket before changing the user's selection.
        let candidate = Cart()
        if let prior = stored[seller.id] {
            candidate.creator = prior.creator
            candidate.origin = prior.origin
            candidate.lines = prior.lines
        }
        try candidate.add(line, seller: seller, source: source)
        stored[seller.id] = Basket(creator: seller, origin: candidate.origin, lines: candidate.lines)
        select(seller.id)
    }
    func hasGoods(seller: String) -> Bool {
        (creator.id == seller ? lines : stored[seller]?.lines ?? []).contains { !$0.digital }
    }
    func available(_ line: CartLine) -> Int {
        guard !line.digital else { return 1 }
        let other = lines.filter {
            $0.id != line.id && $0.product.id == line.product.id && $0.variant.id == line.variant.id
        }.reduce(0) { $0 + $1.count }
        return max(0, min(99, line.variant["left"].number - other))
    }
    func update(_ id: UUID, quantity: Int) {
        guard let i = lines.firstIndex(where: { $0.id == id }), quantity > 0,
              quantity <= available(lines[i]) else { return }
        lines[i].count = quantity
    }
    func removePaid(_ purchased: [[String:Any]], seller: String) {
        var remaining = creator.id == seller ? lines : stored[seller]?.lines ?? []
        for paid in purchased {
            if let i = remaining.firstIndex(where: { NSDictionary(dictionary: $0.data).isEqual(to: paid) }) {
                remaining.remove(at: i)
            }
        }
        if creator.id == seller { lines = remaining }
        else if remaining.isEmpty { stored[seller] = nil }
        else if let prior = stored[seller] {
            stored[seller] = Basket(creator: prior.creator, origin: prior.origin, lines: remaining)
        }
    }
    func add(_ line: CartLine, seller: Record, source: PurchaseOrigin? = nil) throws {
        guard lines.isEmpty || seller.id == creator.id else {
            throw EditFailure("Schliesse zuerst den Einkauf bei " + creator.name + " ab oder leere den Warenkorb.")
        }
        guard !lines.contains(where: { $0.id == line.id }), lines.count < 30, (1...99).contains(line.count), line.validAnswers else {
            throw EditFailure("Prüfe die Menge und die Personalisierung.")
        }
        if line.digital {
            guard goods.exists, line.count == 1, line.answers.isEmpty, line.variant.id.isEmpty,
                  !lines.contains(where: { $0.product.id == line.product.id }),
                  line.product.cartPrice(currency: currency) != nil, line.currency == currency
            else { throw EditFailure("Dieser Download kann nicht hinzugefügt werden.") }
        } else {
            let goods = line.product["goods"]
            guard line.count <= available(line), !goods["members_only"].bool || goods["member"].bool,
                  goods["opens"].string.apiDate.map({ $0 <= .now }) ?? true
            else { throw EditFailure("Die gewählte Menge ist nicht verfügbar.") }
        }
        if source?.creatorID == seller.id { origin = source }
        creator = seller
        lines.append(line)
    }
}

struct CartPicker: View {
    let product, creator: Record
    @Environment(Session.self) private var session
    @Environment(\.purchaseOrigin) private var origin
    @Binding var selected: String
    @State private var quantity = 1
    @State private var answers = [String: String]()
    @State private var added = false
    @State private var watched = Set<String>()
    @State private var problem: String?
    private var goods: Record { product["goods"] }
    private var choice: Record {
        product.cartVariant(selected)
    }
    private var line: CartLine {
        CartLine(product: product, variant: choice, answers: answers, count: quantity, currency: creator["default_currency"].string)
    }
    @State private var released = false
    private var waiting: Bool { !released && (goods["opens"].string.apiDate.map { $0 > .now } ?? false) }
    var body: some View {
        Section("Ausführung") {
            Picker(
                "Variante",
                selection: Binding(
                    get: { choice.id },
                    set: {
                        selected = $0
                        quantity = 1
                        added = false
                    })
            ) {
                Records(goods["variants"].array) { item in
                    Text(item.name + " · " + String(item["left"].number) + " verfügbar").tag(item.id)
                }
            }
            HStack {
                Text(Market.money(line.unit, creator["default_currency"].string)).font(.title2.bold())
                if line.unit < line.base + line.extras {
                    Text(Market.money(line.base + line.extras, creator["default_currency"].string))
                        .strikethrough().foregroundStyle(.secondary)
                }
            }
            if goods["discount"].number > 0 {
                LabeledContent("Mitgliederrabatt", value: String(goods["discount"].number) + " %")
            }
            if goods["members_only"].bool && !goods["member"].bool {
                Label("Nur für Mitglieder", systemImage: "lock")
            } else if choice["left"].number < 1 || waiting {
                if waiting, let date = goods["opens"].string.apiDate {
                    LabeledContent("Erhältlich ab", value: goods["opens"].date)
                    Text(date, style: .timer).monospacedDigit().task(id: date) {
                        try? await Task.sleep(for: .seconds(max(0, date.timeIntervalSinceNow)))
                        if !Task.isCancelled { released = true }
                    }
                } else { Label("Ausverkauft", systemImage: "clock") }
                let variant = choice.id
                let active = watched.contains(variant)
                ActionButton(active ? "Benachrichtigung deaktivieren" : "Bei Verfügbarkeit benachrichtigen") {
                    guard session.member != nil else { session.signInPage = .email; return }
                    _ = try await session.api.record(
                        "/shop/watch", .post, ["product_id": product.id, "variant": variant, "active": !active])
                    if active { watched.remove(variant) } else { watched.insert(variant) }
                }
            } else {
                Stepper("Anzahl · \(quantity)", value: $quantity, in: 1...max(1, min(choice["left"].number, 99)))
                Records(goods["options"].array) { option in optionField(option) }
                LabeledContent(
                    "Zwischensumme",
                    value: Record([
                        "currency": creator["default_currency"].string, "amount_minor": line.unit * quantity,
                    ])
                    .money)
                ActionButton("In den Warenkorb", system: "cart.badge.plus") {
                    try session.cart.addToSeller(line, seller: creator, source: origin)
                    added = true
                }.buttonStyle(.borderedProminent).controlSize(.large).disabled(!line.validAnswers)
                if goods["box_tier"].exists && goods["box_tier"].string == creator["membership_tier_id"].string {
                    NavigationLink("Als Mitgliederbox einrichten") { CartView(box: line) }
                }
            }
            if added { Label("Hinzugefügt", systemImage: "checkmark.circle").foregroundStyle(.green) }
            if session.cart.totalQuantity > 0 { NavigationLink("Warenkorb anzeigen") { CartView() } }
            if let error = problem { Text(error).foregroundStyle(.red) }
        }
    }
    @ViewBuilder private func optionField(_ option: Record) -> some View {
        let key = option.id
        let text = Binding<String>(get: { answers[key] ?? "" }, set: { answers[key] = $0 })
        let cost = option["extra"].number > 0 ? " + " + Market.money(option["extra"].number, creator["default_currency"].string) : ""
        let label = option.name + cost + (option["required"].bool ? " *" : "")
        switch option["kind"].string {
        case "choice":
            Picker(label, selection: text) {
                Text("Auswählen").tag("")
                Records(option["choices"].array) { Text($0.string).tag($0.string) }
            }
        case "check":
            Toggle(
                label, isOn: Binding(get: { text.wrappedValue == "yes" }, set: { text.wrappedValue = $0 ? "yes" : "" }))
        case "image":
            Button(label, systemImage: text.wrappedValue.isEmpty ? "photo" : "checkmark.circle") {
                let panel = NSOpenPanel()
                panel.allowedContentTypes = [.image]
                guard panel.runModal() == .OK, let url = panel.url, let image = NSImage(contentsOf: url) else { return }
                let factor = min(1, 480 / max(image.size.width, image.size.height))
                guard
                    let jpeg = try? image.compressedJPEG(
                        size: NSSize(width: image.size.width * factor, height: image.size.height * factor)),
                    jpeg.count < 82000
                else {
                    problem = "Bitte ein kleineres Bild wählen."
                    return
                }
                problem = nil
                text.wrappedValue = "data:image/jpeg;base64," + jpeg.base64EncodedString()
            }
            if !text.wrappedValue.isEmpty {
                Button("Bild entfernen", role: .destructive) { text.wrappedValue = "" }
            }
        default:
            TextField(label, text: text)
            if text.wrappedValue.trimmedMarketText.utf16.count > 500 {
                Text("Maximal 500 Zeichen").font(.caption).foregroundStyle(.red)
            }
        }
    }
}

struct DestinationForm: View {
    @Binding var address: ShippingAddress
    var countries: [String] = []
    @Environment(\.locale) private var locale
    var body: some View {
        TextField("Name", text: $address.name)
        TextField("Strasse und Hausnummer", text: $address.street)
        HStack {
            TextField("PLZ", text: $address.zip).frame(maxWidth: 135)
            TextField("Ort", text: $address.city)
        }
        if countries.isEmpty {
            TextField("Ländercode (CH, DE, AT …)", text: $address.country)
        } else {
            Picker("Land", selection: $address.country) {
                ForEach(countries, id: \.self) { country in
                    Text(locale.localizedString(forRegionCode: country) ?? country).tag(country)
                }
            }.onChange(of: countries, initial: true) {
                if !countries.contains(address.country), let first = countries.first { address.country = first }
            }
        }
    }
}

struct CartView: View {
    var box: CartLine?
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var address = ShippingAddress()
    @State private var billing = ShippingAddress()
    @State private var separate = false
    @State private var shipping = ""
    @State private var note = ""
    private var cart: Cart { session.cart }
    private var goods: Record { box?.product["goods"] ?? cart.goods }
    private var deliveryOptions: [Record] { goods.shippingRates(box: box != nil) }
    private var countries: [String] {
        Array(Set(deliveryOptions.flatMap { $0["countries"].array.map(\.string) })).sorted()
    }
    private var rates: [Record] {
        deliveryOptions.filter { $0["countries"].array.map(\.string).contains(address.country.uppercased()) }
    }
    private var rate: Record { rates.first { $0.id == shipping } ?? rates.first ?? Record() }
    private var extras: [String: Any] {
        [
            "lines": cart.lines.map(\.data), "address": address.data,
            "billing": separate ? billing.data as Any : NSNull(),
            "rate": rate.id, "note": note,
        ]
    }
    var body: some View {
        Form {
            if box == nil && cart.sellers.count > 1 {
                Picker("Creator", selection: Binding(get: { cart.creator.id }, set: { cart.select($0) })) {
                    ForEach(cart.sellers, id: \.id) { seller in Text(seller.name).tag(seller.id) }
                }
            }
            if box == nil && cart.lines.isEmpty {
                ContentUnavailableView("Dein Warenkorb ist leer", systemImage: "cart")
            } else {
                if let box {
                    Section("Mitgliederbox") { Text(box.product.name + " · " + box.variant.name) }
                } else {
                    Section(cart.creator.name) {
                        ForEach(cart.lines) { line in CartLineRow(cart: cart, line: line) }
                    }
                }
                if box == nil && !cart.goods.exists {
                    Label("Füge für den gemeinsamen Versand einen physischen Artikel hinzu.", systemImage: "shippingbox")
                } else {
                    Section("Lieferadresse") { DestinationForm(address: $address, countries: countries) }
                Section("Versand") {
                    if rates.isEmpty {
                        Text("Für dieses Land ist keine Versandart eingerichtet.")
                    } else {
                        Picker("Lieferung", selection: Binding(get: { rate.id }, set: { shipping = $0 })) {
                            Records(rates) { option in
                                let cost = box == nil ? " · " + cart.money(cart.postage(option)) : ""
                                Text(option.name + " · " + option["days"].string + cost).tag(option.id)
                            }
                        }
                        if rate["pickup"].bool { Text(goods["pickup_info"].string) }
                    }
                }
                if let box {
                    ActionButton(
                        "Lieferung aktivieren",
                        confirm: "Die wiederkehrende Lieferung für diese Mitgliedschaft einrichten?"
                    ) {
                        _ = try await session.api.record(
                            "/me/boxes", .put,
                            [
                                "product_id": box.product.id, "tier_id": goods["box_tier"].string,
                                "variant": box.variant.id, "rate": rate.id, "destination": address.data,
                                "confirm": true,
                            ])
                        dismiss()
                    }.disabled(!address.valid || rate.id.isEmpty)
                } else {
                    Section("Rechnung") {
                        Toggle("Andere Rechnungsadresse", isOn: $separate)
                        if separate { DestinationForm(address: $billing) }
                        TextField("Hinweis zur Bestellung", text: $note, axis: .vertical)
                    }
                    Section {
                        let total = cart.subtotal + cart.postage(rate)
                        LabeledContent("Zwischensumme", value: cart.money(cart.subtotal))
                        LabeledContent("Versand", value: cart.money(cart.postage(rate)))
                        LabeledContent("Voraussichtliche Summe", value: cart.money(cart.subtotal + cart.postage(rate)))
                        if total > 100_000 {
                            LabeledContent("Höchstbetrag", value: cart.money(100_000)).foregroundStyle(.red)
                        }
                        NavigationLink {
                            CheckoutView(
                                creatorID: cart.creator.id, kind: "cart", item: Record(["title": cart.creator.name]),
                                price: Record([
                                    "currency": cart.currency, "amount_minor": cart.subtotal + cart.postage(rate),
                                ]), extra: extras
                            )
                            .environment(\.purchaseOrigin, cart.origin)
                        } label: {
                            Label("Zur Kasse", systemImage: "bag")
                        }
                        .disabled(!address.valid || separate && !billing.valid || rate.id.isEmpty ||
                            !note.marketLength(0, 500) || total > 100_000)
                    }
                }
                }
            }
        }.formStyle(.grouped).navigationTitle(box == nil ? "Warenkorb" : "Mitgliederbox")
        .onChange(of: cart.lines.isEmpty, initial: true) {
            if box == nil, cart.lines.isEmpty, let next = cart.sellers.first { cart.select(next.id) }
        }
        .onChange(of: cart.creator.id) {
            guard box == nil else { return }
            address = ShippingAddress(country: countries.contains("CH") ? "CH" : countries.first ?? "CH")
            billing = ShippingAddress()
            shipping = ""
            note = ""
            separate = false
        }
    }
}

private struct CartLineRow: View {
    let cart: Cart
    let line: CartLine
    var body: some View {
        HStack(spacing: 14) {
            if let photo = line.product.offerPhoto {
                OfferArtwork(photo: photo, membership: false).frame(width: 60, height: 48).clipShape(.rect(cornerRadius: 8))
            }
            MemberRow(title: line.product.name, subtitle: line.variant.name, detail: cart.money(line.unit),
                      icon: line.digital ? "arrow.down.doc" : "")
            Spacer()
            if !line.digital {
                Stepper(value: Binding(get: { line.count }, set: { cart.update(line.id, quantity: $0) }),
                        in: 1...max(1, cart.available(line))) {
                    Text("\(line.count) ×").monospacedDigit()
                }.fixedSize().accessibilityLabel("Anzahl")
            }
            Text(cart.money(line.unit * line.count)).monospacedDigit().fontWeight(.semibold)
            Button("Entfernen", systemImage: "minus.circle", role: .destructive) {
                cart.lines.removeAll { $0.id == line.id }
            }.labelStyle(.iconOnly).buttonStyle(.borderless)
        }
        ForEach(line.product["goods"]["options"].array, id: \.id) { option in
            if let answer = line.answers[option.id]?.trimmedMarketText.nonempty {
                LabeledContent(option.name) {
                    switch option["kind"].string {
                    case "image": Image(systemName: "photo.badge.checkmark")
                    case "check": Image(systemName: "checkmark")
                    default: Text(answer)
                    }
                }.font(.callout).foregroundStyle(.secondary)
            }
        }
    }
}

struct Shipments: View {
    @Environment(Session.self) private var session
    @State private var before = ""
    @State private var pages = [String]()
    @State private var filter = ""
    var body: some View {
        MemberList(Routes.query("/me/shipments", [("before", before.nonempty)])) { data, rows, refreshOrders in
            NavigationLink("Meine Mitgliederboxen") {
                MemberList("/me/boxes") { _, boxes, reload in
                    Records(boxes, empty: "Keine aktiven Boxen") { box in
                        MemberRow(title: box.name, subtitle: box["creator"].string, detail: box["next"].date)
                        ActionButton(
                            "Lieferungen stoppen", confirm: "Künftige Lieferungen dieser Box stoppen?",
                            destructive: true
                        ) {
                            _ = try await session.api.record("/me/boxes/" + box.id.segment, .delete)
                            await reload()
                        }
                    }
                }
            }
            ParcelFilter(filter: $filter, rows: rows)
            Records(rows.filter { filter.isEmpty || $0["status"].string == filter }, empty: "Noch keine Lieferungen") {
                row in
                NavigationLink {
                    ShipmentDetail(row: row, refreshOrders: refreshOrders)
                } label: {
                    MemberRow(
                        title: row["creator"].string, subtitle: row["created"].date,
                        detail: DeskText.label(row["status"].string), icon: "shippingbox")
                }
            }
            if data["next"].exists || !pages.isEmpty {
                HStack {
                    Button("Zurück") { before = pages.removeLast() }.disabled(pages.isEmpty)
                    Spacer()
                    Button("Weitere Lieferungen") {
                        pages.append(before)
                        before = data["next"].string
                    }.disabled(!data["next"].exists)
                }
            }
        }.navigationTitle("Lieferungen und Rückgaben")
    }
}

private struct ShipmentDetail: View {
    let row: Record
    let refreshOrders: () async -> Void
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var note = ""
    var body: some View {
        List {
            ParcelInformation(row: row)
            if Parcel(order: row).canRequestReturn {
                Section("Rückgabe") {
                    TextField("Grund der Rückgabe", text: $note, axis: .vertical)
                    ActionButton("Rückgabe anfragen", confirm: "Rückgabe für diese Lieferung beantragen?") {
                        try await Parcel(order: row).requestReturn(note, api: session.api)
                        dismiss()
                        await refreshOrders()
                    }.disabled(note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || note.count > 500)
                }
            }
        }.navigationTitle(row["creator"].string)
    }
}

struct PublicWishes: View {
    let creator, list: Record
    @Environment(Session.self) private var session
    @State private var suggestion = ""
    @State private var link = ""
    @State private var sent = false
    var body: some View {
        List {
            Records(list.items, empty: "Noch keine Wünsche") { item in
                Section(item.name) {
                    let target = item["target_minor"].number
                    let raised = item["raised_minor"].number
                    let left = max(0, target - raised - item["reserved_minor"].number)
                    ProgressView(value: Double(min(raised, target)), total: Double(max(1, target)))
                    Text(item["description"].string)
                    LabeledContent(
                        "Offen", value: Record(["currency": item["currency"].string, "amount_minor": left]).money)
                    if list["mode"].string == "test" && left >= 1000 {
                        NavigationLink("Wunsch unterstützen") {
                            WishContribution(creator: creator, item: item, left: left)
                        }
                    }
                }
            }
            if list["suggestions"].bool {
                Section("Wunsch vorschlagen") {
                    TextField("Titel", text: $suggestion)
                    TextField("Produktlink", text: $link)
                    ActionButton("Vorschlag senden", confirm: "Vorschlag an den Creator senden?") {
                        _ = try await session.api.record(
                            "/wishlist/suggest", .post, ["creator_id": creator.id, "title": suggestion, "url": link])
                        sent = true
                        suggestion = ""
                        link = ""
                    }.disabled(suggestion.isEmpty || link.isEmpty)
                    if sent { Text("Vorschlag gesendet.") }
                }
            }
        }.navigationTitle("Wunschliste")
    }
}

private struct WishContribution: View {
    let creator, item: Record
    let left: Int
    @State private var amount = ""
    @State private var anonymous = true
    @State private var message = ""
    private var minor: Int { item["collective"].bool ? CreatorOptions.price(amount) ?? 0 : left }
    var body: some View {
        Form {
            Section(item.name) {
                if item["collective"].bool { TextField("Beitrag in " + item["currency"].string, text: $amount) }
                Toggle("Anonym unterstützen", isOn: $anonymous)
                TextField("Nachricht", text: $message, axis: .vertical)
                Text("Zum Beitrag kommen 8 % Gebühr. Die genaue Summe siehst du vor der Bestellung.")
                NavigationLink("Zur Kasse") {
                    CheckoutView(
                        creatorID: creator.id, kind: "wish", item: item,
                        price: Record(["amount_minor": minor, "currency": item["currency"].string]),
                        extra: ["amount_minor": minor, "anonymous": anonymous, "message": message])
                }.disabled(minor < 1000 || minor > 90000 || minor != left && left - minor < 1000 || message.count > 300)
            }
        }.formStyle(.grouped)
    }
}
