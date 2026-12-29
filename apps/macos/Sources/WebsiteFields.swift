import SwiftUI
import UniformTypeIdentifiers

enum WebsiteLabels {
  static let choices = [
    "left": "Linksbündig", "right": "Rechts", "center": "Zentriert", "top": "Oben",
    "auto": "Automatisch", "normal": "Normal", "compact": "Kompakt",
    "new": "Neueste zuerst", "reverse": "Umgekehrt", "manual": "Manuell", "popular": "Beliebteste",
    "discussed": "Meiste Kommentare",
    "all": "Alle", "memberships": "Mitgliedschaften", "other": "Weitere Angebote", "card": "Karten",
    "grid": "Raster", "list": "Liste", "slider": "Slider",
    "plain": "Schlicht", "soft": "Dezent", "accent": "Akzent", "flip": "Invertiert",
    "custom": "Eigene Farben", "square": "Quadrat", "portrait": "Hochformat",
    "wideimg": "Breit", "classic": "Klassisch", "magazine": "Magazin", "written": "Ausgeschrieben",
    "numeric": "Numerisch", "profile": "Profil",
    "full": "Volle Breite", "narrow": "Schmal", "circle": "Kreis", "cinema": "Kino",
    "letter": "Brief", "record": "Platte", "split": "Geteilt",
    "banner": "Banner", "inset": "Eingerückt", "wall": "Wand", "poster": "Plakat",
    "icons": "Symbole", "both": "Beides", "names": "Namen",
    "title": "Titel", "text": "Text", "actions": "Aktionen", "hidden": "Ausgeblendet",
    "solid": "Gefüllt", "outline": "Kontur", "pill": "Rund",
    "vertical": "Vertikal", "horizontal": "Horizontal", "cover": "Titelbild",
    "recommendations": "Empfehlungen", "goal": "Ziel", "episodes": "Serien", "live": "Live",
    "chat": "Chat",
  ]
  static func name(_ value: String) -> String {
    WebsiteSchema.config["fonts"][value].string.nonempty ?? WebsiteSchema.config["kinds"][value]
      .string.nonempty ?? choices[value] ?? value
  }
}
extension Binding where Value == Record {
  @MainActor func menu(_ name: String, _ field: String, _ options: [String]) -> some View {
    Picker(LocalizedStringKey(name), selection: string(field, default: options.first ?? "")) {
      ForEach(options, id: \.self) { value in
        Text(LocalizedStringKey(WebsiteLabels.name(value))).tag(value)
      }
    }
  }
  @MainActor func range(_ name: String, _ field: String, _ bounds: ClosedRange<Int>, _ initial: Int)
    -> some View
  {
    let input = Binding<Int>(
      get: { self.wrappedValue[field].raw as? Int ?? initial }, set: { self.write(field, $0) })
    return VStack(alignment: .leading, spacing: 4) {
      HStack {
        Text(LocalizedStringKey(name))
        Spacer()
        Text(String(input.wrappedValue)).monospacedDigit().foregroundStyle(.secondary)
        Stepper(LocalizedStringKey(name), value: input, in: bounds).labelsHidden().controlSize(
          .small)
      }
      Slider(
        value: Binding<Double>(
          get: { Double(input.wrappedValue) }, set: { input.wrappedValue = Int($0.rounded()) }),
        in: Double(bounds.lowerBound)...Double(bounds.upperBound), step: 1
      )
      .controlSize(.small).accessibilityLabel(LocalizedStringKey(name))
    }
  }
  @MainActor func colorWell(
    _ name: String, _ key: String, _ fallback: String, optional: Bool = true
  ) -> some View {
    HStack {
      ColorPicker(
        LocalizedStringKey(name),
        selection: Binding<Color>(
          get: { StudioColors.color(self.wrappedValue[key].string.nonempty ?? fallback) },
          set: { self.write(key, StudioColors.hex($0)) }), supportsOpacity: false)
      if optional && wrappedValue[key].exists {
        Button("Zurücksetzen", systemImage: "arrow.uturn.backward") { self.write(key, nil) }
          .labelStyle(.iconOnly).buttonStyle(.borderless)
      }
    }
  }
  @MainActor func check(_ name: String, _ key: String, _ initial: Bool = false) -> some View {
    Toggle(LocalizedStringKey(name), isOn: boolean(key, initial))
  }
  @MainActor func multiline(_ name: String, _ key: String, limit: Int = 16000) -> some View {
    VStack(alignment: .leading, spacing: 7) {
      Text(LocalizedStringKey(name)).foregroundStyle(.secondary)
      TextField(LocalizedStringKey(name), text: string(key, limit: limit), axis: .vertical)
        .lineLimit(3...14).labelsHidden()
    }
  }
  @MainActor func reorderButtons(_ key: String, _ i: Int) -> some View {
    HStack {
      Button("Nach oben", systemImage: "chevron.up") { self.reorder(key, i, by: -1) }.disabled(
        i == 0)
      Button("Nach unten", systemImage: "chevron.down") { self.reorder(key, i, by: 1) }.disabled(
        i + 1 >= wrappedValue[key].array.count)
      Button("Entfernen", systemImage: "minus.circle", role: .destructive) {
        var rows = self.wrappedValue[key].array
        guard rows.indices.contains(i) else { return }
        rows.remove(at: i)
        self.write(key, rows.map(\.raw))
      }
    }.buttonStyle(.borderless).labelStyle(.iconOnly)
  }
}

struct WebsiteMediaField: View {
  let name: String
  let node: Binding<Record>
  let field: String
  @Environment(WebsiteModel.self) private var model
  @Environment(Session.self) private var session
  @State private var open = false
  @State private var issue: String?
  private var gallery: Bool { field == "gallery" }
  var body: some View {
    HStack {
      if let image = WebsiteContext.photo(node.wrappedValue[field].string) {
        Picture(photo: image).frame(width: 64, height: 46).clipShape(.rect(cornerRadius: 7))
      }
      Button(LocalizedStringKey(name), systemImage: "photo") { open = true }.buttonStyle(
        .borderless)
      Spacer()
      if node.wrappedValue[field].exists && !gallery {
        Button("Entfernen", systemImage: "minus.circle", role: .destructive) {
          node.write(field, nil)
        }
        .buttonStyle(.borderless).labelStyle(.iconOnly)
      }
    }.sheet(isPresented: $open) {
      VStack(alignment: .leading, spacing: 14) {
        HStack {
          Text(LocalizedStringKey(name)).font(.title2.bold())
          Spacer()
          Button("Hochladen", systemImage: "arrow.up.circle") { upload() }.buttonStyle(
            .borderedProminent)
          Button("Schliessen") { open = false }.keyboardShortcut(.cancelAction)
        }
        if model.busy { ProgressView() }
        if let issue { Text(issue).foregroundStyle(.orange) }
        ScrollView {
          LazyVGrid(columns: [GridItem(.adaptive(minimum: 112))]) {
            ForEach(model.source.images, id: \.self) { id in
              Button {
                choose(id)
              } label: {
                Picture(photo: WebsiteContext.photo(id)).frame(height: 90).clipShape(
                  .rect(cornerRadius: 9)
                )
                .overlay(alignment: .bottomTrailing) {
                  if node.wrappedValue[field].string == id
                    || node.wrappedValue[field].strings.contains(id)
                  {
                    Image(systemName: "checkmark.circle.fill").foregroundStyle(.white, Color.ovateo)
                      .padding(6)
                  }
                }
              }.buttonStyle(.plain)
            }
          }
        }
      }.padding(20).frame(width: 540, height: 414).disabled(model.busy)
    }
  }
  private func choose(_ id: String) {
    if gallery {
      let photos = node.wrappedValue[field].strings
      if photos.count < 30 { node.write(field, photos + [id]) }
    } else {
      node.write(field, id)
    }
    open = false
  }
  private func upload() {
    let picker = NSOpenPanel()
    picker.allowedContentTypes = [.image]
    picker.canChooseDirectories = false
    guard picker.runModal() == .OK, let url = picker.url else { return }
    Task {
      if let id = await model.upload(url, session) { choose(id) } else { issue = model.problem }
    }
  }
}

struct WebsiteLinkField: View {
  let node: Binding<Record>
  let key: String
  @Environment(WebsiteModel.self) private var model
  @State private var open = false
  @State private var query = ""
  @State private var address = ""
  private var value: String { node.wrappedValue[key].string }
  private var target: Record? { model.targets.first { $0.siteKey == value } }
  var body: some View {
    Button {
      query = ""
      address = value.hasPrefix("url:") ? String(value.dropFirst(4)) : ""
      open = true
    } label: {
      HStack {
        Image(systemName: "link")
        Text(
          target?.name
            ?? (value.hasPrefix("url:") ? String(value.dropFirst(4)) : "Linkziel auswählen")
        ).lineLimit(1)
        Spacer()
        Image(systemName: "chevron.right").font(.caption)
      }.contentShape(Rectangle())
    }.buttonStyle(.plain).foregroundStyle(Color.ovateo)
      .sheet(isPresented: $open) {
        VStack(alignment: .leading, spacing: 12) {
          HStack {
            Text("Linkziel auswählen").font(.title2.bold())
            Spacer()
            Button("Abbrechen") { open = false }.keyboardShortcut(.cancelAction)
          }
          TextField("Suchen", text: $query).controlSize(.large)
          let groups = Dictionary(
            grouping: model.targets.filter {
              query.isEmpty
                || [$0.name, $0["group"].string, $0["desc"].string].joined(separator: " ")
                  .localizedStandardContains(query)
            }, by: { $0["group"].string })
          List {
            ForEach(groups.keys.sorted(), id: \.self) { group in
              Section(LocalizedStringKey(group)) {
                ForEach(groups[group] ?? [], id: \.siteKey) { row in
                  Button {
                    select(row.siteKey)
                  } label: {
                    HStack {
                      VStack(alignment: .leading) {
                        Text(row.name).fontWeight(.medium)
                        Text(row["path"].string).font(.caption).foregroundStyle(.secondary)
                          .lineLimit(1)
                      }
                      Spacer()
                      if value == row.siteKey { Image(systemName: "checkmark") }
                    }.contentShape(Rectangle())
                  }.buttonStyle(.plain)
                }
              }
            }
          }
          HStack {
            TextField("https://", text: $address)
            Button("Übernehmen") {
              select("url:" + address.trimmingCharacters(in: .whitespacesAndNewlines))
            }
            .disabled(address.utf16.count > 1600 || MacTextFormat.address(address) == nil)
          }
        }.padding(20).frame(width: 490, height: 490)
      }
  }
  private func select(_ target: String) {
    node.write(key, target)
    open = false
  }
}

struct WebsiteLinks: View {
  let node: Binding<Record>
  let key: String
  var body: some View {
    let rows = node.wrappedValue[key].array
    ForEach(Array(rows.enumerated()), id: \.element.id) { i, row in
      let item = node.element(key, id: row.id)
      VStack(alignment: .leading, spacing: 10) {
        HStack {
          TextField("Titel", text: item.string("label")).labelsHidden()
          node.reorderButtons(key, i)
        }
        WebsiteLinkField(node: item, key: "target")
        item.check("Ausblenden", "hidden")
      }.padding(.vertical, 6)
    }
    Button("Link hinzufügen", systemImage: "plus") {
      node.write(key, rows.map(\.raw) + [WebsiteSchema.link("Startseite", "page:home").raw])
    }.disabled(rows.count >= 32)
  }
}

struct WebsiteLayoutFields: View {
  let node: Binding<Record>
  var key = "view"
  var body: some View {
    node.menu("Ansicht", key, ["grid", "list", "card", "slider"])
    node.range("Spalten", "cols", 1...4, 3)
    if node.wrappedValue[key].string == "slider" {
      Toggle(
        "Automatisch wechseln",
        isOn: Binding(
          get: { node.wrappedValue["autoplaySeconds"].exists },
          set: { node.write("autoplaySeconds", $0 ? 6 : nil) }))
      if node.wrappedValue["autoplaySeconds"].exists {
        node.range("Sekunden", "autoplaySeconds", 2...30, 6)
      }
      node.menu("Navigation", "sliderNav", ["right", "left", "center", "title"])
      node.range("Grösse", "sliderSize", 28...56, 32)
      node.range("Rundung", "sliderRadius", 0...28, 16)
    }
  }
}

struct WebsiteDesign: View {
  let model: WebsiteModel
  private var style: Binding<Record> { model.binding.field("style") }
  var body: some View {
    Section("Website") {
      TextField("Name", text: model.binding.string("brand"))
      WebsiteMediaField(name: "Logo", node: model.binding, field: "logo")
      if model.site["logo"].exists {
        model.binding.colorWell("Logofarbe", "logoColor", model.site["style"]["ink"].string)
      }
    }
    Section("Farben") {
      let palettes = WebsiteSchema.config["styles"]
      LazyVGrid(columns: [GridItem(.adaptive(minimum: 72), spacing: 8)], spacing: 10) {
        ForEach(palettes.object.keys.sorted(), id: \.self) { key in
          let palette = palettes[key]
          Button {
            style.wrappedValue = Record(
              style.wrappedValue.object.merging(WebsiteSchema.palette(key).object) { _, new in new }
            )
          } label: {
            HStack(spacing: 4) {
              Text("Aa").font(.headline.bold()).foregroundStyle(
                StudioColors.color(palette["ink"].string))
              Circle().fill(StudioColors.color(palette["color"].string)).frame(
                width: 14, height: 14)
            }.frame(maxWidth: .infinity).padding(.vertical, 10).background(
              StudioColors.color(palette["bg"].string), in: .rect(cornerRadius: 8)
            )
            .overlay { RoundedRectangle(cornerRadius: 8).stroke(.primary.opacity(0.12)) }
          }.buttonStyle(.plain).help(palette.name).accessibilityLabel(palette.name)
        }
      }
      style.colorWell("Hintergrund", "bg", "#ffffff", optional: false)
      style.colorWell("Text", "ink", "#14161b", optional: false)
      style.colorWell("Akzentfarbe", "color", "#3057ee", optional: false)
    }
    Section("Typografie") {
      let fonts = WebsiteSchema.config["fonts"].object.keys.sorted()
      style.menu("Überschriften", "font", fonts)
      style.menu(
        "Text", "bodyFont",
        [style.wrappedValue["font"].string]
          + fonts.filter { $0 != style.wrappedValue["font"].string })
      style.range("Überschriften", "scale", 65...140, 100)
      style.range("Textgrösse", "size", 80...140, 100)
    }
    Section("Layout") {
      style.menu("Buttons", "buttons", ["solid", "outline", "pill", "text"])
      style.range("Rundung", "r", 0...60, 12)
      style.range("Abstand", "gap", 8...100, 24)
      style.range("Seitenrand", "inset", 1...15, 4)
      style.check("Kartenrahmen", "cardBorder")
      style.check("Trennlinien", "sectionDivider")
    }
  }
}

struct WebsiteNavigationFields: View {
  let model: WebsiteModel
  var body: some View {
    let node = model.binding
    Section("Navigation") {
      node.check("Beim Scrollen fixieren", "sticky")
      node.menu("Menü", "menuStyle", ["normal", "compact", "center"])
      node.menu("Richtung", "menuDirection", ["horizontal", "vertical"])
      WebsiteLinks(node: node, key: "nav")
    }
    Section("Fusszeile") {
      TextField("Titel", text: node.string("footerTitle"))
      node.range("Titelgrösse", "footerTitleSize", 14...80, 24)
      node.colorWell("Titelfarbe", "footerTitleColor", model.site["style"]["ink"].string)
      node.multiline("Text", "footerText", limit: 160)
      node.range("Textgrösse", "footerTextSize", 12...32, 14)
      node.colorWell("Text", "footerColor", model.site["style"]["ink"].string)
      node.colorWell("Hintergrund", "footerBackground", model.site["style"]["bg"].string)
      node.menu("Ausrichtung", "footerAlign", ["left", "center", "right"])
      node.range("Abstand", "footerPad", 0...100, 26)
      node.check("Trennlinie", "footerDivider", true)
      WebsiteLinks(node: node, key: "foot")
    }
  }
}

struct WebsiteDisplayFields: View {
  let model: WebsiteModel
  @State private var area = "shop"
  @State private var extra = "episodes"
  var body: some View {
    let article = model.binding.field("article")
    Section("Beiträge") {
      WebsiteLayoutFields(node: article, key: "list")
      article.menu("Lesebreite", "width", ["normal", "narrow", "full"])
      article.check("Autor anzeigen", "byline", true)
      article.check("Forum", "forum", true)
      article.check("Empfehlungen", "related", true)
    }
    Section("Mitgliedschaft verschenken") {
      let gift = article.field("gift")
      gift.check("Anzeigen", "visible")
      if gift.wrappedValue["visible"].bool {
        Picker(
          "Mitgliedschaft",
          selection: Binding(
            get: { gift.wrappedValue["tier"].string }, set: { gift.write("tier", $0.nonempty) })
        ) {
          Text("Automatisch").tag("")
          ForEach(model.source.targets.filter { $0.siteKey.hasPrefix("tier:") }, id: \.siteKey) {
            row in
            Text(row.name).tag(String(row.siteKey.dropFirst(5)))
          }
        }
        Picker(
          "Monate",
          selection: Binding(
            get: { gift.wrappedValue["months"].raw as? Int ?? 1 }, set: { gift.write("months", $0) }
          )
        ) {
          ForEach(WebsiteSchema.config["months"].array, id: \.number) { row in
            Text(String(row.number)).tag(row.number)
          }
        }
        TextField("Text", text: gift.string("text", limit: 120))
        gift.check("Bild anzeigen", "showImage", true)
        WebsiteMediaField(name: "Bild", node: gift, field: "image")
      }
    }
    Section("Bereiche") {
      Picker("Bereich", selection: $area) {
        ForEach(WebsiteSchema.config["layoutSections"].strings, id: \.self) { key in
          Text(LocalizedStringKey(WebsiteLabels.name(key))).tag(key)
        }
      }
      WebsiteLayoutFields(
        node: model.binding.field("hubs").field(area, initial: Record(["view": "grid"]))
      ).id(area)
    }
    Section("Weitere Abschnitte") {
      Picker("Bereich", selection: $extra) {
        ForEach(WebsiteSchema.config["extraSections"].strings, id: \.self) { key in
          Text(LocalizedStringKey(WebsiteLabels.name(key))).tag(key)
        }
      }
      let node = model.binding.field("extraStyles").field(extra)
      node.range("Titelgrösse", "titleSize", 12...140, 24)
      node.check("Kartenrahmen", "cardBorder")
      node.check("Kartenhintergrund", "cardBackground")
      node.check("Trennlinie", "sectionDivider")
    }
  }
}
