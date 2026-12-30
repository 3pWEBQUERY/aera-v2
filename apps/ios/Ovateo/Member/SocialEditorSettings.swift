#if os(iOS)
  import SwiftUI
  import PhotosUI

  extension Color {
    static func socialHex(_ hex: String) -> Color {
      let n = Int(hex.dropFirst(), radix: 16) ?? 0
      return Color(
        .sRGB, red: Double(n >> 16 & 255) / 255, green: Double(n >> 8 & 255) / 255,
        blue: Double(n & 255) / 255)
    }
  }

  @MainActor extension SocialEditorStore {
    enum Field { case block, profile, style }
    func field<T>(_ source: Field, _ key: String, _ fallback: T) -> Binding<T> {
      Binding {
        let doc = self.document
        switch source {
        case .block: return doc.block[key] as? T ?? fallback
        case .profile: return doc.profile[key] as? T ?? fallback
        case .style: return doc.style[key] as? T ?? fallback
        }
      } set: { value in
        switch source {
        case .block: self.document.block[key] = value
        case .profile: self.document.profile[key] = value
        case .style: self.document.style[key] = value
        }
      }
    }
    func color(_ key: String) -> Binding<Color> {
      let hex = field(.style, key, "#000000")
      return Binding {
        Color.socialHex(hex.wrappedValue)
      } set: { value in
        var r: CGFloat = 0
        var g: CGFloat = 0
        var b: CGFloat = 0
        var a: CGFloat = 0
        guard UIColor(value).getRed(&r, green: &g, blue: &b, alpha: &a) else { return }
        let components = [r, g, b].map { Int((max(0, min(1, $0)) * 255).rounded()) }
        hex.wrappedValue = String(
          format: "#%02X%02X%02X", components[0], components[1], components[2])
      }
    }
    func selectTargets(_ prefix: String) -> [Record] {
      targets.filter { $0["key"].string.hasPrefix(prefix + ":") }
    }
    func addLink() {
      var links = Record(document.block)["items"].array.map(\.object)
      links.append(["id": Document.uid(), "label": "", "target": "url:https://"])
      document.block["items"] = links
    }
    func link(_ id: String, _ key: String) -> Binding<String> {
      Binding {
        let item = Record(self.document.block)["items"].array.first { $0.id == id }
        return item?[key].string ?? ""
      } set: { value in
        var links = Record(self.document.block)["items"].array.map(\.object)
        guard let i = links.firstIndex(where: { Record($0).id == id }) else { return }
        links[i][key] = value
        self.document.block["items"] = links
      }
    }
    func tab<T>(_ key: String, field: String, default fallback: T) -> Binding<T> {
      Binding {
        self.document.tabs.first(where: { $0["key"] as? String == key })?[field] as? T ?? fallback
      } set: { value in
        guard let i = self.document.tabs.firstIndex(where: { $0["key"] as? String == key }) else {
          return
        }
        self.document.tabs[i][field] = value
      }
    }
  }

  private struct EditorSlider: View {
    let label: String
    var bounds: ClosedRange<Int> = 0...100
    @Binding var number: Int
    var body: some View {
      VStack(alignment: .leading) {
        LabeledContent(label, value: String(number)).font(.subheadline)
        Slider(
          value: Binding(get: { Double(number) }, set: { number = Int($0.rounded()) }),
          in: Double(bounds.lowerBound)...Double(bounds.upperBound), step: 1
        )
        .accessibilityLabel(label).accessibilityValue(String(number))
      }
    }
  }

  private struct EditorLevel: View {
    @Environment(Session.self) private var session
    private var words: SocialEditorWords { SocialEditorWords(session.member?.locale) }
    @Binding var value: Int
    var body: some View {
      Picker(words["Sichtbarkeit"], selection: $value) {
        Text(words["Alle"]).tag(0)
        Text(words["Follower und Mitglieder"]).tag(1)
        Text(words["Mitglieder"]).tag(2)
      }
    }
  }

  struct SocialEditorIdentity: View {
    @Environment(Session.self) private var session
    private var words: SocialEditorWords { SocialEditorWords(session.member?.locale) }
    @Bindable var editor: SocialEditorStore
    var body: some View {
      Form {
        Section(words["Titelbereich"]) {
          TextField(words["Name"], text: editor.field(.block, "title", ""))
          TextField(words["Zusatzzeile"], text: editor.field(.block, "kicker", ""))
          TextField(
            words["Kurzbeschreibung"], text: editor.field(.block, "text", ""), axis: .vertical
          )
          .lineLimit(2...8)
          EditorLevel(value: editor.field(.block, "level", 0))
          Toggle(words["Profil anzeigen"], isOn: editor.field(.block, "visible", true))
        }
        SocialEditorImage(editor: editor, key: "avatar", label: words["Profilbild"])
        SocialEditorImage(editor: editor, key: "img", label: words["Titelbild"])
        Section(words["Aktionen"]) {
          Toggle(words["Folgen"], isOn: editor.field(.block, "showFollow", true))
          Toggle(words["Nachricht"], isOn: editor.field(.block, "showMessage", true))
          Toggle(words["Mitgliedschaft"], isOn: editor.field(.profile, "showMembership", true))
          Toggle(words["Teilen"], isOn: editor.field(.profile, "showShare", true))
        }
        Section(words["Links"]) {
          let links = Record(editor.document.block)["items"].array
          ForEach(links, id: \.id) { item in
            VStack(alignment: .leading) {
              TextField(words["Beschriftung"], text: editor.link(item.id, "label"))
              let target = editor.link(item.id, "target")
              if target.wrappedValue.hasPrefix("url:") {
                TextField(
                  "https://",
                  text: Binding(
                    get: { String(target.wrappedValue.dropFirst(4)) },
                    set: { target.wrappedValue = "url:" + $0 })
                )
                .keyboardType(.URL).autocorrectionDisabled().textInputAutocapitalization(.never)
              } else {
                Text(target.wrappedValue).font(.caption).foregroundStyle(.secondary)
              }
            }
          }
          .onDelete { ids in
            var rows = links.map(\.object)
            rows.remove(atOffsets: ids)
            editor.document.block["items"] = rows
          }
          Button(words["Link hinzufügen"], systemImage: "plus") { editor.addLink() }.disabled(
            links.count >= 32)
        }
      }
      .navigationTitle("Profil")
      .scrollDismissesKeyboard(.interactively)
      .disabled(editor.busy)
      .overlay {
        if editor.busy {
          ProgressView("Bild hochladen …").padding().background(
            .regularMaterial, in: .rect(cornerRadius: 12))
        }
      }
      .alert(
        "Bild hochladen",
        isPresented: Binding(get: { editor.issue != nil }, set: { if !$0 { editor.issue = nil } })
      ) {
        Button("OK", role: .cancel) {}
      } message: {
        Text(editor.issue ?? "")
      }
    }
  }

  private struct SocialEditorImage: View {
    @Environment(Session.self) private var session
    private var words: SocialEditorWords { SocialEditorWords(session.member?.locale) }
    @Bindable var editor: SocialEditorStore
    let key: String
    let label: String
    @State private var selected: PhotosPickerItem?
    @State private var phone = true
    var body: some View {
      Section(label) {
        let doc = editor.document
        let id = Record(doc.block)[key].string
        if !id.isEmpty {
          if key == "img" {
            cover(id)
          } else {
            SocialEditorPhoto(id: id).frame(width: 84, height: 84).clipShape(Circle())
          }
        }
        PhotosPicker(selection: $selected, matching: .images) {
          Label(words["Aus Fotos wählen"], systemImage: "photo.on.rectangle")
        }
        if !editor.images.isEmpty {
          ScrollView(.horizontal) {
            LazyHStack {
              ForEach(editor.images, id: \.self) { image in
                Button {
                  editor.chooseImage(image, field: key)
                } label: {
                  SocialEditorPhoto(id: image).frame(width: 68, height: 68).clipShape(
                    .rect(cornerRadius: 10)
                  )
                  .overlay {
                    if id == image {
                      Image(systemName: "checkmark.circle.fill").foregroundStyle(.white, .blue)
                    }
                  }
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Gespeichertes Bild auswählen")
                .accessibilityAddTraits(id == image ? .isSelected : [])
              }
            }
          }
        }
        if !id.isEmpty {
          Button(label + " entfernen", role: .destructive) { editor.chooseImage(nil, field: key) }
        }
      }.onChange(of: selected) { _, item in
        guard let item else { return }
        selected = nil
        Task { await editor.upload(item, field: key) }
      }
    }
    @ViewBuilder private func cover(_ id: String) -> some View {
      let x = editor.field(.block, "focalX", 50)
      let y = editor.field(.block, "focal", 50)
      let horizontal = phone ? editor.field(.profile, "phoneFocalX", x.wrappedValue) : x
      let vertical = phone ? editor.field(.profile, "phoneFocal", y.wrappedValue) : y
      let zoom = editor.field(.block, "imageZoom", 100)
      SocialEditorPhoto(
        id: id, x: horizontal.wrappedValue, y: vertical.wrappedValue, zoom: zoom.wrappedValue
      )
      .aspectRatio(phone ? 2 : 3.5, contentMode: .fit)
      TextField(words["Bildbeschreibung"], text: editor.field(.block, "alt", ""), axis: .vertical)
      Picker("Bildausschnitt", selection: $phone) {
        Text(words["Handy"]).tag(true)
        Text(words["Desktop"]).tag(false)
      }.pickerStyle(.segmented)
      EditorSlider(label: words["Horizontal"], number: horizontal)
      EditorSlider(label: words["Vertikal"], number: vertical)
      EditorSlider(label: "Zoom", bounds: 100...300, number: zoom)
    }
  }

  struct SocialEditorDesign: View {
    @Environment(Session.self) private var session
    private var words: SocialEditorWords { SocialEditorWords(session.member?.locale) }
    @Bindable var editor: SocialEditorStore
    var body: some View {
      Form {
        let style = Record(editor.document.style)
        Section("Website") {
          Text(editor.creator.name).font(.title.bold()).frame(
            maxWidth: .infinity, alignment: .leading
          )
          .padding(16).foregroundStyle(editor.color("ink").wrappedValue)
          .background(
            editor.color("bg").wrappedValue, in: .rect(cornerRadius: CGFloat(style["r"].number)))
          ColorPicker(words["Hintergrund"], selection: editor.color("bg"), supportsOpacity: false)
          ColorPicker("Text", selection: editor.color("ink"), supportsOpacity: false)
          ColorPicker(words["Akzent"], selection: editor.color("color"), supportsOpacity: false)
          if SocialEditorDocument.contrast(style["ink"].string, style["bg"].string) < 4.5 {
            Button(words["Lesbare Textfarbe übernehmen"]) {
              editor.document.style["ink"] = SocialEditorDocument.readable(style["bg"].string)
            }
          }
          Picker(words["Schrift"], selection: editor.field(.style, "font", "sans")) {
            Text("Sans").tag("sans")
            Text("Grotesk").tag("grotesk")
            Text("Newsreader").tag("news")
            Text("Archivo").tag("archivo")
          }
          EditorSlider(
            label: words["Eckenradius"], bounds: 0...60, number: editor.field(.style, "r", 12))
          EditorSlider(
            label: words["Abstand"], bounds: 8...100, number: editor.field(.style, "gap", 28))
        }
        Section(words["Galerie"]) {
          Picker(words["Format"], selection: editor.field(.profile, "ratio", "square")) {
            Text(words["Quadratisch"]).tag("square")
            Text(words["Hochformat"]).tag("portrait")
          }
          Picker(words["Handy"], selection: editor.field(.profile, "phoneColumns", 2)) {
            Text(words["2 Spalten"]).tag(2)
            Text(words["3 Spalten"]).tag(3)
          }
          Picker(words["Desktop"], selection: editor.field(.profile, "columns", 3)) {
            Text(words["3 Spalten"]).tag(3)
            Text(words["4 Spalten"]).tag(4)
          }
        }
      }.navigationTitle(words["Farben und Layout"])
    }
  }

  struct SocialEditorTabs: View {
    @Environment(Session.self) private var session
    private var words: SocialEditorWords { SocialEditorWords(session.member?.locale) }
    @Bindable var editor: SocialEditorStore
    typealias Doc = SocialEditorDocument
    private var keys: [String] { editor.document.social["tabs"].array.map { $0["key"].string } }
    var body: some View {
      Form {
        Section {
          Picker(words["Startreiter"], selection: editor.field(.profile, "start", "gallery")) {
            ForEach(keys, id: \.self) { key in Text(words.social[key]).tag(key) }
          }
        } footer: {
          Text(
            words[
              "Für leere oder gesperrte Bereiche entfällt der Reiter. Die bisherigen Zugangsregeln gelten weiterhin."
            ]
          )
        }
        Section(words["Reihenfolge"]) {
          ForEach(keys, id: \.self) { key in
            DisclosureGroup {
              TextField(words["Eigener Name"], text: editor.tab(key, field: "label", default: ""))
              EditorLevel(value: editor.tab(key, field: "level", default: 0))
              Button(words["Ausblenden"], role: .destructive) {
                editor.document.tabs.removeAll { $0["key"] as? String == key }
              }
              .disabled(keys.count == 1)
            } label: {
              Label(words.social[key], systemImage: Doc.symbol(key))
            }
          }
          .onMove { source, target in
            editor.document.tabs.move(fromOffsets: source, toOffset: target)
          }
        }
        if keys.count < Doc.keys.count {
          Section(words["Weitere Bereiche"]) {
            ForEach(Doc.keys.filter { !keys.contains($0) }, id: \.self) { key in
              Button(words.social[key], systemImage: "plus.circle") {
                editor.document.tabs.append(["key": key])
              }
            }
          }
        }
      }.navigationTitle(words["Reiter"]).toolbar { EditButton() }
    }
  }

  struct SocialEditorHighlights: View {
    @Environment(Session.self) private var session
    private var words: SocialEditorWords { SocialEditorWords(session.member?.locale) }
    @Bindable var editor: SocialEditorStore
    var body: some View {
      Form {
        let boards = editor.selectTargets("board")
        Section(words["Pinnwand"]) {
          Picker(
            "Forum",
            selection: Binding(
              get: { editor.document.social["board"].string },
              set: { editor.document.profile["board"] = $0.nonempty })
          ) {
            Text(words["Erstes zugängliches Forum"]).tag("")
            ForEach(boards.indices, id: \.self) { i in
              Text(boards[i].name).tag(boards[i]["key"].string)
            }
          }
          if boards.isEmpty {
            Text(words["Lege zuerst im Studio ein Forum an."]).font(.footnote)
          } else if !editor.document.social["tabs"].array.contains(where: {
            $0["key"].string == "club"
          }) {
            Button(words["Club-Reiter hinzufügen"]) { editor.document.tabs.append(["key": "club"]) }
          }
        }
        let collections = editor.selectTargets("collection")
        let chosen = editor.document.highlights
        Section("Highlights · \(chosen.count) von 12") {
          ForEach(chosen, id: \.self) { key in
            let title =
              collections.first { $0["key"].string == key }?.name
              ?? words["Sammlung nicht mehr verfügbar"]
            Button(title, systemImage: "minus.circle", role: .destructive) {
              editor.document.highlights.removeAll { $0 == key }
            }
          }.onMove { source, to in
            editor.document.highlights.move(fromOffsets: source, toOffset: to)
          }
          if chosen.isEmpty {
            Text("Wähle Sammlungen aus, die direkt im Profil erscheinen sollen.").font(.footnote)
          }
        }
        Section(words["Sammlungen"]) {
          ForEach(collections.indices, id: \.self) { i in
            let key = collections[i]["key"].string
            if !chosen.contains(key) {
              Button(collections[i].name, systemImage: "plus.circle") {
                editor.document.highlights.append(key)
              }.disabled(chosen.count >= 12)
            }
          }
          if collections.isEmpty {
            Text(words["Noch keine Sammlungen."]).foregroundStyle(.secondary)
          }
        }
      }.navigationTitle(words["Highlights und Club"]).toolbar { EditButton() }
    }
  }

  struct SocialEditorCrops: View {
    @Environment(Session.self) private var session
    private var words: SocialEditorWords { SocialEditorWords(session.member?.locale) }
    @Bindable var editor: SocialEditorStore
    @State private var query = ""
    var body: some View {
      let posts = editor.selectTargets("post").filter {
        $0["img"].exists && (query.isEmpty || $0.name.localizedCaseInsensitiveContains(query))
      }
      List {
        ForEach(posts.indices, id: \.self) { i in
          let key = posts[i]["key"].string
          let crop = editor.document.crop(key)
          let x = crop?["x"].number ?? 50
          let y = crop?["y"].number ?? 50
          DisclosureGroup {
            SocialEditorPhoto(id: posts[i]["img"].string, x: x, y: y)
              .aspectRatio(
                editor.document.social["ratio"].string == "portrait" ? 0.8 : 1, contentMode: .fit)
            if crop == nil && editor.document.social["crops"].array.count >= 100 {
              Text(
                words[
                  "100 Ausschnitte gespeichert. Setze einen zurück, bevor du einen neuen anlegst."])
            } else {
              EditorSlider(
                label: words["Horizontal"],
                number: Binding(get: { x }, set: { editor.document.crop(key, x: $0, y: y) }))
              EditorSlider(
                label: words["Vertikal"],
                number: Binding(get: { y }, set: { editor.document.crop(key, x: x, y: $0) }))
              Button(words["Zurücksetzen"]) { editor.document.crop(key, x: 50, y: 50) }
            }
          } label: {
            Text(posts[i].name)
          }
        }
      }
      .overlay {
        if posts.isEmpty { ContentUnavailableView(words["Keine Bilder"], systemImage: "photo") }
      }
      .searchable(text: $query, prompt: words["Beiträge suchen"])
      .navigationTitle(words["Bildausschnitte"])
    }
  }
#endif
