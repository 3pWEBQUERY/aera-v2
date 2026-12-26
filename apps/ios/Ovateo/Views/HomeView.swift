import SwiftUI

struct HomeView: View {
    @Environment(Session.self) private var session
    @Environment(Community.self) private var community
    @State private var feed = Paged<FeedEntry>()
    @State private var suggested = Paged<Creator>()
    private let feedPath = "/feed?limit=10"
    private let discoverPath = "/creators?suggested=true&limit=6"
    let discover: () -> Void

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 19) {
                HStack {
                    Wordmark(size: 26).fixedSize()
                    Spacer()
                    NavigationLink { NoticesView() } label: {
                        Image(systemName: community.noticeCount == 0 ? "bell" : "bell.badge.fill")
                            .symbolRenderingMode(.palette)
                            .foregroundStyle(community.noticeCount == 0 ? Color.primary : .red, Color.primary)
                            .font(.title3)
                            .frame(width: 44, height: 44)
                            .background(Color(uiColor: .secondarySystemGroupedBackground), in: Circle())
                    }.accessibilityLabel("Mitteilungen, \(community.noticeCount) ungelesen")
                }
                if let error = community.loadError { Retry(error: error) { await community.reload() } }
                if !community.creators.isEmpty { CreatorStrip(creators: community.creators) }
                if feed.loaded && feed.items.isEmpty {
                    VStack {
                        EmptyPanel(icon: "sparkles", title: community.creators.isEmpty ? "Dein Feed beginnt hier" : "Du bist auf dem Laufenden",
                                   detail: "Hier erscheinen neue Beiträge der Creator, denen du folgst.")
                        Button("Creator entdecken", action: discover).buttonStyle(.borderedProminent).buttonBorderShape(.capsule)
                    }.padding(.bottom, 24).panel()
                } else if !feed.items.isEmpty {
                    Text("Neue Beiträge").font(.title2.bold())
                }
                ForEach(feed.items) { item in PostCard(creator: item.creator, post: item.post) }
                PageEnd(page: feed, path: feedPath)
                if !suggested.items.isEmpty {
                    HStack {
                        Text("Für dich").font(.title2.bold())
                        Spacer()
                        Button("Alle entdecken", action: discover).font(.subheadline.weight(.medium))
                    }
                    ForEach(suggested.items) { creator in CreatorCard(creator: creator) }
                }
                if let error = suggested.error { Retry(error: error) { await suggested.fetch(session.api, path: discoverPath) } }
            }
            .padding(16).frame(maxWidth: 710).frame(maxWidth: .infinity)
        }
        .canvas().toolbar(.hidden, for: .navigationBar)
        .task(id: "\(session.revision)-\(community.feedRevision)") { await load() }
        .refreshable { await community.reload(); await load(); await community.refreshBadges() }
    }

    private func load() async {
        async let posts: Void = feed.fetch(session.api, path: feedPath)
        async let tips: Void = suggested.fetch(session.api, path: discoverPath)
        _ = await (posts, tips)
    }
}

struct PostCard: View {
    let creator: Creator
    let post: Post
    var showCreator = true
    var onTag: ((String) -> Void)? = nil
    @State private var expanded = false
    @Environment(Community.self) private var community
    @Environment(Session.self) private var session
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if showCreator {
                NavigationLink(value: creator) {
                    HStack(spacing: 10) {
                        Avatar(creator: creator, size: 39)
                        VStack(alignment: .leading, spacing: 3) {
                            Text(creator.name).font(.subheadline.bold()).lineLimit(1)
                            DateLabel(value: post.publishedAt)
                        }
                        Spacer()
                        Image(systemName: "chevron.right").foregroundStyle(.tertiary).font(.caption)
                    }.padding(15)
                }.buttonStyle(.plain)
            }
            Button(action: open) {
                VStack(alignment: .leading, spacing: 11) {
                    if let cover = post.cover {
                        Picture(photo: cover).aspectRatio(1.6, contentMode: .fit)
                    }
                    VStack(alignment: .leading, spacing: 8) {
                        if !showCreator {
                            HStack {
                                DateLabel(value: post.publishedAt)
                                if post.pinned == true { Label("Angeheftet", systemImage: "pin.fill").font(.caption).foregroundStyle(Color.ovateo) }
                            }
                        }
                        Text(post.title).font(.title3.bold()).multilineTextAlignment(.leading)
                        if !post.summary.isEmpty {
                            Text(expanded && !post.bodyText.isEmpty ? post.bodyText : post.summary).multilineTextAlignment(.leading).font(.subheadline)
                                .lineLimit(expanded ? nil : 4).foregroundStyle(.secondary)
                        }
                        if !post.hasAccess {
                            Label("Zugang ansehen", systemImage: "lock.fill").font(.subheadline.bold()).foregroundStyle(Color.ovateo)
                        }
                    }.padding(.horizontal, 16).padding(.top, post.cover == nil ? 10 : 2)
                }.frame(maxWidth: .infinity, alignment: .leading)
            }.buttonStyle(.plain)
            if post.hasAccess, post.summary.count > 140 || (!post.bodyText.isEmpty && post.bodyText != post.summary) {
                Button(expanded ? "Weniger anzeigen" : "Weiterlesen") {
                    withAnimation { expanded.toggle() }
                }.font(.subheadline.weight(.medium)).padding(.horizontal, 16).padding(.top, 6)
            }
            if let onTag, let tags = post.tags, !tags.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 12) {
                        ForEach(tags, id: \.self) { tag in
                            Button("#" + tag) { onTag(tag) }.font(.footnote.weight(.medium)).frame(minHeight: 36)
                        }
                    }.padding(.horizontal, 16)
                }
            }
            if post.hasAccess, let poll = community.polls[post.id] ?? post.poll {
                PollCard(post: post, poll: poll).padding(.horizontal, 16).padding(.top, 14)
            }
            HStack(spacing: 18) {
                if post.hasAccess { ReactionPicker(post: post) }
                if let count = post.commentCount {
                    Button {
                        session.open(creator.post(post.slug) + "#kommentare", "Kommentare")
                    } label: { Label(String(count), systemImage: "bubble.left").frame(minHeight: 44) }
                    .font(.subheadline).foregroundStyle(.secondary)
                }
                Spacer()
                if post.hasAccess { BookmarkButton(id: post.id) }
                if let url = Routes.url(creator.post(post.slug)) {
                    ShareLink(item: url) { Image(systemName: "square.and.arrow.up").frame(width: 30, height: 44) }
                        .foregroundStyle(.secondary)
                }
            }.padding(.horizontal, 16).padding(.vertical, 5)
        }.panel()
    }
    private func open() { session.open(creator.post(post.slug), post.title) }
}

struct ReactionPicker: View {
    let post: Post
    @Environment(Community.self) private var community
    private let choices = ["❤️", "👏", "🔥", "😂", "😮"]
    var body: some View {
        let list = community.reactions[post.id] ?? post.reactions ?? []
        let mine = list.filter(\.mine)
        Menu {
            ForEach(choices, id: \.self) { emoji in
                let selected = list.first { $0.emoji == emoji }
                Button {
                    Task { await community.toggleReaction(emoji, on: post) }
                } label: {
                    let title = emoji + (selected.map { "  \($0.count)" } ?? "")
                    if selected?.mine == true { Label(title, systemImage: "checkmark") }
                    else { Text(title) }
                }
            }
        } label: {
            HStack(spacing: 5) {
                if mine.isEmpty { Image(systemName: "heart") }
                else { Text(mine.map(\.emoji).joined()) }
                let total = list.reduce(0) { $0 + $1.count }
                if total > 0 { Text(String(total)) }
            }
            .lineLimit(1).font(.subheadline).foregroundStyle(.secondary).frame(minWidth: 36, minHeight: 44)
        }
        .accessibilityLabel("Reaktionen")
        .disabled(community.pending.contains("reaction." + post.id))
    }
}

struct PollCard: View {
    let post: Post
    let poll: Post.Poll
    @Environment(Community.self) private var community
    @State private var draft: Set<String>?

    var body: some View {
        let current = Set(poll.myOptionIds)
        let selected = draft ?? current
        VStack(alignment: .leading, spacing: 9) {
            Text(poll.question).font(.headline)
            ForEach(poll.options) { option in
                let checked = selected.contains(option.id)
                Button {
                    var next = selected
                    if checked { next.remove(option.id) }
                    else if poll.multipleChoice { next.insert(option.id) }
                    else { next = [option.id] }
                    draft = next
                } label: {
                    HStack {
                        Image(systemName: checked ? "checkmark.circle.fill" : "circle")
                            .foregroundStyle(checked ? Color.ovateo : .secondary)
                        Text(option.label).multilineTextAlignment(.leading)
                        Spacer()
                        if let votes = option.votes { Text(String(votes)).monospacedDigit().foregroundStyle(.secondary) }
                    }
                    .padding(12).background(Color.ovateo.opacity(checked ? 0.1 : 0.04), in: RoundedRectangle(cornerRadius: 12))
                }
                .buttonStyle(.plain).disabled(poll.closed)
                .accessibilityAddTraits(checked ? .isSelected : [])
            }
            if poll.closed { Text("Umfrage beendet").foregroundStyle(.secondary) }
            else if current != selected {
                Button(selected.isEmpty ? "Stimme zurückziehen" : current.isEmpty ? "Abstimmen" : "Stimme ändern") {
                    Task {
                        await community.vote(selected, on: post)
                        if community.failure == nil { draft = nil }
                    }
                }.buttonStyle(.borderedProminent).buttonBorderShape(.capsule)
            } else if poll.multipleChoice { Text("Mehrfachauswahl möglich").font(.caption).foregroundStyle(.secondary) }
        }
        .font(.subheadline).disabled(community.pending.contains("vote." + post.id))
        .onChange(of: poll) { _, _ in draft = nil }
    }
}
