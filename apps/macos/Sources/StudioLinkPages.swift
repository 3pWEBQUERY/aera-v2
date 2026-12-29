import AppKit
import CoreImage
import CoreImage.CIFilterBuiltins
import SwiftUI
import UniformTypeIdentifiers

enum LinkStudioPart: String, CaseIterable {
    case blocks = "inhalt", look = "aussehen", share = "teilen", requests = "anfragen", stats = "auswertung"
    var title: String {
        switch self {
        case .blocks: "Inhalt"
        case .look: "Aussehen"
        case .share: "Teilen"
        case .requests: "Anfragen"
        case .stats: "Auswertung"
        }
    }
}

enum LinkStudioRoute {
    static func valid(_ slug: String) -> Bool {
        slug.range(of: #"^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$"#, options: .regularExpression) != nil
    }
    static func slug(_ name: String) -> String {
        String(name.lowercased().replacingOccurrences(of: "ä", with: "ae")
            .replacingOccurrences(of: "ö", with: "oe").replacingOccurrences(of: "ü", with: "ue")
            .decomposedStringWithCanonicalMapping.replacingOccurrences(of: "[^a-z0-9]+", with: "-", options: .regularExpression)
            .prefix(40)).trimmingCharacters(in: CharacterSet(charactersIn: "-"))
    }
    static func address(_ handle: String, slug: String, site: String = "",
        shortOrigin: String? = Bundle.main.object(forInfoDictionaryKey: "OvateoLinkOrigin") as? String) -> URL? {
        guard slug.isEmpty || valid(slug) else { return nil }
        if let shortOrigin, valid(handle), var short = URLComponents(string: shortOrigin),
           short.scheme == "https", short.host?.nonempty != nil, short.port == nil, short.user == nil, short.password == nil,
           short.fragment == nil, short.query == nil, ["", "/"].contains(short.path) {
            short.path = "/" + handle + (slug.isEmpty ? "" : "/" + slug)
            return short.url
        }
        let path = "/links" + (slug.isEmpty ? "" : "/" + slug)
        // /creators/me supplies the active primary domain, including custom domains.
        if var parts = URLComponents(string: site), parts.scheme == "https", parts.host?.nonempty != nil,
           parts.user == nil, parts.password == nil, parts.port == nil,
           parts.query == nil, parts.fragment == nil, ["", "/"].contains(parts.path) {
            parts.path = path
            return parts.url
        }
        guard valid(handle) else { return nil }
        return URL(string: "https://" + handle + "." + Routes.host + path)
    }
    static func limit(_ plan: String) -> Int {
        switch plan {
        case "business": 100
        case "premium": 50
        default: 10
        }
    }
    static func edit(_ slug: String) -> String {
        Routes.query("/pages/links", [("slug", slug)])
    }
    static func pageData(name: String, slug: String, copying: String?) throws -> [String: String] {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, trimmed.utf16.count <= 60, valid(slug),
              copying.map({ $0.isEmpty || valid($0) }) ?? true else { throw APIError.rejected }
        var body = ["name": trimmed, "slug": slug]
        // An explicit empty source copies the main page. Omitting it creates an empty page.
        body["copy_from"] = copying
        return body
    }
}

/// Keep the actual field nodes so unsupported partial values (such as an unfinished URL)
/// survive undo, redo and switching between pages. Serialising through the API would lose them.
struct LinkStudioSnapshot: Equatable {
    let field: StudioField
    let enabled: Bool
    let edited: Bool
    let text: String
    let flag: Bool
    let date: Date
    let children: [LinkStudioSnapshot]
    init(_ field: StudioField) {
        self.field = field
        enabled = field.enabled
        edited = field.edited
        text = field.text
        flag = field.flag
        date = field.date
        children = field.children.map(Self.init)
    }
    static func == (lhs: Self, rhs: Self) -> Bool {
        lhs.field === rhs.field && lhs.enabled == rhs.enabled && lhs.edited == rhs.edited
            && lhs.text == rhs.text && lhs.flag == rhs.flag && lhs.date == rhs.date && lhs.children == rhs.children
    }
    func restore() {
        field.enabled = enabled
        field.edited = edited
        field.text = text
        field.flag = flag
        field.date = date
        field.children = children.map(\.field)
        for child in children {
            child.field.parent = field
            child.restore()
        }
    }
}

@MainActor @Observable final class LinkStudioDraft {
    let action: StudioAction
    let root: StudioField
    let scope: DeskScope
    var sections: StudioField? { root.child("sections") }
    var settings: StudioField? { root.child("settings") }
    var state: LinkStudioSnapshot { LinkStudioSnapshot(root) }
    private var present: LinkStudioSnapshot
    private var saved: LinkStudioSnapshot
    private var past: [LinkStudioSnapshot] = []
    private var future: [LinkStudioSnapshot] = []
    private var lastChange = Date.distantPast
    private var version: String
    private(set) var saving = false
    private(set) var issue: String?
    private(set) var savedOnce = false
    enum Recovery { case restored, serverChanged }
    private(set) var recovery: Recovery?
    private(set) var localIssue = false
    @ObservationIgnored private var file: LinkDraftFile?
    @ObservationIgnored private var lastWritten: LinkStudioSnapshot?
    @ObservationIgnored private var lastVersion: String?
    var canUndo: Bool { !past.isEmpty }
    var canRedo: Bool { !future.isEmpty }
    var dirty: Bool { present != saved }

    init(slug: String, data: Record, scope: DeskScope, shelf: OfflineShelf? = nil) {
        let action = StudioAction(title: "Link-Seite", operation: "patch /pages/links", path: LinkStudioRoute.edit(slug), seed: data)
        let root = action.fields()
        self.root = root
        self.action = action
        self.scope = scope
        version = data["updated_at"].string
        let initial = LinkStudioSnapshot(root)
        present = initial
        saved = initial
        if let shelf, let file = LinkDraftFile(shelf: shelf, scope: scope, slug: slug) {
            self.file = file
            do {
                if let archive = try file.read() {
                    try archive.restore(in: root)
                    present = LinkStudioSnapshot(root)
                    if present != saved {
                        past = [saved]
                        recovery = archive.serverVersion == version ? .restored : .serverChanged
                        lastWritten = present
                        lastVersion = version
                    } else { try file.replace(with: nil) }
                }
            } catch { localIssue = true }
        }
    }

    /// An unsaved local version, even if valid, never goes online just because a user opened it.
    func checkpoint() {
        guard let file else { return }
        capture(state)
        // Undo can reach the saved state temporarily. Redo still needs explicit publication.
        guard lastWritten != present || lastVersion != version else { return }
        do {
            if dirty {
                let changes = present.children.filter { item in
                    item.field.key != "updated_at" && !saved.children.contains(item)
                }
                let base = recovery == .serverChanged ? "" : version
                try file.replace(with: LinkDraftArchive(version: base, changes: changes))
            } else {
                try file.replace(with: nil)
            }
            lastWritten = present
            lastVersion = version
            localIssue = false
        } catch { localIssue = true }
    }

    func discardLocalChanges() {
        guard !saving else { return }
        saved.restore()
        present = saved
        past = []
        future = []
        issue = nil
        recovery = nil
        checkpoint()
    }

    func capture(_ value: LinkStudioSnapshot, time: Date = .now) {
        guard value != present else { return }
        if time.timeIntervalSince(lastChange) > 0.7 || past.isEmpty || present == saved {
            past.append(present)
            if past.count > 50 { past.removeFirst() }
        }
        lastChange = time
        present = value
        future = []
        issue = nil
    }
    func travel(undo: Bool) {
        capture(state)
        if undo {
            guard let old = past.popLast() else { return }
            future.append(present)
            present = old
        } else {
            guard let next = future.popLast() else { return }
            past.append(present)
            present = next
        }
        lastChange = .distantPast
        issue = nil
        present.restore()
    }
    func payload() throws -> [String: Any] {
        var data: [String: Any] = [:]
        for field in root.children where field.key != "updated_at" {
            guard field.changed || saved.children.first(where: { $0.field === field }) != LinkStudioSnapshot(field)
            else { continue }
            if field.key == "sections" { try LinkPageBlocks.validate(field) }
            data[field.key] = try field.value()
            if data[field.key] == nil && field.nullable { data[field.key] = NSNull() }
        }
        if !version.isEmpty { data["updated_at"] = version }
        return data
    }
    func save(_ session: Session, automatic: Bool = false) async {
        guard !saving, scope.isOwner, scope == DeskScope(session.member), action.permitted(by: session.member) else { return }
        capture(state)
        checkpoint()
        guard dirty, !automatic || recovery == nil else { return }
        saving = true
        defer { saving = false }
        do {
            while dirty && scope == DeskScope(session.member) {
                let submitted = present
                let body = try payload()
                let result = try await session.api.record(action.path, .patch, body)
                guard scope == DeskScope(session.member), let stamp = result["updated_at"].string.nonempty else {
                    throw APIError.unexpected
                }
                saved = submitted
                version = stamp
                savedOnce = true
                issue = nil
                recovery = nil
                capture(state)
                checkpoint()
            }
        } catch { issue = error.localizedDescription }
    }
}

enum LinkAppearance: String, CaseIterable {
    case page = "Vorgabe", paper = "Papier", night = "Nacht", sunset = "Sonnenuntergang"
    case forest = "Wald", pop = "Pop", sky = "Himmel", mono = "Mono"

    var style: (String, String, String, String, String, String) {
        switch self {
        case .page: ("", "", "", "", "", "")
        case .paper: ("#f6f1e7", "", "#8a3b1f", "newsreader", "soft", "outline")
        case .night: ("#0b1026", "#2b1a5a", "#a48bff", "grotesk", "round", "glass")
        case .sunset: ("#ffd9a0", "#ff9a9e", "#8f1d3f", "nunito", "round", "card")
        case .forest: ("#0d2b24", "#1f4a3a", "#d8f3a2", "fraunces", "soft", "fill")
        case .pop: ("#ffe14d", "", "#0f1115", "archivo", "square", "shadow")
        case .sky: ("#dff1ff", "#c9d4ff", "#1f3fae", "grotesk", "soft", "glass")
        case .mono: ("#0f1115", "", "#ffffff", "archivo", "square", "outline")
        }
    }

    func apply(_ settings: StudioField) {
        let (first, last, accent, font, shape, look) = style
        if let background = settings.child("background") {
            if last.isEmpty { background.choose("color", value: Record(["color": first])) }
            else { background.choose("gradient", value: Record(["from": first, "to": last])) }
            background.enabled = !first.isEmpty
            background.edited = true
        }
        for (key, value) in ["accent_color": accent, "font": font, "shape": shape, "style": look] {
            settings.child(key)?.text = value
            settings.child(key)?.edited = true
        }
        settings.enabled = true
        settings.edited = true
    }
}

/// The PNG and SVG use the same module grid. No visitor data or page URL goes to a QR service.
struct StudioLinkQR {
    let modules: Int
    let cells: [Int]
    let ink: String
    static func readable(_ color: String) -> Bool {
        color.range(of: #"^#[0-9a-fA-F]{6}$"#, options: .regularExpression) != nil
            && 1.05 / (StudioColors.luminance(color) + 0.05) >= 4.5
    }
    static func target(_ address: URL) -> URL {
        address.appending(queryItems: [URLQueryItem(name: "utm_source", value: "qr")])
    }
    init?(address: URL, accent: String) {
        let generator = CIFilter.qrCodeGenerator()
        generator.message = Data(Self.target(address).absoluteString.utf8)
        generator.correctionLevel = "M"
        guard let image = generator.outputImage else { return nil }
        let n = Int(image.extent.width)
        guard n > 0, n < 256, let cg = CIContext().createCGImage(image, from: image.extent) else { return nil }
        var pixels = [UInt8](repeating: 255, count: n * n)
        let rendered = pixels.withUnsafeMutableBytes { storage -> Bool in
            guard let context = CGContext(data: storage.baseAddress, width: n, height: n, bitsPerComponent: 8,
                                          bytesPerRow: n, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: 0) else { return false }
            context.draw(cg, in: CGRect(x: 0, y: 0, width: n, height: n))
            return true
        }
        guard rendered else { return nil }
        ink = Self.readable(accent) ? accent : "#000000"
        modules = n + 8
        cells = pixels.indices.compactMap { i in
            pixels[i] < 128 ? (i / n + 4) * (n + 8) + i % n + 4 : nil
        }
    }

    var svg: Data {
        let commands = cells.map { "M\($0 % modules) \($0 / modules)h1v1h-1z" }.joined()
        return Data("""
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 \(modules) \(modules)" shape-rendering="crispEdges">
        <rect width="100%" height="100%" fill="#fff"/><path d="\(commands)" fill="\(ink)"/></svg>
        """.utf8)
    }

    func png(scale: Int) -> Data? {
        guard scale > 0, scale <= 32 else { return nil }
        let size = modules * scale
        guard let context = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0,
                                      space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
        else { return nil }
        context.setFillColor(CGColor.white)
        context.fill(CGRect(x: 0, y: 0, width: size, height: size))
        let rgb = Int(ink.dropFirst(), radix: 16) ?? 0
        context.setFillColor(red: CGFloat(rgb >> 16) / 255, green: CGFloat((rgb >> 8) & 255) / 255,
                             blue: CGFloat(rgb & 255) / 255, alpha: 1)
        for cell in cells {
            let x = (cell % modules) * scale, y = (modules - 1 - cell / modules) * scale
            context.fill(CGRect(x: x, y: y, width: scale, height: scale))
        }
        guard let image = context.makeImage() else { return nil }
        return NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:])
    }
}

private struct LinkSharing: View {
    let draft: LinkStudioDraft
    let address: URL
    let published: Bool
    @State private var accent = false
    @State private var code: StudioLinkQR?
    @State private var image: NSImage?
    @State private var issue: String?
    @State private var copied = false

    private var color: String { draft.settings?.child("accent_color")?.text ?? "" }
    private var ink: String { accent && StudioLinkQR.readable(color) ? color : "#000000" }

    var body: some View {
        Form {
            Section("Adresse") {
                Text(address.absoluteString).textSelection(.enabled)
                HStack {
                    Button(copied ? "Kopiert" : "Link kopieren") {
                        NSPasteboard.general.clearContents()
                        copied = NSPasteboard.general.setString(address.absoluteString, forType: .string)
                    }
                    if published {
                        ShareLink(item: address)
                        Link("Öffnen", destination: address)
                    }
                }
                NavigationLink("Tracking-Links") {
                    DeskRecords(area: DeskArea("Tracking-Links", "/tracking-links", "link.badge.plus"))
                }
            }
            Section("QR-Code") {
                HStack(alignment: .center, spacing: 22) {
                    if let image {
                        Image(nsImage: image).interpolation(.none).resizable().scaledToFit()
                            .frame(width: 176, height: 176).accessibilityLabel("QR-Code")
                    }
                    VStack(alignment: .leading, spacing: 12) {
                        if StudioLinkQR.readable(color) {
                            Toggle("Akzentfarbe", isOn: $accent).toggleStyle(.checkbox)
                        }
                        Button("PNG sichern") { export(.png) }
                        Button("SVG sichern") { export(.svg) }
                    }
                }
                Text(StudioLinkQR.target(address).absoluteString).font(.caption).foregroundStyle(.secondary)
            }
            if let redirect = draft.settings?.child("redirect_url") {
                Section("Weiterleitung") {
                    TextField("URL", text: Binding(
                        get: { redirect.text },
                        set: { redirect.text = $0; redirect.edited = true; draft.settings?.enabled = true }
                    ))
                    if !redirect.text.isEmpty {
                        Button("Weiterleitung ausschalten") {
                            redirect.text = ""
                            redirect.edited = true
                        }
                    }
                }
            }
            Section("Suche und Teilen") {
                ForEach(draft.root.children.filter { ["seo_title", "seo_description", "og_image_media_id"].contains($0.key) }) {
                    StudioControl(field: $0)
                }
            }
        }.formStyle(.grouped).problem($issue)
            .task(id: address.absoluteString + ink) {
                code = StudioLinkQR(address: address, accent: ink)
                image = code?.png(scale: 8).flatMap { NSImage(data: $0) }
            }
    }

    private func export(_ type: UTType) {
        guard let code else { return }
        let save = NSSavePanel()
        save.allowedContentTypes = [type]
        save.nameFieldStringValue = "qr-" + (address.host?.components(separatedBy: ".").first ?? "ovateo")
            + "-" + address.lastPathComponent + "." + (type.preferredFilenameExtension ?? "png")
        guard save.runModal() == .OK, let url = save.url else { return }
        do {
            guard let data = type == .png ? code.png(scale: 24) : code.svg else { throw APIError.unexpected }
            try data.write(to: url, options: .atomic)
        } catch { issue = error.localizedDescription }
    }
}

private struct LinkStudioInbox: View {
    @Binding var unread: Int
    @Environment(Session.self) private var session
    @State private var bookings = false
    @State private var marked = false
    @State private var issue: String?

    var body: some View {
        VStack(spacing: 8) {
            Picker("Bereich", selection: $bookings) {
                Text("Kontaktformulare").tag(false)
                Text("Termine").tag(true)
            }.pickerStyle(.segmented).fixedSize().labelsHidden().padding(.top)
            Text("Anfragen und Termine aller Link-Seiten").font(.caption).foregroundStyle(.secondary)
            if bookings {
                MemberList("/link-page/bookings") { data, _, refresh in
                    Records(data.array) { row in card(row, booking: true, refresh: refresh) }
                }
            } else {
                MemberList("/link-page/requests") { data, rows, refresh in
                    Records(rows) { row in card(row, booking: false, refresh: refresh) }
                        .onAppear { if !marked { unread = data["unread"].number } }
                    if data["unread"].number > 0 && !marked {
                        ActionButton("Alle als gelesen markieren") { try await read() }
                            .task {
                                do { try await read() }
                                catch { if !Task.isCancelled { issue = error.localizedDescription } }
                            }
                    }
                }
            }
        }.problem($issue)
    }

    private func read() async throws {
        _ = try await session.api.record("/link-page/requests/read", .post)
        marked = true
        unread = 0
    }

    private func card(_ row: Record, booking: Bool, refresh: @escaping () async -> Void) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                if !booking && !marked && !row["read_at"].exists { Circle().fill(Color.ovateo).frame(width: 8, height: 8) }
                Text(row.name).font(.headline)
                Spacer()
                Text(row[booking ? "starts_at" : "created_at"].date).foregroundStyle(.secondary)
            }
            Text(row[booking ? "title" : "form_title"].string).fontWeight(.medium)
            if booking {
                LabeledContent("Ende", value: row["ends_at"].date)
                if let place = row["place"].string.nonempty { Label(place, systemImage: "mappin.and.ellipse") }
            }
            if let text = row["message"].string.nonempty { Text(text).textSelection(.enabled) }
            ForEach(Array(row["answers"].array.enumerated()), id: \.offset) { _, value in
                LabeledContent(value["question"].string, value: value["answer"].string)
            }
            HStack {
                if let address = LinkElements.mailto(row["email"].string) {
                    let target = booking ? address : address.appending(
                        queryItems: [URLQueryItem(name: "subject", value: "Re: " + row["form_title"].string)])
                    Link(row["email"].string, destination: target)
                }
                if let phone = row["phone"].string.nonempty,
                   let number = phone.filter({ $0.isNumber || $0 == "+" }).nonempty,
                   let url = URL(string: "tel:" + number) {
                    Link(phone, destination: url)
                }
                Spacer()
                ActionButton(booking ? "Stornieren" : "Entfernen", confirm: booking ? "Buchung stornieren?" : "Anfrage löschen?",
                             destructive: true) {
                    if booking { _ = try await session.api.record("/link-page/bookings/" + row.id.segment + "/cancel", .post) }
                    else { _ = try await session.api.record("/link-page/requests/" + row.id.segment, .delete) }
                    await refresh()
                }
            }
        }.padding(12).frame(maxWidth: .infinity, alignment: .leading).deskSurface()
    }
}

private struct LinkAppearanceForm: View {
    let settings: StudioField
    var body: some View {
        Form {
            Section("Vorlagen") {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 106), spacing: 10)], spacing: 10) {
                    ForEach(LinkAppearance.allCases, id: \.self) { preset in
                        let style = preset.style
                        Button { preset.apply(settings) } label: {
                            VStack(spacing: 5) {
                                Text("Aa").font(.headline)
                                    .frame(maxWidth: .infinity, minHeight: 40)
                                    .foregroundStyle(StudioColors.color(style.2))
                                    .background(StudioColors.color(style.0, fallback: .secondary.opacity(0.1)),
                                                in: RoundedRectangle(cornerRadius: 8))
                                Text(LocalizedStringKey(preset.rawValue)).font(.caption)
                            }.contentShape(Rectangle())
                        }.buttonStyle(.plain)
                    }
                }
            }
            Section("Aussehen") {
                ForEach(settings.children.filter { $0.key != "redirect_url" }) { field in
                    if field.key == "accent_color" {
                        HStack {
                            ColorPicker("Akzentfarbe", selection: Binding(
                                get: { StudioColors.color(field.text) },
                                set: { field.text = StudioColors.hex($0); field.edited = true; settings.enabled = true }
                            ), supportsOpacity: false)
                            Button("Zurücksetzen") { field.text = ""; field.edited = true }.disabled(field.text.isEmpty)
                        }
                    } else { StudioControl(field: field) }
                }
            }
        }.formStyle(.grouped)
    }
}

private struct LinkPageNaming: View {
    let existing: Record?
    let current: String
    let creator: Record
    let done: (String) async -> Void
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var custom: String?
    @State private var copy = false
    @State private var saving = false
    @State private var issue: String?
    @State private var deleting = false

    private var slug: String { custom ?? LinkStudioRoute.slug(name) }
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(existing == nil ? "Link-Seite erstellen" : "Link-Seite umbenennen").font(.title2.bold())
            TextField("Name", text: $name).textFieldStyle(.roundedBorder)
            TextField("Adresse", text: Binding(get: { slug }, set: { custom = $0.lowercased() }))
                .textFieldStyle(.roundedBorder)
            if !slug.isEmpty, let url = LinkStudioRoute.address(creator["handle"].string, slug: slug, site: creator["url"].string) {
                Text(url.absoluteString).font(.callout).textSelection(.enabled)
            } else {
                Text("Bis zu 40 Kleinbuchstaben, Ziffern und Bindestriche.").font(.callout).foregroundStyle(.secondary)
            }
            if existing == nil {
                Toggle("Inhalt und Aussehen der aktuellen Seite kopieren", isOn: $copy)
            } else if existing?["slug"].string != slug {
                Label("Die bisherige Adresse wird ungültig.", systemImage: "exclamationmark.triangle")
                    .foregroundStyle(.orange)
            }
            HStack {
                if existing != nil {
                    Button("Entfernen", role: .destructive) { deleting = true }
                }
                Spacer()
                Button("Abbrechen") { dismiss() }.keyboardShortcut(.cancelAction)
                Button("Speichern") { commit(remove: false) }
                    .keyboardShortcut(.defaultAction)
                    .disabled(!LinkStudioRoute.valid(slug) || name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                               || name.utf16.count > 60)
            }
        }.padding(24).frame(width: 490).disabled(saving).interactiveDismissDisabled(saving)
            .onAppear { name = existing?.name ?? ""; custom = existing?["slug"].string }
            .confirmationDialog("Link-Seite und alle Bausteine entfernen?", isPresented: $deleting, titleVisibility: .visible) {
                Button("Entfernen", role: .destructive) { commit(remove: true) }
                Button("Abbrechen", role: .cancel) {}
            }.problem($issue)
    }

    private func commit(remove: Bool) {
        guard !saving, DeskScope(session.member).isOwner else { return }
        let scope = DeskScope(session.member)
        saving = true
        Task {
            defer { saving = false }
            do {
                let selection: String
                if remove {
                    guard existing != nil, LinkStudioRoute.valid(current) else { throw APIError.rejected }
                    _ = try await session.api.record("/link-pages/" + current.segment, .delete)
                    selection = ""
                } else {
                    let data = try LinkStudioRoute.pageData(name: name, slug: slug, copying: copy ? current : nil)
                    let response: Record
                    if existing != nil {
                        response = try await session.api.record("/link-pages/" + current.segment, .patch, data)
                    } else {
                        response = try await session.api.record("/link-pages", .post, data)
                    }
                    guard LinkStudioRoute.valid(response["slug"].string) else { throw APIError.unexpected }
                    selection = response["slug"].string
                }
                guard DeskScope(session.member) == scope else { return }
                await done(selection)
                dismiss()
            } catch { issue = error.localizedDescription }
        }
    }
}

struct StudioLinkPages: View {
    @Environment(Session.self) private var session
    @State private var part: LinkStudioPart
    @State private var slug: String
    @State private var creator = Record()
    @State private var pages = [Record]()
    @State private var drafts = [String: LinkStudioDraft]()
    @State private var naming = false
    @State private var renaming = false
    @State private var preview = false
    @State private var desktop = false
    @State private var unread = 0
    @State private var issue: String?
    @State private var loading = false
    @State private var reload = false
    @State private var confirmReplacement = false

    init(opening: StudioPageQuery = StudioPageQuery()) {
        _slug = State(initialValue: opening["seite"])
        _part = State(initialValue: LinkStudioPart(rawValue: opening["teil"]) ?? .blocks)
    }

    private var draft: LinkStudioDraft? { drafts[slug] }
    private var page: Record? { pages.first { $0["slug"].string == slug } }
    private var address: URL? { LinkStudioRoute.address(creator["handle"].string, slug: slug, site: creator["url"].string) }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            header.padding(16)
            Divider()
            if let draft {
                workspace(draft).id(slug)
            } else if let issue {
                Retry(error: issue) { await load(refresh: true) }.frame(maxWidth: .infinity, maxHeight: .infinity)
            } else { ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity) }
        }
        .task(id: slug) { await load() }
        .task {
            let scope = DeskScope(session.member)
            guard scope.isOwner, part != .requests else { return }
            let count = try? await session.api.record("/link-page/requests?limit=1")
            if scope == DeskScope(session.member), part != .requests { unread = count?["unread"].number ?? 0 }
        }
        .onChange(of: slug) { previous, _ in
            guard let pending = drafts[previous], pending.scope == DeskScope(session.member) else { return }
            pending.checkpoint()
            if pending.dirty, pending.issue == nil { Task { await pending.save(session, automatic: true) } }
        }
        .onDisappear {
            guard let draft, draft.scope == DeskScope(session.member) else { return }
            draft.checkpoint()
            if draft.dirty, draft.issue == nil { Task { await draft.save(session, automatic: true) } }
        }
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.willTerminateNotification)) { _ in
            for item in drafts.values where item.scope == DeskScope(session.member) && item.dirty { item.checkpoint() }
        }
        .sheet(isPresented: $naming) {
            LinkPageNaming(existing: renaming ? page : nil, current: slug, creator: creator) { next in
                let previous = slug
                if renaming {
                    drafts[previous] = nil
                    pages.removeAll { $0["slug"].string == previous }
                }
                if next != previous { slug = next }
                else { await load(refresh: true) }
            }
        }
        .sheet(isPresented: $preview) {
            if let draft {
                VStack {
                    HStack {
                        Picker("Vorschau", selection: $desktop) {
                            Label("Mobil", systemImage: "iphone").tag(false)
                            Label("Desktop", systemImage: "desktopcomputer").tag(true)
                        }.pickerStyle(.segmented).fixedSize().labelsHidden()
                        Spacer()
                        Button("Fertig") { preview = false }.keyboardShortcut(.cancelAction)
                    }
                    LinkStudioPreview(draft: draft, creator: creator, slug: slug, desktop: desktop, expanded: true)
                }.padding(20).frame(minWidth: 590, idealWidth: 780, minHeight: 460, idealHeight: 670)
            }
        }
        .confirmationDialog("Entwurf verwerfen und neu laden?", isPresented: $reload, titleVisibility: .visible) {
            Button("Neu laden", role: .destructive) {
                draft?.discardLocalChanges()
                Task { await load(refresh: true) }
            }
            Button("Abbrechen", role: .cancel) {}
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 13) {
            HStack(spacing: 10) {
                Image(systemName: "link").font(.title3.bold()).foregroundStyle(Color.ovateo)
                Picker("Link-Seite", selection: $slug) {
                    Text("Hauptseite").tag("")
                    ForEach(pages, id: \.nameOrSlug) { entry in Text(entry.name).tag(entry["slug"].string) }
                    if !slug.isEmpty && page == nil { Text(slug).tag(slug) }
                }.labelsHidden().frame(maxWidth: 240).disabled(loading || draft?.saving == true)
                Menu {
                    Button("Link-Seite erstellen") { renaming = false; naming = true }
                        .disabled(pages.count >= LinkStudioRoute.limit(creator["plan"].string))
                    if page != nil {
                        Button("Umbenennen oder entfernen") { renaming = true; naming = true }
                    }
                } label: { Image(systemName: "ellipsis.circle") }
                    .menuStyle(.borderlessButton).fixedSize()
                    .disabled(draft == nil || draft?.dirty == true || draft?.saving == true)
                Spacer()
                if let draft {
                    if draft.saving { ProgressView().controlSize(.small) }
                    else if draft.dirty {
                        Button("Speichern") {
                            if draft.recovery == .serverChanged { confirmReplacement = true }
                            else { Task { await draft.save(session) } }
                        }.buttonStyle(.borderedProminent)
                        .confirmationDialog("Neuere Änderungen online ersetzen?", isPresented: $confirmReplacement,
                                            titleVisibility: .visible) {
                            Button("Entwurf übernehmen", role: .destructive) { Task { await draft.save(session) } }
                            Button("Abbrechen", role: .cancel) {}
                        }
                    } else if draft.savedOnce {
                        Image(systemName: "checkmark.circle.fill").foregroundStyle(.green).help("Gespeichert")
                    }
                    Button("Vorschau", systemImage: "eye") { preview = true }.labelStyle(.iconOnly).help("Vorschau")
                }
                Button("Neu laden", systemImage: "arrow.clockwise") {
                    if draft?.dirty == true { reload = true }
                    else { Task { await load(refresh: true) } }
                }.labelStyle(.iconOnly).disabled(loading || draft?.saving == true)
            }
            ViewThatFits(in: .horizontal) {
                selector.pickerStyle(.segmented).fixedSize()
                selector.pickerStyle(.menu)
            }
        }
    }

    private var selector: some View {
        Picker("Bereich", selection: $part) {
            ForEach(LinkStudioPart.allCases, id: \.self) { value in
                if value == .requests, unread > 0 {
                    (Text(LocalizedStringKey(value.title)) + Text(verbatim: " (\(unread))")).tag(value)
                } else { Text(LocalizedStringKey(value.title)).tag(value) }
            }
        }.labelsHidden()
    }

    private func workspace(_ draft: LinkStudioDraft) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            if draft.dirty, let status = draft.recovery {
                HStack(spacing: 12) {
                    Image(systemName: status == .serverChanged ? "exclamationmark.icloud" : "arrow.counterclockwise.circle")
                        .font(.title2).foregroundStyle(status == .serverChanged ? Color.orange : Color.ovateo)
                    VStack(alignment: .leading, spacing: 3) {
                        Text("Lokaler Entwurf wiederhergestellt").font(.headline)
                        if status == .serverChanged {
                            Text("Die Online-Version wurde inzwischen geändert. Prüfe den Entwurf vor dem Ersetzen.")
                        } else {
                            Text("Erst mit „Speichern“ werden deine Änderungen übernommen.")
                        }
                    }.fixedSize(horizontal: false, vertical: true)
                    Spacer()
                    Button("Verwerfen") { reload = true }.disabled(draft.saving)
                }.padding(13).background(.quaternary, in: .rect(cornerRadius: 12)).padding(12)
            }
            if draft.localIssue {
                Label("Die lokale Kopie ist nicht verfügbar. Bitte vor dem Schliessen online speichern.",
                      systemImage: "externaldrive.badge.exclamationmark").foregroundStyle(.orange).padding(12)
            }
            if let message = draft.issue {
                Label(message, systemImage: "exclamationmark.triangle").foregroundStyle(.orange).padding(12)
            }
            if part == .blocks || part == .look {
                HStack {
                    if let address {
                        Button("Link kopieren", systemImage: "link") {
                            NSPasteboard.general.clearContents()
                            NSPasteboard.general.setString(address.absoluteString, forType: .string)
                        }.labelStyle(.iconOnly).help(address.absoluteString)
                        if creator["status"].string == "published" {
                            Link(destination: address) { Label("Öffnen", systemImage: "arrow.up.right.square") }
                                .labelStyle(.iconOnly).help(address.absoluteString)
                        }
                    }
                    Button("Rückgängig", systemImage: "arrow.uturn.backward") { draft.travel(undo: true) }
                        .disabled(!draft.canUndo)
                    Button("Wiederholen", systemImage: "arrow.uturn.forward") { draft.travel(undo: false) }
                        .disabled(!draft.canRedo)
                    Spacer()
                    if draft.recovery == nil {
                        Text("Änderungen werden automatisch gespeichert.").font(.caption).foregroundStyle(.secondary)
                    }
                }.padding(.horizontal, 16).padding(.top, 12)
            }
            content(draft).frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .onChange(of: draft.state) { _, value in draft.capture(value) }
        .task(id: draft.state) {
            do { try await Task.sleep(for: .milliseconds(180)) } catch { return }
            guard !Task.isCancelled, draft.scope == DeskScope(session.member) else { return }
            draft.checkpoint()
            do { try await Task.sleep(for: .milliseconds(920)) } catch { return }
            guard !Task.isCancelled, draft.dirty, draft.issue == nil, draft.recovery == nil else { return }
            // A second keystroke may cancel the delay, but should never cancel an in-flight PATCH.
            Task { await draft.save(session, automatic: true) }
        }
    }

    @ViewBuilder private func content(_ draft: LinkStudioDraft) -> some View {
        switch part {
        case .blocks, .look:
            GeometryReader { proxy in
                HStack(spacing: 8) {
                    if part == .look, let settings = draft.settings {
                        LinkAppearanceForm(settings: settings)
                    } else if let sections = draft.sections {
                        Form {
                            LinkImportTools(sections: sections)
                            LinkBlockList(sections: sections)
                        }.formStyle(.grouped)
                    }
                    if proxy.size.width >= 790 {
                        LinkStudioPreview(draft: draft, creator: creator, slug: slug, desktop: false)
                            .frame(width: min(342, proxy.size.width * 0.36))
                            .padding(.vertical, 16).padding(.trailing, 18)
                    }
                }
            }
        case .share:
            if let address {
                LinkSharing(draft: draft, address: address, published: creator["status"].string == "published")
            } else { ContentUnavailableView("Link-Seite", systemImage: "link.badge.plus") }
        case .requests:
            LinkStudioInbox(unread: $unread)
        case .stats:
            StudioReport(area: DeskArea("Link-Statistik", "/link-page/stats", "chart.bar.xaxis"), filter: slug)
        }
    }

    private func load(refresh: Bool = false) async {
        guard DeskScope(session.member).isOwner else { issue = "Kein Zugriff"; return }
        let scope = DeskScope(session.member)
        let selected = slug
        if !refresh && drafts[selected] != nil { return }
        if refresh { drafts[selected] = nil }
        issue = nil
        loading = true
        defer { if selected == slug { loading = false } }
        do {
            guard selected.isEmpty || LinkStudioRoute.valid(selected) else { throw APIError.rejected }
            let profile = try await session.api.record("/creators/me")
            let names = try await session.api.record("/link-pages").array
            try Task.checkCancellation()
            guard scope == DeskScope(session.member), selected == slug else { return }
            creator = profile
            pages = names
            guard selected.isEmpty || names.contains(where: { $0["slug"].string == selected }) else {
                throw APIError.rejected
            }
            let page = try await session.api.record(LinkStudioRoute.edit(selected))
            try Task.checkCancellation()
            guard scope == DeskScope(session.member), selected == slug else { return }
            drafts[selected] = LinkStudioDraft(slug: selected, data: page, scope: scope, shelf: session.shelf)
        } catch { if selected == slug && !Task.isCancelled { issue = error.localizedDescription } }
    }
}

private extension Record {
    var nameOrSlug: String { self["slug"].string }
}
