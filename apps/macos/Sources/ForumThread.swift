import SwiftUI

struct ForumThread: View {
    let base, section, slug: String
    var source: URL?
    @Environment(Session.self) private var session
    @State private var resource = MemberResource()
    private var route: String { base + "/" + section.segment + "/threads/" + slug.segment }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                if let error = resource.problem { Retry(error: error, action: reload) }
                if let data = resource.value {
                    let handle = String(base.split(separator: "/").dropFirst().first ?? "")
                    ForumBanNote(viewer: data["viewer"])
                    if data["thread"]["locked"].bool {
                        ForumAccess(handle: handle, offer: data["forum"]["offers"]["read"], title: "Geschütztes Thema")
                    } else {
                        ForumArticle(
                            topic: data["thread"], viewer: data["viewer"], forum: data["forum"], base: base,
                            changed: reload)
                        if !data["forum"]["can_comment"].bool && data["forum"]["offers"]["comment"].exists {
                            ForumAccess(
                                handle: handle, offer: data["forum"]["offers"]["comment"], title: "Antwort schreiben")
                        }
                        ForumReplies(
                            topic: data["thread"], viewer: data["viewer"], forum: data["forum"], changed: reload,
                            source: source
                        )
                        .id(data["thread"].id + (source?.absoluteString ?? ""))
                    }
                } else if resource.loading {
                    ProgressView()
                }
            }
            .frame(maxWidth: 860, alignment: .leading).padding(24).frame(maxWidth: .infinity)
        }
        .background(Color(nsColor: .windowBackgroundColor))
        .navigationTitle(resource.value?["forum"].name.nonempty ?? "Forum")
        .task(id: route) { await reload() }.refreshable { await reload() }
    }

    private func reload() async { await resource.fetch(route, session.api) }
}

private struct ForumArticle: View {
    let topic, viewer, forum: Record
    let base: String
    let changed: () async -> Void
    @Environment(Session.self) private var session
    private var subscription: String { "/threads/" + topic.id.segment + "/subscription" }

    var body: some View {
        VStack(alignment: .leading, spacing: 17) {
            ForumByline(topic: topic)
            Text(topic.name).font(.title.bold()).textSelection(.enabled).accessibilityAddTraits(.isHeader)
            ContentBlocks(data: topic)
            if let url = URL(string: topic["link"]["url"].string), ["http", "https"].contains(url.scheme?.lowercased())
            {
                Link(topic["link"]["title"].string.nonempty ?? url.absoluteString, destination: url)
            }
            if topic["poll"].exists { ForumPoll(topic: topic, changed: changed) }
            if topic["round"].exists { ForumRound(topic: topic, base: base) }
            Divider()
            HStack(spacing: 9) {
                if session.member != nil {
                    vote(1)
                    Text(String(topic["score"].number)).font(.headline.monospacedDigit()).help("Punkte")
                    vote(-1)
                    Spacer()
                    let saved = topic["saved"].bool
                    let following = topic["following"].bool
                    ActionButton(
                        saved ? "Aus gespeicherten Themen entfernen" : "Thema speichern",
                        system: saved ? "bookmark.fill" : "bookmark"
                    ) {
                        try await update("saved", !saved)
                    }.help(saved ? "Aus gespeicherten Themen entfernen" : "Thema speichern")
                    ActionButton(
                        following ? "Benachrichtigungen ausschalten" : "Thema abonnieren",
                        system: following ? "bell.fill" : "bell"
                    ) {
                        try await update("following", !following)
                    }.help(following ? "Benachrichtigungen ausschalten" : "Thema abonnieren")
                } else {
                    Label(String(topic["score"].number), systemImage: "arrow.up")
                    Spacer()
                    Button("Anmelden") { session.signInPage = session.phase == .confirmation ? .code : .email }
                }
                NavigationLink {
                    ReportView(type: "forum_thread", id: topic.id)
                } label: {
                    Label("Thema melden", systemImage: "flag")
                }.help("Thema melden")
            }.buttonStyle(.bordered).controlSize(.large).labelStyle(.iconOnly)
            if session.member != nil {
                if topic["mine"].bool || ["creator", "moderator"].contains(viewer["role"].string) {
                    ForumTools(item: topic, topic: topic, viewer: viewer, forum: forum, base: base, changed: changed)
                }
                if !topic["mine"].bool { LocalReport(id: topic.id) }
            }
        }
        .padding(22).frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(nsColor: .textBackgroundColor), in: .rect(cornerRadius: 17))
        .overlay(RoundedRectangle(cornerRadius: 17).strokeBorder(.primary.opacity(0.09)).allowsHitTesting(false))
    }

    private func vote(_ score: Int) -> some View {
        let label = score == 1 ? "Positiv bewerten" : "Negativ bewerten"
        let active = topic["vote"].number == score
        return ActionButton(label, system: score == 1 ? "arrow.up" : "arrow.down") {
            _ = try await session.api.record("/votes", .put, ["thread_id": topic.id, "value": active ? 0 : score])
            await changed()
        }.help(LocalizedStringKey(label)).tint(active ? Color.ovateo : nil)
    }

    private func update(_ key: String, _ value: Bool) async throws {
        _ = try await session.api.record(subscription, .put, [key: value])
        await changed()
    }
}
