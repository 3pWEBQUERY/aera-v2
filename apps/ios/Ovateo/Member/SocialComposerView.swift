#if os(iOS)
  import SwiftUI
  import PhotosUI
  import UniformTypeIdentifiers

  struct SocialComposerView: View {
    var onPublished: () -> Void = {}
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var store = SocialComposerStore()
    @State private var tiers = MemberResource()
    @State private var photos: [PhotosPickerItem] = []
    @State private var filePicker = false
    @State private var importTask: Task<Void, Never>?
    @State private var review = false
    @State private var confirmDiscard = false
    @State private var drafts = false
    private let tierPath = "/tiers?limit=100"

    var body: some View {
      @Bindable var state = store
      Form {
        if store.finished {
          published
        } else {
          if store.draftID == nil && !store.changed {
            Button("Gespeicherten Entwurf öffnen", systemImage: "doc.on.doc") { drafts = true }
          }
          Section("Beitrag") {
            TextField("Titel", text: $state.draft.title, axis: .vertical).font(.headline)
              .accessibilityIdentifier("social-post-title")
            TextField("Was möchtest du teilen?", text: $state.draft.text, axis: .vertical)
              .lineLimit(5...18).accessibilityIdentifier("social-post-text")
            TextField("Schlagwörter mit Komma trennen", text: $state.draft.tags, axis: .vertical)
              .textInputAutocapitalization(.never)
          }
          media
          ComposerPollForm(draft: $state.draft)
          audience
          publishing
        }
      }
      .scrollDismissesKeyboard(.interactively)
      .task(id: store.draft.audience) {
        if store.draft.audience == .members && tiers.value == nil {
          await tiers.fetch(tierPath, session.api)
        }
      }
      .disabled(store.busy != nil)
      .safeAreaInset(edge: .bottom, spacing: 0) { controls }
      .navigationTitle(store.draftID == nil ? "Neuer Beitrag" : "Beitrag")
      .navigationBarTitleDisplayMode(.inline)
      .navigationBarBackButtonHidden(store.busy != nil || (store.changed && !store.finished))
      .toolbar {
        if store.changed && !store.finished && store.busy == nil {
          ToolbarItem(placement: .cancellationAction) {
            Button("Schliessen") { confirmDiscard = true }
          }
        }
        if !store.finished && store.busy == nil {
          ToolbarItem(placement: .primaryAction) {
            Button("Entwurf sichern") { save(false) }
              .accessibilityIdentifier("social-save-draft")
          }
        }
      }
      .interactiveDismissDisabled(store.changed || store.busy != nil)
      .problem($state.error)
      .sheet(isPresented: $drafts) {
        ComposerDrafts { record in
          try store.resume(record)
          drafts = false
        }
      }
      .confirmationDialog(
        "Änderungen verwerfen?", isPresented: $confirmDiscard, titleVisibility: .visible
      ) {
        Button("Verwerfen", role: .destructive) { dismiss() }
        Button("Weiter bearbeiten", role: .cancel) {}
      }
      .confirmationDialog(
        store.draft.planned == nil ? "Beitrag jetzt veröffentlichen?" : "Beitrag einplanen?",
        isPresented: $review, titleVisibility: .visible
      ) {
        Button(store.draft.planned == nil ? "Veröffentlichen" : "Einplanen") { save(true) }
        Button("Abbrechen", role: .cancel) {}
      } message: {
        Text(
          store.draft.audience.rawValue + (store.draft.email ? " · Mit E-Mail-Versand" : "")
            + (store.draft.pin ? " · Ersetzt den bisherigen angehefteten Beitrag" : ""))
      }
      .onChange(of: photos) { _, items in
        if !items.isEmpty { importPhotos(items) }
      }
      .fileImporter(isPresented: $filePicker, allowedContentTypes: [.audio, .movie]) { result in
        guard case .success(let file) = result else {
          if case .failure(let problem) = result { store.error = problem.localizedDescription }
          return
        }
        importTask = Task {
          defer { importTask = nil }
          await store.perform("Datei wird hochgeladen …") {
            let upload = try await session.api.uploadSocialFile(file)
            try Task.checkCancellation()
            store.draft.media.append(upload)
          }
        }
      }
    }

    private var controls: some View {
      VStack(spacing: 8) {
        if let busy = store.busy {
          ProgressView(busy).frame(maxWidth: .infinity)
          if let importTask {
            Button("Upload abbrechen", role: .cancel) { importTask.cancel() }
          }
        } else if !store.finished {
          if let notice = store.notice, !store.changed {
            Label(notice, systemImage: "checkmark.circle").font(.footnote)
          }
          Button {
            do {
              _ = try store.draft.fields(publishing: true)
              review = true
            } catch { store.error = error.localizedDescription }
          } label: {
            Label(
              store.draft.planned == nil ? "Veröffentlichen" : "Veröffentlichung planen",
              systemImage: "paperplane.fill"
            ).frame(maxWidth: .infinity, minHeight: 32)
          }
          .buttonStyle(.borderedProminent)
          .accessibilityIdentifier("social-publish-post")
        }
      }
      .padding(store.finished && store.busy == nil ? 0 : 12)
      .background(.bar)
    }

    @ViewBuilder private var published: some View {
      Section {
        Label(store.notice ?? "Beitrag gespeichert", systemImage: "checkmark.circle.fill")
          .font(.headline).foregroundStyle(.primary)
        if store.pinRetry {
          Button("Erneut anheften") {
            Task {
              await store.perform("Beitrag wird angeheftet …") {
                await store.pin(session.api)
                if !store.pinRetry { onPublished() }
              }
            }
          }
        }
        Button("Fertig") { dismiss() }
      }
    }

    private var media: some View {
      @Bindable var state = store
      return Section {
        ForEach($state.draft.media) { $item in
          VStack(alignment: .leading, spacing: 8) {
            HStack {
              if item.kind == "image" {
                Picture(photo: Photo(url: "/v1/images/\(item.id)/thumbnail", alt: item.alt))
                  .frame(width: 64, height: 64).clipShape(RoundedRectangle(cornerRadius: 10))
              } else {
                Image(systemName: item.kind == "video" ? "film" : "waveform").font(.title2)
              }
              Text(item.name).lineLimit(2)
              Spacer()
              Button("Entfernen", systemImage: "trash", role: .destructive) {
                let id = item.id
                store.draft.media.removeAll { $0.id == id }
              }.buttonStyle(.borderless).labelStyle(.iconOnly)
            }
            if item.kind == "image" {
              if !item.decorative {
                TextField("Alternativtext", text: $item.alt, axis: .vertical)
              }
              Toggle("Rein dekorativ", isOn: $item.decorative).font(.subheadline)
            }
          }
        }
        if store.draft.media.count < 30 {
          PhotosPicker(
            selection: $photos, maxSelectionCount: 30 - store.draft.media.count,
            selectionBehavior: .ordered, matching: .images
          ) {
            Label("Fotos auswählen", systemImage: "photo.on.rectangle")
          }
          Button("Video oder Audio aus Dateien", systemImage: "folder") { filePicker = true }
        }
      } header: {
        Text("Medien")
      } footer: {
        Text(
          "Ausgewählte Dateien werden sofort hochgeladen und geprüft. Videos dürfen bis zu 500 MB, Audiodateien bis zu 200 MB gross sein."
        )
      }
    }

    private var audience: some View {
      @Bindable var state = store
      return Section("Wer darf den Beitrag öffnen?") {
        Picker("Zugang", selection: $state.draft.audience) {
          ForEach(SocialComposition.Audience.allCases, id: \.self) { value in
            Text(value.rawValue).tag(value)
          }
        }
        if store.draft.audience == .members {
          Group {
            ForEach(tiers.rows, id: \.id) { tier in
              Toggle(
                tier.name,
                isOn: Binding(
                  get: { store.draft.tiers.contains(tier.id) },
                  set: { on in
                    if on {
                      store.draft.tiers.insert(tier.id)
                    } else {
                      store.draft.tiers.remove(tier.id)
                    }
                  }))
            }
            if tiers.loading {
              ProgressView()
            } else if let problem = tiers.problem {
              Retry(error: problem) { await tiers.fetch(tierPath, session.api) }
            } else if tiers.cursor != nil {
              Button("Weitere Stufen laden") {
                Task { await tiers.fetch(tierPath, session.api, more: true) }
              }
            } else if tiers.rows.isEmpty {
              Text("Richte im Studio eine Mitgliedsstufe ein.")
            }
          }
        }
        if store.draft.audience != .everyone {
          Picker("Ohne Zugang", selection: $state.draft.preview) {
            ForEach(SocialComposition.Preview.allCases, id: \.self) { value in
              Text(value.label).tag(value)
            }
          }
        }
      }
    }

    private var publishing: some View {
      @Bindable var state = store
      return Section {
        Toggle("Kommentare erlauben", isOn: $state.draft.comments)
        Toggle("Auch per E-Mail versenden", isOn: $state.draft.email)
        Toggle(
          "Später veröffentlichen",
          isOn: Binding(
            get: { store.draft.planned != nil },
            set: { on in
              store.draft.planned = on ? Date().addingTimeInterval(3600) : nil
              if on { store.draft.pin = false }
            }))
        if store.draft.planned != nil {
          DatePicker(
            "Zeitpunkt",
            selection: Binding(
              get: { store.draft.planned ?? Date() }, set: { store.draft.planned = $0 }),
            in: Date()...)
        } else {
          Toggle("Im Profil anheften", isOn: $state.draft.pin)
        }
      } header: {
        Text("Veröffentlichung")
      } footer: {
        Text(
          "Zeitpunkt und Anheften gelten erst beim Veröffentlichen. Für gesponserte Beiträge nutze die Werbekennzeichnung im Webstudio."
        )
      }
    }

    private func save(_ publish: Bool) {
      Task {
        await store.perform(
          publish ? "Veröffentlichung wird vorbereitet …" : "Entwurf wird gesichert …"
        ) {
          try await store.save(session.api, publish: publish)
          if store.finished { onPublished() }
        }
      }
    }

    private func importPhotos(_ items: [PhotosPickerItem]) {
      importTask = Task {
        defer { importTask = nil }
        await store.perform("Bilder werden hochgeladen und geprüft …") {
          defer { photos.removeAll() }
          for item in items {
            try Task.checkCancellation()
            guard let bytes = try await item.loadTransferable(type: Data.self),
              let image = UIImage(data: bytes)
            else {
              throw CompositionError("Ein Foto konnte nicht geöffnet werden.")
            }
            try Task.checkCancellation()
            let id = try await session.api.uploadPhoto(image, forPost: true)
            try Task.checkCancellation()
            store.draft.media.append(
              .init(id: id, kind: "image", name: "Foto \(store.draft.media.count+1)"))
          }
        }
      }
    }
  }

  private struct ComposerPollForm: View {
    @Binding var draft: SocialComposition
    var body: some View {
      Section {
        Toggle("Umfrage hinzufügen", isOn: $draft.poll)
        if draft.poll {
          TextField("Frage", text: $draft.question, axis: .vertical)
          ForEach(draft.choices.indices, id: \.self) { i in
            HStack {
              TextField(
                "Antwort \(i + 1)",
                text: Binding(
                  get: { draft.choices.indices.contains(i) ? draft.choices[i] : "" },
                  set: { if draft.choices.indices.contains(i) { draft.choices[i] = $0 } }))
              if draft.choices.count > 2 {
                Button("Antwort entfernen", systemImage: "minus.circle") {
                  draft.choices.remove(at: i)
                }.labelStyle(.iconOnly).buttonStyle(.borderless)
              }
            }
          }
          if draft.choices.count < 10 {
            Button("Antwort hinzufügen", systemImage: "plus") { draft.choices.append("") }
          }
          Toggle("Mehrfachauswahl", isOn: $draft.multiple)
          Toggle(
            "Endzeit festlegen",
            isOn: Binding(
              get: { draft.closes != nil },
              set: { on in
                draft.closes = on ? Date().addingTimeInterval(86400) : nil
              }))
          if draft.closes != nil {
            DatePicker(
              "Ende der Umfrage",
              selection: Binding(get: { draft.closes ?? Date() }, set: { draft.closes = $0 }),
              in: Date()...)
          }
        }
      }
    }
  }

  private struct ComposerDrafts: View {
    let select: (Record) throws -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var problem: String?
    var body: some View {
      NavigationStack {
        MemberList("/posts?status=draft&limit=25") { _, rows, _ in
          Records(rows, empty: "Keine Entwürfe") { row in
            Button {
              do { try select(row) } catch { problem = error.localizedDescription }
            } label: {
              MemberRow(
                title: row["title"].string.nonempty ?? "Ohne Titel",
                subtitle: row["updated_at"].date, icon: "doc.text")
            }
          }
        }
        .navigationTitle("Entwürfe")
        .problem($problem)
        .toolbar {
          ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { dismiss() } }
        }
      }
    }
  }
#endif
