import SwiftUI
import AVKit

/// The server returns only the accessible part of a published post. is_locked
/// on a block describes its audience, while has_access describes this viewer.
struct ArticleContent {
    let post: Post
    let row: Record
    let profile: CreatorProfile
    let collections: [Record]
    let recommendations: Record

    static func visibleBlocks(_ data: Record) -> [Record] {
        let unlocked = data["has_access"].bool
        return data["blocks"].array.filter { unlocked || !$0["is_locked"].bool }
    }

    var style: Record { profile.page["website"]["site"]["article"] }
    var discussion: Bool { style.flag("forum") && post.hasAccess && post.commentsEnabled == true }
    var products: [OfferEntry] {
        guard style.flag("related") else { return [] }
        return row["related"].array.map { OfferEntry(kind: .products, item: $0) }
    }
    var width: CGFloat {
        switch style["width"].string {
        case "full": 1250
        case "narrow": 610
        default: 720
        }
    }

    var postGift: Bool {
        row["offer"]["giftable"].bool && row["offer"]["state"].string == "open" &&
        !row["offer"]["currency"].string.isEmpty && !row["creator_id"].string.isEmpty
    }

    var clip: URL? {
        guard !post.hasAccess, let url = URL(string: row["locked"]["preview_clip_url"].string),
              Routes.primary(url) else { return nil }
        let parts = url.pathComponents
        guard parts.count == 5, parts[1] == "v1", parts[2] == "media", UUID(uuidString: parts[3]) != nil,
              parts[4] == "preview" else { return nil }
        return Routes.url("/v1/media/" + parts[3] + "/preview")
    }

    func cards(_ group: String) -> [Record] {
        guard profile.page["website"].exists else { return [] }
        let current = "post:" + post.id
        let candidates = profile.page["website"]["targets"].array
        let other = candidates.filter { $0.siteKey.hasPrefix("post:") && $0.siteKey != current }
        let rows: [Record]
        if recommendations[group].exists {
            rows = recommendations[group].array
        } else if group == "popular" {
            rows = WebsiteSchema.entries(Record(["kind":"posts","limit":9,"order":"popular"]), other)
        } else {
            let source = candidates.first { $0.siteKey == current } ?? Record()
            let parents = Set(source["parents"].strings)
            let tags = Set(source["tags"].strings.map { $0.lowercased() })
            func words(_ text: String) -> Set<String> {
                Set(text.lowercased().split { !$0.isLetter && !$0.isNumber }.filter { $0.count >= 4 }.map(String.init))
            }
            let title = words(source["title"].string)
            func score(_ row: Record) -> Int {
                let collections = parents.intersection(row["parents"].strings).count
                let overlap = tags.intersection(row["tags"].strings.map { $0.lowercased() }).count
                return 3 * collections + 2 * overlap + title.intersection(words(row["title"].string)).count
            }
            rows = other.map { ($0, score($0)) }.sorted { $0.1 > $1.1 }.map { $0.0 }
        }
        var seen: Set<String> = [current]
        return Array(rows.filter {
            $0.siteKey.hasPrefix("post:") && $0["path"].string.hasPrefix("/beitrag/") && seen.insert($0.siteKey).inserted
        }.prefix(9))
    }

    @MainActor static func load(api: API, handle: String, slug: String, locale: String?) async throws -> Self {
        let base = "/creators/" + handle.segment
        async let page: Record? = try? api.record(Routes.query(base, [("locale", locale)]))
        async let lists: Record? = try? api.record(base + "/collections?limit=100")
        let path = Routes.query(base + "/posts", [("slug", slug), ("recommendations", "1")])
        let result: Record
        do {
            result = try await api.record(path)
        } catch APIError.service(404, _) {
            result = try await api.record(Routes.query(base + "/posts", [("slug", slug)]))
        }
        guard let row = result.items.first(where: { $0["slug"].string == slug }) else { throw APIError.service(404, nil) }
        let post = try row.decode(Post.self)
        let (site, groups) = await (page, lists)
        try Task.checkCancellation()
        let fallback = Creator(id: row["creator_id"].string, handle: handle, name: "@" + handle)
        let profile: CreatorProfile
        if let site, let parsed = try? CreatorProfile.read(site, fallback: nil),
           fallback.id.isEmpty || parsed.creator.id == fallback.id {
            profile = parsed
        } else {
            profile = CreatorProfile(creator: fallback, page: Record())
        }
        let collections = (groups?.items ?? []).filter { $0["post_ids"].strings.contains(post.id) }
        return Self(post: post, row: row, profile: profile, collections: collections, recommendations: result["recommendations"])
    }
}

struct ArticleView: View {
    let handle: String
    let slug: String
    let focusComments: Bool
    @Environment(Session.self) private var session
    @Environment(Community.self) private var community
    @Environment(\.colorScheme) private var scheme
    @AppStorage(MacLanguage.preference) private var language = ""
    @State private var thread = Discussion()
    @State private var content: ArticleContent?
    @State private var issue: String?
    @State private var offer: OfferRoute?
    @State private var highlighted = false
    @State private var request = 0
    private var locale: String? { MacLanguage.supported(language) ?? session.member?.locale }
    private var accent: Color { (content?.profile.accent ?? .ovateo).creatorInk(in: scheme) }

    var body: some View {
        @Bindable var thread = thread
        ScrollViewReader { reader in
            ScrollView {
                if let issue { Retry(error: issue) { await load() } }
                else if let content {
                    article(content)
                        .creatorVisit(.article(handle, content.post.id))
                } else { ProgressView().padding(.top, 64) }
            }
            .onChange(of: thread.scrollTo) { _, id in
                guard let id else { return }
                withAnimation { reader.scrollTo(id, anchor: .center) }
                thread.scrollTo = nil
            }
            .onChange(of: thread.loaded) { _, loaded in
                guard focusComments, loaded, !highlighted else { return }
                highlighted = true
                reader.scrollTo("discussion", anchor: .top)
            }
            .safeAreaInset(edge: .bottom, spacing: 0) {
                if let content, content.discussion, thread.canWrite, issue == nil {
                    CommentComposer(thread: thread).frame(maxWidth: content.width).frame(maxWidth: .infinity).background(.bar)
                }
            }
            .refreshable { await load() }
        }
        .background(Color(nsColor: .textBackgroundColor))
        .tint(accent)
        .toolbar {
            if let content {
                ToolbarItem {
                    Menu {
                        if let url = Routes.url(content.profile.creator.post(slug)) {
                            ShareLink(item: url) { Label("Beitrag teilen", systemImage: "square.and.arrow.up") }
                        }
                        NavigationLink { ReportView(type: "post", id: content.post.id) } label: {
                            Label("Beitrag melden", systemImage: "flag")
                        }
                    } label: { Label("Mehr", systemImage: "ellipsis") }
                }
            }
        }
        .navigationDestination(item: $offer) { selection in
            if let content, let product = content.products.first(where: { $0.item.id == selection.id }) {
                MacProductPage(creator: content.profile.page["creator"], item: product.item, accent: accent)
            }
        }
        .problem($thread.issue)
        .task(id: "\(handle)/\(slug)-\(session.revision)-\(locale ?? "")") { await load() }
    }

    private func load() async {
        guard !thread.sending else { return }
        request += 1
        let generation = request
        issue = nil
        do {
            let result = try await ArticleContent.load(api: session.api, handle: handle, slug: slug, locale: locale)
            guard generation == request else { return }
            content = result
            if result.discussion {
                await thread.load(result.post.id, count: result.post.commentCount, api: session.api)
            }
        } catch { if generation == request && !Task.isCancelled { issue = error.localizedDescription } }
    }

    private func article(_ content: ArticleContent) -> some View {
        let post = content.post
        let row = content.row
        return VStack(alignment: .leading, spacing: 28) {
            VStack(alignment: .leading, spacing: 18) {
                ArticleHeading(content: content)
                ContentBlocks(data: row)
                if post.hasAccess {
                    if let link = URL(string: row["link_url"].string), Routes.secure(link) {
                        Link(destination: link) {
                            Label(link.host ?? link.absoluteString, systemImage: "arrow.up.right.square")
                                .frame(maxWidth: .infinity, alignment: .leading).padding(14).deskSurface()
                        }.buttonStyle(.plain)
                    }
                    if session.member != nil && content.profile.page["podcast_enabled"].bool && post.media.contains(where: { $0.kind == "audio" }) {
                        Button("Podcasts", systemImage: "headphones") { session.open("/bibliothek/podcasts", "Podcasts") }
                    }
                    if let poll = community.polls[post.id] ?? post.poll { PollCard(post: post, poll: poll) }
                } else {
                    ArticlePaywall(content: content, reload: load)
                }
                ArticleActions(content: content)
            }
            .frame(maxWidth: content.width, alignment: .leading).frame(maxWidth: .infinity)
            if !content.products.isEmpty {
                OfferCarousel(group: .products, entries: content.products, creator: content.profile.page["creator"],
                              accent: accent, open: { offer = $0 }, heading: "Passende Produkte")
            }
            if content.discussion {
                LazyVStack(alignment: .leading, spacing: 14) {
                    CommentThread(thread: thread, post: post)
                }
                .frame(maxWidth: content.width, alignment: .leading).frame(maxWidth: .infinity)
                .id("discussion")
            } else if focusComments && post.hasAccess {
                ContentUnavailableView("Kommentare deaktiviert", systemImage: "bubble.left")
            }
            if content.style["gift"].exists { ArticleGiftSpotlight(profile: content.profile) }
            ArticleRecommendations(content: content, group: "similar")
            ArticleRecommendations(content: content, group: "popular")
        }
        .padding(.horizontal, 24).padding(.top, 24).padding(.bottom, 48)
        .frame(maxWidth: 1340).frame(maxWidth: .infinity)
    }
}

private struct ArticleHeading: View {
    let content: ArticleContent
    @Environment(Session.self) private var session

    var body: some View {
        let creator = content.profile.creator
        let post = content.post
        VStack(alignment: .leading, spacing: 13) {
            if let sponsor = post.sponsorName { Text("Anzeige · \(sponsor)").font(.subheadline.bold()) }
            Text(post.title).font(.system(size: 34, weight: .bold)).tracking(-0.9).textSelection(.enabled)
            if content.style.flag("byline") {
                HStack(spacing: 10) {
                    NavigationLink(value: creator) {
                        HStack(spacing: 8) {
                            Avatar(creator: creator, size: 33)
                            Text(creator.name).fontWeight(.semibold).lineLimit(1)
                        }
                    }.buttonStyle(.plain)
                    let guest = content.row["guest"]
                    if !guest.name.isEmpty {
                        if let url = URL(string: guest["url"].string), Routes.secure(url) {
                            Link(guest.name, destination: url)
                        } else { Text(guest.name) }
                    }
                    Spacer()
                    DateLabel(value: post.publishedAt)
                }
            }
            ForEach(content.collections, id: \.id) { collection in
                Button {
                    session.open(Routes.query(creator.site + "/beitraege", [("sammlung", collection["slug"].string)]), collection.name)
                } label: {
                    HStack(spacing: 8) {
                        Label(collection.name, systemImage: "rectangle.stack")
                        let ids = collection["post_ids"].strings
                        if collection.siteKind == "series", let index = ids.firstIndex(of: post.id) {
                            Text("\(index + 1) / \(ids.count)").monospacedDigit()
                        }
                    }
                }.buttonStyle(.link)
            }
            if let excerpt = post.excerpt?.nonempty {
                Text(excerpt).font(.title3.weight(.medium)).lineSpacing(4).foregroundStyle(.secondary).textSelection(.enabled)
            }
        }
    }
}

private struct ArticlePaywall: View {
    let content: ArticleContent
    let reload: () async -> Void
    @Environment(Session.self) private var session
    @Environment(Community.self) private var community
    @State private var player: AVPlayer?

    var body: some View {
        let post = content.post
        let row = content.row
        let lock = row["locked"]
        let creator = content.profile.creator
        VStack(alignment: .leading, spacing: 14) {
            if let clip = content.clip {
                if let player {
                    VideoPlayer(player: player).aspectRatio(16 / 9, contentMode: .fit).clipShape(.rect(cornerRadius: 14))
                        .onDisappear { player.pause() }
                } else {
                    Button("Vorschau abspielen", systemImage: "play.circle.fill") {
                        let next = AVPlayer(url: clip)
                        player = next
                        next.play()
                    }
                }
            }
            if let locked = post.locked, let preview = locked.preview {
                LockedPicture(photo: preview, lock: locked).clipShape(.rect(cornerRadius: 12))
            }
            Label("Geschützter Beitrag", systemImage: "lock.fill").font(.title2.bold())
            if let message = post.locked?.message?.nonempty { Text(message).foregroundStyle(.secondary) }
            if let opens = lock["opens"]["at"].date.nonempty {
                LabeledContent("Verfügbar ab", value: opens)
                if let tier = lock["opens"]["tier_name"].string.nonempty { Text(tier) }
            }
            HStack(spacing: 16) {
                if lock["hidden_media_count"].number > 0 && !lock["blurred_images"].array.isEmpty {
                    Label(String(lock["blurred_images"].array.count), systemImage: "photo")
                }
                if let count = post.commentCount, count > 0 && content.style.flag("forum") {
                    Label(String(count), systemImage: "bubble.left")
                }
                if lock["duration_ms"].number > 0 {
                    let duration = Duration.milliseconds(lock["duration_ms"].number)
                    Label(duration.formatted(.time(pattern: .hourMinuteSecond)), systemImage: "timer")
                }
            }.font(.callout).foregroundStyle(.secondary)
            ForEach(Array(lock["files"].array.enumerated()), id: \.offset) { _, file in
                HStack {
                    Label(file.name.nonempty ?? "Datei", systemImage: "doc")
                    if file["size_bytes"].exists {
                        Text(ByteCountFormatter.string(fromByteCount: Int64(file["size_bytes"].number), countStyle: .file))
                            .foregroundStyle(.secondary)
                    }
                }
            }
            if row["offer"]["state"].string == "ended" { Text("Angebot beendet") }
            else if let state = row["offer"]["state"].string.nonempty, state != "open" { Text("Ausverkauft") }
            if let selection = PostCheckout(row: row) {
                NavigationLink {
                    CheckoutView(creatorID: selection.creatorID, kind: selection.kind, item: selection.item, price: selection.price)
                } label: {
                    HStack {
                        Label(post.locked?.action ?? "Freischalten", systemImage: "lock.open.fill")
                        Spacer()
                        Text(selection.price["sale"].money.nonempty ?? selection.price.priceLabel)
                    }.padding(6)
                }.buttonStyle(.borderedProminent).controlSize(.large).accessibilityIdentifier("post-offer")
            } else if post.locked?.cheapestOffer?.kind == "follow" {
                Button("Creator folgen", systemImage: "person.badge.plus") {
                    guard session.member != nil else { session.signInPage = .email; return }
                    Task { await community.follow(creator, active: true); await reload() }
                }.disabled(community.pending.contains(creator.id)).buttonStyle(.borderedProminent)
            }
            if lock["in_pass"].bool {
                ForEach(content.profile.page["passes"].array, id: \.id) { pass in
                    if let price = pass.preferredPrice(for: content.profile.page["creator"]) {
                        NavigationLink {
                            CheckoutView(creatorID: creator.id, kind: "pass", item: pass, price: price)
                        } label: {
                            HStack {
                                Label("Zeitpass", systemImage: "clock")
                                Text("\(pass["hours"].number) h")
                                Spacer()
                                Text(price["sale"].money.nonempty ?? price.money)
                            }
                        }.controlSize(.large)
                    }
                }
            }
            NavigationLink {
                CreatorView(original: creator, initialSection: "Angebote")
            } label: { Label("Angebote ansehen", systemImage: "person.crop.circle.badge.plus") }
        }.padding(20).deskSurface()
    }
}

private struct ArticleActions: View {
    let content: ArticleContent
    @Environment(Session.self) private var session
    var body: some View {
        let post = content.post
        let creator = content.profile.creator
        if let tags = post.tags, !tags.isEmpty {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 10) {
                    ForEach(tags, id: \.self) { tag in
                        Button("#" + tag) {
                            session.open(Routes.query(creator.site + "/beitraege", [("schlagwort", tag)]), "#" + tag)
                        }.buttonBorderShape(.capsule)
                    }
                }
            }
        }
        if let end = content.row["access_ends_at"].date.nonempty, post.hasAccess {
            LabeledContent("Zugang bis", value: end).foregroundStyle(.secondary)
        }
        Divider()
        HStack(spacing: 14) {
            if post.hasAccess { ReactionPicker(post: post) }
            if content.postGift {
                NavigationLink {
                    CheckoutView(creatorID: creator.id, kind: "gift", item: content.row, price: content.row["offer"])
                } label: { Label("Beitrag verschenken", systemImage: "gift") }
            }
            Spacer()
            if post.hasAccess { BookmarkButton(id: post.id) }
            if let url = Routes.url(creator.post(post.slug)) {
                ShareLink(item: url) { Label("Beitrag teilen", systemImage: "square.and.arrow.up") }.labelStyle(.iconOnly)
            }
        }.buttonStyle(.borderless)
    }
}

struct ArticleGift {
    let item, price: Record
    let months: Int
    let title: String?
    let image: Photo?

    init?(page: Record) {
        let gift = page["website"]["site"]["article"]["gift"]
        guard gift.flag("visible") else { return nil }
        let tierID = gift["tier"].string.nonempty
        let creator = page["creator"]
        guard let tier = page["tiers"].array.first(where: { tier in
            (tierID == nil || tier.id == tierID) && tier["status"].string == "published" && tier.giftPrice(for: creator) != nil
        }), let price = tier.giftPrice(for: creator) else { return nil }
        item = tier
        self.price = price
        let duration = gift["months"].number
        months = [1, 3, 6, 12].contains(duration) ? duration : 3
        title = gift["text"].string.trimmingCharacters(in: .whitespacesAndNewlines).nonempty
        if !gift.flag("showImage") { image = nil }
        else if let id = UUID(uuidString: gift["image"].string) {
            image = Photo(url: "/v1/images/" + id.uuidString.lowercased() + "/display", alt: nil)
        } else {
            image = tier.offerPhoto ?? creator.offerPhoto
        }
    }
}

struct ArticleGiftSpotlight: View {
    let profile: CreatorProfile
    @State private var currency = ""
    var body: some View {
        if let gift = ArticleGift(page: profile.page) {
            let prices = MacGiftPrices(item: gift.item)
            let selected = prices.monthly.first { $0["currency"].string == currency } ?? gift.price
            let total = prices.total(selected, months: gift.months)
            NavigationLink {
                CheckoutView(creatorID: profile.creator.id, kind: "gift", item: gift.item, price: total,
                             extra: ["months": gift.months])
            } label: {
                HStack(spacing: 15) {
                    Image(systemName: "gift.fill").font(.title).foregroundStyle(profile.accent)
                    VStack(alignment: .leading, spacing: 5) {
                        if let title = gift.title { Text(title).font(.headline) }
                        else { Text("Mitgliedschaft verschenken").font(.headline) }
                        HStack(spacing: 8) {
                            Text(gift.item.name)
                            Text("·")
                            if gift.months == 1 { Text("1 Monat") } else { Text("\(gift.months) Monate") }
                            if selected["amount_minor"].exists { Text(total.money) }
                        }.foregroundStyle(.secondary)
                    }
                    Spacer()
                    if let image = gift.image {
                        Picture(photo: image).frame(width: 108, height: 66).clipShape(.rect(cornerRadius: 10))
                    }
                    Image(systemName: "arrow.right").foregroundStyle(.secondary)
                }
                .padding(18).frame(maxWidth: 900, alignment: .leading)
                .background(profile.accent.opacity(0.07), in: .rect(cornerRadius: 18))
                .contentShape(.rect(cornerRadius: 18))
            }.buttonStyle(.plain).frame(maxWidth: .infinity)
            if prices.monthly.count > 1 {
                Picker("Währung", selection: Binding(get: { selected["currency"].string }, set: { currency = $0 })) {
                    ForEach(prices.monthly, id: \.id) { price in
                        Text(price["currency"].string).tag(price["currency"].string)
                    }
                }.pickerStyle(.segmented).fixedSize().frame(maxWidth: .infinity)
            }
        }
    }
}

private struct ArticleRecommendations: View {
    let content: ArticleContent
    let group: String
    @Environment(Session.self) private var session
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var width: CGFloat = 700
    @State private var leading: String?
    private var columns: Int { min(3, max(1, Int((width + 16) / 286))) }
    private var title: LocalizedStringKey { group == "popular" ? "Beliebte Beiträge" : "Ähnliche Beiträge" }
    private var radius: CGFloat { min(40, max(0, content.style.points("sliderRadius", 28))) }

    var body: some View {
        let cards = content.cards(group)
        if !cards.isEmpty {
            let start = min(cards.firstIndex(where: { $0.siteKey == leading }) ?? 0, max(0, cards.count - columns))
            VStack(spacing: 14) {
                HStack {
                    Button {
                        let path = content.profile.creator.site + "/beitraege" + (group == "popular" ? "?sort=popular" : "")
                        session.open(path, "Beiträge")
                    } label: {
                        HStack { Text(title).font(.title2.bold()); Image(systemName: "arrow.right") }
                    }.buttonStyle(.plain)
                    Spacer()
                    if cards.count > columns {
                        arrow(-1, start: start, cards: cards)
                        arrow(1, start: start, cards: cards)
                    }
                }
                ScrollView(.horizontal, showsIndicators: false) {
                    LazyHStack(spacing: 16) {
                        ForEach(cards, id: \.siteKey) { card in
                            tile(card)
                                .frame(width: max(1, (width + 16) / CGFloat(columns) - 16))
                                .id(card.siteKey)
                        }
                    }.scrollTargetLayout()
                }
                .scrollTargetBehavior(.viewAligned)
                .scrollPosition(id: $leading, anchor: .leading)
                .scrollBounceBehavior(.basedOnSize, axes: .horizontal)
                .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
            }
        }
    }

    private func arrow(_ delta: Int, start: Int, cards: [Record]) -> some View {
        let target = start + delta
        let size = min(60, max(26, content.style.points("sliderSize", 32)))
        return Button {
            guard cards.indices.contains(target) else { return }
            withAnimation(reduceMotion ? nil : .easeOut(duration: 0.25)) { leading = cards[target].siteKey }
        } label: {
            Image(systemName: delta < 0 ? "chevron.left" : "chevron.right")
                .frame(width: size, height: size).background(.primary.opacity(0.07), in: Circle())
        }
        .buttonStyle(.plain).disabled(target < 0 || target > cards.count - columns)
        .accessibilityLabel(delta < 0 ? "Zurück" : "Weiter")
    }

    private func tile(_ card: Record) -> some View {
        let path = content.profile.creator.site + card["path"].string
        let locked = card["locked"].bool
        let image = locked ? nil : UUID(uuidString: card["img"].string).map {
            Photo(url: "/v1/images/" + $0.uuidString.lowercased() + "/display", alt: nil)
        }
        return VStack(alignment: .leading, spacing: 0) {
            Button { session.open(path, card.name) } label: {
                VStack(alignment: .leading, spacing: 0) {
                    Picture(photo: image, icon: locked ? "lock.fill" : "doc.text").aspectRatio(16 / 9, contentMode: .fit)
                    VStack(alignment: .leading, spacing: 5) {
                        Text(card["dateLabel"].string.nonempty ?? card["desc"].string)
                            .font(.caption).foregroundStyle(.secondary).lineLimit(1, reservesSpace: true)
                        Text(card.name).font(.headline).lineLimit(2, reservesSpace: true)
                        Text(locked ? "" : card["excerpt"].string).foregroundStyle(.secondary).lineLimit(2, reservesSpace: true)
                    }.padding(14).frame(maxWidth: .infinity, alignment: .leading)
                }.contentShape(Rectangle())
            }.buttonStyle(.plain).multilineTextAlignment(.leading)
            HStack {
                if locked { Image(systemName: "lock.fill") }
                else {
                    if card["likes"].exists { Label(String(card["likes"].number), systemImage: "heart") }
                    if content.style.flag("forum") && card["comments"].exists {
                        Button { session.open(path + "#kommentare", card.name) } label: {
                            Label(String(card["comments"].number), systemImage: "bubble.left")
                        }.buttonStyle(.plain)
                    }
                }
                Spacer()
            }.font(.caption).foregroundStyle(.secondary).padding(.horizontal, 14).padding(.bottom, 14)
        }.clipShape(.rect(cornerRadius: radius)).deskSurface(radius: radius)
    }
}
