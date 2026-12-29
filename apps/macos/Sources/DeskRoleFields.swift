import SwiftUI

extension StudioAction {
    /// A decision from a report uses a server-provided target and action.
    func editable(_ key: String) -> Bool {
        switch operation {
        case "patch /admin/reports/:id" where seed.id.isEmpty:
            return key == "note" && seed["status"].string == "dismissed"
        case "post /admin/moderation-actions" where seed["report_id"].exists:
            return key == "reason"
        default:
            return true
        }
    }
}

struct DeskPlatformRole: View {
    let field: StudioField
    let account: Record
    var body: some View {
        Picker("Rolle", selection: Binding(
            get: { field.text }, set: { field.text = $0; field.edited = true }
        )) {
            Text("Keine Rolle").tag("")
            if AdminDecision.canGrant(account) {
                Text("Moderation").tag("moderator")
                Text("Administration").tag("admin")
            } else if let role = account["role"].string.nonempty {
                Text(role == "admin" ? "Administration" : "Moderation").tag(role)
            }
        }
    }
}

struct DeskTeamRoles: View {
    let field: StudioField
    static let names = ["editorial": "Redaktion", "moderation": "Moderation", "inbox": "Postfach", "finance": "Finanzen"]
    static func set(_ role: String, enabled: Bool, in field: StudioField) {
        guard DeskScope.recognizedRoles.contains(role) else { return }
        if enabled {
            guard !field.children.contains(where: { $0.text == role }) else { return }
            field.append()
            field.children.last?.text = role
        } else {
            field.children.removeAll { $0.text == role }
            field.edited = true
        }
    }
    var body: some View {
        Section("Rollen") {
            ForEach(["editorial", "moderation", "inbox", "finance"], id: \.self) { role in
                Toggle(LocalizedStringKey(Self.names[role] ?? role), isOn: Binding(
                    get: { field.children.contains { $0.text == role } },
                    set: { Self.set(role, enabled: $0, in: field) }
                )).toggleStyle(.checkbox)
            }
        }
    }
}

/// The web studio checks plan_access before mounting these features, including detail links.
struct DeskPlanGate<Content: View>: View {
    let area: DeskArea
    @ViewBuilder var content: () -> Content
    @Environment(Session.self) private var session
    @State private var profile = MemberResource()

    var body: some View {
        if let key = area.planFeature {
            Group {
                if let error = profile.problem {
                    Retry(error: error) { await load() }
                } else if let value = profile.value {
                    if value["plan_access"][key].bool {
                        content()
                    } else {
                        ContentUnavailableView {
                            Label(LocalizedStringKey(area.name), systemImage: "lock")
                        } description: {
                            Text("Diese Funktion ist im aktuellen Tarif nicht enthalten.")
                        } actions: {
                            if DeskScope(session.member).isOwner {
                                NavigationLink("Tarif und Rechnungen") { CreatorPlan() }
                            }
                        }
                    }
                } else {
                    ProgressView()
                }
            }.task(id: key) { await load() }
        } else {
            content()
        }
    }
    private func load() async { await profile.fetch("/creators/me", session.api) }
}

extension DeskArea {
    var planFeature: String? {
        switch base {
        case "/creators/me/highlights", "/creators/me/highlight-sources": "highlights"
        case "/team": "team"
        default: nil
        }
    }
}
