import SwiftUI
import UniformTypeIdentifiers

// Only compiled-in operations can construct an editor. The server supplies values, never UI or verbs.
struct StudioAction: Identifiable {
    let id = UUID()
    let title: String
    let operation: String
    let path: String
    var seed = Record()
    var message: String?
    var destructive = false
    var method: HTTPMethod { HTTPMethod(rawValue: String(operation.prefix { $0 != " " }).uppercased())! }
    var schema: Record { Self.catalog[operation] }
    static let catalog: Record = {
        guard let url = Bundle.main.url(forResource: "StudioForms", withExtension: "json"),
            let value = try? Record(data: Data(contentsOf: url))
        else { return Record() }
        return value
    }()

    func allowed(_ team: Member.Team?) -> Bool {
        guard schema.exists else { return false }
        guard let team else { return true }
        guard !DeskScope.recognizedRoles.isDisjoint(with: team.roles) else { return false }
        return schema["team"].array.contains { $0.string == "any" || team.roles.contains($0.string) }
    }

    func fields() -> StudioField {
        var data = seed.object
        if StudioAudience.isBroadcast(operation), seed["filter"].object.isEmpty { data["filter"] = nil }
        if seed["published"].exists == false, seed["status"].exists {
            data["published"] = seed["status"].string == "published"
        }
        for (target, key) in [
            "file_media_ids": "files", "media_ids": "attachments", "post_ids": "posts",
            "product_ids": "products", "course_ids": "courses", "tier_ids": "tiers",
        ] where data[target] == nil && seed[key].exists {
            data[target] = seed[key].array.map { $0.text("media_id", "id") }
        }
        for name in ["cover", "avatar", "logo", "image", "og_image"] where !seed[name].id.isEmpty {
            data[name + "_media_id"] = seed[name].id
        }
        if seed["media"].exists {
            if !seed["media"].id.isEmpty { data["media_id"] = seed["media"].id }
            data["media"] = seed["media"].array.map { entry in
                var copy = entry.object
                if copy["media_id"] == nil { copy["media_id"] = entry.text("id").nonempty ?? entry["media"].id }
                return copy
            }
        }
        if seed["poll"]["options"].exists {
            var poll = seed["poll"].object
            poll["options"] = seed["poll"]["options"].array.map { $0.string.nonempty ?? $0.text("text", "label") }
            data["poll"] = poll
        }
        if operation == "put /discord/roles" { data["items"] = seed["mappings"].raw }
        if operation == "post /wishlist/items" && !seed["image"].id.isEmpty { data["media_id"] = seed["image"].id }
        if operation == "put /collections/:id" && !seed["posts"].array.isEmpty && !seed["post_ids"].exists {
            data["post_ids"] = seed["posts"].array.map(\.id)
        }
        if seed["credit"].exists { data["credit_minor"] = seed["credit"]["amount_minor"].raw }
        let root = StudioField(schema["body"], Record(data), path: path)
        if operation == "patch /admin/reports/:id" && seed.id.isEmpty {
            for field in root.children where seed[field.key].exists { field.edited = true }
        }
        if operation == "patch /admin/users/:id" && seed["birth_date_locked"].bool {
            root.children.removeAll { $0.key == "birth_date" }
        }
        if operation == "post /admin/creators/:id/review", let decision = root.child("decision") {
            decision.options.removeAll { $0 == seed["review_status"].string }
            decision.text = decision.options.first ?? ""
        }
        if operation == "patch /media/:id" && seed["kind"].string != "video" {
            root.children.removeAll { $0.key != "alt_text" }
        }
        if operation == "patch /shop/orders/:id", let state = root.child("status") {
            state.options = Self.shippingChoices(seed)
        }
        return root
    }

    static func shippingChoices(_ row: Record) -> [String] {
        let current = row["status"].string
        let pickup = row["details"]["pickup"].bool
        let next = [
            "new": ["making", "ready", "sent"], "making": ["ready", "sent"], "ready": ["sent", "done"],
            "sent": ["done"], "return_requested": ["return_approved", "done"], "return_approved": ["returned"],
            "review": ["making", "ready"],
        ]
        return [current]
            + (next[current] ?? []).filter {
                !(pickup && $0 == "sent") && !(current == "ready" && $0 == "done" && !pickup)
            }
    }

    func payload(_ root: StudioField) throws -> [String: Any]? {
        guard schema["body"].exists else { return nil }
        if operation == "patch /pages/links", let sections = root.child("sections"), sections.changed {
            try LinkPageBlocks.validate(sections)
        }
        var body = [String: Any]()
        for field in root.children where field.applicable {
            if method == .patch && !field.changed && !field.required && field.key != "updated_at" { continue }
            body[field.key] = try field.value()
        }
        if operation.hasSuffix("/refund"), seed["gross_minor"].exists,
           let amount = body["amount_minor"] as? Int, amount > AdminDecision.remaining(seed) {
            throw EditFailure("Der Betrag übersteigt den erstattbaren Restbetrag.")
        }
        if operation == "post /admin/creators/:id/review", body["decision"] as? String == "rejected",
           body["reason"] == nil { throw EditFailure("Bitte gib eine Begründung ein.") }
        if StudioAudience.isBroadcast(operation) { _ = try StudioAudience.filter(root) }
        if method == .patch && body.isEmpty { throw EditFailure("Es gibt keine Änderungen zum Speichern.") }
        return body
    }
}

struct EditFailure: LocalizedError {
    let errorDescription: String?
    init(_ text: String) { errorDescription = text }
}

@Observable final class StudioField: Identifiable {
    let id = UUID()
    let schema: Record
    let path: String
    let key: String
    let original: Record
    @ObservationIgnored weak var parent: StudioField?
    var options: [String]
    var enabled = false
    var edited = false
    var text = ""
    var flag = false
    var date = Date.now
    var children: [StudioField] = []
    var type: String { schema["type"].string }
    var nullable: Bool { schema["nullable"].bool }
    var required: Bool { schema["required"].bool }
    var changed: Bool { edited || children.contains(where: \.changed) }
    var isDate: Bool { ["date", "date-time"].contains(schema["format"].string) }
    var scaled: Bool {
        key.hasSuffix("_minor") || key.hasSuffix("_bps")
            || ["price", "free_from", "per_kg", "extra", "sale"].contains(key) && type == "integer"
    }
    var title: String { DeskText.label(key) + (key.hasSuffix("_bps") ? " (%)" : "") }
    var applicable: Bool {
        guard path == "/promo-codes", key.hasSuffix("_id") else { return true }
        return parent?.child("applies_to")?.text == String(key.dropLast(3))
    }
    var automatic: Bool {
        if path == "/fm/studio" && key == "book" { return true }
        if path == "/fm/studio" && ["book", "stand", "seat", "entry", "challenge", "round"].contains(key) && original.exists
        {
            return true
        }
        if key == "revision" && original.exists || key == "version" && original.exists { return true }
        if key == "id" && !path.contains("campaign") { return true }
        return schema["fixed"].exists || type == "null" || key == "updated_at"
    }
    var variants: [Record] { schema["choices"].array }
    var branching: Bool { type == "object" || type == "array" || type == "variant" }
    var selectable: Bool { (!required || nullable) && (branching || isDate || type == "boolean") }
    var childLabel: String {
        for name in ["name", "title", "label", "question", "text", "kind", "currency", "weekday", "type"] {
            if let value = child(name)?.text.nonempty { return DeskText.label(value) }
        }
        return type == "variant" ? DeskText.label(text) : title
    }
    func child(_ name: String) -> StudioField? { children.first { $0.key == name } }

    init(_ config: Record, _ source: Record, path: String, key: String? = nil) {
        schema = config
        self.path = path
        self.key = key ?? config["key"].string
        original = source
        let input = source.exists ? source : config["initial"]
        options = config["values"].array.map(Self.render)
        enabled = source.exists || (required && !nullable) || self.key.isEmpty
        text = Self.render(input)
        if !input.exists && required && !nullable { text = options.first ?? "" }
        if let fixed = Self.render(config["fixed"]).nonempty { text = fixed }
        flag = input.exists ? input.bool : ["is_visible", "comments_enabled"].contains(self.key)
        if isDate {
            date = input.string.apiDate ?? (input.string + "T12:00:00Z").apiDate ?? .now
        }
        if self.key == "id" && automatic && required && text.isEmpty { text = UUID().uuidString.lowercased() }
        if scaled && input.exists { text = NSDecimalNumber(decimal: Decimal(input.number) / 100).stringValue }
        switch type {
        case "variant":
            let match = input[config["discriminator"].string].string
            choose(match.nonempty ?? variants.first?["kind"].string ?? "", value: input)
        case "object":
            children = config["children"].array.map { StudioField($0, input[$0["key"].string], path: path) }
        case "array":
            children = input.array.map { StudioField(config["item"], $0, path: path, key: self.key) }
        default: break
        }
        for child in children { child.parent = self }
    }

    static func render(_ item: Record) -> String {
        if let number = item.raw as? NSNumber { return number.stringValue }
        return item.string
    }
    func choose(_ kind: String, value: Record = Record()) {
        text = kind
        let picked = variants.first { $0["kind"].string == kind }
        children = (picked?["children"].array ?? []).map { StudioField($0, value[$0["key"].string], path: path) }
        for child in children { child.parent = self }
    }
    func append() {
        let field = StudioField(schema["item"], Record(), path: path, key: key)
        field.enabled = true
        field.parent = self
        children.append(field)
        edited = true
        enabled = true
    }
    static func day(_ date: Date) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: date)
    }
    func value() throws -> Any? {
        if schema["fixed"].exists { return schema["fixed"].raw }
        if key == "updated_at" { return original.exists ? original.raw : nil }
        if isDate && !edited && original.exists { return original.raw }
        if path == "/fm/studio" && key == "book" && !original.exists && !required { return nil }
        if selectable && !enabled { return nullable && (required || edited) ? NSNull() : nil }
        let error = EditFailure("Prüfe die Eingabe für „" + title + "“.")
        switch type {
        case "null": return required ? NSNull() : nil
        case "boolean": return key == "at_risk" && !flag ? nil : flag
        case "object", "variant":
            var result = [String: Any]()
            if type == "variant" {
                guard variants.contains(where: { $0["kind"].string == text }) else { throw error }
                result[schema["discriminator"].string] = text
            }
            for field in children { result[field.key] = try field.value() }
            return result
        case "array":
            guard children.count >= schema["minItems"].number else { throw error }
            return try children.map { field -> Any in
                guard let item = try field.value() else { throw error }
                return item
            }
        default: break
        }
        if isDate { return schema["format"].string == "date" ? Self.day(date) : date.ISO8601Format() }
        let raw = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if raw.isEmpty {
            if nullable && (required || edited || original.exists) { return NSNull() }
            if !required { return nil }
            if type != "string" || schema["minLength"].number > 0 || !options.isEmpty || schema["format"].exists {
                throw error
            }
        }
        if !options.isEmpty && !options.contains(raw) { throw error }
        if type == "integer" || type == "number" {
            let number = raw.replacingOccurrences(of: ",", with: ".")
            guard number.range(of: #"^-?[0-9]+(\.[0-9]+)?$"#, options: .regularExpression) != nil,
                let decimal = Decimal(string: number, locale: Locale(identifier: "en_US_POSIX"))
            else { throw error }
            let parsed = NSDecimalNumber(decimal: scaled ? decimal * 100 : decimal)
            if let low = schema["minimum"].raw as? NSNumber, parsed.doubleValue < low.doubleValue { throw error }
            if let high = schema["maximum"].raw as? NSNumber, parsed.doubleValue > high.doubleValue { throw error }
            if type == "integer" {
                guard Decimal(parsed.intValue) == parsed.decimalValue else { throw error }
                return parsed.intValue
            }
            return parsed
        }
        if schema["format"].string == "uuid" && UUID(uuidString: raw) == nil { throw error }
        if raw.utf16.count < schema["minLength"].number
            || (schema["maxLength"].exists && raw.utf16.count > schema["maxLength"].number)
        {
            throw error
        }
        return raw
    }
}
