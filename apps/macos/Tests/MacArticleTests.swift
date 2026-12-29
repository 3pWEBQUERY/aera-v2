import SwiftUI
import XCTest
@testable import Ovateo

@MainActor final class MacArticleTests: XCTestCase {
    private func fixture() throws -> Record {
        try Record(data: Data(TestTransport.post.utf8))
            .setting("creator_id", "c")
            .setting("comments_enabled", true)
            .setting("offer", ["state":"open","giftable":true,"currency":"CHF"])
            .setting("related", [["id":"product","title":"Art Book"]])
    }

    private func article(_ row: Record, style: [String:Any] = [:], targets: [[String:Any]] = []) throws -> ArticleContent {
        let post = try row.decode(Post.self)
        let creator = Creator(id: "c", handle: "lina", name: "Lina")
        let website: [String:Any] = ["site":["article":style], "targets":targets]
        let profile = CreatorProfile(creator: creator, page: Record(["website":website]))
        return ArticleContent(post: post, row: row, profile: profile, collections: [], recommendations: Record())
    }

    func testArticleRequestsPublishedPageCollectionsAndRecommendedPosts() async throws {
        let transport = TestTransport()
        transport.responses["/v1/creators/lina?locale=fr"] = """
            {"creator":\(TestTransport.creator),"website":{"site":{"article":{"width":"full","byline":false,"forum":false,"related":false}}}}
            """
        transport.responses["/v1/creators/lina/collections?limit=100"] = """
            {"items":[{"id":"series","kind":"series","post_ids":["other","\(TestTransport.id)"]},{"id":"unrelated","post_ids":["other"]}]}
            """
        let body = String(decoding: try fixture().data(), as: UTF8.self)
        transport.responses["/v1/creators/lina/posts?slug=druck&recommendations=1"] = """
            {"items":[\(body)],"recommendations":{"similar":[{"key":"post:a","path":"/beitrag/a"}],"popular":[{"key":"post:b","path":"/beitrag/b"}]}}
            """
        let content = try await ArticleContent.load(api: API(transport), handle: "lina", slug: "druck", locale: "fr")
        XCTAssertEqual(content.width, 1250)
        XCTAssertFalse(content.style.flag("byline"))
        XCTAssertFalse(content.discussion)
        XCTAssertTrue(content.products.isEmpty)
        XCTAssertEqual(content.collections.map(\.id), ["series"])
        XCTAssertEqual(content.cards("similar").map(\.siteKey), ["post:a"])
        XCTAssertEqual(content.cards("popular").map(\.siteKey), ["post:b"])
        XCTAssertTrue(transport.calls.allSatisfy { $0.method == .get })
    }

    func testDefaultsAllowRelatedShopDiscussionAndGiftOnlyForOpenOffer() throws {
        let row = try fixture()
        let content = try article(row)
        XCTAssertEqual(content.width, 720)
        XCTAssertTrue(content.discussion)
        XCTAssertEqual(content.products.first?.item.id, "product")
        XCTAssertTrue(content.postGift)
        XCTAssertFalse(try article(row.setting("has_access", false)).discussion)
        XCTAssertFalse(try article(row.setting("comments_enabled", false)).discussion)
        let ended = row.setting("offer", ["giftable":true, "state":"ended", "currency":"CHF"] as [String:Any])
        XCTAssertFalse(try article(ended).postGift)
        XCTAssertEqual(try article(row, style: ["width":"narrow"]).width, 610)
    }

    func testBlockAccessAndPublicClipRestrictions() throws {
        let blocks: [[String:Any]] = [["id":"public","is_locked":false],["id":"paid","is_locked":true]]
        let row = try fixture().setting("blocks", blocks)
        XCTAssertEqual(ArticleContent.visibleBlocks(row).map(\.id), ["public", "paid"])
        XCTAssertEqual(ArticleContent.visibleBlocks(row.setting("has_access", false)).map(\.id), ["public"])
        XCTAssertEqual(ArticleContent.visibleBlocks(row.setting("has_access", nil)).map(\.id), ["public"])
        let preview = "/v1/media/" + TestTransport.id + "/preview"
        let locked = try fixture().setting("has_access",false)
        let good = locked.setting("locked", ["preview_clip_url": Routes.origin + preview])
        XCTAssertEqual(try article(good).clip?.absoluteString, Routes.origin + preview)
        for value in ["https://example.com" + preview, Routes.origin + "/v1/media/" + TestTransport.id + "/link",
                      Routes.origin + "/v1/media/other/preview", "file:///etc/test"] {
            XCTAssertNil(try article(locked.setting("locked", ["preview_clip_url":value])).clip)
        }
    }

    func testFallbackRecommendationsUseSharedCollectionTagsAndPopularity() throws {
        let targets: [[String:Any]] = [
            ["key":"post:"+TestTransport.id, "title":"Druck und Farbe", "parents":["collection:a"], "tags":["Print"]],
            ["key":"post:c", "title":"Farbe", "likes":45, "path":"/beitrag/c"],
            ["key":"post:b", "tags":["print"], "likes":2, "path":"/beitrag/b"],
            ["key":"post:a", "parents":["collection:a"], "likes":4, "path":"/beitrag/a"],
            ["key":"product:d", "title":"Druck", "likes":1000, "path":"/produkt/d"]
        ]
        let content = try article(fixture(), targets: targets)
        XCTAssertEqual(content.cards("similar").map(\.siteKey), ["post:a","post:b","post:c"])
        XCTAssertEqual(content.cards("popular").map(\.siteKey), ["post:c","post:a","post:b"])
    }

    func testMembershipGiftSelectionNeverSubstitutesRemovedOrUnavailableTier() {
        let prices = [["billing_interval":"month","currency":"EUR"],["billing_interval":"month","currency":"CHF"]]
        let normal: [String:Any] = ["id":"normal","status":"published","giftable":true,"prices":prices]
        var limited = normal
        limited["id"] = "limited"
        limited["member_limit"] = 12
        func gift(_ config: [String:Any]) -> ArticleGift? {
            let page: [String:Any] = ["creator":["default_currency":"CHF"],"tiers":[limited,normal],
                                     "website":["site":["article":["gift":config]]]]
            return ArticleGift(page: Record(page))
        }
        XCTAssertNil(gift(["visible":false]))
        XCTAssertNil(gift(["tier":"removed"]))
        XCTAssertNil(gift(["tier":"limited"]))
        XCTAssertEqual(gift([:])?.item.id, "normal")
        XCTAssertEqual(gift([:])?.price["currency"].string, "CHF")
        XCTAssertEqual(gift([:])?.months, 3)
        let chosen = gift(["tier":"normal","text":"  Gemeinsam lesen  ","months":6,"image":TestTransport.id])
        XCTAssertEqual(chosen?.title, "Gemeinsam lesen")
        XCTAssertEqual(chosen?.months, 6)
        XCTAssertEqual(chosen?.image?.path, "/v1/images/" + TestTransport.id + "/display")
        XCTAssertNil(gift(["image":TestTransport.id,"showImage":false])?.image)
    }
}
