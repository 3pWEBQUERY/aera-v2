import SwiftUI

struct PostGate: Identifiable, Equatable {
    let id = UUID()
    var kind: String
    var tier: String
    var available: Date?
    init(kind: String = "public", tier: String = "", available: Date? = nil) {
        self.kind = kind
        self.tier = tier
        self.available = available
    }
    init(_ source: Record) {
        kind = source["kind"].string
        tier = source["tier_id"].string
        available = source["available_from"].string.apiDate
    }
    func immediate(_ now: Date) -> Bool { available.map { $0 <= now } ?? true }
    func includes(_ role: String, now: Date) -> Bool {
        immediate(now)
            && (kind == "public" || (kind == "follower" && role != "visitor") || (kind == "tier" && tier == role))
    }
    func data(_ now: Date) throws -> [String: Any] {
        guard ["public", "follower", "tier", "purchase"].contains(kind), kind != "tier" || UUID(uuidString: tier) != nil
        else {
            throw EditFailure("Wähle eine gültige Mitgliedsstufe.")
        }
        var row: [String: Any] = ["kind": kind]
        if kind == "tier" { row["tier_id"] = tier }
        if let available, available > now, kind != "purchase" { row["available_from"] = available.ISO8601Format() }
        return row
    }
}

struct PostPrice: Identifiable, Equatable {
    let id = UUID()
    var currency: String
    var flexible: Bool
    var amount: String
    var suggestion: String
    init(_ row: Record = Record(), currency: String = "CHF") {
        self.currency = row["currency"].string.nonempty ?? currency
        flexible = row["model"].string == "pay_what_you_want"
        amount = row["amount_minor"].exists ? Market.input(row["amount_minor"].number) : ""
        suggestion = row["suggested_minor"].exists ? Market.input(row["suggested_minor"].number) : ""
    }
    func data() throws -> [String: Any] {
        guard Market.currencies.contains(currency), let amount = CreatorOptions.price(amount.trimmedMarketText) else {
            throw EditFailure("Gib einen Preis zwischen 1 und 1 000 mit höchstens zwei Nachkommastellen ein.")
        }
        var result: [String: Any] = [
            "currency": currency, "model": flexible ? "pay_what_you_want" : "fixed", "amount_minor": amount,
            "billing_interval": "once",
        ]
        if flexible && !suggestion.trimmedMarketText.isEmpty {
            guard let suggested = CreatorOptions.price(suggestion.trimmedMarketText), suggested >= amount else {
                throw EditFailure("Der Preisvorschlag muss mindestens dem Mindestpreis entsprechen.")
            }
            result["suggested_minor"] = suggested
        }
        return result
    }
}

struct PublicationAccess {
    var gates: [PostGate]
    var prices: [PostPrice]
    var visibility: String
    var rules: StudioField?
    var open: Bool { gates.contains { $0.kind == "public" && $0.immediate(.now) } }
    var purchase: Bool { !open && gates.contains { $0.kind == "purchase" } }
    var email: Bool { gates.contains { $0.kind != "purchase" } }
    init(_ data: Record) {
        gates = data["access"].array.map(PostGate.init)
        // An elapsed early-access window leaves the public rule in effect.
        if gates.contains(where: { $0.kind == "public" && $0.available != nil && $0.immediate(.now) }) {
            gates = [PostGate()]
        }
        if gates.isEmpty { gates = [PostGate()] }
        prices = data["prices"].array.map { PostPrice($0) }
        visibility = data["locked_visibility"].string.nonempty ?? "blurred"
        let action = StudioAction(title: "Verkaufsregeln", operation: "post /posts", path: "/posts", seed: data)
        rules = action.fields().child("sales_rules")
    }
    func request(now: Date = .now, template: Bool = false, complete: Bool = true) throws -> [String: Any] {
        let active = template ? gates.filter { $0.immediate(now) } : gates
        let keys = active.map { $0.kind == "tier" ? $0.tier : $0.kind }
        guard !active.isEmpty, active.count <= 50, Set(keys).count == active.count,
            active.contains(where: { $0.immediate(now) })
        else {
            throw EditFailure("Jeder Zugang darf nur einmal vorkommen. Mindestens ein Zugang muss sofort gelten.")
        }
        if active.count > 1 && active.contains(where: { $0.kind == "public" && $0.immediate(now) }) {
            throw EditFailure(
                "Öffentlicher Sofortzugang würde alle anderen Regeln aufheben. Entferne ihn oder stelle ein späteres Datum ein."
            )
        }
        var result: [String: Any] = ["access": try active.map { try $0.data(now) }, "locked_visibility": visibility]
        let paid = active.contains { $0.kind == "purchase" }
        guard
            !paid
                || ((!complete || !prices.isEmpty) && prices.count <= 3
                    && Set(prices.map(\.currency)).count == prices.count)
        else {
            throw EditFailure("Lege einen Preis für den Einzelkauf fest. Jede Währung darf nur einmal vorkommen.")
        }
        let entered = prices.filter {
            complete || !$0.amount.trimmedMarketText.isEmpty || !$0.suggestion.trimmedMarketText.isEmpty
        }
        result["prices"] = paid ? try entered.map { try $0.data() } : []
        var conditions: [String: Any]
        if let rules, !rules.changed, rules.original.exists {
            conditions = rules.original.object
        } else {
            conditions = try rules?.value() as? [String: Any] ?? [:]
        }
        if template {
            conditions.removeValue(forKey: "intro_price")
            conditions.removeValue(forKey: "offer_ends_at")
        }
        if Record(conditions)["free_after_days"].exists && active.contains(where: { $0.kind == "public" }) {
            throw EditFailure(
                "Wähle entweder eine Freigabe nach Tagen oder ein festes Datum für den öffentlichen Zugang.")
        }
        result["sales_rules"] = conditions
        return result
    }
}

struct PublicationPoll: Equatable {
    var question = ""
    var choices = ["", ""]
    var multiple = false
    var closes: Date?
    var votes: [Int] = []
    var voted: Bool { votes.contains { $0 > 0 } }
    init(_ data: Record = Record()) {
        guard data.exists else { return }
        question = data["question"].string
        multiple = data["multiple_choice"].bool
        closes = data["closes_at"].string.apiDate
        choices = data["options"].array.map { $0.text("label", "text").nonempty ?? $0.string }
        votes = data["options"].array.map { $0["votes"].number }
    }
    func data(start: Date, original: Self?) throws -> [String: Any] {
        let values = choices.map(\.trimmedMarketText).filter { !$0.isEmpty }
        guard question.marketLength(1, 200), (2...10).contains(values.count), Set(values).count == values.count,
            values.allSatisfy({ $0.marketLength(1, 100) })
        else {
            throw EditFailure(
                "Die Umfrage braucht eine Frage und zwei bis zehn unterschiedliche Antworten mit je höchstens 100 Zeichen."
            )
        }
        if let original,
            original.voted
                && (values != original.choices || multiple != original.multiple || question != original.question)
        {
            throw EditFailure("Nach der ersten Abstimmung kannst du nur noch die Frist ändern.")
        }
        var row: [String: Any] = [
            "question": question.trimmedMarketText, "multiple_choice": multiple, "options": values,
        ]
        if let closes {
            guard closes == original?.closes || closes > start else {
                throw EditFailure("Die Umfrage muss nach der Veröffentlichung enden.")
            }
            row["closes_at"] = closes.ISO8601Format()
        } else {
            row["closes_at"] = NSNull()
        }
        return row
    }
}

struct PublicationFile: Identifiable {
    let id: String
    let name: String
    let kind: String
    let status: String
    var title: String
    var cover: String?
    var locked: Bool
    var details: Bool
    init(_ item: Record, open: Bool) {
        let asset = item["media"].exists ? item["media"] : item
        id = asset.id
        name = asset.text("file_name", "name", "title").nonempty ?? DeskText.label(asset["kind"].string)
        kind = asset["kind"].string
        status = asset["status"].string
        title = item["title"].string
        cover = item["cover_media_id"].string.nonempty
        locked = open || item["is_locked"].bool
        details = !item["show_file_details"].exists || item["show_file_details"].bool
    }
    func data(open: Bool) throws -> [String: Any] {
        guard UUID(uuidString: id) != nil, title.trimmedMarketText.utf16.count <= 200 else {
            throw EditFailure("Überprüfe den Dateinamen und die Mediendatei.")
        }
        var item: [String: Any] = ["media_id": id, "is_locked": !open && locked, "show_file_details": details]
        if let title = title.trimmedMarketText.nonempty { item["title"] = title }
        if let cover, ["video", "audio"].contains(kind) { item["cover_media_id"] = cover }
        return item
    }
}

extension API {
    func publicationRows(_ route: String) async throws -> [Record] {
        var rows = [Record]()
        var cursor: String?
        var seen = Set<String>()
        repeat {
            try Task.checkCancellation()
            var path = route + (route.contains("?") ? "&" : "?") + "limit=100"
            if let cursor { path += "&cursor=" + cursor.segment }
            let result = try await record(path)
            rows += result.items
            cursor = result["next_cursor"].string.nonempty
            if let cursor, !seen.insert(cursor).inserted { throw APIError.unexpected }
        } while cursor != nil
        return rows
    }
}

struct PublicationTarget: Identifiable {
    let id = UUID()
    var post: Record?
    var planned: Date?
}

@MainActor @Observable final class Publication {
    var source: Record?
    let identity = UUID().uuidString
    var title: String
    var blocks: [WritingBlock]
    var files: [PublicationFile]
    var link: String
    var poll: PublicationPoll?
    var sale: PublicationAccess
    var preview: StudioField?
    var tags: String
    var collections: Set<String>
    var lockMessage: String
    var comments: Bool
    var email: Bool
    var schedule: Bool
    var date: Date
    var ready = false
    var issue: String?
    var busy = false
    var tiers = [Record]()
    var groups = [Record]()
    var templates = [Record]()
    var creator = Record()
    var unavailable = [String]()
    var published: Bool { source?["published_at"].exists == true || source?["status"].string == "published" }
    var scheduled: Bool { source?["status"].string == "scheduled" }
    var currency: String { creator["default_currency"].string.nonempty ?? "CHF" }
    var characters: Int { blocks.reduce(0) { $0 + $1.text.utf16.count } }

    init(_ target: PublicationTarget) {
        source = target.post
        let row = target.post ?? Record()
        title = row["title"].string
        let initialSale = PublicationAccess(row)
        sale = initialSale
        let open = initialSale.open
        blocks = WritingBlock.read(row["blocks"].array, open: open)
        files = row["media"].array.map { PublicationFile($0, open: open) }
        link = row["link_url"].string
        poll = row["poll"].exists ? PublicationPoll(row["poll"]) : nil
        tags = row["tags"].array.map(\.string).joined(separator: ", ")
        collections = Set(row["collection_ids"].array.map(\.string))
        lockMessage = row["lock_message"].string
        comments = !row["comments_enabled"].exists || row["comments_enabled"].bool
        email = row["send_as_email"].bool
        schedule = target.planned != nil || row["status"].string == "scheduled"
        date = target.planned ?? row["publish_at"].string.apiDate ?? Date.now.addingTimeInterval(3600)
        preview = StudioAction(title: "Vorschau", operation: "post /posts", path: "/posts", seed: row).fields().child(
            "preview_settings")
    }
    func prepare(_ api: API) async {
        guard !ready else { return }
        do {
            let profile = try await api.record("/creators/me")
            try Task.checkCancellation()
            creator = profile
            if source == nil { sale = PublicationAccess(profile["post_defaults"]) }
            var missing = [String]()
            do { tiers = try await api.publicationRows("/tiers") } catch { missing.append("Mitgliedsstufen") }
            do { groups = try await api.publicationRows("/collections") } catch { missing.append("Sammlungen") }
            do { templates = try await api.publicationRows("/pricing-templates") } catch {
                missing.append("Preisvorlagen")
            }
            try Task.checkCancellation()
            unavailable = missing
            issue = nil
            ready = true
        } catch { if !Task.isCancelled { issue = error.localizedDescription } }
    }
    func add(_ url: URL, api: API, asCoverFor owner: String? = nil) async throws {
        guard owner != nil || files.count < 30 else { throw EditFailure("Höchstens 30 Dateien pro Beitrag.") }
        let id = try await api.uploadStudio(url, field: "media_id", path: "/posts")
        if let owner, let i = files.firstIndex(where: { $0.id == owner }) {
            files[i].cover = id
            return
        }
        let asset = try await api.record("/media/" + id.segment)
        guard asset.id == id, !files.contains(where: { $0.id == id }) else { throw APIError.unexpected }
        files.append(PublicationFile(asset, open: true))
    }
    func type() -> String {
        if poll != nil { return "poll" }
        for kind in ["video", "audio"] where files.contains(where: { $0.kind == kind }) { return kind }
        if !link.trimmedMarketText.isEmpty { return "link" }
        if files.contains(where: { $0.kind == "file" }) { return "file" }
        return files.isEmpty ? "text" : "image"
    }
    func body(publishing: Bool, now: Date = .now) throws -> [String: Any] {
        let complete = publishing || published
        let scheduling = publishing && schedule && !published
        if scheduling && (date <= now || date.timeIntervalSince(now) > 366 * 86400) {
            throw EditFailure("Der Termin muss in den nächsten 366 Tagen liegen.")
        }
        if title.trimmedMarketText.utf16.count > 120 || (complete && title.trimmedMarketText.isEmpty) {
            throw EditFailure("Gib einen Titel mit höchstens 120 Zeichen ein.")
        }
        if complete && blocks.isEmpty && files.isEmpty && poll == nil && link.trimmedMarketText.isEmpty {
            throw EditFailure("Ergänze den Beitrag um Text, Medien, einen Link oder eine Umfrage.")
        }
        if complete && !sale.open && poll == nil && link.trimmedMarketText.isEmpty && !blocks.contains(where: \.locked)
            && !files.contains(where: \.locked)
        {
            throw EditFailure("Schütze mindestens einen Abschnitt oder eine Datei.")
        }
        if complete && files.contains(where: { ["blocked", "failed"].contains($0.status) }) {
            throw EditFailure("Entferne fehlerhafte Dateien vor der Veröffentlichung.")
        }
        guard files.count <= 30, Set(files.map(\.id)).count == files.count, collections.count <= 100,
            lockMessage.utf16.count <= 200
        else {
            throw EditFailure("Prüfe die Dateien, Sammlungen und den Hinweis zum Freischalten.")
        }
        var labels = [String]()
        for name in tags.components(separatedBy: ",").map(\.trimmedMarketText)
        where !name.isEmpty && !labels.contains(name) { labels.append(name) }
        guard labels.count <= 10, labels.allSatisfy({ $0.utf16.count <= 40 }) else {
            throw EditFailure("Höchstens zehn Schlagwörter mit je 40 Zeichen.")
        }
        var result = try sale.request(now: now, complete: complete)
        result["title"] = title.trimmedMarketText
        result["type"] = type()
        result["tags"] = labels
        result["comments_enabled"] = comments
        if !published { result["send_as_email"] = sale.email && email }
        result["collection_ids"] = collections.sorted()
        result["lock_message"] = lockMessage.trimmedMarketText.nonempty as Any? ?? NSNull()
        result["blocks"] = try WritingBlock.encode(blocks)
        result["media"] = try files.map { try $0.data(open: sale.open) }
        if link.trimmedMarketText.isEmpty {
            result["link_url"] = NSNull()
        } else {
            guard let url = MacTextFormat.address(link) else {
                throw EditFailure("Gib eine vollständige Webadresse ein.")
            }
            result["link_url"] = url.absoluteString
        }
        if let poll {
            let original = source.map { PublicationPoll($0["poll"]) }
            result["poll"] = try poll.data(start: scheduling ? date : now, original: original)
        } else {
            result["poll"] = NSNull()
        }
        if let preview, preview.changed { result["preview_settings"] = try preview.value() ?? NSNull() }
        return result
    }
    func changes(publishing: Bool, now: Date = .now) throws -> [String: Any] {
        let proposed = try body(publishing: publishing, now: now)
        guard let source else { return proposed }
        // Compare the two editor representations. The server has additional fields such as
        // vote counts, Stripe price IDs and media metadata which must never be written back.
        let baseline = Publication(PublicationTarget(post: source))
        let original = try baseline.body(publishing: false, now: now) as NSDictionary
        var patch = proposed.filter { key, value in
            guard let old = original[key] as? NSObject else { return true }
            return !old.isEqual(value)
        }
        if patch["access"] != nil && baseline.sale.open != sale.open {
            patch["blocks"] = proposed["blocks"]
            patch["media"] = proposed["media"]
        }
        return patch
    }
    func commit(api: API, publish: Bool) async throws {
        guard !busy, ready,
            source == nil || ["draft", "scheduled", "published"].contains(source?["status"].string ?? "")
        else { throw APIError.rejected }
        let fields = try changes(publishing: publish)
        busy = true
        defer { busy = false }
        let saved: Record
        if let original = source {
            let path = "/posts/" + original.id.segment
            let fresh = try await api.record(path + "/draft")
            guard !fresh.id.isEmpty, fresh.id == original.id, fresh["status"].string == original["status"].string,
                fresh["updated_at"].string == original["updated_at"].string
            else {
                throw EditFailure(
                    "Der Beitrag wurde inzwischen geändert. Sichere deinen Text und öffne den aktuellen Stand.")
            }
            var current = fresh
            if scheduled && !publish {
                current = try await api.record(path + "/unschedule", .post)
                guard current.id == original.id, current["status"].string == "draft" else { throw APIError.unexpected }
                source = current
            }
            saved = fields.isEmpty ? current : try await api.record(path, .patch, fields)
            guard saved.id == original.id else { throw APIError.unexpected }
        } else {
            saved = try await api.record("/posts", .post, fields, key: identity)
        }
        guard !saved.id.isEmpty else { throw APIError.unexpected }
        source = saved
        if publish && !published {
            let options: [String: Any] = schedule ? ["publish_at": date.ISO8601Format()] : [:]
            let result = try await api.record("/posts/" + saved.id.segment + "/publish", .post, options)
            guard result.id == saved.id, ["scheduled", "published"].contains(result["status"].string) else {
                throw APIError.unexpected
            }
            source = result
        }
    }
}
