import Foundation

/// These reads use the same server-side visitor simulation as the website editor.
/// No visitor session, visit event, clicks, checkout or contact transport is created.
struct LinkPreviewSource: Equatable {
    let handle: String
    let slug: String
    let audience: PreviewAudience
    var profilePath: String {
        audience.path("/creators/" + handle.segment, [("page", "links"), ("slug", slug)])
    }
    var postsPath: String { audience.path("/creators/" + handle.segment + "/posts", [("limit", "3")]) }

    @MainActor func load(_ session: Session, scope: DeskScope) async throws -> (Record, [Record]) {
        guard scope.isOwner, scope == DeskScope(session.member), !handle.segment.isEmpty,
              slug.isEmpty || LinkStudioRoute.valid(slug) else { throw APIError.rejected }
        let profile = try await session.api.record(profilePath)
        try Task.checkCancellation()
        guard scope == DeskScope(session.member), profile["creator"]["handle"].string == handle else {
            throw APIError.rejected
        }
        let posts = try await session.api.record(postsPath)
        try Task.checkCancellation()
        guard scope == DeskScope(session.member) else { throw APIError.rejected }
        return (profile, Array(posts.items.prefix(3)))
    }
}

/// Keep the transient search index detached from the editor. It deliberately contains no
/// lock passcodes, hidden targets, booking locations, draft contacts or arbitrary API fields.
struct LinkPreviewDirectory {
    struct Item: Identifiable {
        let id: String
        let kind: String
        let data: Record
        let searchable: String
        let savable: Bool
    }
    struct Group: Identifiable {
        let id: String
        let kind: String
        let title: String
        let half: Bool
        var entries: [Item]
    }
    enum Filter: String, CaseIterable {
        case all = "Alle", offers = "Angebote", shop = "Shop", posts = "Beiträge", saved = "Gespeichert"
        var kind: String {
            switch self {
            case .offers: "offers"
            case .shop: "shop"
            case .posts: "posts"
            default: ""
            }
        }
    }

    let groups: [Group]
    let profiles: [String]
    let tools: Bool
    var canSave: Bool { tools && groups.contains { $0.entries.contains(where: \.savable) } }
    var canFind: Bool {
        tools && (groups.reduce(0) { $0 + $1.entries.count } >= 4 || groups.contains { $0.kind == "folder" })
    }
    var filters: [Filter] {
        guard tools, canSave || canFind else { return [] }
        return Filter.allCases.filter { value in
            if value == .saved { return canSave }
            return value == .all || (groups.count > 1 && groups.contains { $0.kind == value.kind })
        }
    }
    func count(_ saved: Set<String>) -> Int {
        groups.flatMap(\.entries).filter { $0.savable && saved.contains($0.id) }.count
    }
    static func normalized(_ value: String) -> String {
        value.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "en_US_POSIX"))
    }

    /// Half-width links occupy a shared row only while the entire directory is visible.
    func rows(query: String, selection: Filter, saved: Set<String>) -> [[Group]] {
        let words = Self.normalized(canFind ? query : "").split(whereSeparator: \.isWhitespace)
        let active: Filter = filters.contains(selection) ? selection : .all
        var rows = [[Group]]()
        for var group in groups {
            if !active.kind.isEmpty && group.kind != active.kind { continue }
            let title = Self.normalized(group.title)
            group.entries = group.entries.filter { entry in
                guard active != .saved || (entry.savable && saved.contains(entry.id)) else { return false }
                return words.allSatisfy { title.contains($0) || entry.searchable.contains($0) }
            }
            guard !group.entries.isEmpty else { continue }
            if group.half, active == .all, words.isEmpty, rows.last?.count == 1, rows.last?.first?.half == true {
                rows[rows.count - 1].append(group)
            } else { rows.append([group]) }
        }
        return rows
    }

    static func visible(_ content: Record, now: Date) -> Bool {
        if let start = content["from"].string.apiDate, start > now { return false }
        if let end = content["until"].string.apiDate, end <= now { return false }
        return true
    }

    static func host(_ url: String) -> String {
        guard let parts = URLComponents(string: url.contains("://") ? url : "https://" + url),
              let scheme = parts.scheme, ["http", "https"].contains(scheme), let host = parts.host else { return "" }
        return host.hasPrefix("www.") ? String(host.dropFirst(4)) : host
    }
    static func price(_ record: Record, kind: String, currency: String) -> String {
        let prices = record["prices"].array.filter { kind != "tiers" || $0["billing_interval"].string == "month" }
        let selected = prices.first { $0["currency"].string == currency } ?? prices.first
        return selected?.money ?? record.money
    }
    private static func item(_ source: Record, kind: String, id: String, save: Bool, terms: [String]) -> Item {
        let words = terms + [source.name, source["note"].string, source["description"].string,
                             source["benefits"].array.map(\.string).joined(separator: " ")]
        return Item(id: id, kind: kind, data: source, searchable: normalized(words.joined(separator: " ")), savable: save)
    }

    init(blocks: [Record], page: Record, posts: [Record], tools: Bool, publicPage: Bool = false, now: Date = .now) {
        self.tools = tools
        let creator = page["creator"]
        let currency = creator["default_currency"].string
        var results = [Group]()
        var networks = [String]()
        for section in blocks where section["is_visible"].bool {
            let kind = section["kind"].string
            let id = section.id
            let data = section["content"]
            guard !id.isEmpty, kind != "header", LinkPageBlocks.names[kind] != nil,
                  Self.visible(data, now: now) else { continue }
            let label = data["title"].string
            let entries = data["items"].array
            func add(_ group: String, _ title: String, _ items: [Item], half: Bool = false) {
                guard !items.isEmpty else { return }
                results.append(Group(id: id + "/" + group, kind: group, title: title, half: half, entries: items))
            }
            switch kind {
            case "socials":
                networks += entries.filter { !$0["url"].string.isEmpty }.map { $0["network"].string }
            case "offers":
                func cards(_ keys: [String]) -> [Item] {
                    keys.flatMap { key in
                        page[key].array.compactMap { row -> Item? in
                            let price = Self.price(row, kind: key, currency: currency)
                            if key == "passes", price.isEmpty { return nil }
                            return Self.item(row, kind: key, id: id + "/" + key + "/" + row.id,
                                             save: true, terms: [price, row["hours"].string])
                        }
                    }
                }
                var offers = cards(["tiers", "passes", "request_offers", "call_offers", "group_offers"])
                if page["tips_enabled"].bool {
                    offers.append(Self.item(creator, kind: "tip", id: id + "/tip", save: true,
                                            terms: [String(localized: "Trinkgeld")]))
                }
                add("offers", label, offers)
                add("shop", "", cards(["bundles", "products"]))
            case "posts":
                add(kind, label, posts.prefix(3).map { post in
                    Self.item(post, kind: kind, id: id + "/" + post.id, save: true, terms: [])
                })
            case "folder":
                let items = entries.enumerated().compactMap { n, entry -> Item? in
                    let host = Self.host(entry["url"].string)
                    guard !host.isEmpty, !entry.name.isEmpty else { return nil }
                    let row = Record(["title": entry.name, "note": entry["note"].string.nonempty ?? host])
                    return Self.item(publicPage ? entry : row, kind: kind, id: id + "/" + (entry.id.nonempty ?? String(n)),
                                     save: true, terms: [host])
                }
                add(kind, label, items)
            default:
                var object = data.object
                var terms = [LinkPageBlocks.names[kind] ?? ""]
                let lock = data["lock"].string
                if kind == "link" || kind == "spotlight" || kind == "embed" {
                    let host = Self.host(data["url"].string)
                    guard (publicPage && !lock.isEmpty) || (!host.isEmpty && (lock != "code" || !data["code"].string.isEmpty)) else { continue }
                    if lock.isEmpty || (lock == "follow" && creator["following"].bool) {
                        object["host"] = host
                        terms.append(host)
                    }
                    object["url"] = nil
                    object["code"] = nil
                }
                if kind == "booking" { object["place"] = nil; object["items"] = nil }
                if kind == "form" { object["items"] = nil }
                if kind == "text" { terms.append(data["text"].string) }
                if kind == "spotlight" { terms.append(data["label"].string) }
                if ["faq","quotes","dates","pictures","compare"].contains(kind) {
                    let items = kind == "dates" ? LinkElements.upcoming(entries, now: now) : entries
                    let complete = items.filter { item in
                        switch kind {
                        case "faq": return !item.name.isEmpty && !item["answer"].string.isEmpty
                        case "quotes": return !item["quote"].string.isEmpty
                        case "pictures", "compare": return item["image"].exists
                        default: return true
                        }
                    }
                    guard !complete.isEmpty, kind != "compare" || complete.count == 2 else { continue }
                    object["items"] = complete.map(\.raw)
                    for row in complete {
                        terms += ["question", "answer", "quote", "author", "title", "place", "alt"].map { row[$0].string }
                    }
                }
                let entry = Self.item(publicPage ? data : Record(object), kind: kind, id: id + "/block",
                    save: kind == "spotlight" || (kind == "link" && lock.isEmpty), terms: terms)
                add(kind, "", [entry], half: kind == "link" && data["layout"].string == "half")
            }
        }
        groups = results
        profiles = networks
    }

    /// Use valid rows from an unfinished list, without mutating its fields or applying a save.
    static func materialize(_ field: StudioField) -> Record? {
        guard field.child("is_visible")?.flag == true, let content = field.child("content") else { return nil }
        var result = [String: Any]()
        do {
            for property in content.children {
                if property.key == "items" {
                    let items = property.children.compactMap { item -> Any? in
                        guard let value = try? item.value() else { return nil }
                        return pictured(Record(value)).raw
                    }
                    result["items"] = items
                } else {
                    result[property.key] = try property.value()
                }
            }
        } catch { return nil }
        let id = field.child("id")?.text.nonempty ?? field.id.uuidString
        return Record(["id": id, "kind": field.text, "is_visible": true, "content": pictured(Record(result)).raw])
    }

    private static func pictured(_ row: Record) -> Record {
        let key = row["image_media_id"].string
        guard UUID(uuidString: key) != nil else { return row }
        var copy = row.object
        copy["image"] = ["url": "/v1/images/" + key + "/display", "alt": row["alt"].string]
        return Record(copy)
    }
}
