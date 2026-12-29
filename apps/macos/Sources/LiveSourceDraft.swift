import SwiftUI

struct LiveThresholds {
    var values: [String: String] = [:]
    static let currencies = ["CHF", "EUR", "USD"]
    init(_ row: Record) {
        for item in row["min_amounts"].array {
            values[item["currency"].string] = Market.input(item["amount_minor"].number)
        }
    }
    func payload() throws -> [[String: Any]] {
        try Self.currencies.compactMap { code -> [String: Any]? in
            guard let text = values[code]?.trimmedMarketText.nonempty else { return nil }
            let normalized = text.replacingOccurrences(of: ",", with: ".")
            guard normalized.range(of: "^[0-9]{1,4}([.][0-9]{1,2})?$", options: .regularExpression) != nil,
                let value = Decimal(string: normalized, locale: Locale(identifier: "en_US_POSIX")),
                value > 0 && value <= 1000
            else { throw EditFailure("Gib einen Betrag an.") }
            return ["currency": code, "amount_minor": NSDecimalNumber(decimal: value * 100).intValue]
        }
    }
}

struct LiveAlertRule: Identifiable {
    static let events = [
        "tip", "new_member", "purchase", "channel_follow", "channel_sub", "channel_gift", "channel_cheer",
    ]
    static func name(_ event: String) -> String {
        [
            "tip": "Trinkgeld", "new_member": "Mitgliedschaft", "purchase": "Kauf", "channel_follow": "Follower",
            "channel_sub": "Abo", "channel_gift": "Geschenkte Abos", "channel_cheer": "Bits und Kicks",
        ][event] ?? event
    }
    let id: String
    var text, image, sound: String
    var minimum: LiveThresholds
    var count, milliseconds: Int
    var enabled: Bool
    init(_ row: Record) {
        id = row["event"].string
        enabled = row["enabled"].bool
        text = row["message_template"].string
        image = row["image_media_id"].string
        sound = row["sound_media_id"].string
        minimum = LiveThresholds(row)
        milliseconds = row["duration_ms"].number
        count = max(1, row["min_count"].number)
    }
    var example: String {
        var value = text
        for (key, replacement) in [
            "name": "Noa", "betrag": "CHF 5", "amount": "CHF 5", "plattform": "Twitch", "platform": "Twitch",
            "anzahl": "10", "count": "10",
        ] {
            value = value.replacingOccurrences(of: "{" + key + "}", with: replacement, options: .caseInsensitive)
        }
        return value
    }
    func payload() throws -> [String: Any] {
        guard text.marketLength(1, 200) else { throw EditFailure("Schreib einen Text.") }
        guard Self.events.contains(id), (2000...30000).contains(milliseconds), (1...1_000_000).contains(count),
            [image, sound].allSatisfy({ $0.isEmpty || UUID(uuidString: $0) != nil })
        else { throw APIError.unexpected }
        return [
            "event": id, "enabled": enabled, "message_template": text.trimmedMarketText, "duration_ms": milliseconds,
            "min_count": count, "min_amounts": try minimum.payload(),
            "image_media_id": image.nonempty as Any? ?? NSNull(),
            "sound_media_id": sound.nonempty as Any? ?? NSNull(),
        ]
    }
}

struct LiveSourceDraft: Identifiable {
    let id = UUID()
    let original: String
    let overlay: Bool
    var name, kind, period, position: String
    var background, ink: Color
    var transparent, show: Bool
    var count, volume: Int
    var rules: [LiveAlertRule]
    init(overlay: Bool, row: Record = Record()) {
        self.overlay = overlay
        original = row.id
        name = row.name
        kind = row["kind"].string.nonempty ?? "recent"
        period = row["period"].string.nonempty ?? "month"
        count = row["item_count"].exists ? row["item_count"].number : 5
        let design = row["design"]
        position = design["position"].string.nonempty ?? "middle"
        volume = design["volume"].exists ? design["volume"].number : 60
        transparent = design.exists && !design["background"].exists
        background = StudioColors.color(design["background"].string.nonempty ?? "#14161b")
        ink = StudioColors.color(design["color"].string, fallback: .white)
        show = !design.exists || design[overlay ? "show_amount" : "show_message"].bool
        rules = row["rules"].array.map(LiveAlertRule.init)
    }
    func payload() throws -> [String: Any] {
        guard name.marketLength(1, 60) else { throw EditFailure("Gib einen Namen ein.") }
        var data: [String: Any] = ["name": name.trimmedMarketText]
        var design: [String: Any] = [
            "background": transparent ? NSNull() as Any : StudioColors.hex(background), "color": StudioColors.hex(ink),
        ]
        if overlay {
            guard ["recent", "top", "goal"].contains(kind), ["day", "week", "month", "all"].contains(period),
                (1...10).contains(count)
            else { throw APIError.rejected }
            data["kind"] = kind
            data["period"] = period
            data["item_count"] = count
            design["show_amount"] = show
        } else {
            guard (0...100).contains(volume), ["top", "middle", "bottom"].contains(position),
                Set(rules.map(\.id)).count == rules.count
            else { throw APIError.rejected }
            design["position"] = position
            design["volume"] = volume
            design["show_message"] = show
            // New widgets get all seven server-localised rules. An update preserves even disabled rules.
            if !original.isEmpty { data["rules"] = try rules.map { try $0.payload() } }
        }
        data["design"] = design
        return data
    }
    @MainActor func save(_ api: API) async throws -> Record {
        let path = overlay ? "/overlay-widgets" : "/alert-widgets"
        return try await api.record(
            original.isEmpty ? path : path + "/" + original.segment, original.isEmpty ? .post : .put, payload())
    }
}

struct LiveModerationDraft {
    var approval: Bool
    var speech: Bool
    var minimum: LiveThresholds
    init(_ settings: Record) {
        approval = settings["approval"].bool
        speech = settings["read_aloud"].bool
        minimum = LiveThresholds(settings)
    }
    @MainActor func save(_ api: API) async throws -> Record {
        try await api.record(
            "/stream-messages/settings", .put,
            ["approval": approval, "read_aloud": speech, "min_amounts": try minimum.payload()])
    }
}

enum LiveSourceAction {
    case test(String, String)
    case repeatEvent(String)
    case rotate(String, Bool)
    case remove(String, Bool)
    case moderator(Bool)
    case decide(String, Bool)
    @MainActor func perform(_ api: API) async throws -> Record {
        switch self {
        case .test(let id, let event):
            guard LiveAlertRule.events.contains(event) else { throw APIError.rejected }
            do {
                return try await api.record("/alert-widgets/" + id.segment + "/test", .post, ["event": event])
            } catch APIError.service(_, "alert_offline") { throw EditFailure("OBS ist nicht verbunden.") }
        case .repeatEvent(let id): return try await api.record("/alert-events/" + id.segment + "/repeat", .post)
        case .rotate(let id, let overlay):
            return try await api.record(
                (overlay ? "/overlay-widgets/" : "/alert-widgets/") + id.segment + "/rotate-token", .post)
        case .remove(let id, let overlay):
            return try await api.record((overlay ? "/overlay-widgets/" : "/alert-widgets/") + id.segment, .delete)
        case .moderator(let enable):
            return try await api.record("/stream-messages/moderator-link", enable ? .post : .delete)
        case .decide(let id, let approve):
            return try await api.record("/stream-messages/" + id.segment + "/decision", .post, ["approve": approve])
        }
    }
}
