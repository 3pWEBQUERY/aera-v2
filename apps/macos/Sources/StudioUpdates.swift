import SwiftUI

struct StudioTaskLink: View {
    let task: Record
    @Environment(MacNavigation.self) private var navigation: MacNavigation?
    @Environment(Session.self) private var session
    var body: some View {
        Button {
            guard let url = Routes.url(task["target_path"].string), Routes.primary(url) else { return }
            if let route = MacNavigation.workspace(url) { navigation?.go(route) }
            else if url.path.hasPrefix("/c/"), Routes.memberLink(url.absoluteString) != nil { session.present(url, task.name) }
        } label: {
            HStack {
                Label(task.name, systemImage: "checklist").font(.headline)
                Spacer()
                if task["due_at"].exists { Text(task["due_at"].date).foregroundStyle(.secondary) }
                Image(systemName: "chevron.right").foregroundStyle(.secondary)
            }.padding(14).deskSurface().contentShape(Rectangle())
        }.buttonStyle(.plain)
    }
}

enum StudioEvent {
    static let titles = ["joined": "Neues Mitglied", "renewed": "Verlängerung", "subscription": "Mitgliedschaft",
        "post": "Beitrag", "product": "Produkt", "tip": "Trinkgeld", "wish": "Wunschliste",
        "paid_message": "Bezahlte Nachricht", "message_unlock": "Nachricht freigeschaltet", "request": "Anfrage",
        "booking": "Call", "group_session": "Gruppen-Call", "gift": "Geschenk", "bundle": "Paket",
        "pass": "Fan-Pass", "question": "Frage", "course": "Kurs", "message": "Nachricht",
        "comment": "Kommentar", "follow": "Neuer Follower"]
    static func title(_ record: Record) -> String { titles[record["kind"].string] ?? "Kauf" }

    @MainActor static func destination(_ item: Record, team: Member.Team?) -> String? {
        let conversation = item["conversation_id"].string
        let first: String?
        switch item["kind"].string {
        case "message": first = UUID(uuidString: conversation) == nil ? "/studio/postfach" : "/studio/postfach/" + conversation
        case "paid_message": first = "/studio/postfach?filter=paid"
        case "request": first = "/studio/anfragen"
        case "booking": first = "/studio/calls"
        case "group_session": first = "/studio/calls/gruppen"
        case "question": first = "/studio/forum"
        case "comment": first = "/studio/kommentare"
        default: first = nil
        }
        let member = item["user_id"].string
        let person = UUID(uuidString: member) == nil ? nil : "/studio/mitglieder/" + member
        for route in [first, person, "/studio/einnahmen"].compactMap({ $0 }) {
            let path = StudioPageQuery(route).path
            if let area = MacNavigation.studioTool(path) ?? DeskLinkTarget(path)?.area, area.permits(team) { return route }
        }
        return nil
    }
}

private struct StudioEventRow: View {
    let item: Record
    @Environment(Session.self) private var session
    @Environment(MacNavigation.self) private var navigation: MacNavigation?
    var body: some View {
        let destination = StudioEvent.destination(item, team: session.member?.team)
        Button {
            if let destination { navigation?.go(destination) }
        } label: {
            HStack(spacing: 12) {
                Picture(photo: try? item["fan_avatar"].decode(Photo.self), initials: item["fan_name"].string.nonempty ?? "?")
                    .frame(width: 36, height: 36).clipShape(Circle())
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Text(item["fan_name"].string).fontWeight(.semibold).lineLimit(1)
                        Text(LocalizedStringKey(StudioEvent.title(item))).foregroundStyle(.secondary).lineLimit(2)
                    }
                    if !item["label"].string.isEmpty { Text(item["label"].string).lineLimit(1) }
                    Text(item["at"].date).font(.caption).foregroundStyle(.secondary)
                }
                Spacer(minLength: 0)
                if item["amount"].exists { Text(item["amount"].money).monospacedDigit().fontWeight(.semibold) }
                if item["needs_reply"].bool { Image(systemName: "arrowshape.turn.up.left").accessibilityLabel("Antwort ausstehend") }
                if destination != nil { Image(systemName: "chevron.right").foregroundStyle(.tertiary) }
            }.padding(.vertical, 6).contentShape(Rectangle())
        }.buttonStyle(.plain).disabled(destination == nil)
    }
}

struct StudioHistory: View {
    @State private var cursor: String
    init(opening: StudioPageQuery) { _cursor = State(initialValue: opening["cursor"]) }
    var body: some View {
        VStack(alignment: .leading) {
            HStack {
                Text("Aktivität").font(.largeTitle.bold())
                Spacer()
                if !cursor.isEmpty { Button("Zur ersten Seite") { cursor = "" } }
            }.padding()
            MemberList("/studio/activity?limit=25".studioCursor(cursor)) { _, rows, _ in
                Records(rows, empty: "Noch keine Aktivität") { StudioEventRow(item: $0) }
            }
        }
    }
}

struct StudioUpdates: View {
    let wide: Bool
    let days: Int
    @Binding var pins: [Record]
    @Environment(MacNavigation.self) private var navigation: MacNavigation?
    @State private var status = "published"
    @State private var drafts = [Record]()
    let select: (String) -> Void
    @Environment(Session.self) private var session
    @State private var activity = MemberResource()
    @State private var scheduled = [Record]()
    @State private var published = [Record]()
    @State private var editor: PublicationTarget?
    @State private var issue: String?
    @State private var loading = true
    @State private var revision = 0
    private var team: Member.Team? { session.member?.team }
    private var editorial: Bool { team?.roles.contains("editorial") ?? true }
    private var events: Bool { MacNavigation.studioTool("/studio/aktivitaet")?.permits(team) == true }
    private let recent = "/studio/activity?limit=4"

    var body: some View {
        let layout = wide ? AnyLayout(HStackLayout(alignment: .top, spacing: 16)) : AnyLayout(VStackLayout(spacing: 16))
        layout {
            if events {
                VStack(alignment: .leading, spacing: 10) {
                    headline("Aktivität", "/studio/activity")
                    if let problem = activity.problem { Retry(error: problem) { await activity.fetch(recent, session.api) } }
                    else if activity.loading { ProgressView() }
                    else { Records(activity.rows, empty: "Noch keine Aktivität") { StudioEventRow(item: $0) } }
                }.padding().frame(maxWidth: .infinity, alignment: .leading).deskSurface()
                    .task { await activity.fetch(recent, session.api) }
            }
            if editorial {
                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        Text("Beiträge").font(.title3.bold())
                        Spacer()
                        Button("Alle anzeigen") { navigation?.go("/studio/beitraege?status=" + status) }.buttonStyle(.link)
                        Button("Neuer Beitrag", systemImage: "plus") { editor = PublicationTarget() }.labelStyle(.iconOnly)
                    }
                    Picker("Status", selection: $status) {
                        Text("Veröffentlicht").tag("published")
                        Text("Geplant").tag("scheduled")
                        Text("Entwürfe").tag("draft")
                    }.pickerStyle(.segmented).labelsHidden()
                    if let issue { Retry(error: issue) { await load() } }
                    else if loading { ProgressView() }
                    else {
                        switch status {
                        case "scheduled": posts(scheduled, empty: "Keine geplanten Beiträge")
                        case "draft": posts(drafts, empty: "Keine Entwürfe")
                        default: posts(published, empty: "Keine Beiträge")
                        }
                        if status != "scheduled", let first = scheduled.first {
                            Divider()
                            headline("Geplant", "/studio/kalender")
                            posts([first], empty: "")
                        }
                    }
                }.padding().frame(maxWidth: .infinity, alignment: .leading).deskSurface()
                    .task(id: "\(days)-\(revision)") { await load() }
                    .sheet(item: $editor, onDismiss: { revision += 1 }) { PostEditor($0) }
            }
        }
    }

    private func headline(_ title: String, _ path: String) -> some View {
        HStack {
            Text(LocalizedStringKey(title)).font(.title3.bold())
            Spacer()
            Button("Alle anzeigen") { select(path) }.buttonStyle(.link)
        }
    }
    private func posts(_ rows: [Record], empty: String) -> some View {
        Records(Array(rows.prefix(4)), empty: empty) { post in
            Button { editor = PublicationTarget(post: post) } label: {
                HStack {
                    Image(systemName: "doc.text").foregroundStyle(Color.ovateo)
                    Text(post.name.nonempty ?? "—").font(.headline).lineLimit(2)
                    Spacer()
                    Text(post["published_at"].exists ? post["published_at"].date : post["publish_at"].date)
                        .font(.caption).foregroundStyle(.secondary)
                }.padding(.vertical, 6).contentShape(Rectangle())
            }.buttonStyle(.plain)
        }
    }
    private func load() async {
        issue = nil
        loading = true
        defer { if !Task.isCancelled { loading = false } }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = session.member?.editorialZone ?? .current
        let today = calendar.startOfDay(for: .now)
        let from = calendar.date(byAdding: .day, value: 1 - days, to: today) ?? today
        let to = calendar.date(byAdding: .day, value: 1, to: today) ?? .now
        let path = Routes.query("/posts", [("from", from.ISO8601Format()), ("to", to.ISO8601Format())])
        do {
            let queue = try await session.api.publicationRows("/posts?status=scheduled")
            let recent = try await session.api.publicationRows(path)
            let latest = try await session.api.record("/posts?status=published&limit=4")
            let unfinished = try await session.api.record("/posts?status=draft&limit=4")
            try Task.checkCancellation()
            scheduled = queue.sorted { $0["publish_at"].string < $1["publish_at"].string }
            pins = recent.filter { $0["published_at"].exists }
            published = latest.items.sorted { $0["published_at"].string > $1["published_at"].string }
            drafts = unfinished.items
        } catch { if !Task.isCancelled { issue = error.localizedDescription } }
    }
}
