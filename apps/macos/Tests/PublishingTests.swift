import SwiftUI
import XCTest

@testable import Ovateo

@MainActor final class PublishingTests: XCTestCase {
    private var sample: WritingBlock { WritingBlock(content: Record(["text": "Über die Entstehung"])) }
    private var paid: Record {
        Record([
            "id": TestTransport.id, "title": "Abzüge", "type": "text", "status": "published",
            "updated_at": "2026-03-01T12:00:00Z",
            "access": [["kind": "purchase"]], "sales_rules": ["access_hours": 48, "giftable": false, "quantity": 100],
            "prices": [["currency": "CHF", "amount_minor": 250, "model": "fixed"]],
            "blocks": [["kind": "paragraph", "is_locked": true, "content": ["text": "Die Farbmischung"]]],
            "collection_ids": [TestTransport.id], "tags": ["Basel"],
        ])
    }
    func testMonthInAccountZoneAndDST() throws {
        let zone = try XCTUnwrap(TimeZone(identifier: "Europe/Zurich"))
        let first = try XCTUnwrap(EditorialMonth.parse("2026-03", zone: zone))
        let march = EditorialMonth(first, zone: zone)
        XCTAssertEqual(march.offset, 6)
        XCTAssertEqual(march.days.count, 31)
        XCTAssertEqual(first.ISO8601Format(), "2026-02-28T23:00:00Z")
        XCTAssertEqual(march.end.ISO8601Format(), "2026-03-31T22:00:00Z")
        let rows = march.buckets([
            Record(["id": "a", "publish_at": "2026-03-30T22:59:00Z"]),
            Record(["id": "b", "published_at": "2026-03-30T22:15:00Z"]),
            Record(["id": "out", "publish_at": "2026-03-31T22:00:00Z"]), Record(),
        ])
        XCTAssertEqual(rows[march.days[30]]?.map(\.id), ["b", "a"])
        XCTAssertEqual(rows.count, 1)
        XCTAssertEqual(march.planned(march.days[29], now: first)?.ISO8601Format(), "2026-03-30T07:00:00Z")
        XCTAssertNil(march.planned(first, now: march.end))
    }
    func testEditorialAndBookingLinksStaySeparate() throws {
        XCTAssertEqual(MacNavigation.studioTool("/studio/kalender")?.path, "/studio/kalender")
        XCTAssertEqual(MacNavigation.studioTool("/studio/calls/zeiten")?.path, "/booking-settings")
        for month in ["2026-03", "2026-13", "26-04", "2026-05-05"] {
            let url = try XCTUnwrap(Routes.url("/studio/kalender?monat=" + month))
            XCTAssertEqual(
                MacNavigation.workspace(url), month == "2026-03" ? "/studio/kalender?monat=2026-03" : "/studio/kalender"
            )
        }
    }
    func testTypographyRoundtripUTF16AndLinks() {
        let source = Record([
            "text": "A😀BCD",
            "styles": [
                ["type": "bold", "from": 1, "to": 5], ["type": "italic", "from": 3, "to": 6],
                ["type": "strike", "from": 4, "to": 5],
                ["type": "link", "from": 1, "to": 6, "href": "https://example.org/a"],
            ],
        ])
        let styles = MacTextFormat.styles(MacTextFormat.attributed(source))
        XCTAssertTrue((styles as NSArray).isEqual(source["styles"].raw))
        XCTAssertNil(MacTextFormat.address("file:///tmp/x"))
        XCTAssertNil(MacTextFormat.address("javascript:alert()"))
        XCTAssertNil(MacTextFormat.address("https://user:pw@example.test"))
    }
    func testProtectedAndFreeSections() throws {
        let before = WritingBlock(content: Record(["text": "Start"]), locked: false)
        let middle = WritingBlock(kind: "heading", content: Record(["text": "Druck", "level": 2]))
        let after = WritingBlock(kind: "quote", content: Record(["text": "Ende"]), locked: false)
        let encoded = try WritingBlock.encode([before, middle, after])
        XCTAssertEqual(
            encoded.compactMap { $0["kind"] as? String },
            ["paragraph", "paywall_start", "heading", "paywall_end", "quote"])
        XCTAssertEqual(WritingBlock.read(Record(encoded).array, open: true).map(\.locked), [false, true, false])
        XCTAssertEqual(try WritingBlock.encode([before]).last?["kind"] as? String, "paywall_start")
        XCTAssertThrowsError(
            try WritingBlock.encode([WritingBlock(content: Record(["text": String(repeating: "😀", count: 25001)]))]))
    }
    func testSalesAndAccess() throws {
        var settings = PublicationAccess(paid)
        XCTAssertNotNil(settings.rules)
        XCTAssertEqual(Record(try settings.request())["sales_rules"]["access_hours"].number, 48)
        XCTAssertFalse(settings.email)
        settings.prices[0].flexible = true
        settings.prices[0].suggestion = "2,49"
        XCTAssertThrowsError(try settings.request())
        settings.prices[0].suggestion = "4.95"
        let payload = Record(try settings.request())
        XCTAssertEqual(payload["prices"].array.first?["suggested_minor"].number, 495)
        settings.gates.append(PostGate(kind: "public", available: Date.now.addingTimeInterval(6000)))
        XCTAssertEqual(Record(try settings.request(template: true))["access"].array.count, 1)
        XCTAssertFalse(settings.gates[1].includes("visitor", now: .now))
        XCTAssertTrue(settings.gates[1].includes("visitor", now: .distantFuture))
        settings.gates[1].available = nil
        XCTAssertThrowsError(try settings.request())
        settings.gates = [PostGate(kind: "tier", tier: "invalid")]
        XCTAssertThrowsError(try settings.request())
    }
    func testDraftAndSparseChanges() throws {
        let item = Publication(PublicationTarget(post: paid))
        XCTAssertTrue(try item.changes(publishing: true).isEmpty)
        item.title = "Auflage"
        let update = try item.changes(publishing: true)
        XCTAssertEqual(Set(update.keys), ["title"])
        item.sale.gates = [PostGate()]
        let more = try item.changes(publishing: true)
        XCTAssertNotNil(more["blocks"])
        XCTAssertNotNil(more["media"])
        XCTAssertNil(more["send_as_email"])
        let draft = Publication(PublicationTarget(planned: Date.distantPast))
        XCTAssertThrowsError(try draft.body(publishing: true))
        draft.blocks = [sample]
        draft.title = " Abzüge "
        draft.tags = "Rot, Blau, Rot, "
        draft.date = Date.now.addingTimeInterval(3600)
        let data = try draft.body(publishing: true)
        XCTAssertTrue(JSONSerialization.isValidJSONObject(data))
        XCTAssertEqual(data["tags"] as? [String], ["Rot", "Blau"])
        XCTAssertEqual(data["title"] as? String, "Abzüge")
        XCTAssertTrue(data["lock_message"] is NSNull)
        draft.sale.gates = [PostGate(kind: "follower")]
        draft.blocks[0].locked = false
        XCTAssertThrowsError(try draft.body(publishing: true))
    }
    func testBallotCannotBeChangedAfterVoting() throws {
        var ballot = PublicationPoll()
        ballot.question = "Welche Farbe?"
        ballot.choices = ["Grün", "Grün "]
        XCTAssertThrowsError(try ballot.data(start: .now, original: nil))
        ballot.choices[1] = "Blau"
        ballot.votes = [0, 1]
        let original = ballot
        ballot.closes = Date.now.addingTimeInterval(60)
        XCTAssertNoThrow(try ballot.data(start: .now, original: original))
        ballot.multiple = true
        XCTAssertThrowsError(try ballot.data(start: .now, original: original))
    }
    func testBulkChangesReportEachFailure() throws {
        let group = PostBatch(rows: [paid])
        XCTAssertThrowsError(try group.fields([:]))
        XCTAssertThrowsError(try group.fields(["title": "Falsch"]))
        XCTAssertThrowsError(try PostBatch(rows: [paid, paid]).fields(["access": []]))
        XCTAssertEqual(try group.fields(["locked_visibility": "hidden"])["post_ids"] as? [String], [paid.id])
        let errors = group.errors(Record(["failed": [["id": paid.id, "code": "unavailable"]]]))
        XCTAssertTrue(errors.first?.contains("Abzüge") == true)
    }
    func testAllPublicationPagesAndCyclicCursor() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        await session.verify()
        let url = "/v1/posts?status=draft&limit=100"
        transport.responses[url] = #"{"items":[{"id":"a"}],"next_cursor":"next"}"#
        transport.responses[url + "&cursor=next"] = #"{"items":[{"id":"b"}],"next_cursor":null}"#
        let rows = try await session.api.publicationRows("/posts?status=draft")
        XCTAssertEqual(rows.map(\.id), ["a", "b"])
        transport.responses[url + "&cursor=next"] = transport.responses[url]
        do {
            _ = try await session.api.publicationRows("/posts?status=draft")
            XCTFail("cycle")
        } catch { XCTAssertEqual(error as? APIError, .unexpected) }
    }
    func testConflictDoesNotOverwriteDraft() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        await session.verify()
        let draft = Publication(PublicationTarget(post: paid))
        draft.ready = true
        draft.title = "Neu"
        transport.responses["/v1/posts/" + paid.id + "/draft"] = String(decoding: try paid.data(), as: UTF8.self)
            .replacingOccurrences(of: "12:00", with: "13:00")
        do {
            try await draft.commit(api: session.api, publish: true)
            XCTFail("conflict")
        } catch { XCTAssertTrue(error.localizedDescription.contains("inzwischen")) }
        XCTAssertFalse(transport.calls.contains { $0.method == .patch })
    }
    func testRetryPublicationDoesNotCreateAnotherPost() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        await session.verify()
        let draft = Publication(PublicationTarget())
        draft.ready = true
        draft.title = "Sommer"
        draft.blocks = [sample]
        let id = TestTransport.id
        let base = "/v1/posts/" + id
        let row = try draft.body(publishing: true).merging(["id": id, "status": "draft", "updated_at": "version"]) {
            $1
        }
        let data = String(decoding: try Record(row).data(), as: UTF8.self)
        transport.responses["/v1/posts"] = data
        transport.responses[base + "/draft"] = data
        transport.failures[base + "/publish"] = .service(503, nil)
        do {
            try await draft.commit(api: session.api, publish: true)
            XCTFail("expected 503")
        } catch { XCTAssertEqual(error as? APIError, .service(503, nil)) }
        XCTAssertEqual(draft.source?.id, id)
        transport.failures[base + "/publish"] = nil
        transport.responses[base + "/publish"] = data.replacingOccurrences(of: "draft", with: "published")
        try await draft.commit(api: session.api, publish: true)
        XCTAssertTrue(draft.published)
        XCTAssertEqual(transport.calls.filter { $0.path == "/v1/posts" }.count, 1)
        XCTAssertFalse(transport.calls.contains { $0.method == .patch })
    }
    func testNativePublicationWindows() async throws {
        let transport = TestTransport()
        transport.responses["/v1/creators/me"] = TestTransport.creator
        transport.respond = { call in
            if call.path.contains("limit=100") { return Data(#"{"items":[]}"#.utf8) }
            return nil
        }
        let session = transport.makeSession()
        await session.verify()
        let window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 830, height: 670), styleMask: [.titled, .resizable],
            backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        defer { window.close() }
        let draft = Publication(PublicationTarget(post: paid))
        let screens = [
            AnyView(EditorialCalendar()), AnyView(PostEditor(PublicationTarget(post: paid))),
            AnyView(PostSalesEditor(draft: draft)), AnyView(PostAudiencePreview(draft: draft)),
            AnyView(BlockWriter(sample, restricted: true) { _ in }),
        ]
        for screen in screens {
            let view = NSHostingView(
                rootView: NavigationStack { screen }.environment(session).environment(MacNavigation()).environment(
                    Community(api: session.api, shelf: session.shelf)))
            window.contentView = view
            view.layoutSubtreeIfNeeded()
            try await Task.sleep(for: .milliseconds(90))
            XCTAssertGreaterThan(view.bounds.height, 450)
            XCTAssertLessThanOrEqual(view.bounds.width, 830)
        }
    }
}
