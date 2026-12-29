import AppKit
import SwiftUI
import UniformTypeIdentifiers

enum StudioColors {
    static func color(_ hex: String, fallback: Color = .ovateo) -> Color {
        guard hex.first == "#", hex.count == 7, let rgb = Int(hex.dropFirst(), radix: 16) else { return fallback }
        return Color(
            .sRGB, red: Double((rgb >> 16) & 255) / 255, green: Double((rgb >> 8) & 255) / 255,
            blue: Double(rgb & 255) / 255
        )
    }
    static func hex(_ color: Color) -> String {
        let rgb = NSColor(color).usingColorSpace(.sRGB) ?? .systemBlue
        return String(
            format: "#%02x%02x%02x", Int(round(rgb.redComponent * 255)), Int(round(rgb.greenComponent * 255)),
            Int(round(rgb.blueComponent * 255)))
    }
    static func luminance(_ input: String) -> Double {
        let value = Int(input.dropFirst(), radix: 16) ?? 0
        func channel(_ shift: Int) -> Double {
            let v = Double((value >> shift) & 255) / 255
            return v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4)
        }
        return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0)
    }
    static func foreground(_ hex: String) -> String {
        let base = luminance(hex)
        let dark = luminance("#0f1115")
        let black = (max(base, dark) + 0.05) / (min(base, dark) + 0.05)
        let white = 1.05 / (base + 0.05)
        return max(black, white) < 4.5 ? "#000000" : white >= black ? "#ffffff" : "#0f1115"
    }
}

struct BuyButtonModel {
    enum Shape: String, CaseIterable {
        case soft = "Weich"
        case round = "Rund"
        case square = "Eckig"
        var radius: Int {
            switch self {
            case .soft: 10
            case .round: 999
            case .square: 0
            }
        }
    }
    let address: URL
    let label: String
    let color: String
    let shape: Shape
    init?(handle: String, target: String, label: String, color: String, shape: Shape) {
        guard CreatorOptions.validHandle(handle), target == "tip" || Self.parse(target) != nil,
            color.range(of: "^#[0-9a-fA-F]{6}$", options: .regularExpression) != nil,
            let address = URL(string: "https://\(handle).\(Routes.host)/kaufen/\(target)?utm_source=kaufbutton")
        else { return nil }
        self.address = address
        self.label = String(label.trimmingCharacters(in: .whitespacesAndNewlines).prefix(60))
        self.color = color
        self.shape = shape
    }
    static func parse(_ value: String) -> (kind: String, id: String)? {
        let pair = value.components(separatedBy: ".")
        guard pair.count == 2, ["tier", "product"].contains(pair[0]), UUID(uuidString: pair[1]) != nil else {
            return nil
        }
        return (pair[0], pair[1])
    }
    var html: String {
        let escaped = label.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;").replacingOccurrences(of: "\"", with: "&quot;")
            .replacingOccurrences(
                of: "'", with: "&#39;")
        let radius = shape == .square ? "0" : "\(shape.radius)px"
        let style =
            "display:inline-block;padding:14px 24px;border-radius:\(radius);background:\(color);color:\(StudioColors.foreground(color));font:600 16px/1.25 system-ui, sans-serif;text-decoration:none"
        return
            "<a href=\"\(address.absoluteString)\" target=\"_blank\" rel=\"noopener\" style=\"\(style)\">\(escaped)</a>"
    }
}

struct BuyButtonStudio: View {
    struct Choice: Identifiable {
        let id: String
        let name: String
        let title: String
    }
    @Environment(Session.self) private var session
    @State private var creator = Record()
    @State private var choices = [Choice]()
    @State private var target = ""
    @State private var custom = ""
    @State private var color = Color.ovateo
    @State private var shape = BuyButtonModel.Shape.soft
    @State private var copied = ""
    @State private var problem: String?
    var body: some View {
        Form {
            if let problem {
                Retry(error: problem) { await load() }
            } else if !creator.exists {
                ProgressView()
            } else if choices.isEmpty {
                ContentUnavailableView(
                    "Keine Kaufziele", systemImage: "bag",
                    description: Text("Veröffentliche ein Produkt oder eine Mitgliedschaft oder aktiviere Trinkgelder.")
                )
            } else {
                if creator["status"].string != "published" {
                    Label("Die Seite ist noch nicht veröffentlicht.", systemImage: "eye.slash")
                }
                Section("Angebot") {
                    Picker("Kaufziel", selection: $target) { ForEach(choices) { Text($0.name).tag($0.id) } }
                        .onChange(of: target) { _, _ in custom = "" }
                    TextField("Beschriftung", text: $custom, prompt: Text(title)).onChange(of: custom) { _, text in
                        if text.count > 60 { custom = String(text.prefix(60)) }
                    }
                    ColorPicker("Hintergrund", selection: $color, supportsOpacity: false)
                    Picker("Form", selection: $shape) {
                        ForEach(BuyButtonModel.Shape.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                    }.pickerStyle(.segmented)
                }
                if let button = BuyButtonModel(
                    handle: creator["handle"].string, target: target, label: title, color: StudioColors.hex(color),
                    shape: shape)
                {
                    Section("Vorschau") {
                        Text(button.label).font(.system(size: 16, weight: .semibold)).foregroundStyle(
                            StudioColors.color(StudioColors.foreground(button.color))
                        )
                        .padding(.horizontal, 24).padding(.vertical, 14).background(
                            color, in: .rect(cornerRadius: CGFloat(shape.radius))
                        ).frame(maxWidth: .infinity).padding(.vertical, 14)
                    }
                    Section("Für deine Website") {
                        Text(button.html).font(.system(.callout, design: .monospaced)).textSelection(.enabled)
                        HStack {
                            Button("HTML kopieren", systemImage: "doc.on.doc") { copy(button.html) }.buttonStyle(
                                .borderedProminent)
                            Button("Link kopieren") { copy(button.address.absoluteString) }
                            ShareLink(item: button.address)
                            if [button.html, button.address.absoluteString].contains(copied) {
                                Label("Kopiert", systemImage: "checkmark").foregroundStyle(.secondary)
                            }
                        }
                    }
                }
            }
        }.formStyle(.grouped).navigationTitle("Kaufbuttons").task { await load() }
    }
    private var title: String {
        custom.trimmingCharacters(in: .whitespacesAndNewlines).nonempty ?? choices.first(where: { $0.id == target })?
            .title
            ?? "Kaufen"
    }
    private func copy(_ value: String) {
        NSPasteboard.general.clearContents()
        if NSPasteboard.general.setString(value, forType: .string) { copied = value }
    }
    private func load() async {
        problem = nil
        do {
            let page = try await session.api.record("/creators/me")
            let enabled = Set(
                try await session.api.record("/creators/me/features").items.filter { $0["enabled"].bool }.map {
                    $0["key"].string
                })
            var result = [Choice]()
            for (feature, route, prefix) in [("memberships", "tiers", "tier"), ("shop", "products", "product")]
            where enabled.contains(feature) {
                var cursor: String?
                repeat {
                    let response = try await session.api.record(Routes.query("/" + route, [("cursor", cursor)]))
                    for row in response.items where row["status"].string == "published" {
                        let member = prefix == "tier"
                        result.append(
                            Choice(
                                id: prefix + "." + row.id,
                                name: (member ? "Mitgliedschaft · " : "Produkt · ") + row.name,
                                title: member ? "Mitglied werden" : row.name + " kaufen"))
                    }
                    cursor = response["next_cursor"].string.nonempty
                    try Task.checkCancellation()
                } while cursor != nil
            }
            if enabled.contains("tips") {
                result.append(Choice(id: "tip", name: "Trinkgeld", title: "Trinkgeld geben"))
            }
            let theme = try await session.api.record("/creators/me/theme")
            color = StudioColors.color(theme["accent_color"].string)
            creator = page
            choices = result
            target = result.first?.id ?? ""
        } catch { if !Task.isCancelled { problem = error.localizedDescription } }
    }
}

struct BuyLinkDestination: View {
    let handle: String
    let target: String
    var body: some View {
        MemberList("/creators/" + handle.segment) { page, _, _ in
            let creator = page["creator"]
            if target == "tip" && page["tips_enabled"].bool {
                CheckoutLink(
                    creatorID: creator.id, kind: "tip", item: Record(["title": "Trinkgeld"]),
                    price: Record(["currency": creator["default_currency"].string]))
            } else if let selection = BuyButtonModel.parse(target),
                let item = page[selection.kind + "s"].array.first(where: { $0.id == selection.id })
            {
                OfferSection(creator: creator, kind: selection.kind, item: item)
            } else {
                ContentUnavailableView("Angebot nicht verfügbar", systemImage: "bag")
            }
        }.navigationTitle("Angebot")
    }
}

struct SEOStudio: View {
    @Environment(Session.self) private var session
    @State private var title = ""
    @State private var description = ""
    @State private var creator = Record()
    @State private var page = Record()
    @State private var mediaID: String?
    @State private var image: NSImage?
    @State private var importer = false
    @State private var busy = false
    @State private var issue: String?
    @State private var saved = false
    var body: some View {
        Form {
            if !page.exists {
                if let issue { Retry(error: issue) { await load() } } else { ProgressView() }
            } else {
                Section("Suchergebnisse und geteilte Links") {
                    TextField("Seitentitel", text: $title, prompt: Text(creator.name))
                    Text("\(title.utf16.count) von 70 Zeichen").foregroundStyle(
                        title.utf16.count > 70 ? Color.red : Color.secondary)
                    TextField("Beschreibung", text: $description, axis: .vertical).lineLimit(3...6)
                    Text("\(description.utf16.count) von 200 Zeichen").foregroundStyle(
                        description.utf16.count > 200 ? Color.red : Color.secondary)
                    HStack {
                        Button("Vorschaubild wählen", systemImage: "photo") { importer = true }
                        if (mediaID ?? page["og_image"].id) != "" {
                            Button("Entfernen", role: .destructive) {
                                mediaID = ""
                                image = nil
                                saved = false
                            }
                        }
                        if busy { ProgressView().controlSize(.small) }
                    }
                    if let issue { Text(issue).foregroundStyle(.red) }
                }
                Section("Vorschau") {
                    VStack(alignment: .leading, spacing: 9) {
                        if let image {
                            Image(nsImage: image).resizable().scaledToFit().frame(maxHeight: 185)
                        } else if let photo = try?
                            (mediaID == nil && page["og_image"].exists ? page["og_image"] : creator["cover"]).decode(
                                Photo.self)
                        {
                            ContentPhoto(photo: photo).frame(maxHeight: 185).clipped()
                        }
                        Text(creator["handle"].string + "." + Routes.host).font(.caption).foregroundStyle(.secondary)
                        Text(title.nonempty ?? creator.name).font(.title2).foregroundStyle(Color.ovateo)
                        Text(description.nonempty ?? creator["bio"].string).lineLimit(4)
                    }.padding(10)
                }
                HStack {
                    ActionButton("Speichern") {
                        var input: [String: Any] = ["seo_title": title, "seo_description": description]
                        if let mediaID { input["og_image_media_id"] = Record(mediaID.nonempty).raw }
                        busy = true
                        defer { busy = false }
                        page = try await session.api.record("/pages/home", .patch, input)
                        saved = true
                        issue = nil
                    }.buttonStyle(.borderedProminent).disabled(title.utf16.count > 70 || description.utf16.count > 200)
                    if saved { Label("Gespeichert", systemImage: "checkmark.circle").foregroundStyle(.green) }
                }
            }
        }.formStyle(.grouped).navigationTitle("Suche und Teilen").task { await load() }
            .disabled(busy).onChange(of: [title, description]) { _, _ in saved = false }
            .fileImporter(isPresented: $importer, allowedContentTypes: [.image]) { result in
                Task {
                    busy = true
                    defer { busy = false }
                    do {
                        let url = try result.get()
                        let scope = url.startAccessingSecurityScopedResource()
                        defer { if scope { url.stopAccessingSecurityScopedResource() } }
                        let id = try await session.api.uploadStudio(
                            url, field: "og_image_media_id", path: "/pages/home")
                        mediaID = id
                        image = NSImage(contentsOf: url)
                        saved = false
                        issue = nil
                    } catch { issue = error.localizedDescription }
                }
            }
    }
    private func load() async {
        guard !page.exists else { return }
        do {
            creator = try await session.api.record("/creators/me")
            page = try await session.api.record("/pages/home")
            issue = nil
        } catch { if !Task.isCancelled { issue = error.localizedDescription } }
    }
}

struct DownloadLookup: View {
    @Environment(Session.self) private var session
    @State private var code = ""
    @State private var result = Record()
    var body: some View {
        Form {
            Section("Download zuordnen") {
                Text("Gib den Code aus einer mit deinem Wasserzeichen versehenen Datei ein.").foregroundStyle(
                    .secondary)
                TextField("Wasserzeichen", text: $code)
                ActionButton("Suchen", system: "magnifyingglass") {
                    let value = code.trimmingCharacters(in: .whitespacesAndNewlines)
                    guard !value.segment.isEmpty else { throw APIError.rejected }
                    result = Record()
                    let found = try await session.api.record("/creators/me/download-marks/" + value.segment)
                    if code.trimmingCharacters(in: .whitespacesAndNewlines) == value { result = found }
                }.disabled(code.isEmpty || code.count > 40)
            }
            if result.exists {
                Section("Download") {
                    LabeledContent("Datei", value: result["file_name"].string)
                    LabeledContent("Zeitpunkt", value: result["created_at"].date)
                    LabeledContent("Mitglied", value: result["display_name"].string.nonempty ?? "Ohne Anzeigenamen")
                    NavigationLink("Mitglied aufrufen") {
                        DeskDetail(area: DeskArea("Mitglieder", "/members", "person"), row: result)
                    }
                }
            }
        }.formStyle(.grouped).onChange(of: code) { _, _ in result = Record() }.navigationTitle("Wasserzeichen prüfen")
    }
}
