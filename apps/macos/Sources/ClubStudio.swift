import SwiftUI

struct ClubStudio: View {
    @Environment(Session.self) private var session
    @State private var bookID = ""
    @State private var editionID = ""
    @State private var photos = false
    @State private var uploadingPhotos = false
    init(opening: StudioPageQuery = StudioPageQuery()) {
        _bookID = State(initialValue: opening["book"])
        _editionID = State(initialValue: opening["at"])
        _photos = State(initialValue: opening["view"] == "photos")
    }
    @State private var pending: StudioAction?
    @State private var importing = false
    @State private var correcting: Record?
    @State private var source = MemberResource()
    @State private var message: String?
    private let path = "/fm/studio"
    private var team: Member.Team? { session.member?.team }
    private var owner: Bool { team == nil }
    private var editorial: Bool { team?.roles.contains("editorial") ?? true }
    static func route(book: String, at: String) -> String {
        let selected = UUID(uuidString: book) != nil ? book : nil
        return Routes.query(
            "/fm/studio", [("book", selected), ("at", selected != nil && UUID(uuidString: at) != nil ? at : nil)])
    }
    private var route: String { Self.route(book: bookID, at: editionID) }
    var body: some View {
        List {
            if let error = source.problem { Retry(error: error) { await load() } }
            if let data = source.value {
                let books = data["books"].array
                let book = books.first { $0.id == bookID } ?? books.first ?? Record()
                Section("Vereinsheft") {
                    if owner {
                        command("Verfügbarkeit", "enable", ["enabled": data["enabled"].bool])
                    }
                    if data["enabled"].bool {
                        command("Neues Heft", "book")
                        if !books.isEmpty {
                            Picker(
                                "Heft",
                                selection: Binding(
                                    get: { book.id },
                                    set: {
                                        bookID = $0
                                        editionID = ""
                                    })
                            ) {
                                Records(books) { Text($0.name).tag($0.id) }
                            }
                            .disabled(uploadingPhotos)
                            if editorial {
                                Picker("Bereich", selection: $photos) {
                                    Text("Redaktion").tag(false)
                                    Text("Bilder").tag(true)
                                }.pickerStyle(.segmented).disabled(uploadingPhotos)
                            }
                            if !photos || !editorial {
                                HStack {
                                    command("Heft bearbeiten", "book", ["book": book.id, "input": book.raw])
                                    command(
                                        "Archivierung", "archive",
                                        ["book": book.id, "archived": !book["archived"].bool])
                                    command("Zugangsregel", "rule", ["book": book.id])
                                    command("Challenge erstellen", "challenge", ["book": book.id])
                                }
                                if editorial {
                                    Button("Spielstand importieren …", systemImage: "square.and.arrow.down") {
                                        correcting = nil
                                        importing = true
                                    }
                                }
                                command(
                                    "Stream-Einblendung", "overlay",
                                    ["action": "configure", "design": data["overlay"].raw])
                                if owner {
                                    Button("Neue Stream-Adresse erzeugen") {
                                        pending = make(
                                            "Stream-Adresse erzeugen", "overlay", ["action": "rotate"],
                                            "Bisherige Adresse ungültig machen und eine neue erzeugen?")
                                    }
                                }
                                Text(
                                    "\(data["queue"].number) in der Warteschlange · "
                                        + (data["paused"].bool ? "Pausiert" : "Bereit")
                                ).foregroundStyle(.secondary)
                            }
                        }
                    }
                }
                if !book.id.isEmpty {
                    let index = data["index"].array
                    let frame =
                        data["frames"].array.first { $0.id == editionID } ?? data["frames"].array.last ?? Record()
                    if !index.isEmpty {
                        Section("Ausgaben") {
                            Picker(
                                "Folge",
                                selection: Binding(
                                    get: { editionID.nonempty ?? frame.id },
                                    set: {
                                        bookID = book.id
                                        editionID = $0
                                    })
                            ) {
                                Records(index) { row in
                                    Text(
                                        "Folge \(row["episode"].number) · \(row["season"].string) · \(row["day"].string) · v\(row["revision"].number)"
                                    ).tag(row.id)
                                }
                            }
                            .disabled(uploadingPhotos)
                            if !frame.id.isEmpty && (!photos || !editorial) {
                                if editorial && !frame["withdrawn_at"].exists {
                                    NavigationLink("Als Leser ansehen") {
                                        ClubPreview(
                                            handle: book["handle"].string, slug: book["slug"].string, stand: frame.id)
                                    }
                                    Button("Spielstand korrigieren") {
                                        correcting = frame
                                        importing = true
                                    }
                                }
                                edition(frame, book: book.id)
                            }
                        }
                    }
                    if photos && editorial {
                        if let target = ClubImageDraft.target(data["frames"].array, requested: editionID) {
                            ClubImageDesk(book: book, studio: data, frame: target, uploading: $uploadingPhotos) { id in
                                if !id.isEmpty && id != editionID {
                                    bookID = book.id
                                    editionID = id
                                } else {
                                    await load()
                                }
                            }.id(book.id + target.id)
                        } else {
                            Section("Bilder") {
                                Text("Importiere einen Spielstand, um Bilder zu bearbeiten.")
                                ClubStadiumLibrary()
                                Button("Spielstand importieren …", systemImage: "square.and.arrow.down") {
                                    correcting = nil
                                    importing = true
                                }
                            }
                        }
                    } else {
                        forGroup("Zugangsregeln", data["rules"].array, book: book.id, key: "rule")
                        forGroup("Abstimmungen", data["rounds"].array, book: book.id, key: "round")
                        forGroup("Fanbeiträge", data["entries"].array, book: book.id, key: "entry")
                        forGroup("Plätze", data["seats"].array, book: book.id, key: "seat")
                        forGroup("Challenges", data["challenges"].array, book: book.id, key: "challenge")
                        if !data["reports"].array.isEmpty {
                            Section("Auswertungen") { DeskFacts(row: data["reports"]) }
                        }
                    }
                }
            }
        }.overlay { if source.loading { ProgressView() } }
            .task(id: route) { await load() }
            .navigationTitle("Vereinsheft")
            .sheet(item: $pending) { action in
                StudioEditor(action) { _ in await load() }
            }
            .sheet(isPresented: $importing) {
                let books = source.value?["books"].array ?? []
                let selected = books.first { $0.id == bookID } ?? books.first ?? Record()
                ClubImport(book: selected, index: source.value?["index"].array ?? [], correcting: correcting) {
                    selectedID in
                    if !selectedID.isEmpty && selectedID != editionID {
                        bookID = selected.id
                        editionID = selectedID
                    } else {
                        await load()
                    }
                }
            }
    }
    @ViewBuilder private func edition(_ frame: Record, book: String) -> some View {
        let ids = ["book": book, "stand": frame.id]
        if frame["withdrawn_at"].exists {
            Text("Zurückgezogen am " + frame["withdrawn_at"].date)
        } else {
            command(
                "Redaktion bearbeiten", "edit",
                ["book": book, "stand": frame.id, "input": frame["editorial"].raw, "episode": frame["episode"].number])
            if frame["scheduled_at"].exists {
                Text("Geplant für " + frame["scheduled_at"].date)
                command("Planung aufheben", "unschedule", ids)
            } else if frame["release_at"].exists {
                Text("Veröffentlicht am " + frame["release_at"].date)
                if owner {
                    ActionButton("Rückzug prüfen") {
                        let result = try await session.api.record(
                            path, .post, ["op": "review", "stand": frame.id, "book": book])
                        pending = make(
                            "Ausgabe zurückziehen", "withdraw",
                            ["book": book, "stand": frame.id, "affected": result["affected"].number],
                            "Betroffene Käufer · \(result["affected"].number). Ausgabe wirklich zurückziehen?")
                    }
                }
            } else if owner {
                ActionButton("Veröffentlichung prüfen") {
                    let review = try await session.api.record(
                        path, .post, ["op": "review", "stand": frame.id, "book": book])
                    message = "Betroffene Änderungen · \(review["changes"].array.count)"
                }
                if let message { Text(message) }
                command("Veröffentlichen oder planen", "release", ids)
            }
            command("Abstimmung hinzufügen", "round", ids)
            command("Live-Signal senden", "signal", ids)
        }
        DisclosureGroup("Redaktion") { DeskFacts(row: frame["editorial"]) }
    }
    @ViewBuilder private func forGroup(_ title: String, _ rows: [Record], book: String, key: String) -> some View {
        if !rows.isEmpty {
            Section(title) {
                Records(rows) { item in
                    DisclosureGroup(DeskText.title(item, fallback: title)) {
                        DeskFacts(row: item)
                        if key == "entry" { command("Moderieren", "moderate", ["book": book, "entry": item.id]) }
                        if key == "seat" { command("Zuteilen", "allocate", ["book": book, "seat": item.id]) }
                        if key == "challenge" { command("Antworten", "respond", ["book": book, "challenge": item.id]) }
                        if key == "round" {
                            command(
                                "Auflösen", "resolve",
                                [
                                    "book": book, "round": item.id,
                                    "stand": editionID.nonempty ?? source.value?["frames"].array.last?.id ?? "",
                                ])
                        }
                        if key == "rule" { command("Ändern", "rule", ["book": book, "input": item.raw]) }
                    }
                }
            }
        }
    }
    private func make(_ name: String, _ op: String, _ seed: [String: Any], _ warning: String) -> StudioAction {
        StudioAction(
            title: name, operation: "post /fm/studio/" + op, path: path, seed: Record(seed), message: warning,
            destructive: op == "withdraw")
    }
    @ViewBuilder private func command(_ name: String, _ op: String, _ seed: [String: Any] = [:]) -> some View {
        let item = make(name, op, seed, name + " – Auswahl bestätigen?")
        if item.allowed(team) { Button(name) { pending = item } }
    }
    private func load() async { await source.fetch(route, session.api) }
}

struct ClubImport: View {
    let book: Record
    let index: [Record]
    let correcting: Record?
    let finished: (String) async -> Void
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var packet: ClubPacket?
    @State private var queue = ClubFileQueue()
    @State private var metadata = [String: String]()
    @State private var include = Set(ClubPacket.datasets).subtracting(["finances"])
    @State private var episode = 1
    @State private var reason = ""
    @State private var problem: String?
    @State private var review: Record?
    @State private var conflicts = [ClubPacket.Conflict]()
    @State private var approved = Set<String>()
    @State private var busy = false
    @State private var kind = "player"
    @State private var from = ""
    @State private var to = ""
    @State private var raw = ""
    @State private var editing = false
    @State private var showMissing = 0
    private var personal: Bool { book.id.isEmpty }
    private var title: String {
        personal
            ? "Privaten Spielstand speichern" : correcting == nil ? "Spielstand importieren" : "Ausgabe korrigieren"
    }
    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Label(title, systemImage: "square.and.arrow.down").font(.title2.bold())
                Spacer()
                Button("Schliessen") { dismiss() }.keyboardShortcut(.cancelAction)
            }.padding()
            Divider()
            if editing {
                TextEditor(text: $raw).font(.body.monospaced()).padding()
                HStack {
                    Button("Verwerfen") { editing = false }
                    Spacer()
                    Button("Änderungen übernehmen") { read(Data(raw.utf8)) }
                }.padding()
            } else {
                Form {
                    if let review {
                        confirmation(review)
                    } else {
                        Section(personal ? "Privat in meinem Konto" : book.name) {
                            ClubFile(
                                queue: $queue, allowBatch: !personal && correcting == nil, alreadyLoaded: packet != nil,
                                receive: { row in
                                    if let row {
                                        try assign(ClubPacket(row))
                                    } else {
                                        packet = nil
                                        review = nil
                                    }
                                }, problem: $problem)
                            if let packet {
                                LabeledContent(
                                    "Spiel", value: packet.source["game"].string + " · " + packet.source["build"].string
                                )
                                LabeledContent("Spieltag", value: packet.source["day"].string)
                                if !personal {
                                    Stepper("Folge \(episode)", value: $episode, in: 1...1_000_000).disabled(
                                        correcting != nil)
                                }
                                if correcting != nil {
                                    TextField("Grund der Korrektur", text: $reason, axis: .vertical)
                                }
                            }
                        }
                        if let packet { settings(packet) }
                    }
                }.formStyle(.grouped)
                Divider()
                HStack {
                    if review != nil { Button("Zurück") { review = nil } }
                    Spacer()
                    if let review {
                        ActionButton(
                            "Bestätigen und speichern",
                            confirm: personal
                                ? "Bestätigte Daten privat im Konto speichern und den bisherigen Stand ersetzen?"
                                : "Geprüfte Daten in „" + book.name + "“ speichern?"
                        ) {
                            busy = true
                            defer { busy = false }
                            if personal {
                                _ = try await session.api.record(
                                    "/fm/fan", .post, ["op": "personal", "packet": review.raw])
                                await finished("")
                                dismiss()
                                return
                            }
                            var body: [String: Any] = [
                                "op": "import", "book": book.id, "episode": episode, "packet": review.raw,
                                "confirm": true,
                                "identity": approved.sorted(),
                            ]
                            if let correcting {
                                body["correct"] = correcting.id
                                body["reason"] = reason.trimmingCharacters(in: .whitespacesAndNewlines)
                            }
                            let result = try await session.api.record("/fm/studio", .post, body)
                            if queue.waiting.count > 1 || queue.folder != nil {
                                if !result.id.isEmpty && !result["duplicate"].bool {
                                    queue.finished.append(
                                        Record(["id": result.id, "day": review["day"].string, "episode": episode]))
                                    episode = min(1_000_000, episode + 1)
                                }
                                queue.advance()
                                approved.removeAll()
                                packet = nil
                                self.review = nil
                            } else {
                                queue.finished = []
                                await finished(result.id)
                                dismiss()
                            }
                        }.disabled(approved.count != conflicts.count)
                    } else {
                        ActionButton("Zuordnungen prüfen") { try await inspect() }.disabled(packet == nil)
                    }
                }.padding()
            }
        }.disabled(busy).overlay { if busy { ProgressView() } }.interactiveDismissDisabled(busy)
            .frame(width: 625, height: 570).problem($problem)
            .task(id: queue.folder) {
                guard let folder = queue.folder else { return }
                let granted = folder.startAccessingSecurityScopedResource()
                defer { if granted { folder.stopAccessingSecurityScopedResource() } }
                do {
                    while !Task.isCancelled && queue.folder == folder {
                        let current = try await Task.detached(priority: .utility) { try ClubFileQueue.contents(folder) }
                            .value
                        guard !Task.isCancelled, queue.folder == folder else { return }
                        queue.scan(current, now: .now)
                        try await Task.sleep(for: .seconds(7))
                    }
                } catch {
                    if !Task.isCancelled && queue.folder == folder {
                        queue.watch(nil, keepingCurrent: true)
                        problem = "Der Ordner kann nicht gelesen werden."
                    }
                }
            }
            .onDisappear {
                if let last = queue.finished.last { Task { await finished(last.id) } }
            }
            .onAppear {
                episode =
                    correcting?["episode"].number ?? min(1_000_000, (index.map { $0["episode"].number }.max() ?? 0) + 1)
                if let correcting {
                    include.formUnion(ClubPacket.optional + ["finances"])
                    do { try assign(ClubPacket(correcting["data"])) } catch { problem = error.localizedDescription }
                }
            }
    }
    @ViewBuilder private func settings(_ packet: ClubPacket) -> some View {
        Section("Zuordnung") {
            ForEach(["world", "season", "team", "league", "manager", "station"], id: \.self) { key in
                TextField(
                    [
                        "world": "Spielwelt", "season": "Saison", "team": "Team-ID", "league": "Liga",
                        "manager": "Trainer",
                        "station": "Station",
                    ][key] ?? key, text: Binding(get: { metadata[key] ?? "" }, set: { metadata[key] = $0 }))
            }
            DisclosureGroup("Kennungen neu zuordnen") {
                Picker("Typ", selection: $kind) {
                    Text("Spieler").tag("player")
                    Text("Team").tag("team")
                    Text("Verein").tag("club")
                    Text("Wettbewerb").tag("competition")
                    Text("Spiel").tag("matches")
                }.onChange(of: kind) { _, _ in from = "" }
                TextField("Bisherige Kennung", text: $from)
                if let name = ClubPacket.names(packet.source, kind: kind)[from] {
                    Text(name).foregroundStyle(.secondary)
                }
                TextField("Neue Kennung", text: $to)
                Button("Im gesamten Spielstand ersetzen") {
                    do {
                        self.packet = try packet.remap(kind: kind, from: from, to: to)
                        if kind == "team", metadata["team"] == from { metadata["team"] = to }
                        from = ""
                        to = ""
                    } catch { problem = error.localizedDescription }
                }.disabled(from.isEmpty || to.isEmpty)
            }
            Button("Strukturierte Daten bearbeiten …") {
                do {
                    let json = try JSONSerialization.data(
                        withJSONObject: packet.source.raw,
                        options: [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes])
                    raw = String(decoding: json, as: UTF8.self)
                    editing = true
                } catch { problem = error.localizedDescription }
            }
        }
        Section("Daten übernehmen") {
            ForEach(ClubPacket.datasets + ClubPacket.optional, id: \.self) { field in
                let dependent =
                    !include.contains("players")
                    && ["stats", "history", "transfers", "wage", "attributes"].contains(field)
                Toggle(
                    (ClubPacket.titles[field] ?? field)
                        + (ClubPacket.datasets.contains(field) ? " (\(packet.source[field].array.count))" : ""),
                    isOn: Binding(
                        get: { !dependent && include.contains(field) },
                        set: { on in if on { include.insert(field) } else { include.remove(field) } })
                ).disabled(dependent)
            }
        }
    }
    @ViewBuilder private func confirmation(_ review: Record) -> some View {
        Section(personal ? "Daten prüfen" : "Folge \(episode) · " + review["day"].string) {
            LabeledContent("Spielwelt", value: review["world"].string)
            LabeledContent("Spieler", value: String(review["players"].array.count))
            LabeledContent("Spiele", value: String(review["matches"].array.count))
            if showMissing > 0 {
                Label(
                    "\(showMissing) Spieler aus der letzten Ausgabe fehlen im gewählten Datensatz.",
                    systemImage: "exclamationmark.triangle")
            }
            if conflicts.isEmpty { Label("Keine geänderten Zuordnungen", systemImage: "checkmark.circle") }
        }
        if !conflicts.isEmpty {
            Section("Änderungen einzeln bestätigen") {
                ForEach(conflicts) { item in
                    Toggle(
                        isOn: Binding(
                            get: { approved.contains(item.id) },
                            set: { on in if on { approved.insert(item.id) } else { approved.remove(item.id) } })
                    ) {
                        VStack(alignment: .leading) {
                            Text(item.id).font(.caption.monospaced()).foregroundStyle(.secondary).textSelection(
                                .enabled)
                            Text(item.from + " → " + item.to)
                        }
                    }
                }
            }
        }
    }
    private func inspect() async throws {
        guard let packet else { return }
        busy = true
        defer { busy = false }
        let data = try packet.prepare(include: include, metadata: metadata, correcting: correcting?["data"] ?? Record())
        if let correcting {
            guard !reason.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, reason.count <= 800,
                data["day"].string == correcting["day"].string, data["season"].string == correcting["season"].string
            else {
                throw EditFailure("Gib einen Korrekturgrund an und behalte Spieltag und Saison bei.")
            }
        }
        let previous = (index + queue.finished).filter {
            !$0["withdrawn"].bool && $0["day"].string <= data["day"].string
        }
        .max {
            ($0["day"].string, $0.id) < ($1["day"].string, $1.id)
        }
        var prior = Record()
        if let previous {
            let page = try await session.api.record(
                Routes.query("/fm/studio", [("book", book.id), ("at", previous.id)]))
            guard let saved = page["frames"].array.first(where: { $0.id == previous.id }), saved["data"].exists else {
                throw APIError.unexpected
            }
            prior = saved["data"]
            guard prior["world"].string == data["world"].string else {
                throw EditFailure("Die Spielwelt stimmt nicht mit diesem Heft überein.")
            }
        }
        showMissing = Set(prior["players"].array.map(\.id)).subtracting(data["players"].array.map(\.id)).count
        conflicts = ClubPacket.conflicts(before: prior, after: data)
        approved = []
        review = data
    }
    private func read(_ data: Data) {
        do {
            try assign(ClubPacket(Record(data: data)))
            editing = false
        } catch { problem = error.localizedDescription }
    }
    private func assign(_ value: ClubPacket) throws {
        guard Set(value.source["players"].array.map(\.id)).count == value.source["players"].array.count else {
            throw EditFailure("Eine Spielerkennung kommt mehrfach vor.")
        }
        packet = value
        for key in ["world", "season", "team", "league", "station", "manager"] {
            metadata[key] = value.source[key].string
        }
        if metadata["world"] == "unconfirmed" { metadata["world"] = "" }
    }
}
