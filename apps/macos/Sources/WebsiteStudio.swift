import SwiftUI
import UniformTypeIdentifiers

struct WebsiteStudio: View {
  @Environment(WebsiteModel.self) private var shared: WebsiteModel?
  @State private var local = WebsiteModel()
  var body: some View { WebsiteWorkspace(model: shared ?? local) }
}

struct WebsiteWorkspace: View {
  @Bindable var model: WebsiteModel
  @Environment(Session.self) private var session
  @State private var panel: Panel = .structure
  @State private var blockID = ""
  @State private var inspecting = true
  @State private var small = false
  @State private var templates = false
  @State private var preview = false
  @State private var name = ""
  @State private var prompt: Prompt?
  @State private var confirmation: Confirm?
  @State private var fragment: String?
  @State private var destination: WebsiteDestination?
  private enum Panel: String, Identifiable, CaseIterable {
    case structure = "Aufbau"
    case design = "Design"
    case links = "Links"
    case content = "Inhalte"
    var id: String { rawValue }
    var icon: String {
      switch self {
      case .structure: "square.stack.3d.up"
      case .design: "paintpalette"
      case .links: "link"
      case .content: "rectangle.grid.2x2"
      }
    }
  }
  private enum Prompt: String, Identifiable {
    case page = "Neue Seite"
    case copy = "Seite duplizieren"
    case template = "Als Vorlage speichern"
    var id: String { rawValue }
  }
  private enum Confirm: Identifiable {
    case publish, classic, discard, reload, removePage
    case removeTemplate(String)
    case empty
    var id: String { title }
    var title: String {
      switch self {
      case .publish: "Website veröffentlichen?"
      case .classic: "Klassisches Profil aktivieren?"
      case .discard: "Entwurf verwerfen?"
      case .reload: "Lokale Änderungen verwerfen und neu laden?"
      case .removePage: "Seite löschen?"
      case .removeTemplate: "Vorlage löschen?"
      case .empty: "Mit einer leeren Seite beginnen?"
      }
    }
  }
  private var current: Record? { model.page["blocks"].array.first { $0.id == blockID } }
  private var profile: CreatorProfile? { try? CreatorProfile.read(model.original, fallback: nil) }
  var body: some View {
    Group {
      if model.ready {
        workspace
      } else if let message = model.problem {
        Retry(error: message) { await model.load(session) }
      } else {
        ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
      }
    }
    .navigationTitle("Website-Editor")
    .task { await model.load(session) }
    .sheet(isPresented: $templates) { templateGallery }
    .sheet(isPresented: $preview) { WebsitePreview(model: model) }
    .sheet(item: $destination) { item in WebsiteDestinationView(item: item, model: model, role: "")
    }
    .sheet(item: $prompt) { value in nameForm(value) }
    .confirmationDialog(
      LocalizedStringKey(confirmation?.title ?? ""),
      isPresented: Binding(get: { confirmation != nil }, set: { if !$0 { confirmation = nil } }),
      titleVisibility: .visible, presenting: confirmation
    ) { value in
      Button(
        LocalizedStringKey(value.id.dropLast().description),
        role: isDestructive(value) ? .destructive : nil
      ) { confirm(value) }
      Button("Abbrechen", role: .cancel) {}
    } message: { value in
      switch value {
      case .publish: Text("Die Website wird mit allen sichtbaren Seiten veröffentlicht.")
      case .classic: Text("Die Website wird durch dein klassisches Profil ersetzt.")
      case .empty: Text("Alle Seiten und Links werden im lokalen Entwurf entfernt.")
      default: Text(model.source.creator.name)
      }
    }
  }
  private func isDestructive(_ action: Confirm) -> Bool {
    if case .publish = action { return false }
    return true
  }
  private func confirm(_ action: Confirm) {
    switch action {
    case .publish: Task { await model.send(.publish, session) }
    case .classic: Task { await model.send(.classic, session) }
    case .discard: Task { await model.send(.discard, session) }
    case .reload: Task { await model.load(session, reload: true) }
    case .removePage: model.removePage()
    case .removeTemplate(let id): Task { await model.send(.remove(id), session) }
    case .empty: apply(model.source.preset("empty", on: model.site))
    }
  }
  private var workspace: some View {
    GeometryReader { geometry in
      let narrow = geometry.size.width < 670
      let width = geometry.size.width
      VStack(spacing: 0) {
        toolbar(width)
        if let error = model.problem {
          HStack(spacing: 10) {
            Image(systemName: "exclamationmark.triangle.fill").foregroundStyle(.orange)
            Text(error).fixedSize(horizontal: false, vertical: true)
            Spacer()
            if model.conflict {
              Button("Neu laden") { confirmation = .reload }
            } else {
              Button("Schliessen", systemImage: "xmark") { model.problem = nil }.labelStyle(
                .iconOnly)
            }
          }.padding(12).background(.orange.opacity(0.09))
        }
        Divider()
        HStack(spacing: 0) {
          if !narrow || !inspecting { canvas }
          if inspecting {
            if !narrow { Divider() }
            inspector.frame(width: narrow ? width : min(388, max(316, width * 0.34)))
          }
        }
      }.disabled(model.busy)
    }.environment(model)
      .onChange(of: model.pageID) { _, _ in blockID = "" }
  }
  private func toolbar(_ width: CGFloat) -> some View {
    HStack(spacing: 8) {
      Menu {
        Picker("Seite", selection: $model.pageID) {
          ForEach(model.pages, id: \.id) { page in Text(page.name).tag(page.id) }
        }
        Divider()
        Button("Neue Seite", systemImage: "plus") { ask(.page) }.disabled(model.pages.count >= 32)
        Button("Vorlagen", systemImage: "square.grid.2x2") { templates = true }
      } label: {
        Label(model.page.name, systemImage: "doc.text").lineLimit(1)
      }
      .frame(minWidth: 88, maxWidth: 186)
      if width > 600 {
        Button("Rückgängig", systemImage: "arrow.uturn.backward") { model.undo() }.disabled(
          !model.canUndo
        ).labelStyle(.iconOnly).help("Rückgängig")
        Button("Wiederholen", systemImage: "arrow.uturn.forward") { model.redo() }.disabled(
          !model.canRedo
        ).labelStyle(.iconOnly).help("Wiederholen")
      }
      Spacer(minLength: 0)
      if model.busy {
        ProgressView().controlSize(.small)
      } else if width > 930 {
        Text(
          LocalizedStringKey(model.notice ?? (model.dirty ? "Nicht gespeichert" : "Gespeichert"))
        ).font(.caption).foregroundStyle(.secondary).lineLimit(1)
      }
      if width > 735 {
        Picker("Ansicht", selection: $small) {
          Image(systemName: "desktopcomputer").accessibilityLabel("Desktop").tag(false)
          Image(systemName: "iphone").accessibilityLabel("Mobil").tag(true)
        }.labelsHidden().pickerStyle(.segmented).fixedSize()
      }
      Button("Vorschau", systemImage: "eye") { preview = true }.labelStyle(.iconOnly).help(
        "Vorschau")
      Toggle(isOn: $inspecting) { Label("Bearbeiten", systemImage: "sidebar.right") }.toggleStyle(
        .button
      ).labelStyle(.iconOnly).help("Bearbeiten")
      Menu {
        Button("Vorlagen", systemImage: "square.grid.2x2") { templates = true }
        Button("Als Vorlage speichern", systemImage: "square.and.arrow.down") { ask(.template) }
          .disabled(model.state["templates"].array.count >= 16 || model.conflict)
        history
        Divider()
        Button("Rückgängig") { model.undo() }.disabled(!model.canUndo)
        Button("Wiederholen") { model.redo() }.disabled(!model.canRedo)
        Button("Neu laden", systemImage: "arrow.clockwise") {
          if model.dirty {
            confirmation = .reload
          } else {
            Task { await model.load(session, reload: true) }
          }
        }
        if model.state["draft"].exists {
          Button("Entwurf verwerfen", role: .destructive) { confirmation = .discard }.disabled(
            model.conflict)
        }
        if model.state["live"].exists {
          Button("Klassisches Profil aktivieren", role: .destructive) { confirmation = .classic }
            .disabled(model.conflict)
        }
      } label: {
        Image(systemName: "ellipsis.circle")
      }.menuIndicator(.hidden).fixedSize()
      Button {
        Task { await model.send(.save, session) }
      } label: {
        if width < 800 {
          Image(systemName: model.dirty ? "square.and.arrow.down.fill" : "square.and.arrow.down")
        } else {
          Text("Speichern")
        }
      }.keyboardShortcut("s", modifiers: .command).help("Entwurf speichern").accessibilityLabel(
        "Entwurf speichern"
      ).disabled(model.conflict)
      Button {
        confirmation = .publish
      } label: {
        if width < 545 { Image(systemName: "arrow.up.circle") } else { Text("Veröffentlichen") }
      }.buttonStyle(.borderedProminent).disabled(model.conflict).accessibilityLabel(
        "Veröffentlichen")
    }.controlSize(.large).padding(12)
  }
  private var history: some View {
    Menu("Versionen", systemImage: "clock.arrow.circlepath") {
      if model.state["draft"].exists { Button("Entwurf") { apply(model.state["draft"]) } }
      if model.state["live"].exists { Button("Veröffentlicht") { apply(model.state["live"]) } }
      Button("Klassisches Profil") { apply(model.source.classic()) }
      ForEach(Array(model.state["history"].array.enumerated()), id: \.offset) { _, version in
        Button(
          version["date"].date + " · "
            + (version["site"]["brand"].string.nonempty ?? "Klassisches Profil")
        ) {
          if version["site"].exists {
            apply(version["site"])
          } else {
            apply(model.source.classic())
          }
        }
      }
    }
  }
  private func apply(_ value: Record) {
    model.edit(model.source.editable(value))
    model.pageID = "home"
    panel = .structure
    blockID = ""
    templates = false
  }
  private var canvas: some View {
    let context = WebsiteContext(
      site: model.site, targets: model.source.targets, profile: profile, episodes: model.episodes,
      books: model.books, preview: true)
    return ZStack {
      Color(nsColor: .windowBackgroundColor)
      WebsiteCanvas(
        context: context, pageID: model.page.id, fragment: fragment, navigate: navigate,
        edit: { id in select(id) }, selection: blockID
      )
      .frame(maxWidth: small ? 390 : .infinity)
      .clipShape(.rect(cornerRadius: 14)).overlay {
        RoundedRectangle(cornerRadius: 14).strokeBorder(.primary.opacity(0.09))
      }
      .shadow(color: .black.opacity(0.08), radius: 10, y: 4).padding(14)
    }
  }
  private func navigate(_ key: String) {
    let parts = key.split(separator: ":")
    if let ref = model.targets.first(where: { $0.siteKey == key }), parts.count >= 2,
      ["page", "anchor"].contains(parts[0])
    {
      fragment = ref["path"].string.components(separatedBy: "#").dropFirst().first
      model.pageID = String(parts[1])
    } else {
      destination = WebsiteDestination(key: key, targets: model.targets)
    }
  }
  private func select(_ id: String) {
    blockID = id
    panel = .structure
    inspecting = true
  }
  private var inspector: some View {
    VStack(spacing: 0) {
      Picker("Bereich", selection: $panel) {
        ForEach(Panel.allCases) { p in
          Label(LocalizedStringKey(p.rawValue), systemImage: p.icon).tag(p).help(
            LocalizedStringKey(p.rawValue))
        }
      }.labelsHidden().pickerStyle(.segmented).padding(12)
      Divider()
      if panel == .structure, let block = current {
        HStack {
          Button("Zurück", systemImage: "chevron.left") { blockID = "" }
          Spacer()
          Text(LocalizedStringKey(WebsiteSchema.config["kinds"][block.siteKind].string)).font(
            .headline)
        }.padding(.horizontal, 14).padding(.top, 10)
        WebsiteInspector(node: model.pageBinding.element("blocks", id: block.id), model: model).id(
          block.id)
      } else {
        Form {
          switch panel {
          case .structure: structure
          case .design: WebsiteDesign(model: model)
          case .links: WebsiteNavigationFields(model: model)
          case .content: WebsiteDisplayFields(model: model)
          }
        }.formStyle(.grouped).id(panel)
      }
    }.background(Color(nsColor: .controlBackgroundColor))
  }
  @ViewBuilder private var structure: some View {
    Section("Seite") {
      TextField("Name", text: model.pageBinding.string("name"))
      if model.pageID != "home" {
        TextField("Adresse", text: model.pageBinding.string("slug", limit: 60))
        if !WebsiteSchema.validSlug(model.page["slug"].string) {
          Text("Ungültige Adresse").foregroundStyle(.orange)
        }
      }
      HStack {
        Button("Neue Seite", systemImage: "plus") { ask(.page) }.disabled(model.pages.count >= 32)
        Spacer()
        Button("Seite duplizieren", systemImage: "plus.square.on.square") { ask(.copy) }.labelStyle(
          .iconOnly
        ).disabled(model.pages.count >= 32)
        if model.pageID != "home" {
          Button("Seite löschen", systemImage: "trash", role: .destructive) {
            confirmation = .removePage
          }.labelStyle(.iconOnly)
        }
      }
    }
    Section {
      ForEach(Array(model.page["blocks"].array.enumerated()), id: \.element.id) { i, b in
        blockRow(b, i)
      }
      Menu("Abschnitt hinzufügen", systemImage: "plus.circle") {
        ForEach(WebsiteSchema.config["blockKinds"].strings, id: \.self) { kind in
          Button(LocalizedStringKey(WebsiteSchema.config["kinds"][kind].string)) {
            insert(model.source.block(kind))
          }
        }
      }.disabled(!canAdd)
    } header: {
      HStack {
        Text("Abschnitte")
        Spacer()
        Text(String(model.page["blocks"].array.count))
      }
    }
    Section {
      Button("Vorlagen", systemImage: "square.grid.2x2") { templates = true }
      history
    }
  }
  private var canAdd: Bool {
    model.page["blocks"].array.count < 64 && model.pages.flatMap { $0["blocks"].array }.count < 250
  }
  private func insert(_ block: Record, at: Int? = nil) {
    var blocks = model.page["blocks"].array
    blocks.insert(block, at: at ?? blocks.count)
    model.pageBinding.write("blocks", blocks.map(\.raw))
    select(block.id)
  }
  private func blockRow(_ b: Record, _ i: Int) -> some View {
    let kind = WebsiteSchema.config["kinds"][b.siteKind].string
    return HStack(spacing: 8) {
      Image(systemName: "line.3.horizontal").foregroundStyle(.tertiary)
      Button {
        select(b.id)
      } label: {
        VStack(alignment: .leading, spacing: 2) {
          Text(b.name.nonempty ?? kind).fontWeight(.medium).lineLimit(1)
          if !b.name.isEmpty && b.name != kind {
            Text(LocalizedStringKey(kind)).font(.caption).foregroundStyle(.secondary)
          }
        }.frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
      }.buttonStyle(.plain).opacity(b["visible"].bool ? 1 : 0.48)
      Button {
        model.pageBinding.element("blocks", id: b.id).write("visible", !b["visible"].bool)
      } label: {
        Image(systemName: b["visible"].bool ? "eye" : "eye.slash")
      }.buttonStyle(.borderless).accessibilityLabel("Sichtbarkeit")
      Menu {
        Button("Bearbeiten") { select(b.id) }
        Button("Nach oben") { model.pageBinding.reorder("blocks", i, by: -1) }.disabled(i == 0)
        Button("Nach unten") { model.pageBinding.reorder("blocks", i, by: 1) }.disabled(
          i + 1 >= model.page["blocks"].array.count)
        Button("Duplizieren") { insert(b.setting("id", WebsiteSchema.uid), at: i + 1) }.disabled(
          !canAdd)
        Menu("Verschieben") {
          ForEach(model.pages.filter { $0.id != model.pageID }, id: \.id) { page in
            Button(page.name) { model.move(b, to: page.id) }.disabled(
              page["blocks"].array.count >= 64)
          }
        }.disabled(model.pages.count == 1)
        Divider()
        Button("Löschen", role: .destructive) { model.removeBlock(b) }
      } label: {
        Image(systemName: "ellipsis")
      }.menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize()
    }.draggable(b.id).dropDestination(for: String.self) { ids, _ in
      var blocks = model.page["blocks"].array
      guard let key = ids.first, let old = blocks.firstIndex(where: { $0.id == key }), old != i,
        blocks.indices.contains(i)
      else { return false }
      let item = blocks.remove(at: old)
      blocks.insert(item, at: i)
      model.pageBinding.write("blocks", blocks.map(\.raw))
      return true
    }
  }
  private func ask(_ value: Prompt) {
    name = value == .copy ? model.page.name + " 2" : ""
    prompt = value
  }
  private func nameForm(_ value: Prompt) -> some View {
    VStack(alignment: .leading, spacing: 16) {
      Text(LocalizedStringKey(value.rawValue)).font(.title2.bold())
      TextField("Name", text: $name).controlSize(.large)
      HStack {
        Spacer()
        Button("Abbrechen") { prompt = nil }.keyboardShortcut(.cancelAction)
        Button("Erstellen") {
          if value == .template {
            Task { await model.send(.template(name), session) }
          } else {
            model.addPage(name, copying: value == .copy ? model.page : nil)
            panel = .structure
          }
          prompt = nil
        }.keyboardShortcut(.defaultAction).disabled(
          name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            || name.utf16.count > (value == .template ? 64 : 160))
      }
    }.padding(24).frame(width: 380)
  }
  private var templateGallery: some View {
    VStack(alignment: .leading, spacing: 16) {
      HStack {
        Text("Vorlagen").font(.title.bold())
        Spacer()
        Button("Schliessen") { templates = false }.keyboardShortcut(.cancelAction)
      }
      ScrollView {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 165), spacing: 15)], spacing: 16) {
          ForEach(model.state["templates"].array, id: \.id) { row in
            template(row.name, site: row["site"]) { apply(row["site"]) }
              .contextMenu {
                Button("Vorlage löschen", role: .destructive) {
                  templates = false
                  confirmation = .removeTemplate(row.id)
                }
              }
          }
          ForEach(WebsiteSchema.config["templates"].strings, id: \.self) { type in
            let site = model.source.preset(type, on: model.site)
            template(WebsiteSchema.config["presets"][type].name.nonempty ?? "Leer", site: site) {
              if type == "empty" {
                templates = false
                confirmation = .empty
              } else {
                apply(site)
              }
            }
          }
        }.padding(2)
      }
    }.padding(24).frame(width: 704, height: 566)
  }
  private func template(_ title: String, site: Record, action: @escaping () -> Void) -> some View {
    let style = WebsiteContext(site: site, targets: [])
    let hero = site["pages"].array.first?["blocks"].array.first ?? Record()
    return Button(action: action) {
      VStack(alignment: .leading, spacing: 8) {
        VStack(alignment: .leading, spacing: 9) {
          Capsule().fill(style.ink).frame(width: 50, height: 5)
          let layout =
            ["left", "right", "split", "portrait"].contains(hero["arrange"].string)
            ? AnyLayout(HStackLayout()) : AnyLayout(VStackLayout(alignment: .leading))
          layout {
            RoundedRectangle(cornerRadius: min(style.radius, 10)).fill(style.accent.gradient).frame(
              maxWidth: .infinity, maxHeight: .infinity)
            if site["type"].string != "empty" {
              Text(title).font(style.type(16, title: true)).foregroundStyle(style.ink).lineLimit(1)
            }
          }
          HStack {
            ForEach(0..<3, id: \.self) { _ in
              RoundedRectangle(cornerRadius: 3).fill(style.ink.opacity(0.15)).frame(height: 16)
            }
          }
        }.padding(13).frame(height: 128).background(style.background, in: .rect(cornerRadius: 12))
          .overlay { RoundedRectangle(cornerRadius: 12).strokeBorder(.primary.opacity(0.12)) }
        Text(title).fontWeight(.medium).lineLimit(1)
      }.contentShape(Rectangle())
    }.buttonStyle(.plain)
  }
}
