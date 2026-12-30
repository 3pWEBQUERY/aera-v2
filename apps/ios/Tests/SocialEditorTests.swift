#if os(iOS)
  import XCTest
  import SwiftUI
  @testable import Ovateo

  @MainActor final class SocialEditorTests: XCTestCase {
    typealias Doc = SocialEditorDocument
    private let creator = Record([
      "name": "Mira", "handle": "mira", "id": "maker", "bio": "Kleine Auflagen",
    ])
    private let original = """
      {"format":1,"type":"classic","brand":"Mira","style":{"bg":"#ffffff","ink":"#161616","color":"#274bdd","font":"sans","r":8,"gap":28,"buttons":"pill"},
        "pages":[{"name":"Start","id":"home","slug":"","blocks":[
          {"id":"intro","kind":"hero","title":"Mira","level":1,"visible":true,"text":"Musik"},
          {"id":"old","kind":"posts","title":"Neu","visible":true},
          {"id":"menu","kind":"posts","title":"Verlinkt","visible":true},
          {"id":"manual","kind":"posts","title":"Auswahl","visible":true,"order":"manual"}]},
          {"name":"Mehr","id":"second","slug":"social","blocks":[{"id":"copy","kind":"text","title":"Info","visible":true}]}],
        "nav":[{"id":"one","target":"anchor:home:menu","label":"Menü"}],"foot":[],"article":{"forum":false}}
      """
    private func source() throws -> Doc { Doc(site: try Record(data: Data(original.utf8)).object) }
    func testAdditionalPagePreservesEntireSiteAndOldURL() throws {
      let before = try source()
      XCTAssertEqual(before.nextSlug, "social-2")
      let next = before.applying(
        .init(variant: "feed", subpage: true, slug: before.nextSlug), creator: creator, images: [])
      XCTAssertEqual(next.pages.count, 3)
      XCTAssertNil(next.validation)
      XCTAssertEqual(Record(next.pages[2])["slug"].string, "social-2")
      XCTAssertEqual(
        next.root["nav"].array.last?["target"].string, "page:" + Record(next.pages[2]).id)
      XCTAssertEqual(next.social["start"].string, "feed")
      XCTAssertEqual(Record(next.pages.first)["blocks"].array.count, 4)
      XCTAssertEqual(next.root["style"]["buttons"].string, "pill")
      XCTAssertFalse(next.root["article"]["forum"].bool)
      XCTAssertNotNil(
        before.applying(.init(subpage: true, slug: "social"), creator: creator, images: [])
          .validation)
    }
    func testHomeKeepsLinkedAndManualListsAndRestoresUnaffectedContent() throws {
      let before = try source()
      var updated = before.applying(.init(), creator: creator, images: [])
      XCTAssertEqual(updated.social["hiddenPosts"].array.map(\.string), ["old"])
      XCTAssertEqual(Record(updated.block)["level"].number, 1)
      XCTAssertFalse(Record(updated.pages[0])["blocks"].array[1]["visible"].bool)
      updated.restoreHero()
      XCTAssertNil(updated.position)
      XCTAssertTrue(NSDictionary(dictionary: updated.site).isEqual(to: before.site))
    }
    func testSwitchDoesNotWidenAccessOrChangeNames() throws {
      var draft = try source().applying(.init(), creator: creator, images: [])
      draft.tabs = [["key": "feed", "level": 2, "label": "Mitglieder"]]
      XCTAssertEqual(draft.social["start"].string, "feed")
      draft = draft.applying(.init(variant: "club", keep: false), creator: creator, images: [])
      XCTAssertEqual(draft.social["start"].string, "club")
      XCTAssertEqual(draft.social["tabs"].array[0]["level"].number, 2)
      XCTAssertEqual(draft.social["tabs"].array[0]["label"].string, "Mitglieder")
      XCTAssertEqual(draft.root["style"]["buttons"].string, "pill")
      XCTAssertEqual(draft.root["style"]["bg"].string, "#fcfaf0")
      draft.tabs.removeLast()
      XCTAssertEqual(draft.social["start"].string, "feed")
      draft.tabs.removeAll()
      XCTAssertEqual(draft.tabs.count, 1)
    }
    func testImageCropBoundariesAndValidation() throws {
      var draft = try source().applying(.init(), creator: creator, images: [])
      for n in 1...105 { draft.crop("post:\(n)", x: 10, y: 15) }
      XCTAssertEqual(draft.social["crops"].array.count, 100)
      draft.crop("post:50", x: 45, y: 60)
      XCTAssertEqual(draft.crop("post:50")?["x"].number, 45)
      draft.crop("post:50", x: 50, y: 50)
      XCTAssertNil(draft.crop("post:50"))
      draft.highlights = ["collection:album"]
      XCTAssertNotNil(draft.publishingIssue(targets: []))
      let album = Record(["key": "collection:album"])
      XCTAssertNil(draft.publishingIssue(targets: [album]))
      draft.block["img"] = UUID().uuidString
      XCTAssertNotNil(draft.publishingIssue(targets: [album]))
      draft.block["alt"] = "Studiobühne"
      draft.style["ink"] = "#ffffff"
      XCTAssertNotNil(draft.publishingIssue(targets: [album]))
      draft.style["ink"] = Doc.readable("#ffffff")
      XCTAssertNil(draft.publishingIssue(targets: [album]))
    }
    func testClassicSectionsAndMenuAreCopiedOnlyFromAllowedMedia() {
      let owner = Record(
        ["name": "Mira", "cover": ["media_id": "not-ready"], "avatar": ["media_id": "my-avatar"]]
          as [String: Any])
      let rows: [[String: Any]] = [
        [
          "kind": "header", "is_visible": true,
          "content": ["menu": [["kind": "about", "title": "Ich"]]],
        ],
        ["kind": "about", "is_visible": true, "content": ["text": "Archiv"]],
        [
          "kind": "events", "is_visible": true,
          "content": ["items": [["title": "Live", "date": "2026-12-31"]]],
        ],
      ]
      let doc = Doc.classic(
        creator: owner, theme: Record(), home: Record(["sections": rows]), images: ["my-avatar"])
      XCTAssertNil(doc.validation)
      XCTAssertEqual(doc.root["nav"].array.first?["target"].string, "anchor:home:old-about")
      let blocks = Record(doc.pages[0])["blocks"].array
      XCTAssertEqual(blocks[0]["avatar"].string, "my-avatar")
      XCTAssertFalse(blocks[0]["img"].exists)
      XCTAssertEqual(blocks[1]["text"].string, "Archiv")
      XCTAssertEqual(blocks[2]["entries"].array.first?["body"].string, "2026-12-31")
    }
    private func fixture() -> TestTransport {
      let transport = TestTransport()
      transport.responses["/v1/creators/me"] = TestTransport.creator
      transport.responses["/v1/creators/me/website"] = """
        {"revision":3,"basis":"abc","live":\(original),"draft":null,"targets":[],"images":[],"history":[],"templates":[]}
        """
      return transport
    }
    func testCommitsRecoverableDraftBeforePublishWithNewRevision() async throws {
      let transport = fixture()
      let editor = SocialEditorStore()
      await editor.load(API(transport))
      editor.apply()
      XCTAssertTrue(editor.dirty)
      XCTAssertFalse(transport.calls.contains { $0.method == .patch })
      transport.respond = { call in
        if call.method == .patch { return Data(#"{"revision":4}"#.utf8) }
        if call.path.hasSuffix("/publish") {
          return Data(#"{"revision":5,"history":[],"basis":"next"}"#.utf8)
        }
        return nil
      }
      var completed = false
      await editor.publish { completed = true }
      let patch = try XCTUnwrap(transport.calls.first { $0.method == .patch }?.body)
      let publish = try XCTUnwrap(transport.calls.first { $0.path.hasSuffix("/publish") }?.body)
      XCTAssertEqual(try Record(data: patch)["revision"].number, 3)
      XCTAssertEqual(try Record(data: publish)["revision"].number, 4)
      XCTAssertEqual(try Record(data: publish)["basis"].string, "abc")
      XCTAssertTrue(completed)
      XCTAssertFalse(editor.hasDraft)
      XCTAssertFalse(editor.dirty)
      XCTAssertEqual(editor.revision, 5)
    }
    func testStaleDraftNeverPublishesAndKeepsLocalEdits() async {
      let transport = fixture()
      let editor = SocialEditorStore()
      await editor.load(API(transport))
      editor.apply()
      transport.respond = { call in
        if call.method == .patch { throw APIError.service(409, "page_changed") }
        return nil
      }
      await editor.publish { XCTFail("Conflict must stop publishing") }
      XCTAssertEqual(editor.revision, 3)
      XCTAssertTrue(editor.dirty)
      XCTAssertNotNil(editor.issue)
      XCTAssertFalse(transport.calls.contains { $0.path.hasSuffix("/publish") })
    }
  }
#endif
