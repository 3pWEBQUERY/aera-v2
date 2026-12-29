import Foundation

/// Translate only documented web parameters. Neither a raw query nor a URL supplied by a
/// visitor may select a server endpoint or trigger a write.
struct StudioPageQuery: Equatable {
    let path: String
    private let values: [String: String]
    static let paymentKinds = ["subscription", "post", "product", "tip", "paid_message", "message_unlock",
        "request", "booking", "group_session", "gift", "bundle", "pass", "question", "course"]
    static let languages = ["de","en","es","fr","it","nl","pt"]
    static let audienceKeys = ["status","stufe","monate","sinkt","kauf","produkt","suche"]
    private static let parameters: [String:[String]] = [
        "/studio":["tage"], "/studio/aktivitaet":["cursor"],
        "/studio/beitraege":["status","suche","cursor"], "/studio/kommentare":["filter","cursor"],
        "/studio/einnahmen":["art","zeit","cursor"], "/studio/forum/auswertung":["forum","tage"],
        "/studio/sprachen":["ziel"], "/studio/links":["teil","seite"],
        "/studio/erweiterungen":["bereich"], "/studio/serien":["start"],
        "/studio/vereinsheft":["book","at","view"], "/studio/design":["profil","profilfehler"],
        "/studio/kanaele":["verknuepft","fehler"], "/studio/discord":["discord"],
        "/studio/anfragen":["cursor"], "/studio/anfragen/angebote/neu":["art"],
        "/studio/calls":["cursor"], "/studio/calls/gruppen":["cursor"], "/studio/postfach":["filter"],
        "/studio/mitglieder":audienceKeys + ["cursor"], "/studio/rundnachrichten":["cursor"],
        "/studio/rundnachrichten/neu":audienceKeys, "/seite":["auszahlung","aufgabe"]
    ]
    init(_ path: String = "") { self.init(url: URL(string: path)) }
    init(url: URL?) {
        path = url?.path ?? ""
        let query = FanLink(url)
        var map = [String:String]()
        for name in Self.parameters[path] ?? [] {
            guard let value = query[name], !value.unicodeScalars.contains(where: CharacterSet.controlCharacters.contains),
                value.utf8.count <= (name == "cursor" ? 1024 : 512) else { continue }
            switch name {
            case "suche": map[name] = String(value.prefix(120)); continue
            case "status":
                let options = path == "/studio/beitraege" ? ["draft","scheduled","published","archived"] :
                    ["active","past_due","paused","canceled","follower"]
                guard options.contains(value) else { continue }
            case "filter":
                let options = path == "/studio/postfach" ? ["unread","unanswered","paid","due_soon"] :
                    ["unbeantwortet","verborgen","gesperrt"]
                guard options.contains(value) else { continue }
            case "zeit": guard ["month","last","year"].contains(value) else { continue }
            case "art":
                guard path == "/studio/einnahmen" ? Self.paymentKinds.contains(value) : value == "sponsoring" else { continue }
            case "ziel": guard Self.languages.contains(value) else { continue }
            case "bereich": guard ["sponsoring","api"].contains(value) else { continue }
            case "teil": guard ["inhalt","aussehen","teilen","anfragen","auswertung"].contains(value) else { continue }
            case "seite": guard value.range(of: #"^[a-z0-9][a-z0-9-]{0,79}$"#,options:.regularExpression) != nil else { continue }
            case "tage": guard ["7","30","90"].contains(value) || (path == "/studio/forum/auswertung" && value == "365") else { continue }
            case "forum","stufe","produkt","book","at": guard UUID(uuidString: value) != nil else { continue }
            case "view": guard value == "photos" else { continue }
            case "start": guard value == "1" else { continue }
            case "kauf": guard ["any","none"].contains(value) else { continue }
            case "monate": guard let n = Int(value), (1...120).contains(n) else { continue }
            case "sinkt": guard value == "true" else { continue }
            case "profil": guard value.range(of: #"^[A-Za-z0-9_-]{43}$"#, options:.regularExpression) != nil else { continue }
            case "profilfehler","verknuepft","fehler","discord","aufgabe","auszahlung":
                guard value.range(of: #"^[a-zA-Z0-9_-]{1,60}$"#, options:.regularExpression) != nil else { continue }
            default: break
            }
            map[name] = value
        }
        if map["book"] == nil { map["at"] = nil }
        values = map
    }
    subscript(_ key: String) -> String { values[key] ?? "" }
    var link: String { Routes.query(path,(Self.parameters[path] ?? []).map { ($0, values[$0]) }) }
    var memberFilter: Record {
        var data = [String:Any]()
        for (key, name) in [("status","status"),("stufe","tier_id"),("produkt","product_id"),("kauf","purchase"),("suche","query")] {
            if let value = values[key] { data[name] = value }
        }
        if let months = Int(self["monate"]) { data["min_months"] = months }
        if self["sinkt"] == "true" { data["at_risk"] = true }
        return Record(data)
    }
    static func payments(kind: String, period: String, zone: TimeZone, today: Date = .now) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = zone
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.calendar = calendar
        formatter.timeZone = zone
        formatter.dateFormat = "yyyy-MM-dd"
        var from: Date?, to: Date?
        if period == "year" { from = calendar.dateInterval(of: .year, for: today)?.start }
        if let first = calendar.dateInterval(of: .month, for: today)?.start {
            if period == "month" { from = first }
            if period == "last" {
                from = calendar.date(byAdding: .month, value: -1, to: first)
                to = calendar.date(byAdding: .day, value: -1, to: first)
            }
        }
        return Routes.query("/payments", [("kind",paymentKinds.contains(kind) ? kind : nil),
            ("from",from.map(formatter.string)), ("to",to.map(formatter.string))])
    }
}

extension String {
    /// Replace an existing cursor when loading more from a paged web address.
    func studioCursor(_ cursor: String?) -> String {
        guard let cursor = cursor?.nonempty, var components = URLComponents(string: self) else { return self }
        var query = components.queryItems?.filter { $0.name != "cursor" } ?? []
        query.append(URLQueryItem(name: "cursor", value: cursor))
        components.queryItems = query
        return (components.string ?? self).replacingOccurrences(of: "+", with: "%2B")
    }
}

extension StudioPageQuery {
    func prefill(_ action: StudioAction, locale: Locale) -> StudioAction {
        var result = action
        if action.operation == "post /broadcasts", !memberFilter.object.isEmpty {
            result.seed = action.seed.setting("filter", memberFilter.object)
        } else if action.operation == "post /request-types", self["art"] == "sponsoring" {
            let language = locale.language.languageCode?.identifier ?? "de"
            let fields: [[String:Any]] = [
                ("brand", "short", true, "Marke oder Unternehmen"),
                ("brief", "long", true, "Was soll der Beitrag zeigen und wen möchtest du erreichen?"),
                ("site", "link", false, "Produktseite oder Briefing"),
                ("timing", "short", false, "Gewünschter Zeitraum")
            ].map { ["id": $0.0, "type": $0.1, "required": $0.2, "label": MacLanguage.text($0.3, language)] }
            result.seed = action.seed.setting("kind", "other").setting("title", MacLanguage.text("Gesponserter Beitrag", language))
                .setting("fields", fields).setting("delivery_days", 7)
        }
        return result
    }
}
