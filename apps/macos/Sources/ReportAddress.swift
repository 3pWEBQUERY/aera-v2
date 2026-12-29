import SwiftUI

struct ReportSubject: Equatable {
  let type: String, id: String, title: String
  init(_ type: String, _ id: String, _ title: String) throws {
    guard UUID(uuidString: id) != nil else { throw APIError.rejected }
    self.type = type
    self.id = id
    self.title = title
  }
  // Resolve public addresses via the Ovateo API only. Never request a pasted host.
  @MainActor static func find(_ input: String, query: FanLink, api: API) async throws
    -> ReportSubject
  {
    if let talk = query["gespraech"], let message = query["nachricht"],
      UUID(uuidString: talk) != nil, UUID(uuidString: message) != nil
    {
      let data = try await api.record("/conversations/" + talk)
      return try ReportSubject("message", message, data["creator"].name)
    }
    let address = input.trimmingCharacters(in: .whitespacesAndNewlines)
    guard address.utf16.count <= 500,
      let url = MacTextFormat.address(address.contains("://") ? address : "https://" + address),
      let host = url.host?.lowercased(), url.port == nil, !url.path.contains("\\")
    else { throw APIError.rejected }
    var parts = url.path(percentEncoded: false).split(separator: "/").map(String.init)
    guard !parts.contains("."), !parts.contains("..") else { throw APIError.rejected }
    let handle: String
    if host == Routes.host || host == "www." + Routes.host {
      guard parts.count >= 2, parts.removeFirst() == "c" else { throw APIError.rejected }
      handle = parts.removeFirst()
    } else if host.hasSuffix("." + Routes.host) {
      handle = String(host.dropLast(Routes.host.count + 1))
    } else {
      guard host.contains("."), host.utf8.count <= 253,
        host.range(of: "^[a-z0-9.-]+$", options: .regularExpression) != nil
      else { throw APIError.rejected }
      handle = try await api.record("/hosts/" + host.segment)["handle"].string
    }
    guard CreatorOptions.validHandle(handle) else { throw APIError.rejected }
    let root = "/creators/" + handle.segment
    let kind = parts.first ?? ""
    let slug = parts.dropFirst().first ?? ""
    let answer = query["kommentar"] ?? FanLink(url)["ast"] ?? FanLink(url)["nachricht"]
    if kind == "forum", parts.count == 3 {
      let thread = try await api.record(
        root + "/forums/" + slug.segment + "/threads/" + parts[2].segment)["thread"]
      guard thread.exists else { throw APIError.rejected }
      return try ReportSubject(
        answer == nil ? "forum_thread" : "forum_comment", answer ?? thread.id, thread.name)
    }
    guard parts.count <= 2 else { throw APIError.rejected }
    if kind == "chat", !slug.isEmpty, let answer {
      let list = try await api.record(root + "/forums?kind=chat")
      guard let chat = list.items.first(where: { $0["slug"].string == slug }) else {
        throw APIError.rejected
      }
      return try ReportSubject("forum_comment", answer, chat.name)
    }
    if kind == "produkt", !slug.isEmpty {
      let product = try await api.record(root + "/products/" + slug.segment)
      return try ReportSubject("product", product.id, product.name)
    }
    if kind == "beitrag", !slug.isEmpty {
      let posts = try await api.record(Routes.query(root + "/posts", [("slug", slug)]))
      guard let post = posts.items.first else { throw APIError.rejected }
      return try ReportSubject(
        query["kommentar"] == nil ? "post" : "comment", query["kommentar"] ?? post.id, post.name)
    }
    guard
      kind.isEmpty || ["links", "forum", "chat", "bundle", "kurs"].contains(kind)
        || (parts.count == 1 && WebsiteSchema.subpage(kind))
    else { throw APIError.rejected }
    let creator = try await api.record(root)["creator"]
    return try ReportSubject("creator", creator.id, creator.name)
  }
}

struct ReportAddress: View {
  let url: URL
  @Environment(Session.self) private var session
  @State private var address = ""
  @State private var subject: ReportSubject?
  @State private var loading = false
  @State private var invalid = false
  var body: some View {
    VStack(alignment: .leading, spacing: 18) {
      if let subject {
        HStack {
          Text(subject.title).font(.title.bold())
          Spacer()
          Button("Etwas anderes melden") {
            self.subject = nil
            address = ""
          }
        }
        ReportView(type: subject.type, id: subject.id).id(subject.id)
      } else {
        Text("Was möchtest du melden?").font(.title.bold())
        TextField("Adresse der Seite oder des Beitrags", text: $address).controlSize(.large)
          .onSubmit { Task { await resolve(nil) } }
        if invalid {
          Text("Unter dieser Adresse gibt es bei Ovateo nichts Öffentliches. Prüfe sie nochmals.")
            .foregroundStyle(.orange)
        }
        Button("Weiter") { Task { await resolve(nil) } }.buttonStyle(.borderedProminent).disabled(
          address.isEmpty || loading)
        if loading { ProgressView() }
        Spacer()
      }
    }.padding(24).frame(maxWidth: 740).task(id: url) {
      address = FanLink(url)["adresse"] ?? ""
      if !address.isEmpty || FanLink(url)["gespraech"] != nil { await resolve(url) }
    }
  }
  private func resolve(_ from: URL?) async {
    guard !loading else { return }
    loading = true
    invalid = false
    defer { loading = false }
    do {
      subject = try await ReportSubject.find(address, query: FanLink(from), api: session.api)
    } catch { invalid = true }
  }
}
struct RightsClaim {
  var holder = "", work = "", original = "", signature = ""
  var confirmed = false
  var payload: [String: Any]? {
    guard confirmed, holder.marketLength(1, 200), work.marketLength(1, 3000),
      signature.marketLength(1, 200),
      original.trimmedMarketText.isEmpty || MacTextFormat.address(original) != nil
    else { return nil }
    var data: [String: Any] = [
      "rights_holder": holder.trimmedMarketText, "work_description": work.trimmedMarketText,
      "signature": signature.trimmedMarketText, "good_faith_statement": true,
    ]
    data["original_url"] = original.trimmedMarketText.nonempty
    return data
  }
}
