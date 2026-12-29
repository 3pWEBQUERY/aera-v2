import SwiftUI

struct WebsiteContext {
  let site: Record
  let targets: [Record]
  var profile: CreatorProfile?
  var episodes: [Record] = []
  var books: [Record] = []
  var preview = false
  var openOffer: ((OfferRoute) -> Void)?
  var style: Record { site["style"] }
  var radius: CGFloat { style.points("r", 14) }
  var background: Color { StudioColors.color(style["bg"].string, fallback: .white) }
  var ink: Color { StudioColors.color(style["ink"].string, fallback: .primary) }
  var accent: Color { StudioColors.color(style["color"].string) }
  var scheme: ColorScheme { StudioColors.luminance(style["bg"].string) < 0.18 ? .dark : .light }
  func type(_ points: CGFloat, title: Bool = false) -> Font {
    let key = (title ? nil : style["bodyFont"].string.nonempty) ?? style["font"].string
    let size = points * style.points(title ? "scale" : "size", 100) / 100
    return CreatorTypeface.font(key == "news" ? "newsreader" : key, title: title, points: size)
  }
  static func photo(_ id: String, _ block: Record = Record()) -> Photo? {
    guard UUID(uuidString: id) != nil else { return nil }
    let crop = Photo.Crop(
      x: Double(block.points("focalX", 50)), y: Double(block.points("focal", 50)),
      zoom: Double(block.points("imageZoom", 100)))
    return Photo(
      crop: crop, url: "/v1/images/" + id + "/display", alt: block["alt"].string.nonempty)
  }
}

struct WebsiteLive: View {
  let profile: CreatorProfile
  let slug: String
  let source: URL?
  let episodes: [Record]
  let openOffer: (OfferRoute) -> Void
  let showProfile: () -> Void
  @State private var books = MemberResource()
  @Environment(Session.self) private var session
  @Environment(\.openURL) private var openURL
  private var website: Record { profile.page["website"] }
  private var site: Record { website["site"] }
  private var key: String? {
    if (slug.isEmpty || slug == "beitraege") && WebsiteArchiveFilter.hasFilters(source) {
      return "hub:posts"
    }
    return WebsiteSchema.resolve(website, slug)
  }
  private var context: WebsiteContext {
    WebsiteContext(
      site: site, targets: website["targets"].array, profile: profile, episodes: episodes,
      books: books.rows, openOffer: openOffer)
  }
  var body: some View {
    Group {
      if let key, key.hasPrefix("page:") {
        WebsiteCanvas(
          context: context, pageID: String(key.dropFirst(5)), fragment: source?.fragment,
          navigate: go, showProfile: showProfile)
      } else if let key, key.hasPrefix("hub:") {
        hub(key)
      } else {
        ContentUnavailableView {
          Label("Seite nicht verfügbar", systemImage: "macwindow")
        } actions: {
          Button("Profil öffnen", action: showProfile)
        }
      }
    }.task(id: profile.creator.handle) {
      if site.exists {
        await books.fetch("/fm/index?handle=" + profile.creator.handle.segment, session.api)
      }
    }
  }
  private func go(_ key: String) {
    if key == "profile" {
      showProfile()
      return
    }
    if key.hasPrefix("url:") {
      if let url = MacTextFormat.address(String(key.dropFirst(4))) { openURL(url) }
      return
    }
    if key.hasPrefix("book:"), let book = books.rows.first(where: { "book:" + $0.id == key }) {
      session.open(profile.creator.site + "/vereinsheft/" + book["slug"].string.segment, book.name)
      return
    }
    if let target = (WebsiteSchema.local(site) + website["targets"].array).first(where: {
      $0.siteKey == key
    }) {
      let path = target["path"].string
      guard path.hasPrefix("/"), !path.hasPrefix("//") else { return }
      if key.hasPrefix("tier:"),
        profile.page["tiers"].array.contains(where: { "tier:" + $0.id == key })
      {
        openOffer(OfferRoute(kind: .tiers, id: String(key.dropFirst(5))))
        return
      }
      session.open((key == "hub:message" ? "" : profile.creator.site) + path, target.name)
    }
  }
  @ViewBuilder private func hub(_ key: String) -> some View {
    let data = website["targets"].array.first { $0.siteKey == key }
    let name = data?.name ?? "Beiträge"
    ScrollView {
      VStack(alignment: .leading, spacing: 22) {
        HStack(spacing: 12) {
          Button {
            session.open(profile.creator.site, profile.creator.name)
          } label: {
            HStack {
              Avatar(creator: profile.creator, size: 40)
              Text(profile.creator.name).font(.headline)
            }
          }.buttonStyle(.plain)
          Spacer()
          Button("Profil", systemImage: "person.crop.circle", action: showProfile)
        }
        Text(name).font(.largeTitle.bold()).accessibilityAddTraits(.isHeader)
        if key == "hub:posts" {
          PublishedPosts(
            profile: profile, display: archiveDisplay, archive: true, url: source)
          ArticleGiftSpotlight(profile: profile)
        } else {
          let kind = String(key.dropFirst(4))
          WebsiteOffers(profile: profile, area: kind, options: site["hubs"][kind], open: openOffer)
        }
      }.padding(24).frame(maxWidth: .infinity, alignment: .leading)
    }.tint(profile.accent)
  }
  private var archiveDisplay: PostAppearance {
    var display = PostAppearance(profile.page["theme"]["post_display"])
    if let value = site["article"]["list"].string.nonempty {
      display.view = value
    }
    if site["article"]["cols"].exists { display.columns = site["article"]["cols"].number }
    display.showSearch = true
    display.showCollections = true
    return display
  }
}

struct WebsiteCanvas: View {
  let context: WebsiteContext
  let pageID: String
  var fragment: String?
  let navigate: (String) -> Void
  var showProfile: (() -> Void)?
  var edit: ((String) -> Void)?
  var selection: String?
  private var site: Record { context.site }
  private var page: Record { site["pages"].array.first { $0.id == pageID } ?? Record() }
  private var blocks: [Record] { page["blocks"].array.filter { $0["visible"].bool } }
  private var nav: [Record] { site["nav"].array.filter { !$0["hidden"].bool } }
  private var sticky: Bool { site["sticky"].bool }
  private func jump(_ key: String, _ scroll: ScrollViewProxy) {
    if key == "page:" + pageID {
      withAnimation { scroll.scrollTo("site-top", anchor: .top) }
    } else if key.hasPrefix("anchor:" + pageID + ":"), let id = key.split(separator: ":").last {
      withAnimation { scroll.scrollTo(String(id), anchor: .top) }
    } else {
      navigate(key)
    }
  }
  var body: some View {
    GeometryReader { proxy in
      let width = max(1, proxy.size.width)
      let inset = width * context.style.points("inset", 4) / 100
      ScrollViewReader { scroll in
        VStack(spacing: 0) {
          if sticky {
            header(width, scroll).padding(.horizontal, inset)
            Divider()
          }
          ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
              Color.clear.frame(height: 1).id("site-top")
              if !sticky { header(width, scroll).padding(.horizontal, inset) }
              ForEach(blocks, id: \.id) { block in
                WebsiteSection(
                  block: block, context: context, width: width, inset: inset,
                  navigate: { jump($0, scroll) }
                )
                .overlay {
                  if selection == block.id {
                    RoundedRectangle(cornerRadius: 8).strokeBorder(Color.ovateo, lineWidth: 2)
                      .allowsHitTesting(false)
                  }
                }
                .overlay(alignment: .topTrailing) {
                  if let edit {
                    Button("Bearbeiten", systemImage: "pencil") { edit(block.id) }
                      .labelStyle(.iconOnly).buttonStyle(.bordered).background(
                        .regularMaterial, in: Circle()
                      ).padding(6)
                  }
                }.id(block.id)
              }
              if blocks.isEmpty && edit != nil {
                ContentUnavailableView(
                  "Abschnitt hinzufügen", systemImage: "plus.rectangle.on.rectangle")
              }
              if pageID == "home", let profile = context.profile {
                WebsiteExtras(
                  context: context, profile: profile, width: max(1, width - inset * 2),
                  navigate: { jump($0, scroll) }
                ).padding(.horizontal, inset)
              }
              footer(scroll).padding(.horizontal, inset).background(
                StudioColors.color(site["footerBackground"].string, fallback: context.background))
            }
          }
        }
        .task(id: pageID + "#" + (fragment ?? "")) {
          await Task.yield()
          if let fragment,
            let item = WebsiteSchema.local(site).first(where: {
              $0["path"].string == "/" + page["slug"].string + "#" + fragment
            })
          {
            jump(item.siteKey, scroll)
          } else {
            scroll.scrollTo("site-top", anchor: .top)
          }
        }
      }
    }.font(context.type(15)).foregroundStyle(context.ink).tint(context.accent).background(
      context.background
    )
    .environment(\.colorScheme, context.scheme)
  }

  private func header(_ width: CGFloat, _ scroll: ScrollViewProxy) -> some View {
    let compact = site["menuStyle"].string == "compact"
    let centered = site["menuStyle"].string == "center"
    return VStack(spacing: 14) {
      HStack(spacing: 18) {
        if centered { Spacer(minLength: 0) }
        Button {
          jump("page:home", scroll)
        } label: {
          HStack(spacing: 10) {
            if !site["logo"].string.isEmpty {
              BrandImage(id: site["logo"].string, tint: site["logoColor"].string).frame(
                maxWidth: 104, maxHeight: 38)
            }
            Text(site["brand"].string).font(context.type(compact ? 16 : 20, title: true)).lineLimit(
              2)
          }
        }.buttonStyle(.plain)
        Spacer(minLength: 4)
        if !centered && !nav.isEmpty {
          if width < 620 || compact || site["menuDirection"].string == "vertical" {
            Menu {
              ForEach(nav, id: \.id) { row in
                Button(row.name) { jump(row["target"].string, scroll) }
              }
            } label: {
              Label("Menü", systemImage: "line.3.horizontal")
            }.fixedSize()
          } else {
            links(nav, scroll).frame(maxWidth: width * 0.54)
          }
        }
        if let showProfile {
          Button("Profil", systemImage: "person.crop.circle", action: showProfile).fixedSize()
            .controlSize(.large)
        }
      }
      if centered && !nav.isEmpty {
        if site["menuDirection"].string == "vertical" {
          ForEach(nav, id: \.id) { row in
            Button(row.name) { jump(row["target"].string, scroll) }.buttonStyle(.plain)
          }
        } else {
          links(nav, scroll)
        }
      }
    }.padding(.vertical, compact ? 10 : 18)
  }
  private func links(_ rows: [Record], _ scroll: ScrollViewProxy) -> some View {
    ScrollView(.horizontal, showsIndicators: false) {
      HStack(spacing: 20) {
        ForEach(rows, id: \.id) { row in
          let active = row["target"].string == "page:" + pageID
          Button {
            jump(row["target"].string, scroll)
          } label: {
            Text(row.name).fontWeight(active ? .bold : .medium).padding(.vertical, 6)
              .overlay(alignment: .bottom) {
                if active { Capsule().fill(context.accent).frame(height: 2) }
              }
          }.buttonStyle(.plain)
        }
      }
    }.scrollBounceBehavior(.basedOnSize)
  }
  private func footer(_ scroll: ScrollViewProxy) -> some View {
    let rows = site["foot"].array.filter { !$0["hidden"].bool }
    let align = site["footerAlign"].string
    return VStack(
      alignment: align == "center" ? .center : align == "right" ? .trailing : .leading, spacing: 12
    ) {
      if site.flag("footerDivider") { Divider().padding(.bottom, 12) }
      if let title = site["footerTitle"].string.nonempty {
        Text(title).font(context.type(site.points("footerTitleSize", 24), title: true))
          .foregroundStyle(
            StudioColors.color(site["footerTitleColor"].string, fallback: context.ink))
      }
      if !rows.isEmpty { links(rows, scroll) }
      if let text = site["footerText"].string.nonempty {
        Text(text).font(context.type(site.points("footerTextSize", 14)))
      }
    }.foregroundStyle(StudioColors.color(site["footerColor"].string, fallback: context.ink))
      .frame(
        maxWidth: .infinity,
        alignment: align == "center" ? .center : align == "right" ? .trailing : .leading
      )
      .padding(.vertical, site.points("footerPad", 26))
  }
}

struct WebsiteOffers: View {
  let profile: CreatorProfile
  let area: String
  let options: Record
  let open: (OfferRoute) -> Void
  var previewTargets: [Record]?
  var body: some View {
    let creator = profile.page["creator"]
    let selection = WebsiteOfferSelection(
      page: profile.page, area: area, options: options, previewTargets: previewTargets)
    ForEach(selection.sections) { group in
      let items = selection.entries[group] ?? []
      if !items.isEmpty {
        if options["view"].string.isEmpty || options["view"].string == "slider" {
          OfferCarousel(
            group: group, entries: items, creator: creator, accent: profile.accent, open: open,
            options: options, readOnly: previewTargets != nil)
        } else {
          let columns = options["view"].string == "grid" ? options["cols"].raw as? Int ?? 3 : 1
          let grid = Array(
            repeating: GridItem(.flexible(), spacing: 14, alignment: .top),
            count: max(1, min(4, columns)))
          ViewThatFits(in: .horizontal) {
            LazyVGrid(columns: grid, spacing: 14) { cards(items) }
              .frame(minWidth: CGFloat(grid.count) * 248)
            VStack(spacing: 14) { cards(items) }
          }
        }
      }
    }
    if selection.showTip {
      WebsiteTipChoices(creator: creator).disabled(previewTargets != nil)
    }
    if previewTargets != nil && selection.sections.isEmpty && !selection.showTip {
      Text("Keine sichtbaren Angebote für diese Auswahl.").foregroundStyle(.secondary)
    }
  }
  private func cards(_ entries: [OfferEntry]) -> some View {
    ForEach(entries) { entry in
      OfferCard(
        item: entry.item, creator: profile.page["creator"], kind: entry.kind,
        accent: profile.accent, open: open, reserveStatus: true).disabled(previewTargets != nil)
    }
  }
}
