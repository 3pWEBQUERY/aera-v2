import SwiftUI

/// The page editor and its public counterpart share the same section order and navigation model.
/// API content is deliberately restricted to the documented home-page elements.
enum HomeKind: String, CaseIterable, Identifiable {
    case header, about, offers, shop, courses, posts, events, faq
    case start, goal, wishlist, recommendations, link
    static let sections: [Self] = [.header, .about, .offers, .shop, .courses, .posts, .events, .faq]
    static let targets: [Self] = [
        .start, .goal, .wishlist, .posts, .offers, .shop, .courses, .events, .about, .faq, .recommendations, .link,
    ]
    var id: String { rawValue }
    var title: String {
        switch self {
        case .header: "Kopfbereich"
        case .start: "Start"
        case .goal: "Finanzierungsziel"
        case .wishlist: "Wunschliste"
        case .posts: "Beiträge"
        case .offers: "Angebote"
        case .shop: "Shop"
        case .courses: "Kurse"
        case .events: "Termine"
        case .about: "Über mich"
        case .faq: "Häufige Fragen"
        case .recommendations: "Empfehlungen"
        case .link: "Externer Link"
        }
    }
    var icon: String {
        switch self {
        case .header: "menubar.rectangle"
        case .start: "house"
        case .goal: "target"
        case .wishlist: "gift"
        case .posts: "doc.richtext"
        case .offers: "star"
        case .shop: "bag"
        case .courses: "graduationcap"
        case .events: "calendar"
        case .about: "text.alignleft"
        case .faq: "questionmark.bubble"
        case .recommendations: "person.2"
        case .link: "arrow.up.right"
        }
    }
    var offers: [OfferKind] {
        switch self {
        case .shop: [.products, .bundles]
        case .courses: [.courses]
        case .offers: [.tiers, .passes, .requests, .calls, .groups]
        default: []
        }
    }
}

struct HomeTab: Equatable, Identifiable {
    let id = UUID()
    let kind: HomeKind
    var title = ""
    var url = ""
    init(_ kind: HomeKind, title: String = "", url: String = "") {
        self.kind = kind
        self.title = title
        self.url = url
    }
    init?(_ row: Record) {
        guard let kind = HomeKind(rawValue: row["kind"].string), HomeKind.targets.contains(kind) else { return nil }
        self.init(kind, title: row["title"].string, url: row["url"].string)
    }
    var address: URL? {
        let raw = url.trimmedMarketText
        let value = raw.contains("://") ? raw : "https://" + raw
        guard let link = MacTextFormat.address(value), link.host?.contains(".") == true,
            link.absoluteString.utf16.count <= 1600
        else { return nil }
        return link
    }
    func data() throws -> [String: String] {
        let label = title.trimmedMarketText
        guard label.utf16.count <= 40 else { throw EditFailure("Ein Menütitel darf höchstens 40 Zeichen haben.") }
        var result = ["kind": kind.rawValue]
        if let label = label.nonempty { result["title"] = label }
        if kind == .link {
            guard let address, !label.isEmpty else {
                throw EditFailure("Externe Links brauchen einen Titel und eine gültige Webadresse.")
            }
            result["url"] = address.absoluteString
        }
        return result
    }
}

struct HomeEntry: Equatable, Identifiable {
    let id = UUID()
    var title: String
    var answer: String
    var day: Date
    init(_ row: Record = Record()) {
        title = row.text("question", "title")
        answer = row["answer"].string
        day = (row["date"].string + "T12:00:00Z").apiDate ?? .now
    }
    var date: String { String(day.ISO8601Format().prefix(10)) }
    func data(_ kind: HomeKind) throws -> [String: String] {
        let name = title.trimmedMarketText
        if kind == .events {
            guard (1...120).contains(name.utf16.count) else {
                throw EditFailure("Gib jedem Termin einen Titel mit höchstens 120 Zeichen.")
            }
            return ["title": name, "date": date]
        }
        let answer = answer.trimmedMarketText
        guard name.utf16.count <= 200, answer.utf16.count <= 2000 else {
            throw EditFailure("Fragen dürfen 200 und Antworten 2 000 Zeichen umfassen.")
        }
        return ["question": name, "answer": answer]
    }
}

struct HomePart: Equatable, Identifiable {
    let id: String
    let kind: HomeKind
    var visible: Bool
    var title: String
    var text: String
    var entries: [HomeEntry]
    var name: String { title.trimmedMarketText.nonempty ?? kind.title }
    init(_ kind: HomeKind, _ row: Record = Record()) {
        self.kind = kind
        id = row.id.nonempty ?? UUID().uuidString.lowercased()
        visible = !row["is_visible"].exists || row["is_visible"].bool
        let content = row["content"]
        title = content["title"].string
        text = content["text"].string
        entries = content["items"].array.map { HomeEntry($0) }
    }
    var limit: Int { kind == .events ? 50 : 30 }
    func data(header: [String: Any]) throws -> [String: Any] {
        var content = [String: Any]()
        if kind == .header {
            content = header
        } else {
            guard title.trimmedMarketText.utf16.count <= 60 else {
                throw EditFailure("Kürze den Abschnittstitel auf höchstens 60 Zeichen.")
            }
            content["title"] = title.trimmedMarketText.nonempty
            if kind == .about {
                guard text.trimmedMarketText.utf16.count <= 4000 else {
                    throw EditFailure("Kürze den Abschnitt „Über mich“ auf 4 000 Zeichen.")
                }
                content["text"] = text.trimmedMarketText
            }
            if kind == .events || kind == .faq {
                guard entries.count <= limit else { throw EditFailure("Dieser Abschnitt hat zu viele Einträge.") }
                content["items"] = try entries.map { try $0.data(kind) }
            }
        }
        return ["id": id, "kind": kind.rawValue, "is_visible": visible, "content": content]
    }
}

struct HomeLayout: Equatable {
    let version: String
    var sections: [HomePart]
    var automatic: Bool
    var hidden: Bool
    var tabs: [HomeTab]
    private let unknown: Bool
    init(_ page: Record) {
        version = page["updated_at"].string
        let rows = page["sections"].array
        sections = rows.compactMap { item in
            guard let kind = HomeKind(rawValue: item["kind"].string), HomeKind.sections.contains(kind) else {
                return nil
            }
            return HomePart(kind, item)
        }
        let header = rows.first { $0["kind"].string == "header" }?["content"] ?? Record()
        automatic = !header["menu"].exists
        hidden = header["menu_hidden"].bool
        tabs = header["menu"].array.compactMap(HomeTab.init)
        unknown = sections.count != rows.count || tabs.count != header["menu"].array.count
        if sections.isEmpty { sections = [HomePart(.header)] }
    }
    var missing: [HomeKind] { HomeKind.sections.filter { kind in !sections.contains(where: { $0.kind == kind }) } }
    mutating func move(_ id: String, by delta: Int) {
        guard let i = sections.firstIndex(where: { $0.id == id }), i > 0, i + delta > 0,
            sections.indices.contains(i + delta)
        else { return }
        sections.swapAt(i, i + delta)
    }
    func body() throws -> [String: Any] {
        guard !version.isEmpty, !unknown, sections.first?.kind == .header,
            Set(sections.map(\.kind)).count == sections.count,
            Set(sections.map(\.id)).count == sections.count,
            sections.allSatisfy({ HomeKind.sections.contains($0.kind) })
        else {
            throw EditFailure("Die Seite enthält unbekannte oder doppelte Abschnitte. Lade die aktuelle Version.")
        }
        var head = [String: Any]()
        if hidden { head["menu_hidden"] = true }
        if !automatic {
            let local = tabs.map(\.kind).filter { $0 != .link }
            guard tabs.count <= 24, Set(local).count == local.count else {
                throw EditFailure(
                    "Im Menü sind höchstens 24 Einträge möglich. Jedes interne Ziel darf einmal vorkommen.")
            }
            head["menu"] = try tabs.map { try $0.data() }
        }
        return ["updated_at": version, "sections": try sections.map { try $0.data(header: head) }]
    }
    func menu(_ parts: [HomePart], banner: Bool) -> [HomeTab] {
        guard !hidden, !automatic || (banner && !parts.isEmpty) else { return [] }
        let defaults =
            [HomeTab(.start, title: HomeKind.start.title)]
            + parts.filter { $0.kind != .header && $0.visible }.map { HomeTab($0.kind, title: $0.name) }
        if automatic { return defaults }
        return tabs.compactMap { entry in
            if entry.kind == .link { return entry.address == nil || entry.title.isEmpty ? nil : entry }
            guard let item = defaults.first(where: { $0.kind == entry.kind }) else { return nil }
            var value = entry
            if value.title.isEmpty { value.title = item.title }
            return value
        }
    }
    func published(_ data: Record, now: Date = .now) -> [HomePart] {
        let today = String(now.ISO8601Format().prefix(10))
        var active = [HomePart]()
        if data["funding_goal"].exists { active.append(HomePart(.goal)) }
        let list = data["wishlist"]
        if list["enabled"].bool && (!list["items"].array.isEmpty || list["suggestions"].bool) {
            active.append(HomePart(.wishlist))
        }
        for var part in sections where part.visible {
            switch part.kind {
            case .about: if part.text.trimmedMarketText.isEmpty { continue }
            case .posts: if data["post_count"].number <= 0 { continue }
            case .offers, .shop, .courses:
                guard
                    (part.kind == .offers && data["tips_enabled"].bool)
                        || part.kind.offers.contains(where: { !data[$0.rawValue].array.isEmpty })
                else { continue }
            case .events, .faq:
                let events = part.kind == .events
                part.entries = part.entries.filter {
                    events ? $0.date >= today : !$0.title.isEmpty && !$0.answer.isEmpty
                }
                if part.entries.isEmpty { continue }
            default: continue
            }
            active.append(part)
        }
        if !data["recommendations"].array.isEmpty { active.append(HomePart(.recommendations)) }
        return active
    }
}
