import SwiftUI

/// Keep the creator identity and the optional, published page sections together.
struct CreatorProfile {
  let creator: Creator
  let page: Record
  var sections: [Record] {
    page["page"]["sections"].array.filter { !$0["is_visible"].exists || $0["is_visible"].bool }
  }
  var offers: [OfferKind] { OfferKind.allCases.filter { !page[$0.rawValue].array.isEmpty } }
  var hasOffers: Bool { !offers.isEmpty || page["tips_enabled"].bool }
  var networks: [CreatorChannel] { CreatorChannel.profile(page) }
  var accent: Color {
    let hex = page["theme"]["accent_color"].string.nonempty ?? creator.accentColor ?? ""
    let raw = hex.trimmingCharacters(in: CharacterSet(charactersIn: "#"))
    guard raw.count == 6, let rgb = Int(raw, radix: 16) else { return .ovateo }
    return Color(
      red: Double(rgb >> 16) / 255, green: Double((rgb >> 8) & 255) / 255,
      blue: Double(rgb & 255) / 255)
  }
  static func read(_ data: Record, fallback: Creator?) throws -> Self {
    var creator = try data["creator"].decode(Creator.self)
    if let fallback, creator.id == fallback.id {
      creator.creatorTypes = creator.creatorTypes ?? fallback.creatorTypes
      creator.online = creator.online ?? fallback.online
      creator.membership = creator.membershipTierId == nil ? nil : fallback.membership
    }
    return Self(creator: creator, page: data)
  }
}

struct CreatorView: View {
  let original: Creator
  #if os(macOS)
  var initialSection = "Startseite"
  var websiteSlug = ""
  var websiteSource: URL?
  @State private var showClassic = false
  private var opensWebsite: Bool {
    guard let loaded, initialSection == "Startseite" else { return false }
    return loaded.page["website"]["site"]["format"].number == 1 || !websiteSlug.isEmpty
        || WebsiteArchiveFilter.hasFilters(websiteSource)
  }
  #else
  var initialSection = "Beiträge"
  var socialURL: URL?
  @State private var socialChoice: Bool?
  @State private var selectedSocialTab = ""
  private var socialLayout: SocialLayout? { loaded.flatMap(SocialLayout.init) }
  private var showsSocial: Bool {
    guard let layout = socialLayout else { return false }
    if let socialChoice { return socialChoice }
    if let socialURL { return layout.matches(socialURL) }
    return initialSection == "Beiträge" && layout.slug.isEmpty
  }
  #endif
  @Environment(Session.self) private var session
  @Environment(Community.self) private var community
  #if os(macOS)
  @AppStorage(MacLanguage.preference) private var language = ""
  private var profileLanguage: String? { MacLanguage.supported(language) ?? session.member?.locale }
  #else
  private var profileLanguage: String? { session.member?.locale }
  #endif
  @State private var loaded: CreatorProfile?
  @State private var offer: OfferRoute?
  @State private var collections = MemberResource()
  @State private var episodes = MemberResource()
  @State private var posts = Paged<Post>()
  @State private var section = "Beiträge"
  @State private var search = ""
  @State private var searching = false
  @State private var sort = "newest"
  @State private var collection = ""
  @State private var error: String?
  @State private var tag = ""
  private var profile: CreatorProfile {
    loaded ?? CreatorProfile(creator: original, page: Record())
  }
  private var base: String { "/creators/" + original.handle.segment }
  private var path: String {
    Routes.query(
      base + "/posts",
      [
        ("limit", "10"),
        ("query", String(search.trimmingCharacters(in: .whitespacesAndNewlines).prefix(120))),
        ("collection", collection), ("sort", sort == "newest" ? nil : sort), ("tag", tag),
      ])
  }
  var body: some View {
    Group {
      #if os(macOS)
      if opensWebsite && !showClassic, let loaded {
        WebsiteLive(profile: loaded, slug: websiteSlug, source: websiteSource, episodes: episodes.rows,
                    openOffer: { offer = $0 }, showProfile: { showClassic = true })
          .creatorVisit(.profile(original.handle))
      } else {
        classic.modifier(CreatorSurface(theme: profile.page["theme"]))
      }
      #else
      if showsSocial, let layout = socialLayout {
        SocialScreen(layout: layout, source: socialURL, tab: $selectedSocialTab,
                     openOffer: { offer = $0 }, refresh: { await loadProfile() })
      } else if loaded == nil && error == nil {
        ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
      } else {
        classic.canvas()
      }
      #endif
    }
    .navigationDestination(item: $offer) { $0.destination(in: profile) }
    .navigationTitle("@" + original.handle).navigationBarTitleDisplayMode(.inline)
    .toolbar {
      ToolbarItemGroup(placement: .topBarTrailing) {
        #if os(macOS)
        if opensWebsite && showClassic {
          Button("Website", systemImage: "macwindow") { showClassic = false }
        }
        if let url = Routes.url(profile.creator.site + (websiteSlug.isEmpty ? "" : "/" + websiteSlug.segment)) { ShareLink(item:url).labelStyle(.iconOnly) }
        #else
        if showsSocial, let layout = socialLayout {
          if layout.social["showShare"].raw as? Bool != false, let url = layout.url(tab: selectedSocialTab) {
            ShareLink(item: url).labelStyle(.iconOnly)
          }
        } else if let url = Routes.url(profile.creator.site) { ShareLink(item: url).labelStyle(.iconOnly) }
        #endif
        Menu {
          #if os(iOS)
          if socialLayout != nil {
            Button(showsSocial ? "Weitere Bereiche" : "Social-Profil", systemImage: "rectangle.3.group") {
              socialChoice = !showsSocial
            }
          }
          #endif
          if !profile.creator.id.isEmpty && community.following(profile.creator) {
            Toggle(
              "Updates per E-Mail",
              isOn: Binding(
                get: { community.email(profile.creator) },
                set: { value in
                  Task { await community.follow(profile.creator, active: true, email: value) }
                })
            ).disabled(community.pending.contains(profile.creator.id))
          }
          Button("Profil aktualisieren", systemImage: "arrow.clockwise") {
            Task { await refresh() }
          }
          Button("Creator melden", systemImage: "flag", role: .destructive) {
            session.open("/melden/creator/" + profile.creator.id, "Melden")
          }
        } label: {
          Label("Mehr", systemImage: "ellipsis")
        }
      }
    }
    .task(id: "\(session.revision)-\(community.feedRevision)-\(profileLanguage ?? "")") {
      async let content: Void = loadProfile()
      async let index: Void = loadEpisodes()
      _ = await (content, index)
    }
    #if os(macOS)
    .task(id: path + ".\(session.revision).\(community.feedRevision).\(loaded != nil)") {
      guard let loaded, !loaded.page["theme"]["post_display"].exists else { return }
      await collections.fetch(base + "/collections", session.api)
      await posts.fetch(session.api, path: path, debounce: !search.isEmpty)
    }
    #else
    .task(id: path + ".\(session.revision).\(community.feedRevision).\(loaded != nil).\(showsSocial)") {
      guard loaded != nil, !showsSocial else { return }
      await posts.fetch(session.api, path: path, debounce: !search.isEmpty)
    }
    .task(id: "\(session.revision).\(community.feedRevision).\(loaded != nil).\(showsSocial)") {
      guard loaded != nil, !showsSocial else { return }
      await collections.fetch(base + "/collections", session.api)
    }
    #endif
    .refreshable { await refresh() }
  }
  private var classic: some View {
    ScrollViewReader { scroll in
      ScrollView {
      LazyVStack(alignment: .leading, spacing: 16) {
        CreatorHeader(profile: profile)
          #if os(macOS)
          .creatorVisit(.profile(original.handle))
          .id(HomeKind.start)
          #endif
        #if os(iOS)
        if let layout = socialLayout {
          Button { socialChoice = true } label: {
            Label(layout.page.name.nonempty ?? "Social-Profil", systemImage: "square.grid.3x3.fill")
              .font(.headline).frame(maxWidth: .infinity, minHeight: 44)
          }.buttonStyle(.bordered).padding(.horizontal, 16).accessibilityIdentifier("social-subpage")
        }
        #endif
        if profile.page["sponsoring"].bool {
          NavigationLink {
            PublicMediaKit(handle: profile.creator.handle, own: session.member?.creatorId == profile.creator.id)
          } label: {
            Label("Media-Kit & Sponsoring", systemImage: "briefcase").font(.subheadline.bold())
          }.padding(.horizontal, 16)
        }
        if let error { Retry(error: error) { await loadProfile() } }
        if loaded == nil && error == nil { ProgressView().frame(maxWidth: .infinity) }
        Picker("Profilbereich", selection: $section) {
          #if os(macOS)
          if !profile.sections.isEmpty { Text("Startseite").tag("Startseite") }
          #endif
          Text("Beiträge").tag("Beiträge")
          if !episodes.rows.isEmpty { Text("Serien").tag("Serien") }
          if profile.hasOffers { Text("Angebote").tag("Angebote") }
          Text("Über").tag("Über")
        }.pickerStyle(.segmented).accessibilityIdentifier("creator-sections").padding(
          .horizontal, 16)
        switch section {
        #if os(macOS)
        case "Startseite": CreatorHome(profile: profile, scroll: scroll) { offer = $0 }
        #endif
        case "Serien":
          // Beiträge und Folgen dürfen dieselbe ID haben. Die Listen brauchen eigene Identitäten.
          LazyVStack(alignment: .leading, spacing: 16) {
            EpisodeLinks(handle: original.handle, items: episodes.rows)
          }.padding(.horizontal, 16)
        case "Angebote": ProfileOffers(profile: profile) { offer = $0 }
        case "Über": ProfileInfo(profile: profile)
        default:
          #if os(macOS)
          if let loaded {
            if loaded.page["theme"]["post_display"].exists {
              PublishedPosts(profile:loaded,display:PostAppearance(loaded.page["theme"]["post_display"]))
            } else { postList }
          }
          #else
          postList
          #endif
        }
      }
      .padding(.bottom, 24).frame(maxWidth: .infinity)
      }
    }
  }
  @ViewBuilder private var postList: some View {
    postFilters.padding(.horizontal, 16)
    ForEach(posts.items) { post in
      #if os(macOS)
      CreatorReadingPost(creator: profile.creator, post: post, accent: profile.accent) { tag = $0 }
        .padding(.horizontal, 16)
      #else
      PostCard(creator: profile.creator, post: post, showCreator: false, onTag: { tag = $0 })
      #endif
    }
    PageEnd(page: posts, path: path)
  }
  @ViewBuilder private var postFilters: some View {
    HStack {
      Menu {
        Picker("Sortierung", selection: $sort) {
          Text("Neueste zuerst").tag("newest")
          Text("Älteste zuerst").tag("oldest")
          Text("Beliebteste").tag("popular")
        }
      } label: {
        Label(
          sort == "newest" ? "Neueste zuerst" : sort == "oldest" ? "Älteste zuerst" : "Beliebteste",
          systemImage: "arrow.up.arrow.down"
        ).font(.subheadline.weight(.semibold))
      }
      Spacer()
      Button(
        searching ? "Suche schliessen" : "Beiträge durchsuchen",
        systemImage: searching ? "xmark.circle.fill" : "magnifyingglass"
      ) {
        searching.toggle()
        if !searching { search = "" }
      }.labelStyle(.iconOnly).frame(width: 44, height: 44)
    }
    if searching {
      TextField("Beiträge durchsuchen", text: $search).textFieldStyle(.roundedBorder)
        .autocorrectionDisabled().submitLabel(.search)
    }
    if !collections.rows.isEmpty || collections.cursor != nil {
      ScrollView(.horizontal, showsIndicators: false) {
        HStack {
          Chip(title: "Alle", selected: collection.isEmpty) { collection = "" }
          Records(collections.rows) { row in
            Chip(title: row.name, selected: row.id == collection) {
              collection = row.id == collection ? "" : row.id
            }
          }
          if collections.cursor != nil {
            Button("Weitere") {
              Task { await collections.fetch(base + "/collections", session.api, more: true) }
            }
          }
        }
      }
      if let selected = collections.rows.first(where: { $0.id == collection }),
        !selected["description"].string.isEmpty
      {
        Text(selected["description"].string).font(.subheadline).foregroundStyle(.secondary)
      }
    }
    if let problem = collections.problem {
      Retry(error: problem) { await collections.fetch(base + "/collections", session.api) }
    }
    if !tag.isEmpty { Chip(title: "#" + tag + "  ×", selected: true) { tag = "" } }
    if posts.loaded && posts.items.isEmpty && posts.error == nil {
      EmptyPanel(
        icon: "text.document", title: "Keine Beiträge",
        detail: search.isEmpty && collection.isEmpty && tag.isEmpty
          ? "Hier erscheinen die Veröffentlichungen dieses Creators."
          : "Ändere die Suche oder die gewählten Filter.")
    }
  }
  private func refresh() async {
    async let first: Void = loadProfile()
    async let second: Void = posts.fetch(session.api, path: path)
    async let index: Void = loadEpisodes()
    await collections.fetch(base + "/collections", session.api)
    _ = await (first, second, index)
  }
  private func loadEpisodes() async {
    let firstLoad = episodes.value == nil
    await episodes.fetch(Routes.query("/episodes/index", [("handle", original.handle)]), session.api)
    if firstLoad && initialSection == "Serien" && !episodes.rows.isEmpty { section = "Serien" }
    if section == "Serien" && episodes.rows.isEmpty { section = "Beiträge" }
  }
  private func loadProfile() async {
    do {
      let source = try await session.api.record(
        Routes.query(base, [("locale", profileLanguage)]))
      let value = try CreatorProfile.read(source, fallback: original)
      guard !Task.isCancelled else { return }
      if loaded == nil
        && (initialSection == "Über" || (initialSection == "Angebote" && value.hasOffers))
      {
        section = initialSection
      }
      #if os(macOS)
      if loaded == nil && initialSection == "Startseite" && !value.sections.isEmpty { section = "Startseite" }
      if section == "Startseite" && value.sections.isEmpty { section = "Beiträge" }
      #endif
      if !value.hasOffers && section == "Angebote" { section = "Beiträge" }
      loaded = value
      error = nil
    } catch { if !Task.isCancelled { self.error = error.localizedDescription } }
  }
}

private struct CreatorHeader: View {
  let profile: CreatorProfile
  @Environment(Community.self) private var community
  @Environment(Session.self) private var session
  private var creator: Creator { profile.creator }
  private var data: Record { profile.page }
  private var known: Creator? { community.creators.first { $0.id == creator.id } }
  var body: some View {
    VStack(alignment: .leading, spacing: 13) {
      ZStack(alignment: .bottomLeading) {
        ZStack {
          LinearGradient(
            colors: [profile.accent, .indigo, .cyan.opacity(0.7)], startPoint: .topLeading,
            endPoint: .bottomTrailing)
          if let cover = creator.cover {
            Picture(photo: cover)
          } else {
            Wordmark(size: 31).foregroundStyle(.white.opacity(0.85))
          }
        }
        #if os(macOS)
        .frame(maxWidth: .infinity)
        .containerRelativeFrame(.vertical) { height, _ in min(300, max(168, height * 0.30)) }
        #else
        .frame(maxWidth: .infinity).aspectRatio(2.22, contentMode: .fit)
        #endif
        .clipped().padding(.bottom, 45)
        HStack(alignment: .bottom, spacing: 12) {
          Avatar(creator: creator, size: 92)
            .background(Color(uiColor: .systemBackground), in: Circle())
            .overlay(
              Circle().stroke(Color(uiColor: .systemBackground), lineWidth: 4))
          Spacer()
          if data["member_count"].exists { metric(data["member_count"].number, "Mitglieder") }
          if data["post_count"].exists { metric(data["post_count"].number, "Beiträge") }
        }.padding(.horizontal, 18)
      }
      VStack(alignment: .leading, spacing: 8) {
        #if os(macOS)
        if let logo = data["theme"]["logo"]["media_id"].string.nonempty {
          BrandImage(id: logo, tint: data["theme"]["logo_color"].string)
        }
        Text(creator.name).font(CreatorTypeface.font(data["theme"]["font"].string, title: true))
          .fixedSize(horizontal: false, vertical: true)
        #else
        Text(creator.name).font(.title.bold()).tracking(-0.6).fixedSize(
          horizontal: false, vertical: true)
        #endif
        if creator.isMember || known?.isMember == true {
          Label(
            known?.membership ?? creator.membership ?? "Mitglied",
            systemImage: "checkmark.seal.fill"
          )
          .font(.footnote.bold()).foregroundStyle(Color.ovateo)
        }
        if let bio = creator.bio?.nonempty {
          Text(bio).font(.subheadline).lineSpacing(2).textSelection(.enabled)
        }
        CreatorChannels(channels: profile.networks)
      }.padding(.horizontal, 18)
      ViewThatFits(in: .horizontal) {
        actions(compact: false).fixedSize(horizontal: true, vertical: false)
        actions(compact: true).fixedSize(horizontal: true, vertical: false)
        ScrollView(.horizontal, showsIndicators: false) { actions(compact: true) }
      }.frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 16)
      Records(data["live"].array) { live in
        if let url = live.mediaURL {
          Link(destination: url) {
            MemberRow(
              title: live.name, subtitle: "Live auf " + live["platform"].string.capitalized,
              icon: "dot.radiowaves.left.and.right")
          }.padding(.horizontal, 18)
        }
      }
    }
    .padding(.bottom, 2)
  }
  private func actions(compact: Bool) -> some View {
    HStack(spacing: 8) {
      if !creator.id.isEmpty { FollowButton(creator: creator) }
      if data["messages_enabled"].bool {
        NavigationLink {
          ComposeView(handle: creator.handle, initialRecipient: creator)
        } label: {
          Label("Nachricht", systemImage: "paperplane.fill")
        }.accessibilityIdentifier("creator-message")
      }
      if data["forum_enabled"].bool {
        NavigationLink {
          #if os(macOS)
          ForumView(handle: creator.handle, path: ["forum"], profile: profile)
          #else
          ForumView(handle: creator.handle, path: ["forum"])
          #endif
        } label: {
          if compact {
            Label("Forum", systemImage: "person.2.fill").labelStyle(.iconOnly).frame(
              minWidth: 24, minHeight: 24)
          } else {
            Label("Forum", systemImage: "person.2.fill")
          }
        }
      }
      if data["chat_enabled"].bool {
        NavigationLink {
          ForumView(handle: creator.handle, path: ["chat"])
        } label: {
          if compact {
            Label("Chat", systemImage: "bubble.left.and.bubble.right.fill").labelStyle(.iconOnly).frame(
              minWidth: 24, minHeight: 24)
          } else {
            Label("Chat", systemImage: "bubble.left.and.bubble.right.fill")
          }
        }
      }
    }.buttonStyle(.bordered).buttonBorderShape(.capsule).font(.subheadline.bold())
  }

  private func metric(_ value: Int, _ label: String) -> some View {
    VStack(spacing: 1) {
      Text(value, format: .number).font(.headline.bold()).monospacedDigit()
      Text(label).font(.caption).foregroundStyle(.secondary)
    }.lineLimit(1).minimumScaleFactor(0.72).accessibilityElement(children: .combine)
  }
}

struct CreatorRecommendation: View {
  let row: Record
  var body: some View {
    let target = row["creator"].exists ? row["creator"] : row
    if !target["handle"].string.isEmpty {
      let handle = target["handle"].string
      NavigationLink {
        CreatorView(original: Creator(id: target.id, handle: handle, name: target.name))
      } label: {
        HStack(spacing: 12) {
          Picture(photo: try? target["avatar"].decode(Photo.self), initials: target.name)
            .frame(width: 52, height: 52).clipShape(Circle())
          MemberRow(
            title: target.name, subtitle: row["note"].string.nonempty ?? target["bio"].string)
          Spacer()
          Image(systemName: "chevron.right").foregroundStyle(.tertiary)
        }.multilineTextAlignment(.leading)
      }.buttonStyle(.plain)
    }
  }
}

struct ProfileInfo: View {
  let profile: CreatorProfile
  var body: some View {
    let page = profile.page
    let goal = page["funding_goal"]
    if let bio = profile.creator.bio?.nonempty,
      !profile.sections.contains(where: { $0["kind"].string == "about" })
    {
      Text(bio).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 16)
    }
    #if os(macOS)
    let sections = HomeLayout(page["page"]).published(page).map { part in
      Record(["kind":part.kind.rawValue, "content":["title":part.name, "text":part.text,
          "items":part.entries.compactMap { try? $0.data(part.kind) }]])
    }
    #else
    let sections = profile.sections
    #endif
    Records(sections) { section in
      let content = section["content"]
      switch section["kind"].string {
      case "about" where !content["text"].string.isEmpty:
        Text(content.name.nonempty ?? "Über " + profile.creator.name).font(.title3.bold()).padding(.horizontal, 16)
        Text(content["text"].string).lineSpacing(4).textSelection(.enabled)
          .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 16)
      case "faq" where !content["items"].array.isEmpty:
        Text(content.name.nonempty ?? "Häufige Fragen").font(.title3.bold()).padding(.horizontal, 16)
        Records(content["items"].array) { pair in
          DisclosureGroup {
            Text(pair["answer"].string).frame(maxWidth: .infinity, alignment: .leading).padding(
              .top, 8
            ).textSelection(.enabled)
          } label: {
            Text(pair["question"].string).font(.headline)
          }.padding(.horizontal, 16)
        }
      case "events" where !content["items"].array.isEmpty:
        Text(content.name.nonempty ?? "Termine").font(.title3.bold()).padding(.horizontal, 16)
        Records(content["items"].array) { event in
          MemberRow(
            title: event.name, subtitle: ProfileDate.label(event["date"].string), icon: "calendar"
          )
          .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 16)
        }
      default: EmptyView()
      }
    }
    if goal["target_minor"].number > 0 {
      VStack(alignment: .leading, spacing: 9) {
        Text(goal.name).font(.headline)
        Text(goal["text"].string)
        ProgressView(
          value: min(1, Double(goal["raised_minor"].number) / Double(goal["target_minor"].number)))
        Text(money(goal, "raised_minor") + " von " + money(goal, "target_minor")).font(
          .subheadline.bold())
        Text("\(goal["supporters"].number) Unterstützer").foregroundStyle(.secondary)
      }.padding(.horizontal, 16)
    }
    if page["podcast_enabled"].bool {
      NavigationLink {
        PodcastsView()
      } label: {
        Label("Podcasts", systemImage: "headphones")
      }
      .padding(.horizontal, 16).frame(maxWidth: .infinity, alignment: .leading)
    }
    if !page["recommendations"].array.isEmpty {
      Text("Empfehlungen").font(.title3.bold()).padding(.horizontal, 16)
      Records(page["recommendations"].array) { row in
        CreatorRecommendation(row: row).padding(.horizontal, 16)
      }
    }
    NavigationLink {
      ReportView(type: "creator", id: profile.creator.id)
    } label: {
      Label("Creator melden", systemImage: "flag").font(.subheadline)
        .foregroundStyle(Color.secondary).frame(minHeight: 44)
    }.padding(.horizontal, 16)
  }

  private func money(_ goal: Record, _ key: String) -> String {
    Record(["amount_minor": goal[key].number, "currency": goal["currency"].string]).money
  }
}
