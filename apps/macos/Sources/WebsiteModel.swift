import SwiftUI

// The editor owns one in-memory document per signed-in desktop. A preview is a separate,
// read-only server projection. Only an explicit publication can change the live website.
@MainActor @Observable final class WebsiteModel {
  static let path = "/creators/me/website"
  enum Operation {
    case save, discard
    case template(String)
    case remove(String)
    case publish, classic
  }
  private(set) var state = Record()
  private(set) var site = Record()
  private(set) var source = WebsiteSource()
  private(set) var original = Record()
  private(set) var books = [Record]()
  private(set) var episodes = [Record]()
  private(set) var busy = false
  private(set) var conflict = false
  private(set) var dirty = false
  var problem: String?
  var notice: String?
  var pageID = "home"
  private var owner: String?
  private var past: [Record] = []
  private var future: [Record] = []
  private var baseline = Data()
  private var lastChange = Date.distantPast
  private var lastKey = ""
  var canUndo: Bool { !past.isEmpty }
  var canRedo: Bool { !future.isEmpty }
  var pages: [Record] { site["pages"].array }
  var page: Record { pages.first { $0.id == pageID } ?? pages.first ?? Record() }
  var targets: [Record] { WebsiteSchema.local(site) + source.targets }
  var ready: Bool { site["format"].number == 1 }
  var binding: Binding<Record> { Binding(get: { self.site }, set: { self.edit($0) }) }
  var pageBinding: Binding<Record> { binding.element("pages", id: page.id) }
  private func current(_ session: Session) -> Bool {
    owner != nil && session.member?.creatorId == owner && session.member?.team == nil
  }
  func load(_ session: Session, reload: Bool = false) async {
    guard !busy, let id = session.member?.creatorId, session.member?.team == nil else { return }
    guard !ready || reload || id != owner else { return }
    busy = true
    problem = nil
    defer { busy = false }
    do {
      let api = session.api
      async let document = api.record(Self.path)
      async let creator = api.record("/creators/me")
      async let theme = api.record("/creators/me/theme")
      async let home = api.record("/pages/home")
      let (data, c, t, h) = try await (document, creator, theme, home)
      guard data["revision"].raw is Int, !data["basis"].string.isEmpty, !c["handle"].string.isEmpty,
        !WebsiteSchema.config["templates"].strings.isEmpty, h["sections"].raw is [Any]
      else { throw APIError.unexpected }
      let handle = c["handle"].string.segment
      async let profile = try? api.record("/creators/" + handle + "?preview_as=visitor")
      async let bookList = try? api.record("/fm/index?handle=" + handle)
      async let series = try? api.record("/episodes/index?handle=" + handle)
      let (publicPage, football, index) = await (profile, bookList, series)
      guard !Task.isCancelled, session.member?.creatorId == id, session.member?.team == nil else {
        return
      }
      let wishes = publicPage?["wishlist"] ?? Record()
      let src = WebsiteSource(
        creator: c, theme: t, home: h, targets: data["targets"].array,
        images: data["images"].strings,
        wishlist: wishes["enabled"].bool && (!wishes.items.isEmpty || wishes["suggestions"].bool),
        football: football?.items.isEmpty == false)
      let start =
        data["draft"].exists ? data["draft"] : data["live"].exists ? data["live"] : src.classic()
      guard start["format"].number == 1, start["pages"].array.first?.id == "home" else {
        throw APIError.unexpected
      }
      state = data
      owner = id
      source = src
      original = publicPage ?? Record()
      books = football?.items ?? []
      episodes = index?.items ?? []
      reset(src.editable(start))
    } catch { if !Task.isCancelled { problem = error.localizedDescription } }
  }
  private func bytes(_ doc: Record) -> Data {
    (try? JSONSerialization.data(
      withJSONObject: doc.raw, options: [.sortedKeys, .withoutEscapingSlashes])) ?? Data()
  }
  private func reset(_ record: Record) {
    site = record
    pageID = "home"
    past = []
    future = []
    notice = nil
    conflict = false
    dirty = false
    baseline = bytes(record)
  }
  private func refresh() {
    if !pages.contains(where: { $0.id == pageID }) { pageID = "home" }
    dirty = bytes(site) != baseline
    notice = nil
  }
  func edit(_ value: Record, coalesce: String = "") {
    guard ready, !busy, value["format"].number == 1 else { return }
    if coalesce.isEmpty || coalesce != lastKey || Date().timeIntervalSince(lastChange) > 0.6 {
      past.append(site)
      if past.count > 50 { past.removeFirst() }
    }
    lastKey = coalesce
    lastChange = Date()
    future = []
    site = value
    refresh()
  }
  func undo() {
    guard !busy, let old = past.popLast() else { return }
    future.append(site)
    site = old
    lastKey = ""
    refresh()
  }
  func redo() {
    guard !busy, let next = future.popLast() else { return }
    past.append(site)
    site = next
    lastKey = ""
    refresh()
  }
  func addPage(_ text: String, copying: Record? = nil) {
    let name = text.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !name.isEmpty, name.utf16.count <= 160, pages.count < 32 else { return }
    let id = WebsiteSchema.uid
    var copy = copying ?? Record(["blocks": [Any]()])
    if let old = copying {
      copy = Self.remap(
        copy, from: "anchor:" + old.id + ":", to: "anchor:" + id + ":", prefix: true)
    }
    let item = copy.setting("id", id).setting("name", name).setting(
      "slug", WebsiteSchema.slug(name, pages: pages))
    var next = site.setting("pages", pages.map(\.raw) + [item.raw])
    if site["nav"].array.count < 32 {
      next = next.setting(
        "nav", site["nav"].array.map(\.raw) + [WebsiteSchema.link(name, "page:" + id).raw])
    }
    edit(next)
    pageID = id
  }
  func removePage() {
    guard page.id != "home" else { return }
    let id = page.id
    let updated = site.setting("pages", pages.filter { $0.id != id }.map(\.raw))
    edit(Self.clean(updated) { $0 == "page:" + id || $0.hasPrefix("anchor:" + id + ":") })
  }
  static func clean(_ site: Record, matching: (String) -> Bool) -> Record {
    var value = site
    for field in ["nav", "foot"] {
      value = value.setting(
        field, value[field].array.filter { !matching($0["target"].string) }.map(\.raw))
    }
    let pages = value["pages"].array.map { page in
      let blocks = page["blocks"].array.map { source -> Any in
        var block = source
        for (label, key) in [("button", "target"), ("second", "secondTarget")]
        where matching(block[key].string) {
          block = block.setting(key, nil).setting(label, nil)
        }
        if block["items"].exists {
          block = block.setting(
            "items", block.items.filter { !matching($0["target"].string) }.map(\.raw))
        }
        return block.raw
      }
      return page.setting("blocks", blocks).raw
    }
    return value.setting("pages", pages)
  }
  private static func remap(_ node: Record, from: String, to: String, prefix: Bool = false)
    -> Record
  {
    if let rows = node.raw as? [Any] {
      return Record(rows.map { remap(Record($0), from: from, to: to, prefix: prefix).raw })
    }
    guard var value = node.raw as? [String: Any] else { return node }
    for (key, raw) in node.object {
      if ["target", "secondTarget"].contains(key), let str = raw as? String,
        prefix ? str.hasPrefix(from) : str == from
      {
        value[key] = to + str.dropFirst(from.count)
      } else if raw is [Any] || raw is [String: Any] {
        value[key] = remap(Record(raw), from: from, to: to, prefix: prefix).raw
      }
    }
    return Record(value)
  }
  func removeBlock(_ block: Record) {
    let key = "anchor:" + page.id + ":" + block.id
    var value = site.setting(
      "pages",
      pages.map { p in
        p.id == page.id
          ? p.setting("blocks", p["blocks"].array.filter { $0.id != block.id }.map(\.raw)).raw
          : p.raw
      })
    if ["football", "wishlist"].contains(block.siteKind) {
      value = value.setting(
        "managedAreas", Array(Set(site["managedAreas"].strings + [block.siteKind])).sorted())
    }
    edit(Self.clean(value) { $0 == key })
  }
  func move(_ block: Record, to destination: String) {
    var list = pages
    guard let i = list.firstIndex(where: { $0.id == page.id }),
      let j = list.firstIndex(where: { $0.id == destination }), i != j,
      list[i]["blocks"].array.contains(where: { $0.id == block.id }),
      list[j]["blocks"].array.count < 64
    else { return }
    let id =
      list[j]["blocks"].array.contains(where: { $0.id == block.id }) ? WebsiteSchema.uid : block.id
    list[i] = list[i].setting(
      "blocks", list[i]["blocks"].array.filter { $0.id != block.id }.map(\.raw))
    list[j] = list[j].setting(
      "blocks", list[j]["blocks"].array.map(\.raw) + [block.setting("id", id).raw])
    edit(
      Self.remap(
        site.setting("pages", list.map(\.raw)), from: "anchor:" + page.id + ":" + block.id,
        to: "anchor:" + destination + ":" + id))
    pageID = destination
  }
  func upload(_ url: URL, _ session: Session) async -> String? {
    guard !busy, current(session) else { return nil }
    busy = true
    defer { busy = false }
    do {
      let id = try await session.api.uploadStudio(url, field: "cover_media_id", path: Self.path)
      guard current(session), UUID(uuidString: id) != nil else { throw APIError.unexpected }
      source.images.insert(id, at: 0)
      return id
    } catch {
      problem = error.localizedDescription
      return nil
    }
  }
  func preview(_ session: Session, role: String) async throws -> Record {
    guard current(session), ready else { throw APIError.rejected }
    var payload: [String: Any] = ["site": site.raw, "preview_as": role]
    if UUID(uuidString: role) != nil {
      payload["preview_as"] = "tier"
      payload["tier_id"] = role
    }
    let data = try await session.api.record(Self.path + "/preview", .post, payload)
    guard current(session), data["site"]["format"].number == 1 else { throw APIError.unexpected }
    return data
  }
  func send(_ action: Operation, _ session: Session) async {
    guard !busy, current(session), ready, !conflict else { return }
    var body: [String: Any] = ["revision": state["revision"].number]
    var publication = false
    switch action {
    case .save:
      body["action"] = "save"
      body["site"] = site.raw
    case .discard: body["action"] = "discard"
    case .template(let text):
      let name = text.trimmingCharacters(in: .whitespacesAndNewlines)
      guard !name.isEmpty, name.utf16.count <= 64, state["templates"].array.count < 16,
        !state["templates"].array.contains(where: { $0.name == name })
      else {
        problem = "Wähle einen anderen Namen."
        return
      }
      body["action"] = "template"
      body["name"] = name
      body["site"] = site.raw
    case .remove(let id):
      body["action"] = "remove"
      body["id"] = id
    case .publish, .classic:
      publication = true
      body["basis"] = state["basis"].string
      if case .classic = action { body["site"] = NSNull() } else { body["site"] = site.raw }
    }
    if body["site"] is [String: Any],
      let issue = WebsiteSchema.issue(site, targets: source.targets, publish: publication)
    {
      problem = issue
      return
    }
    problem = nil
    notice = nil
    busy = true
    defer { busy = false }
    do {
      let data = try await session.api.record(
        Self.path + (publication ? "/publish" : ""), publication ? .post : .patch, body)
      guard current(session), data["revision"].number > state["revision"].number else {
        throw APIError.unexpected
      }
      state = Record(state.object.merging(data.object) { _, v in v })
      switch action {
      case .save:
        state = state.setting("draft", site.raw)
        baseline = bytes(site)
        dirty = false
        notice = "Entwurf gespeichert"
      case .template: notice = "Vorlage gespeichert"
      case .remove: notice = "Vorlage gelöscht"
      case .discard:
        state = state.setting("draft", nil)
        reset(source.editable(state["live"].exists ? state["live"] : source.classic()))
      case .publish:
        state = state.setting("draft", nil).setting("live", site.raw)
        baseline = bytes(site)
        dirty = false
        notice = "Website veröffentlicht"
      case .classic:
        state = state.setting("live", nil)
        notice = "Klassisches Profil aktiv"
      }
    } catch APIError.service(409, "page_changed") {
      conflict = true
      problem =
        "Die Website wurde inzwischen geändert. Dein Entwurf bleibt auf diesem Mac geöffnet."
    } catch { problem = error.localizedDescription }
  }
}

extension Binding where Value == Record {
  func field(_ key: String, initial: Record = Record()) -> Binding<Record> {
    Binding(
      get: { self.wrappedValue[key].exists ? self.wrappedValue[key] : initial },
      set: { self.wrappedValue = self.wrappedValue.setting(key, $0.raw) })
  }
  func element(_ key: String, id: String) -> Binding<Record> {
    Binding(
      get: { self.wrappedValue[key].array.first { $0.id == id } ?? Record() },
      set: { new in
        var rows = self.wrappedValue[key].array
        guard let index = rows.firstIndex(where: { $0.id == id }) else { return }
        rows[index] = new
        self.wrappedValue = self.wrappedValue.setting(key, rows.map(\.raw))
      })
  }
  func write(_ key: String, _ value: Any?) { wrappedValue = wrappedValue.setting(key, value) }
  func string(_ key: String, default fallback: String = "", limit: Int = 160) -> Binding<String> {
    Binding<String>(
      get: { self.wrappedValue[key].raw as? String ?? fallback },
      set: { text in
        if text.utf16.count <= limit { self.write(key, text) }
      })
  }
  func boolean(_ key: String, _ fallback: Bool = false) -> Binding<Bool> {
    Binding<Bool>(get: { self.wrappedValue.flag(key, fallback) }, set: { self.write(key, $0) })
  }
  func reorder(_ key: String, _ index: Int, by step: Int) {
    var rows = wrappedValue[key].array.map(\.raw)
    guard rows.indices.contains(index), rows.indices.contains(index + step) else { return }
    rows.swapAt(index, index + step)
    write(key, rows)
  }
}
