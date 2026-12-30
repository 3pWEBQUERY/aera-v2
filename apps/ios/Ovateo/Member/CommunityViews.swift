import SwiftUI

#if os(iOS)
struct ForumView: View {
    let handle: String
    let path: [String]
    var focusMessage: String? = nil
    @Environment(Session.self) private var session
    @State private var sections = MemberResource()
    var body: some View {
        let base = "/creators/" + handle.segment + "/forums"
        let listing = base + (path.first == "chat" ? "?kind=chat" : "")
        let slug = path.dropFirst().first ?? ""
        let thread = path.dropFirst(2).first ?? ""
        if slug == "moderation" {
            MemberList(base) { response, _, _ in
                if ["creator", "moderator"].contains(response["viewer"]["role"].string) {
                    NavigationLink("Moderation öffnen") { ClubModeration(handle: handle, viewer: response["viewer"]) }
                } else { ContentUnavailableView("Keine Berechtigung", systemImage: "lock") }
            }
        } else if thread == "wiki" {
            MemberList(base + "/" + slug.segment + "/wiki") { response, _, _ in
                ContentBlocks(data: response["wiki"])
            }
        } else if !thread.isEmpty && thread != "neu" {
            MemberList(base + "/" + slug.segment + "/threads/" + thread.segment) { response, _, reload in
                ClubThread(handle: handle, access: ClubAccess(forum: response["forum"], viewer: response["viewer"]), thread: response["thread"], detail: true, changed: reload)
            }
        } else if !slug.isEmpty {
            Group {
                if let problem = sections.problem { Retry(error: problem) { await sections.fetch(listing, session.api) } }
                else if let forum = sections.rows.first(where: { $0["slug"].string == slug }) {
                    if !forum["can_read"].bool { ContentUnavailableView("Mitgliedschaft erforderlich", systemImage: "lock") }
                    else if forum["kind"].string == "chat" {
                        ClubChat(handle: handle, forumID: forum.id, focus: focusMessage)
                    }
                    else {
                        TopicList(handle: handle, access: ClubAccess(forum: forum, viewer: sections.value?["viewer"] ?? Record()), create: thread == "neu")
                    }
                } else if sections.value == nil { ProgressView() }
                else { ContentUnavailableView("Bereich nicht verfügbar", systemImage: "bubble.left") }
            }.task(id: listing) { await sections.fetch(listing, session.api) }
        } else {
            MemberList(listing) { data, forums, _ in
                let visible = forums.filter { path.first != "chat" || $0["kind"].string == "chat" }
                Records(visible, empty: "Keine Community-Bereiche") { forum in
                    if forum["can_read"].bool {
                        NavigationLink {
                            if forum["kind"].string == "chat" {
                                ClubChat(handle: handle, forumID: forum.id, focus: focusMessage)
                            }
                            else {
                                TopicList(handle: handle, access: ClubAccess(forum: forum, viewer: data["viewer"]))
                            }
                        } label: {
                            MemberRow(title: forum.name, subtitle: forum["description"].string,
                                      detail: forum["unread"].number > 0 ? "Ungelesen" : "",
                                      icon: forum["kind"].string == "chat" ? "bubble.left.and.bubble.right" : "text.bubble")
                        }
                    } else { MemberRow(title: forum.name, subtitle: "Mitgliedschaft erforderlich", icon: "lock") }
                }
            }
        }
    }
}

private struct TopicList: View {
    let handle: String
    let access: ClubAccess
    var create = false
    @Environment(Session.self) private var session
    @State private var query = ""
    @State private var showing = false
    @State private var notice = ""
    private var words: ClubWords { ClubWords(session.member?.locale) }
    var body: some View {
        MemberList(access.base + "/threads") { _, rows, reload in
            if let rules = access.forum["rules"].string.nonempty {
                DisclosureGroup("Regeln") { Text(rules) }
            }
            if access.forum["has_wiki"].bool {
                NavigationLink("Wiki") { ForumView(handle: handle, path: ["forum", access.forum["slug"].string, "wiki"]) }
            }
            if access.moderator {
                NavigationLink(words.moderation) { ClubModeration(handle: handle, viewer: access.viewer) }
            }
            if let ban = access.ban { Label(ban, systemImage: "lock") }
            if access.canStart {
                Button(words.write) { showing = true }
                    .sheet(isPresented: $showing) {
                        ClubComposer(access: access) { result in
                            notice = result["status"].string == "visible" ? "" : words.pending
                            await reload()
                        }
                    }
                if !notice.isEmpty { Text(notice) }
            }
            let topics = rows.filter { query.isEmpty || $0.name.localizedCaseInsensitiveContains(query) }
            Records(topics, empty: words.empty) { topic in
                NavigationLink {
                    ForumView(handle: handle, path: ["forum", access.forum["slug"].string, topic["slug"].string])
                        .navigationTitle(topic.name)
                } label: {
                    MemberRow(title: topic.name, subtitle: topic["excerpt"].string,
                              detail: "\(topic["comment_count"].number) \(words.reply)", icon: topic["locked"].bool ? "lock" : "bubble.left")
                }
            }
        }
        .navigationTitle(access.forum.name)
        .searchable(text: $query, prompt: "Themen durchsuchen")
        .task { if create && access.canStart { showing = true } }
    }
}

#endif

struct FootballView: View {
    let handle: String
    let slug: String
    var source: URL? = nil
    @Environment(Session.self) private var session

    private var link: [URLQueryItem] {
        guard let source else { return [] }
        return URLComponents(url: source, resolvingAgainstBaseURL: false)?.queryItems ?? []
    }

    var body: some View {
        if handle.isEmpty || slug.isEmpty {
            #if os(macOS)
            if source?.path == "/fm" {
                FootballDiscovery()
                    .toolbar {
                        Button("Mein Heft", systemImage: "soccerball") {
                            if session.member == nil { session.signInPage = .email }
                            else { session.open("/mein-heft", "Mein Heft") }
                        }
                    }
            } else {
                FootballLibrary(before: FanLink(source)["before"]).id((session.member?.id ?? "") + (source?.absoluteString ?? ""))
            }
            #else
            FootballLibrary().id(session.member?.id)
            #endif
        } else {
            let requested = link.first { $0.name == "stand" }?.value.flatMap { UUID(uuidString: $0) == nil ? nil : $0 }
            if link.contains(where: { $0.name == "stickers" && $0.value == "1" })
                && !link.contains(where: { $0.name == "draft" || $0.name == "preview" })
            {
                FootballAlbumView(
                    handle: handle, slug: slug, stand: requested,
                    collectedOnly: link.contains { $0.name == "albumView" && $0.value == "owned" })
            } else {
                let section = link.first { $0.name == "section" }?.value
                #if os(macOS)
                FootballReader(handle: handle, slug: slug, requested: requested, start: .init(section: section), source: source)
                    .id([session.member?.id ?? "", handle, slug, source?.absoluteString ?? ""])
                #else
                FootballReader(handle: handle, slug: slug, requested: requested, start: .init(section: section))
                    .id([session.member?.id ?? "", handle, slug, requested ?? "", section ?? ""])
                #endif
            }
        }
    }
}
