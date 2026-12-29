import SwiftUI

struct ForumLinkSelection {
    let search: String, saved: Bool
    let cursor: String?
    var filters = ForumFilter()
    var replies = ReplyFilter()
    init(source: URL?, forum: Record = Record(), topic: Record = Record(), signedIn: Bool = true) {
        let link = FanLink(source)
        search = link.query
        saved = search.isEmpty && signedIn && !forum.exists && link["gespeichert"] == "ja"
        cursor = link.cursor
        filters.order =
            ["neu": "new", "beste": "top", "umstritten": "controversial"][link["sortierung"] ?? ""] ?? "hot"
        filters.period = ["tag": "day", "woche": "week", "monat": "month"][link["zeitraum"] ?? ""] ?? "all"
        if let tag = link["kennzeichen"],
            forum["flairs"].array.contains(where: { $0.id == tag && $0["kind"].string == "thread" })
        {
            filters.flair = tag
        }
        replies.order = ["neu": "new", "alt": "old"][link["antworten"] ?? ""] ?? "best"
        if let id = link["ast"], UUID(uuidString: id) != nil { replies.branch = [id] }
        if topic["round"].exists {
            replies.questions = ["offen": "open", "beantwortet": "answered"][link["fragen"] ?? ""] ?? ""
        }
    }
}

struct ForumBanNote: View {
    let viewer: Record
    var body: some View {
        let ban = viewer["ban"]
        if ban.exists {
            VStack(alignment: .leading, spacing: 5) {
                Label(
                    ban["kind"].string == "mute" ? "Stummgeschaltet" : "Gesperrt",
                    systemImage: "exclamationmark.triangle.fill"
                ).font(.headline)
                Text(ban["reason"].string).textSelection(.enabled)
                if ban["ends_at"].exists { LabeledContent("Bis", value: ban["ends_at"].date) }
            }.padding(14).frame(maxWidth: .infinity, alignment: .leading).background(
                .orange.opacity(0.11), in: .rect(cornerRadius: 14))
        }
    }
}

struct ForumAccess: View {
    let handle: String
    let offer: Record
    var title: LocalizedStringKey = "Mitgliedschaft erforderlich"
    @Environment(Session.self) private var session
    @State private var creator = ""
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Label(title, systemImage: "lock").font(.headline)
            if offer["kind"].string == "follow" {
                NavigationLink("Folgen") { FollowLanding(handle: handle) }
            } else if offer["tier"].exists {
                let tier = offer["tier"]
                let price = tier["price"]
                Text(tier.name).font(.title3.bold())
                if price.exists {
                    HStack {
                        Text(price.money)
                        Text("/ Monat")
                        Spacer()
                        if session.member == nil {
                            Button("Anmelden") { session.signInPage = .email }
                        } else if !creator.isEmpty {
                            CheckoutLink(creatorID: creator, kind: "tier", item: tier, price: price)
                        }
                    }
                }
            }
            NavigationLink("Zur Seite") { CreatorView(original: Creator(id: "", handle: handle, name: "@" + handle)) }
        }.padding(15).frame(maxWidth: .infinity, alignment: .leading).deskSurface().task(id: handle) {
            guard offer["tier"]["price"].exists else { return }
            if let data = try? await session.api.record("/creators/" + handle.segment) { creator = data["creator"].id }
        }
    }
}

struct ModerationHistoryLog: View {
    let prefix: String
    let handle: String
    let initial: String?
    @Environment(Session.self) private var session
    @State private var reset = false
    private var path: String {
        let route = prefix + "log"
        guard !reset, let initial else { return route }
        return route.studioCursor(initial)
    }
    var body: some View {
        MemberList(path) { _, rows, _ in
            if !reset, initial != nil { Button("Zur ersten Seite") { reset = true } }
            Records(rows, empty: "Keine Einträge") { entry in
                VStack(alignment: .leading, spacing: 6) {
                    HStack {
                        Text(DeskText.label(entry["action"].string)).bold()
                        Spacer()
                        Text(entry["created_at"].date).font(.caption).foregroundStyle(.secondary)
                    }
                    Text(
                        [entry["actor"].string, entry["target"].string].filter { !$0.isEmpty }.joined(separator: " → "))
                    if let reason = entry["reason"].string.nonempty { Text(reason).textSelection(.enabled) }
                    let topic = entry["thread"]
                    if topic["path"].string.hasPrefix("/forum/") {
                        Button(topic.name) { session.open("/c/" + handle.segment + topic["path"].string, topic.name) }
                    }
                }.padding(.vertical, 6)
            }
        }.id(path)
    }
}
