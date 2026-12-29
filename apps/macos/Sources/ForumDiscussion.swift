import SwiftUI

struct ForumFilter {
    var order = "hot"
    var period = "all"
    var flair = ""
    func path(_ id: String, base: String, query: String) -> String {
        let search = query.trimmedMarketText
        if !search.isEmpty {
            return Routes.query(
                String(base.dropLast("/forums".count)) + "/threads",
                [("forum_id", id), ("query", String(search.prefix(120)))])
        }
        return Routes.query(
            "/forums/" + id.segment + "/threads",
            [
                ("sort", order == "hot" ? nil : order), ("period", order == "top" && period != "all" ? period : nil),
                ("flair_id", flair),
            ])
    }
}

struct ForumFiltering: View {
    let forum: Record
    @Binding var filters: ForumFilter
    private var sorting: some View {
        Picker("Sortierung", selection: $filters.order) {
            Text("Aktuell").tag("hot")
            Text("Neueste zuerst").tag("new")
            Text("Beste").tag("top")
            Text("Kontrovers").tag("controversial")
        }.labelsHidden().fixedSize()
    }

    var body: some View {
        HStack {
            ViewThatFits(in: .horizontal) {
                sorting.pickerStyle(.segmented)
                sorting.pickerStyle(.menu)
            }
            if filters.order == "top" {
                Picker("Zeitraum", selection: $filters.period) {
                    Text("Heute").tag("day")
                    Text("Diese Woche").tag("week")
                    Text("Dieser Monat").tag("month")
                    Text("Gesamt").tag("all")
                }.labelsHidden().fixedSize()
            }
            let labels = forum["flairs"].array.filter { $0["kind"].string != "member" }
            if !labels.isEmpty {
                Picker("Kategorie", selection: $filters.flair) {
                    Text("Alle Kategorien").tag("")
                    ForEach(labels, id: \.id) { row in Text(row.name).tag(row.id) }
                }.labelsHidden()
            }
        }
    }
}

struct ReplyFilter {
    var order = "best"
    var questions = ""
    var branch = [String]()
    func path(_ topic: String) -> String {
        Routes.query(
            "/threads/" + topic.segment + "/comments",
            [
                ("sort", order == "best" ? nil : order), ("questions", branch.isEmpty ? questions : nil),
                ("parent_id", branch.last),
            ])
    }
    func depths(_ items: [Record]) -> [String: Int] {
        var count = [String: Int]()
        for item in items {
            if let parent = item["parent_id"].string.nonempty { count[parent, default: 0] += 1 }
        }
        return count
    }
}

struct ForumReplies: View {
    let topic: Record
    let viewer: Record
    let forum: Record
    let changed: () async -> Void
    @Environment(Session.self) private var session
    @State private var filter = ReplyFilter()
    @State private var comments = MemberResource()
    @State private var parent: Record?
    @State private var writing = ForumWriting()
    @State private var author = ""
    init(topic: Record, viewer: Record, forum: Record, changed: @escaping () async -> Void, source: URL? = nil) {
        self.topic = topic
        self.viewer = viewer
        self.forum = forum
        self.changed = changed
        _filter = State(initialValue: ForumLinkSelection(source: source, topic: topic).replies)
    }
    private var path: String { filter.path(topic.id) }
    private var writable: Bool {
        session.member != nil && forum["can_comment"].bool
            && (!topic["closed"].bool || ["moderator", "creator"].contains(viewer["role"].string))
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Text("Antworten").font(.title2.bold())
                Text(topic["comment_count"].number, format: .number).foregroundStyle(.secondary)
                Spacer()
            }
            controls
            if writable { composer }
            if let issue = comments.problem { Retry(error: issue) { await load() } }
            if comments.loading { ProgressView().controlSize(.small) }
            if comments.value != nil && comments.rows.isEmpty && !comments.loading {
                Text("Noch keine Antworten").foregroundStyle(.secondary).padding(.vertical, 10)
            }
            let counts = filter.depths(comments.rows)
            let offset = comments.rows.map { $0["depth"].number }.min() ?? 1
            Records(comments.rows) { row in
                entry(row, missing: row["reply_count"].number - (counts[row.id] ?? 0))
                    .padding(.leading, CGFloat(max(0, min(5, row["depth"].number - offset))) * 18)
            }
            if comments.cursor != nil {
                Button("Mehr laden") { Task { await comments.fetch(path, session.api, more: true) } }.disabled(
                    comments.loading)
            }
        }.task(id: path) { await load() }
    }
    private var controls: some View {
        HStack {
            if !filter.branch.isEmpty {
                Button("Zurück", systemImage: "chevron.left") {
                    filter.branch.removeLast()
                    parent = nil
                }
                Button("Alle Antworten") {
                    filter.branch = []
                    parent = nil
                }
            }
            Picker("Sortierung", selection: $filter.order) {
                Text("Beste").tag("best")
                Text("Neueste zuerst").tag("new")
                Text("Älteste zuerst").tag("old")
            }.labelsHidden().fixedSize()
            if filter.branch.isEmpty && (topic["round"].exists || topic["type"].string == "questions") {
                Picker("Fragen", selection: $filter.questions) {
                    Text("Alle Fragen").tag("")
                    Text("Offen").tag("open")
                    Text("Beantwortet").tag("answered")
                }.labelsHidden().fixedSize()
            }
        }
    }
    private var composer: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let parent {
                HStack {
                    Label(parent["author"].name, systemImage: "arrowshape.turn.up.left")
                    Spacer()
                    Button("Antwort abbrechen") { self.parent = nil }
                }
            }
            if viewer["needs_name"].bool { TextField("Anzeigename", text: $author) }
            ForumFields(forum: forum.id, writing: $writing, compact: true, prompt: "Antwort schreiben")
            ActionButton("Senden", system: "paperplane") {
                var fields: [String: Any] = ["blocks": try writing.payload()]
                fields["parent_id"] = parent?.id
                if viewer["needs_name"].bool { fields["author_name"] = author.trimmedMarketText }
                _ = try await session.api.record("/threads/" + topic.id.segment + "/comments", .post, fields)
                writing = ForumWriting()
                parent = nil
                await load()
                await changed()
            }.buttonStyle(.borderedProminent)
                .disabled(writing.empty || (viewer["needs_name"].bool && !author.marketLength(1, 80)))
        }.padding(16).frame(maxWidth: .infinity, alignment: .leading)
            .background(.quaternary.opacity(0.55), in: .rect(cornerRadius: 14))
    }
    private func entry(_ row: Record, missing: Int) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            if ["deleted", "removed"].contains(row["status"].string) {
                Text("Antwort entfernt").foregroundStyle(.secondary)
            } else {
                ForumByline(topic: row)
                if row.id == topic["answer_comment_id"].string {
                    Label("Lösung", systemImage: "checkmark.seal.fill").foregroundStyle(.green)
                }
                if let flair = row["author"]["flair"].name.nonempty {
                    Text(flair).font(.caption).foregroundStyle(.secondary)
                }
                ContentBlocks(data: row)
                if session.member != nil {
                    ForumTools(item: row, topic: topic, viewer: viewer, forum: forum, comment: true) {
                        await load()
                        await changed()
                    }
                    if !row["mine"].bool { LocalReport(id: row.id, comment: true) }
                }
                if writable {
                    if parent?.id == row.id {
                        Label("Antwort oben schreiben", systemImage: "arrow.up")
                    } else {
                        Button("Antworten") { parent = row }.buttonStyle(.borderless)
                    }
                }
            }
            if missing > 0 && !filter.branch.contains(row.id) {
                Button("Alle Antworten anzeigen (\(row["reply_count"].number))") {
                    filter.branch.append(row.id)
                    parent = nil
                }.buttonStyle(.bordered)
            }
        }.padding(16).frame(maxWidth: .infinity, alignment: .leading)
            .background(Color(nsColor: .textBackgroundColor), in: .rect(cornerRadius: 14))
            .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(.primary.opacity(0.09)).allowsHitTesting(false))
    }
    private func load() async { await comments.fetch(path, session.api) }
}

struct ForumRanking: View {
    let forum: Record
    var body: some View {
        MemberList("/forums/" + forum.id.segment + "/ranking") { _, rows, _ in
            if rows.isEmpty { ContentUnavailableView("Noch keine Punkte", systemImage: "medal") }
            ForEach(Array(rows.enumerated()), id: \.offset) { index, author in
                HStack(spacing: 12) {
                    Text(String(index + 1)).font(.title2.bold().monospacedDigit()).frame(width: 35)
                    Picture(photo: try? author["avatar"].decode(Photo.self), initials: author.name).frame(
                        width: 44, height: 44
                    ).clipShape(.circle)
                    VStack(alignment: .leading) {
                        Text(author.name).font(.headline)
                        if let badge = author["badge"]["tier"].string.nonempty {
                            Text(badge).foregroundStyle(.secondary)
                        }
                        if let label = author["flair"].name.nonempty { Text(label).foregroundStyle(Color.ovateo) }
                    }
                    Spacer()
                    Label(String(author["reputation"].number), systemImage: "star.fill").monospacedDigit()
                }.padding(.vertical, 6)
            }
        }.navigationTitle("Rangliste")
    }
}

struct ForumMemberLabel: View {
    let author: Record
    let forum: Record
    let changed: () async -> Void
    @Environment(Session.self) private var session
    @State private var chosen = ""
    var body: some View {
        let options = forum["flairs"].array.filter { $0["kind"].string == "member" }
        let user = author["user_id"].string
        if !options.isEmpty, UUID(uuidString: user) != nil, author["role"].string != "creator" {
            HStack {
                Picker("Mitgliederkennzeichen", selection: $chosen) {
                    Text("Keines").tag("")
                    ForEach(options, id: \.id) { item in Text(item.name).tag(item.id) }
                }
                ActionButton("Übernehmen", confirm: "Kennzeichen für dieses Mitglied ändern?") {
                    _ = try await session.api.record(
                        "/forums/" + forum.id.segment + "/members/" + user.segment + "/flair", .put,
                        ["flair_id": Record(chosen.nonempty).raw])
                    await changed()
                }.disabled(chosen == author["flair"].id)
            }.task(id: author["flair"].id) { chosen = author["flair"].id }
        }
    }
}

struct MoveForumTopic: View {
    let topic: Record
    let base: String
    let current: String
    let done: () -> Void
    @Environment(Session.self) private var session
    @State private var options = MemberResource()
    @State private var target = ""
    @State private var category = ""
    var body: some View {
        DisclosureGroup("Thema verschieben") {
            VStack(alignment: .leading, spacing: 10) {
                if let issue = options.problem { Retry(error: issue) { await options.fetch(base, session.api) } }
                Picker("Zielforum", selection: $target) {
                    Text("Auswählen").tag("")
                    ForEach(options.rows.filter { $0.id != current && $0["kind"].string == "forum" }, id: \.id) {
                        option in
                        Text(option.name).tag(option.id)
                    }
                }.onChange(of: target) { category = "" }
                if let destination = options.rows.first(where: { $0.id == target }) {
                    Picker("Kategorie", selection: $category) {
                        Text("Keine").tag("")
                        ForEach(destination["flairs"].array.filter { $0["kind"].string == "thread" }, id: \.id) {
                            option in
                            Text(option.name).tag(option.id)
                        }
                    }
                    ActionButton(
                        "Verschieben",
                        confirm:
                            "Thema und Antworten in das ausgewählte Forum verschieben? Dessen Leserechte gelten dann für die gesamte Diskussion."
                    ) {
                        _ = try await session.api.record(
                            "/threads/" + topic.id.segment, .patch,
                            ["forum_id": target, "flair_id": Record(category.nonempty).raw])
                        done()
                    }
                }
            }.task { await options.fetch(base, session.api) }
        }
    }
}
