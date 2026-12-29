import XCTest

@testable import Ovateo

@MainActor final class DeskPermissionsTests: XCTestCase {
    let id = "22222222-2222-4222-8222-222222222222"
    let user = "11111111-1111-4111-8111-111111111111"

    func member(_ roles: [String] = [], team: [String]? = nil, verified: Bool = true) throws -> Member {
        var fields: [String: Any] = [
            "id": user, "email": "test@example.test", "creator_id": user, "roles": roles,
            "mfa_required": false, "mfa_methods": ["passkey"], "mfa_verified": verified,
        ]
        if let team { fields["team"] = ["creator_id": id, "roles": team, "name": "Test"] as [String: Any] }
        return try Record(fields).decode(Member.self)
    }

    func testStudioMatrixIncludingCombinedRolesAndDirectPaths() throws {
        let matrix: [String: Set<String>] = [
            "editorial": ["beitraege", "kalender", "sammlungen", "highlights", "vereinsheft"],
            "moderation": ["aktivitaet", "kommentare", "forum", "forum/meldungen", "forum/auswertung", "chat", "vereinsheft"],
            "finance": ["aktivitaet", "einnahmen", "exporte", "auswertungen", "vereinsheft"],
            "inbox": ["aktivitaet", "postfach", "rundnachrichten", "anfragen"],
        ]
        let forbidden = ["team", "design", "website", "angebote", "anfragen/angebote", "mitglieder", "calls", "tarif"]
        let keys = matrix.keys.sorted()
        for mask in 0..<16 {
            let roles = keys.indices.filter { mask & (1 << $0) != 0 }.map { keys[$0] }
            let account = try member(["admin"], team: roles)
            let scope = DeskScope(account)
            XCTAssertEqual(scope.studio, !roles.isEmpty)
            XCTAssertFalse(scope.isOwner)
            XCTAssertFalse(scope.canManage)
            let expected = Set(roles.flatMap { matrix[$0]! })
            let menu = StudioNavigation.groups(team: account.team, query: "", language: "de").flatMap(\.areas)
            for suffix in Set(matrix.values.flatMap(Array.init)).union(forbidden) {
                let area = try XCTUnwrap(suffix == "beitraege" ? DeskArea.studio.first { $0.path == "/posts" }
                                         : MacNavigation.studioTool("/studio/" + suffix), suffix)
                XCTAssertEqual(menu.contains { $0.path == area.path }, expected.contains(suffix), "\(roles) \(suffix)")
                XCTAssertEqual(scope.permits(area, member: account), expected.contains(suffix), "\(roles) \(suffix)")
            }
            for part in ["forum", "chat", "auswertungen", "postfach", "mitglieder", "anfragen/angebote"] {
                let link = try XCTUnwrap(DeskLinkTarget("/studio/\(part)/\(id)"))
                let allowed = (part == "auswertungen" && roles.contains("editorial"))
                    || (part == "postfach" && roles.contains("inbox"))
                XCTAssertEqual(link.permits(isCreator: true, team: account.team, roles: ["admin"]), allowed, part)
            }
        }
    }

    func testPermissionChangesInvalidateWorkspace() throws {
        let owner = try member(["admin"])
        var active = try member(["admin"], team: ["finance", "editorial"])
        let before = DeskScope(active)
        XCTAssertNotEqual(DeskScope(owner), before)
        XCTAssertEqual(before, DeskScope(try member(["admin"], team: ["editorial", "finance"])))
        active.team = .init(name: "B", roles: ["finance", "editorial"], creatorId: user)
        XCTAssertNotEqual(before, DeskScope(active))
        XCTAssertNotEqual(before, DeskScope(try member(["admin"], team: ["editorial"])))
        XCTAssertNotEqual(before, DeskScope(try member(["moderator"], team: ["editorial", "finance"])))
        XCTAssertFalse(DeskScope(try member(team: ["unknown"])).studio)
        XCTAssertFalse(DeskScope(try member(team: ["inbox"], verified: false)).studio)
        XCTAssertFalse(DeskScope(nil).canManage)
        XCTAssertFalse(DeskScope(nil).studio)
        XCTAssertTrue(DeskScope(owner).isOwner)
        XCTAssertEqual(MacNavigation.studioTool("/studio/team")?.planFeature, "team")
        XCTAssertEqual(MacNavigation.studioTool("/studio/highlights")?.planFeature, "highlights")
        XCTAssertNil(MacNavigation.studioTool("/studio/kalender")?.planFeature)
    }

    func testAdminRouteMatrixRequiresKnownRolesPersonalWorkspaceAndVerifiedSession() throws {
        let moderation = ["meldungen", "massnahmen", "uploads", "creator"]
        for (key, path) in DeskLinkTarget.adminRoutes {
            let target = try XCTUnwrap(DeskLinkTarget("/admin/" + key))
            XCTAssertEqual(target.area.path, path)
            for role in ["invalid", "moderator", "admin"] {
                let account = try member([role])
                let expected = role == "admin" || role == "moderator" && moderation.contains(key)
                XCTAssertEqual(target.permits(isCreator: false, team: nil, roles: [role]), expected, key)
                XCTAssertEqual(DeskScope(account).permits(target.area, member: account), expected, key)
                var denied = try member([role], verified: false)
                XCTAssertFalse(DeskScope(denied).permits(target.area, member: denied))
                denied.mfaVerified = nil
                XCTAssertFalse(DeskScope(denied).permits(target.area, member: denied))
                let other = try member([role], team: ["moderation"])
                XCTAssertFalse(target.permits(isCreator: true, team: other.team, roles: [role]))
            }
        }
        XCTAssertNil(DeskLinkTarget("/admin/support/untrusted"))
        XCTAssertNil(DeskLinkTarget("/admin/unknown"))
    }

    func testAdminAndTeamActionCatalog() throws {
        let admin = try member(["admin"])
        let moderator = try member(["moderator"])
        let owner = try member()
        let unverified = try member(["admin"], verified: false)
        let team = try member(["admin"], team: ["moderation", "inbox", "editorial", "finance"])
        let actions = StudioAction.catalog.object.keys.filter { $0.contains(" /admin/") || $0.contains(" /team/") }
        XCTAssertEqual(actions.count, 26)
        for key in actions {
            let path = String(key.split(separator: " ")[1]).replacingOccurrences(of: ":id", with: id)
            let action = StudioAction(title: "", operation: key, path: path)
            XCTAssertTrue(action.permitted(by: admin), key)
            XCTAssertEqual(action.permitted(by: owner), path.hasPrefix("/team/"), key)
            XCTAssertEqual(action.permitted(by: moderator), path.hasPrefix("/team/") ||
                DeskArea.moderation.contains { path == $0.path || path.hasPrefix($0.path + "/") }, key)
            XCTAssertFalse(action.permitted(by: nil), key)
            XCTAssertFalse(action.permitted(by: team), key)
            XCTAssertFalse(action.permitted(by: unverified), key)
        }
    }

    func testTakeDismissAndBlockOnlyOpenReportsWithValidTargets() throws {
        let detail = Record([
            "report": ["id": id, "status": "open"],
            "options": [
                ["target_type": "post", "target_id": id, "action": "block_content", "active": false],
                ["target_type": "user", "target_id": id, "action": "suspend_account", "active": true],
                ["target_type": "creator", "target_id": id, "action": "hold_payouts", "active": false],
                ["target_type": "message", "target_id": id, "action": "hold_payouts", "active": false],
            ] as [[String: Any]],
        ] as [String: Any])
        let actions = AdminDecision.reportActions(detail, userID: user, admin: true)
        XCTAssertEqual(actions.count, 4)
        XCTAssertEqual(AdminDecision.reportActions(detail, userID: user, admin: false).count, 3)
        let take = try XCTUnwrap(actions[0].payload(actions[0].fields()))
        XCTAssertEqual(take["assigned_to"] as? String, user)
        XCTAssertEqual(take["status"] as? String, "in_review")
        let dismiss = try XCTUnwrap(actions[1].payload(actions[1].fields()))
        XCTAssertEqual(dismiss["status"] as? String, "dismissed")
        XCTAssertNil(dismiss["assigned_to"])
        let action = actions[2]
        let root = action.fields()
        XCTAssertThrowsError(try action.payload(root))
        root.child("reason")?.text = "Test"
        let payload = try XCTUnwrap(action.payload(root))
        XCTAssertEqual(payload["report_id"] as? String, id)
        XCTAssertEqual(payload["target_id"] as? String, id)
        XCTAssertFalse(action.editable("action"))
        let mod = try member(["moderator"])
        XCTAssertTrue(action.permitted(by: mod, payload: payload))
        XCTAssertFalse(actions[3].permitted(by: mod))
        XCTAssertFalse(action.permitted(by: mod, payload: ["action": "hold_payouts", "target_type": "creator"]))
        let closed = Record(["report": ["id": id, "status": "actioned"]])
        XCTAssertTrue(AdminDecision.reportActions(closed, userID: user, admin: true).isEmpty)
    }

    func testAdminPaymentsUseNestedRiskPaymentAndExcludePlans() throws {
        let area = try XCTUnwrap(DeskLinkTarget("/admin/zahlungen")?.area)
        let payment: [String: Any] = [
            "id": id, "status": "partially_refunded", "gross_minor": 1200,
            "refunded_minor": 300, "refund_pending_minor": 100, "currency": "CHF",
        ]
        let row = Record(["payment": payment])
        let action = try XCTUnwrap(area.rowActions(row, detail: row).first)
        XCTAssertEqual(action.path, "/admin/payments/" + id + "/refund")
        XCTAssertEqual(AdminDecision.remaining(action.seed), 800)
        let root = action.fields()
        root.child("amount_minor")?.text = "8.01"
        XCTAssertThrowsError(try action.payload(root))
        root.child("amount_minor")?.text = "8"
        XCTAssertEqual(try action.payload(root)?["amount_minor"] as? Int, 800)
        let exhausted = Record(["payment": payment.merging(["refund_pending_minor": 900]) { $1 }])
        XCTAssertTrue(area.rowActions(exhausted, detail: exhausted).isEmpty)
        let plan = Record(payment)
        XCTAssertTrue(area.rowActions(plan, detail: plan).isEmpty)
    }

    func testAccountRestrictionsAndTeamInvitationControls() throws {
        let account = try XCTUnwrap(DeskLinkTarget("/admin/konten")?.area)
        func available(_ data: [String: Any], own: Bool = false) -> [String] {
            account.rowActions(Record(["id": id]), detail: Record(["user": data, "own": own] as [String: Any])).map(\.operation)
        }
        let active: [String: Any] = ["id": id, "email_verified": true, "status": "active"]
        let staff = active.merging(["role": "moderator"]) { $1 }
        XCTAssertTrue(available(active).contains("put /admin/users/:id/role"))
        XCTAssertFalse(available(["status": "active"]).contains("put /admin/users/:id/role"))
        XCTAssertFalse(available(staff).contains("post /admin/users/:id/suspend"))
        XCTAssertFalse(available(staff).contains("post /admin/users/:id/deletion"))
        XCTAssertFalse(available(staff, own: true).contains("put /admin/users/:id/role"))
        XCTAssertTrue(available(staff, own: true).contains("post /admin/users/:id/sign-out"))
        let team = try XCTUnwrap(MacNavigation.studioTool("/studio/team"))
        XCTAssertTrue(team.topActions(Record(["items": [active], "limit": 1] as [String: Any])).isEmpty)
        let invite = try XCTUnwrap(team.topActions(Record()).first)
        let root = invite.fields()
        root.child("email")?.text = "test@example.test"
        let roles = try XCTUnwrap(root.child("roles"))
        XCTAssertThrowsError(try invite.payload(root))
        for role in ["inbox", "inbox", "editorial", "unknown"] {
            DeskTeamRoles.set(role, enabled: true, in: roles)
        }
        DeskTeamRoles.set("editorial", enabled: false, in: roles)
        XCTAssertEqual(try invite.payload(root)?["roles"] as? [String], ["inbox"])
        for status in ["active", "expired", "invited"] {
            let row = Record(["id": id, "status": status])
            XCTAssertEqual(team.rowActions(row, detail: row).contains { $0.path.hasSuffix("/invite") }, status != "active")
        }
    }
}
