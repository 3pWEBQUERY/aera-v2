#if os(iOS)
import SwiftUI
import PhotosUI
import AVFoundation
import UniformTypeIdentifiers

struct ClubDraft {
    enum Kind: String, CaseIterable { case text, image, video, link, poll }
    var kind: Kind = .text
    var title = ""
    var author = ""
    var text = ""
    var options = ["", ""]
    var multiple = false
    var expires = false
    var close = Date.now.addingTimeInterval(86_400)
    var link = ""
    var flair = ""
    var announcement = false

    func body(access: ClubAccess, media: [String], now: Date) -> [String: Any]? {
        guard access.canStart, !title.clubTrimmed.isEmpty, title.clubTrimmed.utf16.count <= 200,
              text.utf16.count <= 20_000 else { return nil }
        var value: [String: Any] = ["type": kind.rawValue, "title": title.clubTrimmed, "blocks": clubBlocks(text)]
        if access.needsName {
            guard !author.clubTrimmed.isEmpty, author.clubTrimmed.utf16.count <= 80 else { return nil }
            value["author_name"] = author.clubTrimmed
        }
        if announcement && access.viewer["role"].string == "creator" { value["announcement"] = true }
        if !flair.isEmpty { value["flair_id"] = flair }
        switch kind {
        case .text: break
        case .link:
            guard let url = URL(string: link.clubTrimmed),
                  ["http","https"].contains(url.scheme?.lowercased() ?? ""),
                  url.user == nil, url.password == nil, url.host?.isEmpty == false,
                  url.absoluteString.count <= 2000 else { return nil }
            value["link_url"] = url.absoluteString
        case .image, .video:
            guard (1...(kind == .image ? 10 : 1)).contains(media.count) else { return nil }
            value["media_ids"] = media
        case .poll:
            let labels = options.map(\.clubTrimmed)
            guard (2...10).contains(labels.count), Set(labels).count == labels.count,
                  labels.allSatisfy({ !$0.isEmpty && $0.utf16.count <= 100 }),
                  !expires || close > now else { return nil }
            var poll: [String: Any] = ["options": labels, "multiple_choice": multiple]
            if expires { poll["closes_at"] = close.ISO8601Format() }
            value["poll"] = poll
        }
        return value
    }
}

struct ClubComposer: View {
    let access: ClubAccess
    let created: (Record) async -> Void
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var draft = ClubDraft()
    @State private var photos: [PhotosPickerItem] = []
    @State private var movie: PhotosPickerItem?
    @State private var busy = false
    @State private var issue: String?
    private var words: ClubWords { ClubWords(session.member?.locale) }
    private var flairs: [Record] { access.forum["flairs"].array.filter { $0["kind"].string == "thread" } }
    private var canSubmit: Bool {
        let count = draft.kind == .image ? photos.count : (movie == nil ? 0 : 1)
        return draft.body(access: access, media: Array(repeating: "", count: count), now: .now) != nil
    }
    var body: some View {
        NavigationStack {
            Form {
                if let rules = access.forum["rules"].string.nonempty { DisclosureGroup("Regeln") { Text(rules) } }
                Section {
                    if access.needsName { TextField("Dein Name", text: $draft.author) }
                    Picker("Format", selection: $draft.kind) {
                        Text("Text").tag(ClubDraft.Kind.text)
                        Text("Bilder").tag(ClubDraft.Kind.image)
                        Text("Video").tag(ClubDraft.Kind.video)
                        Text("Link").tag(ClubDraft.Kind.link)
                        Text(words.poll).tag(ClubDraft.Kind.poll)
                    }
                    TextField(draft.kind == .poll ? "Frage" : "Titel", text: $draft.title, axis: .vertical)
                    TextField("Dein Beitrag", text: $draft.text, axis: .vertical).lineLimit(3...10)
                    if !flairs.isEmpty {
                        Picker("Kennzeichen", selection: $draft.flair) {
                            Text("Ohne").tag("")
                            ForEach(flairs, id: \.id) { Text($0.name).tag($0.id) }
                        }
                    }
                    if access.viewer["role"].string == "creator" { Toggle("Ankündigung", isOn: $draft.announcement) }
                } footer: {
                    if draft.title.utf16.count > 200 || draft.text.utf16.count > 20_000 {
                        Text("Bis zu 200 Zeichen im Titel und 20’000 Zeichen im Beitrag.").foregroundStyle(.red)
                    }
                }
                details
                if busy { ProgressView("Wird veröffentlicht …") }
            }
            .disabled(busy)
            .navigationTitle(words.write)
            .navigationBarTitleDisplayMode(.inline)
            .interactiveDismissDisabled(busy)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button(words.cancel) { dismiss() }.disabled(busy) }
                ToolbarItem(placement: .confirmationAction) {
                    Button(words.publish) { Task { await publish() } }.disabled(!canSubmit || busy)
                }
            }
            .problem($issue)
        }
    }

    @ViewBuilder private var details: some View {
        switch draft.kind {
        case .text: EmptyView()
        case .link:
            if access.forum["links"].string == "blocked" { Text("Links sind nach dem ersten freigegebenen Beitrag möglich.").font(.caption) }
            TextField("https://", text: $draft.link).keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
        case .image:
            PhotosPicker(selection: $photos, maxSelectionCount: 10, selectionBehavior: .ordered, matching: .images) {
                Label("Bilder wählen · \(photos.count)/10", systemImage: "photo.on.rectangle")
            }
        case .video:
            Section {
                PhotosPicker(selection: $movie, matching: .videos) {
                    Label(movie == nil ? "Video wählen" : "Video ändern", systemImage: "video")
                }
            } footer: { Text("Bis zu drei Minuten und 50 MB.") }
        case .poll:
            Section(words.poll) {
                ForEach(draft.options.indices, id: \.self) { index in
                    TextField("Antwort \(index + 1)", text: $draft.options[index])
                }
                if draft.options.count < 10 { Button("Antwort hinzufügen") { draft.options.append("") } }
                if draft.options.count > 2 { Button("Letzte Antwort entfernen", role: .destructive) { draft.options.removeLast() } }
                Toggle("Mehrfachauswahl", isOn: $draft.multiple)
                Toggle("Enddatum festlegen", isOn: $draft.expires)
                if draft.expires { DatePicker("Ende", selection: $draft.close, in: Date.now...) }
                Text("Zwei bis zehn verschiedene Antworten mit höchstens 100 Zeichen.").font(.caption)
            }
        }
    }

    private func publish() async {
        guard !busy, canSubmit else { return }
        busy = true
        defer { busy = false }
        do {
            var media: [String] = []
            if draft.kind == .image {
                for photo in photos { media.append(try await session.api.clubPhoto(photo, forumID: access.forum.id)) }
            } else if draft.kind == .video, let movie {
                media.append(try await session.api.clubVideo(movie, forumID: access.forum.id))
            }
            guard let body = draft.body(access: access, media: media, now: .now) else { throw APIError.rejected }
            let entry = try await session.api.record(access.base + "/threads", .post, body)
            dismiss()
            await created(entry)
        } catch { issue = error.localizedDescription }
    }
}

private struct ClubMovie: Transferable {
    let url: URL
    static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(importedContentType: .movie) { file in
            let ext = file.file.pathExtension.lowercased()
            guard ["mp4", "mov", "m4v"].contains(ext) else { throw APIError.rejected }
            let temporary = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString).appendingPathExtension(ext)
            try FileManager.default.copyItem(at: file.file, to: temporary)
            return ClubMovie(url: temporary)
        }
    }
}

extension API {
    func clubPhoto(_ picker: PhotosPickerItem, forumID: String) async throws -> String {
        guard let data = try await picker.loadTransferable(type: Data.self), let image = UIImage(data: data) else { throw APIError.rejected }
        return try await uploadPhoto(image, forumID: forumID)
    }
    fileprivate func clubVideo(_ picker: PhotosPickerItem, forumID: String) async throws -> String {
        guard let movie = try await picker.loadTransferable(type: ClubMovie.self) else { throw APIError.rejected }
        defer { try? FileManager.default.removeItem(at: movie.url) }
        let asset = AVURLAsset(url: movie.url)
        let seconds = try await asset.load(.duration).seconds
        let ext = movie.url.pathExtension
        guard seconds.isFinite, seconds > 0, seconds <= 180,
              let size = try movie.url.resourceValues(forKeys: [.fileSizeKey]).fileSize, size <= 50 * 1024 * 1024,
              let mime = UTType(filenameExtension: ext)?.preferredMIMEType else { throw APIError.rejected }
        let upload = try await record("/media", .post, [
            "kind":"video", "purpose":"community", "forum_id":forumID, "file_name":"Club." + ext,
            "mime_type":mime, "size_bytes":size, "duration_ms":max(1, Int(seconds * 1000))
        ])
        guard let url = URL(string: upload["upload_url"].string), Routes.secure(url),
              upload["method"].string == "PUT", let id = upload["media_id"].string.nonempty else { throw APIError.rejected }
        var request = URLRequest(url: url)
        request.httpMethod = "PUT"
        request.allHTTPHeaderFields = upload["headers"].raw as? [String:String]
        let response = try await URLSession(configuration: .ephemeral).upload(for: request, fromFile: movie.url)
        guard let http = response.1 as? HTTPURLResponse, (200..<300).contains(http.statusCode) else { throw APIError.unexpected }
        let completed = try await record("/media/" + id.segment + "/complete", .post)
        guard ["ready", "processing"].contains(completed["status"].string) else { throw APIError.rejected }
        return id
    }
}
#endif
