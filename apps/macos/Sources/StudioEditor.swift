import SwiftUI
import UniformTypeIdentifiers

struct StudioEditor: View {
    let action: StudioAction
    var complete: (Record) async -> Void
    @Environment(\.dismiss) private var dismiss
    @Environment(Session.self) private var session
    @State private var openedIn: DeskScope?
    @State private var root: StudioField
    @State private var busy = false
    @State private var key = UUID().uuidString
    @State private var issue: String?
    @State private var confirmation = false
    @State private var result: Record?
    @State private var bodyToSave: [String: Any]?
    init(_ action: StudioAction, complete: @escaping (Record) async -> Void) {
        self.action = action
        self.complete = complete
        _root = State(initialValue: action.fields())
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Button(result == nil ? "Abbrechen" : "Fertig") { dismiss() }.keyboardShortcut(.cancelAction)
                Spacer()
                Text(LocalizedStringKey(action.title)).font(.headline)
                Spacer()
                if result == nil {
                    Button(LocalizedStringKey(action.destructive ? action.title : "Bestätigen")) {
                        do {
                            bodyToSave = try action.payload(root)
                            if action.destructive || action.message != nil { confirmation = true } else { submit() }
                        } catch { issue = error.localizedDescription }
                    }.keyboardShortcut("s").buttonStyle(.borderedProminent)
                        .tint(action.destructive ? .red : .ovateo)
                }
            }.padding()
            Divider()
            Form {
                if let result {
                    Section("Erfolgreich gespeichert") {
                        if action.path == "/payout-account/link", let url = URL(string: result["url"].string),
                            Routes.secure(url), url.host == "connect.stripe.com"
                        {
                            Link("Bei Stripe fortfahren", destination: url)
                        } else if let credential = result.text("token", "source_url", "url").nonempty {
                            let address =
                                action.operation == "post /fm/studio/overlay" && StreamSource.valid(credential)
                                ? Routes.origin + "/fm-obs#" + credential : credential
                            if let url = URL(string: address), let stream = StreamSource(url) {
                                StreamButton(source: stream)
                            }
                            if action.path == "/booking-settings/feed", let url = CalendarSubscription.url(address) {
                                Button("In Kalender abonnieren", systemImage: "calendar.badge.plus") {
                                    NSWorkspace.shared.open(url)
                                }
                            }
                            if ["/extensions/create", "/extensions/rotate"].contains(action.path) {
                                ExtensionProbe(
                                    token: credential,
                                    scopes: Record(bodyToSave?["scopes"] ?? action.seed["scopes"].raw).array.map(
                                        \.string))
                            }
                            Text("Privater Zugang. Bewahre ihn sicher auf. Er wird nur jetzt angezeigt.")
                            Button("In die Zwischenablage kopieren", systemImage: "doc.on.doc") {
                                NSPasteboard.general.clearContents()
                                NSPasteboard.general.setString(address, forType: .string)
                            }
                        }
                        if let to = result["sent_to"].string.nonempty { Text("Gesendet an " + to) }
                    }
                } else {
                    if let text = action.message {
                        Section {
                            Label(LocalizedStringKey(text), systemImage: action.destructive ? "exclamationmark.triangle" : "info.circle")
                        }
                    }
                    if action.operation.contains("/refund") {
                        Section {
                            if action.seed["gross_minor"].exists {
                                LabeledContent("Erstattbar", value: Record([
                                    "amount_minor": AdminDecision.remaining(action.seed),
                                    "currency": action.seed["currency"].string,
                                ] as [String: Any]).money)
                            }
                            Text("Ohne Betragsangabe wird der gesamte verfügbare Betrag erstattet.").foregroundStyle(
                                .secondary)
                        }
                    }
                    if StudioAudience.isBroadcast(action.operation) {
                        Section {
                            Text(
                                "Ohne Filter geht die Nachricht an alle erreichbaren Empfänger. Ohne Zeitangabe wird sofort gesendet."
                            )
                        }
                    }
                    ReachEstimate(action: action, root: root)
                    if action.operation == "patch /pages/links", let sections = root.child("sections") {
                        LinkImportTools(sections: sections)
                    }
                    ForEach(root.children.filter { !$0.automatic && $0.applicable && action.editable($0.key) }) { field in
                        if action.path.hasPrefix("/team/members") && field.key == "roles" {
                            DeskTeamRoles(field: field)
                        } else if action.operation == "put /admin/users/:id/role" && field.key == "role" {
                            DeskPlatformRole(field: field, account: action.seed)
                        } else if action.operation == "patch /pages/links" && field.key == "sections" {
                            LinkBlockList(sections: field)
                        } else {
                            StudioControl(field: field)
                        }
                    }
                    if root.children.isEmpty && action.message == nil {
                        Label(action.title + "?", systemImage: "questionmark.circle")
                    }
                }
            }.formStyle(.grouped)
        }.frame(minWidth: 570, idealWidth: 660, minHeight: 360, idealHeight: root.children.count > 3 ? 650 : 400)
            .onAppear { if openedIn == nil { openedIn = DeskScope(session.member) } }
            .onChange(of: root.child("target_type")?.text, initial: true) { _, target in
                guard action.operation == "post /admin/moderation-actions", let target,
                      let field = root.child("action") else { return }
                field.options = AdminDecision.choices(
                    for: target, admin: session.member?.roles?.contains("admin") == true)
                if !field.options.contains(field.text) { field.text = field.options.first ?? "" }
            }
            .disabled(busy).interactiveDismissDisabled(busy || root.changed)
            .overlay { if busy { ProgressView().padding().background(.regularMaterial, in: .rect(cornerRadius: 10)) } }
            .problem($issue)
            .confirmationDialog(LocalizedStringKey(action.message ?? action.title), isPresented: $confirmation, titleVisibility: .visible) {
                Button(LocalizedStringKey(action.title), role: action.destructive ? .destructive : nil, action: submit)
                Button("Abbrechen", role: .cancel) {}
            }
    }
    private func submit() {
        guard !busy else { return }
        busy = true
        Task {
            defer { busy = false }
            do {
                guard openedIn == DeskScope(session.member),
                      action.permitted(by: session.member, payload: bodyToSave) else { throw APIError.rejected }
                let row = try await session.api.record(action.path, action.method, bodyToSave, key: key)
                guard openedIn == DeskScope(session.member) else { dismiss(); return }
                await complete(row)
                if row["token"].exists || row["source_url"].exists || row["sent_to"].exists
                    || (row["url"].exists
                        && ["/payout-account/link", "/booking-settings/feed", "/stream-messages/moderator-link"]
                            .contains(
                                action.path))
                {
                    result = row
                } else {
                    dismiss()
                }
            } catch { issue = error.localizedDescription }
        }
    }
}

struct StudioControl: View {
    @Environment(\.locale) private var locale
    let field: StudioField
    @State private var expanded = false
    private func binding<T>(_ path: ReferenceWritableKeyPath<StudioField, T>) -> Binding<T> {
        Binding(
            get: { field[keyPath: path] },
            set: {
                field[keyPath: path] = $0
                field.edited = true
                if path != \StudioField.enabled { field.enabled = true }
            })
    }
    var body: some View {
        if field.branching {
            DisclosureGroup(isExpanded: $expanded) {
                if field.selectable && field.type != "array" {
                    Toggle("Verwenden", isOn: binding(\.enabled))
                }
                if field.enabled || !field.selectable || field.type == "array" {
                    if field.type == "array" { collection } else { object }
                }
            } label: {
                HStack {
                    Text(verbatim: field.heading(for: locale)).fontWeight(.medium)
                    Spacer()
                    if field.type == "array" { Text(String(field.children.count)).foregroundStyle(.secondary) }
                }
            }
        } else {
            scalar
        }
    }
    private var collection: some View {
        Group {
            ForEach(field.children) { child in
                VStack(alignment: .leading, spacing: 6) {
                    HStack {
                        if let index = field.children.firstIndex(where: { $0 === child }) {
                            Text("#\(index + 1)").foregroundStyle(.secondary)
                            Spacer()
                            Button("Nach oben", systemImage: "arrow.up") { move(index, -1) }.disabled(index == 0)
                            Button("Nach unten", systemImage: "arrow.down") { move(index, 1) }.disabled(
                                index + 1 == field.children.count)
                            Button("Entfernen", systemImage: "minus.circle", role: .destructive) {
                                field.children.removeAll { $0 === child }
                                field.edited = true
                            }
                        }
                    }.buttonStyle(.borderless).labelStyle(.iconOnly)
                    AnyView(StudioControl(field: child))
                }.padding(.vertical, 4)
            }
            Button("Hinzufügen", systemImage: "plus.circle") { field.append() }
                .disabled(field.schema["maxItems"].exists && field.children.count >= field.schema["maxItems"].number)
        }
    }
    private func move(_ index: Int, _ distance: Int) {
        field.children.swapAt(index, index + distance)
        field.edited = true
    }
    private var object: some View {
        Group {
            if field.type == "variant" {
                Picker(
                    LocalizedStringKey(DeskText.label(field.schema["discriminator"].string)),
                    selection: Binding(
                        get: { field.text },
                        set: {
                            field.choose($0)
                            field.edited = true
                        })
                ) {
                    ForEach(field.variants.map { $0["kind"].string }, id: \.self) { Text(LocalizedStringKey(DeskText.label($0))).tag($0) }
                }
            }
            ForEach(field.children.filter { !$0.automatic }) { item in
                AnyView(StudioControl(field: item))
            }
            if field.key == "prices", let amount = field.child("amount_minor"), let currency = field.child("currency") {
                PriceSuggestions(field: field, amount: amount, currency: currency)
                    .id(currency.text + "-" + amount.text)
            }
        }
    }
    @ViewBuilder private var scalar: some View {
        if field.type == "boolean" {
            Toggle(field.localizedTitle(locale), isOn: binding(\.flag))
        } else if field.isDate {
            HStack {
                if field.selectable { Toggle(field.localizedTitle(locale), isOn: binding(\.enabled)) }
                if field.enabled {
                    DatePicker(
                        field.selectable ? "" : field.localizedTitle(locale), selection: binding(\.date),
                        displayedComponents: field.schema["format"].string == "date"
                            ? [.date] : [.date, .hourAndMinute])
                }
            }
        } else if !field.options.isEmpty {
            Picker(field.localizedTitle(locale), selection: binding(\.text)) {
                if !field.required || field.nullable || field.text.isEmpty { Text("Keine Auswahl").tag("") }
                ForEach(field.options, id: \.self) { Text(LocalizedStringKey(DeskText.label($0))).tag($0) }
            }
        } else if field.schema["format"].string == "uuid"
            || ["image", "gallery", "media_ids", "file_media_ids"].contains(field.key)
        {
            StudioReference(field: field, selection: binding(\.text))
        } else if field.key.contains("color") || field.key == "background" && field.text.hasPrefix("#") {
            HStack {
                TextField(field.localizedTitle(locale), text: binding(\.text))
                ColorPicker(
                    "Farbe",
                    selection: Binding(
                        get: {
                            let rgb = Int(field.text.replacingOccurrences(of: "#", with: ""), radix: 16) ?? 0
                            return Color(
                                red: Double(rgb >> 16) / 255, green: Double((rgb >> 8) & 255) / 255,
                                blue: Double(rgb & 255) / 255)
                        },
                        set: { color in
                            guard let c = NSColor(color).usingColorSpace(.sRGB) else { return }
                            binding(\.text).wrappedValue = String(
                                format: "#%02x%02x%02x", Int(c.redComponent * 255), Int(c.greenComponent * 255),
                                Int(c.blueComponent * 255))
                        }), supportsOpacity: false
                ).labelsHidden()
            }
        } else if ["keys", "oauth_code"].contains(field.key) {
            SecureField(field.localizedTitle(locale), text: binding(\.text))
        } else if [
            "body", "body_de", "body_en", "bio", "text", "description", "note", "message", "rules", "reason", "thanks",
            "post_text", "answer",
        ].contains(field.key) {
            TextField(field.localizedTitle(locale), text: binding(\.text), axis: .vertical).lineLimit(3...12)
        } else {
            TextField(field.localizedTitle(locale), text: binding(\.text), prompt: field.scaled ? Text("0.00") : nil)
        }
    }
}

private struct StudioReference: View {
    @Environment(\.locale) private var locale
    let field: StudioField
    @Binding var selection: String
    @Environment(Session.self) private var session
    @State private var reference = MemberResource()
    @State private var picked = ""
    @State private var issue: String?
    @State private var busy = false
    private var path: String? {
        if field.path == "/promo-codes", field.key.hasSuffix("_id") { return "/promo-codes/targets" }
        let routes = [
            "post": "/posts", "posts": "/posts", "course": "/courses", "product": "/products", "tier": "/tiers",
            "box_tier": "/tiers", "collection": "/collections", "pricing_template": "/pricing-templates",
            "bundle": "/bundles", "pass": "/passes", "forum": "/forums", "own_avatar_pack": "/creators/me/avatar-packs",
        ]
        if field.key == "resource_id", let selected = field.parent?.child("resource_type")?.text {
            return routes[selected]
        }
        if field.key == "id", field.path.hasPrefix("/campaigns"), let selected = field.parent?.child("kind")?.text {
            return routes[selected]
        }
        if field.key == "module_id", field.path.hasPrefix("/courses/") {
            return "/" + field.path.split(separator: "/").prefix(2).joined(separator: "/")
        }
        return routes[field.key.replacingOccurrences(of: "_ids", with: "").replacingOccurrences(of: "_id", with: "")]
    }
    private var upload: Bool {
        field.key.contains("media_id") || ["image", "gallery", "cover"].contains(field.key)
    }
    var body: some View {
        if upload {
            HStack {
                Text(field.localizedTitle(locale))
                Spacer()
                if !selection.isEmpty {
                    Label(picked.nonempty ?? "Vorhanden", systemImage: "checkmark.circle").lineLimit(1)
                }
                if busy {
                    ProgressView().controlSize(.small)
                } else {
                    Button("Datei wählen", systemImage: "square.and.arrow.up", action: choose)
                    if !selection.isEmpty {
                        Button("Entfernen") {
                            selection = ""
                            picked = ""
                        }
                    }
                }
            }.problem($issue)
        } else if let path {
            let options =
                path == "/promo-codes/targets"
                ? reference.value?[String(field.key.dropLast(3))].array ?? []
                : field.key == "module_id" ? reference.value?["modules"].array ?? [] : reference.rows
            Picker(field.localizedTitle(locale), selection: $selection) {
                Text("Bitte wählen").tag("")
                if !selection.isEmpty && !options.contains(where: { $0.id == selection }) {
                    Text("Aktuelle Auswahl").tag(selection)
                }
                Records(options) { row in Text(row.name.nonempty ?? row["hours"].string.nonempty ?? row.id).tag(row.id)
                }
            }.task(id: path) { await reference.fetch(path, session.api) }
            if reference.cursor != nil {
                Button("Mehr laden") { Task { await reference.fetch(path, session.api, more: true) } }
            }
            if let error = reference.problem { Retry(error: error) { await reference.fetch(path, session.api) } }
        } else {
            TextField(field.localizedTitle(locale), text: $selection)
        }
    }
    private func choose() {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = false
        guard panel.runModal() == .OK, let file = panel.url else { return }
        busy = true
        Task {
            defer { busy = false }
            do {
                selection = try await session.api.uploadStudio(file, field: field.key, path: field.path)
                picked = file.lastPathComponent
            } catch { issue = error.localizedDescription }
        }
    }
}

extension API {
    static func communityForum(_ path: String) -> String? {
        let parts = path.split(separator: "/")
        guard parts.count == 3,
            (parts[0] == "chats" && parts[2] == "messages") || (parts[0] == "forums" && parts[2] == "threads"),
            UUID(uuidString: String(parts[1])) != nil
        else { return nil }
        return String(parts[1])
    }

    func uploadStudio(_ url: URL, field: String, path: String, lessonKind: String? = nil) async throws -> String {
        let access = url.startAccessingSecurityScopedResource()
        defer { if access { url.stopAccessingSecurityScopedResource() } }
        let resource = try url.resourceValues(forKeys: [.fileSizeKey, .contentTypeKey])
        guard url.isFileURL, let size = resource.fileSize, size > 0, size <= 500 * 1024 * 1024 else {
            throw APIError.rejected
        }
        let videoTypes = [
            "mkv": "video/x-matroska", "webm": "video/webm", "mov": "video/quicktime", "mp4": "video/mp4",
            "m4v": "video/x-m4v",
        ]
        let mime =
            videoTypes[url.pathExtension.lowercased()] ?? resource.contentType?.preferredMIMEType
            ?? "application/octet-stream"
        if let lessonKind {
            guard path.hasPrefix("/courses/"), field == "media_id",
                lessonKind == "file" || (lessonKind == "video" && videoTypes.values.contains(mime))
            else { throw EditFailure("Wähle eine unterstützte Videodatei.") }
        }
        let purpose: String
        if Self.communityForum(path) != nil {
            purpose = "community"
        } else if path.hasPrefix("/creators/me/avatar-packs") {
            purpose = "avatar_pack"
        } else if field == "file_media_ids" {
            purpose = "product"
        } else if field == "sound_media_id" {
            purpose = "alert_sound"
        } else if field == "media_ids" && (path.hasPrefix("/broadcasts") || path.hasSuffix("/deliver")) {
            purpose = "message"
        } else if path == "/wishlist/items" {
            purpose = "public_image"
        } else if ["media_id", "media_ids", "file_media_id"].contains(field) {
            purpose = "content"
        } else {
            purpose = "public_image"
        }
        let kind =
            purpose == "product" || lessonKind == "file"
            ? "file"
            : mime.hasPrefix("image/")
                ? "image" : mime.hasPrefix("audio/") ? "audio" : mime.hasPrefix("video/") ? "video" : "file"
        var metadata: [String: Any] = [
            "kind": kind, "purpose": purpose, "size_bytes": size, "mime_type": mime, "file_name": url.lastPathComponent,
        ]
        if let forum = Self.communityForum(path) { metadata["forum_id"] = forum }
        let upload = try await record("/media", .post, metadata)
        guard let id = upload["media_id"].string.nonempty else { throw APIError.rejected }
        try await transferStudioFile(url, upload: upload)
        let route = "/media/" + id.segment
        var file = try await record(route + "/complete", .post)
        for _ in 0..<60 {
            if file["status"].string == "ready"
                || ((purpose == "community" || lessonKind == "video") && kind == "video"
                    && file["status"].string == "processing")
            {
                return id
            }
            if ["failed", "blocked"].contains(file["status"].string) { throw APIError.rejected }
            try await Task.sleep(for: .seconds(2))
            file = try await record(route)
        }
        throw EditFailure("Die Verarbeitung dauert länger als erwartet. Prüfe den Medienstatus vor einem neuen Upload.")
    }

    func transferStudioFile(_ url: URL, upload: Record) async throws {
        guard let target = URL(string: upload["upload_url"].string), Routes.secure(target),
            upload["method"].string == "PUT"
        else { throw APIError.rejected }
        var request = URLRequest(url: target)
        request.httpMethod = "PUT"
        request.allHTTPHeaderFields = upload["headers"].raw as? [String: String]
        let transfer = URLSession(configuration: .ephemeral)
        defer { transfer.finishTasksAndInvalidate() }
        let (_, response) = try await transfer.upload(for: request, fromFile: url)
        guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
            throw APIError.unexpected
        }
    }
}
