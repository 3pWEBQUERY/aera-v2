#if os(iOS)
  import SwiftUI
  import PhotosUI

  struct SocialEditorView: View {
    private var words: SocialEditorWords { SocialEditorWords(session.member?.locale) }
    var onPublished: () -> Void = {}
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var editor = SocialEditorStore()
    @State private var confirm: Action?
    @State private var preview = false
    @State private var template = ""
    @State private var templatePrompt = false
    private enum Action: Identifiable {
      case exit, publish, classic, reload, reset, removeProfile, discard
      case restore(Record)
      case remove(Record)
      var id: String { label }
      var label: String {
        switch self {
        case .exit: "Ohne Speichern schliessen"
        case .publish: "Website veröffentlichen"
        case .classic: "Klassische Seite aktivieren"
        case .reload: "Aktuellen Stand laden"
        case .reset: "Lokale Änderungen verwerfen"
        case .removeProfile: "Klassischen Titelbereich verwenden"
        case .discard: "Gespeicherten Entwurf löschen"
        case .restore: "In den Entwurf übernehmen"
        case .remove: "Vorlage entfernen"
        }
      }
      var explanation: String {
        switch self {
        case .publish:
          "Die gesamte Website einschliesslich aller Änderungen aus dem Entwurf wird sichtbar. Die bisherige Version bleibt wiederherstellbar."
        case .classic:
          "Die klassische Seite ersetzt die öffentliche Website sofort. Ein gespeicherter Entwurf bleibt erhalten."
        case .removeProfile:
          "Das Social-Profil wird aus dem Entwurf entfernt. Zuvor ausgeblendete Beitragslisten werden wieder eingeblendet."
        case .discard: "Der gespeicherte Entwurf und lokale Änderungen gehen verloren."
        case .restore:
          "Der ausgewählte Stand ersetzt die lokalen Änderungen. Die öffentliche Website bleibt unverändert."
        case .remove(let record): "Die gespeicherte Vorlage «\(record.name)» wird gelöscht."
        case .exit, .reload, .reset:
          "Lokale Änderungen gehen verloren. Die veröffentlichte Seite und der gespeicherte Entwurf bleiben bestehen."
        }
      }
      var role: ButtonRole? {
        switch self {
        case .publish, .restore, .removeProfile: nil
        default: .destructive
        }
      }
    }

    var body: some View {
      @Bindable var editor = editor
      Form {
        if editor.loaded {
          if let note = editor.notice {
            Label(note, systemImage: "checkmark.circle.fill").foregroundStyle(.secondary).font(
              .subheadline)
          }
          if editor.document.position == nil {
            SocialEditorWizard(editor: editor)
          } else {
            Section {
              SocialEditorSample(
                document: editor.document, targets: editor.targets, creator: editor.creator
              )
              .listRowInsets(EdgeInsets())
              Button {
                preview = true
              } label: {
                Label(words["Vorschau nach Zielgruppe"], systemImage: "eye")
              }
              .accessibilityIdentifier("social.editor.preview")
            } header: {
              Text(words["Vorschau im Entwurf"])
            }
            Section(words["Profil gestalten"]) {
              NavigationLink {
                SocialEditorIdentity(editor: editor)
              } label: {
                Label(words["Bilder, Name und Links"], systemImage: "person.crop.square")
              }
              NavigationLink {
                SocialEditorDesign(editor: editor)
              } label: {
                Label(words["Farben und Layout"], systemImage: "paintpalette")
              }
              NavigationLink {
                SocialEditorTabs(editor: editor)
              } label: {
                Label(words["Reiter und Sichtbarkeit"], systemImage: "rectangle.3.group")
              }
              NavigationLink {
                SocialEditorHighlights(editor: editor)
              } label: {
                Label(words["Highlights und Club"], systemImage: "star")
              }
              NavigationLink {
                SocialEditorCrops(editor: editor)
              } label: {
                Label(words["Bildausschnitte"], systemImage: "crop")
              }
            }
            DisclosureGroup(words["Vorlage wechseln"]) {
              SocialEditorWizard(editor: editor, switching: true)
            }
            Button(words["Klassischen Titelbereich verwenden"]) { confirm = .removeProfile }
          }
          if editor.canUndo {
            Button("Letzte Übernahme rückgängig machen", systemImage: "arrow.uturn.backward") {
              editor.undo()
            }
          }
          if let issue = editor.document.publishingIssue(targets: editor.targets) {
            Label(issue, systemImage: "exclamationmark.triangle").foregroundStyle(.secondary).font(
              .footnote)
          }
          versions
        } else if !editor.busy {
          ContentUnavailableView(
            "Website nicht geladen", systemImage: "rectangle.and.pencil",
            description: Text("Prüfe die Verbindung und deinen Creator-Zugang."))
          Button("Erneut laden") { Task { await editor.load(session.api) } }
        }
      }
      .scrollDismissesKeyboard(.interactively)
      .navigationTitle(words["Social-Profil"])
      .navigationBarTitleDisplayMode(.inline)
      .navigationBarBackButtonHidden(editor.dirty || editor.busy)
      .interactiveDismissDisabled(editor.dirty || editor.busy)
      .toolbar {
        if editor.dirty {
          ToolbarItem(placement: .topBarLeading) {
            Button(words["Zurück"], systemImage: "chevron.backward") { confirm = .exit }.disabled(
              editor.busy)
          }
        }
        ToolbarItem(placement: .topBarTrailing) {
          Menu {
            Button("Neu laden", systemImage: "arrow.clockwise") { confirm = .reload }
            if editor.dirty {
              Button(
                "Änderungen verwerfen", systemImage: "arrow.uturn.backward", role: .destructive
              ) { confirm = .reset }
            }
            if editor.hasDraft {
              Button("Entwurf löschen", systemImage: "trash", role: .destructive) {
                confirm = .discard
              }
            }
          } label: {
            Label("Website-Optionen", systemImage: "ellipsis.circle")
          }
          .disabled(editor.busy)
        }
      }
      .safeAreaInset(edge: .bottom) {
        if editor.loaded && (editor.dirty || editor.hasDraft || editor.document.position != nil) {
          actions
        }
      }
      .disabled(editor.busy)
      .overlay {
        if editor.busy {
          ProgressView("Website …").padding().background(
            .regularMaterial, in: .rect(cornerRadius: 16))
        }
      }
      .alert(
        "Website",
        isPresented: Binding(get: { editor.issue != nil }, set: { if !$0 { editor.issue = nil } })
      ) {
        Button("OK", role: .cancel) {}
      } message: {
        Text(editor.issue ?? "")
      }
      .alert("Eigene Vorlage", isPresented: $templatePrompt) {
        TextField(words["Name"], text: $template)
        Button(words["Sichern"]) {
          Task {
            await editor.patch(
              "template", name: template.trimmingCharacters(in: .whitespacesAndNewlines))
          }
        }
        .disabled(
          template.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            || template.utf16.count > 64)
        Button(words["Abbrechen"], role: .cancel) {}
      }
      .alert(item: $confirm) { action in
        let label = Text(words[action.label])
        let button: Alert.Button =
          action.role == .destructive
          ? .destructive(label) { perform(action) } : .default(label) { perform(action) }
        return Alert(
          title: Text(words[action.label] + "?"), message: Text(words[action.explanation]),
          primaryButton: button,
          secondaryButton: .cancel())
      }
      .sheet(isPresented: $preview) {
        SocialEditorPreview(
          document: editor.document, creator: editor.creator, targets: editor.targets)
      }
      .task { if !editor.loaded { await editor.load(session.api) } }
    }

    private func perform(_ action: Action) {
      switch action {
      case .exit:
        editor.cancel()
        dismiss()
      case .reload: Task { await editor.load(session.api) }
      case .reset: editor.reset()
      case .discard: Task { await editor.discard() }
      case .publish, .classic:
        let classic: Bool
        if case .classic = action { classic = true } else { classic = false }
        Task { await editor.publish(classic: classic, onPublished: onPublished) }
      case .removeProfile:
        var changed = editor.document
        changed.restoreHero()
        editor.replace(changed)
      case .restore(let item): editor.replace(.init(site: item["site"].object))
      case .remove(let item): Task { await editor.patch("remove", id: item.id) }
      }
    }

    private var actions: some View {
      VStack(spacing: 8) {
        if let message = editor.notice {
          Text(message).font(.footnote).accessibilityAddTraits(.updatesFrequently)
        }
        HStack {
          Button(words["Entwurf sichern"]) { Task { await editor.patch("save") } }
            .disabled(!editor.dirty || editor.document.validation != nil)
            .buttonStyle(.bordered)
            .accessibilityIdentifier("social.editor.save")
          Button(words["Veröffentlichen"]) { confirm = .publish }
            .disabled(
              (!editor.hasDraft && !editor.dirty)
                || editor.document.publishingIssue(targets: editor.targets) != nil
            )
            .buttonStyle(.borderedProminent)
            .accessibilityIdentifier("social.editor.publish")
        }
        .frame(maxWidth: .infinity)
        .controlSize(.large)
      }
      .padding(.vertical, 10).padding(.horizontal, 8).background(.bar)
    }
    private var versions: some View {
      Section(words["Vorlagen und Verlauf"]) {
        Button(words["Eigene Vorlage sichern"], systemImage: "square.and.arrow.down") {
          template = ""
          templatePrompt = true
        }
        .disabled(editor.templates.count >= 16 || editor.document.validation != nil)
        if !editor.templates.isEmpty {
          DisclosureGroup(words["Meine Vorlagen"]) {
            ForEach(editor.templates, id: \.id) { entry in
              HStack {
                Button(entry.name) { confirm = .restore(entry) }
                Spacer()
                Button(words["Löschen"], systemImage: "trash", role: .destructive) {
                  confirm = .remove(entry)
                }.labelStyle(.iconOnly)
              }.buttonStyle(.borderless)
            }
          }
        }
        if !editor.history.isEmpty {
          DisclosureGroup(words["Frühere Versionen"]) {
            ForEach(editor.history.indices, id: \.self) { i in
              let entry = editor.history[i]
              if entry["site"].exists {
                Button {
                  confirm = .restore(entry)
                } label: {
                  VStack(alignment: .leading) {
                    Text(entry["site"]["brand"].string)
                    Text(entry["date"].date).font(.footnote).foregroundStyle(.secondary)
                  }
                }
              } else {
                Text("Klassische Seite · " + entry["date"].date).font(.footnote).foregroundStyle(
                  .secondary)
              }
            }
          }
        }
        if editor.hasLive {
          Button(words["Klassische Seite aktivieren"]) { confirm = .classic }.disabled(editor.dirty)
        }
      }
    }
  }

  struct SocialEditorWizard: View {
    @Environment(Session.self) private var session
    private var words: SocialEditorWords { SocialEditorWords(session.member?.locale) }
    @Bindable var editor: SocialEditorStore
    var switching = false
    typealias Document = SocialEditorDocument
    var body: some View {
      Group {
        if !switching {
          SocialEditorSample(
            document: editor.sample, targets: editor.targets, creator: editor.creator
          )
          .listRowInsets(EdgeInsets())
        }
        ForEach(Document.variants, id: \.self) { key in
          Button {
            editor.choice.variant = key
          } label: {
            HStack(spacing: 14) {
              Image(systemName: Document.symbol(key)).frame(width: 40, height: 44)
                .foregroundStyle(Color.socialHex(Record(Document.palette(key))["color"].string))
                .background(
                  Color.socialHex(Record(Document.palette(key))["bg"].string),
                  in: .rect(cornerRadius: 10))
              VStack(alignment: .leading, spacing: 3) {
                Text(words.social[key]).font(.headline)
                Text(
                  key == "gallery"
                    ? words["Fotos und Videos im Raster"]
                    : key == "feed"
                      ? words["Beiträge zum Lesen und Anhören"]
                      : words["Austausch auf der Pinnwand"]
                )
                .font(.footnote).foregroundStyle(.secondary)
              }
              Spacer()
              if editor.choice.variant == key {
                Image(systemName: "checkmark.circle.fill").foregroundStyle(Color.ovateo)
              }
            }
          }
          .buttonStyle(.borderless)
          .accessibilityIdentifier("social.editor." + key)
          .accessibilityAddTraits(editor.choice.variant == key ? .isSelected : [])
        }
        if !switching {
          Picker(words["Platzierung"], selection: $editor.choice.subpage) {
            Text(words["Startseite"]).tag(false)
            Text(words["Neue Unterseite"]).tag(true)
          }
          if editor.choice.subpage {
            TextField(words["Seitenname"], text: $editor.choice.name)
            TextField(words["Webadresse"], text: $editor.choice.slug).textInputAutocapitalization(
              .never
            )
            .autocorrectionDisabled()
            Text(words["Die Startseite bleibt erhalten. Die neue Unterseite erscheint im Menü."])
              .font(
                .footnote)
          } else if !editor.document.redundant.isEmpty {
            Toggle(words["Doppelte Beitragslisten ausblenden"], isOn: $editor.choice.hide)
          }
        }
        Toggle(words["Bisheriges Design behalten"], isOn: $editor.choice.keep)
        if !editor.choice.keep {
          Text(words["Die neuen Farben und Schriften gelten für alle Seiten deiner Website."]).font(
            .footnote
          ).foregroundStyle(.secondary)
        }
        if let issue = editor.sample.validation {
          Text(issue).font(.footnote).foregroundStyle(.red)
        }
        Button(words["In Entwurf übernehmen"]) { editor.apply() }
          .buttonStyle(.borderedProminent)
          .disabled(editor.sample.validation != nil)
          .accessibilityIdentifier("social.editor.apply")
      }
    }
  }
#endif
