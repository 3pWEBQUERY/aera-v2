import SwiftUI
import XCTest

@testable import Ovateo

@MainActor final class TeamTests: XCTestCase {
    private func team(_ status: String = "active", available: Bool = true, current: Bool = false) -> TeamWorkspace {
        TeamWorkspace(
            row: Record([
                "id": "membership", "status": status, "creator": ["id": "creator", "name": "Atelier"],
                "roles": ["editorial", "finance", "inbox", "moderation"], "available": available, "current": current,
            ]))
    }
    func testAccessNeedsAnActiveTeamAndVerifiedSecondFactor() {
        let verified = Record(["mfa_verified": true])
        XCTAssertFalse(team("invited").canOpen(verified))
        XCTAssertFalse(team(available: false).canOpen(verified))
        XCTAssertFalse(team().canOpen(Record(["mfa_enabled": true])))
        XCTAssertTrue(team().canOpen(verified))
        XCTAssertEqual(team().roles, ["Redaktion", "Finanzen", "Postfach", "Moderation"])
    }
    func testDeclineUnavailableInvitationAndLeaveAnotherTeam() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        for entry in [team("invited", available: false), team(available: false)] {
            let changed = try await entry.remove(session)
            XCTAssertFalse(changed)
        }
        XCTAssertEqual(transport.calls.count, 2)
        XCTAssertTrue(transport.calls.allSatisfy { $0.path == "/v1/me/teams/membership" && $0.method == .delete })
    }
    func testLeaveCurrentRefreshesMemberWithoutOverwritingWorkspace() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        let own = transport.responses["/v1/me"]
        transport.responses["/v1/me"] =
            #"{"id":"alice","email":"alice@example.test","mfa_required":false,"team":{"creator_id":"creator","name":"Atelier","roles":["editorial"]}}"#
        await session.verify()
        XCTAssertEqual(session.member?.team?.creatorId, "creator")
        transport.responses["/v1/me"] = own
        let changed = try await team(available: false, current: true).remove(session)
        XCTAssertTrue(changed)
        XCTAssertNil(session.member?.team)
        XCTAssertEqual(session.member?.creatorId, "mine")
        XCTAssertEqual(transport.calls.map(\.path), ["/v1/me", "/v1/me/teams/membership", "/v1/me"])
    }
    func testAcceptAndReturnToOwnPage() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        try await team("invited").accept(session)
        XCTAssertEqual(transport.calls.first?.path, "/v1/me/teams/membership/accept")
        XCTAssertEqual(transport.calls.first?.method, .post)
        let route = try await TeamWorkspace.select(nil, account: Record(), session: session)
        XCTAssertEqual(route, "/seite")
        let put = try XCTUnwrap(transport.calls.first { $0.method == .put })
        XCTAssertEqual(put.path, "/v1/me/workspace")
        XCTAssertTrue(try Record(data: XCTUnwrap(put.body))["creator_id"].raw is NSNull)
    }
}
