import Foundation

/// Identifies the workspace which supplied the data on screen. A role change must also
/// invalidate an open editor, even when it happens to grant the same operation elsewhere.
struct DeskScope: Hashable {
    static let recognizedRoles: Set<String> = ["editorial", "moderation", "inbox", "finance"]
    let userID: String?
    let ownerID: String?
    let teamID: String?
    let roles: Set<String>
    let teamRoles: Set<String>
    let secondFactor: Bool

    init(_ member: Member?) {
        userID = member?.id
        ownerID = member?.creatorId
        teamID = member?.team?.creatorId
        roles = Set(member?.roles ?? [])
        teamRoles = Set(member?.team?.roles ?? []).intersection(Self.recognizedRoles)
        secondFactor = member?.mfaVerified == true && member?.mfaRequired == false
    }

    var canManage: Bool { teamID == nil && (roles.contains("admin") || roles.contains("moderator")) }
    var isOwner: Bool { teamID == nil && ownerID != nil }
    var studio: Bool { teamID == nil ? isOwner : secondFactor && !teamRoles.isEmpty }

    static func permitsAdmin(_ path: String, roles: [String], team: Member.Team?) -> Bool {
        guard team == nil else { return false }
        if DeskArea.moderation.contains(where: { $0.path == path }) {
            return roles.contains("moderator") || roles.contains("admin")
        }
        return roles.contains("admin") && DeskArea.administration.contains(where: { $0.path == path })
    }

    func permits(_ area: DeskArea, member: Member?) -> Bool {
        if area.base.hasPrefix("/admin/") {
            return secondFactor && Self.permitsAdmin(area.base, roles: Array(roles), team: member?.team)
        }
        return studio && area.permits(member?.team)
    }
}

extension StudioAction {
    func permitted(by member: Member?, payload: [String: Any]? = nil) -> Bool {
        guard let member, allowed(member.team) else { return false }
        if member.team != nil || path.hasPrefix("/team/members") {
            guard member.mfaVerified == true && !member.mfaRequired else { return false }
        }
        guard path.hasPrefix("/admin/") else { return true }
        let area = "/" + path.split(separator: "/").prefix(2).joined(separator: "/")
        let scope = DeskScope(member)
        guard scope.secondFactor, DeskScope.permitsAdmin(
            area == "/admin/support-sessions" ? "/admin/users" : area,
            roles: member.roles ?? [], team: member.team)
        else { return false }
        if area == "/admin/moderation-actions" {
            let action = payload?["action"] as? String ?? seed["action"].string
            if action == "hold_payouts" && !scope.roles.contains("admin") { return false }
            if let payload, operation == "post /admin/moderation-actions" {
                let target = payload["target_type"] as? String ?? ""
                guard AdminDecision.choices(for: target, admin: scope.roles.contains("admin")).contains(action) else {
                    return false
                }
            }
        }
        return true
    }
}

enum AdminDecision {
    static func remaining(_ payment: Record) -> Int {
        max(0, payment["gross_minor"].number - payment["refunded_minor"].number - payment["refund_pending_minor"].number)
    }

    static func canGrant(_ account: Record) -> Bool {
        account["status"].string == "active" && !account["is_guest"].bool
            && account["email_verified"].bool && !account["deletion"].exists
    }

    static func choices(for target: String, admin: Bool) -> [String] {
        switch target {
        case "post", "comment", "product", "message", "media", "forum_thread", "forum_comment": ["block_content"]
        case "creator": admin ? ["suspend_account", "hold_payouts"] : ["suspend_account"]
        case "user": ["suspend_account"]
        default: []
        }
    }

    static func reportActions(_ detail: Record, userID: String, admin: Bool) -> [StudioAction] {
        let report = detail["report"]
        guard !report.id.isEmpty, ["open", "in_review"].contains(report["status"].string) else { return [] }
        let path = "/admin/reports/" + report.id.segment
        var actions = [StudioAction]()
        if !userID.isEmpty && report["assigned_to"].string != userID {
            actions.append(StudioAction(
                title: "Meldung übernehmen", operation: "patch /admin/reports/:id", path: path,
                seed: Record(["status": "in_review", "assigned_to": userID])))
        }
        actions.append(StudioAction(
            title: "Meldung abweisen", operation: "patch /admin/reports/:id", path: path,
            seed: Record(["status": "dismissed"]), message: "Meldung abweisen?"))
        for option in detail["options"].array where !option["active"].bool {
            let target = option["target_type"].string
            let action = option["action"].string
            guard choices(for: target, admin: admin).contains(action), !option["target_id"].string.isEmpty else { continue }
            let title: String
            switch action {
            case "block_content": title = "Inhalt sperren"
            case "hold_payouts": title = "Auszahlungen anhalten"
            default: title = target == "creator" ? "Creator-Seite sperren" : "Konto sperren"
            }
            actions.append(StudioAction(
                title: title, operation: "post /admin/moderation-actions", path: "/admin/moderation-actions",
                seed: Record(["report_id": report.id, "target_type": target,
                              "target_id": option["target_id"].string, "action": action]),
                message: "Diese Massnahme durchsetzen?", destructive: true))
        }
        return actions
    }
}
