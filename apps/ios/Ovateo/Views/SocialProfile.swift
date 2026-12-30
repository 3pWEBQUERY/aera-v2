import SwiftUI

private enum SocialDestination: Hashable {
  case article(String, Bool)
  case archive(SocialLink.Filter)
  case message
  case editor
  case compose
  case memberships
  case offers
}

struct SocialScreen: View {
  let layout: SocialLayout
  let source: URL?
  @Binding var tab: String
  let openOffer: (OfferRoute) -> Void
  let refresh: () async -> Void
  @Environment(Session.self) private var session
  @Environment(Community.self) private var community
  @Environment(\.horizontalSizeClass) private var size
  @Environment(\.dynamicTypeSize) private var dynamicType
  @State private var posts = Paged<Post>()
  @State private var destination: SocialDestination?
  @State private var askUnfollow = false
  @State private var generation = 0
  @State private var loadedKey = ""
  @State private var counted = false
  @State private var revision = 0

  private var text: SocialStrings {
    SocialStrings(session.member?.locale ?? layout.profile.page["locale"].string.nonempty)
  }
  private var profile: CreatorProfile { layout.profile }
  private var creator: Creator { layout.creator }
  private var owner: Bool { session.member?.socialEditorID == creator.id }
  private var canCompose: Bool { session.member?.socialComposerID == creator.id }
  private var signedIn: Bool { session.member != nil }
  private var path: String { "/creators/" + creator.handle.segment + "/posts?limit=12&sort=newest" }
  private var key: String {
    "\(creator.id)/\(session.revision)/\(community.feedRevision)/\(revision)"
  }
  private var tabs: [Record] { layout.tabs(hasPosts: !posts.loaded || !posts.items.isEmpty) }
  private var current: String {
    layout.selection(tab.nonempty ?? source.flatMap(SocialLink.init)?.tab, tabs: tabs)
  }
  private var theme: SocialTheme { SocialTheme(layout: layout) }
  private var grid: Bool { current == "gallery" }
  private var phone: Bool { size != .regular }
  @State private var didOpenFilter = false
  private var pictures: [Record] { layout.highlights }

  var body: some View {
    ScrollView {
      LazyVStack(alignment: .leading, spacing: 0, pinnedViews: [.sectionHeaders]) {
        header
        Section {
          panel
        } header: {
          if !tabs.isEmpty { navigation }
        }
      }
      .frame(maxWidth: 1120)
      .frame(maxWidth: .infinity)
    }
    .background(theme.paper.ignoresSafeArea())
    .foregroundStyle(theme.ink)
    .navigationDestination(item: $destination, destination: detail)
    .onChange(of: current, initial: true) { _, visible in
      if !visible.isEmpty && posts.loaded { tab = visible }
    }
    .onChange(of: posts.loaded) { _, loaded in
      if loaded && !current.isEmpty { tab = current }
    }
    .refreshable { await reload() }
    .task(id: key) {
      if !didOpenFilter, let filter = source.flatMap(SocialLink.init)?.filter {
        didOpenFilter = true
        destination = .archive(filter)
      }
      if loadedKey != key { await loadPosts() }
    }
    .task {
      guard !counted && signedIn else { return }
      counted = true
      _ = try? await session.api.record(
        "/visits", .post, ["handle": creator.handle, "page": "social"])
    }
    .confirmationDialog(
      "\(creator.name) nicht mehr folgen?", isPresented: $askUnfollow, titleVisibility: .visible
    ) {
      Button("Entfolgen", role: .destructive) {
        Task { await community.follow(creator, active: false) }
      }
      Button("Abbrechen", role: .cancel) {}
    } message: {
      Text("Eine bezahlte Mitgliedschaft bleibt erhalten.")
    }
  }

  private func loadPosts() async {
    let token = key
    let next = Paged<Post>()
    posts = next
    await next.fetch(session.api, path: path)
    if !Task.isCancelled, posts === next { loadedKey = token }
  }
  private func reload() async {
    await refresh()
    guard !Task.isCancelled else { return }
    generation += 1
    await loadPosts()
  }
  private func published() {
    Task {
      await refresh()
      revision += 1
    }
  }
  private func guestLogin(_ target: URL? = nil) {
    session.push.pendingURL = target ?? layout.url(tab: current)
    session.signInPage = .email
  }
  @ViewBuilder private func detail(_ target: SocialDestination) -> some View {
    switch target {
    case .article(let slug, let comments):
      if signedIn {
        ArticleView(
          handle: creator.handle, slug: slug, focusComments: comments,
          allowDiscussion: layout.hasDiscussion)
      } else if let post = posts.items.first(where: { $0.slug == slug }) {
        SocialPublicPost(post: post) { guestLogin(Routes.url(creator.post(post.slug))) }
      }
    case .archive(let filter):
      SocialArchive(
        creator: creator, filter: filter, discussion: layout.hasDiscussion, login: guestLogin)
    case .message: ComposeView(handle: creator.handle)
    case .editor: SocialEditorView(onPublished: published)
    case .compose: SocialComposerView(onPublished: published)
    case .memberships:
      ActivityView(
        section: "mitgliedschaften", id: "", group: false, url: Routes.url("/mitgliedschaften")!)
    case .offers:
      ScrollView {
        LazyVStack(alignment: .leading, spacing: 16) {
          ProfileOffers(profile: profile, open: openOffer)
        }
      }.navigationTitle("Angebote")
    }
  }
  private func openArticle(_ post: Post, _ comments: Bool = false) {
    destination = .article(post.slug, comments)
  }
  private var header: some View {
    VStack(alignment: .leading, spacing: 0) {
      if let photo = layout.cover(phone: phone) {
        Picture(photo: photo).aspectRatio(phone ? 2.25 : 3.75, contentMode: .fit)
      }
      VStack(alignment: .leading, spacing: 13) {
        HStack(alignment: .center, spacing: 16) {
          Picture(
            photo: SocialLayout.photo(id: layout.block["avatar"].string) ?? creator.avatar,
            initials: layout.title
          )
          .frame(width: phone ? 78 : 108, height: phone ? 78 : 108).clipShape(Circle())
          .overlay(Circle().stroke(theme.accent.opacity(0.36), lineWidth: 2))
          .accessibilityHidden(true)
          VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 5) {
              Text("@" + creator.handle).font(.subheadline.weight(.medium))
              if creator.isMember {
                Image(systemName: "checkmark.seal.fill").accessibilityLabel("Mitglied")
              }
            }.foregroundStyle(theme.ink.opacity(0.8))
            Text(layout.title).font(theme.heading).tracking(-0.65).accessibilityAddTraits(.isHeader)
            if let kicker = layout.block["kicker"].string.nonempty {
              Text(kicker).font(.subheadline)
            }
          }.frame(maxWidth: .infinity, alignment: .leading)
        }
        if !layout.bio.isEmpty {
          Text(layout.bio).font(.body).lineSpacing(2).textSelection(.enabled)
        }
        if layout.block["channels"].string != "hidden" {
          CreatorChannels(
            channels: profile.networks.filter { channel in
              !layout.block["hiddenNetworks"].array.contains { $0.string == channel.network }
            })
        }
        if !layout.actions.isEmpty { actionLinks }
        ViewThatFits(in: .horizontal) {
          HStack(spacing: 8) { actions }.fixedSize(horizontal: true, vertical: false)
          VStack(alignment: .leading, spacing: 8) { actions }
        }
        if !pictures.isEmpty { highlights }
      }.padding(.horizontal, phone ? 18 : 26).padding(.vertical, 18)
    }
  }

  @ViewBuilder private var actions: some View {
    if canCompose {
      if owner {
        action(text["edit"], icon: "slider.horizontal.3", primary: true) { destination = .editor }
      }
      action(text["post"], icon: "square.and.pencil", primary: !owner) { destination = .compose }
    } else {
      if layout.showFollow && !creator.isMember {
        let follows = community.following(creator)
        action(
          text[follows ? "following" : "follow"], icon: follows ? "checkmark" : "plus",
          primary: !follows
        ) {
          if !signedIn {
            guestLogin()
          } else if follows {
            askUnfollow = true
          } else {
            Task { await community.follow(creator, active: true) }
          }
        }.disabled(community.pending.contains(creator.id)).accessibilityIdentifier("social-follow")
      }
      if creator.isMember {
        action(text["manage"], icon: "checkmark.seal", primary: true) { destination = .memberships }
      } else if layout.membership {
        action(text["join"], icon: "person.2") {
          if !signedIn {
            guestLogin(layout.url(tab: "membership"))
          } else if tabs.contains(where: { $0["key"].string == "membership" }) {
            tab = "membership"
          } else {
            destination = .offers
          }
        }
      }
      if layout.showMessage {
        action(text["message"], icon: "paperplane") {
          if signedIn { destination = .message } else { guestLogin() }
        }
      }
    }
  }
  private func action(
    _ label: String, icon: String, primary: Bool = false, perform: @escaping () -> Void
  ) -> some View {
    Button(action: perform) {
      Label(label, systemImage: icon).font(.subheadline.weight(.semibold))
        .padding(.horizontal, 13).frame(maxWidth: .infinity, minHeight: 46)
        .foregroundStyle(primary ? theme.buttonInk : theme.ink)
        .background(
          primary ? theme.accent : theme.ink.opacity(0.085),
          in: RoundedRectangle(cornerRadius: theme.radius))
    }.buttonStyle(.plain)
  }
  private var actionLinks: some View {
    ScrollView(.horizontal, showsIndicators: false) {
      HStack(spacing: 10) {
        ForEach(Array(layout.actions.enumerated()), id: \.offset) { _, pair in
          if let url = layout.actionURL(pair.1) {
            Link(destination: url) {
              Label(pair.0, systemImage: "arrow.up.right").font(.subheadline.bold()).frame(
                minHeight: 44)
            }
          }
        }
      }
    }.tint(theme.ink)
  }
  private var highlights: some View {
    ScrollView(.horizontal, showsIndicators: false) {
      HStack(alignment: .top, spacing: 12) {
        ForEach(pictures, id: \.idForSocial) { item in
          let id = String(item["key"].string.dropFirst(11))
          Button {
            destination = .archive(.collection(id, item.name))
          } label: {
            VStack(spacing: 6) {
              Picture(photo: SocialLayout.photo(id: item["img"].string), initials: item.name)
                .frame(width: 60, height: 60).clipShape(Circle()).padding(3)
                .overlay(Circle().stroke(theme.ink.opacity(0.35), lineWidth: 1))
              Text(item.name).font(.caption.weight(.semibold)).lineLimit(2)
            }.frame(width: 84)
          }.buttonStyle(.plain).accessibilityLabel(item.name)
        }
      }.padding(.vertical, 3)
    }.accessibilityLabel(text["highlights"])
  }
  private var navigation: some View {
    ScrollView(.horizontal, showsIndicators: false) {
      HStack(spacing: 18) {
        ForEach(Array(tabs.prefix(4)), id: \.idForSocial) { section in
          let id = section.idForSocial
          Button {
            tab = id
          } label: {
            Label(section["label"].string.nonempty ?? text[id], systemImage: SocialTheme.icon(id))
              .font(.subheadline.weight(current == id ? .bold : .medium)).fixedSize()
              .frame(minHeight: 48)
              .overlay(alignment: .bottom) {
                if current == id { Capsule().frame(height: 3) }
              }
          }.buttonStyle(.plain).accessibilityAddTraits(id == current ? .isSelected : [])
            .accessibilityIdentifier("social-tab-" + id)
        }
        if tabs.count > 4 {
          let extra = Array(tabs.dropFirst(4))
          Menu {
            ForEach(extra, id: \.idForSocial) { item in
              Button {
                tab = item.idForSocial
              } label: {
                Label(
                  item["label"].string.nonempty ?? text[item.idForSocial],
                  systemImage: item.idForSocial == current
                    ? "checkmark" : SocialTheme.icon(item.idForSocial))
              }
            }
          } label: {
            let selected = extra.first { $0.idForSocial == current }
            Label(
              selected.map { $0["label"].string.nonempty ?? text[current] } ?? text["more"],
              systemImage: "ellipsis.circle"
            )
            .font(.subheadline.bold()).frame(minHeight: 48)
          }.tint(theme.ink)
        }
      }.padding(.horizontal, 18)
    }.background(theme.paper).accessibilityLabel(text["sections"])
      .overlay(alignment: .bottom) { theme.ink.opacity(0.14).frame(height: 1) }
  }
  @ViewBuilder private var panel: some View {
    switch current {
    case "gallery", "feed":
      if grid {
        let count =
          phone
          ? (layout.social["phoneColumns"].number == 3 ? 3 : 2)
          : (layout.social["columns"].number == 4 ? 4 : 3)
        LazyVGrid(
          columns: Array(
            repeating: GridItem(.flexible(), spacing: 4),
            count: dynamicType.isAccessibilitySize ? 1 : count), spacing: 4
        ) {
          ForEach(posts.items) { post in
            Button {
              openArticle(post)
            } label: {
              SocialTile(layout: layout, post: post, theme: theme, text: text)
            }.buttonStyle(.plain)
          }
        }.padding(4)
      } else {
        ForEach(posts.items) { value in
          if signedIn {
            SocialFeedCard(
              post: value, creator: creator, discussion: layout.hasDiscussion,
              tag: { destination = .archive(.tag($0)) }, open: openArticle
            )
            .frame(maxWidth: 680).frame(maxWidth: .infinity)
          } else {
            VStack(alignment: .leading, spacing: 10) {
              if let photo = layout.galleryPhoto(value) { ContentPhoto(photo: photo) }
              if let sponsor = value.sponsorName {
                Text(text["advert"] + " · " + sponsor).font(.caption.bold())
              }
              Text(value.title).font(.title2.bold())
              if value.hasAccess { Text(value.bodyText.nonempty ?? value.summary).lineLimit(8) }
              action(text["open"], icon: "arrow.right") { openArticle(value) }
            }.padding()
          }
        }
      }
      PageEnd(page: posts, path: path).tint(theme.ink).padding(.vertical, 10)
    case "club":
      if let board = layout.board {
        standard {
          SocialClubView(handle: creator.handle, boardID: board).id(
            board + key + String(generation))
        }
      }
    case "chat":
      if signedIn {
        standard { SocialChatView(handle: creator.handle).id(key + String(generation)) }
      } else {
        action(text["login"], icon: "person") { guestLogin() }.padding()
      }
    case "live":
      standard {
        Records(profile.page["live"].array) { live in
          if let url = live.mediaURL {
            Link(destination: url) {
              MemberRow(
                title: live.name, subtitle: "Live · " + live["platform"].string.capitalized,
                icon: "dot.radiowaves.left.and.right")
            }
          }
        }
      }
    case "events":
      standard {
        ForEach(Array(layout.events.enumerated()), id: \.offset) { _, item in
          if let date = (item["body"].string + "T12:00:00Z").apiDate {
            MemberRow(
              title: item["heading"].string, subtitle: date.formatted(date: .long, time: .omitted),
              icon: "calendar")
          }
        }
        offers([.groups])
      }
    case "membership": standard { offers([.tiers, .passes]) }
    case "shop": standard { offers([.products, .bundles]) }
    case "courses": standard { offers([.courses]) }
    default:
      if posts.loading && posts.items.isEmpty {
        ProgressView().frame(maxWidth: .infinity).padding()
      } else {
        Text(owner ? text["setup"] : text["empty"]).frame(maxWidth: .infinity).padding(30)
      }
    }
  }
  private func standard<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
    LazyVStack(alignment: .leading, spacing: 16, content: content)
      .padding(16).foregroundStyle(Color.primary).background(Color(uiColor: .systemBackground))
  }
  @ViewBuilder private func offers(_ kinds: [OfferKind]) -> some View {
    ForEach(kinds, id: \.self) { kind in
      let entries = kind == .groups ? layout.groups : profile.page[kind.rawValue].array
      ForEach(entries, id: \.id) { item in
        OfferCard(item: item, creator: profile.page["creator"], kind: kind, accent: profile.accent)
        { route in
          if signedIn { openOffer(route) } else { guestLogin() }
        }
      }
    }
  }
}

extension Record {
  fileprivate var idForSocial: String { self["key"].string }
}

private struct SocialTile: View {
  let layout: SocialLayout
  let post: Post
  let theme: SocialTheme
  let text: SocialStrings
  var body: some View {
    let image = layout.galleryPhoto(post)
    let portrait = layout.social["ratio"].string == "portrait"
    let icon = [
      "video": "play.fill", "audio": "waveform", "poll": "chart.bar.fill", "text": "text.alignleft",
    ][post.type]
    Rectangle().fill(theme.ink.opacity(0.075))
      .aspectRatio(portrait ? 0.8 : 1, contentMode: .fit)
      .overlay {
        if let image { Picture(photo: image).blur(radius: post.hasAccess ? 0 : 7, opaque: true) }
        if !post.hasAccess {
          ZStack {
            Color.black.opacity(0.58)
            VStack(spacing: 7) {
              Image(systemName: "lock.fill").font(.title3)
              Text(post.title).font(.subheadline.bold()).lineLimit(2)
              Text(post.locked?.action ?? text["open"]).font(.caption.weight(.medium)).lineLimit(2)
            }.foregroundStyle(.white).padding(9)
          }
        } else if image == nil {
          Text(post.title).font(.headline).lineLimit(4).padding(12)
        }
      }
      .overlay(alignment: .top) {
        HStack {
          if post.pinned == true { badge("pin.fill") }
          Spacer()
          if let icon, post.hasAccess { badge(icon) }
        }.padding(7)
      }
      .overlay(alignment: .bottomLeading) {
        if let name = post.sponsorName?.nonempty {
          Text(text["advert"] + " · " + name).font(.caption2.bold()).foregroundStyle(.white)
            .padding(6).frame(maxWidth: .infinity, alignment: .leading).background(
              .black.opacity(0.8))
        }
      }.clipShape(RoundedRectangle(cornerRadius: min(theme.radius, 12)))
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(
        [
          post.pinned == true ? text["pin"] : nil, post.title, image?.alt,
          post.sponsorName.map { text["advert"] + " " + $0 },
          post.hasAccess ? nil : post.locked?.action,
        ]
        .compactMap { $0 }.joined(separator: ", "))
  }
  private func badge(_ symbol: String) -> some View {
    Image(systemName: symbol).font(.caption).frame(width: 26, height: 26).foregroundStyle(.white)
      .background(.black.opacity(0.68), in: Circle())
  }
}

private struct SocialFeedCard: View {
  let post: Post
  let creator: Creator
  let discussion: Bool
  var tag: ((String) -> Void)? = nil
  let open: (Post, Bool) -> Void
  private var displayed: Post {
    var result = post
    if !discussion { result.commentsEnabled = false }
    return result
  }
  var body: some View {
    PostCard(
      creator: creator, post: displayed, showCreator: false, onTag: tag,
      onArticle: { open(post, $0) }, playsInline: true
    )
    .padding(.vertical, 12).foregroundStyle(Color.primary).background(
      Color(uiColor: .systemBackground))
  }
}

private struct SocialArchive: View {
  let creator: Creator
  let filter: SocialLink.Filter
  let discussion: Bool
  let login: (URL?) -> Void
  @Environment(Session.self) private var session
  @State private var page = Paged<Post>()
  @State private var article: Selected?
  @State private var collection = MemberResource()
  private struct Selected: Hashable {
    let slug: String
    let comments: Bool
  }
  private var match: Record? {
    guard case .collectionSlug(let slug) = filter else { return nil }
    return collection.rows.first { $0["slug"].string == slug && !$0.id.isEmpty }
  }
  private var path: String? {
    let pair: (String, String)
    switch filter {
    case .search(let query): pair = ("query", query)
    case .tag(let tag): pair = ("tag", tag)
    case .collection(let id, _): pair = ("collection", id)
    case .collectionSlug:
      guard let match else { return nil }
      pair = ("collection", match.id)
    }
    return Routes.query("/creators/" + creator.handle.segment + "/posts", [pair, ("limit", "12")])
  }
  private func resolve() async {
    if case .collectionSlug(let slug) = filter {
      await collection.fetch(
        Routes.query(
          "/creators/" + creator.handle.segment + "/collections", [("slug", slug), ("limit", "1")]),
        session.api)
    }
  }
  var body: some View {
    ScrollView {
      LazyVStack(spacing: 0) {
        if let path {
          ForEach(page.items) { post in
            if session.member != nil {
              SocialFeedCard(post: post, creator: creator, discussion: discussion) {
                item, comments in
                article = Selected(slug: item.slug, comments: comments)
              }
            } else {
              Button {
                article = Selected(slug: post.slug, comments: false)
              } label: {
                MemberRow(
                  title: post.title,
                  subtitle: post.hasAccess ? post.sponsorName ?? "" : post.locked?.action ?? "",
                  icon: post.hasAccess ? "doc.text" : "lock")
              }.buttonStyle(.plain).padding()
            }
          }
          if page.loaded && page.items.isEmpty {
            ContentUnavailableView("Keine Beiträge", systemImage: "doc.text")
          }
          PageEnd(page: page, path: path)
        } else if let error = collection.problem {
          Retry(error: error) { await resolve() }
        } else if collection.value != nil {
          ContentUnavailableView("Sammlung nicht verfügbar", systemImage: "rectangle.stack")
        } else {
          ProgressView()
        }
      }.frame(maxWidth: 680)
    }
    .navigationDestination(item: $article) { item in
      if session.member != nil {
        ArticleView(
          handle: creator.handle, slug: item.slug, focusComments: item.comments,
          allowDiscussion: discussion)
      } else if let post = page.items.first(where: { $0.slug == item.slug }) {
        SocialPublicPost(post: post) { login(Routes.url(creator.post(post.slug))) }
      }
    }
    .navigationTitle(match?.name.nonempty ?? filter.title)
    .task(id: filter) {
      if !page.loaded {
        await resolve()
        if let path { await page.fetch(session.api, path: path) }
      }
    }
    .refreshable {
      await resolve()
      if let path { await page.fetch(session.api, path: path) }
    }
  }
}
