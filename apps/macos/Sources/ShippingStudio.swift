import SwiftUI

struct DeliveryRate: Identifiable {
    let id: String
    var name: String
    var method: String
    var countries: String
    var delay: String
    var price: String
    var perKg: String
    var free: String
    init(_ row: Record = Record()) {
        id = row.id.nonempty ?? UUID().uuidString.lowercased()
        name = row.name
        method = row["pickup"].bool ? "pickup" : row["express"].bool ? "express" : "post"
        countries = row.exists ? row["countries"].array.map(\.string).joined(separator: ", ") : "CH"
        delay = row["days"].string
        price = row.exists ? Market.input(row["price"].number) : ""
        perKg = Market.input(row["per_kg"].number)
        free = row["free_from"].exists ? Market.input(row["free_from"].number) : ""
    }
    func data() throws -> [String: Any] {
        let codes = countries.uppercased().split(whereSeparator: { $0.isWhitespace || $0 == "," }).map(String.init)
        guard (1...100).contains(codes.count), Set(codes).count == codes.count,
            codes.allSatisfy({ $0.range(of: "^[A-Z]{2}$", options: .regularExpression) != nil }),
            name.marketLength(1, 80), delay.marketLength(1, 80)
        else {
            throw EditFailure("Ergänze Name und Lieferzeit und gib jedes Land einmal mit zwei Buchstaben ein.")
        }
        let pickup = method == "pickup"
        var values: [String: Any] = [
            "id": id, "name": name.trimmedMarketText, "days": delay.trimmedMarketText, "countries": codes,
            "pickup": pickup, "express": method == "express",
        ]
        values["price"] = pickup ? 0 : try ShopGoods.surcharge(price)
        values["per_kg"] = pickup ? 0 : try ShopGoods.surcharge(perKg)
        values["free_from"] = pickup ? NSNull() : try ShopGoods.optionalPrice(free)
        return values
    }
}

struct ShippingDraft {
    var rates: [DeliveryRate]
    var sender: ShippingAddress
    var hasSender: Bool
    var free: Bool
    var returns: String
    var pickup: String
    init(_ row: Record) {
        let address = row["origin"]
        hasSender = address.exists
        sender = ShippingAddress(
            name: address.name, street: address["street"].string, city: address["city"].string,
            zip: address["zip"].string, country: address["country"].string.nonempty ?? "CH")
        rates = row["rates"].array.map(DeliveryRate.init)
        returns = row["returns"].string
        free = row["member_free"].bool
        pickup = row["pickup_info"].string
    }
    var collection: Bool { rates.contains { $0.method == "pickup" } }
    func data() throws -> [String: Any] {
        guard rates.count <= 24, Set(rates.map(\.id)).count == rates.count, returns.marketLength(0, 400),
            !collection || pickup.marketLength(1, 300)
        else {
            throw EditFailure("Prüfe die Angaben zur Abholung und Rückgabe. Es sind bis zu 24 Versandprofile möglich.")
        }
        if hasSender {
            guard sender.valid, sender.street.marketLength(2, 160), sender.city.marketLength(1, 80),
                sender.zip.marketLength(2, 16), sender.name.marketLength(1, 80)
            else { throw EditFailure("Vervollständige die Absenderadresse.") }
        }
        return [
            "rates": try rates.map { try $0.data() }, "origin": hasSender ? sender.data as Any : NSNull(),
            "returns": returns.trimmedMarketText, "member_free": free,
            "pickup_info": collection ? pickup.trimmedMarketText : "",
        ]
    }
}

struct ShippingStudio: View {
    @Environment(Session.self) private var session
    @State private var resource = MemberResource()
    @State private var edit = false
    @State private var products = [Record]()
    @State private var issue: String?
    var body: some View {
        List {
            if let issue = resource.problem { Retry(error: issue, action: load) }
            if let data = resource.value {
                let config = data["config"]
                Section("Versandprofile") {
                    Button("Versand einrichten", systemImage: "truck.box") { edit = true }.buttonStyle(
                        .borderedProminent)
                    if config["rates"].array.isEmpty {
                        Text("Lege vor dem ersten Versandprodukt einen Tarif oder eine Abholung an.")
                    }
                    ForEach(config["rates"].array, id: \.id) { rate in
                        HStack {
                            VStack(alignment: .leading) {
                                Text(rate.name).font(.headline)
                                Text(
                                    rate["countries"].array.map(\.string).joined(separator: ", ") + " · "
                                        + rate["days"].string)
                            }
                            Spacer()
                            if rate["pickup"].bool {
                                Text("Abholung")
                            } else {
                                Text(
                                    Market.input(rate["price"].number) + " + " + Market.input(rate["per_kg"].number)
                                        + " / kg")
                            }
                        }
                    }
                    if config["member_free"].bool {
                        Label("Kostenloser Versand für Mitglieder", systemImage: "person.2")
                    }
                    if config["origin"].exists { Text(Parcel.address(config["origin"])) }
                    Text(config["returns"].string)
                }
                if data["plan"]["variantSales"].bool {
                    Section("Verkaufte Varianten") {
                        if let issue { Retry(error: issue, action: load) }
                        if data["sold"].array.isEmpty { Text("Noch keine Verkäufe") }
                        ForEach(Array(data["sold"].array.enumerated()), id: \.offset) { _, sale in
                            let item = products.first { $0.id == sale["product"].string }
                            let variant = item?["goods"]["variants"].array.first { $0.id == sale["variant"].string }
                            LabeledContent(
                                (item?.name ?? "Archiviert") + " · " + (variant?.name ?? sale["variant"].string),
                                value: String(sale["qty"].number))
                        }
                    }
                }
                NavigationLink("Bestellungen") { OrderStudio() }
            }
        }.navigationTitle("Versand und Rückgabe").overlay { if resource.loading { ProgressView() } }.task {
            await load()
        }
        .sheet(isPresented: $edit) { if let data = resource.value { ShippingEditor(row: data["config"], saved: load) } }
    }
    private func load() async {
        await resource.fetch("/shop/settings", session.api)
        if resource.value?["plan"]["variantSales"].bool == true {
            do {
                products = try await session.api.publicationRows("/products")
                issue = nil
            } catch { issue = error.localizedDescription }
        }
    }
}

private struct ShippingEditor: View {
    @Environment(Session.self) private var session
    @State private var draft: ShippingDraft
    let saved: () async -> Void
    init(row: Record, saved: @escaping () async -> Void) {
        _draft = State(initialValue: ShippingDraft(row))
        self.saved = saved
    }
    var body: some View {
        OfferEditor(
            title: "Versand und Rückgabe",
            save: {
                _ = try await session.api.record("/shop/settings", .put, draft.data())
                await saved()
            }
        ) {
            ForEach($draft.rates) { $rate in
                let key = rate.id
                Section {
                    HStack {
                        TextField("Versandprofil", text: $rate.name)
                        OrderArrows(ids: draft.rates.map(\.id), id: key) { draft.rates.swapAt($0, $1) }
                        Button("Entfernen", systemImage: "trash", role: .destructive) {
                            draft.rates.removeAll { $0.id == key }
                        }.labelStyle(.iconOnly)
                    }
                    Picker("Versandart", selection: $rate.method) {
                        Text("Post").tag("post")
                        Text("Express").tag("express")
                        Text("Abholung").tag("pickup")
                    }
                    TextField("Ländercodes", text: $rate.countries, prompt: Text("CH, DE, AT"))
                    TextField("Lieferzeit", text: $rate.delay)
                    if rate.method != "pickup" {
                        TextField("Grundpreis", text: $rate.price)
                        TextField("Je angefangenes Kilogramm", text: $rate.perKg)
                        TextField("Kostenlos ab", text: $rate.free)
                    }
                }
            }
            Button("Versandprofil hinzufügen", systemImage: "plus") { draft.rates.append(DeliveryRate()) }.disabled(
                draft.rates.count >= 24)
            Section {
                Toggle("Kostenloser Versand für Mitglieder", isOn: $draft.free)
                if draft.collection { TextField("Hinweise zur Abholung", text: $draft.pickup, axis: .vertical) }
                TextField("Rückgabebedingungen", text: $draft.returns, axis: .vertical).lineLimit(2...6)
            }
            Section {
                Toggle("Absenderadresse auf Etiketten", isOn: $draft.hasSender)
                if draft.hasSender { DestinationForm(address: $draft.sender) }
            }
        }
    }
}
