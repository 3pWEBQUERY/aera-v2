import SwiftUI

@MainActor @Observable final class StudioTranslation {
    struct Entry: Identifiable {
        let id: Int
        let source: String
        let group: String
        var text: String
        var filled: Bool { !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
    }
    private(set) var original = ""
    private(set) var locale = ""
    private(set) var entries = [Entry]()
    private(set) var published = false
    private(set) var loading = false
    private(set) var saving = false
    private(set) var modified = false
    private(set) var issue: String?
    private var revision = 0
    private var delayed: Task<Void, Never>?
    private let path = "/creators/me/translation"

    var completed: Int { entries.filter(\.filled).count }
    var valid: Bool {
        StudioPageQuery.languages.contains(locale) && original != locale && entries.count <= 3000
            && entries.allSatisfy { $0.text.utf16.count <= 6000 }
    }
    var body: [String: Any] {
        ["locale": locale, "is_published": published,
         "texts": entries.map { ["source": $0.source, "text": $0.text] }]
    }
    func open(_ language: String, api: API, newOriginal: String? = nil) async {
        guard !loading, !saving else { return }
        delayed?.cancel()
        guard await save(api) else { return }
        loading = true
        issue = nil
        defer { loading = false }
        do {
            if let newOriginal, StudioPageQuery.languages.contains(newOriginal), newOriginal != original {
                _ = try await api.record("/creators/me", .patch, ["locale":newOriginal])
                original = newOriginal
                locale = ""
                entries = []
            }
            let requested = StudioPageQuery.languages.contains(language) && language != original ? language : nil
            let data = try await api.record(Routes.query(path, [("locale", requested)]))
            try Task.checkCancellation()
            let source = data["page_locale"].string
            let target = data["locale"].string
            guard StudioPageQuery.languages.contains(source), StudioPageQuery.languages.contains(target),
                  source != target, data["texts"].raw is [Any] else { throw APIError.unexpected }
            original = source
            locale = target
            entries = data["texts"].array.enumerated().map { i, row in
                Entry(id: i, source: row["source"].string, group: row["group"].string, text: row["text"].string)
            }
            published = data["is_published"].bool
        } catch { if !Task.isCancelled { issue = error.localizedDescription } }
    }

    func edit(_ id: Int, text: String, api: API) {
        guard !loading, entries.indices.contains(id), entries[id].text != text else { return }
        entries[id].text = text
        changed(api)
    }
    func publish(_ value: Bool, api: API) {
        guard !loading, published != value else { return }
        published = value
        changed(api)
    }
    private func changed(_ api: API) {
        revision += 1
        modified = true
        delayed?.cancel()
        delayed = Task { [weak self] in
            do { try await Task.sleep(for: .milliseconds(750)) } catch { return }
            self?.delayed = nil
            _ = await self?.save(api)
        }
    }
    // Never let a slow first response mark a more recent edit as saved.
    @discardableResult func save(_ api: API) async -> Bool {
        guard modified else { return true }
        guard !saving, valid else { return false }
        saving = true
        defer { saving = false }
        do {
            while modified && valid {
                let version = revision
                _ = try await api.record(path, .put, body)
                modified = revision != version
            }
            issue = nil
            return !modified
        } catch { issue = error.localizedDescription; return false }
    }
}

struct StudioLanguages: View {
    let target: String
    @Environment(Session.self) private var session
    @State private var model = StudioTranslation()
    @State private var pending = ""
    @State private var confirm = false
    @State private var query = ""
    @State private var missing = false
    @FocusState private var editing: Int?
    @State private var group = ""
    private let groups = ["profile":"Profil", "home":"Startseite", "links":"Link-Seite", "offers":"Mitgliedschaften",
        "products":"Produkte", "courses":"Kurse"]
    private var results: [StudioTranslation.Entry] {
        model.entries.filter { entry in
            (group.isEmpty || group == entry.group) && (editing == entry.id || (
                (!missing || !entry.filled)
                    && (query.isEmpty || entry.source.localizedStandardContains(query) || entry.text.localizedStandardContains(query))
            ))
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Text("Übersetzung").font(.largeTitle.bold())
                Spacer()
                if model.saving || model.loading { ProgressView().controlSize(.small) }
                if !model.locale.isEmpty {
                    NavigationLink("Als Fan ansehen") { FanPreview(link: "/seite/ansicht?sprache=" + model.locale) }
                        .disabled(model.modified || model.loading)
                    Button("Speichern") { Task { await model.save(session.api) } }
                        .disabled(!model.modified || !model.valid || model.saving).buttonStyle(.borderedProminent)
                }
            }
            if let issue = model.issue {
                Retry(error: issue) {
                    if model.modified { await model.save(session.api) }
                    else { await model.open(model.locale.nonempty ?? target, api: session.api) }
                }
            }
            if !model.locale.isEmpty {
                VStack(alignment: .leading, spacing: 12) {
                    ViewThatFits(in: .horizontal) {
                        HStack { pickers; Spacer(); publishing.fixedSize() }
                        VStack(alignment: .leading) { pickers; publishing }
                    }
                    HStack {
                        ProgressView(value: Double(model.completed), total: Double(max(model.entries.count,1)))
                        Text("\(model.completed) / \(model.entries.count)").monospacedDigit()
                    }
                }.padding().deskSurface()
                HStack {
                    TextField("Suchen", text: $query).textFieldStyle(.roundedBorder)
                    Picker("Bereich", selection: $group) {
                        Text("Alle").tag("")
                        ForEach(groups.keys.sorted(), id: \.self) { key in
                            Text(LocalizedStringKey(groups[key] ?? key)).tag(key)
                        }
                    }.labelsHidden().frame(maxWidth: 160)
                    Toggle("Nur fehlende", isOn: $missing).toggleStyle(.checkbox)
                }
                if !model.valid { Text("Maximal 6000 Zeichen pro Übersetzung").foregroundStyle(.red) }
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 14) {
                        ForEach(results) { entry in
                            VStack(alignment: .leading, spacing: 8) {
                                Text(LocalizedStringKey(groups[entry.group] ?? entry.group)).font(.caption.bold()).foregroundStyle(.secondary)
                                HStack(alignment: .top, spacing: 18) {
                                    Text(entry.source).textSelection(.enabled).lineSpacing(3)
                                        .frame(maxWidth: .infinity, alignment: .leading)
                                    TextField("Übersetzung", text: Binding(get: {
                                        model.entries.indices.contains(entry.id) ? model.entries[entry.id].text : ""
                                    }, set: { model.edit(entry.id, text: $0, api: session.api) }), axis: .vertical)
                                        .focused($editing, equals: entry.id)
                                        .lineLimit(2...12).textFieldStyle(.roundedBorder)
                                        .frame(maxWidth: .infinity)
                                }
                            }.padding(14).deskSurface()
                        }
                    }.id(model.locale)
                }.disabled(model.loading)
                .overlay { if results.isEmpty { ContentUnavailableView("Keine Treffer", systemImage: "character.bubble") } }
            }
            Spacer(minLength: 0)
        }.padding(20)
        .task { if model.locale.isEmpty { await model.open(target, api: session.api) } }
        .onDisappear { if model.modified { Task { await model.save(session.api) } } }
        .confirmationDialog("Originalsprache ändern?", isPresented: $confirm, titleVisibility: .visible) {
            Button("Ändern") { Task { await model.open(model.locale, api: session.api, newOriginal: pending) } }
            Button("Abbrechen", role: .cancel) {}
        }
    }
    private var pickers: some View {
        HStack {
            Picker("Original", selection: Binding(get: { model.original }, set: { pending = $0; confirm = true })) {
                ForEach(MacLanguage.options, id: \.0) { Text($0.1).tag($0.0) }
            }
            Image(systemName: "arrow.right").foregroundStyle(.secondary)
            Picker("Zielsprache", selection: Binding(get: { model.locale }, set: { language in
                Task { await model.open(language, api: session.api) }
            })) {
                ForEach(MacLanguage.options.filter { $0.0 != model.original }, id: \.0) { Text($0.1).tag($0.0) }
            }
        }.disabled(model.saving || model.loading || !model.valid)
    }
    private var publishing: some View {
        Toggle("Veröffentlicht", isOn: Binding(get: { model.published }, set: { model.publish($0, api: session.api) }))
            .toggleStyle(.switch).disabled(model.loading || !model.valid)
    }
}
