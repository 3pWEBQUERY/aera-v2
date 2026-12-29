import SwiftUI

struct WebsitePreview: View {
  let model: WebsiteModel
  @Environment(Session.self) private var session
  @Environment(\.dismiss) private var dismiss
  @State private var role = "visitor"
  @State private var phone = false
  @State private var pageID = "home"
  @State private var fragment: String?
  @State private var data = Record()
  @State private var problem: String?
  @State private var destination: WebsiteDestination?
  private var context: WebsiteContext {
    WebsiteContext(
      site: data["site"], targets: data["targets"].array,
      profile: try? CreatorProfile.read(model.original, fallback: nil),
      episodes: model.episodes, books: model.books, preview: true)
  }
  var body: some View {
    VStack(spacing: 0) {
      HStack(spacing: 14) {
        Text("Vorschau").font(.title2.bold())
        Picker("Rolle", selection: $role) {
          Text("Besucher").tag("visitor")
          Text("Follower").tag("follower")
          ForEach(model.source.targets.filter { $0.siteKey.hasPrefix("tier:") }, id: \.siteKey) {
            tier in Text(tier.name).tag(String(tier.siteKey.dropFirst(5)))
          }
        }.frame(maxWidth: 240)
        Spacer()
        Picker("Ansicht", selection: $phone) {
          Image(systemName: "desktopcomputer").accessibilityLabel("Desktop").tag(false)
          Image(systemName: "iphone").accessibilityLabel("Mobil").tag(true)
        }.pickerStyle(.segmented).fixedSize().labelsHidden()
        Button("Schliessen") { dismiss() }.keyboardShortcut(.cancelAction)
      }.padding()
      Divider()
      ZStack {
        Color(nsColor: .windowBackgroundColor)
        if let problem {
          Retry(error: problem) { await load() }
        } else if data.exists {
          WebsiteCanvas(context: context, pageID: pageID, fragment: fragment, navigate: go)
            .frame(maxWidth: phone ? 390 : .infinity)
        } else {
          ProgressView()
        }
      }
    }.frame(
      width: min(1060, (NSScreen.main?.visibleFrame.width ?? 960) - 130),
      height: min(760, (NSScreen.main?.visibleFrame.height ?? 760) - 135)
    )
    .task(id: role) { await load() }
    .sheet(item: $destination) { item in
      WebsiteDestinationView(item: item, model: model, role: role)
    }
  }
  private func load() async {
    data = Record()
    problem = nil
    do {
      let result = try await model.preview(session, role: role)
      guard !Task.isCancelled else { return }
      pageID =
        result["site"]["pages"].array.contains(where: { $0.id == model.page.id })
        ? model.page.id : "home"
      fragment = nil
      data = result
    } catch { if !Task.isCancelled { problem = error.localizedDescription } }
  }
  private func go(_ key: String) {
    let local = WebsiteSchema.local(data["site"])
    if let ref = local.first(where: { $0.siteKey == key }),
      let id = key.split(separator: ":").dropFirst().first
    {
      pageID = String(id)
      fragment = ref["path"].string.components(separatedBy: "#").dropFirst().first
    } else {
      destination = WebsiteDestination(key: key, targets: context.targets)
    }
  }
}
struct WebsiteDestination: Identifiable {
  let key: String
  let targets: [Record]
  var id: String { key }
  var row: Record { targets.first { $0.siteKey == key } ?? Record() }
  var name: String { row.name.nonempty ?? "Vorschau" }
  func community(_ role: String) -> String? {
    let board =
      key.hasPrefix("room:")
      ? String(key.dropFirst(5))
      : row["parents"].strings.first { $0.hasPrefix("board:") }.map { String($0.dropFirst(6)) }
    guard !row["locked"].bool, let board, UUID(uuidString: board) != nil,
      key.hasPrefix("room:") || key.hasPrefix("thread:")
    else { return nil }
    var items: [(String, String?)] = []
    if key.hasPrefix("thread:") { items.append(("thread_id", String(key.dropFirst(7)))) }
    if !role.isEmpty { items += PreviewAudience(role: role).parameters.filter { $0.0 != "locale" } }
    return Routes.query("/creators/me/website/community/" + board, items)
  }
}
struct WebsiteDestinationView: View {
  let item: WebsiteDestination
  let model: WebsiteModel
  let role: String
  @Environment(\.dismiss) private var dismiss
  @State private var path = [String]()
  private func push(_ key: String) {
    if item.targets.contains(where: { $0.siteKey == key }) { path.append(key) }
  }
  var body: some View {
    NavigationStack(path: $path) {
      WebsiteReadOnly(item: item, model: model, role: role, navigate: push)
        .navigationDestination(for: String.self) { key in
          WebsiteReadOnly(
            item: WebsiteDestination(key: key, targets: item.targets), model: model, role: role,
            navigate: push)
        }.toolbar { Button("Schliessen") { dismiss() }.keyboardShortcut(.cancelAction) }
    }.frame(
      width: min(780, (NSScreen.main?.visibleFrame.width ?? 920) - 150),
      height: min(590, (NSScreen.main?.visibleFrame.height ?? 760) - 160))
  }
}
private struct WebsiteReadOnly: View {
  let item: WebsiteDestination
  let model: WebsiteModel
  let role: String
  let navigate: (String) -> Void
  private var root: String { "/creators/" + model.source.creator["handle"].string.segment }
  private var audience: PreviewAudience { PreviewAudience(role: role.nonempty ?? "visitor") }
  private var category: String { String(item.key.split(separator: ":").first ?? "") }
  private var children: [Record] {
    if category == "board" {
      return item.targets.filter { $0["parents"].strings.contains(item.key) }
    }
    let kinds = [
      "hub:chat": "room:", "hub:forum": "board:", "hub:shop": "product:", "hub:club": "tier:",
      "hub:courses": "course:",
    ]
    guard let prefix = kinds[item.key] else { return [] }
    return item.targets.filter { $0.siteKey.hasPrefix(prefix) }
  }
  var body: some View {
    Group {
      if item.row["locked"].bool {
        ContentUnavailableView("Für diese Rolle gesperrt", systemImage: "lock.fill")
      } else if let path = item.community(role) {
        conversation(path)
      } else if let kind = ["post": "posts", "product": "products", "course": "courses"][category],
        let slug = item.row["path"].string.split(separator: "/").last
      {
        FanDetail(root: root, audience: audience, target: kind, slug: String(slug))
      } else if item.key == "hub:posts" || category == "collection" {
        WebsiteArchivePreview(item: item, model: model, audience: audience, navigate: navigate)
      } else if (item.key == "hub:club" || category == "tier"),
        let profile = try? CreatorProfile.read(model.original, fallback: nil)
      {
        let options = category == "tier"
          ? Record(["view": "card", "order": "manual", "chosen": [item.key]])
          : model.site["hubs"]["club"]
        ScrollView {
          VStack(alignment: .leading, spacing: 18) {
            WebsiteOffers(
              profile: profile, area: "club", options: options, open: { _ in },
              previewTargets: item.targets)
          }.padding(20)
        }
      } else if !children.isEmpty || category == "tier" {
        let kind = category == "tier" ? "club" : String(item.key.dropFirst(4))
        let block = model.site["hubs"][kind].setting("kind", kind)
        WebsitePreviewCards(
          rows: category == "tier" ? [item.row] : children,
          block: block, model: model, targets: item.targets, navigate: navigate)
      } else {
        let row =
          category == "book"
          ? (model.books.first { $0.id == String(item.key.dropFirst(5)) } ?? item.row) : item.row
        VStack(spacing: 14) {
          if let image = WebsiteContext.photo(row["img"].string) {
            ContentPhoto(photo: image).frame(maxHeight: 245)
          }
          Text(row.name).font(.title.bold())
          Text(
            item.key.hasPrefix("url:")
              ? String(item.key.dropFirst(4)) : row.text("description", "desc", "path")
          ).textSelection(.enabled)
          if item.key == "wishlist" {
            ForEach(model.original["wishlist"].items, id: \.id) { Text($0.name) }
          }
        }.padding(24)
      }
    }.navigationTitle(item.name)
  }
  private func conversation(_ path: String) -> some View {
    MemberList(path) { data, _, _ in
      if data["thread"].exists {
        Text(data["thread"].name).font(.title2.bold())
        Text(data["thread"].text("text", "body"))
      }
      ForEach(data["messages"].array + data["comments"].array, id: \.id) { row in
        VStack(alignment: .leading, spacing: 6) {
          Text(row["author"].name).font(.headline)
          Text(row.text("body", "text", "message").nonempty ?? row["content"]["text"].string)
        }
      }
    }
  }
}

private struct WebsitePreviewCards: View {
  let rows: [Record]
  let block: Record
  let model: WebsiteModel
  let targets: [Record]
  let navigate: (String) -> Void
  var body: some View {
    let context = WebsiteContext(site: model.site, targets: targets, preview: true)
    GeometryReader { proxy in
      ScrollView {
        WebsiteCards(
          rows: rows, block: block, context: context,
          width: max(1, proxy.size.width - 40), navigate: navigate
        )
        .padding(20)
      }
    }
    .foregroundStyle(context.ink).background(context.background).colorScheme(context.scheme)
  }
}

extension WebsiteDestination {
  // A query can only narrow the role's allowed targets. Never open a live post from a preview.
  func archiveRows(_ results: [Record]) -> [Record] {
    let allowed = Dictionary(
      targets.map { ($0.siteKey, $0) }, uniquingKeysWith: { first, _ in first })
    return results.compactMap { allowed["post:" + $0.id] }
  }
  func archivePath(
    root: String, audience: PreviewAudience, filter: WebsiteArchiveFilter,
    sort: String, search: String, count: Int
  ) -> String {
    let collection = key.hasPrefix("collection:") ? String(key.dropFirst(11)) : ""
    let parameters: [(String, String?)] = [
      ("sort", sort), ("limit", String(count)), ("query", String(search.prefix(100))),
      ("collection", collection),
    ]
    return audience.path(
      root + "/posts", parameters + (collection.isEmpty ? filter.parameters : []))
  }
}

private struct WebsiteArchivePreview: View {
  let item: WebsiteDestination
  let model: WebsiteModel
  let audience: PreviewAudience
  let navigate: (String) -> Void
  @Environment(Session.self) private var session
  @State private var resource = MemberResource()
  @State private var filter = WebsiteArchiveFilter()
  @State private var search = ""
  @State private var sort = ""
  private var route: String {
    let display = PostAppearance(model.original["theme"]["post_display"])
    let root = "/creators/" + model.source.creator["handle"].string.segment
    return item.archivePath(
      root: root, audience: audience, filter: filter,
      sort: sort.nonempty ?? display.sort, search: search, count: display.count)
  }
  var body: some View {
    let article = model.site["article"]
    let layout = article.setting("view", article["list"].string.nonempty ?? "list").setting(
      "kind", "posts")
    let items = item.archiveRows(resource.rows)
    VStack(spacing: 0) {
      VStack(spacing: 10) {
        HStack {
          TextField("Beiträge durchsuchen", text: $search)
          Picker("Sortierung", selection: $sort) {
            Text("Vorgabe").tag("")
            Text("Neueste zuerst").tag("newest")
            Text("Älteste zuerst").tag("oldest")
            Text("Beliebteste").tag("popular")
            if item.key == "hub:posts" { Text("Meiste Kommentare").tag("comments") }
          }.fixedSize().labelsHidden()
          let collections = item.targets.filter { $0.siteKey.hasPrefix("collection:") }
          if item.key == "hub:posts" && !collections.isEmpty {
            Menu("Sammlung") {
              ForEach(collections, id: \.siteKey) { row in
                Button(row.name) { navigate(row.siteKey) }
              }
            }.fixedSize()
          }
        }
        if item.key == "hub:posts",
          let profile = try? CreatorProfile.read(model.original, fallback: nil)
        {
          WebsiteArchiveControls(
            filter: $filter, data: resource.value ?? Record(), profile: profile,
            previewTargets: item.targets)
        }
      }.padding()
      Divider()
      if let error = resource.problem {
        Retry(error: error) { await resource.fetch(route, session.api) }
      } else if items.isEmpty && !resource.loading {
        ContentUnavailableView("Keine Beiträge", systemImage: "doc.text")
      } else {
        WebsitePreviewCards(
          rows: items, block: layout, model: model, targets: item.targets, navigate: navigate)
      }
      if resource.loading { ProgressView().padding() }
      if resource.cursor != nil {
        Button("Mehr laden") { Task { await resource.fetch(route, session.api, more: true) } }
          .disabled(resource.loading).padding()
      }
    }
    .task(id: route) {
      if !search.isEmpty { do { try await Task.sleep(for: .milliseconds(180)) } catch { return } }
      await resource.fetch(route, session.api)
    }
  }
}
