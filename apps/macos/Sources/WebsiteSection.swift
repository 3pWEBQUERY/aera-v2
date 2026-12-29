import SwiftUI

struct WebsiteSection: View {
  let block: Record
  let context: WebsiteContext
  let width: CGFloat
  let inset: CGFloat
  let navigate: (String) -> Void
  private var mode: String { block["arrange"].string }
  private var kind: String { block.siteKind }
  private var channelPosition: String { WebsiteSchema.channelPosition(site: context.site, block: block) }
  private var isHero: Bool { kind == "hero" }
  private var pad: CGFloat {
    block["pad"].exists ? block.points("pad", 24) : context.style.points("gap", 24)
  }
  private var image: Photo? { WebsiteContext.photo(block["img"].string, block) }
  private var overlaid: Bool {
    isHero && image != nil && ["full", "cinema", "poster"].contains(mode)
  }
  private var tone: String { block["tone"].string }
  private var bg: Color {
    switch tone {
    case "flip": return context.ink
    case "soft": return context.ink.opacity(0.055)
    case "accent": return context.accent
    case "custom":
      return StudioColors.color(block["background"].string, fallback: context.background)
    default: return context.background
    }
  }
  private var ink: Color {
    if overlaid { return .white }
    switch tone {
    case "flip": return context.background
    case "accent": return StudioColors.color(StudioColors.foreground(context.style["color"].string))
    case "custom": return StudioColors.color(block["foreground"].string, fallback: context.ink)
    default: return context.ink
    }
  }
  private var align: String {
    if let value = block["align"].string.nonempty, value != "auto" { return value }
    return ["circle", "profile", "poster", "inset", "plain", "top", "wall"].contains(mode)
      ? "center" : "left"
  }
  private var alignment: Alignment {
    align == "center" ? .center : align == "right" ? .trailing : .leading
  }
  private var flow: HorizontalAlignment {
    align == "center" ? .center : align == "right" ? .trailing : .leading
  }
  private var heading: CGFloat {
    let standard = isHero ? max(29, min(72, Int(width / 14))) : kind == "quote" ? 32 : 25
    return min(width / 6, block.points("titleSize", standard))
  }
  private var available: CGFloat { max(1, width - inset * 2) }
  private var targets: [Record] { WebsiteSchema.entries(block, context.targets) }
  private var action: Record? { context.targets.first { $0.siteKey == WebsiteSchema.hub(kind) } }
  private var hasTitleAction: Bool {
    WebsiteSchema.feeds[kind] != nil && kind != "post" && action != nil
  }
  var body: some View {
    VStack(alignment: flow, spacing: 16) {
      if isHero || kind == "bio" {
        introduction
      } else {
        if !block.name.isEmpty || hasTitleAction {
          HStack(alignment: .firstTextBaseline) {
            if block["buttonPosition"].string == "title" { buttons }
            title
            if hasTitleAction && !["left", "right"].contains(block["linkPosition"].string) {
              Spacer(minLength: 8)
              more
            }
          }
        }
        if !block["text"].string.isEmpty { paragraph }
        content
        if block["buttonPosition"].string != "title" { buttons }
        if hasTitleAction && ["left", "right"].contains(block["linkPosition"].string) {
          more.frame(
            maxWidth: .infinity,
            alignment: block["linkPosition"].string == "left" ? .leading : .trailing)
        }
      }
    }.frame(maxWidth: .infinity, alignment: alignment)
      .multilineTextAlignment(align == "center" ? .center : align == "right" ? .trailing : .leading)
      .padding(.horizontal, inset).padding(.vertical, pad)
      .foregroundStyle(ink).background(bg)
      .overlay(alignment: .bottom) {
        if block.flag("sectionDivider", context.style["sectionDivider"].bool) {
          Divider().padding(.horizontal, inset)
        }
      }
  }
  private var more: some View {
    Button {
      if let action { navigate(action.siteKey) }
    } label: {
      Label("Alle anzeigen", systemImage: "arrow.up.right").font(.callout.weight(.semibold))
    }.buttonStyle(.plain).fixedSize()
  }
  @ViewBuilder private var introduction: some View {
    let side = block["side"].string
    let split =
      available >= 500
      && (isHero
        ? ["right", "left", "record", "portrait", "split", "letter"].contains(mode) : true)
    if overlaid {
      copy.frame(
        minHeight: mode == "cinema" ? 300 : 380, alignment: mode == "poster" ? .bottom : .center
      )
      .padding(max(24, inset)).frame(maxWidth: .infinity, alignment: alignment)
      .background {
        Picture(photo: image)
        Color.black.opacity(block.points("overlay", 43) / 100)
        LinearGradient(colors: [.clear, .black.opacity(0.24)], startPoint: .top, endPoint: .bottom)
      }.clipShape(.rect(cornerRadius: context.radius))
    } else if split && image != nil {
      let left =
        side == "left" || (side != "right" && ["left", "record", "portrait"].contains(mode))
      HStack(spacing: min(52, available * 0.055)) {
        if left { heroArt.frame(width: available * 0.44) }
        copy
        if !left { heroArt.frame(width: available * 0.44) }
      }
    } else {
      VStack(alignment: flow, spacing: 20) {
        if image != nil && mode != "plain" { heroArt }
        copy
      }
    }
  }
  private var heroArt: some View {
    let round = ["record", "circle", "profile"].contains(mode)
    let height: CGFloat =
      round
      ? min(available * 0.42, mode == "record" ? 320 : 148)
      : mode == "portrait"
        ? min(470, available * 0.62)
        : mode == "banner" ? min(280, available * 0.27) : min(390, available * 0.51)
    return Picture(photo: image).frame(height: max(96, height))
      .frame(maxWidth: round ? height : mode == "inset" ? available * 0.76 : .infinity)
      .clipShape(.rect(cornerRadius: round ? height / 2 : context.radius))
  }
  private var copy: some View {
    VStack(alignment: flow, spacing: 14) {
      if let avatar = WebsiteContext.photo(block["avatar"].string) {
        Picture(photo: avatar).frame(width: 62, height: 62).clipShape(Circle()).overlay(
          Circle().stroke(.white.opacity(0.75), lineWidth: 2))
      }
      if let kicker = block["kicker"].string.nonempty {
        Text(kicker.uppercased()).tracking(1.6).font(.caption.bold())
      }
      title
      contact("title")
      if channelPosition == "title" { channels }
      if !block["text"].string.isEmpty { paragraph }
      contact("text")
      if channelPosition == "text" { channels }
      buttons
      contact("actions")
      if channelPosition == "actions" { channels }
    }.frame(maxWidth: .infinity, alignment: alignment)
  }
  @ViewBuilder private func contact(_ slot: String) -> some View {
    if let profile = context.profile, WebsiteSchema.contactPosition(site: context.site, block: block) == slot {
      WebsiteContact(profile: profile, block: block, preview: context.preview, automatic: alignment)
    }
  }
  @ViewBuilder private var title: some View {
    if !block.name.isEmpty {
      Text(block.name).font(context.type(heading, title: true)).foregroundStyle(
        StudioColors.color(block["titleColor"].string, fallback: ink)
      )
      .fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
    }
  }
  private var paragraph: some View {
    let quote = kind == "quote"
    return Text(quote ? "«" + block["text"].string + "»" : block["text"].string)
      .font(context.type(quote ? 26 : isHero ? 17 : 16, title: quote)).italic(quote).lineSpacing(5)
      .textSelection(.enabled).fixedSize(horizontal: false, vertical: true).frame(
        maxWidth: 740, alignment: alignment)
  }
  @ViewBuilder private var channels: some View {
    if isHero {
      let items = (context.profile?.networks ?? []).filter {
        !block["hiddenNetworks"].strings.contains($0.network)
      }
      let mode = block["channelDisplay"].string
      let alignment = block["channelAlign"].string
      if !items.isEmpty {
        let layout =
          alignment == "left"
          ? Alignment.leading
          : alignment == "right" ? .trailing : alignment == "center" ? .center : self.alignment
        ViewThatFits(in: .horizontal) {
          channelLinks(items, mode)
          ScrollView(.horizontal, showsIndicators: false) { channelLinks(items, mode) }
        }.frame(maxWidth: .infinity, alignment: layout)
      }
    }
  }
  private func channelLinks(_ items: [CreatorChannel], _ mode: String) -> some View {
    HStack(spacing: 13) {
      ForEach(items) { item in
        Button {
          navigate("url:" + item.url.absoluteString)
        } label: {
          HStack(spacing: 5) {
            if mode != "names" {
              CreatorChannels(channels: []).logo(item.network).frame(
                width: block.points("channelSize", 22), height: block.points("channelSize", 22))
            }
            if ["both", "names"].contains(mode) { Text(item.label) }
          }
        }.buttonStyle(.plain).accessibilityLabel(item.label).help(item.label)
      }
    }.fixedSize()
  }
  @ViewBuilder private var buttons: some View {
    if !block["button"].string.isEmpty || !block["second"].string.isEmpty {
      ViewThatFits(in: .horizontal) {
        HStack(spacing: 10) {
          cta("button", "target")
          cta("second", "secondTarget")
        }.fixedSize()
        VStack(alignment: flow, spacing: 10) {
          cta("button", "target")
          cta("second", "secondTarget")
        }
      }.frame(
        maxWidth: .infinity,
        alignment: block["buttonPosition"].string == "right"
          ? .trailing : block["buttonPosition"].string == "left" ? .leading : alignment)
    }
  }
  @ViewBuilder private func cta(_ label: String, _ field: String) -> some View {
    if let title = block[label].string.nonempty, let key = block[field].string.nonempty {
      let style = context.style["buttons"].string
      let outline = label == "second" || style == "outline"
      let plain = style == "text"
      let fill = tone == "accent" ? ink : context.accent
      let shape = RoundedRectangle(cornerRadius: style == "pill" ? 60 : min(18, context.radius))
      Button {
        navigate(key)
      } label: {
        HStack {
          Text(title)
          Image(systemName: "arrow.right")
        }.fontWeight(.semibold)
          .padding(.vertical, 11).padding(.horizontal, plain ? 0 : 19)
          .foregroundStyle(
            plain || outline
              ? ink : StudioColors.color(StudioColors.foreground(StudioColors.hex(fill)))
          )
          .background(plain || outline ? Color.clear : fill, in: shape)
          .overlay { if outline && !plain { shape.stroke(ink.opacity(0.48)) } }
      }.buttonStyle(.plain)
    }
  }
  @ViewBuilder private var content: some View {
    switch kind {
    case "faq", "events":
      ForEach(Array(block["entries"].array.enumerated()), id: \.offset) { _, entry in
        if kind == "faq" {
          DisclosureGroup {
            Text(entry["body"].string).frame(maxWidth: .infinity, alignment: .leading).padding(
              .top, 8
            ).textSelection(.enabled)
          } label: {
            Text(entry["heading"].string).fontWeight(.semibold)
          }
        } else {
          HStack(spacing: 18) {
            Label(ProfileDate.label(entry["body"].string), systemImage: "calendar")
              .monospacedDigit()
            Text(entry["heading"].string).fontWeight(.semibold)
          }
        }
        Divider()
      }
    case "series":
      let gallery = block["gallery"].strings.enumerated().map {
        Record(["key": "gallery:\($0.offset)", "img": $0.element])
      }
      WebsiteCards(
        rows: gallery, block: block, context: context, width: available, navigate: navigate)
    case "links":
      ForEach(block.items.filter { !$0["hidden"].bool }, id: \.id) { item in
        Button {
          navigate(item["target"].string)
        } label: {
          HStack {
            Text(item.name).fontWeight(.semibold)
            Spacer()
            Image(systemName: "arrow.up.right")
          }
          .padding(16).background(ink.opacity(0.07), in: .rect(cornerRadius: context.radius))
        }.buttonStyle(.plain)
      }
    case "club":
      if let profile = context.profile {
        WebsiteOffers(
          profile: profile, area: "club", options: block, open: context.openOffer ?? { _ in },
          previewTargets: context.preview ? context.targets : nil)
      } else if !targets.isEmpty {
        WebsiteCards(
          rows: targets, block: block, context: context, width: available, navigate: navigate)
      }
    case "wishlist":
      if let profile = context.profile, !context.preview {
        NavigationLink {
          PublicWishes(creator: profile.page["creator"], list: profile.page["wishlist"])
        } label: {
          Label("Wünsche ansehen", systemImage: "gift")
        }
      } else {
        Button("Wünsche ansehen", systemImage: "gift") { navigate("wishlist") }
      }
    case "football":
      let books = context.books.filter {
        !block["bookId"].exists || $0.id == block["bookId"].string
      }
      ForEach(books, id: \.id) { book in
        Button {
          navigate("book:" + book.id)
        } label: {
          HStack(spacing: 18) {
            if block["bookStyle"].string != "compact" {
              Picture(photo: WebsiteContext.photo(book["cover"].string), icon: "book.closed").frame(
                width: 90, height: 116
              ).clipShape(.rect(cornerRadius: 8))
            }
            VStack(alignment: .leading, spacing: 6) {
              Text(book.name).font(.headline)
              Text(book["description"].string).lineLimit(3)
            }
            Spacer()
            Text(block["bookButton"].string.nonempty ?? "Öffnen").fontWeight(.semibold)
            Image(systemName: "chevron.right")
          }.padding().background(ink.opacity(0.06), in: .rect(cornerRadius: context.radius))
        }.buttonStyle(.plain)
      }
    default:
      if !targets.isEmpty {
        WebsiteCards(
          rows: targets, block: block, context: context, width: available, navigate: navigate)
      }
    }
  }
}

struct WebsiteCards: View {
  let rows: [Record]
  let block: Record
  let context: WebsiteContext
  let width: CGFloat
  let navigate: (String) -> Void
  @State private var enlarged: String?
  private var view: String { block["view"].string }
  private var list: Bool { view == "list" || block["postStyle"].string == "classic" }
  private var columns: Int {
    if list || view == "card" { return 1 }
    return max(1, min(Int(width / 192), rows.count, block["cols"].raw as? Int ?? 3))
  }
  private var isGallery: Bool { block.siteKind == "series" }
  var body: some View {
    VStack(spacing: 12) {
      if view == "slider" {
        WebsiteSlider(rows: rows, block: block, paused: enlarged != nil, card: card)
      } else {
        LazyVGrid(
          columns: Array(
            repeating: GridItem(.flexible(), spacing: 14, alignment: .top), count: columns),
          spacing: 16
        ) {
          ForEach(rows, id: \.siteKey) { row in card(row) }
        }
      }
    }
    .sheet(isPresented: Binding(get: { enlarged != nil }, set: { if !$0 { enlarged = nil } })) {
      VStack {
        if let id = enlarged, let photo = WebsiteContext.photo(id) {
          ContentPhoto(photo: photo).frame(maxWidth: 800, maxHeight: 580)
        }
        Button("Schliessen") { enlarged = nil }.keyboardShortcut(.cancelAction)
      }.padding().frame(width: 700, height: 530)
    }
  }
  private func card(_ row: Record) -> some View {
    let border = block.flag("cardBorder", context.style["cardBorder"].bool)
    let shape = RoundedRectangle(cornerRadius: context.radius)
    let fill = block.flag("cardBackground", false)
    return Button {
      if isGallery { enlarged = row["img"].string } else { navigate(row.siteKey) }
    } label: {
      Group {
        if list && !isGallery {
          HStack(spacing: 16) {
            art(row).frame(maxWidth: width * 0.26)
            summary(row)
          }
        } else {
          VStack(alignment: .leading, spacing: 11) {
            art(row)
            if !isGallery { summary(row) }
          }
        }
      }.frame(maxWidth: .infinity, alignment: .leading).padding(border || fill ? 12 : 0)
        .background(.primary.opacity(fill ? 0.05 : 0), in: shape).overlay {
          if border { shape.stroke(.primary.opacity(0.15)) }
        }
        .contentShape(Rectangle())
    }.buttonStyle(.plain).multilineTextAlignment(.leading).accessibilityLabel(
      isGallery ? "Bild vergrössern" : row.name)
  }
  @ViewBuilder private func art(_ row: Record) -> some View {
    if block.flag("showImage")
      && (row["img"].exists || row["locked"].bool
        || ["shop", "club", "courses"].contains(block.siteKind))
    {
      let type = block["ratio"].string
      let ratio: CGFloat = type == "square" ? 1 : type == "portrait" ? 0.78 : 1.65
      Color.clear.aspectRatio(ratio, contentMode: .fit).overlay {
        if row["locked"].bool {
          ProfilePostArt(post: nil, type: "text", accessible: false, accent: context.accent).overlay
          { Image(systemName: "lock.fill").padding(10).background(.regularMaterial, in: Circle()) }
        } else if let photo = WebsiteContext.photo(row["img"].string) {
          Picture(photo: photo)
        } else {
          OfferArtwork(photo: nil, membership: block.siteKind == "club")
        }
      }.clipShape(.rect(cornerRadius: block.points("imageRadius", Int(context.radius))))
    }
  }
  private func summary(_ row: Record) -> some View {
    VStack(alignment: .leading, spacing: 7) {
      Text(row.name).font(context.type(block.points("postTitleSize", 18), title: true)).fixedSize(
        horizontal: false, vertical: true)
      if block.flag("meta") {
        let date =
          block["dateStyle"].string == "numeric"
          ? row.text("desc", "dateLabel") : row.text("dateLabel", "desc")
        if !date.isEmpty { Text(date).font(.callout).opacity(0.72).lineLimit(2) }
        if !row["locked"].bool && block.flag("showExcerpt"),
          let text = row["excerpt"].string.nonempty
        {
          Text(text).lineLimit(block["excerptLines"].raw as? Int ?? 3)
        }
        HStack {
          if row["locked"].bool { Label("Geschützt", systemImage: "lock.fill") }
          if block.flag("showLikes") && row["likes"].exists {
            Label(String(row["likes"].number), systemImage: "heart")
          }
          if block.flag("showComments") && row["comments"].exists {
            Label(String(row["comments"].number), systemImage: "bubble.left")
          }
        }.font(.caption).opacity(0.72)
      }
    }.frame(maxWidth: .infinity, alignment: .leading)
  }
}

extension Record {
  fileprivate var slideID: String { siteKey.nonempty ?? id }
}

struct WebsiteSlider<Content: View>: View {
  let rows: [Record]
  let block: Record
  var paused = false
  let card: (Record) -> Content
  @State private var viewport: CGFloat = 360
  private var columns: Int {
    let capacity = max(1, Int((viewport + 14) / 206))
    return max(1, min(capacity, rows.count, block["cols"].raw as? Int ?? 3))
  }
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @State private var leading: String?
  @State private var hover = false
  private var index: Int {
    min(max(0, rows.count - columns), rows.firstIndex { $0.slideID == leading } ?? 0)
  }
  var body: some View {
    VStack(spacing: 12) {
      if block["sliderNav"].string == "title" { pager }
      ScrollView(.horizontal, showsIndicators: false) {
        HStack(alignment: .top, spacing: 14) {
          ForEach(rows, id: \.slideID) { row in
            card(row).containerRelativeFrame(.horizontal, count: columns, span: 1, spacing: 14)
              .id(row.slideID)
          }
        }.scrollTargetLayout()
      }.scrollTargetBehavior(.viewAligned).scrollPosition(id: $leading, anchor: .leading)
      if block["sliderNav"].string != "title" { pager }
    }.onHover { hover = $0 }
      .task(
        id: "\(block["autoplaySeconds"].number)-\(reduceMotion)-\(paused)-\(columns)-\(rows.count)"
      ) {
        let seconds = block["autoplaySeconds"].number
        guard !reduceMotion, seconds >= 2 else { return }
        while !Task.isCancelled {
          do { try await Task.sleep(for: .seconds(seconds)) } catch { return }
          if !hover && !paused && rows.count > columns {
            step(index >= rows.count - columns ? -index : 1)
          }
        }
      }
      .onGeometryChange(for: CGFloat.self) {
        $0.size.width
      } action: { width in
        if width.isFinite && width > 0 { viewport = width }
      }
      .onChange(of: columns) { _, count in
        if let leading, let current = rows.firstIndex(where: { $0.slideID == leading }),
          current > rows.count - count, rows.count >= count
        {
          self.leading = rows[rows.count - count].slideID
        }
      }
  }
  @ViewBuilder private var pager: some View {
    if rows.count > columns {
      let side = block["sliderNav"].string
      HStack(spacing: 12) {
        arrow(-1)
        Text("\(index+1) / \(rows.count-columns+1)").font(.caption.monospacedDigit())
        arrow(1)
      }.frame(
        maxWidth: .infinity,
        alignment: side == "left" ? .leading : side == "center" ? .center : .trailing)
    }
  }
  private func arrow(_ delta: Int) -> some View {
    let size = block.points("sliderSize", 32)
    return Button {
      step(delta)
    } label: {
      Image(systemName: delta < 0 ? "chevron.left" : "chevron.right").frame(
        width: size, height: size
      )
      .background(.primary.opacity(0.08), in: .rect(cornerRadius: block.points("sliderRadius", 16)))
    }.buttonStyle(.plain).accessibilityLabel(delta < 0 ? "Zurück" : "Weiter")
      .disabled(index + delta < 0 || index + delta > rows.count - columns)
  }
  private func step(_ by: Int) {
    let next = index + by
    guard rows.indices.contains(next) else { return }
    withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.26)) { leading = rows[next].slideID }
  }
}
