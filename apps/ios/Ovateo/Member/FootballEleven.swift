import SwiftUI

struct FootballEleven: Equatable {
    static let formations = ["4-3-3", "4-4-2", "3-5-2", "4-2-3-1"]
    private(set) var ids: [String]
    var captain: String
    var shape: String
    var complete: Bool {
        ids.count == 11 && Set(ids).count == 11 && !ids.contains("") && ids.contains(captain)
            && Self.formations.contains(shape)
    }
    var rows: [[Int]] {
        var start = 0
        return ([1] + shape.split(separator: "-").compactMap { Int($0) }).map { size in
            defer { start += size }
            return Array((start..<(start + size)).reversed())
        }.reversed()
    }

    init(_ issue: FootballIssue) {
        let players = issue.players
        let events = issue.featured?["events"].array ?? []
        let starters = events.filter { $0["type"].string == "start" }.map { $0["player"].string }
        let available = Set(players.map(\.id))
        let known = starters.filter(available.contains)
        if known.count == 11, Set(known).count == 11 {
            ids = known
        } else {
            let goalies = players.filter { ["GK", "TW"].contains($0["position"].string) }
            let field = players.filter { p in !goalies.contains { $0.id == p.id } }
            ids = Array((goalies.prefix(1) + field + goalies.dropFirst()).prefix(11)).map(\.id)
        }
        let armband = events.first { $0["type"].string == "captain" }?["player"].string
        let leader = players.first { $0["captain"].bool }?.id
        let chosen = ids
        captain = [armband, leader].compactMap { $0 }.first(where: chosen.contains) ?? chosen.first ?? ""
        let formation = issue.featured?["formation"].string ?? ""
        shape = Self.formations.contains(formation) ? formation : "4-3-3"
    }
    init?(saved entry: Record, issue: FootballIssue) {
        let body = entry["body"]
        ids = body["players"].array.prefix(11).map(\.string)
        captain = body["captain"].string
        shape = body["formation"].string
        guard entry["mine"].bool, entry["kind"].string == "lineup",
              entry["snapshot_id"].string == issue.frame.id,
              complete, Set(ids).isSubset(of: Set(issue.players.map(\.id))) else { return nil }
    }
    mutating func select(_ id: String, at slot: Int) {
        guard ids.indices.contains(slot), !id.isEmpty else { return }
        if let other = ids.firstIndex(of: id) { ids.swapAt(other, slot) }
        else {
            if ids[slot] == captain { captain = id }
            ids[slot] = id
        }
    }
}

struct PitchLines: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        let box = rect.insetBy(dx: 9, dy: 9)
        let radius = min(rect.width, rect.height) * 0.13
        path.addRect(box)
        path.move(to: CGPoint(x: box.minX, y: box.midY))
        path.addLine(to: CGPoint(x: box.maxX, y: box.midY))
        path.addEllipse(in: CGRect(x: box.midX - radius, y: box.midY - radius, width: radius * 2, height: radius * 2))
        for top in [true, false] {
            for scale in [0.52, 0.24] {
                let h = box.height * scale * 0.29
                path.addRect(CGRect(x: box.midX - box.width * scale / 2, y: top ? box.minY : box.maxY - h,
                                    width: box.width * scale, height: h))
            }
        }
        return path
    }
}

struct FootballPitch: View {
    let issue: FootballIssue
    let changed: (FootballEleven) -> Void
    let submit: (FootballEleven) async throws -> Void
    private let players: [String: Record]
    private let saved: [FootballEleven]
    @State private var squad: FootballEleven
    private var alreadySaved: Bool { lastSaved == squad || saved.contains(squad) }
    @State private var lastSaved: FootballEleven?
    @State private var slot: Slot?
    @State private var error: String?
    @State private var busy = false
    @Environment(\.dynamicTypeSize) private var type
    @Environment(Session.self) private var session

    private struct Slot: Identifiable { let id: Int }
    init(issue: FootballIssue, initial: FootballEleven? = nil, entry: String? = nil,
         changed: @escaping (FootballEleven) -> Void = { _ in },
         submit: @escaping (FootballEleven) async throws -> Void) {
        self.issue = issue
        self.changed = changed
        self.submit = submit
        players = Dictionary(issue.players.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        let versions = issue.lineups.compactMap { FootballEleven(saved: $0, issue: issue) }
        saved = versions
        let chosen = issue.lineups.first { $0.id == entry }.flatMap { FootballEleven(saved: $0, issue: issue) }
        let squad = initial ?? chosen ?? versions.first ?? FootballEleven(issue)
        _squad = State(initialValue: squad)
        _lastSaved = State(initialValue: versions.contains(squad) ? squad : nil)
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                Text("Meine Elf").font(.title.bold())
                Spacer()
                Menu {
                    Button("Ausgangsaufstellung") { squad = FootballEleven(issue) }
                    ForEach(saved.indices, id: \.self) { i in
                        Button("Nr. \(saved.count - i) · \(saved[i].shape) · \(players[saved[i].captain]?.name ?? "")") {
                            squad = saved[i]
                            lastSaved = saved[i]
                        }
                    }
                } label: { Label("Aufstellungen", systemImage: "clock.arrow.circlepath").labelStyle(.iconOnly) }
            }
            Picker("Formation", selection: $squad.shape) {
                ForEach(FootballEleven.formations, id: \.self) { Text($0) }
            }.pickerStyle(.segmented)
            if type.isAccessibilitySize {
                ForEach(squad.ids.indices, id: \.self) { index in
                    Button {
                        slot = Slot(id: index)
                    } label: {
                        Label(players[squad.ids[index]]?.name ?? "", systemImage: "arrow.left.arrow.right")
                    }
                }
            } else {
                pitch
            }
            Text(type.isAccessibilitySize
                ? "Wähle einen Spieler, um ihn auszuwechseln oder zwei Positionen zu tauschen."
                : "Tippe auf ein Trikot, um einen Spieler einzuwechseln oder zwei Positionen zu tauschen.")
                .font(.footnote).foregroundStyle(.secondary)
            LabeledContent("Kapitän") {
                Picker("Kapitän", selection: $squad.captain) {
                    ForEach(squad.ids, id: \.self) { id in Text(players[id]?.name ?? "").tag(id) }
                }.pickerStyle(.menu).labelsHidden()
            }
            if !issue.book["archived"].bool, session.member != nil {
                Button {
                    busy = true
                    Task {
                        defer { busy = false }
                        do {
                            try await submit(squad)
                            lastSaved = squad
                        } catch { self.error = error.localizedDescription }
                    }
                } label: {
                    if busy { ProgressView().frame(maxWidth: .infinity) }
                    else {
                        Label(alreadySaved ? "Im Konto gespeichert" : "Elf privat speichern",
                              systemImage: alreadySaved ? "checkmark.circle" : "lock")
                            .frame(maxWidth: .infinity)
                    }
                }
                .disabled(!squad.complete || alreadySaved)
                .buttonStyle(.borderedProminent).controlSize(.large)
                Text("Jede gespeicherte Elf bleibt als eigene Aufstellung im Web und auf dem iPhone verfügbar.")
                    .font(.footnote).foregroundStyle(.secondary)
            }
        }
        .disabled(busy)
        .onChange(of: squad) { _, new in changed(new) }
        .problem($error)
        .sheet(item: $slot) { position in
            ShirtPicker(issue: issue, squad: $squad, slot: position.id)
        }
    }

    private var pitch: some View {
        VStack(spacing: 27) {
            ForEach(squad.rows, id: \.self) { row in
                HStack(spacing: 2) {
                    ForEach(row, id: \.self) { index in
                        let id = squad.ids[index]
                        let name = players[id]?.name ?? ""
                        Button { slot = Slot(id: index) } label: {
                            VStack(spacing: 4) {
                                Image(systemName: "tshirt.fill")
                                    .font(.system(size: 36))
                                    .foregroundStyle(index == 0 ? FootballIssue.gold : .white)
                                    .overlay {
                                        Text(squad.captain == id ? "C" : players[id]?["position"].string ?? "")
                                            .font(.system(size: 10, weight: .black)).foregroundStyle(.black)
                                    }
                                Text(String(name.split(separator: " ").last ?? "")).font(.caption.bold())
                                    .lineLimit(1).minimumScaleFactor(0.7).foregroundStyle(.white)
                                    .padding(.horizontal, 4).padding(.vertical, 2)
                                    .background(.black.opacity(0.48), in: .rect(cornerRadius: 4))
                            }.frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(name + (squad.captain == id ? ", Kapitän" : ""))
                        .accessibilityHint("Spieler wechseln")
                    }
                }
            }
        }
        .padding(.horizontal, 11).padding(.vertical, 24)
        .background { PitchLines().stroke(.white.opacity(0.44), lineWidth: 1) }
        .background {
            VStack(spacing: 0) {
                ForEach(0..<10, id: \.self) { band in
                    Color.white.opacity(band.isMultiple(of: 2) ? 0.05 : 0)
                }
            }.background(Color(red: 0.02, green: 0.34, blue: 0.25))
        }.clipShape(.rect(cornerRadius: 18))
    }
}

private struct ShirtPicker: View {
    let issue: FootballIssue
    @Binding var squad: FootballEleven
    let slot: Int
    @Environment(\.dismiss) private var dismiss
    @State private var query = ""
    var body: some View {
        NavigationStack {
            List {
                ForEach(issue.players.filter {
                    query.isEmpty || $0.name.localizedStandardContains(query) || $0["position"].string.localizedStandardContains(query)
                }, id: \.id) { player in
                    let active = squad.ids.contains(player.id)
                    let same = squad.ids[slot] == player.id
                    Button {
                        squad.select(player.id, at: slot)
                        dismiss()
                    } label: {
                        HStack {
                            FootballFace(card: issue.roster?.cards.first { $0.id == player.id }, name: player.name)
                            VStack(alignment: .leading) {
                                Text(player.name).foregroundStyle(.primary)
                                Text(player["position"].string).font(.caption).foregroundStyle(.secondary)
                            }
                            Spacer()
                            if same { Image(systemName: "checkmark") }
                            else { Text(active ? "Tauschen" : "Einwechseln").font(.caption.bold()) }
                        }
                    }
                }
            }
            .navigationTitle("Spieler wählen").navigationBarTitleDisplayMode(.inline)
            .searchable(text: $query, prompt: "Name oder Position")
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { dismiss() } } }
        }
    }
}
