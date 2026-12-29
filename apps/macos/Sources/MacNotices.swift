import SwiftUI

enum NoticeFilter: String, CaseIterable {
    case all, unread, read

    func path(cursor: String?) -> String {
        Routes.query("/community-notices", [("status", self == .all ? nil : rawValue), ("cursor", cursor)])
    }
}

struct FanNotice: Decodable, Identifiable {
    let notice: Notices.Notice
    let actorAvatar: Photo?
    let readTarget: [String: String]?
    var id: String { notice.id }

    init(from decoder: Decoder) throws {
        struct Subject: Decodable { let id: String? }
        struct Details: Decodable { let thread, post: Subject?; let actorAvatar: Photo? }
        let details = try Details(from: decoder)
        notice = try Notices.Notice(from: decoder)
        actorAvatar = details.actorAvatar
        // Sending an empty body would mark *every* notice as read.
        if notice.kind == "post_comment", let id = details.post?.id, UUID(uuidString: id) != nil {
            readTarget = ["kind": "post_comment", "post_id": id]
        } else if let id = details.thread?.id, UUID(uuidString: id) != nil {
            readTarget = ["thread_id": id]
        } else {
            readTarget = nil
        }
    }

    var kind: LocalizedStringKey {
        switch notice.kind {
        case "reply": "Antwort"
        case "mention": "Erwähnung"
        case "topic": "Neues Thema"
        case "post_comment": "Kommentar"
        case "announcement": "Ankündigung"
        case "approved": "Freigegeben"
        case "removed": "Entfernt"
        case "question": "Frage"
        default: "Mitteilung"
        }
    }

    @MainActor func markRead(in community: Community) async {
        guard !notice.read, let readTarget else { return }
        do {
            _ = try await community.api.record("/community-notices/read", .post, readTarget)
            await community.refreshBadges()
        } catch { if !Task.isCancelled { community.failure = error.localizedDescription } }
    }
}

@MainActor @Observable final class FanNoticeList {
    struct Result: Decodable {
        let items: [FanNotice]
        let nextCursor: String?
        let unread: Int
    }

    struct Day: Identifiable {
        let id: Date
        var items: [FanNotice]
    }

    private(set) var entries = [FanNotice]()
    private(set) var loading = false
    private(set) var cursor: String?
    private(set) var error: String?
    private var selection: NoticeFilter?
    private var initialCursor: String?
    init(initialCursor: String? = nil) {
        self.initialCursor = initialCursor.flatMap { $0.utf8.count <= 1024 ? $0.nonempty : nil }
    }
    private var generation = 0

    func groups(calendar: Calendar) -> [Day] {
        var result = [Day]()
        for entry in entries {
            let date = calendar.startOfDay(for: entry.notice.createdAt.apiDate ?? .distantPast)
            if result.last?.id == date { result[result.count - 1].items.append(entry) }
            else { result.append(Day(id: date, items: [entry])) }
        }
        return result
    }

    func markAll(_ community: Community, filter: NoticeFilter) async {
        guard !loading else { return }
        loading = true
        do {
            try await community.api.change(.post, "/community-notices/read", values: [:])
            community.noticeCount = 0
            await load(community, filter: selection ?? filter)
        } catch {
            loading = false
            if !Task.isCancelled { self.error = error.localizedDescription }
        }
    }

    func load(_ community: Community, filter: NoticeFilter, more: Bool = false) async {
        if more && (loading || selection != filter || cursor == nil) { return }
        generation += 1
        let revision = generation
        if selection != filter {
            if selection != nil { initialCursor = nil }
            entries = []
            cursor = nil
            selection = filter
        }
        loading = true
        error = nil
        defer { if revision == generation { loading = false } }
        do {
            var page: Result = try await community.api.get(filter.path(cursor: more ? cursor : initialCursor))
            if !more && initialCursor != nil && page.items.isEmpty && revision == generation {
                initialCursor = nil
                page = try await community.api.get(filter.path(cursor: nil))
            }
            guard revision == generation, !Task.isCancelled else { return }
            var seen = Set((more ? entries : []).map(\.id))
            entries = (more ? entries : []) + page.items.filter { seen.insert($0.id).inserted }
            community.noticeCount = page.unread
            cursor = page.nextCursor
        } catch { if revision == generation && !Task.isCancelled { self.error = error.localizedDescription } }
    }
}

struct NoticesView: View {
    @Environment(Session.self) private var session
    @Environment(Community.self) private var community
    @Environment(\.calendar) private var calendar
    @State private var filter = NoticeFilter.all
    @State private var list: FanNoticeList
    init(initialCursor: String? = nil) {
        _list = State(initialValue: FanNoticeList(initialCursor: initialCursor))
    }

    private var localCalendar: Calendar {
        var result = calendar
        if let name = session.member?.timeZone, let zone = TimeZone(identifier: name) { result.timeZone = zone }
        return result
    }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 18) {
                HStack {
                    Text("Mitteilungen").font(.largeTitle.bold())
                    if community.noticeCount > 0 {
                        Text("\(community.noticeCount)").font(.headline).padding(.horizontal, 9).padding(.vertical, 4)
                            .foregroundStyle(.white).background(Color.ovateo, in: Capsule())
                    }
                    Spacer()
                    NavigationLink { NotificationSettings() } label: {
                        Label("Benachrichtigungen", systemImage: "gearshape")
                    }
                }
                ViewThatFits(in: .horizontal) {
                    HStack { tabs; Spacer(); markAll }
                    VStack(alignment: .leading) { tabs; markAll }
                }
                ForEach(list.groups(calendar: localCalendar)) { group in
                    HStack {
                        Text(group.id, format: .dateTime.weekday(.wide).day().month(.wide).year()).font(.headline)
                        Text("\(group.items.count)").foregroundStyle(.secondary)
                    }
                    ForEach(group.items) { entry in row(entry) }
                }
                if let error = list.error {
                    Retry(error: error) { await list.load(community, filter: filter, more: list.cursor != nil) }
                } else if list.loading { ProgressView().frame(maxWidth: .infinity) }
                else if list.entries.isEmpty {
                    ContentUnavailableView {
                        Label("Keine Mitteilungen", systemImage: "bell")
                    } description: {
                        Text("Hier erscheinen Antworten und Erwähnungen aus deinen Communities.")
                    } actions: {
                        if filter == .all {
                            Button("Creator entdecken") { session.open("/entdecken", "Entdecken") }
                        } else { Button("Alle anzeigen") { filter = .all } }
                    }
                } else if list.cursor != nil {
                    Button("Ältere Mitteilungen") { Task { await list.load(community, filter: filter, more: true) } }
                        .frame(maxWidth: .infinity)
                }
            }.padding(24).frame(maxWidth: 1050).frame(maxWidth: .infinity)
        }
        .canvas().navigationTitle("Mitteilungen")
        .environment(\.timeZone, localCalendar.timeZone)
        .task(id: "\(session.revision)-\(session.push.revision)-\(filter.rawValue)") {
            await list.load(community, filter: filter)
        }
        .refreshable { await list.load(community, filter: filter) }
    }

    private var tabs: some View {
        Picker("Mitteilungen", selection: $filter) {
            Text("Alle").tag(NoticeFilter.all)
            Text("Ungelesen").tag(NoticeFilter.unread)
            Text("Gelesen").tag(NoticeFilter.read)
        }.pickerStyle(.segmented).labelsHidden().fixedSize()
    }

    @ViewBuilder private var markAll: some View {
        if community.noticeCount > 0 {
            Button("Alle als gelesen markieren", systemImage: "checkmark.circle") {
                Task { await list.markAll(community, filter: filter) }
            }.disabled(list.loading)
        }
    }

    private func row(_ entry: FanNotice) -> some View {
        let notice = entry.notice
        let actor = notice.actor?.nonempty ?? notice.creator.name
        return Button {
            Task { await entry.markRead(in: community) }
            session.open(notice.creator.site + notice.path, notice.creator.name)
        } label: {
            HStack(alignment: .top, spacing: 14) {
                Picture(photo: entry.actorAvatar, initials: actor).frame(width: 42, height: 42).clipShape(Circle())
                VStack(alignment: .leading, spacing: 6) {
                    HStack {
                        if !notice.read {
                            Circle().fill(Color.ovateo).frame(width: 8, height: 8).accessibilityLabel("Ungelesen")
                        }
                        Text(actor).fontWeight(.medium).lineLimit(1)
                        Text(entry.kind).foregroundStyle(.secondary)
                        Spacer()
                        if let date = notice.createdAt.apiDate {
                            Text(date, style: .time).font(.callout).foregroundStyle(.secondary)
                        }
                    }
                    Text(notice.title).font(.headline)
                    if !notice.excerpt.isEmpty { Text(notice.excerpt).lineLimit(3) }
                    if let reason = notice.reason { Text(reason).foregroundStyle(.secondary) }
                    Text(notice.creator.name).font(.caption).foregroundStyle(.secondary)
                }
            }.padding(16).deskSurface(highlighted: !notice.read)
        }.buttonStyle(.plain).multilineTextAlignment(.leading)
    }
}
