import XCTest
@testable import Ovateo

@MainActor final class DiscussionTests: XCTestCase {
    private let path = "/v1/posts/p/comments"

    func testRepliesAddressTheSelectedMemberAndSurviveFailure() async throws {
        let transport = TestTransport()
        let api = transport.makeSession().api
        let thread = Discussion()
        transport.responses[path] = """
        {"viewer":{"may_write":true,"needs_name":true},"items":[
        {"id":"root","author":{"name":"Ada"},"pinned":true},{"id":"child","parent_id":"root","author":{"name":"Eva"}},
        {"id":"other","body":"Ein anderes Thema"}]}
        """
        await thread.load("p", count: 3, api: api)
        thread.reply = try XCTUnwrap(thread.rows.first { $0.id == "child" })
        thread.draft = "  Danke! "
        XCTAssertFalse(thread.canSubmit)
        thread.authorName = " Tom "
        XCTAssertTrue(thread.canSubmit)
        transport.failures[path] = .service(503, nil)
        let failed = await thread.send(api)
        XCTAssertFalse(failed)
        XCTAssertEqual(thread.reply?.id, "child")
        XCTAssertEqual(thread.text, "Danke!")
        transport.failures[path] = nil
        transport.responses[path] = #"{"id":"posted","parent_id":"root","reply_to":{"name":"Eva"},"mine":true,"body":"Danke!"}"#
        let sent = await thread.send(api)
        XCTAssertTrue(sent)
        let call = try XCTUnwrap(transport.calls.last)
        XCTAssertEqual(call.method, .post)
        let body = try Record(data: XCTUnwrap(call.body))
        XCTAssertEqual(body["body"].string, "Danke!")
        XCTAssertEqual(body["author_name"].string, "Tom")
        XCTAssertEqual(body["parent_id"].string, "child")
        XCTAssertEqual(thread.rows.map(\.id), ["root", "child", "posted", "other"])
        XCTAssertFalse(thread.needsName)
        XCTAssertEqual(thread.count, 4)
        XCTAssertNil(thread.reply)
        XCTAssertTrue(thread.draft.isEmpty)
        XCTAssertEqual(thread.scrollTo, "posted")
        let mine = try XCTUnwrap(thread.rows.first { $0.id == "posted" })
        transport.responses["/v1/comments/posted"] = #"{"id":"posted","mine":true,"body":"Geändert","edited":true,"parent_id":"root"}"#
        try await thread.edit(mine, text: "Geändert", api: api)
        XCTAssertEqual(transport.calls.last?.method, .patch)
        XCTAssertEqual(thread.rows[2]["body"].string, "Geändert")
        await thread.remove(mine, api: api)
        XCTAssertEqual(transport.calls.last?.method, .delete)
        XCTAssertEqual(thread.rows.map(\.id), ["root", "child", "other"])
        XCTAssertEqual(thread.count, 3)
    }

    func testPhotoOnlyCommentUsesCommunityScopeAndKeepsFailedDraft() async throws {
        let transport = TestTransport()
        let api = transport.makeSession().api
        let thread = Discussion()
        transport.responses[path] = #"{"viewer":{"may_write":true},"items":[]}"#
        await thread.load("p", count: 0, api: api)
        let photo = try XCTUnwrap(UIImage(named: "atelier-kobalt"))
        thread.attachments = [.init(image: photo)]
        XCTAssertTrue(thread.canSubmit)
        transport.failures["/v1/media"] = .service(503, nil)
        let sent = await thread.send(api)
        XCTAssertFalse(sent)
        let request = try XCTUnwrap(transport.calls.last)
        XCTAssertEqual(request.path, "/v1/media")
        let fields = try Record(data: XCTUnwrap(request.body))
        XCTAssertEqual(fields["post_id"].string, "p")
        XCTAssertEqual(fields["purpose"].string, "community")
        XCTAssertEqual(thread.attachments.count, 1)
        XCTAssertFalse(transport.calls.contains { $0.path == path && $0.method == .post })
        thread.attachments[0].mediaID = TestTransport.id
        transport.responses[path] = #"{"id":"image","mine":true,"body":""}"#
        let success = await thread.send(api)
        XCTAssertTrue(success)
        let posted = try Record(data: XCTUnwrap(transport.calls.last?.body))
        XCTAssertEqual(posted["media_ids"].array.map(\.string), [TestTransport.id])
        XCTAssertTrue(thread.attachments.isEmpty)
        XCTAssertNil(thread.issue)
    }

    func testReadOnlyAndPagination() async throws {
        let transport = TestTransport()
        let api = transport.makeSession().api
        let thread = Discussion()
        transport.responses[path] = #"{"viewer":{"may_write":false},"items":[{"id":"one"}],"next_cursor":"abc"}"#
        await thread.load("p", count: 2, api: api)
        thread.draft = "Hallo"
        let sent = await thread.send(api)
        XCTAssertFalse(sent)
        XCTAssertFalse(transport.calls.contains { $0.method != .get })
        transport.responses[path + "?cursor=abc"] = #"{"viewer":{"may_write":true},"items":[{"id":"one"},{"id":"two"}]}"#
        await thread.load("p", count: 2, api: api, more: true)
        XCTAssertEqual(thread.rows.map(\.id), ["one", "two"])
        XCTAssertTrue(thread.canSubmit)
        thread.draft = String(repeating: "a", count: 2001)
        XCTAssertFalse(thread.canSubmit)
        transport.responses["/v1/comments/two"] = #"{"id":"two","reactions":[{"emoji":"🔥","count":1,"mine":true}]}"#
        let second = try XCTUnwrap(thread.rows.last)
        await thread.toggle("🔥", on: second, api: api)
        XCTAssertTrue(transport.calls.contains { $0.method == .put && $0.path == "/v1/comments/two/reaction" })
        let updated = try XCTUnwrap(thread.rows.last)
        XCTAssertEqual(updated["reactions"].array.first?["mine"].bool, true)
        await thread.toggle("🔥", on: updated, api: api)
        XCTAssertTrue(transport.calls.contains { $0.method == .delete && $0.path.hasPrefix("/v1/comments/two/reaction?emoji=") })
    }

    func testLockedPicturesUseOnlyServerApprovedPreview() throws {
        func post(_ lock: String) throws -> Post {
            let raw = TestTransport.post
                .replacingOccurrences(of: #""has_access":true"#, with: "\"has_access\":false,\"locked\":" + lock)
                .replacingOccurrences(of: #""media":[]"#, with: #""media":[{"id":"secret","kind":"image"}]"#)
            return try Record(data: Data(raw.utf8)).decode(Post.self)
        }
        let locked = try post("""
            {"blurred_images":[{"media_id":"\(TestTransport.id)","width":600,"height":400}],
            "cheapest_offer":{"kind":"purchase","price":{"currency":"CHF","amount_minor":1900}}}
            """)
        XCTAssertEqual(locked.locked?.preview?.path, "/v1/images/\(TestTransport.id)/blur")
        XCTAssertEqual(locked.locked?.aspect, 1.5)
        XCTAssertNil(locked.cover)
        XCTAssertTrue(locked.bodyText.isEmpty)
        XCTAssertTrue(locked.locked?.cheapestOffer?.price?.label.contains("CHF") == true)
        XCTAssertNil(try post("{}").locked?.preview)
        XCTAssertNil(try post(#"{"cover_media_id":"../../secret/display"}"#).locked?.preview)
        let cover = try post("{\"cover_media_id\":\"\(TestTransport.id)\"}")
        XCTAssertEqual(cover.locked?.preview?.path, locked.locked?.preview?.path)
    }

    func testLockedActionsUseTheRightPostOrMembershipAndOnlyOpenOffers() {
        func target(_ kind: String, state: String = "open", tier: String = "") -> PostCheckout? {
            let price: [String: Any] = ["id": "price", "amount_minor": 500, "currency": "CHF"]
            let cheapest: [String: Any] = ["kind": kind, "tier_id": tier, "price": price]
            return PostCheckout(row: Record(["id": "p", "creator_id": "c", "offer": ["state": state],
                                             "locked": ["cheapest_offer": cheapest]]))
        }
        XCTAssertEqual(target("purchase")?.item.id, "p")
        XCTAssertEqual(target("purchase")?.kind, "post")
        XCTAssertEqual(target("purchase")?.creatorID, "c")
        XCTAssertNil(target("purchase", state: "sold_out"))
        XCTAssertNil(target("purchase", state: "ended"))
        XCTAssertNil(target("follow"))
        XCTAssertNil(target("tier"))
        XCTAssertEqual(target("tier", tier: "level")?.item.id, "level")
        XCTAssertEqual(target("tier", tier: "level")?.price.id, "price")
    }

    func testTierPriceGiftRulesImageCropAndIcons() throws {
        let creator = Record(["default_currency": "CHF"])
        let data: [String: Any] = [
            "prices": [["currency": "CHF", "billing_interval": "year"], ["currency": "EUR", "billing_interval": "month"],
                       ["currency": "CHF", "billing_interval": "month", "amount_minor": 950]],
            "image": ["media_id": TestTransport.id, "crop": ["x": 20, "y": 40, "zoom": 160]],
            "giftable": true
        ]
        let tier = Record(data)
        XCTAssertEqual(tier.offerPhoto?.crop?.zoom, 160)
        XCTAssertEqual(tier.offerPhoto?.path, "/v1/images/\(TestTransport.id)/display")
        XCTAssertEqual(tier.preferredPrice(for: creator)?["amount_minor"].number, 950)
        XCTAssertEqual(tier.giftPrice(for: creator)?["currency"].string, "CHF")
        XCTAssertNil(Record(data.merging(["member_limit": 3]) { _, new in new }).giftPrice(for: creator))
        let links = MemberLink.overview + MemberLink.activity + MemberLink.settings + MemberLink.info
        let icons = OfferKind.allCases.map(\.symbol) + links.map(\.icon) + ["text.bubble", "gift.fill", "photo.on.rectangle.angled"]
        for symbol in icons { XCTAssertNotNil(UIImage(systemName: symbol), symbol) }
    }
}
