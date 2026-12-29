import SwiftUI

enum ClubDestination {
    static func anchor(_ value: String?) -> String? {
        guard let value, let prefix = ["round-", "entry-"].first(where: { value.hasPrefix($0) }),
              UUID(uuidString: String(value.dropFirst(prefix.count))) != nil else { return nil }
        return value
    }
    static func address(book: Record, section: String, stand: String? = nil, detail: String? = nil, anchor: String? = nil) -> URL? {
        guard ["cover", "community", "profiles", "matches", "board", "market", "sponsors", "lineup", "quiz", "manager"].contains(section),
              CreatorOptions.validHandle(book["handle"].string), !book["slug"].string.segment.isEmpty,
              stand.map({ UUID(uuidString: $0) != nil }) ?? true,
              detail.map({ ClubPacket.validKey($0) }) ?? true,
              anchor.map({ Self.anchor($0) != nil }) ?? true else { return nil }
        let base = "/c/" + book["handle"].string + "/vereinsheft/" + book["slug"].string
        let path = Routes.query(base, [("section", section), ("stand", stand), ("detail", detail)])
        guard let url = Routes.url(path + (anchor.map { "#" + $0 } ?? "")), Routes.allowed(url) else { return nil }
        return url
    }
}

struct ClubJump: View {
    let title: String
    let book: Record
    let section: String
    var stand: String?
    var detail: String?
    var anchor: String?
    var body: some View {
        if let url = ClubDestination.address(book: book, section: section, stand: stand, detail: detail, anchor: anchor) {
            NavigationLink {
                FootballReader(handle: book["handle"].string, slug: book["slug"].string, requested: stand,
                               start: FootballIssue.Page(section: section), source: url)
            } label: {
                Label(title, systemImage: "arrow.up.right").multilineTextAlignment(.leading)
            }.buttonStyle(.link)
        } else { Text(title) }
    }
}

struct ClubLibraryActivity: View {
    let library: Record
    let reload: () async -> Void
    @Environment(Session.self) private var session
    private func book(_ entry: Record) -> Record? {
        library["books"].array.first { $0.id == entry["book_id"].string }
    }
    var body: some View {
        let notices = library["notices"].array
        if !notices.isEmpty {
            VStack(alignment: .leading, spacing: 12) {
                Text("Mitteilungen").font(.title3.bold())
                ForEach(notices, id: \.id) { notice in
                    if let owner = book(notice) {
                        let label = ["refund": "Erstattung", "sponsor": "Patenschaft", "digest": "Wochenrückblick",
                                     "result": "Ergebnis"][notice["kind"].string] ?? "Neue Ausgabe"
                        HStack { Text(owner.name).bold(); Text(LocalizedStringKey(label)) }
                        ForEach(Array(notice["issues"].array.enumerated()), id: \.offset) { _, item in
                            ClubJump(title: "#\(item["episode"].number) · " + item["headline"].string,
                                     book: owner, section: "cover", stand: item["stand"].string)
                        }
                    }
                }
                ActionButton("Alle als gelesen markieren") {
                    _ = try await session.api.record("/fm/fan", .post, ["op": "seen"])
                    await reload()
                }
            }.padding(16).deskSurface()
        }
        ForEach(library["books"].array, id: \.id) { owner in
            if !owner["saved"].array.isEmpty {
                DisclosureGroup(owner.name) {
                    ForEach(owner["saved"].array, id: \.string) { mark in
                        ClubJump(title: "★ " + String(mark.string.suffix(6)), book: owner, section: "cover", stand: mark.string)
                    }
                }
            }
        }
        ForEach(library["seats"].array, id: \.id) { seat in
            if let owner = book(seat) {
                ClubJump(title: owner.name + " · " + seat["player"].string + " · " + seat.status,
                         book: owner, section: "sponsors", detail: seat["player"].string)
            }
        }
        if !library["entries"].array.isEmpty {
            DisclosureGroup("Aktivitäten im Vereinsheft") {
                ForEach(library["entries"].array, id: \.id) { entry in
                    if let owner = book(entry) {
                        ClubLibraryEntry(owner: owner, item: entry, reload: reload)
                    }
                }
            }
        }
    }
}

private struct ClubLibraryEntry: View {
    let owner: Record
    let item: Record
    let reload: () async -> Void
    @Environment(Session.self) private var session
    var body: some View {
        let card = item["card"]
        let section = item["area"].string.nonempty ?? "community"
        VStack(alignment: .leading, spacing: 8) {
            Text(owner.name + " · " + item["created_at"].date).font(.caption)
            if card.exists {
                ClubJump(title: card.name, book: owner, section: section, stand: card["stand"].string,
                         anchor: "round-" + item["round_id"].string)
                if let url = card["video"].string.nonempty.flatMap(MacAppointment.link) { Link("Video", destination: url) }
            }
            if item["kind"].string != "lineup" {
                ClubJump(title: item["body"]["text"].string.nonempty ?? DeskText.label(item["kind"].string),
                         book: owner, section: section, detail: item["body"]["player"].string.nonempty,
                         anchor: card.exists ? nil : "entry-" + item.id)
            }
            ForEach(Array(item["decisions"].array.enumerated()), id: \.offset) { _, decision in
                ClubJump(title: DeskText.label(decision["status"].string) + " · " + decision["note"].string,
                         book: owner, section: section, stand: decision["stand"].string, anchor: "entry-" + item.id)
            }
            ActionButton("Freigabe widerrufen", confirm: "Freigabe für diesen Beitrag widerrufen?", destructive: true) {
                guard UUID(uuidString: item.id) != nil else { throw APIError.rejected }
                _ = try await session.api.record("/fm/fan", .post, ["op": "revoke", "entry": item.id])
                await reload()
            }
        }.padding(.vertical, 8)
    }
}

/// The live endpoint is a complete magazine. Only update the public vote counts here.
/// A transient error must never replace the parent reader and discard its pending forms.
struct ClubVoteSource {
    let book: Record
    let frame: Record
    let readOnly: Bool
    static let interval: Duration = .seconds(10)
    static func active(_ row: Record, now: Date) -> Bool {
        let rules = row["rules"]
        guard rules["kind"].string == "board", rules["secret"].raw as? Bool == false,
              !row["published_at"].exists, !row["result"].exists,
              let end = rules["deadline"].string.apiDate, end > now else { return false }
        return !row["live"].array.isEmpty && row["live"].array.count == rules["choices"].array.count
    }
    func path() throws -> String {
        let handle = book["handle"].string
        let slug = book["slug"].string
        let stand = frame.text("lineage", "id")
        guard !readOnly, !book["archived"].bool, CreatorOptions.validHandle(handle), !slug.isEmpty,
              UUID(uuidString: stand) != nil else { throw APIError.rejected }
        return Routes.query("/fm/read", [("handle", handle), ("slug", slug), ("history", "board"), ("stand", stand)])
    }
    @MainActor func fetch(_ api: API, matching: [Record], now: Date = .now) async throws -> [String: [Int]] {
        let data = try await api.record(path())
        try Task.checkCancellation()
        guard data["book"].id == book.id, !data["book"]["archived"].bool, !data["retained"].bool,
              data["frames"].array.last?.id == frame.id else { throw APIError.rejected }
        var counts = [String: [Int]]()
        for item in matching where Self.active(item, now: now) {
            guard let update = data["rounds"].array.first(where: { $0.id == item.id }),
                  Self.active(update, now: now), update["snapshot_id"].string == item["snapshot_id"].string,
                  update["rules"]["choices"].array.map(\.string) == item["rules"]["choices"].array.map(\.string)
            else { continue }
            let values = update["live"].array.compactMap { $0.raw as? Int }
            if values.count == item["live"].array.count && values.allSatisfy({ $0 >= 0 }) { counts[item.id] = values }
        }
        return counts
    }
}

struct ClubLiveBoard: View {
    let source: ClubVoteSource
    let frames: [Record]
    let rows: [Record]
    let fragment: String?
    let reload: () async -> Void
    @Environment(Session.self) private var session
    @Environment(\.scenePhase) private var phase
    @State private var counts = [String: [Int]]()
    @State private var writing = false
    @State private var stale = false
    private var live: [Record] { rows.filter { ClubVoteSource.active($0, now: .now) } }
    private var enabled: Bool {
        phase == .active && !source.readOnly && !source.book["archived"].bool && !writing && !live.isEmpty
    }
    private var taskKey: String {
        let revision = rows.map { $0.id + $0["published_at"].string + $0["live"].array.map { String($0.number) }.joined(separator: ",") }
        return [String(enabled), String(writing), session.member?.id ?? "", source.frame.id, revision.joined(separator: "|")].joined(separator: "/")
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if stale { Label("Letzter bekannter Stand", systemImage: "clock").foregroundStyle(.secondary) }
            ForEach(rows, id: \.id) { row in
                if let frame = frames.first(where: { $0.id == row["snapshot_id"].string }),
                   let ballot = ballot(row, frame: frame) {
                    FootballBallotView(ballot: ballot) { body in
                        guard !source.readOnly, !writing, !session.signingOut, let account = session.member?.id else { throw APIError.rejected }
                        writing = true
                        defer { writing = false }
                        _ = try await session.api.record("/fm/fan", .post, body)
                        guard session.member?.id == account else { throw APIError.expired }
                        await reload()
                    }.disabled(source.readOnly || writing).id("round-" + row.id)
                        .background(ClubAnchor(target: fragment, value: "round-" + row.id))
                }
            }
        }.task(id: taskKey) {
            guard enabled else { return }
            let account = session.member?.id
            while !Task.isCancelled {
                do { try await Task.sleep(for: ClubVoteSource.interval) } catch { return }
                guard enabled, NSApplication.shared.isActive, !session.signingOut, account == session.member?.id else { return }
                do {
                    let update = try await source.fetch(session.api, matching: live)
                    guard !Task.isCancelled, account == session.member?.id, NSApplication.shared.isActive else { return }
                    counts = update
                    stale = false
                    if update.isEmpty { return }
                } catch {
                    guard !Task.isCancelled else { return }
                    stale = true
                    if case APIError.rejected = error { return }
                }
            }
        }
    }
    private func ballot(_ row: Record, frame: Record) -> FootballBallot? {
        var fields = row.object
        if let numbers = counts[row.id], !row["result"].exists { fields["live"] = numbers }
        return FootballBallot(Record(fields), book: source.book, frame: frame,
                              sections: Set(frame["editorial"]["sections"].array.map(\.string)))
    }
}

/// The reader owns the scrolling container. Ask AppKit to reveal the selected
/// row exactly once so subsequent updates leave the reader's scroll position alone.
struct ClubAnchor: NSViewRepresentable {
    let target: String?
    let value: String
    final class Coordinator { var revealed: String? }
    func makeCoordinator() -> Coordinator { Coordinator() }
    func makeNSView(context: Context) -> NSView { NSView() }
    func updateNSView(_ view: NSView, context: Context) {
        guard let target, ClubDestination.anchor(target) == value, context.coordinator.revealed != target else { return }
        context.coordinator.revealed = target
        Task { @MainActor [weak view] in
            await Task.yield()
            guard let view, view.window != nil else { return }
            view.scrollToVisible(NSRect(x: 0, y: max(0, view.bounds.maxY - 70), width: view.bounds.width, height: 70))
        }
    }
}
