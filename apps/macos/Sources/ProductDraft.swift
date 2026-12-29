import Foundation

struct ProductDraft {
    static let kinds = ["file", "file_bundle", "license_key", "physical", "custom"]
    static let names = [
        "file": "Datei", "file_bundle": "Dateipaket", "license_key": "Lizenzschlüssel", "physical": "Versandprodukt",
        "custom": "Einzelanfertigung",
    ]
    let row: Record
    var name: String
    var summary: String
    var kind: String
    var cover: String
    var files: [Record]
    var live: Bool
    var access: OfferAccess
    var goods: ShopGoods
    var basePrice: String
    var stock: Bool { kind == "physical" || kind == "custom" }
    var digital: Bool { kind == "file" || kind == "file_bundle" }
    var kinds: [String] {
        guard row.exists else { return Self.kinds }
        let original = row["kind"].string
        if ["physical", "custom"].contains(original) { return ["physical", "custom"] }
        if !row["sold"].bool { return ["file", "file_bundle", "license_key"] }
        return original == "license_key" ? ["license_key"] : ["file", "file_bundle"]
    }
    init(_ row: Record) {
        self.row = row
        name = row.name
        summary = row["description"].string
        kind = row["kind"].string.nonempty ?? "file"
        cover = row["cover"]["media_id"].string
        files = row["files"].array
        live = row["status"].string == "published"
        access = OfferAccess(row)
        goods = ShopGoods(row["goods"])
        basePrice = row["prices"].array.first.map { Market.input($0["amount_minor"].number) } ?? ""
    }
    func data(currency: String) throws -> [String: Any] {
        guard kinds.contains(kind), name.marketLength(1, 60), summary.marketLength(0, 2000) else {
            throw EditFailure(
                "Überprüfe die Produktart, den Namen mit bis zu 60 Zeichen und die Beschreibung mit bis zu 2 000 Zeichen."
            )
        }
        var values: [String: Any] = [
            "kind": kind, "name": name.trimmedMarketText, "status": live ? "published" : "draft",
        ]
        values["description"] = summary.trimmedMarketText.nonempty as Any? ?? NSNull()
        if cover != row["cover"]["media_id"].string { values["cover_media_id"] = cover.nonempty as Any? ?? NSNull() }
        if stock {
            values["goods"] = try goods.data(custom: kind == "custom")
            var price = PostPrice(currency: currency)
            price.amount = basePrice
            if live || !basePrice.trimmedMarketText.isEmpty {
                values["prices"] = [try price.data()]
            } else if !row["prices"].array.isEmpty {
                values["prices"] = [Any]()
            }
        } else {
            if live && !access.prices.contains(where: { $0.currency == currency }) {
                throw EditFailure("Füge vor der Veröffentlichung einen Preis in " + currency + " hinzu.")
            }
            values.merge(try access.changes()) { $1 }
            if live && kind == "license_key" && row["license_keys_left"].number + row["license_keys_used"].number == 0 {
                throw EditFailure("Speichere zuerst einen Entwurf und füge danach Lizenzschlüssel hinzu.")
            }
            let ids = files.map(\.id)
            guard ids.count <= 20, Set(ids).count == ids.count, kind != "file" || ids.count <= 1 else {
                throw EditFailure("Für mehrere Dateien wählst du ein Dateipaket mit höchstens 20 Dateien.")
            }
            if live && digital && files.isEmpty { throw EditFailure("Füge vor der Veröffentlichung eine Datei hinzu.") }
            if digital && ids != row["files"].array.map(\.id) { values["file_media_ids"] = ids }
        }
        return values
    }
}

struct ShopVariant: Identifiable {
    var id: String
    var name: String
    var sku: String
    var warehouse: String
    var capacity: Int
    var price: String
    var image: String
    init(_ row: Record = Record()) {
        id = row.id.nonempty ?? UUID().uuidString.lowercased()
        name = row.name
        sku = row["sku"].string
        warehouse = row["warehouse"].string
        capacity = row.exists ? row["capacity"].number : 1
        price = row["price"].exists ? Market.input(row["price"].number) : ""
        image = row["image"].string
    }
    func data() throws -> [String: Any] {
        guard name.marketLength(1, 80), sku.marketLength(0, 60), warehouse.marketLength(0, 60),
            (0...100000).contains(capacity)
        else { throw EditFailure("Prüfe den Variantennamen, die Artikelnummer, das Lager und die Stückzahl.") }
        return [
            "id": id, "name": name.trimmedMarketText, "sku": sku.trimmedMarketText,
            "warehouse": warehouse.trimmedMarketText,
            "capacity": capacity, "price": try ShopGoods.optionalPrice(price),
            "image": image.nonempty as Any? ?? NSNull(),
        ]
    }
}

struct ShopOption: Identifiable {
    let id: String
    var label: String
    var kind: String
    var required: Bool
    var choices: String
    var extra: String
    init(_ row: Record = Record()) {
        id = row.id.nonempty ?? UUID().uuidString.lowercased()
        label = row["label"].string
        kind = row["kind"].string.nonempty ?? "text"
        choices = row["choices"].array.map(\.string).joined(separator: "\n")
        required = row["required"].bool
        extra = Market.input(row["extra"].number)
    }
    func data() throws -> [String: Any] {
        let items =
            kind == "choice"
            ? choices.split(whereSeparator: \.isNewline).compactMap { String($0).trimmedMarketText.nonempty } : []
        guard label.marketLength(1, 80), kind != "choice" || !items.isEmpty, items.count <= 30,
            items.allSatisfy({ $0.marketLength(1, 80) })
        else {
            throw EditFailure("Gib der Personalisierung einen Namen und bei Auswahlfeldern 1 bis 30 Wahlmöglichkeiten.")
        }
        return [
            "id": id, "label": label.trimmedMarketText, "kind": kind, "required": required, "choices": items,
            "extra": try ShopGoods.surcharge(extra),
        ]
    }
}

struct ShopGoods {
    var materials: String
    var care: String
    var dimensions: String
    var grams: Int
    var days: Int
    var gallery: [String]
    var video: String
    var variants: [ShopVariant]
    var options: [ShopOption]
    var mode: String
    var release: Date?
    var tier: String
    var membersOnly: Bool
    var early: Int
    var discount: Int
    var sale: String
    var collection: String
    var posts: Set<String>
    init(_ row: Record) {
        materials = row["materials"].string
        care = row["care"].string
        dimensions = row["dimensions"].string
        grams = row.exists ? row["grams"].number : 100
        days = row["days"].number
        gallery = row["gallery"].array.map(\.string)
        video = row["video"].string
        variants = row["variants"].array.map(ShopVariant.init)
        if !row.exists {
            var first = ShopVariant()
            first.name = "Standard"
            variants = [first]
        }
        options = row["options"].array.map(ShopOption.init)
        mode = row["mode"].string.nonempty ?? "stock"
        release = row["release"].string.apiDate
        tier = row["box_tier"].string
        membersOnly = row["members_only"].bool
        early = row["early_hours"].number
        discount = row["discount"].number
        sale = row["sale"].exists ? Market.input(row["sale"].number) : ""
        collection = row["collection"].string
        posts = Set(row["posts"].array.map(\.string))
    }
    static func optionalPrice(_ price: String) throws -> Any {
        guard let value = price.trimmedMarketText.nonempty else { return NSNull() }
        guard let cents = CreatorOptions.price(value) else {
            throw EditFailure("Gib einen Preis zwischen 1 und 1 000 mit höchstens zwei Nachkommastellen ein.")
        }
        return cents
    }
    static func surcharge(_ input: String) throws -> Int {
        let value = input.trimmedMarketText.replacingOccurrences(of: ",", with: ".")
        guard value.range(of: "^[0-9]{1,4}([.][0-9]{1,2})?$", options: .regularExpression) != nil,
            let amount = Decimal(string: value, locale: Locale(identifier: "en_US_POSIX")), amount <= 1000
        else {
            throw EditFailure("Der Zuschlag muss zwischen 0 und 1 000 liegen.")
        }
        return NSDecimalNumber(decimal: amount * 100).intValue
    }
    func data(custom: Bool) throws -> [String: Any] {
        let effective = custom ? "made" : (mode == "made" ? "stock" : mode)
        guard materials.marketLength(0, 800), care.marketLength(0, 800), dimensions.marketLength(0, 120),
            (1...100000).contains(grams), (0...365).contains(days), collection.marketLength(0, 60),
            (0...720).contains(early), (0...90).contains(discount), posts.count <= 50, gallery.count <= 8
        else { throw EditFailure("Prüfe die Warenangaben, das Gewicht, die Lieferzeit und den Mitgliederrabatt.") }
        guard video.isEmpty || video.range(of: "^[A-Za-z0-9_-]{11}$", options: .regularExpression) != nil else {
            throw EditFailure("Gib die elf Zeichen der YouTube-Video-ID ein.")
        }
        guard (1...80).contains(variants.count), Set(variants.map(\.id)).count == variants.count, options.count <= 12,
            Set(options.map(\.id)).count == options.count,
            effective != "unique" || (variants.count == 1 && variants[0].capacity <= 1)
        else {
            throw EditFailure(
                "Ein Einzelstück hat eine Variante mit höchstens einem Exemplar. Erlaubt sind maximal 80 Varianten und 12 Personalisierungen."
            )
        }
        guard tier.isEmpty || (effective != "unique" && options.isEmpty) else {
            throw EditFailure("Monatspakete sind nur für Waren ohne Personalisierung und ohne Einzelstücke möglich.")
        }
        var data: [String: Any] = [
            "materials": materials, "care": care, "dimensions": dimensions, "grams": grams, "days": days,
            "gallery": gallery, "video": video, "mode": effective, "members_only": membersOnly, "early_hours": early,
            "discount": discount, "collection": collection, "posts": posts.sorted(),
        ]
        data["variants"] = try variants.map { try $0.data() }
        data["options"] = try options.map { try $0.data() }
        data["sale"] = try Self.optionalPrice(sale)
        data["release"] = release?.ISO8601Format() as Any? ?? NSNull()
        data["box_tier"] = tier.nonempty as Any? ?? NSNull()
        return data
    }
}
