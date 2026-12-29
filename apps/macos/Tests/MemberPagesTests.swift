import SwiftUI
import XCTest
@testable import Ovateo

@MainActor final class MemberPagesTests: XCTestCase {
    func testAdminLandingFiltersAndSearchPrecedence() throws {
        XCTAssertEqual(AdminPageQuery("/admin/creator").filters, ["review_status": "pending"])
        XCTAssertEqual(AdminPageQuery("/admin/creator?stand=abgelehnt").filters, ["review_status": "rejected"])
        XCTAssertTrue(AdminPageQuery("/admin/creator?stand=alle").filters.isEmpty)
        XCTAssertEqual(AdminPageQuery("/admin/creator?stand=abgelehnt&suche=%20A+B%2BC%20").filters, ["query": "A B+C"])
        XCTAssertEqual(AdminPageQuery("/admin/konten?gruppe=gaeste").filters, ["group": "guest"])
        XCTAssertEqual(AdminPageQuery("/admin/konten?gruppe=gesperrt&suche=Alex").filters, ["query": "Alex"])
        XCTAssertEqual(AdminPageQuery("/admin/meldungen?stand=erledigt").filters, ["status": "actioned,dismissed"])
        XCTAssertEqual(AdminPageQuery("/admin/uploads").filters, ["result": "pending", "kind": "manual_sample"])
        XCTAssertEqual(AdminPageQuery("/admin/uploads?stand=gesperrt").filters, ["result": "flagged"])
        XCTAssertEqual(AdminPageQuery("/admin/zahlungen").filters, ["has_dispute": "true"])
        XCTAssertEqual(AdminPageQuery("/admin/zahlungen?ansicht=verdacht").filters, ["risk_level": "elevated,highest"])
        XCTAssertEqual(AdminPageQuery("/admin/zahlungen?ansicht=erstattungen").filters, ["has_refund": "true"])
        XCTAssertEqual(AdminPageQuery("/admin/zahlungen?ansicht=verdacht&beleg=B").filters, ["receipt_number": "B"])
        XCTAssertTrue(AdminPageQuery("/admin/zahlungen?ansicht=alle").filters.isEmpty)
    }
    func testAdminLinksUseOnlyRecognisedParameters() throws {
        let link = try XCTUnwrap(Routes.url("/admin/konten?gruppe=team&cursor=a%2Bb&secret=x"))
        let path = AdminPageQuery.link(link)
        XCTAssertFalse(path.contains("secret"))
        let target = try XCTUnwrap(DeskLinkTarget(path))
        let query = target.adminQuery
        let route = query.route(target.area.base, values: query.filters)
        XCTAssertEqual(route, "/admin/users?group=team&cursor=a%2Bb")
        XCTAssertEqual(route.studioCursor("new"), "/admin/users?group=team&cursor=new")
        XCTAssertEqual(query.route(target.area.base, values: [:]), "/admin/users")
        XCTAssertFalse(target.permits(isCreator: true, team: nil, roles: ["moderator"]))
        let support = try XCTUnwrap(DeskLinkTarget("/admin/support?konto=a%2Bb%40example.test"))
        XCTAssertEqual(support.adminQuery.account, "a+b@example.test")
        let fees = AdminPageQuery("/admin/plattform/gebuehren?creator=" + TestTransport.id)
        XCTAssertEqual(fees.creator, TestTransport.id)
        XCTAssertEqual(fees.route("/admin/fee-rules", values: [:]), "/admin/fee-rules?current=true&limit=100")
        XCTAssertNil(AdminPageQuery("/admin/plattform/gebuehren?creator=bad").creator)
    }
    func testSwissMetricsWindows() throws {
        let now = try XCTUnwrap(ISO8601DateFormatter().date(from: "2026-03-29T22:30:00Z"))
        let span = AdminMetrics.period(7, date: now)
        XCTAssertEqual(span.days.first, "2026-03-24")
        XCTAssertEqual(span.days.last, "2026-03-30")
        XCTAssertEqual(span.prior.last, "2026-03-23")
        XCTAssertEqual(AdminPageQuery("/admin/kennzahlen?tage=365").days, 365)
        XCTAssertEqual(AdminPageQuery("/admin/kennzahlen?tage=-1").days, 30)
    }
    func testAccountSectionsAndMessageModes() {
        let sections = ["profil", "darstellung", "benachrichtigungen", "sicherheit", "geraete", "zahlungsarten", "datenschutz", "seite"]
        XCTAssertEqual(Set(MemberLink.desktopSettings.map(\.path)), Set(sections.map { "/konto/" + $0 }))
        let join = MacMessageOptions(contact: Record(["needs": "follow"]))
        XCTAssertTrue(join.follow)
        XCTAssertFalse(join.paid)
        let both = MacMessageOptions(contact: Record(["paid_messages_enabled": true, "can_write_free": true,
            "can_attach": true, "prices": [["amount_minor": 600]]] as [String: Any]))
        XCTAssertTrue(both.paid && both.free && both.attach)
        XCTAssertFalse(both.follow)
        XCTAssertEqual(MacMessageOptions.checkout("test_123"), "/checkout/test_123?returned=true")
        XCTAssertNil(MacMessageOptions.checkout("../account"))
        XCTAssertNil(MacMessageOptions.checkout("x?next=1"))
    }
    func testExpiredNoticeCursorRestartsOnce() async {
        let transport = TestTransport()
        let session = transport.makeSession()
        let community = Community(api: session.api, shelf: session.shelf)
        let list = FanNoticeList(initialCursor: "old")
        transport.responses["/v1/community-notices?cursor=old"] = #"{"items":[],"unread":99}"#
        transport.responses["/v1/community-notices"] = #"{"items":[],"unread":3}"#
        await list.load(community, filter: .all)
        XCTAssertEqual(transport.calls.map(\.path), ["/v1/community-notices?cursor=old", "/v1/community-notices"])
        XCTAssertEqual(community.noticeCount, 3)
    }
}
