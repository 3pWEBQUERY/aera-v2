import SwiftUI
import UniformTypeIdentifiers

struct DesignStudio: View {
    var opening = StudioPageQuery()
    @State private var profiles = MemberResource()
    @State private var importProfile = false
    @State private var processed = false
    private var suggestion: Record? {
        guard !processed, let draft = profiles.value?["draft"],
            let address = CreatorNetworks.address(draft["url"].string, network: draft.networkID) else { return nil }
        return draft.setting("url", address)
    }
    @Environment(Session.self) private var session
    @State private var theme = MemberResource()
    @State private var editor = false
    @State private var revision = 0
    var body: some View {
        Form {
            if let issue = theme.problem { Retry(error: issue, action: load) }
            if let value = theme.value {
                Section {
                    DesignSample(draft: CreatorDesignDraft(value))
                    HStack {
                        Button("Design bearbeiten", systemImage: "paintpalette") { editor = true }.buttonStyle(
                            .borderedProminent)
                        NavigationLink("Beitragsansicht") { FanPreview(editing: true) }
                        NavigationLink("Als Fan ansehen") { FanPreview() }
                    }
                }
                if let draft = suggestion {
                    Section("Profil verbinden") {
                        LabeledContent(CreatorNetworks.names[draft.networkID] ?? draft.networkID, value: draft["url"].string)
                        HStack {
                            Button("Prüfen und übernehmen") { importProfile = true }.buttonStyle(.borderedProminent)
                            Button("Verwerfen") { processed = true }
                        }
                    }
                } else if !processed && (!opening["profilfehler"].isEmpty || (!opening["profil"].isEmpty && !profiles.loading && profiles.value != nil)) {
                    Label("Verbindung fehlgeschlagen", systemImage: "exclamationmark.triangle").foregroundStyle(.orange)
                }
                if let issue = profiles.problem { Retry(error: issue, action: load) }
                Section("Öffentliche Profile") {
                    if value["social_links"].array.isEmpty {
                        Text("Noch keine Profile verknüpft").foregroundStyle(.secondary)
                    }
                    ForEach(value["social_links"].array, id: \.networkID) { link in
                        if let url = URL(string: link["url"].string), Routes.secure(url) {
                            LabeledContent(CreatorNetworks.names[link.networkID] ?? link.networkID) {
                                Link(link["url"].string, destination: url)
                            }
                        }
                    }
                }
                SocialConnections { revision += 1 }
            }
        }.formStyle(.grouped).navigationTitle("Erscheinungsbild")
            .overlay { if theme.loading { ProgressView() } }
            .task(id: revision) { await load() }
            .sheet(isPresented: $importProfile) {
                if let row = theme.value, let draft = suggestion {
                    DesignEditor(row: row, profile: draft) { processed = true; revision += 1 }
                }
            }
            .sheet(isPresented: $editor) { if let row = theme.value { DesignEditor(row: row) { revision += 1 } } }
    }
    private func load() async {
        if let token = opening["profil"].nonempty, !processed {
            await profiles.fetch(Routes.query("/social-profiles", [("draft",token)]), session.api)
        }
        await theme.fetch("/creators/me/theme", session.api)
    }
}

extension Record {
    fileprivate var networkID: String { self["network"].string }
}

private struct DesignSample: View {
    let draft: CreatorDesignDraft
    var body: some View {
        VStack(alignment: draft.layout == "banner" ? .center : .leading, spacing: 12) {
            if !draft.logo.isEmpty { BrandImage(id: draft.logo, tint: draft.tint) }
            Text("Deine Creator-Seite").font(CreatorTypeface.font(draft.font, title: true))
            Text("Beiträge, Angebote und Mitgliedschaften")
            Text("Mitglied werden").fontWeight(.semibold).padding(.horizontal, 16).padding(.vertical, 8)
                .foregroundStyle(StudioColors.color(StudioColors.foreground(draft.accent)))
                .background(StudioColors.color(draft.accent), in: .capsule)
        }.padding(22).frame(maxWidth: .infinity, alignment: draft.layout == "banner" ? .center : .leading)
            .modifier(CreatorSurface(theme: draft.preview)).clipShape(.rect(cornerRadius: 14))
    }
}

struct DesignEditor: View {
    @Environment(Session.self) private var session
    @State private var draft: CreatorDesignDraft
    @State private var page = 0
    @State private var choosing = false
    @State private var uploading = false
    @State private var issue: String?
    let saved: () -> Void
    init(row: Record, profile: Record? = nil, saved: @escaping () -> Void) {
        var value = CreatorDesignDraft(row)
        if let profile, let url = CreatorNetworks.address(profile["url"].string, network: profile.networkID) {
            value.links[profile.networkID] = url
            _page = State(initialValue: 2)
        }
        _draft = State(initialValue: value)
        self.saved = saved
    }
    var body: some View {
        OfferEditor(title: "Erscheinungsbild", uploading: uploading, save: save) {
            Picker("Bereich", selection: $page) {
                Text("Gestaltung").tag(0)
                Text("Logo").tag(1)
                Text("Öffentliche Profile").tag(2)
            }.labelsHidden().pickerStyle(.segmented).disabled(uploading)
            if page != 2 { DesignSample(draft: draft) }
            if page == 0 { style }
            if page == 1 { logo }
            if page == 2 { profiles }
        }.problem($issue)
    }
    @ViewBuilder private var style: some View {
        Section("Darstellung") {
            Picker("Seitenaufbau", selection: $draft.layout) {
                Text("Geteilt").tag("split")
                Text("Banner").tag("banner")
            }
            Picker("Schrift", selection: $draft.font) {
                ForEach(CreatorTypeface.fonts, id: \.self) { key in Text(CreatorTypeface.titles[key] ?? key).tag(key) }
            }
            Picker("Erscheinungsbild", selection: $draft.mode) {
                Text("Automatisch").tag("auto")
                Text("Hell").tag("light")
                Text("Dunkel").tag("dark")
            }
        }
        Section("Farben") {
            color("Akzentfarbe", $draft.accent, optional: false)
            color("Hintergrund", $draft.background)
            if !draft.background.isEmpty {
                color("Textfarbe", $draft.text)
                LabeledContent(
                    "Kontrast", value: draft.contrast.formatted(.number.precision(.fractionLength(2))) + " ∶ 1"
                )
                .foregroundStyle(draft.contrast < 4.5 ? Color.red : .secondary)
            }
        }
    }
    private var logo: some View {
        Section("Logo") {
            HStack {
                Button("Logo wählen", systemImage: "photo") { choosing = true }
                if uploading { ProgressView().controlSize(.small) }
                Spacer()
                if !draft.logo.isEmpty {
                    Button("Entfernen", role: .destructive) {
                        draft.logo = ""
                        draft.vector = false
                        draft.tint = ""
                    }
                }
            }.disabled(uploading)
            if draft.vector { color("Logofarbe", $draft.tint) }
            Toggle("Ovateo-Hinweis ausblenden", isOn: $draft.hidden)
            Text("Das Ausblenden des Hinweises ist tarifabhängig.").foregroundStyle(.secondary)
        }.fileImporter(isPresented: $choosing, allowedContentTypes: [.png, .jpeg, .webP, .svg]) { result in
            uploading = true
            Task {
                defer { uploading = false }
                do {
                    let url = try result.get()
                    let svg = url.pathExtension.lowercased() == "svg"
                    let upload = svg ? try DesignLogo.png(url) : url
                    defer { if svg { try? FileManager.default.removeItem(at: upload) } }
                    draft.logo = try await session.api.uploadStudio(
                        upload, field: "logo_media_id", path: "/creators/me/theme")
                    draft.vector = svg
                    draft.tint = ""
                } catch { issue = error.localizedDescription }
            }
        }
    }
    private var profiles: some View {
        Section {
            Text(
                "Trage den Profilnamen oder die vollständige Adresse ein. Ein leeres Feld entfernt das Profil beim Speichern."
            ).foregroundStyle(.secondary)
            ForEach(CreatorNetworks.keys, id: \.self) { key in
                let value = draft.links[key] ?? ""
                VStack(alignment: .leading, spacing: 5) {
                    TextField(
                        CreatorNetworks.names[key] ?? key,
                        text: Binding(get: { draft.links[key] ?? "" }, set: { draft.links[key] = $0 }))
                    if !value.trimmedMarketText.isEmpty {
                        if let link = CreatorNetworks.address(value, network: key) {
                            Text(link).foregroundStyle(.secondary).font(.caption)
                        } else {
                            Text("Ungültige Profiladresse").foregroundStyle(.red)
                        }
                    }
                }
            }
        }
    }
    private func color(_ label: LocalizedStringKey, _ hex: Binding<String>, optional: Bool = true) -> some View {
        HStack {
            ColorPicker(
                label,
                selection: Binding(
                    get: { StudioColors.color(hex.wrappedValue) }, set: { hex.wrappedValue = StudioColors.hex($0) }),
                supportsOpacity: false)
            if hex.wrappedValue.isEmpty {
                Text("Automatisch").foregroundStyle(.secondary)
            } else {
                Text(hex.wrappedValue.uppercased()).font(.callout.monospaced())
                if optional { Button("Zurücksetzen") { hex.wrappedValue = "" } }
            }
        }
    }
    private func save() async throws {
        let values = try draft.data()
        guard !values.isEmpty else { return }
        let route = "/creators/me/theme"
        let latest = try await session.api.record(route)
        for field in values.keys {
            let key = field == "logo_media_id" ? "logo" : field
            let previous = draft.original[key].raw as? NSObject
            guard previous?.isEqual(latest[key].raw) == true else {
                throw EditFailure("Das Design wurde zwischenzeitlich geändert. Öffne es erneut, bevor du speicherst.")
            }
        }
        _ = try await session.api.record(route, .patch, values)
        saved()
    }
}

/// Static drawings only. Render locally and upload just the transparent pixels.
@MainActor enum DesignLogo {
    static func png(_ url: URL) throws -> URL {
        let granted = url.startAccessingSecurityScopedResource()
        defer { if granted { url.stopAccessingSecurityScopedResource() } }
        let invalid = EditFailure("Wähle ein statisches SVG ohne externe Inhalte oder eine PNG-Datei.")
        guard url.isFileURL, let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize, size > 0,
            size <= 15 * 1024 * 1024
        else { throw invalid }
        let source = try Data(contentsOf: url)
        guard let text = String(data: source, encoding: .utf8), !text.contains("\0"),
            text.range(
                of:
                    #"(?i)<!DOCTYPE|<!ENTITY|<\s*(?:[\w-]+:)?(?:script|foreignObject|image|iframe|object|embed|style|use|animate|set)\b|(?:href|src|on\w+)\s*=|@import|url\s*\(\s*['"]?[^#\s'"]"#,
                options: .regularExpression) == nil,
            let drawing = NSImage(data: source), drawing.size.width > 0, drawing.size.height > 0,
            drawing.size.width.isFinite, drawing.size.height.isFinite
        else { throw invalid }
        let scale = 1600 / max(drawing.size.width, drawing.size.height)
        let width = max(1, Int(drawing.size.width * scale))
        let height = max(1, Int(drawing.size.height * scale))
        guard
            let rep = NSBitmapImageRep(
                bitmapDataPlanes: nil, pixelsWide: width, pixelsHigh: height, bitsPerSample: 8, samplesPerPixel: 4,
                hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0),
            let ctx = NSGraphicsContext(bitmapImageRep: rep)
        else { throw invalid }
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = ctx
        drawing.draw(in: NSRect(x: 0, y: 0, width: width, height: height))
        NSGraphicsContext.restoreGraphicsState()
        guard let bytes = rep.representation(using: .png, properties: [:]) else { throw invalid }
        let path = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".png")
        try bytes.write(to: path, options: .atomic)
        return path
    }
}
