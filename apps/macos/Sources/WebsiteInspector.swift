import SwiftUI

struct WebsiteInspector: View {
  let node: Binding<Record>
  let model: WebsiteModel
  private var block: Record { node.wrappedValue }
  private var kind: String { block.siteKind }
  private var style: Record { model.site["style"] }
  var body: some View {
    Form {
      Section {
        TextField("Titel", text: node.string("title"), axis: .vertical).lineLimit(1...3)
        node.check("Sichtbar", "visible", true)
        Picker(
          "Zugriff",
          selection: Binding(get: { block["level"].number }, set: { node.write("level", $0) })
        ) {
          Text("Öffentlich").tag(0)
          Text("Follower").tag(1)
          Text("Mitglieder").tag(2)
        }
        if kind == "hero" { TextField("Dachzeile", text: node.string("kicker")) }
        node.multiline("Text", "text")
      }
      switch kind {
      case "hero", "bio": picture
      case "events", "faq": entries
      case "links": Section("Links") { WebsiteLinks(node: node, key: "items") }
      case "series": gallery
      case "football": books
      default: EmptyView()
      }
      if WebsiteSchema.feeds[kind] != nil { feed }
      if WebsiteSchema.feeds[kind] != nil || ["series", "football", "wishlist"].contains(kind) {
        Section("Layout") { WebsiteLayoutFields(node: node) }
      }
      actions
      decoration
      Section {
        Button("Abschnitt löschen", role: .destructive) { model.removeBlock(block) }
      }
    }.formStyle(.grouped)
  }
  @ViewBuilder private var decoration: some View {
    Section("Gestaltung") {
      node.menu("Ausrichtung", "align", ["auto", "left", "center", "right"])
      node.menu("Farben", "tone", ["plain", "soft", "accent", "flip", "custom"])
      if block["tone"].string == "custom" {
        node.colorWell("Hintergrund", "background", style["bg"].string)
        node.colorWell("Text", "foreground", style["ink"].string)
      }
      node.colorWell("Titelfarbe", "titleColor", style["ink"].string)
      node.range("Titelgrösse", "titleSize", 12...140, kind == "hero" ? 48 : 25)
      node.range("Abstand", "pad", 8...100, style["gap"].number)
      node.check("Trennlinie", "sectionDivider", style["sectionDivider"].bool)
      node.check("Kartenrahmen", "cardBorder", style["cardBorder"].bool)
      node.check("Kartenhintergrund", "cardBackground")
    }
  }
  @ViewBuilder private var picture: some View {
    Section("Bild") {
      if kind == "hero" {
        node.menu("Layout", "arrange", WebsiteSchema.config["layouts"].strings)
        WebsiteMediaField(name: "Profilbild", node: node, field: "avatar")
      }
      WebsiteMediaField(name: "Bild auswählen", node: node, field: "img")
      if block["img"].exists {
        TextField("Alternativtext", text: node.string("alt", limit: 300))
        node.menu("Position", "side", ["auto", "left", "right"])
        node.range("Horizontal", "focalX", 0...100, 50)
        node.range("Vertikal", "focal", 0...100, 50)
        node.range("Zoom", "imageZoom", 100...300, 100)
        node.range("Abdunkeln", "overlay", 0...100, 43)
      }
    }
    if kind == "hero" {
      if WebsiteSchema.homeHero(model.site)?.id == block.id {
        Section("Kontaktbuttons") {
          node.check("Kostenlos folgen anzeigen", "showFollow", true)
          node.check("Nachricht anzeigen", "showMessage", true)
          if block.flag("showMessage") && !model.original["messages_enabled"].bool {
            Text("Aktiviere Nachrichten im Postfach, damit der Button erscheint.")
              .font(.caption).foregroundStyle(.secondary)
          }
          if block.flag("showFollow") || block.flag("showMessage") {
            node.menu("Position", "contactPosition", ["actions", "title", "text"])
            node.menu("Ausrichtung", "contactAlign", ["auto", "left", "center", "right"])
          }
        }
      }
      Section("Soziale Netzwerke") {
        node.menu("Position", "channels", WebsiteSchema.homeHero(model.site)?.id == block.id
          ? ["actions", "title", "text", "hidden"] : ["hidden", "actions", "title", "text"])
        node.menu("Ausrichtung", "channelAlign", ["auto", "left", "center", "right"])
        node.menu("Darstellung", "channelDisplay", ["icons", "both", "names"])
        node.range("Grösse", "channelSize", 16...40, 22)
        ForEach(WebsiteSchema.config["networks"].strings, id: \.self) { network in
          Toggle(
            CreatorChannel.names[network] ?? network,
            isOn: Binding(
              get: { !block["hiddenNetworks"].strings.contains(network) },
              set: { value in
                var set = Set(block["hiddenNetworks"].strings)
                if value { set.remove(network) } else { set.insert(network) }
                node.write("hiddenNetworks", set.sorted())
              }))
        }
      }
    }
  }
  @ViewBuilder private var actions: some View {
    Section("Buttons") {
      TextField("Button", text: node.string("button"))
      if !block["button"].string.isEmpty { WebsiteLinkField(node: node, key: "target") }
      TextField("Zweiter Button", text: node.string("second"))
      if !block["second"].string.isEmpty { WebsiteLinkField(node: node, key: "secondTarget") }
      node.menu("Position", "buttonPosition", ["left", "right", "title"])
      if WebsiteSchema.feeds[kind] != nil {
        node.menu("Alle anzeigen", "linkPosition", ["title", "left", "right"])
      }
    }
  }
  @ViewBuilder private var gallery: some View {
    Section("Galerie") {
      let items = block["gallery"].strings
      ForEach(Array(items.enumerated()), id: \.offset) { i, id in
        HStack {
          Picture(photo: WebsiteContext.photo(id)).frame(width: 86, height: 60).clipShape(
            .rect(cornerRadius: 7))
          Spacer()
          node.reorderButtons("gallery", i)
        }
      }
      WebsiteMediaField(name: "Bild hinzufügen", node: node, field: "gallery").disabled(
        items.count >= 30)
      node.menu("Bildformat", "ratio", ["wideimg", "portrait", "square"])
    }
  }
  private func entry(_ index: Int, _ key: String, _ limit: Int) -> Binding<String> {
    Binding(
      get: {
        let rows = block["entries"].array
        return rows.indices.contains(index) ? rows[index][key].string : ""
      },
      set: { value in
        var rows = block["entries"].array
        guard rows.indices.contains(index), value.utf16.count <= limit else { return }
        rows[index] = rows[index].setting(key, value)
        node.write("entries", rows.map(\.raw))
      })
  }
  @ViewBuilder private var entries: some View {
    let rows = block["entries"].array
    Section("Einträge") {
      ForEach(rows.indices, id: \.self) { i in
        VStack(alignment: .leading, spacing: 10) {
          HStack {
            Text(String(i + 1)).monospacedDigit()
            Spacer()
            node.reorderButtons("entries", i)
          }
          TextField(
            kind == "faq" ? "Frage" : "Titel", text: entry(i, "heading", 200), axis: .vertical)
          if kind == "faq" {
            TextField("Antwort", text: entry(i, "body", 2000), axis: .vertical).lineLimit(2...10)
          } else {
            TextField("JJJJ-MM-TT", text: entry(i, "body", 10))
          }
        }
      }
      Button("Eintrag hinzufügen", systemImage: "plus") {
        node.write("entries", rows.map(\.raw) + [["heading": "", "body": ""]])
      }.disabled(rows.count >= 50)
    }
  }
  @ViewBuilder private var books: some View {
    Section("Vereinsheft") {
      Picker(
        "Vereinsheft",
        selection: Binding(
          get: { block["bookId"].string }, set: { node.write("bookId", $0.nonempty) })
      ) {
        Text("Alle").tag("")
        ForEach(model.books, id: \.id) { book in Text(book.name).tag(book.id) }
      }
      node.menu("Ansicht", "bookStyle", ["cover", "compact"])
      TextField("Button", text: node.string("bookButton"))
    }
  }
  @ViewBuilder private var feed: some View {
    let posts = kind == "posts" || kind == "post"
    let group = kind == "forum" ? "board:" : "collection:"
    Section("Auswahl") {
      if kind == "club" { node.menu("Angebote", "offers", ["all", "memberships", "other"]) }
      if posts || kind == "forum" {
        Picker(
          "Filter",
          selection: Binding(
            get: { block["filter"].string },
            set: { key in
              node.wrappedValue = block.setting("filter", key.nonempty).setting("chosen", nil)
            })
        ) {
          Text("Alle").tag("")
          ForEach(model.source.targets.filter { $0.siteKey.hasPrefix(group) }, id: \.siteKey) {
            target in Text(target.name).tag(target.siteKey)
          }
        }
      }
      node.menu(
        "Sortierung", "order",
        posts
          ? ["new", "reverse", "manual", "popular", "discussed"] : ["new", "reverse", "manual"])
      if block["order"].string == "manual" {
        manual
      } else if kind != "post" {
        node.range("Anzahl", "limit", 1...24, 4)
      }
    }
    Section("Karten") {
      node.menu("Bildformat", "ratio", ["wideimg", "square", "portrait"])
      node.check("Bild anzeigen", "showImage", true)
      node.range("Bildradius", "imageRadius", 0...48, 12)
      node.check("Details anzeigen", "meta", true)
      if posts {
        node.menu("Artikelstil", "postStyle", ["magazine", "classic"])
        node.menu("Datum", "dateStyle", ["written", "numeric"])
        node.range("Titelgrösse", "postTitleSize", 12...64, 18)
        node.check("Likes", "showLikes", true)
        node.check("Kommentare", "showComments", true)
        node.check("Textauszug", "showExcerpt", true)
        if block.flag("showExcerpt") { node.range("Zeilen", "excerptLines", 1...6, 3) }
      }
    }
  }
  @ViewBuilder private var manual: some View {
    let chosen = block["chosen"].strings
    let options = WebsiteSchema.selectable(block, model.source.targets)
    ForEach(Array(chosen.enumerated()), id: \.offset) { i, key in
      HStack {
        Text(options.first { $0.siteKey == key }?.name ?? "Nicht verfügbar").lineLimit(2)
        Spacer()
        node.reorderButtons("chosen", i)
      }
    }
    Menu("Hinzufügen") {
      ForEach(options.filter { !chosen.contains($0.siteKey) }, id: \.siteKey) { item in
        Button(item.name) { node.write("chosen", chosen + [item.siteKey]) }
      }
    }.disabled(chosen.count >= (kind == "post" ? 1 : 24) || options.isEmpty)
  }
}
