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
            List {
                if gift, let price = item.giftPrice(for: publisher) {
                    GiftOptions(creator: publisher, item: item, price: price)
                } else {
                    OfferSection(creator: publisher, kind: kind.payment, item: item)
                }
            }
            .navigationTitle(item.name.nonempty ?? kind.title).navigationBarTitleDisplayMode(.inline)
        } else {
            ContentUnavailableView("Angebot nicht mehr verfügbar", systemImage: kind.symbol)
        }
    }
}

struct ProfileOffers: View {
    let profile: CreatorProfile
    let open: (OfferRoute) -> Void
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let publisher = profile.page["creator"]
        ForEach(profile.offers, id: \.self) { kind in
            let items = profile.page[kind.rawValue].array
            HStack(spacing: 10) {
                Image(systemName: kind.symbol).symbolRenderingMode(.hierarchical)
                    .foregroundStyle(profile.accent).accessibilityHidden(true)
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

private struct OfferCard: View {
    let item: Record
    let creator: Record
    let kind: OfferKind
    let accent: Color
    let open: (OfferRoute) -> Void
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
        VStack(alignment: .leading, spacing: 0) {
            if !backgroundImage, let image = item.offerPhoto {
                Picture(photo: image).aspectRatio(16 / 9, contentMode: .fit).allowsHitTesting(false)
            }
            VStack(alignment: .leading, spacing: 14) {
                VStack(alignment: .leading, spacing: 6) {
                    Text(item.name.nonempty ?? kind.title).font(.title2.bold())
                    if let price = item.preferredPrice(for: creator) { priceLine(price) }
                }
                if let description = item["description"].string.nonempty {
                    Text(description).font(.subheadline).lineSpacing(2).lineLimit(4).foregroundStyle(ink.opacity(0.82))
                }
                details.font(.subheadline)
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
                actions.padding(.top, 4)
            }
            .padding(20).frame(maxWidth: .infinity, alignment: .leading)
        }
        .foregroundStyle(ink)
        .background {
            if backgroundImage {
                Color.black.overlay {
                    Picture(photo: item.offerPhoto).allowsHitTesting(false).overlay {
                        LinearGradient(colors: [.black.opacity(0.54), .black.opacity(0.80)],
                                       startPoint: .top, endPoint: .bottom)
                    }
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
