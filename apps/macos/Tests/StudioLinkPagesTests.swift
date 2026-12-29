import XCTest
@testable import Ovateo

@MainActor final class StudioLinkPagesTests: XCTestCase {
    private let page = Record([
        "updated_at": "2026-01-02T00:00:00Z",
        "settings": ["intro": "Studio", "redirect_url": "https://example.test"],
        "sections": [
            ["id": UUID().uuidString, "kind": "header", "is_visible": true, "content": [String: Any]()],
            ["id": UUID().uuidString, "kind": "link", "is_visible": true,
             "content": ["title": "Blog", "url": "https://example.test/blog"]]
        ] as [[String: Any]]
    ] as [String: Any])

    func testAllLinkSubpagesPreserveSlug() throws {
        XCTAssertEqual(LinkStudioRoute.slug("Tour 2027 Zürich"), "tour-2027-zuerich")
        for part in LinkStudioPart.allCases {
            let input = StudioPageQuery("/studio/links?teil=" + part.rawValue + "&seite=tour")
            XCTAssertEqual(LinkStudioPart(rawValue: input["teil"]), part)
            XCTAssertEqual(input["seite"], "tour")
        }
        XCTAssertEqual(LinkStudioRoute.edit(""), "/pages/links")
        XCTAssertEqual(LinkStudioRoute.edit("tour"), "/pages/links?slug=tour")
        XCTAssertEqual(LinkStudioRoute.address("lina", slug: "tour")?.absoluteString, "https://lina.ovateo.com/links/tour")
        XCTAssertEqual(LinkStudioRoute.address("lina", slug: "tour", site: "https://atelier.example/")?.absoluteString,
                       "https://atelier.example/links/tour")
        XCTAssertEqual(LinkStudioRoute.address("lina", slug: "", site: "https://ignored@other.example")?.absoluteString,
                       "https://lina.ovateo.com/links")
        for invalid in ["../", "a?", "-page", "page-", "März", String(repeating: "a", count: 41)] {
            XCTAssertNil(LinkStudioRoute.address("lina", slug: invalid))
            XCTAssertThrowsError(try LinkStudioRoute.pageData(name: "Tour", slug: invalid, copying: nil))
        }
        XCTAssertEqual(try LinkStudioRoute.pageData(name: " Tour ", slug: "tour", copying: nil), ["name": "Tour", "slug": "tour"])
        XCTAssertEqual(try LinkStudioRoute.pageData(name: "Tour", slug: "tour", copying: "")["copy_from"], "")
        XCTAssertEqual(try LinkStudioRoute.pageData(name: "Tour", slug: "tour", copying: "musik")["copy_from"], "musik")
        XCTAssertThrowsError(try LinkStudioRoute.pageData(name: " ", slug: "tour", copying: nil))
        XCTAssertEqual(["standard", "pro", "premium", "business"].map(LinkStudioRoute.limit), [10, 10, 50, 100])
    }

    func testCopyAndUndoKeepUnfinishedFieldsIndependent() throws {
        let draft = LinkStudioDraft(slug: "", data: page, scope: DeskScope(nil))
        let blocks = try XCTUnwrap(draft.sections)
        let first = try XCTUnwrap(blocks.children.first)
        XCTAssertNil(LinkPageBlocks.duplicate(first, in: blocks))
        let original = try XCTUnwrap(blocks.children.last)
        let title = try XCTUnwrap(original.child("content")?.child("title"))
        title.text = "Unfertig"
        title.edited = true
        draft.capture(draft.state, time: .now.addingTimeInterval(-5))
        let duplicate = try XCTUnwrap(LinkPageBlocks.duplicate(original, in: blocks))
        XCTAssertNotEqual(duplicate.child("id")?.text, original.child("id")?.text)
        XCTAssertEqual(duplicate.child("content")?.child("title")?.text, "Unfertig")
        duplicate.child("content")?.child("title")?.text = "Kopie"
        XCTAssertEqual(title.text, "Unfertig")
        draft.capture(draft.state)
        draft.travel(undo: true)
        XCTAssertEqual(blocks.children.count, 2)
        draft.travel(undo: true)
        XCTAssertEqual(title.text, "Blog")
        XCTAssertFalse(draft.dirty)
        draft.travel(undo: false)
        draft.travel(undo: false)
        XCTAssertEqual(blocks.children.last?.child("content")?.child("title")?.text, "Kopie")
        XCTAssertTrue(blocks.children.last?.parent === blocks)
        XCTAssertEqual(try (draft.payload()["sections"] as? [[String: Any]])?.count, 3)
    }

    func testPresetsPreserveRedirectAndIntro() throws {
        let draft = LinkStudioDraft(slug: "tour", data: page, scope: DeskScope(nil))
        let settings = try XCTUnwrap(draft.settings)
        for preset in LinkAppearance.allCases {
            preset.apply(settings)
            let patch = try draft.payload()
            XCTAssertEqual(patch["updated_at"] as? String, "2026-01-02T00:00:00Z")
            XCTAssertNil(patch["sections"])
            let body = try XCTUnwrap(patch["settings"] as? [String: Any])
            XCTAssertEqual(body["intro"] as? String, "Studio")
            XCTAssertEqual(body["redirect_url"] as? String, "https://example.test")
            XCTAssertEqual(body["accent_color"] as? String ?? "", preset.style.2)
        }
    }

    func testSaveUndoUsesNewVersionAndIgnoresForeignScope() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        await session.verify()
        let path = "/v1/pages/links?slug=tour"
        transport.responses[path] = #"{"updated_at":"2026-01-03T00:00:00Z"}"#
        let foreign = LinkStudioDraft(slug: "tour", data: page, scope: DeskScope(nil))
        foreign.root.child("seo_title")?.text = "Kein Zugriff"
        await foreign.save(session)
        XCTAssertFalse(transport.calls.contains { $0.path == path })
        let draft = LinkStudioDraft(slug: "tour", data: page, scope: DeskScope(session.member))
        let field = try XCTUnwrap(draft.root.child("seo_title"))
        field.text = "Tour 2027"
        field.edited = true
        await draft.save(session)
        XCTAssertNil(draft.issue)
        XCTAssertFalse(draft.dirty)
        draft.travel(undo: true)
        XCTAssertTrue(draft.dirty)
        await draft.save(session)
        let writes = transport.calls.filter { $0.path == path && $0.method == .patch }
        XCTAssertEqual(writes.count, 2)
        let body = try Record(data: XCTUnwrap(writes.last?.body))
        XCTAssertEqual(body["updated_at"].string, "2026-01-03T00:00:00Z")
        XCTAssertTrue(body.object["seo_title"] is NSNull)
    }

    func testLocalQRCodeWithQuietZoneAndLegibleInk() throws {
        let url = try XCTUnwrap(LinkStudioRoute.address("lina", slug: "tour"))
        XCTAssertEqual(StudioLinkQR.target(url).query, "utm_source=qr")
        let code = try XCTUnwrap(StudioLinkQR(address: url, accent: "#ffffff"))
        XCTAssertEqual(code.ink, "#000000")
        XCTAssertTrue(StudioLinkQR.readable("#112233"))
        XCTAssertFalse(StudioLinkQR.readable("other"))
        XCTAssertFalse(code.cells.isEmpty)
        let range = 4..<(code.modules - 4)
        XCTAssertTrue(code.cells.allSatisfy { range.contains($0 / code.modules) && range.contains($0 % code.modules) })
        XCTAssertTrue(String(decoding: code.svg, as: UTF8.self).contains("<path"))
        XCTAssertEqual(try XCTUnwrap(code.png(scale: 4)).prefix(4), Data([137, 80, 78, 71]))
        XCTAssertNil(code.png(scale: 0))
    }
}
