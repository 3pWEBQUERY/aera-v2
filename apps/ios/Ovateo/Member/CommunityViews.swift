import SwiftUI

struct ForumView: View {
    let handle: String
    let path: [String]
    @Environment(Session.self) private var session
    @State private var sections = MemberResource()
    var body: some View {
        let base = "/creators/" + handle.segment + "/forums"
        let slug = path.dropFirst().first ?? ""
        let thread = path.dropFirst(2).first ?? ""
        if thread == "wiki" {
            MemberList(base + "/" + slug.segment + "/wiki") { response, _, _ in
                ContentBlocks(data: response["wiki"])
            }
        } else if !thread.isEmpty && thread != "neu" {
            MemberList(base + "/" + slug.segment + "/threads/" + thread.segment) { response, _, reload in
                TopicSections(topic: response["thread"], changed: reload)
            }
        } else if !slug.isEmpty {
            Group {
                if let problem = sections.problem { Retry(error: problem) { await sections.fetch(base, session.api) } }
                else if let forum = sections.rows.first(where: { $0["slug"].string == slug }) {
                    if !forum["can_read"].bool { ContentUnavailableView("Mitgliedschaft erforderlich", systemImage: "lock") }
                    else if forum["kind"].string == "chat" { ChannelChat(forum: forum) }
                    else { TopicList(forum: forum, base: base) }
                } else if sections.value == nil { ProgressView() }
                else { ContentUnavailableView("Bereich nicht verfügbar", systemImage: "bubble.left") }
            }.task(id: base) { await sections.fetch(base, session.api) }
        } else {
            MemberList(base) { _, forums, _ in
                let visible = forums.filter { path.first != "chat" || $0["kind"].string == "chat" }
                Records(visible, empty: "Keine Community-Bereiche") { forum in
                    if forum["can_read"].bool {
                        NavigationLink {
                            if forum["kind"].string == "chat" { ChannelChat(forum: forum) }
                            else { TopicList(forum: forum, base: base) }
                        } label: {
                            MemberRow(title: forum.name, subtitle: forum["description"].string,
                                      detail: forum["unread"].bool ? "Ungelesen" : "",
                                      icon: forum["kind"].string == "chat" ? "bubble.left.and.bubble.right" : "text.bubble")
                        }
                    } else { MemberRow(title: forum.name, subtitle: "Mitgliedschaft erforderlich", icon: "lock") }
                }
            }
        }
    }
}

private func messageBlocks(_ text: String) -> [[String: Any]] { [["kind":"paragraph", "content":["text":text]]] }

private struct TopicList: View {
    let forum: Record
    let base: String
    @Environment(Session.self) private var session
    @State private var title = ""
    @State private var text = ""
    @State private var query = ""
    var body: some View {
        MemberList("/forums/" + forum.id.segment + "/threads") { _, topics, reload in
            if let rules = forum["rules"].string.nonempty { DisclosureGroup("Regeln") { Text(rules) } }
            if forum["has_wiki"].bool {
                NavigationLink("Wiki") {
                    MemberList(base + "/" + forum["slug"].string.segment + "/wiki") { response, _, _ in
                        ContentBlocks(data: response["wiki"])
                    }
                }
            }
            if forum["can_thread"].bool {
                DisclosureGroup("Thema erstellen") {
                    TextField("Titel", text: $title)
                    TextField("Dein Beitrag", text: $text, axis: .vertical).lineLimit(3...9)
                    ActionButton("Veröffentlichen", confirm: "Thema im Forum veröffentlichen?") {
                        _ = try await session.api.record("/forums/" + forum.id.segment + "/threads", .post,
                                                         ["type":"text","title":title,"blocks":messageBlocks(text)])
                        text = ""; title = ""; await reload()
                    }.disabled(title.isEmpty || text.isEmpty)
                }
            }
            Records(topics.filter { query.isEmpty || $0.name.localizedCaseInsensitiveContains(query) }, empty: "Keine Themen") { topic in
                NavigationLink {
                    MemberList(base + "/" + forum["slug"].string.segment + "/threads/" + topic["slug"].string.segment) { data, _, update in
                        TopicSections(topic: data["thread"], changed: update)
                    }.navigationTitle(topic.name)
                } label: {
                    MemberRow(title: topic.name, subtitle: topic["excerpt"].string,
                              detail: "\(topic["comment_count"].number) Antworten", icon: topic["locked"].bool ? "lock" : "bubble.left")
                }
            }
        }.navigationTitle(forum.name).searchable(text: $query, prompt: "Themen durchsuchen")
    }
}

private struct TopicSections: View {
    let topic: Record
    let changed: () async -> Void
    @Environment(Session.self) private var session
    @State private var comments = MemberResource()
    @State private var text = ""
    @State private var parent: String?
    private var route: String { "/threads/" + topic.id.segment }
    var body: some View {
        if topic["locked"].bool {
            Label("Geschütztes Thema", systemImage: "lock")
        } else {
            Section {
                Text(topic.name).font(.title.bold())
                ContentBlocks(data: topic)
                LabeledContent("Punkte", value: String(topic["score"].number))
                ForEach([1,-1], id: \.self) { score in
                    ActionButton(score == 1 ? "Positiv bewerten" : "Negativ bewerten", system: score == 1 ? "arrow.up" : "arrow.down") {
                        _ = try await session.api.record("/votes", .put, ["thread_id":topic.id, "value":topic["vote"].number == score ? 0 : score])
                        await changed()
                    }
                }
                ActionButton(topic["saved"].bool ? "Aus gespeicherten Themen entfernen" : "Thema speichern", system: "bookmark") {
                    _ = try await session.api.record(route + "/subscription", .put, ["saved": !topic["saved"].bool])
                    await changed()
                }
                ActionButton(topic["following"].bool ? "Benachrichtigungen ausschalten" : "Thema abonnieren", system: "bell") {
                    _ = try await session.api.record(route + "/subscription", .put, ["following": !topic["following"].bool])
                    await changed()
                }
                NavigationLink("Thema melden") { ReportView(type: "forum_thread", id: topic.id) }
            }
            Section("Antworten") {
                if let problem = comments.problem { Retry(error: problem) { await load() } }
                Records(comments.rows) { row in
                    VStack(alignment: .leading, spacing: 8) {
                        MemberRow(title: row["author"].name, subtitle: row["created_at"].date)
                        ContentBlocks(data: row)
                        if !topic["closed"].bool { Button("Antworten") { parent = row.id }.font(.caption) }
                    }.padding(.leading, row["parent_id"].exists ? 16 : 0)
                }
                if comments.cursor != nil { Button("Mehr laden") { Task { await comments.fetch(route + "/comments", session.api, more: true) } } }
                if !topic["closed"].bool {
                    if parent != nil { Button("Antwort abbrechen") { parent = nil } }
                    TextField("Antwort schreiben", text: $text, axis: .vertical).lineLimit(1...8)
                    ActionButton("Senden", system: "paperplane") {
                        var fields: [String: Any] = ["blocks":messageBlocks(text)]
                        if let parent { fields["parent_id"] = parent }
                        _ = try await session.api.record(route + "/comments", .post, fields)
                        text = ""; parent = nil; await load()
                    }.disabled(text.isEmpty)
                }
            }.task { await load() }
        }
    }
    private func load() async { await comments.fetch(route + "/comments", session.api) }
}

private struct ChannelChat: View {
    let forum: Record
    @Environment(Session.self) private var session
    @Environment(\.scenePhase) private var phase
    @State private var feed = MemberResource()
    @State private var message = ""
    var path: String { "/chats/" + forum.id.segment + "/messages" }
    var body: some View {
        List {
            if let problem = feed.problem { Retry(error: problem) { await reload() } }
            Records(Array(feed.rows.reversed()), empty: feed.loading ? nil : "Noch keine Nachrichten") { item in
                VStack(alignment: .leading, spacing: 6) {
                    MemberRow(title: item["author"].name, subtitle: item["created_at"].date)
                    ContentBlocks(data: item)
                }
            }
        }.safeAreaInset(edge: .bottom) {
            if forum["can_comment"].bool || forum["can_thread"].bool {
                HStack {
                    TextField("Nachricht", text: $message, axis: .vertical).textFieldStyle(.roundedBorder)
                    ActionButton("Senden") {
                        _ = try await session.api.record(path, .post, ["blocks":messageBlocks(message)])
                        message = ""; await reload()
                    }.disabled(message.isEmpty)
                }.padding().background(.bar)
            }
        }.navigationTitle(forum.name).task(id: phase) {
            guard phase == .active else { return }
            while !Task.isCancelled {
                await reload()
                do { try await Task.sleep(for: .seconds(10)) } catch { return }
            }
        }
    }
    private func reload() async { await feed.fetch(path, session.api) }
}

struct FootballView: View {
    let handle: String
    let slug: String
    var source: URL? = nil
    @State private var selected: String?
    @Environment(Session.self) private var session

    private var link: [URLQueryItem] {
        guard let source else { return [] }
        return URLComponents(url: source, resolvingAgainstBaseURL: false)?.queryItems ?? []
    }

    var body: some View {
        if handle.isEmpty || slug.isEmpty {
            MemberList("/fm/library") { library, _, _ in
                Section("Meine Sammelalben") {
                    Records(library["albums"].array) { item in
                        NavigationLink {
                            FootballAlbumView(
                                handle: item["handle"].string, slug: item["slug"].string,
                                stand: item["stand"].string, collectedOnly: true)
                        } label: {
                            MemberRow(
                                title: item.name, subtitle: item["season"].string + " · @" + item["handle"].string,
                                detail: "Folge \(item["episode"].number) · \(item["day"].string)",
                                icon: "rectangle.stack.fill")
                        }
                    }
                    NavigationLink {
                        MemberList("/fm/index") { index, _, _ in
                            Records(index.items, empty: "Keine Hefte verfügbar") { item in
                                NavigationLink {
                                    FootballView(handle: item["handle"].string, slug: item["slug"].string)
                                        .navigationTitle(item.name)
                                } label: {
                                    MemberRow(
                                        title: item.name, subtitle: "@" + item["handle"].string, icon: "soccerball")
                                }
                            }
                        }.navigationTitle("Vereinshefte")
                    } label: {
                        Label("Vereinshefte entdecken", systemImage: "plus.circle")
                    }
                }
                Section("Meine Hefte") {
                    Records(library["books"].array, empty: "Keine Hefte gespeichert") { book in
                        NavigationLink {
                            FootballView(handle: book["handle"].string, slug: book["slug"].string)
                                .navigationTitle(book.name)
                        } label: {
                            MemberRow(
                                title: book.name, subtitle: book["handle"].string,
                                detail: "Folge \(book["episode"].number)", icon: "soccerball")
                        }
                    }
                }
                Section("Meine Beiträge") {
                    Records(library["entries"].array.filter { $0["card"].exists }) { item in
                        MemberRow(title: item["card"].name, subtitle: item["card"]["outcome"].string)
                    }
                }
            }
        } else {
            let requested = link.first { $0.name == "stand" }?.value.flatMap { UUID(uuidString: $0) == nil ? nil : $0 }
            if link.contains(where: { $0.name == "stickers" && $0.value == "1" })
                && !link.contains(where: { $0.name == "draft" || $0.name == "preview" })
            {
                FootballAlbumView(
                    handle: handle, slug: slug, stand: requested,
                    collectedOnly: link.contains { $0.name == "albumView" && $0.value == "owned" })
            } else {
                let params: [(String, String?)] = [
                    ("handle", handle), ("slug", slug), ("stand", selected ?? requested),
                ]
                MemberList(Routes.query("/fm/read", params)) { book, _, _ in
                    Section {
                        Text(book["book"].name).font(.title.bold())
                        if let frame = book["frames"].array.last, FootballRoster.available(in: frame),
                            !book["retained"].bool
                        {
                            NavigationLink {
                                FootballAlbumView(handle: handle, slug: slug, stand: frame.id)
                            } label: {
                                MemberRow(
                                    title: "Sammelkarten", subtitle: frame["season"].string,
                                    detail: "Album im Konto öffnen", icon: "rectangle.stack.fill")
                            }
                        }
                        Records(book["archive"].array) { issue in
                            Button(issue["headline"].string.nonempty ?? "Folge \(issue["episode"].number)") {
                                selected = issue.id
                            }
                        }
                    }
                    Records(book["frames"].array) { frame in
                        let text = frame["editorial"]
                        Section("Folge \(frame["episode"].number) · " + frame["season"].string) {
                            Text(text["headline"].string).font(.title2.bold())
                            if let intro = text["teaser"].string.nonempty { Text(intro).font(.headline) }
                            if let story = text["story"].string.nonempty { Text(story).textSelection(.enabled) }
                            if let content = text["paper"].string.nonempty { Text(content) }
                            FileButton(
                                path: Routes.query(
                                    "/fm/pdf", [("handle", handle), ("slug", slug), ("stand", frame.id)]),
                                title: "Heft.pdf")
                        }
                    }
                    Records(book["locked"].array) { row in Label(row["teaser"].string, systemImage: "lock") }
                }
            }
        }
    }
}
