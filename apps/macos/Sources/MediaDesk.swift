import SwiftUI
import UniformTypeIdentifiers

struct MediaDesk: View {
    let mediaID: String
    @Environment(Session.self) private var session
    @State private var action: StudioAction?
    @State private var language = "de"
    @State private var label = ""
    @State private var file: URL?
    @State private var refresh = 0
    private var path: String { "/media/" + mediaID.segment }
    private var languages: [String] {
        let body = StudioAction.catalog["post /media/:id/captions"]["body"]
        return body["children"].array.first { $0["key"].string == "language" }?["values"].array.map(\.string) ?? []
    }
    var body: some View {
        MemberList(path) { row, _, reload in
            let video = row["kind"].string == "video"
            Section(row.name) {
                LabeledContent(
                    "Grösse",
                    value: ByteCountFormatter.string(fromByteCount: Int64(row["size_bytes"].number), countStyle: .file))
                LabeledContent("Stand", value: row.status)
                if row["kind"].string == "image" { StudioPreview(path: "/v1/images/" + mediaID.segment + "/display") }
                if row["alt_text"].exists { Text(row["alt_text"].string).textSelection(.enabled) }
                Button(video ? "Kapitel, Vorschau und Beschreibung" : "Beschreibung bearbeiten") {
                    action = StudioAction(title: "Mediendetails", operation: "patch /media/:id", path: path, seed: row)
                }
                FileButton(path: path + "/link", title: row.name, media: true)
            }
            if video {
                Section("Kapitel") {
                    Records(row["chapters"].array) { item in
                        let seconds = item["starts_at_ms"].number / 1000
                        LabeledContent(item.name, value: String(format: "%d:%02d", seconds / 60, seconds % 60))
                    }
                }
                Section("Untertitel") {
                    Records(row["captions"].array) { item in
                        HStack {
                            Text(item.name + " · " + item["language"].string)
                            Spacer()
                            ActionButton("Entfernen", confirm: "Untertitel dieser Sprache entfernen?", destructive: true) {
                                _ = try await session.api.record(path + "/captions/" + item.id.segment, .delete)
                                await reload()
                            }
                        }
                    }
                    Picker("Sprache", selection: $language) {
                        ForEach(languages, id: \.self) { code in
                            Text(Locale(identifier: "de_CH").localizedString(forLanguageCode: code) ?? code).tag(code)
                        }
                    }
                    TextField("Bezeichnung", text: $label)
                    Button(file?.lastPathComponent ?? "WebVTT-Datei auswählen …") {
                        let panel = NSOpenPanel()
                        panel.allowedContentTypes = [UTType(filenameExtension: "vtt") ?? .plainText]
                        if panel.runModal() == .OK { file = panel.url }
                    }
                    ActionButton("Untertitel hochladen", confirm: "Vorhandene Untertitel dieser Sprache werden ersetzt.") {
                        guard let file else { return }
                        let access = file.startAccessingSecurityScopedResource()
                        defer { if access { file.stopAccessingSecurityScopedResource() } }
                        guard let size = try file.resourceValues(forKeys: [.fileSizeKey]).fileSize, size < 1_048_577,
                            try String(contentsOf: file, encoding: .utf8).hasPrefix("WEBVTT")
                        else { throw EditFailure("Wähle eine WebVTT-Datei mit maximal 1 MB.") }
                        let response = try await session.api.record(
                            path + "/captions", .post, ["language": language, "label": label, "size_bytes": size])
                        try await session.api.transferStudioFile(file, upload: response)
                        self.file = nil
                        label = ""
                        await reload()
                    }.disabled(file == nil || label.isEmpty || label.count > 50)
                }
            }
        }.navigationTitle("Medien").id(refresh)
            .sheet(item: $action) { task in StudioEditor(task) { _ in refresh += 1 } }
    }
}
