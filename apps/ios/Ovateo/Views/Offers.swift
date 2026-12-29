import SwiftUI

extension Record {
    var offerPhoto: Photo? {
        let image = self["image"].exists ? self["image"] : self["cover"]
        if let id = UUID(uuidString: image["media_id"].string) {
            return Photo(crop: try? image["crop"].decode(Photo.Crop.self),
                         url: "/v1/images/\(id.uuidString.lowercased())/display", alt: image["alt"].string.nonempty)
        }
        return try? image.decode(Photo.self)
    }

    func preferredPrice(for creator: Record) -> Record? {
        let all = self["prices"].array
        let monthly = all.filter { $0["billing_interval"].string == "month" }
        let prices = monthly.isEmpty ? all : monthly
        return prices.first { $0["currency"].string == creator["default_currency"].string } ?? prices.first
    }

    var unavailable: Bool {
        self["sold_out"].bool || (self["seats_left"].exists && self["seats_left"].number == 0)
    }

    func giftPrice(for creator: Record) -> Record? {
        guard self["giftable"].bool, !self["member_limit"].exists, !unavailable,
              let price = preferredPrice(for: creator), price["billing_interval"].string == "month" else { return nil }
        return price
    }
}

struct OfferRoute: Hashable {
    let kind: OfferKind
    let id: String
    var gift = false

    @ViewBuilder func destination(in profile: CreatorProfile) -> some View {
        let publisher = profile.page["creator"]
        if let item = profile.page[kind.rawValue].array.first(where: { $0.id == id }) {
            #if os(macOS)
            if kind == .products {
                MacProductPage(creator: publisher, item: item, accent: profile.accent)
            } else {
                details(item, publisher)
            }
            #else
            details(item, publisher)
            #endif
        } else {
            ContentUnavailableView("Angebot nicht mehr verfügbar", systemImage: kind.symbol)
        }
    }

    private func details(_ item: Record, _ publisher: Record) -> some View {
        List {
            if gift, let price = item.giftPrice(for: publisher) {
                GiftOptions(creator: publisher, item: item, price: price)
            } else {
                OfferSection(creator: publisher, kind: kind.payment, item: item)
            }
        }
        .navigationTitle(item.name.nonempty ?? kind.title).navigationBarTitleDisplayMode(.inline)
    }
}

struct ProfileOffers: View {
    let profile: CreatorProfile
    let open: (OfferRoute) -> Void
    @Environment(\.dynamicTypeSize) private var typeSize
    #if os(macOS)
    var heading: String? = nil
    @Environment(\.colorScheme) private var scheme
    private var accent: Color { profile.accent.creatorInk(in: scheme) }
    #else
    private var accent: Color { profile.accent }
    #endif

    var body: some View {
        let publisher = profile.page["creator"]
        #if os(macOS)
        ForEach(OfferGroup.allCases) { group in
            let entries = group.entries(in: profile.page)
            if !entries.isEmpty {
                OfferCarousel(group: group, entries: entries, creator: publisher, accent: accent, open: open,
                              heading: group == .courses ? heading : nil)
            }
        }
        #else
        ForEach(profile.offers, id: \.self) { kind in
            let items = profile.page[kind.rawValue].array
            HStack(spacing: 10) {
                Image(systemName: kind.symbol).symbolRenderingMode(.hierarchical)
                    .foregroundStyle(accent).accessibilityHidden(true)
                Text(kind.title)
                if items.count > 1 {
                    Text(items.count, format: .number).font(.subheadline.weight(.medium)).foregroundStyle(.secondary)
                }
            }
            .font(.title3.bold()).accessibilityAddTraits(.isHeader)
            .padding(.horizontal, 16).padding(.top, 4)
            if kind == .tiers && items.count > 1 && !typeSize.isAccessibilitySize {
                ScrollView(.horizontal) {
                    HStack(alignment: .top, spacing: 12) {
                        ForEach(items, id: \.id) { item in
                            OfferCard(item: item, creator: publisher, kind: kind, accent: profile.accent, open: open)
                                .containerRelativeFrame(.horizontal) { width, _ in min(380, max(1, width - 24)) }
                        }
                    }.scrollTargetLayout()
                }
                .contentMargins(.horizontal, 16, for: .scrollContent)
                .scrollTargetBehavior(.viewAligned).scrollIndicators(.hidden)
            } else {
                ForEach(items, id: \.id) { item in
                    OfferCard(item: item, creator: publisher, kind: kind, accent: profile.accent, open: open)
                        .padding(.horizontal, 16)
                }
            }
        }
        #endif
        if profile.page["tips_enabled"].bool {
            NavigationLink {
                CheckoutView(creatorID: publisher.id, kind: "tip", item: Record(["title": "Trinkgeld"]),
                             price: Record(["currency": publisher["default_currency"].string]))
            } label: {
                Label("Trinkgeld geben", systemImage: "heart.fill")
                    .font(.headline).frame(maxWidth: .infinity, minHeight: 48)
                    .overlay(Capsule().strokeBorder(.tertiary))
            }.padding(.horizontal, 16)
        }
    }
}

struct OfferCard: View {
    let item: Record
    let creator: Record
    let kind: OfferKind
    let accent: Color
    let open: (OfferRoute) -> Void
    #if os(macOS)
    var reserveStatus = false
    var columnWidth: CGFloat = 340
    var isSingle = false
    private var sideBySide: Bool { isSingle && columnWidth >= 670 && !backgroundImage }

    @ViewBuilder private var artwork: some View {
        if item.offerPhoto != nil || [.tiers, .products, .courses, .bundles].contains(kind) {
            OfferArtwork(photo: item.offerPhoto, membership: kind == .tiers)
        } else {
            LinearGradient(colors: [accent.opacity(0.20), accent.opacity(0.06)],
                           startPoint: .topLeading, endPoint: .bottomTrailing)
                .overlay {
                    VStack(spacing: 10) {
                        Image(systemName: kind.symbol).font(.system(size: 32)).symbolRenderingMode(.hierarchical)
                        Text(LocalizedStringKey(kind.title)).font(.headline)
                    }.foregroundStyle(accent)
                }
        }
    }
    #endif
    private var current: Bool { kind == .tiers && creator["membership_tier_id"].string == item.id }
    private var backgroundImage: Bool { item["image_placement"].string == "background" && item.offerPhoto != nil }
    private var ink: Color { backgroundImage ? .white : .primary }
    private var highlight: Color { backgroundImage ? .white : accent }
    private var action: String {
        if current { return "Mitgliedschaft verwalten" }
        if item["owned"].bool { return "In der Bibliothek öffnen" }
        if item.unavailable { return "Details ansehen" }
        switch kind {
        case .tiers: return creator["membership_tier_id"].exists ? "Mitgliedschaft ansehen" : "Mitglied werden"
        case .calls: return "Termin auswählen"
        case .groups: return "Termin ansehen"
        case .requests: return "Anfrage erstellen"
        case .courses: return "Kurs ansehen"
        case .passes: return "Zeitpass ansehen"
        case .products: return "Produkt ansehen"
        case .bundles: return "Paket ansehen"
        }
    }

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 22, style: .continuous)
        #if os(macOS)
        let layout = sideBySide ? AnyLayout(HStackLayout(spacing: 0)) : AnyLayout(VStackLayout(alignment: .leading, spacing: 0))
        #else
        let layout = VStackLayout(alignment: .leading, spacing: 0)
        #endif
        layout {
            #if os(macOS)
            if sideBySide {
                Color.clear.frame(width: min(columnWidth * 0.40, 480))
                    .overlay { artwork }.clipped().allowsHitTesting(false)
            } else {
                Color.clear.frame(height: min(columnWidth * 9 / 16, 246))
                    .overlay { if !backgroundImage { artwork } }.allowsHitTesting(false)
            }
            #else
            if !backgroundImage, let image = item.offerPhoto {
                Picture(photo: image).aspectRatio(16 / 9, contentMode: .fit).allowsHitTesting(false)
            }
            #endif
            VStack(alignment: .leading, spacing: 14) {
                VStack(alignment: .leading, spacing: 6) {
                    #if os(macOS)
                    if kind == .passes && item["hours"].number > 0 {
                        let duration = Duration.seconds(item["hours"].number * 3600).formatted(.units(allowed: [.days, .hours], width: .wide))
                        Text(duration).font(.title2.bold())
                    } else {
                        Text(item.name.nonempty ?? kind.title).font(.title2.bold())
                    }
                    #else
                    Text(item.name.nonempty ?? kind.title).font(.title2.bold())
                    #endif
                    if let price = item.preferredPrice(for: creator) { priceLine(price) }
                }
                if let description = item["description"].string.nonempty {
                    Text(description).font(.subheadline).lineSpacing(2).lineLimit(4).foregroundStyle(ink.opacity(0.82))
                }
                #if os(macOS)
                if reserveStatus {
                    ZStack(alignment: .leading) {
                        Text(verbatim: " ").hidden().accessibilityHidden(true)
                        VStack(alignment: .leading, spacing: 6) { details }
                    }.font(.subheadline)
                } else {
                    details.font(.subheadline)
                }
                #else
                details.font(.subheadline)
                #endif
                if !item["benefits"].array.isEmpty {
                    Divider().overlay(ink.opacity(0.18))
                    VStack(alignment: .leading, spacing: 9) {
                        ForEach(Array(item["benefits"].array.enumerated()), id: \.offset) { _, benefit in
                            Label {
                                Text(benefit.string)
                            } icon: {
                                Image(systemName: "checkmark.circle.fill").foregroundStyle(highlight)
                            }.font(.subheadline)
                        }
                    }
                }
                #if os(macOS)
                Spacer(minLength: 0)
                actions.frame(maxWidth: sideBySide ? 360 : .infinity, alignment: .leading).padding(.top, 4)
                #else
                actions.padding(.top, 4)
                #endif
            }
            .padding(20).frame(maxWidth: .infinity, alignment: .leading)
        }
        .foregroundStyle(ink)
        .background {
            if backgroundImage {
                Color.black.overlay {
                    #if os(macOS)
                    OfferArtwork(photo: item.offerPhoto, membership: kind == .tiers)
                        .overlay(LinearGradient(colors: [.black.opacity(0.08), .black.opacity(0.74), .black.opacity(0.87)],
                                                startPoint: .top, endPoint: .bottom))
                        .allowsHitTesting(false)
                    #else
                    Picture(photo: item.offerPhoto).allowsHitTesting(false).overlay {
                        LinearGradient(colors: [.black.opacity(0.54), .black.opacity(0.80)],
                                       startPoint: .top, endPoint: .bottom)
                    }
                    #endif
                }
            } else { Color(uiColor: .systemBackground) }
        }
        .clipShape(shape).overlay(shape.strokeBorder(ink.opacity(0.17)).allowsHitTesting(false))
        .accessibilityElement(children: .contain)
    }

    @ViewBuilder private func priceLine(_ price: Record) -> some View {
        let sale = price["sale"]
        let discounted = sale["amount_minor"].exists
        let amount = discounted ? Record(["currency": price["currency"].string, "amount_minor": sale["amount_minor"].number]).money : price.money
        let interval = ["month": " / Monat", "year": " / Jahr"][price["billing_interval"].string] ?? ""
        if !amount.isEmpty {
            let prefix = price["model"].string == "pay_what_you_want" ? "Ab " : ""
            let value = Text(prefix + amount).font(.title.bold())
            let suffix = Text(interval).font(.subheadline)
            Text("\(value)\(suffix)")
            if discounted {
                HStack {
                    Text(price.money).strikethrough()
                    Text(sale.name).bold()
                }.font(.footnote)
            }
        }
    }

    @ViewBuilder private var details: some View {
        if let date = item["starts_at"].date.nonempty {
            Label(date, systemImage: "calendar")
        }
        if item["minutes"].number > 0 {
            Label("\(item["minutes"].number) Minuten", systemImage: "clock.fill")
        }
        if item["days"].number > 0 {
            let days = item["days"].number
            Label(days == 1 ? "1 Tag Zugang" : "\(days) Tage Zugang", systemImage: "ticket.fill")
        }
        if item["delivery_days"].number > 0 {
            let days = item["delivery_days"].number
            Label(days == 1 ? "Lieferung in 1 Tag" : "Lieferung in \(days) Tagen", systemImage: "shippingbox.fill")
        }
        if current || item["owned"].bool {
            Label(current ? "Deine Mitgliedschaft" : "Bereits gekauft", systemImage: "checkmark.seal.fill")
        } else if item.unavailable {
            Label("Ausverkauft", systemImage: "lock.fill")
        } else {
            if item["seats_left"].exists {
                let seats = item["seats_left"].number
                Label(seats == 1 ? "Noch 1 Platz" : "Noch \(seats) Plätze", systemImage: "person.2.fill")
            }
            if item["trial_days"].number > 0 && !creator["membership_tier_id"].exists {
                let days = item["trial_days"].number
                let offer = days == 1 ? "1 Tag kostenlos testen" : "\(days) Tage kostenlos testen"
                Label(item["trial_text"].string.nonempty ?? offer, systemImage: "sparkles").fontWeight(.semibold)
            }
        }
    }

    private var actions: some View {
        HStack(spacing: 10) {
            Button { open(OfferRoute(kind: kind, id: item.id)) } label: {
                HStack(spacing: 8) {
                    Text(action)
                    Image(systemName: "arrow.right").font(.footnote.bold())
                }
                .font(.subheadline.bold()).multilineTextAlignment(.center)
                .padding(.horizontal, 12).padding(.vertical, 10)
                .frame(maxWidth: .infinity, minHeight: 48)
                .foregroundStyle(backgroundImage ? Color.black : Color(uiColor: .systemBackground))
                .background(ink, in: Capsule()).contentShape(Capsule())
            }
            .accessibilityIdentifier("offer-" + kind.payment)
            if kind == .tiers, item.giftPrice(for: creator) != nil {
                Button { open(OfferRoute(kind: kind, id: item.id, gift: true)) } label: {
                    Image(systemName: "gift.fill").frame(width: 48, height: 48)
                        .overlay(Circle().strokeBorder(ink.opacity(0.35))).contentShape(Circle())
                }.accessibilityLabel(item.name + " verschenken")
            }
        }.buttonStyle(.plain)
    }
}
