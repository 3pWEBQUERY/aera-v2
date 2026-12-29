import SwiftUI

struct WebsiteArchiveFilter: Equatable {
  static let types = ["text", "image", "audio", "video", "file", "poll", "link"]
  static let names = [
    "text": "Text", "image": "Bild", "audio": "Audio", "video": "Video", "file": "Datei",
    "poll": "Umfrage", "link": "Link",
  ]
  var kinds = Set<String>(), status = "", access = "", year = ""
  var accessible = false
  var sort = "", search = "", tag = "", collection = "", cursor = ""
  static func hasFilters(_ url: URL?) -> Bool {
    let selection = WebsiteArchiveFilter(url)
    return !selection.search.isEmpty || !selection.tag.isEmpty || !selection.collection.isEmpty
      || !selection.cursor.isEmpty || !selection.sort.isEmpty || selection.count > 0
  }
  init(_ url: URL? = nil) {
    guard let url else { return }
    let link = FanLink(url)
    func read(_ key: String) -> String { link[key] ?? "" }
    search = String(read("suche").prefix(100))
    tag = search.isEmpty ? String(read("schlagwort").prefix(60)) : ""
    collection = search.isEmpty && tag.isEmpty ? String(read("sammlung").prefix(100)) : ""
    cursor = String(read("cursor").prefix(600))
    if ["newest", "oldest", "popular", "comments"].contains(read("sort")) { sort = read("sort") }
    kinds = Set(Self.types).intersection(read("types").components(separatedBy: ","))
    if ["unplayed", "progress", "played"].contains(read("status")) { status = read("status") }
    if ["public", "follower", "purchase"].contains(read("access"))
      || UUID(uuidString: read("access")) != nil
    {
      access = read("access")
    }
    if read("year").count == 4, let n = Int(read("year")), (1000...9999).contains(n) {
      year = String(n)
    }
    accessible = read("accessible") == "1"
  }
  var count: Int {
    kinds.count + [status, access, year].filter { !$0.isEmpty }.count + (accessible ? 1 : 0)
  }
  var parameters: [(String, String?)] {
    [
      ("archive", "1"), ("types", Self.types.filter { kinds.contains($0) }.joined(separator: ",")),
      ("status", status), ("access", access), ("accessible", accessible ? "1" : nil),
      ("year", year),
    ]
  }
}

struct WebsiteArchiveControls: View {
  @Binding var filter: WebsiteArchiveFilter
  let data: Record
  let profile: CreatorProfile
  var previewTargets: [Record]? = nil
  @State private var editing = false
  @State private var draft = WebsiteArchiveFilter()
  private var facets: Record { data["facets"] }
  var body: some View {
    HStack {
      if data["total"].exists {
        Text("\(data["total"].number) Beiträge").font(.headline).monospacedDigit()
      }
      if filter.count > 0 {
        Button("Zurücksetzen") { filter = WebsiteArchiveFilter() }.buttonStyle(.plain)
      }
      Spacer()
      if !data["popular"].array.isEmpty {
        Menu {
          ForEach(data["popular"].array, id: \.id) { post in
            if let previewTargets {
              if let safe = previewTargets.first(where: { $0.siteKey == "post:" + post.id }) {
                NavigationLink(safe.name, value: safe.siteKey)
              }
            } else {
              NavigationLink(post.name) {
                ArticleView(
                  handle: profile.creator.handle, slug: post["slug"].string, focusComments: false)
              }
            }
          }
        } label: {
          Label("Beliebteste", systemImage: "flame")
        }.fixedSize()
      }
      Button {
        draft = filter
        editing = true
      } label: {
        Label(
          "Filter",
          systemImage: filter.count > 0
            ? "line.3.horizontal.decrease.circle.fill" : "line.3.horizontal.decrease.circle")
        if filter.count > 0 { Text(String(filter.count)) }
      }.popover(isPresented: $editing) { panel }
    }.padding(.vertical, 4)
  }
  private var panel: some View {
    VStack(spacing: 0) {
      Form {
        Section("Inhalt") {
          ForEach(WebsiteArchiveFilter.types, id: \.self) { kind in
            Toggle(
              isOn: Binding(
                get: { draft.kinds.contains(kind) },
                set: { on in
                  if on { draft.kinds.insert(kind) } else { draft.kinds.remove(kind) }
                })
            ) {
              HStack {
                Text(LocalizedStringKey(WebsiteArchiveFilter.names[kind] ?? kind))
                Spacer()
                Text(String(facets["types"][kind].number)).foregroundStyle(.secondary)
              }
            }
          }
        }
        Section("Zugriff") {
          Toggle("Nur für mich zugänglich", isOn: $draft.accessible)
          Picker("Zugriff", selection: $draft.access) {
            Text("Alle").tag("")
            Text("Öffentlich").tag("public")
            Text("Follower").tag("follower")
            Text("Einzelkauf").tag("purchase")
            ForEach(profile.page["tiers"].array, id: \.id) { tier in Text(tier.name).tag(tier.id) }
          }
          Picker("Fortschritt", selection: $draft.status) {
            Text("Alle").tag("")
            Text("Nicht begonnen").tag("unplayed")
            Text("In Bearbeitung").tag("progress")
            Text("Abgeschlossen").tag("played")
          }
          Picker("Jahr", selection: $draft.year) {
            Text("Alle").tag("")
            ForEach(facets["years"].object.keys.sorted(by: >), id: \.self) { year in
              Text(year + "  ·  " + String(facets["years"][year].number)).tag(year)
            }
          }
        }
      }.formStyle(.grouped)
      Divider()
      HStack {
        Button("Zurücksetzen") { draft = WebsiteArchiveFilter() }
        Spacer()
        Button("Anwenden") {
          filter = draft
          editing = false
        }.buttonStyle(.borderedProminent).keyboardShortcut(.defaultAction)
      }.padding()
    }.frame(width: 360, height: 514)
  }
}
