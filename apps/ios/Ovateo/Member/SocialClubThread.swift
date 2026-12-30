#if os(iOS)
import SwiftUI

struct ClubByline: View {
    let entry: Record
    private var author: Record { entry["author"] }
    var body: some View {
        HStack(spacing: 9) {
            Picture(photo: try? author["avatar"].decode(Photo.self), initials: author.name)
                .frame(width: 38, height: 38).clipShape(Circle()).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(author.name).font(.subheadline.bold())
                HStack(spacing: 6) {
                    if let date = entry["created_at"].string.apiDate { Text(date, style: .relative) }
                    if author["role"].string == "creator" { Text("Creator") }
                    if author["role"].string == "moderator" { Text("Moderation") }
                    if let flair = author["flair"].name.nonempty { Text(flair) }
                    if entry["edited"].bool { Text("Bearbeitet") }
                }.font(.caption).foregroundStyle(.secondary)
            }
            Spacer(minLength: 0)
            if entry["pinned"].bool { Image(systemName: "pin.fill").accessibilityLabel("Angeheftet") }
            if entry["closed"].bool { Image(systemName: "lock.fill").accessibilityLabel("Geschlossen") }
        }
    }
}

struct ClubThread: View {
    let handle: String
    let access: ClubAccess
    let thread: Record
    var detail = false
    let changed: () async -> Void
    @State private var replies = false
    @Environment(Session.self) private var session
    private var words: ClubWords { ClubWords(session.member?.locale) }
    private var path: String { "/threads/" + thread.id.segment }
    private var url: URL? {
        Routes.url("/c/" + handle.segment + "/forum/" + access.forum["slug"].string.segment + "/" + thread["slug"].string.segment)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 13) {
            if !access.reader || thread["locked"].bool {
                Label(thread.name, systemImage: "lock")
            } else if thread["status"].string != "visible" {
                Label(thread["status"].string == "pending" ? words.pending : "Thema entfernt", systemImage: "eye.slash")
                if detail && access.moderator && ["pending", "removed"].contains(thread["status"].string) {
                    ClubByline(entry: thread)
                    Text(thread.name).font(.headline)
                    ContentBlocks(data: thread)
                    attachment
                    ForEach(thread["poll"]["options"].array, id: \.id) { option in
                        Label(option.name, systemImage: "circle")
                    }
                }
            } else {
                ClubByline(entry: thread)
                if thread["announcement"].bool { Label("Ankündigung", systemImage: "megaphone").font(.caption.bold()) }
                if let label = thread["flair"].name.nonempty { Text(label).font(.caption.bold()) }
                Text(thread.name).font(.title3.bold()).accessibilityAddTraits(.isHeader)
                ContentBlocks(data: thread)
                if thread["media_pending"].bool { Label("Medien werden verarbeitet", systemImage: "clock") }
                attachment
                if thread["poll"].exists {
                    ClubPoll(thread: thread, access: access, changed: changed)
                }
                if access.canComment && !thread["mine"].bool {
                    ClubRating(item: thread, isComment: false, changed: changed)
                }
                controls
                if detail || replies {
                    Divider()
                    ClubReplies(access: access, handle: handle, thread: thread, changed: changed)
                        .id(thread.id)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .buttonStyle(.borderless)
    }

    @ViewBuilder private var attachment: some View {
        let post = thread["post"]
        if let slug = post["slug"].string.nonempty {
            NavigationLink {
                ArticleView(handle: handle, slug: slug, focusComments: false)
            } label: {
                MemberRow(title: post.name, subtitle: post["has_access"].bool ? post["excerpt"].string : "",
                          icon: post["has_access"].bool ? "doc.text" : "lock")
            }
        }
        if let url = URL(string: thread["link"]["url"].string),
           ["http","https"].contains(url.scheme?.lowercased() ?? ""), url.host != nil, url.user == nil, url.password == nil {
            Link(destination: url) {
                MemberRow(title: thread["link"].name.nonempty ?? url.host ?? url.absoluteString,
                          subtitle: thread["link"]["description"].string, icon: "link")
            }
        }
        if thread["round"].exists, let url {
            Link("Fragerunde öffnen", destination: url)
        }
    }

    @ViewBuilder private var controls: some View {
        if !detail {
            Button { replies.toggle() } label: {
                HStack {
                    Label("\(words.reply) · \(thread["comment_count"].number)", systemImage: "bubble.left")
                    Spacer()
                    Image(systemName: replies ? "chevron.up" : "chevron.down")
                }.frame(minHeight: 44).contentShape(Rectangle())
            }
        }
        DisclosureGroup("Thema verwalten") {
            if access.signedIn {
                subscription("saved", "Thema speichern", "Nicht mehr speichern", "bookmark")
                subscription("following", "Thema abonnieren", "Abo beenden", "bell")
            }
            if let url { ShareLink(item: url) { Label("Thema teilen", systemImage: "square.and.arrow.up") } }
            if access.moderator {
                mark("pinned", "Anheften", "Lösen", "pin")
                mark("closed", "Thema schliessen", "Thema öffnen", "lock")
            }
            ClubEntryActions(handle: handle, entry: thread, comment: false, access: access, changed: changed)
        }.font(.callout)
    }

    private func subscription(_ key: String, _ enable: String, _ disable: String, _ icon: String) -> some View {
        ActionButton(thread[key].bool ? disable : enable, system: icon) {
            _ = try await session.api.record(path + "/subscription", .put, [key: !thread[key].bool])
            await changed()
        }.frame(minHeight: 44)
    }
    private func mark(_ key: String, _ enable: String, _ disable: String, _ icon: String) -> some View {
        ActionButton(thread[key].bool ? disable : enable, system: icon) {
            _ = try await session.api.record(path, .patch, [key: !thread[key].bool])
            await changed()
        }.frame(minHeight: 44)
    }
}

struct ClubRating: View {
    let item: Record
    let isComment: Bool
    let changed: () async -> Void
    @Environment(Session.self) private var session
    var body: some View {
        HStack {
            arrow(1)
            Text(String(item["score"].number)).font(.callout.monospacedDigit()).accessibilityLabel("\(item["score"].number) Punkte")
            arrow(-1)
        }
    }
    private func arrow(_ score: Int) -> some View {
        let selected = item["vote"].number == score
        let name = score == 1 ? "Positiv bewerten" : "Negativ bewerten"
        return ActionButton(selected ? "Bewertung zurücknehmen" : name,
                            system: (score == 1 ? "arrow.up.circle" : "arrow.down.circle") + (selected ? ".fill" : "")) {
            let key = isComment ? "comment_id" : "thread_id"
            _ = try await session.api.record("/votes", .put, [key: item.id, "value": selected ? 0 : score])
            await changed()
        }.labelStyle(.iconOnly).font(.title3).frame(minWidth: 44, minHeight: 44)
            .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

private struct ClubPoll: View {
    let thread: Record
    let access: ClubAccess
    let changed: () async -> Void
    @State private var selection: Set<String>?
    @Environment(Session.self) private var session
    private var words: ClubWords { ClubWords(session.member?.locale) }
    private var poll: Record { thread["poll"] }
    private var multiple: Bool { poll["multiple_choice"].bool }
    private var voted: Set<String> { Set(poll["my_option_ids"].array.map(\.string)) }
    private var choices: Set<String> { selection ?? voted }

    var body: some View {
        let updates = [Date.now, poll["closes_at"].string.apiDate].compactMap { $0 }.sorted()
        TimelineView(.explicit(updates)) { tick in
            VStack(alignment: .leading, spacing: 8) {
                let enabled = access.canVote(thread, now: tick.date)
                let end = poll["closes_at"].string.apiDate
                if multiple { Text("Mehrere Antworten möglich").font(.caption) }
                ForEach(poll["options"].array, id: \.id) { item in
                    option(item, enabled: enabled)
                }
                if thread["closed"].bool || (end ?? .distantFuture) <= tick.date {
                    Text(words.closed).font(.caption)
                } else if let end {
                    Text("Bis \(end.formatted())").font(.caption)
                }
                if enabled {
                    ActionButton(words.vote, system: "chart.bar") {
                        guard access.canVote(thread, now: .now) else { await changed(); return }
                        let ids = poll["options"].array.map(\.id).filter { choices.contains($0) }
                        _ = try await session.api.record("/threads/" + thread.id.segment + "/poll-vote", .put, ["option_ids": ids])
                        selection = nil
                        await changed()
                    }.disabled(choices.isEmpty || choices == voted)
                }
            }
        }
    }

    private func option(_ option: Record, enabled: Bool) -> some View {
        let selected = choices.contains(option.id)
        let icon = multiple ? "square" : "circle"
        return Button {
            var next = multiple ? choices : Set<String>()
            if selected && multiple { next.remove(option.id) } else { next.insert(option.id) }
            selection = next
        } label: {
            HStack {
                Image(systemName: selected ? "checkmark." + icon + ".fill" : icon)
                Text(option.name).multilineTextAlignment(.leading)
                Spacer()
                if option["votes"].exists { Text(String(option["votes"].number)).monospacedDigit() }
            }.frame(minHeight: 44).padding(.horizontal, 10)
                .background(Color.secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 10))
        }.buttonStyle(.plain).disabled(!enabled)
            .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

struct ClubReplies: View {
    let access: ClubAccess
    let handle: String
    let thread: Record
    var parentID: String? = nil
    let changed: () async -> Void
    @Environment(Session.self) private var session
    @State private var comments = MemberResource()
    @State private var parent: Record?
    @State private var text = ""
    @State private var author = ""
    @State private var pending = false
    private var words: ClubWords { ClubWords(session.member?.locale) }
    private var path: String { "/threads/" + thread.id.segment + "/comments" }
    private var route: String { Routes.query(path, [("parent_id", parentID), ("sort", "new")]) }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if access.canAnswer(thread) && !thread["round"].exists { composer }
            if let problem = comments.problem {
                Retry(error: problem) { await reload() }
            } else {
                if comments.loading { ProgressView() }
                ForEach(comments.rows, id: \.id) { comment in
                    entry(comment)
                        .padding(.leading, CGFloat(min(3, max(0, comment["depth"].number - 1))) * 12)
                }
                if comments.cursor != nil {
                    ActionButton(words.more) { await comments.fetch(route, session.api, more: true) }.disabled(comments.loading)
                }
            }
        }
        .task(id: route) {
            await reload()
            guard comments.problem == nil, !Task.isCancelled, access.signedIn,
                  access.viewer["unread_notices"].number > 0 else { return }
            _ = try? await session.api.record("/community-notices/read", .post, ["thread_id": thread.id])
        }
    }

    @ViewBuilder private var composer: some View {
        if let parent {
            HStack {
                Label(parent["author"].name, systemImage: "arrowshape.turn.up.left")
                Spacer()
                Button(words.cancel) { self.parent = nil }
            }
        }
        if access.needsName { TextField("Dein Name", text: $author).textFieldStyle(.roundedBorder) }
        TextField("Antwort schreiben", text: $text, axis: .vertical).lineLimit(1...8).textFieldStyle(.roundedBorder)
        ActionButton(words.send, system: "paperplane") {
            var fields = ["blocks": clubBlocks(text)] as [String: Any]
            if access.needsName { fields["author_name"] = author.clubTrimmed }
            if let id = parent?.id ?? parentID { fields["parent_id"] = id }
            let row = try await session.api.record(path, .post, fields)
            text = ""; parent = nil; pending = row["status"].string == "pending"
            await reload()
            await changed()
        }.disabled(text.clubTrimmed.isEmpty || text.utf16.count > 20_000 ||
                   (access.needsName && (author.clubTrimmed.isEmpty || author.utf16.count > 80)))
        if pending { Text(words.pending).font(.caption) }
    }

    @ViewBuilder private func entry(_ item: Record) -> some View {
        if item["status"].string == "visible" {
            ClubByline(entry: item)
            ContentBlocks(data: item)
            if thread["answer_comment_id"].string == item.id { Label("Als Lösung markiert", systemImage: "checkmark.seal.fill") }
            if access.canAnswer(thread) && !thread["round"].exists {
                Button("Antworten") { parent = item }.frame(minHeight: 44)
            }
            let children = comments.rows.filter { $0["parent_id"].string == item.id }.count
            if item.id != parentID && item["reply_count"].number > children {
                NavigationLink("Weitere Antworten") {
                    ScrollView {
                        ClubReplies(access: access, handle: handle, thread: thread, parentID: item.id, changed: changed).padding()
                    }.navigationTitle(words.reply)
                }
            }
            DisclosureGroup("Aktionen") {
                if access.canComment && !item["mine"].bool {
                    ClubRating(item: item, isComment: true, changed: reload)
                }
                ClubEntryActions(handle: handle, entry: item, comment: true, access: access) {
                    await reload()
                    await changed()
                }
            }
            Divider()
        } else if item["status"].string == "pending" && (item["mine"].bool || access.moderator) {
            Text(words.pending).font(.caption)
            if access.moderator { ContentBlocks(data: item) }
        }
    }
    private func reload() async { await comments.fetch(route, session.api) }
}

extension String {
    var clubTrimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }
}

func clubBlocks(_ text: String) -> [[String: Any]] {
    text.clubTrimmed.isEmpty ? [] : [["kind": "paragraph", "content": ["text": text.clubTrimmed]]]
}
#endif
