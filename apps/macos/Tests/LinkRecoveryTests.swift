import SwiftUI
import XCTest
@testable import Ovateo

@MainActor final class LinkRecoveryTests: XCTestCase {
    private var original: Record {
        Record(["updated_at":"2026-12-29T13:00:00Z","settings":["intro":"Hallo"],"sections":[
            ["id":"00000000-0000-4000-8000-000000000001","is_visible":true,"kind":"header","content":[String:Any]()],
            ["id":"00000000-0000-4000-8000-000000000002","is_visible":true,"kind":"link",
             "content":["title":"Mein Blog","url":"https://example.test/erste"]]
        ]] as [String:Any])
    }

    func testIncompleteFieldSurvivesRelaunchAndNeverAutoPublishes() async throws {
        let root = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: root) }
        let api = TestTransport()
        let first = Session(transport: api, shelf: OfflineShelf(root: root))
        await first.verify()
        let scope = DeskScope(first.member)
        let draft = LinkStudioDraft(slug: "", data: original, scope: scope, shelf: first.shelf)
        let fields = try XCTUnwrap(draft.sections)
        let block = try XCTUnwrap(LinkPageBlocks.duplicate(XCTUnwrap(fields.children.last), in:fields))
        let address = try XCTUnwrap(block.child("content")?.child("url"))
        address.edited = true
        address.text = "https://"
        draft.checkpoint()
        let second = Session(transport: api, shelf: OfflineShelf(root: root))
        await second.verify()
        let resumed = LinkStudioDraft(slug:"",data:original,scope:scope,shelf:second.shelf)
        XCTAssertEqual(resumed.recovery,.restored)
        XCTAssertTrue(resumed.dirty)
        XCTAssertEqual(resumed.sections?.children.count,3)
        let copy = try XCTUnwrap(resumed.sections?.children.last)
        XCTAssertEqual(copy.child("content")?.child("url")?.text,"https://")
        XCTAssertEqual(copy.child("id")?.text,block.child("id")?.text)
        XCTAssertTrue(copy.parent === resumed.sections)
        resumed.travel(undo: true)
        resumed.checkpoint()
        XCTAssertFalse(resumed.dirty)
        resumed.travel(undo: false)
        resumed.checkpoint()
        XCTAssertEqual(resumed.recovery, .restored)
        XCTAssertTrue(resumed.dirty)
        await resumed.save(second,automatic:true)
        XCTAssertNil(resumed.issue)
        XCTAssertFalse(api.calls.contains { $0.method == .patch })
        let separate = LinkStudioDraft(slug:"tour",data:original,scope:scope,shelf:second.shelf)
        XCTAssertNil(separate.recovery)
        XCTAssertFalse(separate.dirty)
        resumed.discardLocalChanges()
        XCTAssertFalse(resumed.dirty)
        XCTAssertEqual(resumed.sections?.children.count,2)
        XCTAssertNil(LinkStudioDraft(slug:"",data:original,scope:scope,shelf:second.shelf).recovery)
    }

    func testConcurrentServerAndLocalVersionsRequireAnExplicitDecision() async throws {
        let api = TestTransport()
        let session = api.makeSession()
        await session.verify()
        defer { session.shelf.clear() }
        let scope = DeskScope(session.member)
        let first = LinkStudioDraft(slug:"tour",data:original,scope:scope,shelf:session.shelf)
        let edited = try XCTUnwrap(first.root.child("seo_title"))
        edited.text = "Wintertour"
        edited.edited = true
        first.checkpoint()
        let current = original.setting("updated_at","2026-12-29T13:02:00Z")
        let next = LinkStudioDraft(slug:"tour",data:current,scope:scope,shelf:session.shelf)
        XCTAssertEqual(next.recovery,.serverChanged)
        XCTAssertEqual(next.root.child("seo_title")?.text,"Wintertour")
        await next.save(session,automatic:true)
        XCTAssertFalse(api.calls.contains { $0.method == .patch })
        api.responses["/v1/pages/links?slug=tour"] = #"{"updated_at":"2026-12-29T13:03:00Z"}"#
        await next.save(session)
        let patch = try XCTUnwrap(api.calls.last { $0.method == .patch })
        let data = try Record(data:XCTUnwrap(patch.body))
        XCTAssertEqual(data["updated_at"].string,current["updated_at"].string)
        XCTAssertEqual(data["seo_title"].string,"Wintertour")
        XCTAssertFalse(data["sections"].exists)
        XCTAssertNil(next.recovery)
        XCTAssertNil(LinkStudioDraft(slug:"tour",data:current,scope:scope,shelf:session.shelf).recovery)
    }

    func testDraftIsolationAndLateWriteAfterLogout() async throws {
        let api = TestTransport()
        let session = api.makeSession()
        await session.verify()
        let scope = DeskScope(session.member)
        let first = LinkStudioDraft(slug:"",data:original,scope:scope,shelf:session.shelf)
        first.root.child("seo_title")?.text = "Vertraulich"
        first.checkpoint()
        let user = try Record(["id":"bob","email":"b@example.test","mfa_required":false,"creator_id":"mine"] as [String:Any])
            .decode(Member.self)
        XCTAssertNil(LinkStudioDraft(slug:"",data:original,scope:DeskScope(user),shelf:session.shelf).recovery)
        XCTAssertNil(LinkDraftFile(shelf:session.shelf,scope:scope,slug:"../anderes"))
        XCTAssertNil(LinkDraftFile(shelf:session.shelf,scope:DeskScope(nil),slug:""))
        await session.logout()
        first.root.child("seo_title")?.text = "Verspätet"
        first.checkpoint()
        XCTAssertTrue(first.localIssue)
        session.shelf.restore(for:"first")
        XCTAssertNil(LinkStudioDraft(slug:"",data:original,scope:scope,shelf:session.shelf).recovery)
        session.shelf.clear()
    }

    func testBookingRefreshesTakenTimeWithoutLosingGuestDetails() async throws {
        let api = TestTransport()
        let session = api.makeSession()
        let block = Record(["id":TestTransport.id,"kind":"booking"])
        let model = LinkGuestModel(block:block)
        let base = "/v1/link-blocks/" + TestTransport.id
        let originalTime = "2027-03-27T23:45:00Z"
        api.responses[base+"/slots"] = #"{"slots":["2027-03-27T23:45:00Z"]}"#
        await model.refresh(session.api)
        model.start = originalTime
        model.guest.name = "  Liv "
        model.guest.email = "liv@example.test"
        api.failures[base+"/bookings"] = .service(409,"slot_taken")
        api.responses[base+"/slots"] = #"{"slots":["2027-03-28T08:00:00Z"]}"#
        await model.submit(session.api)
        XCTAssertTrue(model.unavailable)
        XCTAssertFalse(model.sent)
        XCTAssertEqual(model.start,"")
        XCTAssertEqual(model.guest.email,"liv@example.test")
        XCTAssertEqual(model.days?.first?.times,["2027-03-28T08:00:00Z"])
        api.failures = [:]
        model.start = originalTime
        await model.submit(session.api)
        XCTAssertEqual(api.calls.filter { $0.method == .post }.count,1)
        model.start = try XCTUnwrap(model.days?.first?.times.first)
        await model.submit(session.api)
        XCTAssertTrue(model.sent)
        let request = try Record(data:XCTUnwrap(api.calls.last?.body))
        XCTAssertEqual(request["name"].string,"Liv")
        XCTAssertEqual(request["time_zone"].string,TimeZone.current.identifier)
    }

    func testLocalDayAndGuestValidation() throws {
        var zone = Calendar(identifier:.gregorian)
        zone.timeZone = try XCTUnwrap(TimeZone(identifier:"Europe/Zurich"))
        let days = LinkSlotDay.group(["2027-03-28T01:30:00Z","2027-03-27T23:45:00Z","bad","2027-03-28T01:30:00Z"],calendar:zone)
        XCTAssertEqual(days.count,1)
        XCTAssertEqual(days.first?.times,["2027-03-27T23:45:00Z","2027-03-28T01:30:00Z"])
        let block = Record(["kind":"form","content":["items":[["question":"Erste"],["question":"Zweite"]]]] as [String:Any])
        var guest = LinkGuestDetails(name:"Liv",email:"a@b",phone:"079",message:"Hallo",answers:[1:" B ",0:"A"])
        XCTAssertNil(guest.payload(block:block,start:""))
        guest.email = "liv@example.test"
        let payload = try XCTUnwrap(guest.payload(block:block,start:""))
        XCTAssertEqual(payload["answers"] as? [String],["A","B"])
        XCTAssertNil(payload["phone"])
        guest.message = " "
        XCTAssertNil(guest.payload(block:block,start:""))
        guest.message = "Hallo"
        guest.answers[1] = String(repeating:"x",count:501)
        XCTAssertNil(guest.payload(block:block,start:""))
    }
}
