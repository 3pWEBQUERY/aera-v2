import SwiftUI
import UniformTypeIdentifiers

/// The sandboxed helper reads a private, temporary copy and returns only the adapter's JSON projection.
enum ClubReader {
    static func read(_ input: URL, clubs: [String]) async throws -> Record {
        guard
            let executable = Bundle.main.executableURL?.deletingLastPathComponent()
                .appendingPathComponent("OvateoFM"),
            FileManager.default.isExecutableFile(atPath: executable.path)
        else {
            throw EditFailure(
                "In diesem Build fehlt der lokale Spielstandleser. Verwende die App aus dem Installationspaket oder eine JSON-Datei."
            )
        }
        guard clubs.count <= 128,
            clubs.allSatisfy({ $0.range(of: "^[0-9]{1,24}$", options: .regularExpression) != nil })
        else { throw APIError.rejected }
        let task = Process()
        let result = try await withTaskCancellationHandler {
            try await Task.detached(priority: .utility) { () throws -> Data in
                let access = input.startAccessingSecurityScopedResource()
                defer { if access { input.stopAccessingSecurityScopedResource() } }
                let resource = try input.resourceValues(forKeys: [
                    .isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey,
                ])
                guard resource.isRegularFile == true, resource.isSymbolicLink != true,
                    let bytes = resource.fileSize,
                    (1...536_870_912).contains(bytes)
                else {
                    throw EditFailure("Wähle eine lokale Spielstanddatei bis 512 MB.")
                }
                let files = FileManager.default
                let root = files.temporaryDirectory.appendingPathComponent(
                    UUID().uuidString, isDirectory: true)
                try files.createDirectory(
                    at: root, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
                defer { try? files.removeItem(at: root) }
                let copy = root.appendingPathComponent("save.fm")
                try files.copyItem(at: input, to: copy)
                let output = Pipe()
                task.executableURL = executable
                task.arguments = [copy.path, clubs.joined(separator: ",")]
                task.standardInput = FileHandle.nullDevice
                task.standardOutput = output
                task.standardError = FileHandle.nullDevice
                task.environment = [:]
                try task.run()
                let data = try output.fileHandleForReading.readToEnd() ?? Data()
                task.waitUntilExit()
                guard task.terminationStatus == 0, !data.isEmpty, data.count <= 24_000_000 else {
                    throw EditFailure("Der lokale Spielstandleser konnte die Datei nicht verarbeiten.")
                }
                return data
            }.value
        } onCancel: {
            if task.isRunning { task.terminate() }
        }
        try Task.checkCancellation()
        let resultData = try Record(data: result)
        switch resultData["error"].string {
        case "build": throw EditFailure("Diese Spielversion wird noch nicht unterstützt.")
        case "schema":
            throw EditFailure(
                "Das Datenformat oder der ausgewählte Verein passt nicht zu diesem Spielstand.")
        case "size": throw EditFailure("Der Spielstand ist zu gross für die lokale Verarbeitung.")
        case "": return resultData
        default:
            throw EditFailure(
                "Die Datei lässt sich nicht lesen. Wähle einen vollständigen FM26- oder FM27-Spielstand.")
        }
    }
}

struct ClubFile: View {
    @Binding var queue: ClubFileQueue
    let allowBatch: Bool
    let alreadyLoaded: Bool
    let receive: (Record?) throws -> Void
    @Binding var problem: String?
    @State private var worker: Task<Void, Never>?
    @State private var input: URL?
    @State private var choices = [Record]()
    @State private var selection = [String]()
    @State private var query = ""
    @State private var active = UUID()
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if !queue.finished.isEmpty {
                Label(
                    "Gespeicherte Spielstände · \(queue.finished.count)", systemImage: "checkmark.circle.fill"
                )
                .foregroundStyle(.secondary)
            }
            if let head = queue.waiting.first {
                HStack {
                    Text(head.file.lastPathComponent).lineLimit(1).truncationMode(.middle).privacySensitive()
                    Spacer()
                    Text("Wartend · " + String(queue.waiting.count)).foregroundStyle(.secondary)
                    if worker == nil && !alreadyLoaded && choices.isEmpty {
                        Button("Erneut lesen") { open(head.file) }
                    }
                    Button("Überspringen") {
                        stop()
                        try? receive(nil)
                        queue.advance()
                    }
                }
            }
            if worker != nil {
                HStack {
                    ProgressView("Spielstand lokal auslesen …").controlSize(.small)
                    Spacer()
                    Button("Abbrechen") { stop() }
                }
            } else {
                HStack {
                    Button(
                        allowBatch ? "Dateien hinzufügen …" : "Spielstand wählen …",
                        systemImage: "doc.badge.plus",
                        action: choose
                    )
                    .disabled(queue.waiting.count >= 24)
                    if allowBatch {
                        if queue.folder != nil {
                            Button("Beobachtung beenden") {
                                if queue.waiting.first?.folder != nil {
                                    stop()
                                    try? receive(nil)
                                }
                                queue.watch(nil)
                            }
                        } else {
                            Button("Ordner beobachten …", systemImage: "folder.badge.plus") {
                                let chooser = NSOpenPanel()
                                chooser.canChooseFiles = false
                                chooser.canChooseDirectories = true
                                if chooser.runModal() == .OK, let directory = chooser.url { queue.watch(directory) }
                            }
                        }
                    }
                }
                if queue.folder != nil {
                    Text("Nur während dieses Imports. Jede Datei wird vor dem Speichern einzeln bestätigt.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Text("FM26, FM27 oder Ovateo-JSON. Die Originaldatei bleibt auf deinem Mac.").font(.caption)
                    .foregroundStyle(
                        .secondary)
                if !choices.isEmpty, let input {
                    DisclosureGroup("Vereine auswählen (\(selection.count))") {
                        TextField("Verein suchen", text: $query)
                        Text("Der zuerst gewählte Verein ist der Hauptverein.").foregroundStyle(.secondary)
                        ScrollView {
                            LazyVStack(alignment: .leading) {
                                ForEach(
                                    choices.filter {
                                        query.isEmpty || $0.name.localizedCaseInsensitiveContains(query)
                                            || $0.id == query
                                    }, id: \.id
                                ) { item in
                                    Toggle(
                                        (selection.first == item.id ? "★ " : "") + item.name + " · " + item.id,
                                        isOn: Binding(
                                            get: { selection.contains(item.id) },
                                            set: { selected in
                                                if selected {
                                                    selection.append(item.id)
                                                } else {
                                                    selection.removeAll { $0 == item.id }
                                                }
                                                try? receive(nil)
                                            })
                                    ).disabled(!selection.contains(item.id) && selection.count >= 128)
                                }
                            }
                        }.frame(height: 180)
                        Button("Auswahl auslesen") { parse(input, clubs: selection) }.disabled(
                            selection.isEmpty)
                    }
                }
            }
        }.onChange(of: queue.waiting.first?.id, initial: true) { _, _ in
            guard !alreadyLoaded else { return }
            if let file = queue.waiting.first?.file {
                open(file)
            } else {
                stop()
                input = nil
                choices = []
            }
        }.onDisappear { stop() }
    }
    private func choose() {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [UTType(filenameExtension: "fm") ?? .data, .json]
        panel.allowsMultipleSelection = allowBatch
        guard panel.runModal() == .OK, let file = panel.url else { return }
        if !allowBatch {
            open(file)
            return
        }
        guard panel.urls.count + queue.waiting.count <= 24 else {
            problem = "Die Warteschlange fasst bis zu 24 Dateien."
            return
        }
        queue.append(panel.urls)
    }
    private func open(_ file: URL) {
        stop()
        choices = []
        query = ""
        selection = []
        input = nil
        try? receive(nil)
        if file.pathExtension.lowercased() == "fm" {
            parse(file, clubs: [])
            return
        }
        let access = file.startAccessingSecurityScopedResource()
        defer { if access { file.stopAccessingSecurityScopedResource() } }
        do {
            guard let bytes = try file.resourceValues(forKeys: [.fileSizeKey]).fileSize,
                bytes <= 4 * 1024 * 1024
            else {
                throw EditFailure("Die Datei ist grösser als 4 MB.")
            }
            try receive(Record(data: Data(contentsOf: file)))
        } catch { problem = error.localizedDescription }
    }
    private func stop() {
        active = UUID()
        worker?.cancel()
        worker = nil
    }
    private func parse(_ file: URL, clubs: [String]) {
        let token = UUID()
        active = token
        worker = Task {
            defer { if active == token { worker = nil } }
            do {
                let data = try await ClubReader.read(file, clubs: clubs)
                guard active == token, !Task.isCancelled else { return }
                input = file
                choices = data["catalogue"].array.compactMap { row in
                    guard row.array.count >= 2 else { return nil }
                    return Record(["id": row.array[0].string, "name": row.array[1].string])
                }
                if data["packet"].exists {
                    selection = data["packet"]["clubs"].array.map(\.id)
                    try receive(data["packet"])
                } else if choices.isEmpty {
                    throw EditFailure("Keine lesbaren Vereine gefunden.")
                }
            } catch { if active == token && !Task.isCancelled { problem = error.localizedDescription } }
        }
    }
}

struct PersonalClub: View {
    let data: Record
    let refresh: () async -> Void
    @Environment(Session.self) private var session
    @State private var importing = false
    @State private var problem: String?
    var body: some View {
        GroupBox {
            VStack(alignment: .leading, spacing: 12) {
                Text("Mein privater Spielstand").font(.title3.bold())
                if data.exists {
                    Text(
                        data["season"].string + " · " + data["day"].string + " · "
                            + String(data["players"].array.count)
                            + " Spieler")
                }
                HStack {
                    Button(data.exists ? "Ersetzen …" : "Importieren …") { importing = true }
                    if data.exists {
                        Button("Exportieren …") {
                            let panel = NSSavePanel()
                            panel.allowedContentTypes = [.json]
                            panel.nameFieldStringValue = "Spielstand.json"
                            guard panel.runModal() == .OK, let file = panel.url else { return }
                            do { try data.data().write(to: file, options: .atomic) } catch {
                                problem = error.localizedDescription
                            }
                        }
                        ActionButton(
                            "Löschen", confirm: "Den privat gespeicherten Spielstand löschen?", destructive: true
                        ) {
                            _ = try await session.api.record(
                                "/fm/fan", .post, ["op": "personal", "packet": NSNull()])
                            await refresh()
                        }
                    }
                    Spacer()
                }
            }.padding(8)
        }.problem($problem)
            .sheet(isPresented: $importing) {
                ClubImport(book: Record(), index: [], correcting: nil) { _ in await refresh() }
            }
    }
}

struct ClubFileQueue {
    struct Job: Identifiable {
        let id = UUID()
        let file: URL
        let folder: URL?
    }
    struct Signature: Equatable {
        let bytes: Int
        let modified: Date
    }
    private(set) var waiting = [Job]()
    private(set) var folder: URL?
    private var seen = [URL: Signature]()
    private var sent = [URL: Signature]()
    var finished = [Record]()
    mutating func append(_ files: [URL]) {
        var existing = Set(waiting.map(\.file))
        for file in files
        where waiting.count < 24 && ["fm", "json"].contains(file.pathExtension.lowercased())
            && existing.insert(file).inserted
        {
            waiting.append(Job(file: file, folder: nil))
        }
    }
    mutating func advance() { if !waiting.isEmpty { waiting.removeFirst() } }
    mutating func watch(_ next: URL?, keepingCurrent: Bool = false) {
        let preserved = keepingCurrent ? waiting.first?.id : nil
        if let prior = folder { waiting.removeAll { $0.folder == prior && $0.id != preserved } }
        folder = next
        seen = [:]
        sent = [:]
    }
    mutating func scan(_ snapshot: [URL: Signature], now: Date) {
        guard let folder else { return }
        defer { seen = snapshot }
        sent = sent.filter { snapshot[$0.key] != nil }
        for (file, signature) in snapshot.sorted(by: { $0.value.modified < $1.value.modified })
        where waiting.count < 24 {
            guard file.pathExtension.lowercased() == "fm", signature.bytes > 0,
                now.timeIntervalSince(signature.modified) > 10, seen[file] == signature,
                sent[file] != signature,
                !waiting.contains(where: { $0.file == file })
            else { continue }
            waiting.append(Job(file: file, folder: folder))
            sent[file] = signature
        }
    }
    static func contents(_ directory: URL) throws -> [URL: Signature] {
        let keys: Set<URLResourceKey> = [
            .fileSizeKey, .contentModificationDateKey, .isRegularFileKey, .isSymbolicLinkKey,
        ]
        let files = try FileManager.default.contentsOfDirectory(
            at: directory, includingPropertiesForKeys: Array(keys),
            options: [.skipsHiddenFiles, .skipsSubdirectoryDescendants, .skipsPackageDescendants])
        var result = [URL: Signature]()
        for file in files where file.pathExtension.lowercased() == "fm" {
            guard let info = try? file.resourceValues(forKeys: keys), info.isRegularFile == true,
                info.isSymbolicLink != true,
                let size = info.fileSize, let changed = info.contentModificationDate
            else { continue }
            result[file] = Signature(bytes: size, modified: changed)
        }
        return result
    }
}
