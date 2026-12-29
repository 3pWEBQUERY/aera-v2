import SwiftUI

// Keep unknown optional fields from the server intact when changing a nested value.
extension Record {
  func setting(_ key: String, _ value: Any?) -> Record {
    var fields = object
    fields[key] = value
    return Record(fields)
  }
  var strings: [String] { raw as? [String] ?? [] }
  var siteKey: String { self["key"].string }
  var siteKind: String { self["kind"].string }
  func points(_ key: String, _ fallback: Int) -> CGFloat {
    CGFloat(self[key].raw as? Int ?? fallback)
  }
  func flag(_ key: String, _ fallback: Bool = true) -> Bool { self[key].raw as? Bool ?? fallback }
}

enum WebsiteSchema {
  static let config: Record = {
    guard let url = Bundle.main.url(forResource: "Website", withExtension: "json"),
      let data = try? Data(contentsOf: url), let config = try? Record(data: data)
    else { return Record() }
    return config
  }()
  static func homeHero(_ site: Record) -> Record? {
    guard let home = site["pages"].array.first, home.id == "home" else { return nil }
    return home["blocks"].array.first { $0.siteKind == "hero" && $0["visible"].bool }
  }
  static func channelPosition(site: Record, block: Record) -> String {
    guard block.siteKind == "hero" else { return "hidden" }
    if let choice = block["channels"].string.nonempty { return choice }
    return !block.id.isEmpty && homeHero(site)?.id == block.id ? "actions" : "hidden"
  }
  static func contactPosition(site: Record, block: Record) -> String? {
    guard block.siteKind == "hero", !block.id.isEmpty, homeHero(site)?.id == block.id,
      block.flag("showFollow") || block.flag("showMessage") else { return nil }
    return block["contactPosition"].string.nonempty ?? "actions"
  }

  static var uid: String { UUID().uuidString.lowercased() }
  static let feeds = [
    "posts": "post:", "post": "post:", "shop": "product:", "courses": "course:", "club": "tier:",
    "forum": "thread:", "rooms": "room:",
  ]
  static func subpage(_ slug: String) -> Bool {
    ["beitraege", "shop", "kurse", "mitgliedschaft"].contains(slug) || validSlug(slug)
  }
  static func validSlug(_ slug: String) -> Bool {
    slug.utf8.count <= 60 && !config["reserved"].strings.isEmpty
      && !config["reserved"].strings.contains(slug)
      && slug.range(of: #"^[a-z0-9]+(?:-[a-z0-9]+)*\z"#, options: .regularExpression) != nil
  }
  static func slug(_ text: String, pages: [Record]) -> String {
    let plain = text.lowercased().replacingOccurrences(of: "ß", with: "ss")
      .folding(options: .diacriticInsensitive, locale: Locale(identifier: "de_CH"))
      .replacingOccurrences(of: "[^a-z0-9]+", with: "-", options: .regularExpression)
    let root =
      String(plain.prefix(60)).trimmingCharacters(in: CharacterSet(charactersIn: "-")).nonempty
      ?? "seite"
    var result = root
    var n = 2
    while !validSlug(result) || pages.contains(where: { $0["slug"].string == result }) {
      let suffix = "-\(n)"
      result =
        String(root.prefix(60 - suffix.count)).trimmingCharacters(
          in: CharacterSet(charactersIn: "-")) + suffix
      n += 1
      if n > pages.count + config["reserved"].array.count + 3 { return uid }
    }
    return result
  }
  static func palette(_ key: String) -> Record { config["styles"][key].setting("name", nil) }
  static func hub(_ kind: String) -> String {
    "hub:" + (["rooms": "chat", "post": "posts", "contact": "message"][kind] ?? kind)
  }
  static func section(_ kind: String) -> String {
    ["hero": "header", "bio": "about", "club": "offers"][kind] ?? kind
  }
  static func local(_ site: Record) -> [Record] {
    site["pages"].array.flatMap { page -> [Record] in
      let base = "/" + page["slug"].string
      var seen = Set<String>()
      var result = [
        Record(["key": "page:" + page.id, "title": page.name, "path": base, "group": "Seiten"])
      ]
      for b in page["blocks"].array where b["visible"].bool {
        let first = seen.insert(b.siteKind).inserted
        let anchor = page.id == "home" && first ? section(b.siteKind) : "block-" + b.id
        result.append(
          Record([
            "key": "anchor:" + page.id + ":" + b.id,
            "title": b.name.nonempty ?? config["kinds"][b.siteKind].string,
            "group": "Abschnitte", "desc": page.name, "path": base + "#abschnitt-" + anchor,
          ]))
      }
      return result
    }
  }
  static func resolve(_ website: Record, _ slug: String) -> String? {
    let pages = website["site"]["pages"].array
    if let page = pages.first(where: { $0["slug"].string == slug }) { return "page:" + page.id }
    if let hub = website["targets"].array.first(where: {
      $0.siteKey.hasPrefix("hub:") && $0["path"].string == "/" + slug
    }) {
      return hub.siteKey
    }
    if let match = pages.first(where: { !$0.id.isEmpty && $0.id == website["aliases"][slug].string }
    ) {
      return "page:" + match.id
    }
    return nil
  }
  static func selectable(_ b: Record, _ targets: [Record]) -> [Record] {
    guard let prefix = feeds[b.siteKind] else { return [] }
    let filter = b["filter"].string
    return targets.filter { row in
      if b.siteKind == "forum", row.siteKey.hasPrefix("board:") {
        return filter.isEmpty || row.siteKey == filter
      }
      return row.siteKey.hasPrefix(prefix)
        && (filter.isEmpty || row["parents"].strings.contains(filter))
    }
  }
  static func entries(_ b: Record, _ targets: [Record]) -> [Record] {
    var rows = selectable(b, targets)
    let single = b.siteKind == "post"
    let order = b["order"].string
    if order == "manual" {
      return b["chosen"].strings.prefix(single ? 1 : 24).compactMap { key in
        rows.first { $0.siteKey == key }
      }
    }
    if order == "reverse" { rows.reverse() }
    if (single || b.siteKind == "posts") && ["popular", "discussed"].contains(order) {
      let first = order == "popular" ? "likes" : "comments"
      let second = order == "popular" ? "comments" : "likes"
      rows.sort { ($0[first].number, $0[second].number) > ($1[first].number, $1[second].number) }
    }
    if b.siteKind == "forum" {
      let threads = rows.filter { $0.siteKey.hasPrefix("thread:") }
      let covered = Set(threads.flatMap { $0["parents"].strings })
      rows =
        threads + rows.filter { $0.siteKey.hasPrefix("board:") && !covered.contains($0.siteKey) }
    }
    return Array(rows.prefix(single ? 1 : max(1, b["limit"].raw as? Int ?? 4)))
  }
  static func link(_ title: String, _ key: String) -> Record {
    Record(["id": uid, "label": title, "target": key])
  }
  static func issue(_ site: Record, targets: [Record], publish: Bool) -> String? {
    let pages = site["pages"].array
    guard pages.first?.id == "home", pages.count <= 32,
      pages.allSatisfy({ $0["blocks"].array.count <= 64 }),
      pages.flatMap({ $0["blocks"].array }).count <= 250, let bytes = try? site.data(),
      bytes.count <= 220000
    else { return "Die Website ist zu gross." }
    if Set(pages.map { $0["slug"].string }).count != pages.count
      || pages.dropFirst().contains(where: { !validSlug($0["slug"].string) })
    {
      return
        "Prüfe die Seitenadressen. Verwende eindeutige Kleinbuchstaben, Ziffern und Bindestriche."
    }
    let keys = Set((local(site) + targets).map(\.siteKey))
    func valid(_ key: String) -> Bool {
      if key.hasPrefix("url:") { return MacTextFormat.address(String(key.dropFirst(4))) != nil }
      return !key.isEmpty && (!publish || keys.contains(key))
    }
    func blank(_ text: String) -> Bool {
      text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }
    func broken(_ link: Record) -> Bool {
      !(publish && link["hidden"].bool)
        && (!valid(link["target"].string) || (publish && blank(link["label"].string)))
    }
    func contrast(_ fg: String, _ bg: String) -> Bool {
      let a = StudioColors.luminance(fg)
      let b = StudioColors.luminance(bg)
      return (max(a, b) + 0.05) / (min(a, b) + 0.05) >= 4.5
    }
    let style = site["style"]
    if publish && blank(site["brand"].string) { return "Der Name der Website fehlt." }
    if publish && !contrast(style["ink"].string, style["bg"].string) {
      return "Der Text braucht mehr Kontrast zum Hintergrund."
    }
    if (site["nav"].array + site["foot"].array).contains(where: broken) {
      return "Bitte überprüfe die Links."
    }
    for page in pages {
      let blocks = page["blocks"].array.filter { !publish || $0["visible"].bool }
      if publish && (blank(page.name) || blocks.isEmpty) {
        return "Die Seite «\(page.name)» braucht einen Namen und sichtbaren Inhalt."
      }
      for b in blocks {
        let context = page.name + " · " + (b.name.nonempty ?? config["kinds"][b.siteKind].string)
        if b.items.contains(where: broken)
          || [("button", "target"), ("second", "secondTarget")].contains(where: { label, key in
            (publish ? !b[label].string.isEmpty : b[key].exists) && !valid(b[key].string)
          })
        {
          return context + " – Bitte überprüfe die Links."
        }
        guard publish else { continue }
        if b["order"].string == "manual"
          && (b["chosen"].strings.isEmpty || entries(b, targets).count != b["chosen"].strings.count)
          || (b["filter"].exists && !valid(b["filter"].string))
        {
          return context + " – Auswahl prüfen"
        }
        if b["tone"].string == "custom"
          && !contrast(
            b["foreground"].string.nonempty ?? style["ink"].string,
            b["background"].string.nonempty ?? style["bg"].string)
        {
          return context + " – Der Text braucht mehr Kontrast zum Hintergrund."
        }
        let items = b["entries"].array
        if (["events", "faq"].contains(b.siteKind)
          && (items.isEmpty
            || items.contains(where: {
              blank($0["heading"].string) || blank($0["body"].string)
                || (b.siteKind == "events" && !validDate($0["body"].string))
            })))
          || (["text", "quote"].contains(b.siteKind) && blank(b.name) && blank(b["text"].string))
          || (b.siteKind == "button" && blank(b["button"].string))
          || (b.siteKind == "links" && b.items.isEmpty)
          || (b.siteKind == "series" && b["gallery"].strings.isEmpty)
        {
          return context + " – Inhalt ergänzen"
        }
      }
    }
    return nil
  }
  static func validDate(_ value: String) -> Bool {
    let format = DateFormatter()
    format.calendar = Calendar(identifier: .gregorian)
    format.locale = Locale(identifier: "en_US_POSIX")
    format.dateFormat = "yyyy-MM-dd"
    guard let date = format.date(from: value) else { return false }
    return format.string(from: date) == value
  }
}

struct WebsiteSource {
  var creator = Record(), theme = Record(), home = Record()
  var targets: [Record] = []
  var images: [String] = []
  var wishlist = false, football = false
  func block(_ kind: String) -> Record {
    let primary =
      targets.first { $0.siteKey == "hub:posts" } ?? targets.first { $0.siteKey.hasPrefix("hub:") }
    let avatar = creator["avatar"]["media_id"].string
    var b: [String: Any] = [
      "id": WebsiteSchema.uid, "kind": kind, "title": WebsiteSchema.config["kinds"][kind].string,
      "visible": true,
    ]
    switch kind {
    case "post":
      b["title"] = ""
      b["order"] = "new"
      b["dateStyle"] = "written"
    case "posts":
      b["postStyle"] = "magazine"
      b["dateStyle"] = "written"
    case "hero":
      b["title"] = creator.name
      b["text"] = creator["bio"].string
      b["img"] = [creator["cover"]["media_id"].string, avatar].first(where: images.contains)
      b["alt"] = creator["cover"]["alt"].string
      b["arrange"] = "right"
      b["button"] = primary?.name
      b["target"] = primary?.siteKey
    case "bio":
      b["title"] = "Über mich"
      b["text"] = creator["bio"].string
      if images.contains(avatar) { b["img"] = avatar }
    case "contact" where targets.contains(where: { $0.siteKey == "hub:message" }):
      b["button"] = "Nachricht schreiben"
      b["target"] = "hub:message"
    case "button":
      b["title"] = ""
      b["button"] = primary?.name ?? "Mehr erfahren"
      b["target"] = primary?.siteKey ?? "page:home"
    case "links":
      b["title"] = "Links"
      b["items"] = targets.filter { $0.siteKey.hasPrefix("hub:") }.map {
        WebsiteSchema.link($0.name, $0.siteKey).raw
      }
    case "text", "quote":
      b["title"] = ""
      b["text"] = ""
    default: break
    }
    return Record(b)
  }

  func classic() -> Record {
    let type = theme["layout"].string == "split" ? "split" : "classic"
    var sections = home["sections"].array
    if !sections.contains(where: { $0.siteKind == "header" }) {
      sections.insert(Record(["kind": "header", "is_visible": true]), at: 0)
    }
    var blocks = [Record]()
    for section in sections {
      let kind =
        ["header": "hero", "about": "bio", "offers": "club"][section.siteKind] ?? section.siteKind
      guard WebsiteSchema.config["blockKinds"].strings.contains(kind) else { continue }
      let content = section["content"]
      var b = block(kind).setting("id", "old-" + section.siteKind)
      if kind == "hero" {
        b = b.setting("arrange", WebsiteSchema.config["presets"][type]["arrange"].string)
        let avatar = creator["avatar"]["media_id"].string
        if avatar != b["img"].string, images.contains(avatar) { b = b.setting("avatar", avatar) }
      }
      if !content["title"].string.isEmpty { b = b.setting("title", content["title"].string) }
      if content["text"].exists { b = b.setting("text", content["text"].string) }
      if content["items"].exists {
        b = b.setting(
          "entries",
          content.items.map {
            ["heading": $0.text("question", "title"), "body": $0.text("answer", "date")]
          })
      }
      blocks.append(
        b.setting(
          "visible",
          section.flag("is_visible")
            && (!["events", "faq"].contains(kind) || !content.items.isEmpty)))
    }
    let header = sections.first { $0.siteKind == "header" }?["content"] ?? Record()
    var menu = header["menu"].array
    if !header["menu"].exists {
      menu = blocks.filter { $0["visible"].bool && $0.siteKind != "hero" }.map {
        Record(["kind": WebsiteSchema.section($0.siteKind), "title": $0.name])
      }
    }
    let nav = menu.compactMap { item -> Any? in
      if header["menu_hidden"].bool { return nil }
      if item["url"].exists {
        return WebsiteSchema.link(item.name, "url:" + item["url"].string).raw
      }
      if item.siteKind == "start" {
        return WebsiteSchema.link(item.name.nonempty ?? "Start", "page:home").raw
      }
      guard
        let block = blocks.first(where: {
          WebsiteSchema.section($0.siteKind) == item.siteKind && $0["visible"].bool
        })
      else { return nil }
      return WebsiteSchema.link(item.name.nonempty ?? block.name, "anchor:home:" + block.id).raw
    }
    var style = WebsiteSchema.palette("white").object
    let bg =
      theme["background_color"].string.nonempty
      ?? (theme["mode"].string == "dark" ? "#17191d" : "#ffffff")
    style["bg"] = bg
    style["ink"] = theme["text_color"].string.nonempty ?? StudioColors.foreground(bg)
    if let accent = theme["accent_color"].string.nonempty { style["color"] = accent }
    style["font"] =
      ["newsreader": "news", "grotesk": "grotesk", "archivo": "archivo"][theme["font"].string]
      ?? "sans"
    let page: [String: Any] = [
      "id": "home", "name": "Startseite", "slug": "", "blocks": blocks.map(\.raw),
    ]
    var site: [String: Any] = [
      "type": type, "format": 1, "brand": creator.name, "style": style, "pages": [page], "nav": nav,
      "foot": [Any](),
    ]
    let logo = theme["logo"]["media_id"].string
    if images.contains(logo) {
      site["logo"] = logo
      if theme["logo_is_svg"].bool { site["logoColor"] = theme["logo_color"].string.nonempty }
    }
    return Record(site)
  }

  func editable(_ site: Record) -> Record {
    var pages = site["pages"].array
    guard let first = pages.first else { return site }
    var blocks = first["blocks"].array
    let all = pages.flatMap { $0["blocks"].array }
    for kind in ["football", "wishlist"]
    where (kind == "football" ? football : wishlist) && !site["managedAreas"].strings.contains(kind)
      && !all.contains(where: { $0.siteKind == kind })
    {
      guard blocks.count < 64 && all.count + blocks.count - first["blocks"].array.count < 250 else {
        break
      }
      blocks.append(Record(block(kind).object.merging(site["hubs"][kind].object) { _, new in new }))
    }
    pages[0] = first.setting("blocks", blocks.map(\.raw))
    return site.setting("pages", pages.map(\.raw))
  }
  func preset(_ type: String, on site: Record) -> Record {
    var pages = site["pages"].array
    guard let home = pages.first, WebsiteSchema.config["templates"].strings.contains(type) else {
      return site
    }
    var result = site.setting("type", type)
    if type == "empty" {
      let managed = ["wishlist", "football"].filter { kind in
        site["managedAreas"].strings.contains(kind)
          || pages.contains { page in page["blocks"].array.contains { $0.siteKind == kind } }
      }
      return result.setting("managedAreas", managed).setting(
        "pages", [home.setting("blocks", [Any]()).raw]
      ).setting("nav", [Any]()).setting("foot", [Any]())
    }
    let preset = WebsiteSchema.config["presets"][type]
    var rest = home["blocks"].array
    var blocks = [Record]()
    for kind in ["hero"] + preset["order"].strings {
      let previous = rest.firstIndex { $0.siteKind == kind }
      var b = previous.map { rest.remove(at: $0) } ?? block(kind)
      if kind == "hero" {
        b = b.setting("visible", true).setting("arrange", preset["arrange"].string)
      } else if previous == nil {
        if (WebsiteSchema.feeds[kind] != nil || kind == "contact")
          && !targets.contains(where: { $0.siteKey == WebsiteSchema.hub(kind) })
        {
          continue
        }
        if ["series", "events", "faq", "quote"].contains(kind) || kind == "links" && b.items.isEmpty
        {
          b = b.setting("visible", false)
        }
      }
      blocks.append(b)
    }
    pages[0] = home.setting("blocks", (blocks + rest).map(\.raw))
    result = result.setting("pages", pages.map(\.raw))
    return result.setting(
      "style",
      site["style"].object.merging(WebsiteSchema.palette(preset["style"].string).object) { _, new in
        new
      })
  }
}
