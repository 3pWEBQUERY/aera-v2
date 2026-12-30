import SwiftUI
import XCTest

@testable import Ovateo

@MainActor final class SocialProfileTests: XCTestCase {
  private var handle = "lina"
  private var path: String { "/v1/creators/\(handle)/posts?limit=12&sort=newest" }
  private var id: String { TestTransport.id }
  private var imagePost: String {
    TestTransport.post.replacingOccurrences(
      of: #""media":[]"#,
      with:
        #""media":[{"id":"\#(id)","kind":"image","alt_text":"Atelier am Morgen"}]"#)
  }
  private var fixture: String {
    """
    {"creator":\(TestTransport.creator),"messages_enabled":true,"post_count":3,
    "website":{"aliases":{"archiv":"main"},"targets":[
    {"key":"collection:one","name":"Atelier","img":"\(id)"},
    {"key":"collection:two","name":"Privat","locked":true},
    {"key":"board:secret","locked":true},{"key":"room:restricted","locked":true}],
    "site":{"format":1,"style":{"bg":"#fffdf8","ink":"#29271f","color":"#963d27","font":"news","r":12},
    "article":{"forum":false},"pages":[{"slug":"einblicke","id":"main","blocks":[
    {"kind":"hero","visible":true,"img":"\(id)","alt":"Druckwerkstatt","focal":65,
    "title":"Lina Keller","social":{"variant":"gallery","start":"club","phoneColumns":3,"phoneFocal":31,
    "board":"board:secret","highlights":["collection:one","collection:two","collection:missing"],
    "crops":[{"post":"post:\(id)","x":28,"y":72}],
    "tabs":[{"key":"gallery"},{"key":"gallery"},{"key":"feed"},{"key":"club"},{"key":"chat"},{"key":"unknown"},{"key":"shop"}]}}]}]}}}
    """
  }
  private func layout(_ json: String) throws -> SocialLayout? {
    SocialLayout(try CreatorProfile.read(Record(data: Data(json.utf8)), fallback: nil))
  }
  func testOnlyVisiblePublishedSocialBlocks() throws {
    XCTAssertNil(try layout(#"{"creator":\#(TestTransport.creator)}"#))
    for (original, modified) in [
      (#""format":1"#, #""format":2"#), (#""visible":true"#, #""visible":false"#),
      (#""variant":"gallery""#, #""variant":"future""#),
    ] {
      XCTAssertNil(try layout(fixture.replacingOccurrences(of: original, with: modified)))
    }
  }
  func testRestrictedAndEmptyModulesCannotBeSelected() throws {
    let profile = try XCTUnwrap(layout(fixture))
    XCTAssertNil(profile.board)
    XCTAssertFalse(profile.hasDiscussion)
    XCTAssertEqual(profile.highlights.map(\.name), ["Atelier"])
    let tabs = profile.tabs(hasPosts: true)
    XCTAssertEqual(tabs.map { $0["key"].string }, ["gallery", "feed"])
    XCTAssertEqual(profile.selection("chat", tabs: tabs), "gallery")
    XCTAssertEqual(profile.selection("feed", tabs: tabs), "feed")
    XCTAssertTrue(profile.tabs(hasPosts: false).isEmpty)
    XCTAssertNil(profile.actionURL("url:javascript:alert(1)"))
    XCTAssertNil(profile.actionURL("url:http://example.org"))
    XCTAssertNotNil(profile.actionURL("url:https://example.org"))
  }
  func testSubpagesAliasesAndSafeLinks() throws {
    let profile = try XCTUnwrap(layout(fixture))
    let url = try XCTUnwrap(profile.url(tab: "feed"))
    XCTAssertEqual(url.absoluteString, "https://ovateo.com/c/lina/einblicke?ansicht=feed")
    XCTAssertTrue(profile.matches(url))
    XCTAssertTrue(
      profile.matches(try XCTUnwrap(Routes.memberLink("https://lina.ovateo.com/archiv"))))
    XCTAssertFalse(profile.matches(try XCTUnwrap(Routes.url("/c/nina/einblicke"))))
    for path in [
      "https://ovateo.com/c/lina/studio", "https://ovateo.com/c/lina/forum",
      "https://ovateo.com.evil.test/c/lina", "https://user@ovateo.com/c/lina",
      "http://lina.ovateo.com/einblicke", "https://sponsoring.ovateo.com/",
    ] {
      XCTAssertNil(SocialLink(try XCTUnwrap(URL(string: path))), path)
    }
    XCTAssertNil(SocialLink(try XCTUnwrap(Routes.url("/c/lina?ansicht=feed&ansicht=club")))?.tab)
  }
  func testSharedArchiveFiltersUseWebPrecedence() throws {
    for (query, expected) in [
      ("sammlung=design", SocialLink.Filter.collectionSlug("design")),
      ("sammlung=design&schlagwort=holz", .tag("holz")),
      ("suche=neue%20drucke&schlagwort=rot", .search("neue drucke")),
    ] {
      XCTAssertEqual(SocialLink(try XCTUnwrap(Routes.url("/c/lina?" + query)))?.filter, expected)
    }
  }
  func testCropsRespectPhoneAndLockedMedia() throws {
    let profile = try XCTUnwrap(layout(fixture))
    XCTAssertEqual(profile.cover(phone: true)?.crop?.y, 31)
    XCTAssertEqual(profile.cover(phone: false)?.crop?.y, 65)
    let post = try Record(data: Data(imagePost.utf8)).decode(Post.self)
    XCTAssertEqual(profile.galleryPhoto(post)?.crop?.x, 28)
    let restricted = imagePost.replacingOccurrences(
      of: #""has_access":true"#, with: #""has_access":false,"locked":{"cover_media_id":"\#(id)"}"#)
    let locked = try Record(data: Data(restricted.utf8)).decode(Post.self)
    XCTAssertTrue(locked.bodyText.isEmpty)
    XCTAssertEqual(profile.galleryPhoto(locked)?.url, "/v1/images/\(id)/blur")
    XCTAssertNil(profile.galleryPhoto(locked)?.crop)
  }
  func testTeamCannotEditWebsiteOrPostAsPersonalCreator() throws {
    let json = try XCTUnwrap(TestTransport().responses["/v1/me"])
    var member = try Record(data: Data(json.utf8)).decode(Member.self)
    XCTAssertEqual(member.socialEditorID, "mine")
    XCTAssertEqual(member.socialComposerID, "mine")
    member.team = Member.Team(name: "Redaktion", roles: ["editorial"], creatorId: "team")
    XCTAssertNil(member.socialEditorID)
    XCTAssertEqual(member.socialComposerID, "team")
    member.team = Member.Team(name: "Support", roles: ["support"], creatorId: "team")
    XCTAssertNil(member.socialComposerID)
    XCTAssertNil(member.socialEditorID)
  }

  func testReadableThemes() throws {
    for hex in ["#EEEEEE", "#000000", "#CC0099", "#444444", "#787878"] {
      let color = try XCTUnwrap(SocialTheme.Paint(hex))
      XCTAssertGreaterThanOrEqual(color.contrast(color.readable), 4.5)
    }
  }
  func testGalleryRendersForGuestAndMember() async throws {
    let transport = TestTransport()
    let image = try XCTUnwrap(UIImage(named: "atelier-kobalt"))
    transport.imageData["/v1/images/\(id)/display"] = try XCTUnwrap(
      image.jpegData(compressionQuality: 0.9))
    let portrait = "ae6bce52-309f-4baf-b24f-78b780fc2a48"
    transport.imageData["/v1/images/\(portrait)/display"] = try XCTUnwrap(
      UIImage(named: "mira-vale")?.jpegData(compressionQuality: 0.9))
    let illustrated = fixture.replacingOccurrences(
      of: #""kind":"hero""#, with: #""kind":"hero","avatar":"\#(portrait)""#)
    transport.responses["/v1/creators/lina"] = illustrated
    let second = TestTransport.post.replacingOccurrences(of: id, with: "b")
    let third = imagePost.replacingOccurrences(
      of: #""id":"\#(id)","slug""#, with: #""id":"c","slug""#
    ).replacingOccurrences(of: id, with: portrait)
    transport.responses[path] = #"{"items":[\#(imagePost),\#(second),\#(third)]}"#
    let session = transport.makeSession()
    let community = Community(api: session.api, shelf: session.shelf)
    let url = try XCTUnwrap(Routes.url("/c/lina/einblicke"))
    let link = try XCTUnwrap(SocialLink(url))
    let scene = try XCTUnwrap(
      UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
    let window = UIWindow(windowScene: scene)
    let previous = scene.windows.first(where: \.isKeyWindow)
    defer {
      window.isHidden = true
      previous?.makeKeyAndVisible()
    }
    for guest in [true, false] {
      transport.calls.removeAll()
      if !guest { await session.verify() }
      let root: AnyView
      if guest {
        root = AnyView(SocialVisitor(url: url, link: link, session: session, close: {}))
      } else {
        let profile = try XCTUnwrap(layout(illustrated))
        root = AnyView(
          NavigationStack {
            SocialScreen(
              layout: profile, source: url, tab: .constant("gallery"), openOffer: { _ in },
              refresh: {})
          })
      }
      let controller = UIHostingController(
        rootView: root.environment(session).environment(community))
      window.rootViewController = controller
      window.makeKeyAndVisible()
      controller.view.layoutIfNeeded()
      try await Task.sleep(for: .milliseconds(650))
      XCTAssertTrue(transport.calls.contains { $0.path == path })
      if guest {
        XCTAssertFalse(
          transport.calls.contains { $0.path.hasPrefix("/v1/library") || $0.method != .get })
      }
      let picture = UIGraphicsImageRenderer(bounds: window.bounds).image { _ in
        window.drawHierarchy(in: window.bounds, afterScreenUpdates: true)
      }
      let attachment = XCTAttachment(image: picture)
      attachment.name = guest ? "Social-Gast" : "Social-Mitglied"
      attachment.lifetime = .keepAlways
      add(attachment)
    }
  }
}
