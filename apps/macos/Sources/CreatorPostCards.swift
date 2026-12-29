import SwiftUI

/// Use only an explicitly released blurred preview for a locked post.
struct ProfilePostArt: View {
    let post: Post?
    let type: String
    let accessible: Bool
    let accent: Color
    var radius: CGFloat = 12
    var symbol: String {
        switch type {
        case "file": "arrow.down.doc.fill"
        case "poll": "chart.bar.fill"
        case "video": "play.rectangle.fill"
        case "audio", "podcast": "waveform"
        case "image", "gallery": "photo.on.rectangle"
        default: "doc.text.fill"
        }
    }
    var body: some View {
        ZStack {
            if let photo = accessible ? post?.cover : post?.locked?.preview {
                Picture(photo: photo)
                if !accessible {
                    Color.black.opacity(0.22)
                    Image(systemName: "lock.fill").font(.title2).foregroundStyle(.white)
                        .padding(11).background(.black.opacity(0.38), in: Circle())
                }
            } else {
                LinearGradient(
                    colors: [accent.opacity(0.14), accent.opacity(0.045)],
                    startPoint: .topLeading, endPoint: .bottomTrailing)
                Image(systemName: symbol).font(.system(size: 29, weight: .medium))
                    .foregroundStyle(accent).symbolRenderingMode(.hierarchical)
            }
        }.clipped().clipShape(.rect(cornerRadius: radius)).accessibilityHidden(true)
    }
}

/// The list layout gets the full grid cell as a hit area, even for short titles.
struct ProfilePostRow: View {
    let row: Record
    let author: String
    let display: PostAppearance
    let accent: Color
    @State private var hover = false
    @State private var compact = false
    private var accessible: Bool { row["has_access"].bool }

    var body: some View {
        let post = try? row.decode(Post.self)
        HStack(spacing: 16) {
            ProfilePostArt(
                post: post, type: row["type"].string, accessible: accessible, accent: accent,
                radius: min(display.radius, 11)
            )
            .frame(width: compact ? 104 : 142, height: compact ? 82 : 94)
            VStack(alignment: .leading, spacing: 7) {
                HStack(spacing: 9) {
                    if row["pinned"].bool { Image(systemName: "pin.fill").help("Angeheftet") }
                    if display.visible.contains("type") {
                        Text(DeskText.label(row["type"].string)).fontWeight(.semibold).foregroundStyle(accent)
                    }
                    if display.visible.contains("author") { Text(author).lineLimit(1) }
                    if display.visible.contains("date") { DateLabel(value: row["published_at"].string) }
                }.font(.callout).foregroundStyle(.secondary)
                if display.title != "hidden" {
                    Text(row.name).font(.system(size: 17, weight: .semibold)).lineLimit(2)
                }
                if display.visible.contains("excerpt"),
                    let text = row["excerpt"].string.nonempty ?? (accessible ? post?.summary.nonempty : nil)
                {
                    Text(text).font(.system(size: 13)).lineLimit(2).lineSpacing(2).foregroundStyle(.secondary)
                }
                if display.visible.contains("tags"), !row["tags"].array.isEmpty {
                    Text(row["tags"].array.map { "#" + $0.string }.joined(separator: "   "))
                        .font(.callout).lineLimit(1).foregroundStyle(accent)
                }
            }.frame(maxWidth: .infinity, alignment: .leading)
            VStack(alignment: .trailing, spacing: 12) {
                if !accessible {
                    Label(
                        display.visible.contains("price")
                            ? row["locked"]["cheapest_offer"]["price"].money.nonempty ?? "Geschützt" : "Geschützt",
                        systemImage: "lock.fill"
                    )
                    .font(.callout.weight(.semibold))
                    .padding(.horizontal, 11).padding(.vertical, 6)
                    .background(.primary.opacity(0.065), in: Capsule())
                }
                HStack(spacing: 14) {
                    if display.visible.contains("comments") {
                        Label(String(row["comment_count"].number), systemImage: "bubble.left").help("Kommentare")
                    }
                    if display.visible.contains("reactions") {
                        Label(
                            String(row["reactions"].array.reduce(0) { $0 + $1["count"].number }),
                            systemImage: "heart"
                        ).help("Reaktionen")
                    }
                }.font(.callout.monospacedDigit()).foregroundStyle(.secondary)
            }.fixedSize()
            Image(systemName: "chevron.right").font(.callout.bold()).foregroundStyle(.tertiary)
        }
        .multilineTextAlignment(.leading).padding(13).padding(.trailing, 5)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background {
            if display.frame != "none" {
                RoundedRectangle(cornerRadius: display.radius).fill(Color(nsColor: .textBackgroundColor))
            }
        }
        .overlay {
            RoundedRectangle(cornerRadius: display.radius)
                .strokeBorder(hover ? accent : .primary.opacity(display.frame == "none" ? 0 : 0.1))
                .allowsHitTesting(false)
        }
        .contentShape(Rectangle()).onHover { hover = $0 }
        .onGeometryChange(for: Bool.self) {
            $0.size.width < 620
        } action: {
            compact = $0
        }
    }
}

/// Reading mode keeps expanded text, polls and all post actions in the same card.
struct CreatorReadingPost: View {
    let creator: Creator
    let post: Post
    let accent: Color
    let onTag: (String) -> Void
    @Environment(Community.self) private var community
    @State private var expanded = false
    @State private var width: CGFloat = 800
    private var hasImage: Bool { (post.hasAccess ? post.cover : post.locked?.preview) != nil }
    private var compact: Bool { width < 710 }
    private var fullText: String {
        post.hasAccess && !post.bodyText.isEmpty ? post.bodyText : post.summary
    }
    private var excerpt: String {
        let text = post.summary
        guard post.hasAccess && text.count > 380 else { return text }
        return String(text.prefix(380)) + "…"
    }

    var body: some View {
        let layout =
            compact
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 16))
            : AnyLayout(HStackLayout(alignment: .top, spacing: 24))
        layout {
            if hasImage {
                NavigationLink {
                    ArticleView(handle: creator.handle, slug: post.slug, focusComments: false)
                } label: {
                    ProfilePostArt(post: post, type: post.type, accessible: post.hasAccess, accent: accent)
                        .frame(
                            width: compact ? nil : min(width * 0.32, 420),
                            height: compact ? 192 : min(260, max(175, width * 0.19)))
                }.buttonStyle(.plain).accessibilityLabel(post.title)
            }
            VStack(alignment: .leading, spacing: 12) {
                HStack(spacing: 10) {
                    Text(DeskText.label(post.type)).fontWeight(.semibold).foregroundStyle(accent)
                    DateLabel(value: post.publishedAt)
                    if post.pinned == true { Label("Angeheftet", systemImage: "pin.fill") }
                    Spacer(minLength: 0)
                    if let sponsor = post.sponsorName { Text("Anzeige · \(sponsor)").lineLimit(1) }
                }.font(.callout).foregroundStyle(.secondary)
                NavigationLink {
                    ArticleView(handle: creator.handle, slug: post.slug, focusComments: false)
                } label: {
                    HStack(alignment: .firstTextBaseline, spacing: 12) {
                        Text(post.title).font(.system(size: 22, weight: .bold)).multilineTextAlignment(.leading)
                        Spacer()
                        Image(systemName: "chevron.right").font(.callout.bold()).foregroundStyle(.tertiary)
                    }.contentShape(Rectangle())
                }.buttonStyle(.plain)
                if !post.summary.isEmpty {
                    Text(expanded ? fullText : excerpt)
                        .font(.system(size: 15)).lineSpacing(5)
                        .fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
                        .frame(maxWidth: 790, alignment: .leading)
                }
                if post.hasAccess && fullText != excerpt {
                    Button(expanded ? "Weniger anzeigen" : "Weiterlesen") { expanded.toggle() }
                        .buttonStyle(.link)
                }
                if !post.hasAccess {
                    NavigationLink {
                        ArticleView(handle: creator.handle, slug: post.slug, focusComments: false)
                    } label: {
                        HStack(spacing: 10) {
                            Image(systemName: "lock.fill")
                            Text(post.locked?.action ?? "Zugang ansehen").fixedSize(horizontal: false, vertical: true)
                            if let amount = post.locked?.cheapestOffer?.price { Text(amount.label).bold().fixedSize() }
                        }.padding(.horizontal, 15).padding(.vertical, 8).frame(minHeight: 36)
                            .background(accent.opacity(0.1), in: Capsule()).foregroundStyle(accent)
                    }.buttonStyle(.plain)
                }
                if let tags = post.tags, !tags.isEmpty {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 12) {
                            ForEach(tags, id: \.self) { tag in
                                Button("#" + tag) { onTag(tag) }.buttonStyle(.plain).foregroundStyle(accent)
                            }
                        }
                    }
                }
                if post.hasAccess, let poll = community.polls[post.id] ?? post.poll {
                    PollCard(post: post, poll: poll)
                }
                Divider()
                HStack(spacing: 16) {
                    if post.hasAccess {
                        ReactionPicker(post: post).menuStyle(.borderlessButton).fixedSize()
                        if post.commentsEnabled != false, let count = post.commentCount {
                            NavigationLink {
                                ArticleView(handle: creator.handle, slug: post.slug, focusComments: true)
                            } label: {
                                Label(String(count), systemImage: "text.bubble")
                            }.accessibilityLabel("\(count) Kommentare").accessibilityIdentifier("post-comments")
                        }
                    }
                    Spacer()
                    if post.hasAccess { BookmarkButton(id: post.id) }
                    if let url = Routes.url(creator.post(post.slug)) {
                        ShareLink(item: url).labelStyle(.iconOnly).help("Teilen")
                    }
                }.buttonStyle(.plain).foregroundStyle(.secondary).frame(minHeight: 30)
            }.frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(20).frame(maxWidth: .infinity, alignment: .leading)
        .onGeometryChange(for: CGFloat.self) {
            $0.size.width
        } action: {
            width = $0
        }
        .background(Color(nsColor: .textBackgroundColor), in: .rect(cornerRadius: 17))
        .overlay(RoundedRectangle(cornerRadius: 17).strokeBorder(.primary.opacity(0.10)).allowsHitTesting(false))
    }
}
