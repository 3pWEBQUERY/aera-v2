import SwiftUI
import UniformTypeIdentifiers

struct CreatorImageCrop: Equatable {
    var x: Double = 50
    var y: Double = 50
    var zoom: Double = 100
    init(_ value: Record = Record()) {
        if let stored = try? value.decode(Photo.Crop.self) {
            x = Self.limit(stored.x)
            y = Self.limit(stored.y)
            zoom = min(400, max(100, stored.zoom.rounded()))
        }
    }
    private static func limit(_ n: Double) -> Double { min(100, max(0, n)) }
    var crop: Photo.Crop { Photo.Crop(x: x, y: y, zoom: zoom) }
    var payload: [String: Any] { ["x": x, "y": y, "zoom": Int(zoom)] }
    func moved(_ drag: CGSize, image: CGSize, frame: CGSize) -> Self {
        guard image.width > 0, image.height > 0, frame.width > 0, frame.height > 0 else { return self }
        let scale = max(frame.width / image.width, frame.height / image.height) * zoom / 100
        let dx = image.width * scale - frame.width
        let dy = image.height * scale - frame.height
        var next = self
        if dx > 0.01 { next.x = Self.limit(x - drag.width * 100 / dx) }
        if dy > 0.01 { next.y = Self.limit(y - drag.height * 100 / dy) }
        return next
    }
}

struct ProfilePictures: View {
    let creator: Record
    var changed: (Record) -> Void = { _ in }
    @Environment(Session.self) private var session
    @State private var update: Record?
    @State private var active: PictureDraft?
    @State private var undo: PictureDraft?
    @State private var uploading = false
    @State private var issue: String?
    @State private var removal: PictureDraft?
    private var owner: Record { update ?? creator }
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if uploading { ProgressView("Bild wird verarbeitet …") }
            row("avatar")
            Divider()
            row("cover")
            if let previous = undo {
                Button("Entfernen rückgängig machen", systemImage: "arrow.uturn.backward") {
                    mutate(previous.fields)
                }
            }
        }.disabled(uploading)
            .sheet(item: $active) { draft in
                CropEditor(draft: draft) { result in
                    update = result
                    changed(result)
                    undo = nil
                }
            }.problem($issue)
            .confirmationDialog(
                "Bild von der Seite entfernen?",
                isPresented: Binding(get: { removal != nil }, set: { if !$0 { removal = nil } }),
                titleVisibility: .visible
            ) {
                if let previous = removal {
                    Button("Entfernen", role: .destructive) {
                        mutate([previous.name + "_media_id": NSNull()], restore: previous)
                    }
                }
                Button("Abbrechen", role: .cancel) {}
            }
    }
    private func row(_ name: String) -> some View {
        let avatar = name == "avatar"
        let item = owner[name]
        let id = item["media_id"].string
        let current = PictureDraft(name: name, id: id, area: CreatorImageCrop(item["crop"]))
        return HStack(spacing: 14) {
            Picture(photo: try? item.decode(Photo.self), icon: avatar ? "person.crop.circle" : "photo")
                .frame(width: avatar ? 62 : 136, height: 62).clipShape(RoundedRectangle(cornerRadius: avatar ? 31 : 8))
            VStack(alignment: .leading, spacing: 8) {
                Text(avatar ? "Profilbild" : "Titelbild").font(.headline)
                HStack {
                    Button(id.isEmpty ? "Bild auswählen …" : "Bild ersetzen …") { choose(name) }
                    if !id.isEmpty {
                        Button("Ausschnitt", systemImage: "crop") { active = current }
                        Button("Entfernen", systemImage: "trash", role: .destructive) { removal = current }.labelStyle(
                            .iconOnly)
                    }
                }
            }
        }
    }
    private func choose(_ name: String) {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.image]
        panel.allowsMultipleSelection = false
        panel.canChooseDirectories = false
        guard panel.runModal() == .OK, let url = panel.url else { return }
        uploading = true
        Task {
            defer { uploading = false }
            do {
                let id = try await session.api.uploadStudio(url, field: name + "_media_id", path: "/creators/me")
                active = PictureDraft(name: name, id: id, area: CreatorImageCrop())
            } catch { issue = error.localizedDescription }
        }
    }
    private func mutate(_ data: [String: Any], restore: PictureDraft? = nil) {
        uploading = true
        Task {
            defer { uploading = false }
            do {
                update = try await session.api.record("/creators/me", .patch, data)
                if let update { changed(update) }
                undo = restore
            } catch { issue = error.localizedDescription }
        }
    }
}

private struct PictureDraft: Identifiable {
    let name: String
    let id: String
    var area: CreatorImageCrop
    var avatar: Bool { name == "avatar" }
    var fields: [String: Any] { [name + "_media_id": id, name + "_crop": area.payload] }
}

private struct CropEditor: View {
    @State var draft: PictureDraft
    let saved: (Record) -> Void
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var image: NSImage?
    @State private var start: CreatorImageCrop?
    @State private var issue: String?
    @State private var busy = false
    var body: some View {
        VStack(spacing: 18) {
            Text(draft.avatar ? "Profilbild zuschneiden" : "Titelbild zuschneiden").font(.title2.bold())
            if let image {
                let size = CGSize(width: draft.avatar ? 300 : 600, height: draft.avatar ? 300 : 270)
                FittedPhoto(image: image, crop: draft.area.crop)
                    .frame(width: size.width, height: size.height)
                    .clipShape(RoundedRectangle(cornerRadius: draft.avatar ? 150 : 12))
                    .contentShape(Rectangle())
                    .gesture(
                        DragGesture().onChanged { value in
                            let initial = start ?? draft.area
                            start = initial
                            draft.area = initial.moved(value.translation, image: image.size, frame: size)
                        }.onEnded { _ in start = nil })
                Text("Ziehe das Bild, um den Ausschnitt zu verschieben.").foregroundStyle(.secondary)
                Grid(alignment: .leading) {
                    GridRow {
                        Text("Zoom")
                        Slider(value: $draft.area.zoom, in: 100...400, step: 1)
                        Text("\(Int(draft.area.zoom)) %").monospacedDigit()
                    }
                    GridRow {
                        Text("Horizontal")
                        Slider(value: $draft.area.x, in: 0...100)
                    }
                    GridRow {
                        Text("Vertikal")
                        Slider(value: $draft.area.y, in: 0...100)
                    }
                }
            } else if let issue {
                Retry(error: issue) { await load() }
            } else {
                ProgressView()
            }
            if let issue, image != nil { Text(issue).foregroundStyle(.red) }
            HStack {
                Button("Zurücksetzen") { draft.area = CreatorImageCrop() }
                Spacer()
                Button("Abbrechen") { dismiss() }.keyboardShortcut(.cancelAction)
                Button("Speichern") {
                    busy = true
                    Task {
                        defer { busy = false }
                        do {
                            let value = try await session.api.record("/creators/me", .patch, draft.fields)
                            saved(value)
                            dismiss()
                        } catch { issue = error.localizedDescription }
                    }
                }.buttonStyle(.borderedProminent).disabled(image == nil)
            }
        }.padding(24).frame(width: 654).disabled(busy).interactiveDismissDisabled(busy)
            .task { await load() }
    }
    private func load() async {
        issue = nil
        do { image = try await session.api.image("/v1/images/" + draft.id.segment + "/display") } catch {
            issue = error.localizedDescription
        }
    }
}
