import SwiftUI

/// The directory is common to the public page and the editor. Only the public page
/// supplies a destination. Editor tiles can never start a real purchase or send a message.
struct LinkPreviewGroup: View {
    let group: LinkPreviewDirectory.Group
    let creator: Record
    let style: LinkPreviewStyle
    let tools, filtered: Bool
    @Binding var saved: Set<String>
    let live: ((LinkPreviewDirectory.Item) -> AnyView)?
    @State private var open = false

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if group.kind == "folder" {
                DisclosureGroup(isExpanded: $open) {
                    stack.padding(.top, 9)
                } label: {
                    Label(group.title, systemImage: "folder").font(style.title())
                    Spacer()
                    Text(String(group.entries.count)).font(.caption.monospacedDigit())
                }
                .linkPreviewTile(style)
                .onChange(of: filtered, initial: true) { _, value in open = value }
            } else {
                if ["offers", "shop", "posts"].contains(group.kind) {
                    HStack {
                        if group.title.isEmpty {
                            Text(LocalizedStringKey(group.kind == "shop" ? "Shop" : group.kind == "posts" ? "Beiträge" : "Angebote"))
                        } else { Text(group.title) }
                        Text(String(group.entries.count)).font(.caption).opacity(0.72)
                    }.font(style.title(18))
                }
                if group.kind == "offers", group.entries.count > (style.desktop ? 2 : 1) {
                    ScrollView(.horizontal) {
                        HStack(alignment: .top, spacing: 12) {
                            ForEach(group.entries) { item in
                                entry(item)
                                    .containerRelativeFrame(.horizontal, count: style.desktop ? 2 : 1, spacing: 12)
                            }
                        }.scrollTargetLayout().padding(.bottom, 8)
                    }.scrollTargetBehavior(.viewAligned)
                } else if style.desktop && group.entries.count > 1 &&
                            (group.kind == "offers" || style.grid && ["shop", "posts"].contains(group.kind)) {
                    LazyVGrid(columns: [GridItem(.flexible(), alignment: .top), GridItem(.flexible(), alignment: .top)],
                              alignment: .leading, spacing: 12) {
                        ForEach(group.entries) { entry($0) }
                    }
                } else { stack }
            }
        }
    }
    private var stack: some View {
        VStack(spacing: 10) { ForEach(group.entries) { entry($0) } }
    }
    private func entry(_ item: LinkPreviewDirectory.Item) -> some View {
        HStack(alignment: .center, spacing: 5) {
            Group {
                if let live { live(item) }
                else { LinkPreviewBlock(item: item, creator: creator, style: style) }
            }.frame(maxWidth: .infinity)
            if tools && item.savable {
                let pinned = saved.contains(item.id)
                Button {
                    if pinned { saved.remove(item.id) } else { saved.insert(item.id) }
                } label: {
                    Image(systemName: pinned ? "bookmark.fill" : "bookmark")
                        .frame(width: 27, height: 34).contentShape(Rectangle())
                        .foregroundStyle(pinned ? style.tint : style.ink)
                }.buttonStyle(.plain)
                    .accessibilityLabel(pinned ? "Aus Merkliste entfernen" : "Merken")
                    .accessibilityValue(item.data.name)
                    .help(pinned ? "Aus Merkliste entfernen" : "Merken")
            }
        }
    }
}

struct LinkPreviewBlock: View {
    let item: LinkPreviewDirectory.Item
    let creator: Record
    let style: LinkPreviewStyle
    private var kind: String { item.kind }
    private var data: Record { item.data }
    private var entries: [Record] { data["items"].array }
    private var photo: Photo? { data.offerPhoto }
    private var note: String { data["note"].string }

    var body: some View {
        switch kind {
        case "text": Text(data["text"].string).multilineTextAlignment(.center).lineSpacing(3)
        case "heading": Text(data.name).font(style.title(19))
        case "link": externalLink
        case "folder": row(title: data.name, note: note, icon: "link")
        case "spotlight": spotlight
        case "quotes":
            VStack(spacing: 9) {
                heading
                LinkPreviewQuotes(entries: entries).linkPreviewTile(style)
            }
        case "compare":
            // Reuse only the local image slider, never LinkContent or a public click handler.
            LinkElement(block: Record(["kind": "compare", "content": data.raw]), page: nil)
        case "pictures": gallery
        case "faq": faq
        case "dates": dates
        case "posts": post
        case "tip", "tiers", "passes", "request_offers", "call_offers", "group_offers", "products", "bundles":
            LinkPreviewProduct(item: item, creator: creator, style: style)
        case "countdown":
            if let deadline = data["at"].string.apiDate { timer(deadline) }
        case "code":
            VStack(spacing: 8) {
                heading
                if !note.isEmpty { Text(note).font(.callout) }
                Label(data["code"].string, systemImage: "doc.on.doc").font(.body.monospaced().weight(.medium))
            }.linkPreviewTile(style)
        case "contact": contact
        case "booking":
            let minutes = data["minutes"].number
            let duration = Duration.seconds((minutes > 0 ? minutes : 30) * 60).formatted(.units(allowed: [.minutes], width: .wide))
            row(title: data.name, note: note.nonempty ?? duration, icon: "calendar")
        case "form": row(title: data.name, note: note, icon: "envelope")
        case "follow":
            let active = creator["following"].bool
            row(title: active ? String(localized: "Gefolgt") : data.name.nonempty ?? String(localized: "Folgen"),
                note: note, icon: active ? "checkmark" : "bell", primary: !active)
        case "embed":
            let host = data["host"].string.nonempty ?? data.mediaURL?.host ?? ""
            let service = LinkImport.networks.first { host.range(of: $0.pattern, options: .regularExpression) != nil }
            row(title: data.name.nonempty ?? service?.name ?? host, note: service?.name ?? host, icon: "play.circle")
        default: EmptyView()
        }
    }
    @ViewBuilder private var heading: some View {
        if !data.name.isEmpty { Text(data.name).font(style.title(17)) }
    }
    private func row(title: String, note: String, icon: String, image: Photo? = nil, primary: Bool = false) -> some View {
        HStack(spacing: 10) {
            if let image {
                Picture(photo: image).frame(width: 43, height: 43).clipShape(RoundedRectangle(cornerRadius: 9))
            } else {
                Image(systemName: icon).font(.title3).frame(width: 32, height: 34)
            }
            VStack(alignment: .leading, spacing: 3) {
                Text(title).font(style.title()).fixedSize(horizontal: false, vertical: true)
                if !note.isEmpty { Text(note).font(.callout).opacity(0.82).lineLimit(4) }
            }.frame(maxWidth: .infinity, alignment: .leading)
            Image(systemName: "chevron.right").font(.caption).opacity(0.68)
        }.linkPreviewTile(style, primary: primary)
    }

    private var externalLink: some View {
        let lock = data["lock"].string
        let host = data["host"].string.nonempty ?? data.mediaURL?.host ?? ""
        let icon = !lock.isEmpty && host.isEmpty ? "lock" : "link"
        let layout = data["layout"].string
        let hint = note.nonempty ?? host.nonempty ?? (lock == "age" ? "18+" : lock == "follow" ?
            String(localized: "Nur für Follower") : String(localized: "Code erforderlich"))
        return Group {
            if layout == "card" || layout == "half" {
                VStack(spacing: 8) {
                    if let photo {
                        Picture(photo: photo).aspectRatio(layout == "half" ? 1.25 : 2, contentMode: .fit)
                            .clipShape(RoundedRectangle(cornerRadius: 9))
                    } else { Image(systemName: icon).font(.title2) }
                    Text(data.name).font(style.title())
                    if !note.isEmpty || !lock.isEmpty { Text(hint).font(.caption).opacity(0.82) }
                }.multilineTextAlignment(.center).linkPreviewTile(style)
            } else { row(title: data.name, note: hint, icon: icon, image: photo) }
        }.modifier(LinkPreviewAttention(mode: data["attention"].string, radius: style.radius))
    }
    private var spotlight: some View {
        VStack(alignment: .leading, spacing: 9) {
            if let photo {
                Picture(photo: photo).aspectRatio(1.85, contentMode: .fit).clipShape(RoundedRectangle(cornerRadius: 12))
            }
            Text(data.name).font(style.title(19))
            if !note.isEmpty { Text(note) }
            HStack {
                if let label = data["label"].string.nonempty { Text(label) } else { Text("Öffnen") }
                Image(systemName: "arrow.up.right")
            }.font(.callout.bold())
        }.frame(maxWidth: .infinity, alignment: .leading).linkPreviewTile(style, primary: true)
    }
    private var post: some View {
        let post = try? data.decode(Post.self)
        let permitted = data["has_access"].bool
        return row(title: data.name, note: "", icon: permitted ? "doc.text" : "lock.fill",
                   image: permitted ? post?.cover : post?.locked?.preview)
    }
    @ViewBuilder private var gallery: some View {
        switch data["layout"].string {
        case "grid":
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 6), count: style.desktop ? 3 : 2), spacing: 6) {
                ForEach(Array(entries.enumerated()), id: \.offset) { _, entry in picture(entry, ratio: 1) }
            }
        case "scroll":
            ScrollView(.horizontal) {
                HStack(spacing: 10) {
                    ForEach(Array(entries.enumerated()), id: \.offset) { _, entry in
                        picture(entry, ratio: 1.15).frame(width: style.desktop ? 272 : 190)
                    }
                }.scrollTargetLayout().padding(.bottom, 8)
            }.scrollTargetBehavior(.viewAligned)
        default:
            VStack(spacing: 10) {
                ForEach(Array(entries.enumerated()), id: \.offset) { _, entry in
                    if let image = entry.offerPhoto {
                        ContentPhoto(photo: image).clipShape(RoundedRectangle(cornerRadius: style.radius))
                    }
                }
            }
        }
    }
    private func picture(_ item: Record, ratio: CGFloat) -> some View {
        Picture(photo: item.offerPhoto).aspectRatio(ratio, contentMode: .fit)
            .clipShape(RoundedRectangle(cornerRadius: style.radius)).accessibilityLabel(item["alt"].string)
    }
    private var faq: some View {
        VStack(alignment: .leading, spacing: 9) {
            if data.name.isEmpty { Text("Häufige Fragen").font(style.title(17)) } else { heading }
            ForEach(Array(entries.enumerated()), id: \.offset) { _, q in
                DisclosureGroup {
                    Text(q["answer"].string).padding(.top, 7).frame(maxWidth: .infinity, alignment: .leading)
                } label: {
                    Text(q.name).font(style.title()).frame(maxWidth: .infinity, alignment: .leading)
                }.linkPreviewTile(style)
            }
        }
    }
    private var dates: some View {
        VStack(alignment: .leading, spacing: 9) {
            if data.name.isEmpty { Text("Termine").font(style.title(17)) } else { heading }
            ForEach(Array(entries.enumerated()), id: \.offset) { _, event in
                let date = ProfileDate.label(event["date"].string)
                let detail = [event["place"].string, date].filter { !$0.isEmpty }.joined(separator: " · ")
                row(title: event.name, note: detail, icon: "calendar")
            }
        }
    }
    private var contact: some View {
        VStack(alignment: .leading, spacing: 8) {
            heading
            if let value = data["phone"].string.nonempty { Label(value, systemImage: "phone") }
            if let value = data["email"].string.nonempty { Label(value, systemImage: "envelope") }
            if let value = data["address"].string.nonempty { Label(value, systemImage: "mappin.and.ellipse") }
            Label("Kontakt sichern …", systemImage: "person.crop.circle.badge.plus").font(.callout.bold())
        }.frame(maxWidth: .infinity, alignment: .leading).linkPreviewTile(style)
    }
    private func timer(_ deadline: Date) -> some View {
        VStack(spacing: 8) {
            heading
            TimelineView(.periodic(from: .now, by: 1)) { context in
                let units = LinkElements.countdown(deadline, now: context.date)
                if deadline <= context.date { Text("Jetzt").font(style.title(21)) }
                else {
                    let labels: [LocalizedStringKey] = ["Tage", "Stunden", "Minuten", "Sekunden"]
                    HStack(spacing: 4) {
                        ForEach(units.indices, id: \.self) { index in
                            VStack {
                                Text(String(format: "%02d", units[index])).font(.title2.bold().monospacedDigit())
                                Text(labels[index]).font(.caption2).lineLimit(1).minimumScaleFactor(0.7)
                            }.frame(maxWidth: .infinity)
                        }
                    }
                }
            }
            Text(deadline.formatted(date: .complete, time: .shortened)).font(.caption)
        }.linkPreviewTile(style)
    }
}

private struct LinkPreviewQuotes: View {
    let entries: [Record]
    @State private var active = 0
    var body: some View {
        if !entries.isEmpty {
            let index = min(active, entries.count - 1)
            VStack(spacing: 11) {
                Image(systemName: "quote.opening").font(.title)
                Text(entries[index]["quote"].string).font(.title3.italic()).multilineTextAlignment(.center)
                Text(entries[index]["author"].string).font(.callout.bold())
                if entries.count > 1 {
                    HStack {
                        Button("Zurück", systemImage: "chevron.left") {
                            active = (index + entries.count - 1) % entries.count
                        }
                        Text("\(index + 1) / \(entries.count)").monospacedDigit().font(.caption)
                        Button("Weiter", systemImage: "chevron.right") {
                            active = (index + 1) % entries.count
                        }
                    }.labelStyle(.iconOnly).buttonStyle(.bordered)
                }
            }
        }
    }
}

private struct LinkPreviewAttention: ViewModifier {
    let mode: String
    let radius: CGFloat
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    func body(content: Content) -> some View {
        if mode.isEmpty || reduceMotion { content }
        else {
            TimelineView(.animation(minimumInterval: 1.0 / 24.0)) { time in
                let t = time.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 4)
                let progress = CGFloat(min(1, t / 1.1))
                content.scaleEffect(mode == "pulse" ? 1 - 0.035 * sin(progress * .pi) : 1)
                    .offset(x: mode == "shake" ? 2.5 * sin(progress * 6 * .pi) : 0)
                    .overlay {
                        if mode == "shine", progress < 1 {
                            GeometryReader { proxy in
                                Color.white.opacity(0.22).frame(width: proxy.size.width * 0.21)
                                    .rotationEffect(.degrees(18))
                                    .offset(x: proxy.size.width * (progress * 1.5 - 0.3))
                            }.clipShape(RoundedRectangle(cornerRadius: radius)).allowsHitTesting(false)
                        }
                    }
            }
        }
    }
}

private struct LinkPreviewProduct: View {
    let item: LinkPreviewDirectory.Item
    let creator: Record
    let style: LinkPreviewStyle
    private var kind: String { item.kind }
    private var data: Record { item.data }
    private var tier: Bool { kind == "tiers" }
    private var shop: Bool { kind == "products" || kind == "bundles" }
    private var selected: Bool { tier && !data.id.isEmpty && creator["membership_tier_id"].string == data.id }
    private var currency: String { creator["default_currency"].string }
    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            if tier || shop {
                OfferArtwork(photo: data.offerPhoto, membership: tier)
                    .aspectRatio(1.78, contentMode: .fit)
                    .clipShape(RoundedRectangle(cornerRadius: min(style.radius, 12)))
            }
            if kind == "tip" {
                Label("Trinkgeld", systemImage: "heart.fill").font(style.title(18))
                ViewThatFits {
                    HStack { tips }
                    VStack { tips }
                }
            } else {
                title
                if let price = data.preferredPrice(for: creator) { priceView(price) }
                if let text = data["description"].string.nonempty {
                    Text(text).font(.callout).opacity(0.84).lineLimit(5)
                }
                details
            }
            label.font(.callout.weight(.semibold)).frame(maxWidth: .infinity)
                .padding(.vertical, 8).foregroundStyle(style.onTint)
                .background(style.tint, in: RoundedRectangle(cornerRadius: style.radius))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(13)
        .background(style.ink.opacity(0.065), in: RoundedRectangle(cornerRadius: style.radius))
        .overlay(RoundedRectangle(cornerRadius: style.radius).strokeBorder(style.ink.opacity(0.14)))
    }
    private var tips: some View {
        ForEach([300, 500, 1000], id: \.self) { n in
            Text(Record(["currency": currency, "amount_minor": n]).money)
                .font(.caption).fixedSize().padding(6).overlay(Capsule().strokeBorder(style.ink.opacity(0.2)))
        }
    }
    @ViewBuilder private var title: some View {
        if kind == "passes" {
            let duration = Duration.seconds(data["hours"].number * 3600).formatted(.units(allowed: [.hours, .days], width: .wide))
            Label(duration, systemImage: "ticket").font(style.title(18))
        } else { Text(data.name).font(style.title(18)) }
    }
    @ViewBuilder private var details: some View {
        if tier {
            if data["trial_days"].number > 0 && !creator["membership_tier_id"].exists {
                Label("\(data["trial_days"].number) Tage kostenlos testen", systemImage: "sparkles").font(.caption)
            }
            ForEach(Array(data["benefits"].array.enumerated()), id: \.offset) { _, row in
                Label(row.string, systemImage: "checkmark.circle.fill").font(.callout)
            }
        }
        if data["minutes"].number > 0 {
            let duration = Duration.seconds(data["minutes"].number * 60).formatted(.units(allowed: [.minutes], width: .wide))
            Label(duration, systemImage: "clock").font(.caption)
        }
        if data["delivery_days"].number > 0 {
            Label("\(data["delivery_days"].number) Tage", systemImage: "calendar").font(.caption)
        }
        if data["starts_at"].exists {
            Label(data["starts_at"].date, systemImage: "calendar").font(.caption)
        }
        if data["seats_left"].exists {
            Label("Noch \(data["seats_left"].number) Plätze", systemImage: "person.2").font(.caption)
        }
    }
    @ViewBuilder private var label: some View {
        if selected { Label("Deine Mitgliedschaft", systemImage: "checkmark") }
        else if tier {
            HStack {
                Text("Mitglied werden")
                if data["giftable"].bool && !data["member_limit"].exists { Image(systemName: "gift") }
            }
        } else if kind == "tip" { Text("Trinkgeld geben") }
        else if kind == "request_offers" { Text("Anfragen") }
        else if kind == "passes" { Text("Pass kaufen") }
        else if shop {
            if data["owned"].bool { Text("Gekauft") }
            else if data["sold_out"].bool { Text("Ausverkauft") }
            else { Text("Ansehen") }
        } else if data["seats_left"].exists && data["seats_left"].number == 0 { Text("Ausgebucht") }
        else { Text("Buchen") }
    }
    private func priceView(_ price: Record) -> some View {
        let sale = price["sale"]
        let discounted = sale["amount_minor"].exists
        let reduced = Record(["currency": price["currency"].string, "amount_minor": sale["amount_minor"].number])
        return VStack(alignment: .leading, spacing: 4) {
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                if price["model"].string == "pay_what_you_want" { Text("Ab") }
                Text(discounted ? reduced.money : price.money).font(style.title(20))
                if price["billing_interval"].string == "month" { Text("/ Monat").font(.caption) }
                if price["billing_interval"].string == "year" { Text("/ Jahr").font(.caption) }
            }
            if discounted {
                HStack {
                    Text(price.money).strikethrough()
                    Text(sale.name).bold()
                }.font(.caption)
            }
        }
    }
}
