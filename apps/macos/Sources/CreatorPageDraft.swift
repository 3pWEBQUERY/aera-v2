import SwiftUI

struct PageEdits: Equatable {
    var name = ""
    var bio = ""
    var layout = HomeLayout(Record())
}

enum StudioCatalog: String, CaseIterable, Identifiable {
    case tiers, passes, bundles, products, courses, posts, wishlist
    var id: String { rawValue }
    var path: String { "/" + rawValue }
    var request: String {
        switch self {
        case .passes, .wishlist: path
        case .posts: path + "?limit=50"
        default: path + "?limit=100"
        }
    }
    var title: String {
        switch self {
        case .tiers: "Mitgliedschaften"
        case .passes: "Zeitpässe"
        case .products: "Produkte"
        case .bundles: "Pakete"
        case .courses: "Kurse"
        case .posts: "Beiträge"
        case .wishlist: "Wunschliste"
        }
    }
    var area: DeskArea { DeskArea.studio.first { $0.path == path } ?? DeskArea(title, path, "square.grid.2x2") }
}

/// Only the page document has a revision. Profile changes are sent separately,
/// never including pictures, feature switches or another editor's settings.
@MainActor @Observable final class CreatorPageDraft {
    var edits = PageEdits()
    private(set) var saved = PageEdits()
    private(set) var version = ""
    private(set) var ready = false
    private(set) var loading = false
    private(set) var saving = false
    private(set) var conflict = false
    private(set) var error: String?
    private(set) var loadError: String?
    private(set) var creator = Record()
    private(set) var publication = Record()
    private(set) var theme = Record()
    private(set) var features = [Record]()
    private(set) var lists = [StudioCatalog: Record]()
    private(set) var missing = Set<String>()
    private(set) var removed: (Int, HomePart)?
    private var owner: String?
    private var generation = 0
    private var revision = 0
    @ObservationIgnored private var delay: Task<Void, Never>?
    @ObservationIgnored private var write: Task<Void, Never>?
    var dirty: Bool { ready && edits != saved }
    var currency: String? {
        let value = creator["default_currency"].string
        return Market.currencies.contains(value) ? value : nil
    }

    func load(_ session: Session, discard: Bool = false) async {
        guard let member = session.member, member.team == nil, member.creatorId != nil else { return }
        generation += 1
        let current = generation
        loading = true
        defer { if generation == current { loading = false } }
        if let write { await write.value }
        let before = revision
        let api = session.api
        do {
            async let profile = api.record("/creators/me")
            async let page = api.record("/pages/home")
            let (record, home) = try await (profile, page)
            guard !Task.isCancelled, generation == current, session.member?.id == member.id else { return }
            guard !record.name.isEmpty, !home["updated_at"].string.isEmpty, home["sections"].raw is [Any]
            else { throw APIError.unexpected }
            owner = member.id
            if revision == before, !saving, discard || !dirty {
                let snapshot = PageEdits(name: record.name, bio: record["bio"].string, layout: HomeLayout(home))
                version = snapshot.layout.version
                saved = snapshot
                edits = snapshot
                if discard || (ready && snapshot.layout.sections.contains(where: { $0.kind == removed?.1.kind })) {
                    removed = nil
                }
                conflict = false
                error = nil
                ready = true
            }
            creator = record
            loadError = nil
        } catch {
            if generation == current && !Task.isCancelled { loadError = error.localizedDescription }
            if !ready { return }
        }
        await refreshTools(session)
    }

    func refreshTools(_ session: Session) async {
        let current = generation
        guard ready, session.member?.id == owner, session.member?.team == nil else { return }
        let paths =
            ["/creators/me/theme", "/creators/me/publish-state", "/creators/me/features"]
            + StudioCatalog.allCases.map(\.request)
        let api = session.api
        let loaded = await withTaskGroup(of: (String, Record?).self, returning: [String: Record].self) { group in
            for path in paths {
                group.addTask { (path, try? await api.record(path)) }
            }
            var values = [String: Record]()
            for await (path, result) in group { values[path] = result }
            return values
        }
        guard current == generation, !Task.isCancelled, session.member?.id == owner,
            session.member?.team == nil else { return }
        // Publish one coherent snapshot rather than rebuilding every form for each response.
        missing = Set(paths).subtracting(loaded.keys)
        if let row = loaded["/creators/me/theme"] { theme = row }
        if let row = loaded["/creators/me/publish-state"] { publication = row }
        if let row = loaded["/creators/me/features"] { features = row.items }
        var next = lists
        for key in StudioCatalog.allCases {
            if let row = loaded[key.request] { next[key] = row }
        }
        lists = next
    }

    func changed(_ session: Session) {
        revision += 1
        delay?.cancel()
        guard dirty, !conflict else {
            if !dirty {
                error = nil
                conflict = false
            }
            return
        }
        delay = Task { [weak self] in
            do { try await Task.sleep(for: .milliseconds(740)) } catch { return }
            await self?.save(session)
        }
    }

    /// Don't cancel an in-flight PATCH when another keystroke arrives.
    /// The next snapshot must use the revision returned by the first write.
    func save(_ session: Session) async {
        delay?.cancel()
        delay = nil
        if let write {
            await write.value
            return
        }
        guard dirty, !conflict else { return }
        saving = true
        let job = Task {
            defer {
                saving = false
                write = nil
            }
            while dirty && !conflict {
                guard session.member?.id == owner, session.member?.team == nil else { return }
                let snapshot = edits
                do {
                    if snapshot.name != saved.name || snapshot.bio != saved.bio {
                        let name = snapshot.name.trimmedMarketText
                        guard name.utf16.count <= 40, snapshot.bio.utf16.count <= 160 else {
                            throw EditFailure("Der Name darf 40 Zeichen und die Biografie 160 Zeichen umfassen.")
                        }
                        var fields = [String: Any]()
                        if snapshot.name != saved.name, !name.isEmpty { fields["name"] = name }
                        if snapshot.bio != saved.bio { fields["bio"] = snapshot.bio }
                        if !fields.isEmpty {
                            let result = try await session.api.record("/creators/me", .patch, fields)
                            guard !result.name.isEmpty else { throw APIError.unexpected }
                        }
                        if !name.isEmpty {
                            saved.name = snapshot.name
                        } else if edits.name.isEmpty || edits.name == snapshot.name {
                            edits.name = saved.name
                        }
                        saved.bio = snapshot.bio
                    }
                    guard session.member?.id == owner, session.member?.team == nil else { return }
                    if snapshot.layout != saved.layout {
                        var data = try snapshot.layout.body()
                        data["updated_at"] = version
                        let result = try await session.api.record("/pages/home", .patch, data)
                        guard let next = result["updated_at"].string.nonempty, result["sections"].exists else {
                            throw APIError.unexpected
                        }
                        version = next
                        saved.layout = snapshot.layout
                    }
                    error = nil
                } catch APIError.service(_, "page_changed") {
                    conflict = true
                    error =
                        "Die Seite wurde zwischenzeitlich geändert. Lade die aktuelle Version, bevor du weiterarbeitest."
                } catch {
                    self.error = error.localizedDescription
                    break
                }
            }
        }
        write = job
        await job.value
    }

    func receivedPictures(_ result: Record) { creator = result }

    func remove(_ id: String) {
        guard let i = edits.layout.sections.firstIndex(where: { $0.id == id }), i > 0 else { return }
        removed = (i, edits.layout.sections.remove(at: i))
    }
    func restore() {
        guard let (i, part) = removed, edits.layout.missing.contains(part.kind) else { return }
        edits.layout.sections.insert(part, at: min(i, edits.layout.sections.count))
        removed = nil
    }
    func add(_ kind: HomeKind) {
        guard kind != .header, edits.layout.missing.contains(kind) else { return }
        if removed?.1.kind == kind { removed = nil }
        edits.layout.sections.append(HomePart(kind))
    }
    func move(_ id: String, to destination: String) -> Bool {
        let rows = edits.layout.sections
        guard let from = rows.firstIndex(where: { $0.id == id }), from > 0,
            let to = rows.firstIndex(where: { $0.id == destination }), to > 0, from != to
        else { return false }
        let moved = edits.layout.sections.remove(at: from)
        edits.layout.sections.insert(moved, at: to)
        return true
    }
}
