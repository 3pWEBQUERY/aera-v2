import SwiftUI

struct HomeStudio: View {
    @Environment(Session.self) private var session
    @State private var resource = MemberResource()
    @State private var edit = false
    @State private var updated: Record?
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                HStack {
                    Text("Startseite").font(.title.bold())
                    Spacer()
                    Button("Seite gestalten", systemImage: "slider.horizontal.3") { edit = true }
                        .buttonStyle(.borderedProminent).disabled(resource.value == nil)
                }
                HStack {
                    NavigationLink {
                        StudioProfile()
                    } label: {
                        Label("Profil & Bilder", systemImage: "person.crop.circle")
                    }
                    NavigationLink {
                        SEOStudio()
                    } label: {
                        Label("Suche und Teilen", systemImage: "magnifyingglass")
                    }
                    NavigationLink {
                        FanPreview()
                    } label: {
                        Label("Als Fan ansehen", systemImage: "eye")
                    }
                }
                if resource.loading { ProgressView() }
                if let issue = resource.problem { Retry(error: issue) { await load() } }
                if let page = updated ?? resource.value {
                    HomeOutline(layout: HomeLayout(page))
                }
            }.padding(24).frame(maxWidth: 960, alignment: .leading).frame(maxWidth: .infinity)
        }
        .task { await load() }.navigationTitle("Startseite")
        .sheet(isPresented: $edit) {
            if let page = updated ?? resource.value {
                HomeEditor(page) { result in updated = result }
            }
        }
    }
    private func load() async {
        await resource.fetch("/pages/home", session.api)
        if resource.problem == nil { updated = nil }
    }
}

private struct HomeOutline: View {
    let layout: HomeLayout
    var body: some View {
        let parts = layout.sections.filter { $0.kind != .header && $0.visible }
        VStack(alignment: .leading, spacing: 17) {
            if layout.hidden || (!layout.automatic && layout.tabs.isEmpty) {
                Label("Menü ausgeblendet", systemImage: "eye.slash")
            } else if layout.automatic {
                Label("Automatisches Menü", systemImage: "menubar.rectangle")
            } else {
                ScrollView(.horizontal) {
                    HStack {
                        ForEach(layout.tabs) { tab in
                            Label(tab.title.trimmedMarketText.nonempty ?? tab.kind.title, systemImage: tab.kind.icon)
                                .padding(7).background(.quaternary, in: .capsule)
                        }
                    }
                }
            }
            ForEach(parts) { part in
                Divider()
                Label(part.name, systemImage: part.kind.icon).font(.title3.bold())
                HomeText(part: part)
            }
            if parts.isEmpty { Text("Keine sichtbaren Abschnitte").foregroundStyle(.secondary) }
        }.padding(20).background(.quaternary.opacity(0.3), in: .rect(cornerRadius: 16))
        Text(
            "Die Gliederung zeigt deine eigenen Texte. Die Fanansicht zeigt die verfügbaren Angebote und Beiträge je nach Zugang."
        ).foregroundStyle(.secondary).font(.callout)
    }
}

struct HomeEditor: View {
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var original: HomeLayout
    let saved: (Record) -> Void
    @State private var layout: HomeLayout
    @State private var tab = "sections"
    @State private var removed: (Int, HomePart)?
    @State private var busy = false
    @State private var issue: String?
    @State private var discard = false
    init(_ page: Record, saved: @escaping (Record) -> Void) {
        let initial = HomeLayout(page)
        _original = State(initialValue: initial)
        _layout = State(initialValue: initial)
        self.saved = saved
    }
    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Button("Abbrechen") { if original == layout { dismiss() } else { discard = true } }.keyboardShortcut(
                    .cancelAction)
                Spacer()
                Picker("Bereich", selection: $tab) {
                    Text("Abschnitte").tag("sections")
                    Text("Menü").tag("menu")
                    Text("Gliederung").tag("outline")
                }.pickerStyle(.segmented).labelsHidden().fixedSize()
                Spacer()
                if busy { ProgressView().controlSize(.small) }
                Button("Speichern") { save() }.buttonStyle(.borderedProminent).keyboardShortcut("s").disabled(
                    layout == original)
            }.padding()
            Divider()
            switch tab {
            case "outline": ScrollView { HomeOutline(layout: layout).padding() }
            case "menu": HomeMenuEditor(layout: $layout)
            default: sections
            }
            if let issue {
                Text(issue).foregroundStyle(.red).textSelection(.enabled).padding()
            }
        }.frame(minWidth: 660, idealWidth: 815, minHeight: 520, idealHeight: 680)
            .disabled(busy).interactiveDismissDisabled(layout != original || busy)
            .confirmationDialog(
                "Ungespeicherte Änderungen verwerfen?", isPresented: $discard, titleVisibility: .visible
            ) {
                Button("Verwerfen", role: .destructive) { dismiss() }
                Button("Weiter bearbeiten", role: .cancel) {}
            }
    }
    private var sections: some View {
        Form {
            Section {
                HStack {
                    Menu("Abschnitt hinzufügen") {
                        ForEach(layout.missing) { kind in
                            Button {
                                layout.sections.append(HomePart(kind))
                            } label: {
                                Label(kind.title, systemImage: kind.icon)
                            }
                        }
                    }.disabled(layout.missing.isEmpty).fixedSize()
                    Spacer()
                    if let (index, item) = removed, !layout.sections.contains(where: { $0.kind == item.kind }) {
                        Button("Löschen rückgängig machen", systemImage: "arrow.uturn.backward") {
                            layout.sections.insert(item, at: min(index, layout.sections.count))
                            removed = nil
                        }
                    }
                }
            } footer: {
                Text(
                    "Ziehe einen Abschnitt am Griff an seine neue Position. Mit „Speichern“ übernimmst du die Änderungen für deine Seite."
                )
            }
            ForEach($layout.sections) { $part in
                if part.kind != .header, let index = layout.sections.firstIndex(where: { $0.id == part.id }) {
                    let key = part.id
                    Section {
                        HStack(spacing: 12) {
                            Image(systemName: "line.3.horizontal").foregroundStyle(.secondary).padding(4).contentShape(
                                Rectangle()
                            ).draggable(key)
                            Label(part.kind.title, systemImage: part.kind.icon).font(.headline)
                            Spacer()
                            Toggle("Sichtbar", isOn: $part.visible).toggleStyle(.switch)
                            Group {
                                Button("Nach oben", systemImage: "arrow.up") { layout.move(key, by: -1) }.disabled(
                                    index == 1)
                                Button("Nach unten", systemImage: "arrow.down") { layout.move(key, by: 1) }.disabled(
                                    index == layout.sections.count - 1)
                                Button("Entfernen", systemImage: "trash", role: .destructive) {
                                    if let i = layout.sections.firstIndex(where: { $0.id == key }) {
                                        removed = (i, layout.sections.remove(at: i))
                                    }
                                }
                            }.labelStyle(.iconOnly)
                        }.padding(.vertical, 5).contentShape(Rectangle())
                            .dropDestination(for: String.self) { items, _ in
                                guard let id = items.first,
                                    let source = layout.sections.firstIndex(where: { $0.id == id }), source > 0
                                else { return false }
                                let moved = layout.sections.remove(at: source)
                                layout.sections.insert(moved, at: index)
                                return true
                            }
                        HomeFields(part: $part)
                    }
                }
            }
        }.formStyle(.grouped)
    }
    private func save() {
        guard !busy else { return }
        busy = true
        issue = nil
        Task {
            defer { busy = false }
            do {
                let result = try await session.api.record("/pages/home", .patch, try layout.body())
                guard result["updated_at"].exists, result["sections"].exists else { throw APIError.unexpected }
                saved(result)
                dismiss()
            } catch {
                issue = error.localizedDescription
            }
        }
    }
}

struct HomeFields: View {
    @Binding var part: HomePart
    var showTitle = true
    var body: some View {
        if showTitle { TextField("Titel", text: $part.title, prompt: Text(part.kind.title)) }
        if part.kind == .about {
            TextField("Text", text: $part.text, axis: .vertical).lineLimit(4...20)
        } else if part.kind == .faq || part.kind == .events {
            let calendar = part.kind == .events
            ForEach($part.entries) { $entry in
                let id = entry.id
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 10) {
                        if calendar {
                            DatePicker("Datum", selection: $entry.day, displayedComponents: .date)
                                .environment(\.timeZone, TimeZone(secondsFromGMT: 0)!)
                            TextField("Termin", text: $entry.title)
                        } else {
                            TextField("Frage", text: $entry.title)
                            TextField("Antwort", text: $entry.answer, axis: .vertical).lineLimit(2...12)
                        }
                    }
                    if let i = part.entries.firstIndex(where: { $0.id == id }) {
                        ReorderButtons(items: $part.entries, index: i)
                    }
                }.padding(.vertical, 6)
            }
            Button(calendar ? "Termin hinzufügen" : "Frage hinzufügen", systemImage: "plus") {
                part.entries.append(HomeEntry())
            }.disabled(part.entries.count >= part.limit)
        }
    }
}

private struct ReorderButtons<Item>: View {
    @Binding var items: [Item]
    let index: Int
    var body: some View {
        HStack {
            Button("Nach oben", systemImage: "arrow.up") { items.swapAt(index, index - 1) }.disabled(index == 0)
            Button("Nach unten", systemImage: "arrow.down") { items.swapAt(index, index + 1) }.disabled(
                index + 1 >= items.count)
            Button("Entfernen", systemImage: "minus.circle", role: .destructive) { items.remove(at: index) }
        }.labelStyle(.iconOnly)
    }
}

struct HomeMenuEditor: View {
    @Binding var layout: HomeLayout
    var body: some View {
        Form {
            Section {
                Toggle("Menü ausblenden", isOn: $layout.hidden)
                Toggle("Automatisches Menü", isOn: $layout.automatic)
            } footer: {
                Text(
                    "Das automatische Menü folgt den sichtbaren Abschnitten im Banner-Layout. Ausgeblendete Menüs bleiben gespeichert. Nur erreichbare Ziele erscheinen für Besucher."
                )
            }
            if !layout.automatic {
                Section("Menüpunkte") {
                    ForEach($layout.tabs) { $item in
                        HStack(alignment: .firstTextBaseline, spacing: 14) {
                            Image(systemName: item.kind.icon).foregroundStyle(Color.ovateo)
                            VStack(alignment: .leading, spacing: 10) {
                                TextField(item.kind.title, text: $item.title, prompt: Text(item.kind.title))
                                if item.kind == .link {
                                    TextField("Webadresse", text: $item.url, prompt: Text("https://"))
                                }
                            }
                            if let index = layout.tabs.firstIndex(where: { $0.id == item.id }) {
                                ReorderButtons(items: $layout.tabs, index: index)
                            }
                        }.padding(.vertical, 6)
                    }
                    Menu("Menüpunkt hinzufügen") {
                        ForEach(HomeKind.targets) { kind in
                            Button {
                                layout.tabs.append(HomeTab(kind))
                            } label: {
                                Label(kind.title, systemImage: kind.icon)
                            }
                            .disabled(kind != .link && layout.tabs.contains(where: { $0.kind == kind }))
                        }
                    }.disabled(layout.tabs.count >= 24).fixedSize()
                }
            }
        }.formStyle(.grouped)
    }
}
