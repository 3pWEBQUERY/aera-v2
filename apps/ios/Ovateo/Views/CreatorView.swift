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
  var networks: [Record] { page["theme"]["social_links"].array + page["channels"].array }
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
  var initialSection = "Beiträge"
  @Environment(Session.self) private var session
  @Environment(Community.self) private var community
  @State private var loaded: CreatorProfile?
  @State private var collections = MemberResource()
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
    ScrollView {
      LazyVStack(alignment: .leading, spacing: 16) {
        CreatorHeader(profile: profile)
        if let error { Retry(error: error) { await loadProfile() } }
        if loaded == nil && error == nil { ProgressView().frame(maxWidth: .infinity) }
        Picker("Profilbereich", selection: $section) {
          Text("Beiträge").tag("Beiträge")
          if profile.hasOffers { Text("Angebote").tag("Angebote") }
          Text("Über").tag("Über")
        }.pickerStyle(.segmented).accessibilityIdentifier("creator-sections").padding(
          .horizontal, 16)
        switch section {
        case "Angebote": ProfileOffers(profile: profile)
        case "Über": ProfileInfo(profile: profile)
        default: postList
        }
      }
      .padding(.bottom, 24).frame(maxWidth: .infinity)
    }
    .canvas()
    .navigationTitle("@" + original.handle).navigationBarTitleDisplayMode(.inline)
    .toolbar {
      ToolbarItemGroup(placement: .topBarTrailing) {
        if let url = Routes.url(profile.creator.site) { ShareLink(item: url).labelStyle(.iconOnly) }
        Menu {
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
    .task(id: "\(session.revision)-\(community.feedRevision)") {
      async let content: Void = loadProfile()
      await collections.fetch(base + "/collections", session.api)
      await content
    }
    .task(id: path + ".\(session.revision).\(community.feedRevision)") {
      await posts.fetch(session.api, path: path, debounce: !search.isEmpty)
    }
    .refreshable { await refresh() }
  }
  @ViewBuilder private var postList: some View {
    postFilters.padding(.horizontal, 16)
    ForEach(posts.items) { post in
      PostCard(creator: profile.creator, post: post, showCreator: false, onTag: { tag = $0 })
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
    if !collections.rows.isEmpty {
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
    await collections.fetch(base + "/collections", session.api)
    _ = await (first, second)
  }
  private func loadProfile() async {
    do {
      let source = try await session.api.record(
        Routes.query(base, [("locale", session.member?.locale)]))
      let value = try CreatorProfile.read(source, fallback: original)
      guard !Task.isCancelled else { return }
      if loaded == nil
        && (initialSection == "Über" || (initialSection == "Angebote" && value.hasOffers))
      {
        section = initialSection
      }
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
        }.frame(maxWidth: .infinity).aspectRatio(2.22, contentMode: .fit).clipped().padding(
          .bottom, 45)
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
        Text(creator.name).font(.title.bold()).tracking(-0.6).fixedSize(
          horizontal: false, vertical: true)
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
        if !profile.networks.isEmpty {
          ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 15) {
              Records(profile.networks) { row in
                if let url = row.mediaURL {
                  Link(destination: url) {
                    Label(
                      row.text("network", "platform").capitalized, systemImage: "arrow.up.right")
                  }.font(.footnote.weight(.medium)).frame(minHeight: 32)
                }
              }
            }
          }
        }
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
          ComposeView(handle: creator.handle)
        } label: {
          Label("Nachricht", systemImage: "paperplane")
        }
      }
      if data["forum_enabled"].bool {
        NavigationLink {
          ForumView(handle: creator.handle, path: ["forum"])
        } label: {
          if compact {
            Label("Forum", systemImage: "bubble.left.and.bubble.right").labelStyle(.iconOnly).frame(
              minWidth: 24, minHeight: 24)
          } else {
            Label("Forum", systemImage: "bubble.left.and.bubble.right")
          }
        }
      }
      if data["chat_enabled"].bool {
        NavigationLink {
          ForumView(handle: creator.handle, path: ["chat"])
        } label: {
          if compact {
            Label("Chat", systemImage: "message").labelStyle(.iconOnly).frame(
              minWidth: 24, minHeight: 24)
          } else {
            Label("Chat", systemImage: "message")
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

struct ProfileOffers: View {
  let profile: CreatorProfile
  var body: some View {
    let data = profile.page
    let publisher = data["creator"]
    ForEach(profile.offers, id: \.self) { kind in
      Text(kind.title).font(.title3.bold()).padding(.horizontal, 16)
      Records(data[kind.rawValue].array) { item in
        NavigationLink {
          List { OfferSection(creator: publisher, kind: kind.payment, item: item) }
            .navigationTitle(item.name.nonempty ?? kind.title).navigationBarTitleDisplayMode(
              .inline)
        } label: {
          OfferPreview(item: item, kind: kind, accent: profile.accent)
        }.buttonStyle(.plain)
      }
    }
    if data["tips_enabled"].bool {
      CheckoutLink(
        creatorID: publisher.id, kind: "tip", item: Record(["title": "Trinkgeld"]),
        price: Record(["currency": publisher["default_currency"].string])
      )
      .padding(16).frame(maxWidth: .infinity, alignment: .leading)
    }
  }
}

private struct OfferPreview: View {
  let item: Record
  let kind: OfferKind
  let accent: Color
  private var price: Record? {
    item["prices"].array.first(where: { $0["billing_interval"].string == "month" })
      ?? item["prices"].array.first
  }
  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      if let cover = try? item["cover"].decode(Photo.self) {
        ContentPhoto(photo: cover)
      } else if kind == .tiers {
        LinearGradient(colors: [accent, .indigo], startPoint: .leading, endPoint: .trailing).frame(
          height: 5)
      }
      VStack(alignment: .leading, spacing: 10) {
        HStack {
          Text(item.name.nonempty ?? kind.title).font(.title3.bold())
          Spacer()
          Image(systemName: "chevron.right").font(.footnote.bold()).foregroundStyle(.tertiary)
        }
        if let date = item["starts_at"].date.nonempty {
          Label(date, systemImage: "calendar").font(.subheadline)
        }
        if let text = item["description"].string.nonempty {
          Text(text).font(.subheadline).foregroundStyle(.secondary).lineLimit(4)
        }
        ForEach(Array(item["benefits"].array.prefix(3).enumerated()), id: \.offset) { _, value in
          Label(value.string, systemImage: "checkmark.circle.fill").font(.subheadline)
            .foregroundStyle(Color.primary, Color.ovateo)
        }
        if item["owned"].bool {
          Label("In deiner Bibliothek", systemImage: "checkmark.seal.fill").foregroundStyle(
            Color.ovateo)
        } else if item["sold_out"].bool {
          Text("Ausverkauft").foregroundStyle(.secondary)
        } else if let price, !price.priceLabel.isEmpty {
          Text(price.priceLabel).font(.headline).foregroundStyle(Color.ovateo)
        }
      }.padding(17)
      Divider()
    }.multilineTextAlignment(.leading)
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
    Records(profile.sections) { section in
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
