import SwiftUI
import UniformTypeIdentifiers

struct PostEditor: View {
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var draft: Publication
    @State private var page = "write"
    @State private var action: Decision?
    @State private var savedMessage = ""
    let changed: () -> Void
    enum Decision: String, Identifiable {
        case publish, schedule, update, close, unschedule
        var id: String { rawValue }
        var name: String {
            switch self {
            case .publish: "Jetzt veröffentlichen"
            case .schedule: "Veröffentlichung planen"
            case .update: "Änderungen veröffentlichen"
            case .close: "Ohne Speichern schliessen"
            case .unschedule: "Planung aufheben und Entwurf sichern"
            }
        }
    }
    init(_ target: PublicationTarget, changed: @escaping () -> Void = {}) {
        _draft = State(initialValue: Publication(target))
        self.changed = changed
    }
    private var next: Decision { draft.published ? .update : draft.schedule ? .schedule : .publish }
    var body: some View {
        @Bindable var draft = draft
        VStack(spacing: 0) {
            HStack(spacing: 12) {
                Button("Schliessen") { if draft.ready { action = .close } else { dismiss() } }.keyboardShortcut(
                    .cancelAction)
                Spacer()
                if draft.busy { ProgressView().controlSize(.small) }
                if draft.ready {
                    if !draft.published {
                        Button("Entwurf sichern") {
                            if draft.scheduled { action = .unschedule } else { save(false) }
                        }.keyboardShortcut("s")
                    }
                    Button(LocalizedStringKey(next.name)) { action = next }.buttonStyle(.borderedProminent)
                }
            }.padding(16)
            Divider()
            if draft.ready {
                TextField("Beitragstitel", text: $draft.title).font(.title.bold()).textFieldStyle(.plain).padding(
                    .horizontal, 24
                ).padding(.vertical, 17)
                ViewThatFits(in: .horizontal) {
                    HStack {
                        pages
                        Spacer()
                        Text("\(draft.characters) / 50 000").font(.caption.monospacedDigit()).foregroundStyle(
                            .secondary)
                    }
                    pages
                }.padding(.horizontal, 20).padding(.bottom, 13)
                Divider()
                if !draft.unavailable.isEmpty {
                    Text("Nicht geladen · " + draft.unavailable.joined(separator: ", ")).foregroundStyle(.secondary)
                        .padding(6)
                }
                Group {
                    switch page {
                    case "files": PostFiles(draft: draft)
                    case "sales": PostSalesEditor(draft: draft)
                    case "settings": PostDelivery(draft: draft)
                    case "preview": PostAudiencePreview(draft: draft)
                    default: PostWriting(draft: draft)
                    }
                }.frame(maxWidth: .infinity, maxHeight: .infinity)
                Divider()
                HStack {
                    Label(
                        draft.sale.open ? "Öffentlich" : "Geschützt",
                        systemImage: draft.sale.open ? "globe" : "lock.fill")
                    if draft.email && draft.sale.email { Image(systemName: "envelope") }
                    Spacer()
                    if !draft.published {
                        Toggle("Planen", isOn: $draft.schedule)
                        if draft.schedule {
                            DatePicker("Veröffentlichung", selection: $draft.date).labelsHidden()
                            Text(session.member?.timeZone ?? TimeZone.current.identifier).foregroundStyle(.secondary)
                                .font(.caption)
                        }
                    }
                }.padding(.horizontal, 20).padding(.vertical, 12)
            } else if let issue = draft.issue {
                Retry(error: issue) { await draft.prepare(session.api) }.frame(
                    maxWidth: .infinity, maxHeight: .infinity)
            } else {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            if draft.ready, let issue = draft.issue {
                HStack {
                    Image(systemName: "exclamationmark.triangle")
                    Text(issue).textSelection(.enabled)
                    Spacer()
                    Button("Schliessen", systemImage: "xmark") { draft.issue = nil }.labelStyle(.iconOnly)
                }.padding(12).foregroundStyle(.red).background(.red.opacity(0.06))
            }
        }.frame(minWidth: 690, idealWidth: 840, minHeight: 490, idealHeight: 690)
            .disabled(draft.busy).interactiveDismissDisabled()
            .formStyle(.grouped)
            .environment(\.timeZone, session.member?.editorialZone ?? .current)
            .task { await draft.prepare(session.api) }
            .alert(item: $action) { choice in
                let text: String
                if choice == .close {
                    text = "Ungesicherte Änderungen gehen verloren."
                } else if choice == .unschedule {
                    text = "Der Beitrag erscheint nicht mehr zum geplanten Termin."
                } else {
                    let visibility =
                        draft.sale.open
                        ? "Der Beitrag ist öffentlich." : "Der Beitrag unterliegt den gewählten Zugangsregeln."
                    let email =
                        draft.email && draft.sale.email && !draft.published ? " Eine E-Mail wird versendet." : ""
                    let time =
                        choice == .schedule
                        ? " " + EditorialMonth.stamp(draft.date, zone: session.member?.editorialZone ?? .current) : ""
                    text = visibility + email + time
                }
                return Alert(
                    title: Text(LocalizedStringKey(choice.name)), message: Text(text),
                    primaryButton:
                        choice == .close
                        ? .destructive(Text("Verwerfen")) { dismiss() }
                        : .default(Text("Bestätigen")) { save(choice != .unschedule) },
                    secondaryButton: .cancel(Text("Abbrechen")))
            }
            .alert(
                "Gespeichert",
                isPresented: Binding(get: { !savedMessage.isEmpty }, set: { if !$0 { savedMessage = "" } })
            ) {
                Button("Fertig") { dismiss() }
            } message: {
                Text(savedMessage)
            }
    }
    private var pages: some View {
        Picker("Bereich", selection: $page) {
            Text("Inhalt").tag("write")
            Text("Medien").tag("files")
            Text("Zugang & Preis").tag("sales")
            Text("Details").tag("settings")
            Text("Vorschau").tag("preview")
        }.pickerStyle(.segmented).labelsHidden().fixedSize()
    }
    private func save(_ publish: Bool) {
        guard !draft.busy else { return }
        draft.issue = nil
        Task {
            do {
                try await draft.commit(api: session.api, publish: publish)
                changed()
                if publish && !draft.schedule && draft.scheduled {
                    savedMessage = "Der Beitrag erscheint nach der Videoverarbeitung."
                } else {
                    dismiss()
                }
            } catch { draft.issue = error.localizedDescription }
        }
    }
}

private struct PostWriting: View {
    @Bindable var draft: Publication
    @State private var editing: WritingBlock?
    @State private var removing: WritingBlock?
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if draft.blocks.isEmpty {
                    Button {
                        editing = WritingBlock()
                    } label: {
                        Label("Ersten Abschnitt schreiben", systemImage: "text.cursor")
                            .font(.title3).frame(maxWidth: .infinity, minHeight: 100)
                            .background(.quaternary.opacity(0.35), in: .rect(cornerRadius: 12))
                    }.buttonStyle(.plain)
                }
                ForEach(Array(draft.blocks.enumerated()), id: \.element.id) { index, block in
                    VStack(alignment: .leading, spacing: 10) {
                        HStack {
                            if !draft.sale.open {
                                Button(
                                    block.locked ? "Geschützt" : "Frei sichtbar",
                                    systemImage: block.locked ? "lock.fill" : "eye"
                                ) {
                                    draft.blocks[index].locked.toggle()
                                }.foregroundStyle(block.locked ? Color.ovateo : Color.secondary)
                            }
                            Spacer()
                            Button("Nach oben", systemImage: "arrow.up") { draft.blocks.swapAt(index, index - 1) }
                                .disabled(index == 0)
                            Button("Nach unten", systemImage: "arrow.down") { draft.blocks.swapAt(index, index + 1) }
                                .disabled(index + 1 == draft.blocks.count)
                            Button("Bearbeiten", systemImage: "pencil") { editing = block }
                            Button("Entfernen", systemImage: "trash", role: .destructive) { removing = block }
                        }.buttonStyle(.borderless).labelStyle(.iconOnly)
                        StyledBlock(kind: block.kind, content: block.content)
                            .frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle()).onTapGesture(
                                count: 2
                            ) { editing = block }
                    }.padding(14).background(.background, in: .rect(cornerRadius: 10))
                }
                HStack {
                    if !draft.blocks.isEmpty {
                        Button("Abschnitt hinzufügen", systemImage: "plus") { editing = WritingBlock() }
                    }
                    if draft.poll == nil {
                        Button("Umfrage", systemImage: "chart.bar") { draft.poll = PublicationPoll() }
                    }
                    Spacer()
                    if !draft.sale.open {
                        Label("Offenes Auge = frei sichtbar", systemImage: "eye").foregroundStyle(.secondary).font(
                            .caption)
                    }
                }
                TextField("Link zum Beitrag (optional)", text: $draft.link).textFieldStyle(.roundedBorder)
                if let poll = Binding($draft.poll) { PollFields(poll: poll) { draft.poll = nil } }
            }.padding(20)
        }.background(.quaternary.opacity(0.25))
            .sheet(item: $editing) { block in
                BlockWriter(block, restricted: !draft.sale.open) { value in
                    if let index = draft.blocks.firstIndex(where: { $0.id == value.id }) {
                        draft.blocks[index] = value
                    } else {
                        draft.blocks.append(value)
                    }
                }
            }
            .alert(item: $removing) { value in
                Alert(
                    title: Text("Abschnitt entfernen?"),
                    primaryButton: .destructive(Text("Entfernen")) {
                        draft.blocks.removeAll { $0.id == value.id }
                    }, secondaryButton: .cancel(Text("Abbrechen")))
            }
    }
}

private struct PollFields: View {
    @Binding var poll: PublicationPoll
    let remove: () -> Void
    var body: some View {
        GroupBox {
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Text("Umfrage").font(.headline)
                    Spacer()
                    Button("Umfrage entfernen", role: .destructive, action: remove).disabled(poll.voted)
                }
                Group {
                    TextField("Frage", text: $poll.question)
                    ForEach(poll.choices.indices, id: \.self) { index in
                        HStack {
                            TextField(
                                "Antwort",
                                text: Binding(
                                    get: { poll.choices.indices.contains(index) ? poll.choices[index] : "" },
                                    set: { if poll.choices.indices.contains(index) { poll.choices[index] = $0 } }))
                            if poll.voted && poll.votes.indices.contains(index) {
                                Text(String(poll.votes[index])).monospacedDigit()
                            }
                            Button("Entfernen", systemImage: "minus.circle") { poll.choices.remove(at: index) }
                                .labelStyle(.iconOnly).disabled(poll.choices.count <= 2)
                        }
                    }
                    HStack {
                        Button("Weitere Antwort", systemImage: "plus") { poll.choices.append("") }.disabled(
                            poll.choices.count >= 10)
                        Toggle("Mehrfachauswahl", isOn: $poll.multiple)
                    }
                }.disabled(poll.voted)
                if poll.voted {
                    Text("Die Antworten sind nach der ersten Stimme festgelegt.").foregroundStyle(.secondary)
                }
                HStack {
                    Toggle(
                        "Abstimmung beenden am",
                        isOn: Binding(
                            get: { poll.closes != nil },
                            set: { poll.closes = $0 ? Date.now.addingTimeInterval(86400) : nil }))
                    if let date = Binding($poll.closes) { DatePicker("Frist", selection: date).labelsHidden() }
                }
            }.padding(10).textFieldStyle(.roundedBorder)
        }
    }
}

private struct PostFiles: View {
    @Bindable var draft: Publication
    @Environment(Session.self) private var session
    @State private var details: PublicationFile?
    var body: some View {
        Form {
            Section {
                Button("Dateien hinzufügen …", systemImage: "plus") { choose() }.disabled(draft.files.count >= 30)
                Text("Bilder, Video, Audio und Downloads · bis zu 30 Dateien").foregroundStyle(.secondary)
            }
            ForEach($draft.files) { $file in
                Section {
                    HStack {
                        Text(file.name).lineLimit(1).truncationMode(.middle)
                        Spacer()
                        if let index = draft.files.firstIndex(where: { $0.id == file.id }) {
                            Button("Nach oben", systemImage: "arrow.up") { draft.files.swapAt(index, index - 1) }
                                .disabled(index == 0)
                            Button("Nach unten", systemImage: "arrow.down") { draft.files.swapAt(index, index + 1) }
                                .disabled(index + 1 == draft.files.count)
                            Button("Entfernen", systemImage: "minus.circle", role: .destructive) {
                                draft.files.remove(at: index)
                            }
                        }
                    }.labelStyle(.iconOnly)
                    if file.kind == "image" {
                        StudioPreview(path: "/v1/images/" + file.id.segment + "/display").frame(maxHeight: 160)
                    } else {
                        TextField("Anzeigetitel", text: $file.title)
                    }
                    if !draft.sale.open {
                        Toggle("Datei schützen", isOn: $file.locked)
                        if file.kind == "file" { Toggle("Dateidetails anzeigen", isOn: $file.details) }
                    }
                    if ["video", "audio"].contains(file.kind) {
                        if let cover = file.cover {
                            StudioPreview(path: "/v1/images/" + cover.segment + "/display").frame(maxHeight: 110)
                            Button("Cover entfernen") { file.cover = nil }
                        }
                        Button("Cover auswählen …") { choose(cover: file.id) }
                    }
                    Button("Mediendetails bearbeiten …") { details = file }
                }
            }
        }.sheet(item: $details) { item in
            NavigationStack { MediaDesk(mediaID: item.id).toolbar { Button("Fertig") { details = nil } } }
                .frame(minWidth: 620, minHeight: 480)
        }
    }
    private func choose(cover: String? = nil) {
        let dialog = NSOpenPanel()
        dialog.canChooseDirectories = false
        dialog.allowsMultipleSelection = cover == nil
        if cover != nil { dialog.allowedContentTypes = [.image] }
        guard dialog.runModal() == .OK else { return }
        let urls = dialog.urls
        guard cover != nil || urls.count + draft.files.count <= 30 else {
            draft.issue = "Höchstens 30 Dateien pro Beitrag."
            return
        }
        draft.busy = true
        draft.issue = nil
        Task {
            defer { draft.busy = false }
            for url in urls {
                do { try await draft.add(url, api: session.api, asCoverFor: cover) } catch {
                    draft.issue = url.lastPathComponent + " · " + error.localizedDescription
                    return
                }
            }
        }
    }
}

private struct PostDelivery: View {
    @Bindable var draft: Publication
    var body: some View {
        Form {
            Section("Veröffentlichung") {
                Toggle("Kommentare erlauben", isOn: $draft.comments)
                if !draft.published { Toggle("Als E-Mail versenden", isOn: $draft.email).disabled(!draft.sale.email) }
                TextField("Schlagwörter", text: $draft.tags, prompt: Text("Mit Komma trennen"))
            }
            Section("Sammlungen") {
                if draft.groups.isEmpty { Text("Keine Sammlungen verfügbar").foregroundStyle(.secondary) }
                ForEach(draft.groups, id: \.id) { row in
                    Toggle(
                        row.name,
                        isOn: Binding(
                            get: { draft.collections.contains(row.id) },
                            set: { include in
                                if include {
                                    draft.collections.insert(row.id)
                                } else {
                                    draft.collections.remove(row.id)
                                }
                            }))
                }
            }
            if let preview = draft.preview { Section("Geschützte Vorschau") { StudioControl(field: preview) } }
        }
    }
}
