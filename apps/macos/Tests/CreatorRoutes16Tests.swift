import XCTest

@testable import Ovateo

@MainActor final class CreatorRoutes16Tests: XCTestCase {
    func testForumLinkFiltersAndVisibility() throws {
        let forum = Record(["flairs": [["id": "role", "kind": "member"], ["id": "art", "kind": "thread"]]])
        let initial = ForumLinkSelection(
            source: URL(
                string: "https://ovateo.com/c/l/forum/p?sortierung=beste&zeitraum=woche&kennzeichen=art&cursor=a%2Bb"),
            forum: forum)
        XCTAssertEqual(initial.filters.period, "week")
        XCTAssertEqual(initial.filters.order, "top")
        XCTAssertEqual(initial.filters.flair, "art")
        XCTAssertEqual(initial.cursor, "a+b")
        let forged = ForumLinkSelection(
            source: URL(string: "https://ovateo.com/?sortierung=xyz&kennzeichen=role&ast=xxx&fragen=offen"),
            forum: forum)
        XCTAssertEqual(forged.filters.flair, "")
        XCTAssertTrue(forged.replies.branch.isEmpty)
        XCTAssertEqual(forged.filters.order, "hot")
        XCTAssertEqual(forged.replies.questions, "")
        let saved = URL(string: "https://ovateo.com/?gespeichert=ja")
        XCTAssertTrue(ForumLinkSelection(source: saved).saved)
        XCTAssertFalse(ForumLinkSelection(source: saved, signedIn: false).saved)
        let query = ForumLinkSelection(source: URL(string: "https://ovateo.com/?gespeichert=ja&suche=red+blue"))
        XCTAssertEqual(query.search, "red blue")
        XCTAssertFalse(query.saved)
        let replies = ForumLinkSelection(
            source: URL(string: "https://ovateo.com/?antworten=alt&fragen=offen&ast=" + TestTransport.id),
            topic: Record(["round": ["active": true]]))
        XCTAssertEqual(replies.replies.order, "old")
        XCTAssertEqual(replies.replies.questions, "open")
        XCTAssertEqual(replies.replies.branch, [TestTransport.id])
    }

    func testHistoryCursorIsReplaced() async {
        let transport = TestTransport()
        let route = "/creators/lina/moderation/log"
        let first = route.studioCursor("a+b")
        transport.responses["/v1" + route + "?cursor=a%2Bb"] = #"{"items":[{"id":"1"}],"next_cursor":"next"}"#
        transport.responses["/v1" + route + "?cursor=next"] = #"{"items":[{"id":"2"}]}"#
        let resource = MemberResource()
        let api = transport.makeSession().api
        await resource.fetch(first, api)
        await resource.fetch(first, api, more: true)
        XCTAssertEqual(resource.rows.map(\.id), ["1", "2"])
        XCTAssertNil(resource.cursor)
        XCTAssertNil(resource.problem)
    }

    func testReplyLinkOpensSurroundingMessagesWithoutSendingReadReceipt() async throws {
        let transport = TestTransport()
        let reply = TestTransport.id
        let root = "5d5529bd-7afe-42fb-b356-9584d2650011"
        let route = "/v1/chats/general/messages"
        transport.responses[route + "/" + reply] = #"{"id":"\#(reply)","parent_id":"\#(root)"}"#
        transport.responses[route + "?before=" + root + "&limit=20"] = #"{"items":[{"id":"earlier"}],"more":true}"#
        transport.responses[route + "?from=" + root] = #"{"items":[{"id":"\#(root)"},{"id":"later"}],"more":false}"#
        let context = try await ChannelOpening.load(forum: "general", focus: reply, api: transport.makeSession().api)
        XCTAssertEqual(context.rows.map(\.id), ["earlier", root, "later"])
        XCTAssertTrue(context.older)
        XCTAssertFalse(context.newer)
        XCTAssertTrue(context.openReplies)
        XCTAssertEqual(context.root.id, root)
        XCTAssertTrue(transport.calls.allSatisfy { $0.method == .get })
    }

    func testTasksDraftAndAccountReturn() async throws {
        XCTAssertEqual(
            PageTaskLanding.task(from: URL(string: "https://ovateo.com/seite?aufgabe=first_post&auszahlung=return")),
            "payout_account")
        XCTAssertNil(PageTaskLanding.task(from: URL(string: "https://ovateo.com/seite?aufgabe=unknown")))
        let transport = TestTransport()
        transport.responses["/v1/posts?status=draft&limit=100"] = #"{"items":[{"id":"article","status":"draft"}]}"#
        transport.responses["/v1/tiers?limit=100"] =
            #"{"items":[{"id":"live","status":"published"},{"id":"staged","status":"draft"}]}"#
        transport.responses["/v1/creators/me"] = #"{"default_currency":"CHF"}"#
        let api = transport.makeSession().api
        let post = try await PageTaskLanding.firstDraft("first_post", api: api)
        let tier = try await PageTaskLanding.firstDraft("tiers_ready", api: api)
        XCTAssertEqual(post.0.id, "article")
        XCTAssertEqual(tier.0.id, "staged")
        XCTAssertEqual(tier.1, "CHF")
        XCTAssertTrue(transport.calls.allSatisfy { $0.method == .get })
    }

    func testFollowOptInAndUnfollow() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        let community = Community(api: session.api, shelf: session.shelf)
        let lina = Creator(id: "c", handle: "lina", name: "Lina")
        await community.follow(lina, active: true, email: true)
        XCTAssertTrue(community.following(lina))
        XCTAssertTrue(community.email(lina))
        let call = try XCTUnwrap(transport.calls.first)
        XCTAssertEqual(call.path, "/v1/creators/lina/follow")
        XCTAssertTrue(try Record(data: XCTUnwrap(call.body))["email_opt_in"].bool)
        await community.follow(lina, active: false)
        XCTAssertFalse(community.following(lina))
        XCTAssertTrue(transport.calls.contains { $0.method == .delete && $0.path == call.path })
    }

    func testArchiveQueryDecodesSpacesAndLiteralPlus() {
        let url = URL(
            string:
                "https://ovateo.com/seite/ansicht?seite=beitraege&suche=Druck+%2B+Farbe&year=2026&types=file,image,bad&cursor=one"
        )
        let query = WebsiteArchiveFilter(url)
        XCTAssertEqual(query.search, "Druck + Farbe")
        XCTAssertEqual(query.year, "2026")
        XCTAssertEqual(query.kinds, Set(["file", "image"]))
        XCTAssertEqual(query.cursor, "one")
    }

    func testLibraryCursorIsAnIdentifierOnly() {
        XCTAssertEqual(FootballLibrary.path(TestTransport.id), "/fm/library?before=" + TestTransport.id)
        XCTAssertEqual(FootballLibrary.path("bad&extra=1"), "/fm/library")
    }
}
