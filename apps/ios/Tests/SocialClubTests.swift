import XCTest
@testable import Ovateo

final class SocialClubTests: XCTestCase {
    private func forum(id: String = "a", kind: String = "forum", read: Bool = true,
                       write: Bool = true, comment: Bool = true) -> Record {
        Record(["id": id, "kind": kind, "can_read": read, "can_thread": write, "can_comment": comment] as [String: Any])
    }
    private var fan: Record { Record(["user_id": "lea", "role": "fan"]) }
    private func topic(_ id: String, status: String = "visible", board: String = "a",
                       closed: Bool = false, expiry: String = "2030-01-01T12:00:00Z") -> Record {
        Record(["id": id, "forum": ["id": board], "status": status, "closed": closed,
                "poll": ["closes_at": expiry]] as [String: Any])
    }

    func testPrivateBoardNeverFallsBackToAnotherForum() {
        let forums = [forum(id: "chat", kind: "chat"), forum(id: "locked", read: false), forum()]
        XCTAssertEqual(ClubAccess.board("", in: forums)?.id, "a")
        XCTAssertEqual(ClubAccess.board("board:a", in: forums)?.id, "a")
        XCTAssertNil(ClubAccess.board("board:locked", in: forums))
        XCTAssertNil(ClubAccess.board("board:missing", in: forums))
        XCTAssertNil(ClubAccess.board("board:chat", in: forums))
    }

    func testWallExcludesHeldAndRemovedContentEvenForOwner() {
        let viewer = Record(["user_id": "creator", "role": "creator"])
        let access = ClubAccess(forum: forum(), viewer: viewer)
        let rows = [topic("first"), topic("other", board: "b"), topic("wait", status: "pending"),
                    topic("no", status: "removed"), topic("first"), topic("second")]
        XCTAssertTrue(access.moderator)
        XCTAssertEqual(access.wall(rows).map(\.id), ["first", "second"])
        XCTAssertTrue(ClubAccess(forum: forum(read: false), viewer: viewer).wall(rows).isEmpty)
    }

    func testCommentAndTopicPermissionsAreIndependentAndBansTakePrecedence() {
        let commentsOnly = ClubAccess(forum: forum(write: false), viewer: fan)
        XCTAssertTrue(commentsOnly.canComment)
        XCTAssertFalse(commentsOnly.canStart)
        let topicsOnly = ClubAccess(forum: forum(comment: false), viewer: fan)
        XCTAssertTrue(topicsOnly.canStart)
        XCTAssertFalse(topicsOnly.canComment)
        for viewer in [Record(), Record(["role": "fan", "user_id": "lea", "ban": ["kind": "mute"]] as [String: Any])] {
            let restricted = ClubAccess(forum: forum(), viewer: viewer)
            XCTAssertFalse(restricted.canStart)
            XCTAssertFalse(restricted.canAnswer(topic("t")))
            XCTAssertFalse(restricted.canVote(topic("t"), now: .distantPast))
        }
    }

    func testVotingEndsAtTheDeadlineAndAClosedOrPendingThreadCannotBeAnswered() throws {
        let access = ClubAccess(forum: forum(), viewer: fan)
        let end = try XCTUnwrap("2030-01-01T12:00:00Z".apiDate)
        XCTAssertTrue(access.canVote(topic("t"), now: end.addingTimeInterval(-1)))
        XCTAssertFalse(access.canVote(topic("t"), now: end))
        XCTAssertFalse(access.canVote(topic("t", closed: true), now: .distantPast))
        XCTAssertFalse(access.canVote(topic("t", status: "pending"), now: .distantPast))
        XCTAssertFalse(access.canVote(topic("t", expiry: "unbekannt"), now: .now))
    }

    func testPollCreationValidatesLabelsAndNameBeforeSending() throws {
        let viewer = Record(["user_id": "lea", "role": "fan", "needs_name": true] as [String: Any])
        let access = ClubAccess(forum: forum(), viewer: viewer)
        var draft = ClubDraft()
        draft.kind = .poll
        draft.title = " Welches Motiv? "
        draft.options = ["Tram", "Regen"]
        draft.announcement = true
        XCTAssertNil(draft.body(access: access, media: [], now: .now))
        draft.author = " Lea "
        let value = try XCTUnwrap(draft.body(access: access, media: [], now: .now))
        XCTAssertEqual(value["author_name"] as? String, "Lea")
        XCTAssertEqual(value["title"] as? String, "Welches Motiv?")
        XCTAssertNil(value["announcement"])
        draft.options = ["Regen", " Regen "]
        XCTAssertNil(draft.body(access: access, media: [], now: .now))
        draft.options = ["Regen", "Tram"]
        draft.expires = true
        draft.close = .distantPast
        XCTAssertNil(draft.body(access: access, media: [], now: .now))
    }

    func testLinksAndAttachmentsCannotBeMixed() throws {
        let access = ClubAccess(forum: forum(), viewer: fan)
        var draft = ClubDraft()
        draft.kind = .link
        draft.title = "Mein Atelier"
        draft.link = "javascript:alert(1)"
        XCTAssertNil(draft.body(access: access, media: [], now: .now))
        draft.link = "https://beispiel.ch/"
        let link = try XCTUnwrap(draft.body(access: access, media: ["old"], now: .now))
        XCTAssertNil(link["media_ids"])
        draft.kind = .video
        XCTAssertNil(draft.body(access: access, media: ["one", "two"], now: .now))
        XCTAssertNotNil(draft.body(access: access, media: ["one"], now: .now))
    }
}
