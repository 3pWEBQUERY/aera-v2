import XCTest
@testable import Ovateo

@MainActor final class StudioLinkPreviewTests: XCTestCase {
    private func block(_ kind: String, _ id: String, _ content: [String: Any], visible: Bool = true) -> Record {
        Record(["kind": kind, "id": id, "is_visible": visible, "content": content])
    }
    private func link(_ id: String, title: String, lock: String = "") -> Record {
        block("link", id, ["title": title, "url": "https://hidden.example/" + id,
                           "layout": "half", "lock": lock, "code": "privat-123"])
    }
    private func directory(_ blocks: [Record], following: Bool = false, tools: Bool = true) -> LinkPreviewDirectory {
        let page = Record(["creator": ["following": following]])
        return LinkPreviewDirectory(blocks: blocks, page: page, posts: [], tools: tools)
    }

    func testLiveScheduleAndInvalidItems() throws {
        let at = try XCTUnwrap("2026-12-17T12:00:00Z".apiDate)
        let scheduled = [
            block("heading", "one", ["title": "Start", "from": at.ISO8601Format()]),
            block("heading", "two", ["title": "Ende", "until": at.ISO8601Format()]),
            block("heading", "three", ["title": "Später", "from": at.addingTimeInterval(1).ISO8601Format()]),
            block("heading", "four", ["title": "Privat"], visible: false),
            block("folder", "folder", ["title": "Liste", "items": [
                ["title": "Fehlt", "url": ""], ["title": "Sichtbar", "url": "https://example.test"]]]),
            block("faq", "faq", ["items": [["question": "Fehlt", "answer": ""]]]),
            block("compare", "image", ["items": [["alt": "Text"]]])
        ]
        let value = LinkPreviewDirectory(blocks: scheduled, page: Record(), posts: [], tools: true, now: at)
        XCTAssertEqual(value.groups.map(\.kind), ["heading", "folder"])
        XCTAssertEqual(value.groups.last?.entries.map { $0.data.name }, ["Sichtbar"])
        XCTAssertTrue(value.canFind)
    }

    func testLockedTargetsNeverLeakIntoPreviewOrSearch() throws {
        let blocks = [link("a", title: "Star", lock: "age"), link("b", title: "Mond", lock: "code"),
                      link("c", title: "Sonne", lock: "follow"),
                      block("booking", "booking", ["title": "Zoom", "place": "Geheimer Ort", "minutes": 40])]
        let model = directory(blocks)
        XCTAssertFalse(model.canSave)
        let rows = model.groups.flatMap(\.entries)
        XCTAssertEqual(rows.count, 4)
        for row in rows {
            XCTAssertFalse(row.data["code"].exists)
            XCTAssertFalse(row.data["url"].exists)
            XCTAssertFalse(row.data["place"].exists)
            XCTAssertFalse(row.data["host"].exists)
        }
        for words in ["privat-123", "hidden.example", "Geheimer Ort"] {
            XCTAssertTrue(model.rows(query: words, selection: .all, saved: []).isEmpty)
        }
        let follower = directory(blocks, following: true)
        XCTAssertEqual(follower.rows(query: "hidden.example", selection: .all, saved: []).first?.first?.id, "c/link")
        let redacted = block("link", "lock", ["title": "Code", "lock": "code"])
        let live = LinkPreviewDirectory(blocks: [redacted], page: Record(), posts: [], tools: true, publicPage: true)
        XCTAssertEqual(live.groups.first?.entries.first?.data.name, "Code")
        XCTAssertFalse(live.canSave)
    }

    func testAccentInsensitiveSearchAndHalfPairing() {
        let blocks = [link("a", title: "Für Zürich"), link("b", title: "Zürich"),
                      link("c", title: "FÜR ZÜRICH"), link("d", title: "Himmel")]
        let model = directory(blocks)
        XCTAssertEqual(model.rows(query: "", selection: .all, saved: []).map(\.count), [2, 2])
        let search = model.rows(query: " ZURICH   fur ", selection: .all, saved: [])
        XCTAssertEqual(search.map(\.count), [1, 1])
        XCTAssertEqual(search.compactMap { $0.first?.id }, ["a/link", "c/link"])
        XCTAssertEqual(model.count(["b/block", "not-existing"]), 1)
        let onlySaved = model.rows(query: "", selection: .saved, saved: ["b/block"])
        XCTAssertEqual(onlySaved.first?.first?.entries.first?.data.name, "Zürich")
        let plain = directory(blocks, tools: false)
        XCTAssertFalse(plain.canFind)
        XCTAssertFalse(plain.canSave)
        XCTAssertEqual(plain.rows(query: "ignore", selection: .saved, saved: []).count, 2)
    }

    func testShopOffersAndPostsBecomeSeparateFiltersWithStableIDs() throws {
        let price = ["amount_minor": 300, "currency": "CHF"] as [String: Any]
        let page = Record([
            "creator": ["default_currency": "CHF"], "tips_enabled": true,
            "products": [["id": "x", "name": "Buch"]],
            "bundles": [["id": "y", "name": "Serie"]],
            "tiers": [["id": "x", "name": "Club", "benefits": ["Jeden Monat ein Heft"]]],
            "passes": [["id": "pass", "hours": 48, "prices": [price]]]
        ] as [String: Any])
        let posts = (1...4).map { Record(["id": String($0), "title": "Beitrag " + String($0)]) }
        let value = LinkPreviewDirectory(blocks: [block("offers", "o", [:]), block("posts", "p", [:])],
                                         page: page, posts: posts, tools: true)
        XCTAssertEqual(value.filters, [.all, .offers, .shop, .posts, .saved])
        XCTAssertEqual(value.groups.map { $0.entries.count }, [3, 2, 3])
        let keys = value.groups.flatMap(\.entries).map(\.id)
        XCTAssertEqual(Set(keys).count, 8)
        let only = value.rows(query: "Heft", selection: .offers, saved: [])
        XCTAssertEqual(only.first?.first?.entries.first?.data.name, "Club")
        XCTAssertTrue(value.rows(query: "Heft", selection: .shop, saved: []).isEmpty)
    }

    func testPreviewChoicesReadOnlyAndScopeBound() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        await session.verify()
        let tier = UUID().uuidString.lowercased()
        let source = LinkPreviewSource(handle: "atelier", slug: "tour", audience: PreviewAudience(role: tier, locale: "fr"))
        XCTAssertEqual(source.profilePath, "/creators/atelier?preview_as=tier&tier_id=\(tier)&locale=fr&page=links&slug=tour")
        XCTAssertEqual(source.postsPath, "/creators/atelier/posts?preview_as=tier&tier_id=\(tier)&locale=fr&limit=3")
        transport.responses["/v1" + source.profilePath] = #"{"creator":{"handle":"atelier","following":true}}"#
        transport.responses["/v1" + source.postsPath] = #"{"items":[{"title":"Bonjour"}]}"#
        let before = transport.calls.count
        do {
            _ = try await source.load(session, scope: DeskScope(nil))
            XCTFail("Invalid workspace")
        } catch { XCTAssertEqual(error as? APIError, .rejected) }
        XCTAssertEqual(transport.calls.count, before)
        let (profile, posts) = try await source.load(session, scope: DeskScope(session.member))
        XCTAssertTrue(profile["creator"]["following"].bool)
        XCTAssertEqual(posts.first?.name, "Bonjour")
        let calls = transport.calls.dropFirst(before)
        XCTAssertTrue(calls.allSatisfy { $0.method == .get && $0.body == nil })
        XCTAssertEqual(calls.map(\.path), ["/v1" + source.profilePath, "/v1" + source.postsPath])
    }

    func testRenderUnfinishedDraftWithoutEditingOrSendingIt() throws {
        let key = UUID().uuidString.lowercased()
        let item = block("link", key, ["title": "Entwurf", "image_media_id": key, "url": "https://example.test"])
        let draft = LinkStudioDraft(slug: "", data: Record(["sections": [item.raw]]), scope: DeskScope(nil))
        let field = try XCTUnwrap(draft.sections?.children.first)
        let state = draft.state
        let copy = try XCTUnwrap(LinkPreviewDirectory.materialize(field))
        XCTAssertEqual(copy["content"]["image"]["url"].string, "/v1/images/\(key)/display")
        XCTAssertEqual(draft.state, state)
        XCTAssertFalse(draft.dirty)
        field.child("content")?.child("title")?.text = ""
        XCTAssertNil(LinkPreviewDirectory.materialize(field))
    }
}
