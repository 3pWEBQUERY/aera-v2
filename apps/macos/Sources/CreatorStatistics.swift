import SwiftUI

/// Only the fields used for creator statistics are sent. Keep the preference local to this Mac and account.
enum CreatorStatistic {
    case profile(String)
    case article(String, String)
    case links(String, String)
    case football(String, String)
    case click(String, String?)
    static func preference(_ user: String) -> String { "creator.statistics." + user }
    var request: (path: String, body: [String: Any])? {
        switch self {
        case .click(let block, let network):
            guard UUID(uuidString: block) != nil else { return nil }
            return (
                "/link-blocks/" + block.segment + "/clicks",
                network.flatMap { $0.count <= 40 ? ["network": $0] : nil } ?? [:]
            )
        case .football(let handle, let id), .article(let handle, let id):
            guard CreatorOptions.validHandle(handle), UUID(uuidString: id) != nil else { return nil }
            if case .football = self { return ("/visits", ["page": "football", "handle": handle, "book": id]) }
            return ("/visits", ["handle": handle, "post_id": id])
        case .links(let handle, let slug):
            guard CreatorOptions.validHandle(handle),
                slug.isEmpty || slug.range(of: "^[a-z0-9-]{1,100}$", options: .regularExpression) != nil
            else { return nil }
            var body = ["handle": handle, "page": "links"]
            if !slug.isEmpty { body["slug"] = slug }
            return ("/visits", body)
        case .profile(let handle):
            guard CreatorOptions.validHandle(handle) else { return nil }
            return ("/visits", ["handle": handle])
        }
    }
    @MainActor func send(_ session: Session, origin: PurchaseOrigin? = nil) async {
        guard let account = session.member, account.team == nil, session.phase == .signedIn,
            UserDefaults.standard.bool(forKey: Self.preference(account.id)), let request
        else { return }
        let extra = origin?.visitFields(for: request.body["handle"] as? String ?? "") ?? [:]
        _ = try? await session.api.record(request.path, .post, request.body.merging(extra) { value, _ in value })
    }
}

private struct PageStatistic: ViewModifier {
    let visit: CreatorStatistic
    @Environment(Session.self) private var session
    @Environment(\.purchaseOrigin) private var origin
    @State private var counted = false
    func body(content: Content) -> some View {
        content.task {
            guard !counted else { return }
            counted = true
            await visit.send(session, origin: origin)
        }
    }
}
private struct ClickStatistic: ViewModifier {
    let block: String
    var network: String?
    @Environment(Session.self) private var session
    func body(content: Content) -> some View {
        content.simultaneousGesture(
            TapGesture().onEnded {
                Task { await CreatorStatistic.click(block, network).send(session) }
            })
    }
}
extension View {
    func creatorVisit(_ visit: CreatorStatistic) -> some View { modifier(PageStatistic(visit: visit)) }
    func creatorClick(_ block: String, network: String? = nil) -> some View {
        modifier(ClickStatistic(block: block, network: network))
    }
}
struct StatisticPreference: View {
    @AppStorage var enabled: Bool
    init(user: String) { _enabled = AppStorage(wrappedValue: false, CreatorStatistic.preference(user)) }
    var body: some View {
        Section {
            Toggle("Seitenaufrufe und Linkklicks für Creator-Statistiken erfassen", isOn: $enabled)
        } footer: {
            Text(
                "Ovateo erhält die aufgerufene Seite und den angeklickten Linkbaustein. Auch Einblendungen und Klicks bei bezahlten Folgenpartnerschaften werden erfasst. Aufrufe können als Aktivität deines Kontos zählen. Die Einstellung gilt auf diesem Mac."
            )
        }
    }
}
