import AVKit
import SwiftUI

struct HighlightCut: Identifiable {
    let id = UUID()
    let original: Record
    let duration: Int
    var title, post, start, end, framing: String
    var focus: Double
    var captions, link: Bool
    var lines: [String]
    init(_ clip: Record = Record(), source: Record) {
        original = clip
        duration = source["duration_ms"].number
        title = clip.name
        post = clip["post_text"].string
        start = Self.clock(clip["starts_at_ms"].number)
        end = Self.clock(clip.exists ? clip["ends_at_ms"].number : min(duration, 30000))
        framing = clip["framing"].string.nonempty ?? "follow"
        focus = clip.exists ? Double(clip["focus"].number) : 50
        captions = !clip.exists || clip["show_captions"].bool
        link = !clip.exists || clip["show_link"].bool
        lines = clip["captions"].array.map { $0["text"].string }
    }
    static func clock(_ ms: Int) -> String {
        let seconds = ms / 1000
        let whole =
            seconds >= 3600
            ? String(format: "%d:%02d:%02d", seconds / 3600, (seconds / 60) % 60, seconds % 60)
            : String(format: "%d:%02d", seconds / 60, seconds % 60)
        return whole + String(format: ".%03d", ms % 1000)
    }
    static func milliseconds(_ value: String) -> Int? {
        let text = value.trimmedMarketText.replacingOccurrences(of: ",", with: ".")
        guard text.range(of: #"^(?:[0-9]{1,3}:){0,2}[0-9]{1,4}(\.[0-9]{1,3})?$"#, options: .regularExpression) != nil
        else { return nil }
        let parts = text.split(separator: ":")
        guard let last = parts.last, let seconds = Double(last), parts.count == 1 || seconds < 60 else { return nil }
        let minutes = parts.dropLast().reduce(0) { $0 * 60 + (Int($1) ?? 0) }
        return minutes * 60000 + Int((seconds * 1000).rounded())
    }
    var validTime: Bool {
        guard let from = Self.milliseconds(start), let to = Self.milliseconds(end), to <= duration else { return false }
        return (5000...90000).contains(to - from)
    }
    func payload() throws -> [String: Any] {
        guard validTime, let from = Self.milliseconds(start), let to = Self.milliseconds(end) else {
            throw EditFailure("Ein Clip dauert mindestens 5 und höchstens 90 Sekunden.")
        }
        guard (1...100).contains(title.trimmedMarketText.utf16.count) else {
            throw EditFailure("Gib dem Clip einen Titel.")
        }
        guard post.utf16.count <= 2200, (0...100).contains(focus), ["follow", "fill", "fit"].contains(framing),
            lines.count <= 500, lines.allSatisfy({ $0.utf16.count <= 80 })
        else { throw APIError.rejected }
        var data: [String: Any] = [
            "title": title.trimmedMarketText, "post_text": post.trimmedMarketText,
            "starts_at_ms": from, "ends_at_ms": to, "framing": framing, "focus": Int(focus),
            "show_captions": captions, "show_link": link,
        ]
        if original.exists { data["captions"] = lines.map(\.trimmedMarketText) }
        return data
    }
    func path(for run: String) -> String {
        original.exists
            ? "/creators/me/highlight-clips/" + original.id.segment
            : "/creators/me/highlights/" + run.segment + "/clips"
    }
}

struct HighlightCuts: View {
    let run: Record
    let reload: () async -> Void
    @Environment(Session.self) private var session
    @Environment(\.scenePhase) private var phase
    @State private var editor: HighlightCut?
    @State private var playing: HighlightPlayback?
    @State private var sending = false
    private var clips: [Record] { run["clips"].array }
    private var waiting: Bool {
        !["ready", "failed"].contains(run["status"].string) || clips.contains { $0["status"].string == "queued" }
    }
    private var canFollow: Bool {
        !waiting && clips.contains(where: { $0["framing"].string == "fill" })
            && !clips.contains(where: { $0["framing"].string == "follow" })
    }
    var body: some View {
        Section {
            HStack {
                Text(run["source"].name).font(.headline)
                Spacer()
                Text(HighlightCut.clock(run["source"]["duration_ms"].number)).monospacedDigit()
                if run["status"].string == "ready" {
                    Button("Highlight erstellen", systemImage: "plus") { editor = HighlightCut(source: run["source"]) }
                        .disabled(clips.count >= 20)
                }
            }
            if canFollow {
                ActionButton(
                    "Ausschnitt der Person folgen lassen",
                    confirm: "Die Clips werden neu geschnitten. Es kostet dich keine Minuten."
                ) {
                    try await change {
                        for clip in clips where clip["framing"].string == "fill" {
                            _ = try await session.api.record(path(clip), .patch, ["framing": "follow"])
                        }
                    }
                }
            }
            if waiting { ProgressView("Wird geschnitten …") }
            if run["status"].string == "ready" && clips.isEmpty { Text("Du hast alle Clips gelöscht.") }
            ForEach(clips, id: \.id) { clip in row(clip) }
        }
        .disabled(sending)
        .sheet(item: $editor) { draft in
            HighlightCutEditor(draft: draft, run: run, reload: reload)
        }
        .sheet(item: $playing) { item in
            HighlightPlaybackSheet(item: item)
        }
        .task(id: waiting && phase == .active) {
            guard waiting && phase == .active else { return }
            while !Task.isCancelled {
                do { try await Task.sleep(for: .seconds(5)) } catch { return }
                if !sending && editor == nil { await reload() }
            }
        }
    }
    private func path(_ clip: Record) -> String { "/creators/me/highlight-clips/" + clip.id.segment }
    private func change(_ action: () async throws -> Void) async throws {
        guard !sending else { return }
        sending = true
        defer { sending = false }
        do { try await action() } catch {
            await reload()
            throw error
        }
        await reload()
    }
    private func row(_ clip: Record) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text(clip.name).font(.headline)
                Spacer()
                Text(
                    HighlightCut.clock(clip["starts_at_ms"].number) + " – "
                        + HighlightCut.clock(clip["ends_at_ms"].number)
                )
                .monospacedDigit().foregroundStyle(.secondary)
            }
            if !clip["reason"].string.isEmpty { Text(clip["reason"].string).font(.callout) }
            if !clip["post_text"].string.isEmpty {
                Text(clip["post_text"].string).textSelection(.enabled).foregroundStyle(.secondary)
            }
            HStack {
                if clip["status"].string == "ready", let media = clip.mediaURL {
                    Button("Vorschau", systemImage: "play.circle") {
                        playing = HighlightPlayback(url: media, title: clip.name)
                    }
                    FileButton(path: path(clip) + "/download", title: clip.name + ".mp4", media: true).labelStyle(
                        .iconOnly)
                } else if clip["status"].string == "failed" {
                    ActionButton("Nochmals versuchen", system: "arrow.clockwise") {
                        try await change { _ = try await session.api.record(path(clip), .patch, [:]) }
                    }
                } else {
                    Text("Wird geschnitten …")
                }
                if !clip["post_text"].string.isEmpty {
                    Button("Text kopieren", systemImage: "doc.on.doc") {
                        NSPasteboard.general.clearContents()
                        NSPasteboard.general.setString(clip["post_text"].string, forType: .string)
                    }
                }
                Spacer()
                Button("Clip bearbeiten", systemImage: "pencil") { editor = HighlightCut(clip, source: run["source"]) }
                ActionButton(
                    "Clip löschen", system: "trash",
                    confirm: "Der Clip verschwindet. Heruntergeladene Kopien bleiben dir.", destructive: true
                ) {
                    try await change { _ = try await session.api.record(path(clip), .delete) }
                }.labelStyle(.iconOnly)
            }.buttonStyle(.borderless)
        }.padding(.vertical, 10)
    }
}

private struct HighlightPlayback: Identifiable {
    let id = UUID()
    let url: URL
    let title: String
}
private struct HighlightPlaybackSheet: View {
    let item: HighlightPlayback
    @Environment(\.dismiss) private var dismiss
    @State private var player = AVPlayer()
    var body: some View {
        VStack {
            HStack {
                Text(item.title).font(.headline)
                Spacer()
                Button("Schliessen") { dismiss() }.keyboardShortcut(.cancelAction)
            }
            VideoPlayer(player: player)
        }.padding().frame(minWidth: 350, idealWidth: 410, minHeight: 480, idealHeight: 650)
            .onAppear {
                player.replaceCurrentItem(with: AVPlayerItem(url: item.url))
                player.play()
            }
            .onDisappear {
                player.pause()
                player.replaceCurrentItem(with: nil)
            }
    }
}

private struct HighlightCutEditor: View {
    @State var draft: HighlightCut
    let run: Record
    let reload: () async -> Void
    @Environment(Session.self) private var session
    var body: some View {
        OfferEditor(
            title: draft.original.exists ? "Clip bearbeiten" : "Highlight erstellen",
            enabled: (try? draft.payload()) != nil,
            save: {
                _ = try await session.api.record(
                    draft.path(for: run.id), draft.original.exists ? .patch : .post, draft.payload())
                await reload()
            }
        ) {
            Section {
                TextField("Titel", text: $draft.title)
                TextField("Text für den Beitrag", text: $draft.post, axis: .vertical).lineLimit(3...8)
                HStack {
                    TextField("Beginn im Video", text: $draft.start)
                    TextField("Ende im Video", text: $draft.end)
                    Text(HighlightCut.clock(draft.duration)).monospacedDigit()
                }
                Text("Minuten und Sekunden, etwa 12:30.5. Ein Clip dauert 5 bis 90 Sekunden.").font(.callout)
                if draft.title.utf16.count > 100 { Text("\(draft.title.utf16.count) / 100").foregroundStyle(.red) }
                if draft.post.utf16.count > 2200 { Text("\(draft.post.utf16.count) / 2200").foregroundStyle(.red) }
                if !draft.validTime {
                    Text("Ein Clip dauert mindestens 5 und höchstens 90 Sekunden.").foregroundStyle(.red)
                }
            }
            Section {
                Picker("Bild", selection: $draft.framing) {
                    Text("Person folgen").tag("follow")
                    Text("Fester Ausschnitt").tag("fill")
                    Text("Ganzes Bild").tag("fit")
                }.pickerStyle(.segmented)
                if draft.framing == "fill" { framing }
                Toggle("Adresse deiner Seite", isOn: $draft.link)
                Toggle("Untertitel", isOn: $draft.captions)
            }
            if draft.captions && !draft.lines.isEmpty {
                Section("Text der Untertitel") {
                    Text("Verbessere falsch gehörte Wörter. Eine leere Zeile fällt weg.").font(.callout)
                    ForEach(draft.lines.indices, id: \.self) { i in
                        TextField(
                            HighlightCut.clock(draft.original["captions"].array[i]["starts_at_ms"].number),
                            text: $draft.lines[i]
                        )
                        .foregroundStyle(draft.lines[i].utf16.count > 80 ? Color.red : Color.primary)
                    }
                }
            }
        }
    }
    @ViewBuilder private var framing: some View {
        let poster = run["source"]["poster"]
        let width = poster["width"].number
        let height = poster["height"].number
        let ratio = width > 0 && height > 0 ? Double(width) / Double(height) : 16.0 / 9
        if ratio > 9.0 / 16 {
            Picture(photo: Photo(url: poster["url"].string, alt: nil))
                .aspectRatio(ratio, contentMode: .fit)
                .overlay {
                    GeometryReader { proxy in
                        let width = proxy.size.width * 9 / 16 / ratio
                        Rectangle().stroke(.white, lineWidth: 2).frame(width: width)
                            .offset(x: (proxy.size.width - width) * draft.focus / 100)
                    }
                }.frame(maxWidth: 480)
            Slider(value: $draft.focus, in: 0...100, step: 1) { Text("Sichtbarer Teil") }
        }
    }
}
