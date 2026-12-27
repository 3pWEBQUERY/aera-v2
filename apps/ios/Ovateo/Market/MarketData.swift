import Foundation

enum Market {
    static let currencies = ["CHF", "EUR", "USD"]
    static let fields = [
        ("streamer", "Streaming"), ("video", "Video"), ("podcast", "Podcast"), ("music", "Musik"),
        ("art", "Kunst"), ("photography", "Fotografie"), ("writing", "Schreiben"), ("gaming", "Gaming"),
        ("education", "Bildung"), ("coaching", "Coaching"), ("fitness", "Fitness"),
        ("community", "Community"), ("other", "Sonstiges")
    ]
    static func field(_ key: String) -> String { fields.first { $0.0 == key }?.1 ?? key }
    static func status(_ key: String) -> String {
        ["draft": "Entwurf", "open": "Offen", "closed": "Geschlossen", "hidden": "Ausgeblendet",
         "archived": "Archiviert", "submitted": "Eingereicht", "shortlisted": "Engere Auswahl",
         "selected": "Ausgewählt", "ordered": "Beauftragt", "withdrawn": "Zurückgezogen"][key]
            ?? Record(["status": key]).status
    }
    static func delivery(_ days: Int) -> String { days == 1 ? "1 Tag" : "\(days) Tage" }
    static func money(_ amount: Int, _ currency: String) -> String {
        (Decimal(amount) / 100).formatted(.currency(code: currency).presentation(.isoCode).locale(Locale(identifier: "de_CH")))
    }
    static func minor(_ value: String) -> Int? {
        let raw = value.trimmedMarketText
        guard raw.range(of: #"^[0-9]{1,6}([.,][0-9]{1,2})?$"#, options: .regularExpression) != nil else { return nil }
        let parts = raw.split { $0 == "," || $0 == "." }
        guard let units = parts.first.flatMap({ Int($0) }) else { return nil }
        let cents = parts.count == 2 ? Int((String(parts[1]) + "0").prefix(2)) ?? 0 : 0
        let amount = units * 100 + cents
        return amount > 0 ? amount : nil
    }
    static func input(_ amount: Int) -> String { String(format: "%d.%02d", amount / 100, amount % 100) }
    static var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = .gmt
        return calendar
    }
    static func day(_ date: Date) -> String { String(date.ISO8601Format().prefix(10)) }
    static func date(_ day: String) -> Date? { (day + "T00:00:00Z").apiDate }
    static func deadline(_ day: String) -> String {
        guard let date = date(day) else { return day }
        var style = Date.FormatStyle.dateTime.day().month(.abbreviated).year().locale(Locale(identifier: "de_CH"))
        style.timeZone = .gmt
        return date.formatted(style)
    }
    static func dates(now: Date = .now) -> ClosedRange<Date> {
        let start = calendar.startOfDay(for: now)
        return start...start.addingTimeInterval(366 * 86_400)
    }
    static func detail(_ id: String, thread: String? = nil) -> String {
        Routes.query("/me/partnerships", [("campaign", id), ("thread", thread)])
    }
    static func share(_ id: String) -> URL {
        Routes.sponsoring.appending(path: "kampagnen").appending(queryItems: [.init(name: "id", value: id)])
    }
}

extension String {
    var trimmedMarketText: String { trimmingCharacters(in: .whitespacesAndNewlines) }
    func marketLength(_ min: Int, _ max: Int) -> Bool {
        !contains("\0") && (min...max).contains(trimmedMarketText.utf16.count)
    }
}

struct MarketFilter: Equatable {
    var text = ""
    var field = ""
    var currency = ""
    var limit = ""
    var days = 0
    var sort = "deadline"
    static var packages: Self { Self(currency: "CHF", sort: "price") }
    var valid: Bool {
        text.marketLength(0, 80) && (limit.isEmpty || (!currency.isEmpty && Market.minor(limit) != nil))
    }
    func path(packages: Bool) -> String {
        var query: [(String, String?)] = [
            ("q", text.trimmedMarketText), ("field", field), ("currency", currency),
            (packages ? "max_minor" : "minimum", Market.minor(limit).map(String.init)),
            (packages ? "order" : "sort", sort)
        ]
        if packages && days > 0 { query.append(("days", String(days))) }
        return Routes.query(packages ? "/sponsoring/packages" : "/sponsoring/campaigns", query)
    }
}

struct MarketListing: Codable, Equatable {
    var brand = ""
    var title = ""
    var field = ""
    var brief = ""
    var deliverables = ""
    var rights = ""
    var budget = 0
    var currency = "CHF"
    var deadline = Market.day(Date.now.addingTimeInterval(14 * 86_400))

    var valid: Bool {
        brand.marketLength(2, 80) && title.marketLength(2, 100)
            && [brand, title].allSatisfy { $0.rangeOfCharacter(from: .newlines) == nil }
            && brief.marketLength(20, 1600) && deliverables.marketLength(5, 650) && rights.marketLength(3, 450)
            && Market.fields.contains { $0.0 == field } && Market.currencies.contains(currency)
            && (1...99_999_999).contains(budget) && validDeadline
    }
    var validDeadline: Bool { Market.date(deadline).map { Market.dates().contains($0) } ?? false }
}

struct BrandCampaign: Decodable, Identifiable {
    let id, state: String
    let revision, available: Int
    let count: Int?
    let listing: MarketListing

    private enum Keys: CodingKey { case id, state, revision, available, count }
    init(from decoder: Decoder) throws {
        let data = try decoder.container(keyedBy: Keys.self)
        id = try data.decode(String.self, forKey: .id)
        state = try data.decode(String.self, forKey: .state)
        revision = try data.decode(Int.self, forKey: .revision)
        available = try data.decode(Int.self, forKey: .available)
        count = try data.decodeIfPresent(Int.self, forKey: .count)
        listing = try MarketListing(from: decoder)
    }
    var writable: Bool { !["hidden", "archived"].contains(state) }
    var remaining: String { Market.money(available, listing.currency) }
}

struct PartnershipActivity: Decodable {
    var brand = false
    var creator = false
    var unread: Bool { brand || creator }
}
struct MarketPage<Item: Decodable & Identifiable>: Decodable {
    let items: [Item]
    let more: Bool
}
struct PartnershipWorkspace: Decodable {
    struct Entry: Decodable, Identifiable {
        let row: BrandCampaign
        let unread: Bool
        let state, updated: String
        var id: String { row.id }
    }
    struct Report: Decodable, Identifiable {
        let row: BrandCampaign
        let reasons: [String]
        var id: String { row.id }
    }
    let staff, creator, more: Bool
    let items: [Entry]
    let reports: [Report]
}
struct PitchOffer: Decodable, Identifiable, Equatable {
    let packageId, packageTitle: String
    let days, amount: Int
    var id: String { packageId }
}
struct EpisodePlacement: Decodable {
    struct Totals: Decodable {
        let votes, saved, completed, goal: Int?
    }
    struct Episode: Decodable, Identifiable {
        let id, title: String
        let version: Int
        let live, ended: Bool
        let proposed, approved: String?
        let totals: Totals?
    }
    let options: [Episode]
    let linked: Episode?
    let eligible: Bool
}

struct BrandProposal: Decodable, Identifiable {
    struct Order: Decodable { let id, state: String; let due: String? }
    struct Candidate: Decodable, Identifiable { let id, date, state: String }
    struct Note: Decodable { let fromBrand: Bool; let body, date: String }
    let id, name, handle, state, pitch, created, updated: String
    let packageId, packageTitle: String
    let revision, days, amount, noteCount: Int
    let current, unread: Bool
    let lastByBrand: Bool?
    let order: Order?
    let placement: EpisodePlacement?
    let notes: [Note]
    let candidates: [Candidate]
    var status: String {
        if let order { return order.state == "open" ? "Auftrag offen" : Market.status(order.state) }
        return Market.status(state)
    }
    var pending: Bool { ["submitted", "shortlisted"].contains(state) }
    var active: Bool { pending || state == "selected" }
    var discussion: Bool { ["shortlisted", "selected"].contains(state) }
    func canSelect(_ row: BrandCampaign) -> Bool { row.writable && pending && current && amount <= row.available }
    func price(_ row: BrandCampaign) -> String { Market.money(amount, row.listing.currency) }
}
struct MarketDetail: Decodable {
    let row: BrandCampaign
    let owner, canApply, creator, reported: Bool
    let offers: [PitchOffer]
    let proposals: [BrandProposal]
    var archiveBlocked: Bool {
        proposals.contains { $0.state == "selected" || ["open", "accepted", "delivering"].contains($0.order?.state ?? "") }
    }
}

enum MarketAction {
    enum Campaign: String { case publish, close, archive, delete, hide, clear }
    enum Decision: String { case shortlist, select, decline, withdraw, read }
    case save(MarketListing, prior: BrandCampaign?)
    case campaign(Campaign, BrandCampaign)
    case apply(String, PitchOffer, String)
    case decide(Decision, String, BrandProposal)
    enum Credit: String { case suggestEpisode, approveEpisode, removeEpisode }
    case credit(Credit, String, BrandProposal, EpisodePlacement.Episode)
    case link(String, BrandProposal, String)
    case note(String, BrandProposal, String)
    case report(String, String)

    func payload() throws -> [String: Any] {
        func proposal(_ action: String, _ id: String, _ p: BrandProposal) -> [String: Any] {
            ["action": action, "campaign": id, "proposal": p.id, "revision": p.revision]
        }
        switch self {
        case let .save(data, prior):
            let encoded = try JSONEncoder().encode(data)
            var body: [String: Any] = ["action": "save", "prior": NSNull(), "data": try JSONSerialization.jsonObject(with: encoded)]
            if let prior { body["prior"] = ["id": prior.id, "revision": prior.revision] as [String: Any] }
            return body
        case let .campaign(action, row):
            var body: [String: Any] = ["action": action.rawValue, "campaign": row.id, "revision": row.revision]
            if action == .publish { body["authorized"] = true }
            return body
        case let .apply(id, offer, pitch):
            return ["action": "apply", "campaign": id, "package_id": offer.id, "package_title": offer.packageTitle,
                    "amount": offer.amount, "days": offer.days, "pitch": pitch.trimmedMarketText]
        case let .decide(action, id, p):
            return proposal(action.rawValue, id, p)
        case let .credit(action, id, p, episode):
            var body = proposal(action.rawValue, id, p)
            body["episode"] = episode.id
            if action != .removeEpisode { body["version"] = episode.version }
            return body
        case let .link(id, p, request):
            var body = proposal("link", id, p)
            body["request"] = request
            return body
        case let .note(id, p, text):
            var body = proposal("note", id, p)
            body["body"] = text.trimmedMarketText
            return body
        case let .report(id, reason):
            return ["action": "report", "campaign": id, "reason": reason.trimmedMarketText]
        }
    }
}

extension API {
    @discardableResult
    func manage(_ action: MarketAction, key: String? = nil) async throws -> String {
        let result = try await record("/sponsoring/manage", .post, action.payload(), key: key)
        guard UUID(uuidString: result.id) != nil else { throw APIError.unexpected }
        return result.id
    }
}
