import SwiftUI
import XCTest

@testable import Ovateo

@MainActor private func websiteFixture() -> TestTransport {
  let api = TestTransport()
  let uuid = TestTransport.id
  let creator = """
    {"id":"mine","handle":"atelier","name":"Atelier Kobalt","bio":"Siebdruck, Papier und Geschichten aus meiner Werkstatt in Basel.","cover":{"media_id":"\(uuid)","url":"/v1/images/\(uuid)/display"}}
    """
  api.responses["/v1/creators/me"] = creator
  api.responses["/v1/creators/me/theme"] =
    ##"{"layout":"split","background_color":"#f9f8f5","text_color":"#162031","font":"newsreader","accent_color":"#3552cb"}"##
  api.responses["/v1/pages/home"] = """
    {"sections":[{"kind":"header","is_visible":true,"content":{"title":"Farbe trifft Papier"}},
    {"kind":"posts","is_visible":true,"content":{"title":"Aus der Werkstatt"}},
    {"kind":"about","is_visible":true,"content":{"title":"Mein Atelier"}},
    {"kind":"events","is_visible":true,"content":{"items":[{"title":"Offene Werkstatt","date":"2027-02-22"}]}}]}
    """
  api.responses["/v1/creators/atelier?preview_as=visitor"] = "{\"creator\":\(creator)}"
  api.responses["/v1/creators/atelier"] = "{\"creator\":\(creator)}"
  api.responses["/v1/creators/me/website"] = """
    {"revision":4,"basis":"stand","images":["\(uuid)"],"templates":[],"draft":null,"live":null,"history":[],
    "targets":[{"key":"hub:posts","title":"Beiträge","path":"/beitraege","group":"Bereiche"},
    {"key":"hub:shop","title":"Shop","path":"/shop","group":"Bereiche"},
    {"key":"post:\(uuid)","title":"Drei Millimeter daneben","path":"/beitrag/druck","img":"08a2a312-3e13-7e25-aafb-0ffbbf36f62c","group":"Beiträge","likes":12,"comments":4},
    {"key":"post:bd539f77-51a9-4ca7-92fe-a3dfb6f7ef57","title":"Kobalt auf warmem Papier","path":"/beitrag/kobalt","img":"09a2a312-3e13-7e25-aafb-0ffbbf36f62c","group":"Beiträge","likes":3,"comments":14}]}
    """
  for (id, name) in [
    (uuid, "atelier-kobalt"), ("08a2a312-3e13-7e25-aafb-0ffbbf36f62c", "weg-beitrag"),
    ("09a2a312-3e13-7e25-aafb-0ffbbf36f62c", "atelier-kobalt-hoch"),
  ] {
    if let url = PlatformCatalog.media("/beispiele/" + name + ".jpg") {
      api.imageData["/v1/images/" + id + "/display"] = try? Data(contentsOf: url)
    }
  }
  return api
}

@MainActor final class WebsiteTests: XCTestCase {
  func testRoutesAndReservedNames() throws {
    XCTAssertEqual(MacNavigation.studioTool("/studio/website")?.path, "/creators/me/website")
    XCTAssertEqual(MacNavigation.studioTool("/studio/werben")?.path, "/referrals")
    XCTAssertEqual(MacNavigation.studioTool("/studio/angebote")?.path, "/studio/angebote")
    for slug in ["ausstellung", "shop", "kurse", "mitgliedschaft", "beitraege", "kontakt-2027"] {
      for prefix in ["https://atelier.ovateo.com/", "https://ovateo.com/c/atelier/"] {
        let url = try XCTUnwrap(Routes.memberLink(prefix + slug))
        XCTAssertTrue(MacLinks.accepts(url))
        XCTAssertTrue(LinkedContent.contentWidth(for: url).isInfinite)
      }
    }
    for name in [
      "konto", "studio", "admin", "%2e%2e", "api", "two--names", "UPPER", "sso/invalid", "seite",
      "x/../y", String(repeating: "n", count: 61),
    ] {
      XCTAssertFalse(WebsiteSchema.validSlug(name), name)
      XCTAssertNil(Routes.memberLink("https://ovateo.com/c/atelier/" + name), name)
    }
  }
  func testAllWebsitePresetsUseSharedContract() async throws {
    let transport = websiteFixture()
    let model = WebsiteModel()
    let session = transport.makeSession()
    await session.verify()
    await model.load(session)
    XCTAssertTrue(model.ready, model.problem ?? "")
    XCTAssertFalse(model.dirty)
    XCTAssertEqual(model.site["style"]["font"].string, "news")
    XCTAssertEqual(model.page["blocks"].array.first?.name, "Farbe trifft Papier")
    XCTAssertNil(WebsiteSchema.issue(model.site, targets: model.source.targets, publish: true))
    let types = WebsiteSchema.config["templates"].strings
    let kinds = WebsiteSchema.config["blockKinds"].strings
    XCTAssertEqual(types.count, 17)
    XCTAssertEqual(kinds.count, 19)
    let hero = try XCTUnwrap(WebsiteSchema.homeHero(model.site))
    let contact = model.pageBinding.element("blocks", id: hero.id)
    contact.write("showFollow", false)
    contact.write("showMessage", true)
    contact.write("contactPosition", "title")
    contact.write("contactAlign", "center")
    var docs = types.map { model.source.preset($0, on: model.site).raw }
    for (i, type) in types.enumerated() {
      let site = Record(docs[i])
      XCTAssertEqual(site["type"].string, type)
      XCTAssertNil(WebsiteSchema.issue(site, targets: model.source.targets, publish: false))
      if type != "empty" {
        let current = try XCTUnwrap(WebsiteSchema.homeHero(site))
        XCTAssertEqual(WebsiteSchema.contactPosition(site: site, block: current), "title")
        XCTAssertEqual(current["contactAlign"].string, "center")
        XCTAssertFalse(current.flag("showFollow"))
        XCTAssertTrue(
          site["pages"].array.first?["blocks"].array.contains { $0.name == "Farbe trifft Papier" }
            == true)
      }
    }
    model.pageBinding.write("blocks", kinds.map { model.source.block($0).raw })
    model.binding.field("hubs").field("club", initial: Record(["view": "slider"])).write("cols", 3)
    model.binding.field("article").field("gift").write("months", 3)
    model.addPage("Über den Siebdruck")
    model.pageBinding.write("blocks", [model.source.block("text").setting("text", "Papier").raw])
    docs.append(model.site.raw)
    let file = FileManager.default.temporaryDirectory.appendingPathComponent("ovateo-websites.json")
    try JSONSerialization.data(withJSONObject: docs).write(to: file, options: .atomic)
    XCTAssertTrue(transport.calls.allSatisfy { $0.method == .get })
  }
  func testLocalPageAndAnchorEdits() async throws {
    let transport = websiteFixture()
    let model = WebsiteModel()
    let session = transport.makeSession()
    await session.verify()
    await model.load(session)
    let post = try XCTUnwrap(model.page["blocks"].array.first { $0.siteKind == "posts" })
    model.addPage("Ätzung & Öl")
    XCTAssertEqual(model.page["slug"].string, "atzung-ol")
    let page = model.page
    model.pageID = "home"
    model.move(post, to: page.id)
    XCTAssertEqual(model.page.id, page.id)
    XCTAssertTrue(
      model.site["nav"].array.contains {
        $0["target"].string == "anchor:" + page.id + ":" + post.id
      })
    model.undo()
    XCTAssertTrue(
      model.site["nav"].array.contains { $0["target"].string == "anchor:home:" + post.id })
    model.redo()
    model.removePage()
    XCTAssertEqual(model.pages.count, 1)
    XCTAssertFalse(model.site["nav"].array.contains { $0["target"].string.contains(page.id) })
    model.undo()
    let wrapper = Record(
      [
        "site": model.site.raw, "aliases": ["alt": page.id],
        "targets": model.source.targets.map(\.raw),
      ] as [String: Any])
    XCTAssertEqual(WebsiteSchema.resolve(wrapper, "alt"), "page:" + page.id)
    XCTAssertEqual(WebsiteSchema.resolve(wrapper, "beitraege"), "hub:posts")
    XCTAssertNil(WebsiteSchema.resolve(wrapper, "unbekannt"))
    XCTAssertTrue(transport.calls.allSatisfy { $0.method == .get })
  }
  func testDraftPreviewTemplatePublishAndConflict() async throws {
    let transport = websiteFixture()
    let model = WebsiteModel()
    let session = transport.makeSession()
    await session.verify()
    await model.load(session)
    var version = 4
    transport.respond = { call in
      guard call.method != .get else { return nil }
      let data = try Record(data: XCTUnwrap(call.body))
      if call.path.hasSuffix("/preview") {
        XCTAssertEqual(data["preview_as"].string, "tier")
        XCTAssertEqual(data["tier_id"].string, TestTransport.id)
        XCTAssertFalse(data["basis"].exists)
        return try Record(["site": data["site"].raw, "targets": [Any]()]).data()
      }
      XCTAssertEqual(data["revision"].number, version)
      if call.path.hasSuffix("/publish") {
        XCTAssertEqual(data["basis"].string, "stand")
        XCTAssertEqual(call.method, .post)
      } else {
        XCTAssertEqual(call.method, .patch)
      }
      version += 1
      return try Record(["revision": version, "basis": "stand"] as [String: Any]).data()
    }
    model.binding.write("brand", "Papier")
    await model.send(.save, session)
    XCTAssertFalse(model.dirty)
    XCTAssertEqual(model.state["draft"]["brand"].string, "Papier")
    await model.send(.template("Frühjahr"), session)
    _ = try await model.preview(session, role: TestTransport.id)
    XCTAssertEqual(version, 6)
    await model.send(.publish, session)
    XCTAssertEqual(model.state["live"]["brand"].string, "Papier")
    await model.send(.classic, session)
    XCTAssertFalse(model.state["live"].exists)
    model.binding.write("brand", "Neuer Entwurf")
    transport.respond = { _ in throw APIError.service(409, "page_changed") }
    await model.send(.save, session)
    XCTAssertTrue(model.conflict)
    XCTAssertTrue(model.dirty)
    XCTAssertEqual(model.site["brand"].string, "Neuer Entwurf")
    let n = transport.calls.count
    await model.send(.publish, session)
    XCTAssertEqual(transport.calls.count, n)
  }
  func testPublicationGuardsAndOrdering() async throws {
    let transport = websiteFixture()
    let model = WebsiteModel()
    let session = transport.makeSession()
    await session.verify()
    await model.load(session)
    let b = model.source.block("posts")
    let entries = WebsiteSchema.entries(b.setting("order", "popular"), model.source.targets)
    XCTAssertEqual(entries.first?["likes"].number, 12)
    XCTAssertEqual(
      WebsiteSchema.entries(b.setting("order", "discussed"), model.source.targets).first?[
        "comments"
      ].number, 14)
    let manual = b.setting("order", "manual").setting("chosen", entries.reversed().map(\.siteKey))
    XCTAssertEqual(
      WebsiteSchema.entries(manual, model.source.targets).map(\.name),
      entries.reversed().map(\.name))
    model.binding.field("style").write("ink", model.site["style"]["bg"].string)
    await model.send(.publish, session)
    XCTAssertNotNil(model.problem)
    model.undo()
    model.addPage("Shop")
    XCTAssertNotEqual(model.page["slug"].string, "shop")
    await model.send(.publish, session)
    XCTAssertTrue(transport.calls.allSatisfy { $0.method == .get })
    XCTAssertFalse(WebsiteSchema.validDate("2026-02-30"))
    XCTAssertTrue(WebsiteSchema.validDate("2028-02-29"))
  }
  func testArchivePreviewUsesOnlyPermittedRoleTargets() throws {
    let id = TestTransport.id
    let preview = WebsiteDestination(
      key: "hub:posts",
      targets: [
        Record(["key": "post:" + id, "title": "Zugänglich"]),
        Record(["key": "post:locked", "title": "Geschützt", "locked": true] as [String: Any]),
      ])
    let rows = preview.archiveRows([
      Record(["id": "unknown"]), Record(["id": "locked", "excerpt": "Privat"]), Record(["id": id]),
    ])
    XCTAssertEqual(rows.map(\.siteKey), ["post:locked", "post:" + id])
    XCTAssertTrue(rows[0]["locked"].bool)
    XCTAssertFalse(rows[0]["excerpt"].exists)
    let filter = WebsiteArchiveFilter(Routes.url("/c/abc/beitraege?types=video&status=progress"))
    let path = preview.archivePath(
      root: "/creators/abc", audience: PreviewAudience(role: id),
      filter: filter, sort: "popular", search: "A+B", count: 12)
    for component in [
      "preview_as=tier", "tier_id=" + id, "query=A%2BB", "archive=1", "status=progress",
      "types=video",
    ] {
      XCTAssertTrue(path.contains(component), path)
    }
    XCTAssertTrue(WebsiteArchiveFilter.hasFilters(Routes.url("/c/atelier?year=2025")))
    XCTAssertTrue(WebsiteArchiveFilter.hasFilters(Routes.url("/c/atelier?sort=popular")))
    XCTAssertFalse(WebsiteArchiveFilter.hasFilters(Routes.url("/c/atelier?sort=unknown")))
  }
  func testResponsiveWebsiteColumns() {
    XCTAssertEqual(OfferGrid.Metrics(width: 1240, count: 8, columnLimit: 2).columns, 2)
    XCTAssertEqual(OfferGrid.Metrics(width: 380, count: 8, columnLimit: 3).columns, 1)
    XCTAssertEqual(OfferGrid.Metrics(width: 1240, count: 1, columnLimit: 4).columns, 1)
  }
  func testArchiveAndCommunityLinks() throws {
    let filter = WebsiteArchiveFilter(
      Routes.url(
        "/c/atelier/beitraege?sort=comments&types=audio,video,admin&access=follower&accessible=1&status=progress&year=2025&suche=rot"
      ))
    XCTAssertEqual(filter.kinds, ["audio", "video"])
    XCTAssertEqual(filter.count, 6)
    XCTAssertEqual(filter.search, "rot")
    XCTAssertEqual(filter.sort, "comments")
    let room = "room:" + TestTransport.id
    let item = WebsiteDestination(key: room, targets: [Record(["key": room])])
    XCTAssertEqual(
      item.community("visitor"),
      "/creators/me/website/community/" + TestTransport.id + "?preview_as=visitor")
    XCTAssertNil(
      WebsiteDestination(
        key: room, targets: [Record(["key": room, "locked": true] as [String: Any])]
      ).community("visitor"))
  }
  func testReportsOnlyResolveAgainstOwnAPI() async throws {
    let transport = websiteFixture()
    let s = transport.makeSession()
    await s.verify()
    transport.responses["/v1/creators/lina/posts?slug=druck"] =
      "{\"items\":[\(TestTransport.post)]}"
    let subject = try await ReportSubject.find(
      "lina.ovateo.com/beitrag/druck", query: FanLink(nil), api: s.api)
    XCTAssertEqual(subject.type, "post")
    XCTAssertEqual(subject.id, TestTransport.id)
    let id = TestTransport.id
    transport.responses["/v1/conversations/" + id] = "{}"
    let message = try await ReportSubject.find(
      "", query: FanLink(Routes.url("/melden?gespraech=" + id + "&nachricht=" + id)), api: s.api)
    XCTAssertEqual(message.type, "message")
    var claim = RightsClaim(
      holder: "A", work: "B", original: "javascript:1", signature: "C", confirmed: true)
    XCTAssertNil(claim.payload)
    claim.original = "https://example.com/1"
    XCTAssertNotNil(claim.payload)
    claim.confirmed = false
    XCTAssertNil(claim.payload)
    XCTAssertTrue(transport.calls.allSatisfy { $0.method == .get })
  }
}
extension ProfilePresentationTests {
  func testNativeWebsiteWindows() async throws {
    let api = websiteFixture()
    let model = WebsiteModel()
    let session = api.makeSession()
    await session.verify()
    await model.load(session)
    let save = ProcessInfo.processInfo.environment["OVATEO_CREATOR_PREVIEWS"] == "1"
    try await show(
      AnyView(WebsiteWorkspace(model: model)), session: session, name: "website-studio",
      width: 1080, save: save, height: 700)
    try await show(
      AnyView(WebsiteWorkspace(model: model)), session: session, name: "website-studio-compact",
      width: 570, save: save, dark: true, height: 624)
    try await show(
      AnyView(PlatformHome()), session: session, name: "website-home", width: 1000, save: save,
      height: 694)
    let data = model.original.setting(
      "website", ["site": model.site.raw, "targets": model.source.targets.map(\.raw)])
    let profile = try CreatorProfile.read(data, fallback: nil)
    for width in [420, 1040] {
      try await show(
        AnyView(
          WebsiteLive(
            profile: profile, slug: "", source: nil, episodes: [], openOffer: { _ in },
            showProfile: {})), session: session, name: "website-\(width)", width: CGFloat(width),
        save: save, dark: width < 500, height: 720)
    }
  }
}
