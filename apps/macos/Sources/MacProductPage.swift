import SwiftUI

struct MacProductPage: View {
    let creator: Record
    let item: Record
    var accent: Color = .ovateo
    var body: some View {
        ScrollView {
            MacProductPanel(creator: creator, item: item, accent: accent)
                .padding(.horizontal, 26).padding(.vertical, 22)
                .frame(maxWidth: .infinity)
        }
        .background(Color(nsColor: .windowBackgroundColor))
        .navigationTitle("Produkt")
    }
}

struct ProductPresentation {
    let item: Record
    let creator: Record

    enum Purchase: Equatable { case cart, files, soldOut, checkout, unavailable }

    var purchase: Purchase {
        if item["goods"].exists { return .cart }
        if item["owned"].bool { return .files }
        if item.unavailable { return .soldOut }
        return item["prices"].array.isEmpty ? .unavailable : .checkout
    }

    var prices: [Record] { item["prices"].array }
    func price(_ selected: String) -> Record? {
        prices.first { !$0.id.isEmpty && $0.id == selected } ?? item.preferredPrice(for: creator)
    }

    var files: String {
        let types = item["file_types"].array.compactMap { $0.string.nonempty }.joined(separator: ", ")
        let bytes = item["total_bytes"].number
        let size = bytes > 0 ? ByteCountFormatter.string(fromByteCount: Int64(bytes), countStyle: .file) : ""
        return [types, size].filter { !$0.isEmpty }.joined(separator: "  ·  ")
    }

    var shareURL: URL? {
        guard let handle = creator["handle"].string.segment.nonempty,
            let slug = item["slug"].string.segment.nonempty
        else { return nil }
        return Routes.url("/c/" + handle + "/produkt/" + slug)
    }

    func photos(variant: String) -> [Photo] {
        let goods = item["goods"]
        let image = item.cartVariant(variant)["image"].string
        var ordered: [Photo] = []
        var seen = Set<String>()
        func insert(_ photo: Photo?) {
            if let photo, let path = photo.path, seen.insert(path).inserted { ordered.append(photo) }
        }
        func media(_ value: String) -> Photo? {
            guard let id = UUID(uuidString: value) else { return nil }
            return Photo(url: "/v1/images/\(id.uuidString.lowercased())/display", alt: item.name)
        }
        insert(media(image))
        insert(item.offerPhoto)
        for id in goods["gallery"].array { insert(media(id.string)) }
        return ordered
    }

    var symbol: String {
        switch item["kind"].string {
        case "file_bundle": "square.stack"
        case "file": "doc"
        case "license_key": "key"
        case "custom": "pencil.and.outline"
        default: "shippingbox"
        }
    }
}

struct MacProductPanel: View {
    let creator: Record
    let item: Record
    var accent: Color = .ovateo
    var invite: String?
    @Environment(\.colorScheme) private var scheme
    private var ink: Color { accent.creatorInk(in: scheme) }
    @Environment(Session.self) private var session
    @Environment(\.purchaseOrigin) private var origin
    @State private var selected = ""
    @State private var variant = ""
    @State private var photoIndex = 0
    @State private var zoomed = false
    private var photos: [Photo] { product.photos(variant: variant) }
    private var currentPhoto: Photo? {
        let all = photos
        return all.indices.contains(photoIndex) ? all[photoIndex] : all.first
    }
    @State private var enlarged = false
    @State private var expanded = false
    private var product: ProductPresentation { ProductPresentation(item: item, creator: creator) }

    var body: some View {
        VStack(alignment: .leading, spacing: 22) {
            HStack(spacing: 12) {
                if let author = try? creator.decode(Creator.self) {
                    Avatar(creator: author, size: 42)
                }
                VStack(alignment: .leading, spacing: 3) {
                    Text(creator.name).font(.headline)
                    if let handle = creator["handle"].string.nonempty {
                        Text(verbatim: "@" + handle).foregroundStyle(.secondary)
                    }
                }
                Spacer()
                if let url = product.shareURL {
                    ShareLink(item: url).labelStyle(.iconOnly).controlSize(.large).help("Teilen")
                }
            }
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .top, spacing: 28) {
                    artwork(compact: false).frame(minWidth: 332, maxWidth: 610)
                    order(compact: false).frame(minWidth: 305, maxWidth: 406)
                }
                VStack(alignment: .leading, spacing: 20) {
                    artwork(compact: true)
                    order(compact: true)
                }
            }
        }
        .frame(maxWidth: 1044, alignment: .leading)
        .onChange(of: variant) { photoIndex = 0 }
        .onChange(of: photoIndex) { zoomed = false }
        .sheet(isPresented: $enlarged, onDismiss: { zoomed = false }) {
            if let photo = currentPhoto {
                VStack(spacing: 16) {
                    GeometryReader { frame in
                        let factor: CGFloat = zoomed ? 2 : 1
                        ScrollView([.horizontal, .vertical]) {
                            ContentPhoto(photo: photo)
                                .frame(width: frame.size.width * factor, height: frame.size.height * factor)
                                .contentShape(Rectangle()).onTapGesture(count: 2) { zoomed.toggle() }
                        }
                    }
                    HStack {
                        if photos.count > 1 {
                            Button("Zurück", systemImage: "chevron.left") {
                                photoIndex = (photoIndex + photos.count - 1) % photos.count
                            }.keyboardShortcut(.leftArrow, modifiers: [])
                            Text("\(photoIndex + 1) / \(photos.count)").monospacedDigit()
                            Button("Weiter", systemImage: "chevron.right") {
                                photoIndex = (photoIndex + 1) % photos.count
                            }.keyboardShortcut(.rightArrow, modifiers: [])
                        }
                        Button("Zoom", systemImage: zoomed ? "minus.magnifyingglass" : "plus.magnifyingglass") {
                            zoomed.toggle()
                        }
                        Spacer()
                        Button("Schliessen") { enlarged = false }.keyboardShortcut(.cancelAction)
                    }
                }.padding(20).frame(minWidth: 440, idealWidth: 740, minHeight: 300, idealHeight: 510)
            }
        }
    }

    private func artwork(compact: Bool) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            Color.clear.aspectRatio(compact ? 2.65 : 1.48, contentMode: .fit)
                .overlay { OfferArtwork(photo: currentPhoto, membership: false) }
                .clipShape(.rect(cornerRadius: 18))
                .overlay(alignment: .bottomTrailing) {
                    if currentPhoto?.path != nil {
                        Button {
                            enlarged = true
                        } label: {
                            Image(systemName: "arrow.up.left.and.arrow.down.right")
                                .font(.system(size: 14, weight: .semibold))
                                .frame(width: 34, height: 34).background(.regularMaterial, in: Circle())
                        }.buttonStyle(.plain).padding(12).accessibilityLabel("Bild vergrössern")
                    }
                }
            if photos.count > 1 {
                ScrollView(.horizontal) {
                    HStack(spacing: 8) {
                        ForEach(Array(photos.enumerated()), id: \.offset) { index, photo in
                            Button { photoIndex = index } label: {
                                OfferArtwork(photo: photo, membership: false).frame(width: 78, height: 58)
                                    .clipShape(.rect(cornerRadius: 9))
                                    .overlay(RoundedRectangle(cornerRadius: 9).strokeBorder(
                                        photoIndex == index ? ink : Color.clear, lineWidth: 2))
                            }.buttonStyle(.plain).accessibilityLabel("\(item.name) · \(index + 1)")
                                .accessibilityAddTraits(index == photoIndex ? .isSelected : [])
                        }
                    }
                }
            }
            let video = item["goods"]["video"].string
            if video.range(of: "^[A-Za-z0-9_-]{11}$", options: .regularExpression) != nil,
               let url = URL(string: "https://www.youtube.com/watch?v=" + video) {
                Link(destination: url) { Label("Produktvideo ansehen", systemImage: "play.rectangle") }
            }
            if item["file_count"].number > 0 {
                HStack(spacing: 9) {
                    Image(systemName: "arrow.down.doc").foregroundStyle(ink)
                    if item["file_count"].number == 1 {
                        Text("1 Datei")
                    } else {
                        Text("\(item["file_count"].number) Dateien")
                    }
                    Spacer()
                    Text(product.files).foregroundStyle(.secondary)
                }.font(.callout.weight(.medium)).padding(.horizontal, 3)
            }
        }
    }

    private func order(compact: Bool) -> some View {
        VStack(alignment: .leading, spacing: compact ? 12 : 16) {
            Label(LocalizedStringKey(ProductDraft.names[item["kind"].string] ?? "Produkt"), systemImage: product.symbol)
                .font(.callout.weight(.semibold)).foregroundStyle(ink)
                .padding(.horizontal, 11).padding(.vertical, 6).background(ink.opacity(0.10), in: Capsule())
            Text(item.name).font(.system(size: 26, weight: .bold)).tracking(-0.6)
                .fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
                .accessibilityIdentifier("offer-details")
            if let description = item["description"].string.nonempty {
                VStack(alignment: .leading, spacing: 5) {
                    Text(description).font(.system(size: 14)).lineSpacing(4)
                        .lineLimit(expanded || description.count <= 220 && !description.contains("\n") ? nil : 4)
                        .fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
                    if description.count > 220 || description.contains("\n") {
                        Button {
                            expanded.toggle()
                        } label: {
                            if expanded { Text("Weniger anzeigen") } else { Text("Mehr anzeigen") }
                        }.buttonStyle(.link)
                    }
                }.foregroundStyle(.secondary)
            }
            Divider()
            switch product.purchase {
            case .cart:
                CartPicker(product: item, creator: creator, selected: $variant)
                ProductSpecifications(goods: item["goods"])
            case .files:
                Label("Bereits gekauft", systemImage: "checkmark.seal.fill").foregroundStyle(.secondary)
                NavigationLink {
                    DeliveryView(id: item.id)
                } label: {
                    Label("Meine Dateien", systemImage: "arrow.down.circle").frame(maxWidth: .infinity, minHeight: 30)
                }.buttonStyle(.borderedProminent).controlSize(.large)
            case .soldOut:
                Label("Ausverkauft", systemImage: "clock").foregroundStyle(.secondary)
            case .unavailable:
                Label("Angebot nicht verfügbar", systemImage: "info.circle").foregroundStyle(.secondary)
            case .checkout:
                if let price = product.price(selected) { purchase(price) }
            }
        }
        .padding(compact ? 16 : 22).frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(nsColor: .textBackgroundColor), in: .rect(cornerRadius: 18))
        .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(.primary.opacity(0.09)).allowsHitTesting(false))
    }

    @ViewBuilder private func purchase(_ price: Record) -> some View {
        let sale = price["sale"]
        let discounted = sale["amount_minor"].exists
        let amount =
            discounted
            ? Record(["currency": price["currency"].string, "amount_minor": sale["amount_minor"].number]).money
            : price.money
        if product.prices.count > 1 {
            Picker("Preis", selection: Binding(get: { price.id }, set: { selected = $0 })) {
                ForEach(product.prices, id: \.id) { row in Text(row.priceLabel).tag(row.id) }
            }.controlSize(.large)
        }
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            if price["model"].string == "pay_what_you_want" { Text("Ab").foregroundStyle(.secondary) }
            Text(amount).font(.system(size: 26, weight: .bold)).monospacedDigit()
            if discounted { Text(price.money).strikethrough().foregroundStyle(.secondary) }
        }
        if discounted, let name = sale.name.nonempty { Text(name).foregroundStyle(ink) }
        NavigationLink {
            CheckoutView(creatorID: creator.id, kind: "product", item: item, price: price, invite: invite)
        } label: {
            HStack(spacing: 9) {
                Image(systemName: "bag")
                Text("Zur Kasse")
                Spacer()
                Image(systemName: "arrow.right")
            }
            .font(.headline).padding(.horizontal, 17).frame(maxWidth: .infinity, minHeight: 44)
            .foregroundStyle(Color(nsColor: .textBackgroundColor))
            .background(Color.primary, in: .rect(cornerRadius: 12))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityIdentifier("product-checkout")
        if session.cart.hasGoods(seller: creator.id),
           let currency = creator["default_currency"].string.nonempty,
           let addable = item.cartPrice(currency: currency), addable.id == price.id {
            ActionButton("In den Warenkorb", system: "cart.badge.plus") {
                let line = CartLine(product: item, variant: Record(), answers: [:], count: 1, currency: currency)
                try session.cart.addToSeller(line, seller: creator, source: origin)
            }
            NavigationLink("Warenkorb anzeigen") { CartView() }
        }
    }
}

private struct ProductSpecifications: View {
    let goods: Record
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            switch goods["mode"].string {
            case "unique": Label("Unikat", systemImage: "seal")
            case "preorder": Label("Vorbestellung", systemImage: "calendar")
            case "made": Label("Anfertigung auf Bestellung", systemImage: "hammer")
            default: EmptyView()
            }
            if let material = goods["materials"].string.nonempty { LabeledContent("Material", value: material) }
            if let dimensions = goods["dimensions"].string.nonempty { LabeledContent("Masse", value: dimensions) }
            if let care = goods["care"].string.nonempty { LabeledContent("Pflege", value: care) }
            if goods["days"].number > 0 { LabeledContent("Herstellungszeit", value: Market.delivery(goods["days"].number)) }
            ForEach(goods["rates"].array, id: \.id) { rate in
                LabeledContent {
                    Text(rate["days"].string)
                } label: {
                    Label(rate.name, systemImage: rate["pickup"].bool ? "storefront" : "shippingbox")
                }
            }
            if let tier = goods["box_name"].string.nonempty { LabeledContent("Mitgliederbox", value: tier) }
        }.font(.callout).foregroundStyle(.secondary)
    }
}
