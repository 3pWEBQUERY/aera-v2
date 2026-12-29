import SwiftUI
import UniformTypeIdentifiers

struct ClubImageDraft {
    static let keys = ["stadiumPhoto", "trainingPhoto", "crest"]
    static let names = ["Stadion", "Trainingsgelände", "Wappen"]
    static let finishes = ["none", "blue", "bronze", "silver", "gold", "red"]
    static let finishNames = ["Ohne", "Blau", "Bronze", "Silber", "Gold", "Rot"]
    static let scopes = ["season", "league", "cup", "continental", "non_competitive", "clubLeague"]
    static let metrics = [
        "appearances", "goals", "assists", "contributions", "minutes", "starts", "rating", "expectedGoals",
        "expectedAssists", "shots", "onTarget", "passes", "completed", "keyPasses", "interceptions", "tacklesWon",
        "cleanSheets", "playerOfMatch", "distanceKm", "sprints", "yellowCards", "redCards",
    ]
    let frame: Record
    let images: Record
    var ground: [String: Any]
    var portraits: [String: String]
    var venues: [Record]
    var selected: Set<String>
    var stars: [String]
    var style: [String: Any]
    var players: [Record] { frame["data"]["players"].array }
    var suggestions: [Record] {
        frame["teamMatches"].array.filter { item in
            images[item["image"].string].exists
                && (item["player"].exists ? portraits[item["player"].string] == nil : ground["crest"] == nil)
        }
    }
    var custom: [String] { Record(style)["custom"].array.map(\.string) }
    var rules: [Record] { Record(style)["rules"].array }
    init(frame: Record, images: Record) {
        self.frame = frame
        self.images = images
        let content = frame["editorial"]
        ground = content["ground"].object
        portraits = Dictionary(
            content["portraits"].array.map { ($0["player"].string, $0["image"].string) },
            uniquingKeysWith: { a, _ in a })
        venues = content["venues"].array
        selected = Set(content["photoSelection"].array.map(\.string))
        stars = content["favourites"].array.map(\.string)
        style = content["portraitStyle"].object
    }
    static func target(_ frames: [Record], requested: String) -> Record? {
        let usable = frames.filter { !$0["withdrawn_at"].exists && !$0["scheduled_at"].exists }
        return usable.first { $0.id == requested } ?? usable.last
    }
    static func venue(_ row: Record) -> String { row["home"].string + "\u{1F}" + row["stadium"].string }
    var stadiums: [Record] {
        var seen = Set<String>()
        return frame["data"]["matches"].array.filter {
            !$0["stadium"].string.isEmpty && seen.insert(Self.venue($0)).inserted
        }
    }
    enum Slot {
        case ground(String)
        case portrait(String)
        case venue(Record)
        case custom
    }
    func image(_ slot: Slot) -> String? {
        switch slot {
        case .ground(let key): return ground[key] as? String
        case .portrait(let key): return portraits[key]
        case .venue(let game): return venues.first { Self.venue($0) == Self.venue(game) }?["image"].string
        case .custom: return nil
        }
    }
    mutating func assign(_ id: String?, to slot: Slot) throws {
        guard id == nil || UUID(uuidString: id ?? "") != nil else { throw APIError.unexpected }
        switch slot {
        case .ground(let key):
            guard Self.keys.contains(key) else { throw APIError.rejected }
            ground[key] = id
        case .portrait(let key):
            guard players.contains(where: { $0.id == key }), id == nil || portraits[key] != nil || portraits.count < 120
            else { throw APIError.rejected }
            portraits[key] = id
        case .venue(let game):
            var next = venues.filter { Self.venue($0) != Self.venue(game) }
            if let id {
                guard next.count < 64, stadiums.contains(where: { Self.venue($0) == Self.venue(game) }) else {
                    throw APIError.rejected
                }
                next.append(Record(["home": game["home"].string, "stadium": game["stadium"].string, "image": id]))
            }
            venues = next
        case .custom:
            guard let id, custom.count < 5 else { throw APIError.rejected }
            if !custom.contains(id) { style["custom"] = custom + [id] }
        }
    }
    func playerID(filename: String) -> String? {
        let name = URL(fileURLWithPath: filename).deletingPathExtension().lastPathComponent
        func clean(_ value: String) -> String {
            value.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "de_CH"))
                .filter { $0.isLetter || $0.isNumber }
        }
        let key = clean(name)
        guard !key.isEmpty else { return nil }
        let matches = players.filter { row in
            [row.id, row["identity"].string, row.name].contains(where: { clean($0) == key })
        }
        return matches.count == 1 ? matches.first?.id : nil
    }
    func override(_ id: String) -> String {
        Record(style)["overrides"].array.first { $0["player"].string == id }?["background"].string ?? ""
    }
    mutating func setOverride(_ id: String, _ background: String) {
        var list = Record(style)["overrides"].array.filter { $0["player"].string != id }.map(\.object)
        if !background.isEmpty { list.append(["player": id, "background": background]) }
        style["overrides"] = list
    }
    mutating func removeCustom(_ id: String) {
        if style["base"] as? String == id { style["base"] = "none" }
        style["rules"] = rules.filter { $0["background"].string != id }.map(\.object)
        style["overrides"] = Record(style)["overrides"].array.filter { $0["background"].string != id }.map(\.object)
        style["custom"] = custom.filter { $0 != id }
    }
    mutating func reuse(_ old: Record) {
        guard old["data"]["club"].string == frame["data"]["club"].string else { return }
        let previous = ClubImageDraft(frame: old, images: images)
        let club = frame["data"]["club"].string
        let before = old["data"]["clubs"].array.first { $0.id == club } ?? Record()
        let after = frame["data"]["clubs"].array.first { $0.id == club } ?? Record()
        let sameGround =
            before["stadiumId"].exists || after["stadiumId"].exists
            ? before["stadiumId"].string == after["stadiumId"].string
            : before["stadium"].string == after["stadium"].string
        if before["identity"].string == after["identity"].string {
            for key in Self.keys where ground[key] == nil && (key != "stadiumPhoto" || sameGround) {
                ground[key] = previous.ground[key]
            }
        }
        for game in stadiums where image(.venue(game)) == nil {
            if let id = previous.image(.venue(game)) { try? assign(id, to: .venue(game)) }
        }
        // Do not transfer a portrait across a reused player id.
        let oldPlayers = Dictionary(previous.players.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        var retained = Set<String>()
        for player in players {
            guard let former = oldPlayers[player.id],
                former["born"].string == player["born"].string,
                former["identity"].string == player["identity"].string,
                !player["identity"].string.isEmpty || former.name == player.name
            else { continue }
            retained.insert(player.id)
            if portraits[player.id] == nil, let id = previous.portraits[player.id] {
                try? assign(id, to: .portrait(player.id))
            }
        }
        if style.isEmpty, !previous.style.isEmpty, previous.style["carry"] as? Bool != false {
            style = previous.style
            style["overrides"] = Record(previous.style)["overrides"].array.filter {
                retained.contains($0["player"].string)
            }.map(\.object)
        }
    }
    func command(book: String) throws -> [String: Any] {
        guard !frame.id.isEmpty, !book.isEmpty, frame["episode"].number > 0, !frame["withdrawn_at"].exists,
            !frame["scheduled_at"].exists, stars.count <= 8, portraits.count <= 120, venues.count <= 64,
            custom.count <= 5, rules.count <= 16
        else { throw APIError.rejected }
        var input = frame["editorial"].object
        let accepted = suggestions.map { $0["image"].string }.filter { selected.contains($0) }
        let cards = portraits.keys.sorted().map { ["player": $0, "image": portraits[$0] ?? ""] }
        input["portraits"] = cards.isEmpty ? nil : cards
        input["ground"] = ground.isEmpty ? nil : ground
        input["venues"] = venues.isEmpty ? nil : venues.map(\.object)
        input["photoSelection"] = accepted.isEmpty ? nil : accepted
        input["favourites"] = stars.isEmpty ? nil : stars
        input["portraitStyle"] = style.isEmpty ? nil : style
        return ["op": "edit", "book": book, "stand": frame.id, "episode": frame["episode"].number, "input": input]
    }
}

struct ClubImageDesk: View {
    let book: Record
    let studio: Record
    @Binding var uploading: Bool
    let saved: (String) async -> Void
    @State private var draft: ClubImageDraft
    @State private var mode = 0
    @State private var player = ""
    @State private var search = ""
    @State private var missing = false
    @State private var ground = ""
    @State private var problem: String?
    @State private var scope = "season"
    @State private var metric = "goals"
    @State private var minimum = 1.0
    @State private var finish = "gold"
    @State private var complete = false
    @Environment(Session.self) private var session
    init(book: Record, studio: Record, frame: Record, uploading: Binding<Bool>, saved: @escaping (String) async -> Void)
    {
        self.book = book
        self.studio = studio
        _uploading = uploading
        self.saved = saved
        _draft = State(initialValue: ClubImageDraft(frame: frame, images: studio["teamImages"]))
    }
    private var previous: Record? {
        studio["frames"].array.last { row in
            row["day"].string < draft.frame["day"].string
                && row["data"]["club"].string == draft.frame["data"]["club"].string && row["release_at"].exists
                && !row["withdrawn_at"].exists
        }
    }
    private var visible: [Record] {
        let matched = Set(
            draft.suggestions.filter { draft.selected.contains($0["image"].string) }.map { $0["player"].string })
        return draft.players.filter { row in
            (!missing || draft.portraits[row.id] == nil && !matched.contains(row.id))
                && (search.isEmpty
                    || [row.name, row.id, row["position"].string, row["identity"].string].joined(separator: " ")
                        .localizedStandardContains(search))
        }
    }
    var body: some View {
        Section("Bilder") {
            HStack {
                Text("Folge \(draft.frame["episode"].number)").font(.headline)
                Spacer()
                if let previous { Button("Bilder übernehmen") { draft.reuse(previous) } }
                if uploading { ProgressView().controlSize(.small) }
                if complete {
                    Image(systemName: "checkmark.circle.fill").foregroundStyle(.green).accessibilityLabel("Gespeichert")
                }
                ActionButton("Speichern", confirm: "Bilder für diese Ausgabe speichern?") {
                    uploading = true
                    defer { uploading = false }
                    let result = try await session.api.record("/fm/studio", .post, try draft.command(book: book.id))
                    complete = true
                    await saved(result.id)
                }.buttonStyle(.borderedProminent)
            }
            Picker("Bilder", selection: $mode) {
                Text("Verein").tag(0)
                Text("Porträts").tag(1)
                Text("Hintergründe").tag(2)
                Text("Vorschläge").tag(3)
            }.labelsHidden().pickerStyle(.segmented)
            if let problem { Text(problem).foregroundStyle(.red) }
            switch mode {
            case 1: portraits
            case 2: backgrounds
            case 3: suggestions
            default: grounds
            }
        }.disabled(uploading)
    }
    private var grounds: some View {
        VStack(alignment: .leading, spacing: 15) {
            ForEach(ClubImageDraft.keys.indices, id: \.self) { i in
                uploadRow(ClubImageDraft.names[i], .ground(ClubImageDraft.keys[i]))
            }
            Toggle(
                "Stadionbilder aus dem Katalog ausblenden",
                isOn: Binding(
                    get: { draft.ground["hideStadiumPack"] as? Bool ?? false },
                    set: { draft.ground["hideStadiumPack"] = $0 ? true : nil }))
            ClubStadiumLibrary(frame: draft.frame)
            if draft.ground["hideStadiumPack"] as? Bool != true, draft.ground["stadiumPhoto"] == nil,
                let photo = ClubStadium.home(draft.frame["data"])
            {
                ClubStadiumImage(photo: photo, matched: true).frame(maxWidth: 440)
            }
            let matches = draft.stadiums
            if let game = matches.first(where: { ClubImageDraft.venue($0) == ground }) ?? matches.first {
                Picker("Spielort", selection: Binding(get: { ClubImageDraft.venue(game) }, set: { ground = $0 })) {
                    ForEach(matches, id: \.id) { match in
                        Text(match["stadium"].string + " · " + match["home"].string).tag(ClubImageDraft.venue(match))
                    }
                }
                uploadRow(game["stadium"].string, .venue(game))
                if draft.ground["hideStadiumPack"] as? Bool != true, draft.image(.venue(game)) == nil,
                    let photo = ClubStadium.game(draft.frame["data"], match: game)
                {
                    ClubStadiumImage(photo: photo, matched: true).frame(maxWidth: 440)
                }
            }
        }.padding(.vertical, 10)
    }
    private var portraits: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                TextField("Suchen", text: $search)
                Toggle("Ohne Bild", isOn: $missing)
                Button("Mehrere Bilder hochladen") { choose(nil) }
            }
            Text("Dateinamen müssen zur Spieler-ID oder zu einem eindeutigen Namen passen.").font(.caption)
                .foregroundStyle(.secondary)
            let list = visible
            if let person = list.first(where: { $0.id == player }) ?? list.first {
                Picker("Spieler", selection: Binding(get: { person.id }, set: { player = $0 })) {
                    ForEach(list, id: \.id) { row in Text(row.name + " · " + row["position"].string).tag(row.id) }
                }
                uploadRow(person.name, .portrait(person.id))
                let favourite = draft.stars.contains(person.id)
                Toggle(
                    "Favorit",
                    isOn: Binding(
                        get: { favourite },
                        set: { yes in
                            draft.stars.removeAll { $0 == person.id }
                            if yes && draft.stars.count < 8 { draft.stars.append(person.id) }
                        })
                ).disabled(!favourite && draft.stars.count >= 8)
                finishPicker(
                    "Hintergrund",
                    Binding(get: { draft.override(person.id) }, set: { draft.setOverride(person.id, $0) }),
                    automatic: true)
            } else {
                Text("Keine Treffer")
            }
        }.padding(.vertical, 10)
    }
    private func finishPicker(_ label: LocalizedStringKey, _ binding: Binding<String>, automatic: Bool = false)
        -> some View
    {
        Picker(label, selection: binding) {
            if automatic { Text("Automatisch").tag("") }
            ForEach(ClubImageDraft.finishes.indices, id: \.self) { i in
                Text(LocalizedStringKey(ClubImageDraft.finishNames[i])).tag(ClubImageDraft.finishes[i])
            }
            ForEach(Array(draft.custom.enumerated()), id: \.offset) { i, key in Text("Bild \(i+1)").tag(key) }
        }
    }
    private var validRule: Bool {
        let decimal = ["rating", "expectedGoals", "expectedAssists", "distanceKm"].contains(metric)
        return (0...1_000_000).contains(minimum) && minimum > 0 && (decimal || minimum.rounded() == minimum)
            && (metric != "rating" || minimum <= 10) && draft.rules.count < 16
    }
    private var backgrounds: some View {
        VStack(alignment: .leading, spacing: 12) {
            finishPicker(
                "Standard",
                Binding(get: { draft.style["base"] as? String ?? "none" }, set: { draft.style["base"] = $0 }))
            Toggle(
                "Hintergründe ausblenden",
                isOn: Binding(get: { draft.style["hidden"] as? Bool ?? false }, set: { draft.style["hidden"] = $0 }))
            Toggle(
                "Für nächste Ausgaben übernehmen",
                isOn: Binding(get: { draft.style["carry"] as? Bool ?? true }, set: { draft.style["carry"] = $0 }))
            ForEach(draft.custom, id: \.self) { id in
                HStack {
                    thumbnail(id)
                    Button("Entfernen", role: .destructive) { draft.removeCustom(id) }
                }
            }
            Button("Hochladen") { choose(.custom) }.disabled(draft.custom.count >= 5)
            Divider()
            Text("Regeln").font(.headline)
            ForEach(Array(draft.rules.enumerated()), id: \.offset) { i, rule in
                HStack {
                    Text(DeskText.label(rule["scope"].string) + " · " + DeskText.label(rule["metric"].string))
                    Text(
                        "≥ " + String(describing: rule["minimum"].raw) + " → "
                            + DeskText.label(rule["background"].string))
                    Spacer()
                    Button("Entfernen") {
                        var values = draft.rules
                        values.remove(at: i)
                        draft.style["rules"] = values.map(\.object)
                    }
                }
            }
            HStack {
                Picker("Bereich", selection: $scope) {
                    ForEach(ClubImageDraft.scopes, id: \.self) { Text(DeskText.label($0)).tag($0) }
                }
                .onChange(of: scope) { _, _ in metric = "goals" }
                let metrics = scope == "clubLeague" ? Array(ClubImageDraft.metrics.prefix(5)) : ClubImageDraft.metrics
                Picker("Wert", selection: $metric) { ForEach(metrics, id: \.self) { Text(DeskText.label($0)).tag($0) } }
            }
            HStack {
                TextField("Minimum", value: $minimum, format: .number).frame(width: 96)
                finishPicker("Hintergrund", $finish)
                Button("Hinzufügen") {
                    var rows = draft.rules.map(\.object)
                    rows.append(["scope": scope, "metric": metric, "minimum": minimum, "background": finish])
                    draft.style["rules"] = rows
                }.disabled(!validRule)
            }
        }.padding(.vertical, 10)
    }
    @ViewBuilder private var suggestions: some View {
        if draft.suggestions.isEmpty { Text("Keine Vorschläge") }
        ForEach(draft.suggestions, id: \.clubSuggestionID) { row in
            let id = row["image"].string
            let image = draft.images[id]
            HStack {
                if image["src"].string.hasPrefix("data:image/webp;base64,"),
                    let data = Data(
                        base64Encoded: String(image["src"].string.dropFirst("data:image/webp;base64,".count))),
                    let bitmap = NSImage(data: data)
                {
                    Image(nsImage: bitmap).resizable().scaledToFit().frame(width: 56, height: 56)
                } else {
                    Image(systemName: "shield").frame(width: 56, height: 56)
                }
                VStack(alignment: .leading) {
                    Text(image.name)
                    Text(image["credit"].string + " · " + image["rights"]["license"].string).font(.caption)
                }
                Spacer()
                Toggle(
                    "Auswählen",
                    isOn: Binding(
                        get: { draft.selected.contains(id) },
                        set: { yes in
                            if yes { draft.selected.insert(id) } else { draft.selected.remove(id) }
                        }))
            }
        }
    }
    private func thumbnail(_ id: String?) -> some View {
        ClubPhoto(id: id, fit: true) { Image(systemName: "photo").font(.title).foregroundStyle(.secondary) }
            .frame(width: 76, height: 62)
    }
    private func uploadRow(_ name: String, _ slot: ClubImageDraft.Slot) -> some View {
        HStack {
            let id = draft.image(slot)
            thumbnail(id)
            Text(name)
            Spacer()
            Button("Hochladen") { choose(slot) }
            if id != nil { Button("Entfernen") { try? draft.assign(nil, to: slot) } }
        }
    }
    // Local filenames are used only for matching. The public media service receives a generic filename.
    private func upload(_ file: URL) async throws -> String {
        let access = file.startAccessingSecurityScopedResource()
        defer { if access { file.stopAccessingSecurityScopedResource() } }
        let resource = try file.resourceValues(forKeys: [.contentTypeKey, .fileSizeKey])
        guard let type = resource.contentType, [UTType.jpeg, .png, .webP].contains(type),
            let ext = type.preferredFilenameExtension, let size = resource.fileSize, size > 0, size <= 15 * 1024 * 1024
        else { throw APIError.rejected }
        let manager = FileManager.default
        let directory = manager.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try manager.createDirectory(at: directory, withIntermediateDirectories: false)
        defer { try? manager.removeItem(at: directory) }
        let target = directory.appendingPathComponent("bild." + ext)
        try manager.copyItem(at: file, to: target)
        return try await session.api.uploadStudio(target, field: "cover_media_id", path: "/fm/studio")
    }
    private func choose(_ slot: ClubImageDraft.Slot?) {
        let picker = NSOpenPanel()
        picker.allowedContentTypes = [.jpeg, .png, .webP]
        picker.allowsMultipleSelection = slot == nil
        picker.canChooseDirectories = false
        guard !uploading, picker.runModal() == .OK else { return }
        let files = picker.urls
        uploading = true
        Task {
            defer { uploading = false }
            problem = nil
            var skipped = 0
            var seen = Set<String>()
            for url in files {
                do {
                    let dest: ClubImageDraft.Slot
                    if let slot {
                        dest = slot
                    } else {
                        guard let key = draft.playerID(filename: url.lastPathComponent), seen.insert(key).inserted,
                            draft.portraits[key] != nil || draft.portraits.count < 120
                        else {
                            skipped += 1
                            continue
                        }
                        dest = .portrait(key)
                    }
                    let id = try await upload(url)
                    try draft.assign(id, to: dest)
                } catch {
                    skipped += 1
                    problem = error.localizedDescription
                }
            }
            if skipped > 0 && problem == nil { problem = String(skipped) + " / " + String(files.count) }
        }
    }
}
extension Record { fileprivate var clubSuggestionID: String { self["image"].string } }
