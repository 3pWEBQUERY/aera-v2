import SwiftUI
import UniformTypeIdentifiers

struct LivePrivateAddress: View {
    let address: String
    @State private var copied = false
    var body: some View {
        Button(copied ? "Kopiert" : "Link kopieren", systemImage: copied ? "checkmark" : "doc.on.doc") {
            let board = NSPasteboard.general
            board.clearContents()
            copied = board.setString(address, forType: .string)
        }.onChange(of: address) { _, _ in copied = false }
    }
}

struct LiveSourceStudio: View {
    let area: DeskArea
    @Environment(Session.self) private var session
    @Environment(\.scenePhase) private var phase
    @State private var data = MemberResource()
    @State private var editor: LiveSourceDraft?
    @State private var form: LiveModerationDraft?
    @State private var selected: String
    @State private var address = ""
    @State private var notice = ""
    @State private var busy = false
    @State private var error: String?
    @State private var streamEnabled: Bool?
    init(area: DeskArea) {
        self.area = area
        _selected = State(initialValue: area.base)
    }
    private var overlay: Bool { selected == "/overlay-widgets" }
    private var sources: Bool { overlay || selected == "/alert-widgets" }
    private var owner: Bool { session.member?.team == nil && session.member?.creatorId != nil }
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Text("Stream-Alerts").font(.largeTitle.bold())
                Spacer()
                if busy || data.loading { ProgressView().controlSize(.small) }
                Button("Aktualisieren", systemImage: "arrow.clockwise") { Task { await load() } }.labelStyle(.iconOnly)
            }
            Picker("Bereich", selection: $selected) {
                Text("Alerts").tag("/alert-widgets")
                Text("Einblendungen").tag("/overlay-widgets")
                Text("Ereignisse").tag("/alert-events")
                Text("Stream-Nachrichten").tag("/stream-messages")
            }.pickerStyle(.segmented).labelsHidden()
            if !owner {
                ContentUnavailableView("Kein Zugriff", systemImage: "lock")
            } else {
                if streamEnabled == false {
                    HStack {
                        Text("Stream-Werkzeuge").font(.headline)
                        Spacer()
                        ActionButton("Einschalten") {
                            _ = try await session.api.record(
                                "/creators/me/features/stream_tools", .patch, ["enabled": true])
                            streamEnabled = true
                            await load()
                        }
                    }.padding(12).deskSurface()
                }
                if let issue = data.problem { Retry(error: issue, action: load) }
                if !notice.isEmpty {
                    Label(LocalizedStringKey(notice), systemImage: "checkmark.circle.fill").foregroundStyle(.green)
                }
                if !address.isEmpty { link }
                if sources {
                    HStack {
                        Spacer()
                        Button(overlay ? "Overlay anlegen" : "Quelle anlegen", systemImage: "plus") {
                            editor = LiveSourceDraft(overlay: overlay)
                        }
                        .buttonStyle(.borderedProminent).disabled(data.rows.count >= 10 || data.value == nil)
                    }
                }
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 12) {
                        if selected == "/stream-messages" {
                            moderation
                        } else {
                            if data.value != nil && data.rows.isEmpty {
                                ContentUnavailableView("Noch keine Einträge", systemImage: "waveform")
                            }
                            ForEach(data.rows, id: \.id) { row in
                                if selected == "/alert-events" { event(row) } else { widget(row) }
                            }
                            if data.cursor != nil {
                                Button("Mehr laden") { Task { await data.fetch(selected, session.api, more: true) } }
                            }
                        }
                    }.padding(2)
                }
            }
        }.padding(20).disabled(busy).navigationTitle("Stream-Alerts")
            .onChange(of: area.base) { _, next in selected = next }
            .task(id: selected) {
                guard owner else { return }
                form = nil
                address = ""
                notice = ""
                await load()
                if let features = try? await session.api.record("/creators/me/features") {
                    streamEnabled = features.items.first { $0["key"].string == "stream_tools" }?["enabled"].bool
                }
                while !Task.isCancelled && ["/alert-widgets", "/stream-messages"].contains(selected) {
                    do { try await Task.sleep(for: .seconds(5)) } catch { return }
                    if phase == .active && !busy && editor == nil && !data.loading { await load() }
                }
            }
            .sheet(item: $editor) { draft in
                LiveSourceEditor(draft: draft) { result in
                    address = result["source_url"].string
                    notice = "Gespeichert"
                    await load()
                }
            }.problem($error)
    }
    private var link: some View {
        HStack {
            Label("Diese Adresse wird nur einmal angezeigt.", systemImage: "lock").font(.callout)
            Spacer()
            LivePrivateAddress(address: address)
            if let url = URL(string: address), let source = StreamSource(url) { StreamButton(source: source) }
            Button("Fertig") { address = "" }
        }.padding(12).deskSurface()
    }
    private func widget(_ row: Record) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text(row.name).font(.title3.bold())
                Spacer()
                if !overlay {
                    if row["connected"].bool {
                        Label("Verbunden", systemImage: "dot.radiowaves.left.and.right").foregroundStyle(.green)
                    } else {
                        Text("Nicht verbunden").foregroundStyle(.secondary)
                    }
                }
            }
            if let shown = row["last_shown_at"].date.nonempty { Text(shown).foregroundStyle(.secondary) }
            if overlay { Text(LocalizedStringKey(Self.kind(row["kind"].string))) }
            HStack {
                Button("Gestalten", systemImage: "paintbrush") { editor = LiveSourceDraft(overlay: overlay, row: row) }
                if !overlay {
                    Menu("Testalarm") {
                        ForEach(LiveAlertRule.events, id: \.self) { code in
                            Button(LocalizedStringKey(LiveAlertRule.name(code))) {
                                Task {
                                    do { try await send(.test(row.id, code)) } catch {
                                        self.error = error.localizedDescription
                                    }
                                }
                            }
                        }
                    }.fixedSize()
                }
                Spacer()
                ActionButton("Neuer Link", confirm: "Die bisherige Adresse wird ungültig.") {
                    try await send(.rotate(row.id, overlay))
                }
                ActionButton("Löschen", system: "trash", confirm: "Quelle löschen?", destructive: true) {
                    try await send(.remove(row.id, overlay))
                }
                .labelStyle(.iconOnly)
            }
        }.padding(16).deskSurface()
    }
    static func kind(_ key: String) -> String {
        key == "goal" ? "Finanzierungsziel" : key == "top" ? "Bestenliste" : "Zuletzt unterstützt"
    }
    private func event(_ row: Record) -> some View {
        HStack {
            VStack(alignment: .leading, spacing: 5) {
                HStack {
                    Text(LocalizedStringKey(LiveAlertRule.name(row["event"].string))).font(.headline)
                    Text(row["display_name"].string)
                    if row["is_test"].bool { Text("Testalarm").foregroundStyle(.orange) }
                }
                if row["message"].exists { Text(row["message"].string) }
                Text(
                    [
                        row["amount"].money, row["platform"].string,
                        row["quantity"].exists ? String(row["quantity"].number) : "", row["created_at"].date,
                    ].filter { !$0.isEmpty }.joined(separator: " · ")
                ).foregroundStyle(.secondary)
            }
            Spacer()
            ActionButton("Wiederholen", system: "arrow.clockwise") { try await send(.repeatEvent(row.id)) }
        }.padding(14).deskSurface()
    }
    @ViewBuilder private var moderation: some View {
        if let binding = Binding($form) {
            let linked = data.value?["settings"]["moderator_link"].bool == true
            VStack(alignment: .leading, spacing: 12) {
                Toggle("Erst nach Freigabe zeigen", isOn: binding.approval)
                Toggle("Nachricht vorlesen", isOn: binding.speech)
                LiveAmountsInput(amounts: binding.minimum)
                HStack {
                    ActionButton("Speichern") {
                        guard !busy, owner else { return }
                        busy = true
                        defer { busy = false }
                        _ = try await binding.wrappedValue.save(session.api)
                        notice = "Gespeichert"
                        await load()
                    }.buttonStyle(.borderedProminent)
                    Spacer()
                    ActionButton("Moderationslink", confirm: linked ? "Bisherigen Link ersetzen?" : nil) {
                        try await send(.moderator(true))
                    }
                    if linked {
                        ActionButton("Sperren", confirm: "Moderationslink sperren?", destructive: true) {
                            try await send(.moderator(false))
                        }
                    }
                }
            }.padding(16).deskSurface()
            let pending = data.value?["pending"].array ?? []
            Text("Ausstehend").font(.title2.bold())
            if pending.isEmpty { Text("Noch keine Einträge").foregroundStyle(.secondary) }
            ForEach(pending, id: \.id) { item in
                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        Text(item["display_name"].string).font(.headline)
                        Text(item["amount"].money)
                        Spacer()
                        Text(item["created_at"].date).foregroundStyle(.secondary)
                    }
                    Text(item["message"].string).textSelection(.enabled)
                    HStack {
                        ActionButton("Freigeben", system: "checkmark") { try await send(.decide(item.id, true)) }
                        ActionButton("Ablehnen", destructive: true) { try await send(.decide(item.id, false)) }
                    }
                }.padding(14).deskSurface()
            }
        }
    }
    private func load() async {
        guard owner else { return }
        await data.fetch(selected, session.api)
        if !Task.isCancelled, selected == "/stream-messages", form == nil, let settings = data.value?["settings"],
            settings.exists
        {
            form = LiveModerationDraft(settings)
        }
    }
    private func send(_ action: LiveSourceAction) async throws {
        guard owner, !busy else { return }
        busy = true
        defer { busy = false }
        let result = try await action.perform(session.api)
        switch action {
        case .moderator, .rotate, .remove: address = result.text("url", "source_url")
        default: break
        }
        notice = "Erledigt"
        await load()
    }
}

private struct LiveAmountsInput: View {
    @Binding var amounts: LiveThresholds
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Ab diesem Betrag").font(.headline)
            HStack {
                ForEach(LiveThresholds.currencies, id: \.self) { currency in
                    TextField(
                        currency,
                        text: Binding(get: { amounts.values[currency] ?? "" }, set: { amounts.values[currency] = $0 })
                    )
                    .textFieldStyle(.roundedBorder)
                }
            }
        }
    }
}

private struct LiveSourceEditor: View {
    @Environment(Session.self) private var session
    @State var draft: LiveSourceDraft
    let saved: (Record) async -> Void
    @State private var index = 0
    @State private var uploading = false
    var body: some View {
        OfferEditor(
            title: draft.overlay ? "Einblendungen" : "Alerts", uploading: uploading,
            save: {
                guard session.member?.team == nil else { throw APIError.rejected }
                let result = try await draft.save(session.api)
                await saved(result)
            }
        ) {
            Section {
                TextField("Name", text: $draft.name)
                if draft.overlay {
                    Picker("Art", selection: $draft.kind) {
                        ForEach(["recent", "top", "goal"], id: \.self) { kind in
                            Text(LocalizedStringKey(LiveSourceStudio.kind(kind))).tag(kind)
                        }
                    }
                    if draft.kind != "goal" {
                        Stepper("Anzahl", value: $draft.count, in: 1...10)
                        Text(String(draft.count))
                    }
                    if draft.kind == "top" {
                        Picker("Zeitraum", selection: $draft.period) {
                            Text("24 Stunden").tag("day")
                            Text("7 Tage").tag("week")
                            Text("30 Tage").tag("month")
                            Text("Alle").tag("all")
                        }
                    }
                } else {
                    Picker("Position", selection: $draft.position) {
                        Text("Oben").tag("top")
                        Text("Mitte").tag("middle")
                        Text("Unten").tag("bottom")
                    }.pickerStyle(.segmented)
                    HStack {
                        Slider(
                            value: Binding(get: { Double(draft.volume) }, set: { draft.volume = Int($0) }), in: 0...100,
                            step: 1
                        ) { Text("Lautstärke") }
                        Text(String(draft.volume) + " %").monospacedDigit()
                    }
                }
                ColorPicker("Textfarbe", selection: $draft.ink, supportsOpacity: false)
                Toggle("Transparent", isOn: $draft.transparent)
                if !draft.transparent {
                    ColorPicker("Hintergrund", selection: $draft.background, supportsOpacity: false)
                }
                Toggle(draft.overlay ? "Beträge anzeigen" : "Nachricht anzeigen", isOn: $draft.show)
            }
            if draft.rules.indices.contains(index) {
                Section("Ereignisse") {
                    Picker("Vorschau", selection: $index) {
                        ForEach(draft.rules.indices, id: \.self) { i in
                            Text(LocalizedStringKey(LiveAlertRule.name(draft.rules[i].id))).tag(i)
                        }
                    }.disabled(uploading)
                    Text(draft.rules[index].example).font(.title2.bold()).foregroundStyle(draft.ink)
                        .padding(16).frame(maxWidth: .infinity).background(
                            draft.transparent ? Color.gray : draft.background, in: .rect(cornerRadius: 14))
                    LiveRuleEditor(rule: $draft.rules[index], uploading: $uploading).id(index)
                }
            } else if draft.overlay {
                Section("Vorschau") {
                    VStack(alignment: .leading, spacing: 8) {
                        Text(LocalizedStringKey(LiveSourceStudio.kind(draft.kind))).font(.headline)
                        if draft.kind == "goal" {
                            ProgressView(value: 0.6).tint(draft.ink)
                        } else {
                            ForEach(1...draft.count, id: \.self) { n in
                                HStack {
                                    Text(String(n) + ". Fan")
                                    Spacer()
                                    if draft.show { Text(verbatim: "CHF 5") }
                                }
                            }
                        }
                    }.padding(16).foregroundStyle(draft.ink).background(
                        draft.transparent ? Color.gray : draft.background, in: .rect(cornerRadius: 14))
                }
            }
        }
    }
}

private struct LiveRuleEditor: View {
    @Binding var rule: LiveAlertRule
    @Binding var uploading: Bool
    @State private var choose = false
    @State private var sound = false
    @State private var error: String?
    @Environment(Session.self) private var session
    var body: some View {
        Group {
            Toggle("Aktiv", isOn: $rule.enabled)
            TextField("Text", text: $rule.text, axis: .vertical).lineLimit(1...4)
            HStack {
                ForEach(["{name}", "{betrag}", "{plattform}", "{anzahl}"], id: \.self) { token in
                    Button(token) { rule.text += token }
                }
            }
            HStack {
                Stepper("Dauer in Sekunden", value: $rule.milliseconds, in: 2000...30000, step: 1000)
                Text(String(rule.milliseconds / 1000))
            }
            if ["tip", "purchase"].contains(rule.id) { LiveAmountsInput(amounts: $rule.minimum) }
            if ["channel_gift", "channel_cheer"].contains(rule.id) {
                TextField("Mindestanzahl", value: $rule.count, format: .number)
            }
            HStack {
                if rule.image.isEmpty {
                    Button("Bild hinzufügen") {
                        sound = false
                        choose = true
                    }
                } else {
                    Button("Bild entfernen") { rule.image = "" }
                }
                if rule.sound.isEmpty {
                    Button("Ton hinzufügen") {
                        sound = true
                        choose = true
                    }
                } else {
                    Button("Ton entfernen") { rule.sound = "" }
                }
                if uploading { ProgressView().controlSize(.small) }
            }.disabled(uploading)
        }.fileImporter(isPresented: $choose, allowedContentTypes: sound ? [.audio] : [.image]) { result in
            guard case .success(let url) = result else { return }
            uploading = true
            Task {
                defer { uploading = false }
                do {
                    let id = try await session.api.uploadStudio(
                        url, field: sound ? "sound_media_id" : "image_media_id", path: "/alert-widgets")
                    if sound { rule.sound = id } else { rule.image = id }
                } catch { self.error = error.localizedDescription }
            }
        }.problem($error)
    }
}
