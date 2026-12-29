import Contacts
import SwiftUI
import XCTest

@testable import Ovateo

@MainActor final class CommunityAndLinkTests: XCTestCase {
    func testLinkDatesAndCountdown() throws {
        let now = try XCTUnwrap("2026-10-03T23:59:59Z".apiDate)
        let upcoming = LinkElements.upcoming(
            ["2027-04-02", "2026-10-02", "2026-10-03", "2026-10-04", "unavailable"].map { Record(["date": $0]) },
            now: now)
        XCTAssertEqual(upcoming.map { $0["date"].string }, ["2026-10-03", "2026-10-04", "2027-04-02"])
        XCTAssertEqual(LinkElements.countdown(now.addingTimeInterval(90061), now: now), [1, 1, 1, 1])
        XCTAssertEqual(LinkElements.countdown(now.addingTimeInterval(-220), now: now), [0, 0, 0, 0])
    }
    func testContactCardAndMailLink() throws {
        let contact = Record([
            "name": "Studio, Basel", "phone": "+41 61 000 00 00", "email": "test@example.org",
            "address": "Hof 2; Basel",
        ])
        let card = try LinkElements.card(contact, page: Routes.url("/c/lina/links"))
        let read = try XCTUnwrap(CNContactVCardSerialization.contacts(with: card).first)
        XCTAssertEqual(read.givenName, contact.name)
        XCTAssertEqual(read.emailAddresses.first?.value as String?, "test@example.org")
        XCTAssertEqual(read.postalAddresses.first?.value.street, "Hof 2; Basel")
        XCTAssertTrue(read.urlAddresses.first?.value.hasSuffix("/c/lina/links") == true)
        XCTAssertEqual(LinkElements.mailto("test@example.org")?.scheme, "mailto")
        XCTAssertNil(LinkElements.mailto("test@example.org?bcc=test@example.org"))
        XCTAssertNil(LinkElements.mailto("test@example.org\r\nBCC:other"))
    }
    func testMentionsAndProtectedStyles() throws {
        let mention = try XCTUnwrap(ForumWriting.mention(Record(["user_id": TestTransport.id, "name": "Eva 👩‍🎨"])))
        XCTAssertNil(ForumWriting.mention(Record(["user_id": "unknown", "name": "A"])))
        let styled = NSMutableAttributedString(attributedString: MacTextFormat.attributed(mention))
        styled.addAttribute(MacTextFormat.spoiler, value: true, range: NSRange(location: 0, length: styled.length))
        styled.addAttribute(MacTextFormat.code, value: true, range: NSRange(location: 1, length: 3))
        let spans = Record(MacTextFormat.styles(styled, forum: true)).array
        XCTAssertEqual(spans.map { $0["type"].string }, ["code", "spoiler", "mention"])
        XCTAssertEqual(spans.last?["user_id"].string, TestTransport.id)
        XCTAssertEqual(spans.last?["to"].number, mention["text"].string.utf16.count)
        XCTAssertTrue(MacTextFormat.styles(styled).isEmpty)
    }
    func testForumPayloadRetainsCodeAndStyles() throws {
        let content = try XCTUnwrap(ForumWriting.mention(Record(["user_id": TestTransport.id, "name": "Eva"])))
        var writing = ForumWriting([
            Record(["kind": "paragraph", "content": content.raw]),
            Record(["kind": "code", "content": ["text": "    return 42"]]),
        ])
        writing.text = "Antwort"
        XCTAssertEqual(writing.plain, "@Eva\n    return 42\nAntwort")
        let rows = Record(try writing.payload()).array
        XCTAssertEqual(rows[0]["content"]["styles"].array.first?["user_id"].string, TestTransport.id)
        XCTAssertEqual(rows[1]["kind"].string, "code")
        XCTAssertEqual(rows[2]["content"]["text"].string, "Antwort")
        writing.text = String(repeating: "ä", count: 3999)
        XCTAssertThrowsError(try writing.payload(maximum: 4000))
        XCTAssertNoThrow(try writing.payload())
        writing.text = String(repeating: "😀", count: 10000)
        XCTAssertThrowsError(try writing.payload())
    }
    func testForumPeriodsAndNestedReplyPaths() throws {
        let base = "/creators/lina/forums"
        var filter = ForumFilter()
        XCTAssertEqual(filter.path("f", base: base, query: ""), "/forums/f/threads")
        filter.order = "top"
        filter.period = "week"
        filter.flair = "a"
        XCTAssertEqual(filter.path("f", base: base, query: ""), "/forums/f/threads?sort=top&period=week&flair_id=a")
        XCTAssertEqual(filter.path("f", base: base, query: "A+B"), "/creators/lina/threads?forum_id=f&query=A%2BB")
        var replies = ReplyFilter(order: "new", questions: "answered")
        XCTAssertEqual(replies.path("t"), "/threads/t/comments?sort=new&questions=answered")
        replies.branch = ["x", "y"]
        XCTAssertEqual(replies.path("t"), "/threads/t/comments?sort=new&parent_id=y")
        XCTAssertEqual(
            replies.depths([Record(["parent_id": "a"]), Record(["parent_id": "a"]), Record(["parent_id": "b"])]),
            ["a": 2, "b": 1])
    }
    func testLinkBlocksAndCommunityRender() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        await session.verify()
        let forum = Record(["id": TestTransport.id, "name": "Atelier", "can_comment": true])
        let topic = Record(["id": "t", "type": "questions"])
        transport.responses["/v1/threads/t/comments"] =
            #"{"items":[{"id":"reply","author":{"name":"Lea"},"blocks":[{"kind":"quote","content":{"text":"Hallo"}}],"reply_count":8,"depth":1}]}"#
        let samples = ["faq", "folder", "code", "contact", "quotes", "countdown", "dates", "pictures", "compare"]
        let data = Record([
            "title": "Werkstatt", "at": "2030-07-12T14:00:00Z", "code": "TEST",
            "items": Array(
                repeating: [
                    "date": "2030-07-12", "name": "Titel", "answer": "Antwort", "question": "Frage", "quote": "Satz",
                    "author": "Lea", "image": ["url": "/v1/images/fixture/display"],
                ], count: 2),
        ])
        let screens = [
            AnyView(
                List {
                    ForEach(samples, id: \.self) { kind in
                        LinkElement(block: Record(["id": "x", "kind": kind, "content": data.raw]), page: nil)
                    }
                }),
            AnyView(List { ForumReplies(topic: topic, viewer: Record(), forum: forum, changed: {}) }),
            AnyView(MacTopicComposer(forum: forum, creator: true, changed: {})),
            AnyView(
                BlockWriter(WritingBlock(content: Record(["text": "Hallo"])), restricted: false, forum: forum.id) { _ in
                }),
        ]
        let window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 790, height: 650), styleMask: [.titled, .resizable],
            backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        defer { window.close() }
        for screen in screens {
            let view = NSHostingView(
                rootView: NavigationStack { screen }.environment(session).environment(MacNavigation()).environment(
                    Community(api: session.api, shelf: session.shelf)))
            window.contentView = view
            view.layoutSubtreeIfNeeded()
            try await Task.sleep(for: .milliseconds(100))
            XCTAssertGreaterThan(view.bounds.height, 440)
            XCTAssertLessThanOrEqual(view.bounds.width, 790)
        }
        XCTAssertFalse(transport.calls.contains { $0.method == .post })
    }
}
