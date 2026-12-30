#if os(iOS)
  import SwiftUI
  import PhotosUI

  @MainActor @Observable final class SocialEditorStore {
    static let path = "/creators/me/website"
    typealias Document = SocialEditorDocument
    var document = Document(site: [:]) {
      didSet {
        dirty = true
        notice = nil
      }
    }
    var creator = Record()
    var targets = [Record]()
    var images = [String]()
    var choice = Document.Choice()
    var history = [Record]()
    var templates = [Record]()
    var issue: String?
    var notice: String?
    var loaded = false
    var busy = false
    var dirty = false
    var hasDraft = false
    var hasLive = false
    private(set) var revision = 0
    private var basis = ""
    private var original = Document(site: [:])
    private var started: Date?
    private var alreadyLive = false
    private var owner = ""
    private var api: API?
    private var snapshot: Document?

    var canUndo: Bool { snapshot != nil }
    var sample: Document { document.applying(choice, creator: creator, images: images) }

    func load(_ api: API) async {
      self.api = api
      await run { api in
        let page = try await api.record("/creators/me")
        let state = try await api.record(Self.path)
        guard !page.id.isEmpty, self.owner.isEmpty || self.owner == page.id,
          state["revision"].exists, state["basis"].exists
        else { throw APIError.unexpected }
        let draft = state["draft"]
        let live = state["live"]
        let images = state["images"].array.map(\.string)
        let current: Document
        if draft.exists || live.exists {
          current = Document(site: (draft.exists ? draft : live).object)
        } else {
          let theme = try await api.record("/creators/me/theme")
          let home = try await api.record("/pages/home")
          guard home["sections"].exists else { throw APIError.unexpected }
          current = Document.classic(creator: page, theme: theme, home: home, images: images)
        }
        guard current.root["format"].number == 1, current.root["pages"].array.first?.id == "home"
        else { throw APIError.unexpected }
        self.owner = page.id
        self.creator = page
        self.targets = state["targets"].array
        self.images = images
        self.revision = state["revision"].number
        self.basis = state["basis"].string
        self.hasDraft = draft.exists
        self.hasLive = live.exists
        self.history = state["history"].array
        self.templates = state["templates"].array
        self.alreadyLive = Record(Document(site: live.object).block)["visible"].bool
        self.remember(current)
        self.loaded = true
        if !self.alreadyLive && self.started == nil {
          self.started = .now
          self.event("open")
        }
      }
    }

    private func remember(_ site: Document) {
      document = site
      original = site
      dirty = false
      snapshot = nil
      choice = Document.Choice(
        variant: site.social["variant"].string.nonempty ?? "gallery",
        subpage: site.position == nil && (hasLive || hasDraft),
        slug: site.nextSlug, keep: hasLive || hasDraft)
    }
    func replace(_ next: Document) {
      snapshot = document
      document = next
      choice.variant = document.social["variant"].string.nonempty ?? "gallery"
      choice.slug = next.nextSlug
      choice.keep = true
      notice =
        "Änderungen übernommen. Die veröffentlichte Seite bleibt bis zur Freigabe unverändert."
    }
    func apply() {
      let draft = sample
      if let issue = draft.validation {
        self.issue = issue
        return
      }
      replace(draft)
      if started != nil { event("apply") }
    }
    func undo() {
      guard let snapshot else { return }
      replace(snapshot)
      self.snapshot = nil
    }
    func reset() { remember(original) }
    func cancel() {
      if started != nil {
        event("cancel")
        started = nil
      }
    }
    private func event(_ step: String) {
      guard let api else { return }
      Task { _ = try? await api.record(Self.path + "/social-events", .post, ["step": step]) }
    }

    func patch(_ action: String, name: String? = nil, id: String? = nil) async {
      if ["save", "template"].contains(action), let issue = document.validation {
        self.issue = issue
        return
      }
      await run { api in
        try await self.commit(action, api, name: name, id: id)
        if action == "template" { self.notice = "Vorlage gespeichert." }
        if action == "remove" { self.notice = "Vorlage entfernt." }
      }
    }
    private func commit(_ action: String, _ api: API, name: String? = nil, id: String? = nil)
      async throws
    {
      var fields: Document.Fields = ["revision": revision, "action": action]
      if ["save", "template"].contains(action) { fields["site"] = document.site }
      fields["name"] = name
      fields["id"] = id
      let response = try await api.record(Self.path, .patch, fields)
      guard response["revision"].number > revision else { throw APIError.unexpected }
      revision = response["revision"].number
      if response["templates"].exists { templates = response["templates"].array }
      if action == "save" {
        hasDraft = true
        remember(document)
        notice = "Entwurf gesichert."
      }
    }

    func discard() async {
      guard let api else { return }
      await run { try await self.commit("discard", $0) }
      if issue == nil {
        self.loaded = false
        await load(api)
      }
    }
    func publish(classic: Bool = false, onPublished: @escaping () -> Void) async {
      guard let api else { return }
      if !classic, let problem = document.publishingIssue(targets: targets) {
        issue = problem
        return
      }
      await run { api in
        // Before a second-factor challenge, leave the editor a retrievable draft.
        if !classic && (self.dirty || !self.hasDraft) { try await self.commit("save", api) }
        let site: Any = classic ? NSNull() as Any : self.document.site
        let response = try await api.record(
          Self.path + "/publish", .post,
          ["site": site, "basis": self.basis, "revision": self.revision])
        guard response["revision"].number > self.revision else { throw APIError.unexpected }
        self.revision = response["revision"].number
        self.basis = response["basis"].string
        self.history = response["history"].array
        self.hasLive = !classic
        if !classic {
          self.hasDraft = false
          self.remember(self.document)
          if let started = self.started, self.document.position != nil {
            self.event(Date().timeIntervalSince(started) <= 900 ? "within15" : "later")
            self.started = nil
          }
        }
        self.notice = classic ? "Die klassische Seite ist aktiv." : "Website veröffentlicht."
        onPublished()
      }
      if classic && issue == nil {
        loaded = false
        await load(api)
        if loaded { notice = "Die klassische Seite ist aktiv." }
      }
    }

    func upload(_ item: PhotosPickerItem, field: String) async {
      await run { api in
        guard let bytes = try await item.loadTransferable(type: Data.self),
          let image = UIImage(data: bytes)
        else {
          throw APIError.unexpected
        }
        let id = try await api.uploadPhoto(image, forWebsite: true)
        self.images.insert(id, at: 0)
        self.chooseImage(id, field: field)
      }
    }
    func chooseImage(_ id: String?, field: String) {
      if field == "img", document.block[field] as? String != id { document.block["alt"] = "" }
      document.block[field] = id
    }
    private func run(_ operation: (API) async throws -> Void) async {
      guard !busy, let api else { return }
      busy = true
      issue = nil
      notice = nil
      defer { busy = false }
      do { try await operation(api) } catch is CancellationError {} catch APIError.service(
        409, "page_changed")
      {
        issue =
          "Die Website hat sich inzwischen geändert. Lade den aktuellen Stand, bevor du weiterarbeitest."
      } catch APIError.service(409, "publish_incomplete") {
        issue = "Schliesse zuerst die Einrichtung deiner Creator-Seite ab."
      } catch APIError.service(422, _) {
        issue =
          "Prüfe die Seitennamen, Bildauswahl, Links, Farbkontraste und die Freigabe für dein Profil. Deine bisherige Website bleibt bestehen."
      } catch { if !Task.isCancelled { issue = error.localizedDescription } }
    }
  }
#endif
