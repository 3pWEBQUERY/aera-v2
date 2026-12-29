import Foundation
import SwiftUI

/// Liest die unterschiedlichen, teilweise optionalen Ressourcen der Mitglieder-API.
/// Binärdaten und Sitzungsinformationen bleiben ausserhalb der Darstellung.
struct Record {
    let raw: Any
    init(_ value: Any? = nil) { raw = value ?? NSNull() }
    init(data: Data) throws {
        raw = data.isEmpty ? NSNull() : try JSONSerialization.jsonObject(with: data, options: [.fragmentsAllowed])
    }
    func data() throws -> Data { try JSONSerialization.data(withJSONObject: raw, options: [.fragmentsAllowed, .withoutEscapingSlashes]) }
    func decode<T: Decodable>(_ type: T.Type) throws -> T {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return try decoder.decode(type, from: data())
    }
    var object: [String: Any] { raw as? [String: Any] ?? [:] }
    var array: [Record] { (raw as? [Any] ?? []).map { Record($0) } }
    var exists: Bool { !(raw is NSNull) }
    var string: String { raw as? String ?? "" }
    var number: Int { raw as? Int ?? 0 }
    var bool: Bool { raw as? Bool ?? false }
    var id: String { self["id"].string }
    var name: String { text("name", "title", "label", "display_name", "handle", "file_name", "question") }
    subscript(_ key: String) -> Record { Record(object[key]) }
    func text(_ keys: String...) -> String {
        for key in keys where !self[key].string.isEmpty { return self[key].string }
        return ""
    }
    var date: String {
        guard let value = string.apiDate else { return string }
        return value.formatted(.dateTime.day().month(.abbreviated).year().hour().minute().locale(Locale(identifier: "de_CH")))
    }
    var money: String {
        guard self["amount_minor"].exists, !self["currency"].string.isEmpty else { return "" }
        return (Decimal(self["amount_minor"].number) / 100).formatted(.currency(code: self["currency"].string).locale(Locale(identifier: "de_CH")))
    }
    var items: [Record] { self["items"].array }
    var status: String {
        let value = self["status"].string
        let labels = ["paid":"Bezahlt", "failed":"Fehlgeschlagen", "expired":"Abgelaufen", "pending":"Ausstehend",
                      "partially_refunded":"Teilweise erstattet", "refunded":"Erstattet", "active":"Aktiv", "trialing":"Probezeit",
                      "past_due":"Zahlung offen", "paused":"Pausiert", "canceled":"Beendet", "cancelled":"Storniert",
                      "incomplete":"Unvollständig", "open":"Offen", "accepted":"Angenommen", "delivering":"In Bearbeitung",
                      "delivered":"Geliefert", "declined":"Abgelehnt", "completed":"Abgeschlossen", "missed":"Verpasst",
                      "booked":"Gebucht", "ready":"Bereit", "processing":"In Bearbeitung", "queued":"Vorgemerkt",
                      "disputed":"Beanstandet", "scheduled":"Geplant", "published":"Veröffentlicht", "ended":"Beendet"]
        return labels[value] ?? value.capitalized
    }
}

extension API {
    func record(_ path: String, _ method: HTTPMethod = .get, _ body: [String: Any]? = nil, key: String? = nil) async throws -> Record {
        let bytes = try body.map { try JSONSerialization.data(withJSONObject: $0) }
        return try Record(data: await data("/v1" + path, method: method, body: bytes, key: key))
    }
}

extension String {
    var segment: String {
        guard self != ".", self != ".." else { return "" }
        return addingPercentEncoding(withAllowedCharacters: CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "-_."))) ?? ""
    }
    var nonempty: String? { isEmpty ? nil : self }
}

@MainActor @Observable final class MemberResource {
    private(set) var value: Record?
    private(set) var rows: [Record] = []
    private(set) var loading = false
    private(set) var cursor: String?
    var problem: String?
    private var revision = 0
    private var route = ""

    func fetch(_ path: String, _ api: API, more: Bool = false) async {
        if more && (loading || cursor == nil || path != route) { return }
        if route != path { value = nil; rows = []; cursor = nil; route = path }
        revision += 1
        let current = revision
        loading = true
        problem = nil
        defer { if current == revision { loading = false } }
        do {
            #if os(macOS)
            let target = more ? path.studioCursor(cursor) : path
            #else
            let next = more ? (path.contains("?") ? "&" : "?") + "cursor=" + (cursor ?? "").segment : ""
            let target = path + next
            #endif
            let result = try await api.record(target)
            guard revision == current else { return }
            if !more { value = result; rows = [] }
            rows += result.items
            cursor = result["next_cursor"].string.nonempty
        } catch {
            if revision == current && !Task.isCancelled { problem = error.localizedDescription }
        }
    }
}

struct MemberList<Content: View>: View {
    let path: String
    let content: (Record, [Record], @escaping () async -> Void) -> Content
    @Environment(Session.self) private var session
    @State private var resource = MemberResource()
    init(_ path: String, @ViewBuilder content: @escaping (Record, [Record], @escaping () async -> Void) -> Content) {
        self.path = path
        self.content = content
    }
    var body: some View {
        List {
            if let issue = resource.problem { Retry(error: issue) { await reload() } }
            if let value = resource.value {
                content(value, resource.rows, reload)
                if resource.cursor != nil {
                    Button("Mehr laden") { Task { await resource.fetch(path, session.api, more: true) } }
                        .disabled(resource.loading)
                }
            }
        }
        .overlay { if resource.loading && resource.value == nil { ProgressView() } }
        .refreshable { await reload() }
        .task(id: path) { await reload() }
        #if os(macOS)
        .onChange(of: path.hasPrefix("/conversations?") ? session.push.revision : 0) { _, _ in
            Task { await reload() }
        }
        #endif
    }
    private func reload() async { await resource.fetch(path, session.api) }
}

struct Records<Content: View>: View {
    let rows: [Record]
    let empty: String?
    let render: (Record) -> Content
    init(_ rows: [Record], empty: String? = nil, @ViewBuilder render: @escaping (Record) -> Content) {
        self.rows = rows
        self.empty = empty
        self.render = render
    }
    var body: some View {
        if rows.isEmpty, let empty {
            ContentUnavailableView(empty, systemImage: "tray").listRowBackground(Color.clear)
        } else {
            ForEach(Array(rows.enumerated()), id: \.offset) { entry in
                render(entry.element).id(entry.element.id.nonempty ?? String(entry.offset))
            }
        }
    }
}

struct MemberRow: View {
    let title: String
    var subtitle = ""
    var detail = ""
    var icon = ""
    var body: some View {
        HStack(spacing: 12) {
            if !icon.isEmpty { Image(systemName: icon).foregroundStyle(Color.ovateo).frame(width: 30) }
            VStack(alignment: .leading, spacing: 5) {
                Text(title).font(.headline).foregroundStyle(.primary)
                if !subtitle.isEmpty { Text(subtitle).font(.subheadline).foregroundStyle(.secondary) }
                if !detail.isEmpty { Text(detail).font(.footnote.weight(.medium)).foregroundStyle(Color.ovateo) }
            }
        }.padding(.vertical, 4)
    }
}

struct ActionButton: View {
    let title: String
    var system: String?
    var confirm: String?
    var destructive = false
    var action: () async throws -> Void
    @State private var busy = false
    @State private var show = false
    @State private var issue: String?
    init(_ title: String, system: String? = nil, confirm: String? = nil, destructive: Bool = false,
         action: @escaping () async throws -> Void) {
        self.title = title; self.system = system; self.confirm = confirm; self.destructive = destructive; self.action = action
    }
    var body: some View {
        Button(role: destructive ? .destructive : nil) {
            if confirm != nil { show = true } else { run() }
        } label: {
            HStack {
                if let system { Label(LocalizedStringKey(title), systemImage: system) } else { Text(LocalizedStringKey(title)) }
                if busy { ProgressView() }
            }
        }
        .disabled(busy)
        .confirmationDialog(LocalizedStringKey(confirm ?? title), isPresented: $show, titleVisibility: .visible) {
            Button(LocalizedStringKey(title), role: destructive ? .destructive : nil, action: run)
            Button("Abbrechen", role: .cancel) {}
        }
        .problem($issue)
    }
    private func run() {
        guard !busy else { return }
        busy = true
        Task {
            defer { busy = false }
            do { try await action() } catch { issue = error.localizedDescription }
        }
    }
}
