import SwiftUI
import XCTest
@testable import Ovateo

@MainActor final class MemberWorkspaceTests: XCTestCase {
    func testWebDiscoveryTopicsKeepSingleTypeFiltersAndEncodeQueries() {
        let link = FanLink(URL(string: "https://ovateo.com/entdecken?thema=video&suche=%20A%2BB%20&cursor=a%2Bb"))
        XCTAssertEqual(link.topic, "video,podcast")
        XCTAssertEqual(FanLink(URL(string: "/entdecken?suche=Art+%2B+Foto")).query, "Art + Foto")
        XCTAssertEqual(Discover.path(query: link.query, type: link.topic, cursor: link.cursor),
                       "/creators?limit=24&query=A%2BB&types=video,podcast&cursor=a%2Bb")
        XCTAssertEqual(Discover.path(query: "", type: "art"), "/creators?limit=24&types=art")
        XCTAssertEqual(FanLink(URL(string: "/entdecken?thema=art")).topic, "art,photography")
        XCTAssertEqual(FanLink(URL(string: "/entdecken?thema=education")).topic, "education,coaching")
        XCTAssertNil(FanLink(URL(string: "/entdecken?thema=admin")).topic)
        XCTAssertEqual(FanLink(URL(string: "/entdecken?suche=" + String(repeating: "z", count: 180))).query.count, 100)
    }

    func testLinkedLibraryKeepsCreatorScopeAndDiscardsCursorOnFilterChange() {
        var selection = LibrarySelection(URL(string: "/bibliothek?creator=lina&art=kurse&suche=%20Farben%20&cursor=two"))
        let creator = Creator(id: "c", handle: "lina", name: "Lina")
        XCTAssertNil(selection.path(creator: nil))
        XCTAssertNil(selection.path(creator: Creator(id: "d", handle: "eva", name: "Eva")))
        XCTAssertEqual(selection.path(creator: creator), "/library?limit=24&creator_id=c&kind=course&query=Farben&cursor=two")
        selection.section = .resumed
        XCTAssertEqual(selection.path(creator: creator), "/library?limit=24&creator_id=c&state=in_progress&query=Farben")
        selection.handle = nil
        selection.query = ""
        XCTAssertEqual(selection.path(creator: nil), "/library?limit=24&state=in_progress")
        XCTAssertEqual(LibrarySelection(URL(string: "/bibliothek?art=beitraege")).section, .posts)
        XCTAssertEqual(LibrarySelection(URL(string: "/bibliothek?art=produkte")).section, .products)
    }

    func testPaginationReplacesLinkedCursorAndKeepsLiteralPlus() async {
        let transport = TestTransport()
        let api = API(transport)
        let path = "/library?limit=24&query=A%2BB&cursor=second"
        transport.responses["/v1" + path] = "{\"items\":[\(TestTransport.book)],\"next_cursor\":\"a+b\"}"
        transport.responses["/v1/library?limit=24&query=A%2BB&cursor=a%2Bb"] = #"{"items":[]}"#
        let page = Paged<LibraryEntry>()
        await page.fetch(api, path: path)
        await page.fetch(api, path: path, more: true)
        XCTAssertNil(page.error)
        XCTAssertNil(page.cursor)
        XCTAssertEqual(page.items.first?.item.slug, "druck")
    }

    func testLibraryFiltersDistinguishEmptyResultsFromFailedRequests() async {
        let transport = TestTransport()
        let api = API(transport)
        transport.responses["/v1/library?kind=course&limit=1&creator_id=c"] = #"{"items":[]}"#
        transport.responses["/v1/library?kind=post&limit=1&creator_id=c"] = "{\"items\":[\(TestTransport.book)]}"
        let courses = await LibrarySelection.available(api, section: .courses, creatorID: "c")
        let products = await LibrarySelection.available(api, section: .products, creatorID: "c")
        let posts = await LibrarySelection.available(api, section: .posts, creatorID: "c")
        XCTAssertFalse(courses)
        XCTAssertTrue(posts)
        XCTAssertTrue(products)
    }

    func testHomeSeparatesNewestFromPopularAndSupportsLegacyServers() async throws {
        let transport = TestTransport()
        let api = API(transport)
        transport.responses["/v1/feed/creators"] = "{\"newest\":[\(TestTransport.creator)],\"popular\":[]}"
        let current = try await FanSuggestions.load(api)
        XCTAssertEqual(current.newest.map(\.handle), ["lina"])
        XCTAssertTrue(current.popular.isEmpty)
        transport.responses["/v1/feed/creators"] = nil
        let legacy = try await FanSuggestions.load(api)
        XCTAssertTrue(legacy.newest.isEmpty)
        XCTAssertEqual(legacy.popular.map(\.handle), ["lina"])
    }

    func testInlineMediaHonoursAccessAndCarriesChaptersAndCaptions() throws {
        let attachments = #""media":[{"id":"v","kind":"video","progress_ms":1500,"captions":[{"id":"s","label":"Deutsch","language":"de"}],"chapters":[{"title":"Start","starts_at_ms":1000}]},{"id":"p","kind":"video","status":"processing"},{"id":"f","kind":"file","file_name":"intro.pdf"},{"id":"i","kind":"image"}]"#
        let payload = TestTransport.post.replacingOccurrences(of: #""media":[]"#, with: attachments)
        let post = try Record(data: Data(payload.utf8)).decode(Post.self)
        XCTAssertEqual(post.inlineMedia.map(\.id), ["v", "f"])
        let video = try XCTUnwrap(post.inlineMedia.first?.nativeItem)
        XCTAssertEqual(video["progress_ms"].number, 1500)
        XCTAssertEqual(video["chapters"].array.first?["starts_at_ms"].number, 1000)
        XCTAssertEqual(video["captions"].array.first?.name, "Deutsch")
        XCTAssertEqual(post.inlineMedia.last?.nativeItem.name, "intro.pdf")
        let locked = payload.replacingOccurrences(of: #""has_access":true"#, with: #""has_access":false"#)
        XCTAssertTrue(try Record(data: Data(locked.utf8)).decode(Post.self).inlineMedia.isEmpty)
    }

    func testReadingListDownloadsOnceAndRejectsLockedPosts() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        let shelf = session.shelf
        shelf.restore(for: "test")
        defer { shelf.clear() }
        let item = try Record(data: Data(TestTransport.book.utf8)).decode(LibraryItem.self)
        let path = "/v1/creators/lina/posts?slug=druck"
        transport.responses[path] = "{\"items\":[\(TestTransport.post)]}"
        await shelf.cacheReadingList([item], api: session.api)
        XCTAssertNotNil(shelf.article(item))
        await shelf.cacheReadingList([item], api: session.api)
        XCTAssertEqual(transport.calls.filter { $0.path == path }.count, 1)
        shelf.reconcile([])
        transport.responses[path] = transport.responses[path]?.replacingOccurrences(of: #""has_access":true"#, with: #""has_access":false"#)
        await shelf.cacheReadingList([item], api: session.api)
        XCTAssertNil(shelf.article(item))
    }

    func testNoticeFiltersGroupByMemberTimeZoneAndMarkOnlyTheSelectedSubject() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        let community = Community(api: session.api, shelf: session.shelf)
        let notices = FanNoticeList()
        let first = """
            {"id":"1","actor":"Liv","creator":\(TestTransport.creator),"kind":"post_comment","path":"/beitrag/druck","excerpt":"Hallo","read":false,"created_at":"2026-06-02T00:30:00Z","post":{"id":"\(TestTransport.id)","title":"Druck"}}
            """
        let second = first.replacingOccurrences(of: #""id":"1""#, with: #""id":"2""#)
            .replacingOccurrences(of: "2026-06-02T00:30:00Z", with: "2026-06-01T23:30:00Z")
        transport.responses["/v1/community-notices?status=unread"] = "{\"items\":[\(first)],\"unread\":2,\"next_cursor\":\"n\"}"
        transport.responses["/v1/community-notices?status=unread&cursor=n"] = "{\"items\":[\(first),\(second)],\"unread\":2}"
        await notices.load(community, filter: .unread)
        await notices.load(community, filter: .unread, more: true)
        XCTAssertEqual(notices.entries.count, 2)
        XCTAssertEqual(community.noticeCount, 2)
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = try XCTUnwrap(TimeZone(identifier: "Europe/Zurich"))
        XCTAssertEqual(notices.groups(calendar: calendar).count, 1)
        calendar.timeZone = try XCTUnwrap(TimeZone(secondsFromGMT: 0))
        XCTAssertEqual(notices.groups(calendar: calendar).count, 2)
        let entry = try XCTUnwrap(notices.entries.first)
        await entry.markRead(in: community)
        let request = try XCTUnwrap(transport.calls.first { $0.path == "/v1/community-notices/read" })
        let body = try Record(data: XCTUnwrap(request.body))
        XCTAssertEqual(body["post_id"].string, TestTransport.id)
        XCTAssertEqual(body["kind"].string, "post_comment")
        let invalid = first.replacingOccurrences(of: TestTransport.id, with: "")
        let missing = try Record(data: Data(invalid.utf8)).decode(FanNotice.self)
        await missing.markRead(in: community)
        XCTAssertEqual(transport.calls.filter { $0.path == "/v1/community-notices/read" }.count, 1)
        transport.responses["/v1/community-notices?status=read"] = #"{"items":[],"unread":0}"#
        await notices.load(community, filter: .read)
        XCTAssertTrue(notices.entries.isEmpty)
        XCTAssertEqual(community.noticeCount, 0)
    }

    func testMembershipUndoUsesCurrentPriceAndActiveAnnualOfferRequiresPreview() {
        var values: [String: Any] = ["status": "active", "tier": ["id": "current"], "price": ["id": "monthly", "amount_minor": 1250],
                                     "annual_offer": ["price_id": "year"], "discount": ["percent_off": 25]]
        var options = MembershipOptions(item: Record(values))
        XCTAssertEqual(options.annual, ["tier_id": "current", "price_id": "year"])
        XCTAssertNil(options.undo)
        XCTAssertEqual(options.discounted?["amount_minor"].number, 937)
        values["pending_price"] = ["id": "next"]
        options = MembershipOptions(item: Record(values))
        XCTAssertEqual(options.undo, ["tier_id": "current", "price_id": "monthly"])
        XCTAssertNil(options.annual)
        values["cancel_at_period_end"] = true
        options = MembershipOptions(item: Record(values))
        XCTAssertNil(options.undo)
        XCTAssertNil(options.annual)
        XCTAssertNil(options.discounted)
    }
}

extension MemberWorkspaceTests {
    func testAuthenticatorRejectsExternalLinksAndHandlesLocalTimeBasedCodes() throws {
        let value = try XCTUnwrap(MacAuthenticatorSetup.parse("otpauth://totp/Ovateo:test?secret=EXAMPLE&issuer=Ovateo"))
        XCTAssertEqual(value.key, "EXAMPLE")
        XCTAssertNotNil(StreamCard.qr(value.url))
        XCTAssertNil(MacAuthenticatorSetup.parse("https://example.org/?secret=EXAMPLE"))
        XCTAssertNil(MacAuthenticatorSetup.parse("otpauth://totp/Ovateo"))
        XCTAssertNil(MacAuthenticatorSetup.parse("otpauth://hotp/Ovateo?secret=EXAMPLE"))
    }

    func testNotificationSearchAndOutOfOrderChannelResponses() throws {
        let creator = Creator(id:"a",handle:"farbe",name:"Atelier")
        let another = Creator(id:"b",handle:"other",name:"Evi")
        let creators = [creator, another]
        XCTAssertEqual(MacNotificationSettings.matching(creators, query:" @FarBe "), [creator])
        XCTAssertEqual(MacNotificationSettings.matching(creators, query:"EVI"), [another])
        typealias Entry = NotificationOptions.Entry
        let state = NotificationOptions(creators: creators, prefs: [
            Entry(kind:"message", creatorId:"a", pushEnabled:false, emailEnabled:false),
            Entry(kind:"message", creatorId:"b", pushEnabled:false, emailEnabled:false)
        ])
        let email = Entry(kind:"message", creatorId:"a", pushEnabled:false, emailEnabled:true)
        let push = Entry(kind:"message", creatorId:"a", pushEnabled:true, emailEnabled:false)
        let first = MacNotificationSettings.merging(state,value:email,push:false)
        let last = MacNotificationSettings.merging(first,value:push,push:true)
        XCTAssertTrue(last.prefs[0].emailEnabled)
        XCTAssertTrue(last.prefs[0].pushEnabled)
        XCTAssertFalse(last.prefs[1].emailEnabled)
        XCTAssertFalse(last.prefs[1].pushEnabled)
    }

    func testWikiRestoresOldTextUsingCurrentRevision() throws {
        XCTAssertEqual(WikiDesk.version("009"),9)
        for bad in ["0","9223372036854775807","-1","1/2","x",""] {
            XCTAssertNil(WikiDesk.version(bad))
        }
        let source = Record(["revision":2,"blocks":[["kind":"paragraph","content":["text":"Alt"]]]] as [String:Any])
        let draft = WikiDraft(current:5,source:source)
        let payload = try Record(draft.payload(ForumWriting(source["blocks"].array)))
        XCTAssertEqual(payload["revision"].number,5)
        XCTAssertEqual(payload["blocks"].array.first?["content"]["text"].string,"Alt")
    }

    func testModerationSearchDeduplicatesAcrossChannelsAndExcludesKnownRoles() {
        func person(_ id: String, _ role: String) -> Record { Record(["user_id":id,"role":role]) }
        let personA = person(UUID().uuidString,"member")
        let personB = person(UUID().uuidString,"member")
        let owner = person(UUID().uuidString,"creator")
        let moderator = person(UUID().uuidString,"moderator")
        let matches = ModeratorDirectory.candidates([personA,personB,personB,owner,moderator,person("invalid","member")], excluding:[personA])
        XCTAssertEqual(matches.map { $0["user_id"].string }, [personB["user_id"].string])
    }
}

extension MemberWorkspaceTests {
    func testPodcastLinksMatchWebsiteAndRejectOtherDestinations() throws {
        let path = "/v1/podcast/" + String(repeating: "z", count: 65)
        let url = try XCTUnwrap(Routes.url(path))
        let links = try XCTUnwrap(PodcastDestinations(url))
        XCTAssertEqual(links.pocketCasts.absoluteString, "pktc://subscribe/" + Routes.host + path)
        XCTAssertEqual(links.overcast.absoluteString,
            "overcast://x-callback-url/add?url=https%3A%2F%2F" + Routes.host + "%2Fv1%2Fpodcast%2F" + url.lastPathComponent)
        for invalid in ["https://example.org" + path, Routes.origin + path + "?url=external",
                        Routes.origin + path + "/private.mp3", Routes.origin + "/v1/images/abc"] {
            XCTAssertNil(PodcastDestinations(try XCTUnwrap(URL(string: invalid))))
        }
    }

    func testModerationSelectionSplitsThreadsAndCommentsWithOptionalReason() throws {
        let topic = Record(["type":"thread","id":TestTransport.id])
        let commentID = UUID().uuidString
        let comment = Record(["type":"comment","id":commentID])
        let result = try ModerationBatch.payload([topic,comment], remove:true, reason:"  Hinweis  ")
        XCTAssertEqual(result["thread_ids"] as? [String], [TestTransport.id])
        XCTAssertEqual(result["comment_ids"] as? [String], [commentID])
        XCTAssertEqual(result["action"] as? String, "remove")
        XCTAssertEqual(result["reason"] as? String, "Hinweis")
        let approval = try ModerationBatch.payload([topic], remove:false)
        XCTAssertNil(approval["reason"])
        XCTAssertEqual(approval["action"] as? String, "approve")
        XCTAssertThrowsError(try ModerationBatch.payload([],remove:true))
        XCTAssertThrowsError(try ModerationBatch.payload([Record(["type":"invalid","id":TestTransport.id])],remove:true))
        XCTAssertThrowsError(try ModerationBatch.payload([topic],remove:true,reason:String(repeating:"x",count:501)))
        XCTAssertThrowsError(try ModerationBatch.payload(Array(repeating:topic,count:51),remove:false))
    }
}
