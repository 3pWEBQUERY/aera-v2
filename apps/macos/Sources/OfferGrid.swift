import SwiftUI

extension Color {
    /// Keep the creator's hue legible when it is used as text on a system surface.
    func creatorInk(in scheme: ColorScheme) -> Color {
        let value = StudioColors.luminance(StudioColors.hex(self))
        let dark = scheme == .dark
        guard dark ? value < 0.37 : value > 0.15,
            let rgb = NSColor(self).usingColorSpace(.sRGB),
            let ink = rgb.blended(withFraction: dark ? 0.60 : 0.58, of: dark ? .white : .black)
        else { return self }
        return Color(nsColor: ink)
    }
}

/// The width of a horizontal scroll view's content is unbounded. Use the visible
/// viewport to fit whole columns and include offscreen items in the height pass.
struct OfferGrid: Layout {
    static let gap: CGFloat = 16
    let viewport: CGFloat
    var columnLimit: Int? = nil

    struct Metrics: Equatable {
        let count: Int
        let columns: Int
        let cardWidth: CGFloat
        let cardHeight: CGFloat
        var last: Int { max(0, count - columns) }
        var size: CGSize {
            CGSize(
                width: CGFloat(count) * cardWidth + CGFloat(max(count - 1, 0)) * OfferGrid.gap,
                height: cardHeight)
        }
        init(width: CGFloat, count: Int, columnLimit: Int? = nil, measure: (CGFloat) -> CGFloat = { _ in 0 }) {
            self.count = count
            let width = width.isFinite ? max(0, width) : 340
            let gap = OfferGrid.gap
            let capacity = width < 1200 ? min(3, Int((width + gap) / (268 + gap))) : Int((width + gap) / 304)
            columns = max(1, min(count, capacity, columnLimit ?? capacity))
            cardWidth = max(0, (width + gap) / CGFloat(columns) - gap)
            cardHeight = ceil(measure(cardWidth))
        }
        func frame(_ index: Int) -> CGRect {
            CGRect(x: CGFloat(index) * (cardWidth + OfferGrid.gap), y: 0, width: cardWidth, height: cardHeight)
        }
    }

    private func metrics(_ views: Subviews) -> Metrics {
        Metrics(width: viewport, count: views.count, columnLimit: columnLimit) { column in
            let proposed = ProposedViewSize(width: column, height: nil)
            return views.map { $0.sizeThatFits(proposed).height }.max() ?? 0
        }
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        metrics(subviews).size
    }
    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let grid = metrics(subviews)
        for (index, view) in subviews.enumerated() {
            let frame = grid.frame(index).offsetBy(dx: bounds.minX, dy: bounds.minY)
            view.place(at: frame.origin, anchor: .topLeading, proposal: ProposedViewSize(frame.size))
        }
    }
}

struct OfferEntry: Identifiable {
    let kind: OfferKind
    let item: Record
    var id: String { kind.rawValue + "." + item.id }
}

enum OfferGroup: String, CaseIterable, Identifiable {
    case tiers, extras, products, bundles, courses
    var id: String { rawValue }
    var kinds: [OfferKind] {
        switch self {
        case .tiers: [.tiers]
        case .extras: [.passes, .requests, .calls, .groups]
        case .products: [.products]
        case .bundles: [.bundles]
        case .courses: [.courses]
        }
    }
    func entries(in page: Record) -> [OfferEntry] {
        kinds.flatMap { kind in page[kind.rawValue].array.map { OfferEntry(kind: kind, item: $0) } }
    }
    var title: String { self == .extras ? "Weitere Angebote" : kinds[0].title }
    var symbol: String { self == .extras ? "square.grid.2x2.fill" : kinds[0].symbol }
}

struct OfferCarousel: View {
    let group: OfferGroup
    let entries: [OfferEntry]
    let creator: Record
    let accent: Color
    let open: (OfferRoute) -> Void
    var heading: String?
    var options = Record()
    var readOnly = false
    @State private var hovered = false
    private var columnLimit: Int? { options["cols"].raw as? Int }
    private var controlsOnTop: Bool {
        let placement = options["sliderNav"].string
        return placement == "title" || placement.isEmpty
    }
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var viewport: CGFloat = 340
    @State private var leading: String?
    private var metrics: OfferGrid.Metrics { .init(width: viewport, count: entries.count, columnLimit: columnLimit) }
    private var start: Int { min(metrics.last, entries.firstIndex { $0.id == leading } ?? 0) }
    private var reserveStatus: Bool {
        group == .tiers
            && entries.contains { entry in
                let item = entry.item
                return item["seats_left"].exists || item.unavailable || item["owned"].bool
                    || creator["membership_tier_id"].string == item.id
                    || (item["trial_days"].number > 0 && !creator["membership_tier_id"].exists)
            }
    }
    var body: some View {
        let grid = metrics
        let reserved = reserveStatus
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 9) {
                Image(systemName: group.symbol).symbolRenderingMode(.hierarchical)
                    .foregroundStyle(accent).accessibilityHidden(true)
                Text(LocalizedStringKey(heading ?? group.title))
                    .font(.title3.bold()).accessibilityAddTraits(.isHeader)
                if entries.count > 1 {
                    Text(entries.count, format: .number).font(.callout.weight(.medium)).foregroundStyle(.secondary)
                }
                Spacer()
                if controlsOnTop && grid.last > 0 { controls }
            }.frame(minHeight: 30)
            ScrollView(.horizontal, showsIndicators: false) {
                OfferGrid(viewport: viewport, columnLimit: columnLimit) {
                    ForEach(entries) { entry in
                        OfferCard(
                            item: entry.item, creator: creator, kind: entry.kind, accent: accent, open: open,
                            reserveStatus: reserved, columnWidth: grid.cardWidth, isSingle: entries.count == 1
                        )
                        .disabled(readOnly)
                        .id(entry.id)
                    }
                }.scrollTargetLayout()
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .onGeometryChange(for: CGFloat.self) {
                $0.size.width
            } action: { width in
                if width > 0 { viewport = width }
            }
            .scrollTargetBehavior(.viewAligned)
            .scrollPosition(id: $leading, anchor: .leading)
            .scrollBounceBehavior(.basedOnSize, axes: .horizontal)
            .focusable(grid.last > 0)
            .onKeyPress(.leftArrow) { step(-1) }
            .onKeyPress(.rightArrow) { step(1) }
            .accessibilityIdentifier("profile-strip-" + group.rawValue)
            .onChange(of: grid.last) { _, last in
                if let leading, let index = entries.firstIndex(where: { $0.id == leading }), index > last {
                    self.leading = entries[last].id
                }
            }
            if !controlsOnTop && grid.last > 0 {
                let side = options["sliderNav"].string
                controls.frame(maxWidth: .infinity, alignment: side == "left" ? .leading : side == "right" ? .trailing : .center)
            }
        }
        .padding(.horizontal, 16)
        .onHover { hovered = $0 }
        .task(id: "\(options["autoplaySeconds"].number)-\(reduceMotion)-\(grid.last)-\(columnLimit ?? 0)") {
            let seconds = options["autoplaySeconds"].number
            guard !reduceMotion, (2...30).contains(seconds), grid.last > 0 else { return }
            while !Task.isCancelled {
                do { try await Task.sleep(for: .seconds(seconds)) } catch { return }
                if !hovered { _ = step(start == metrics.last ? -start : 1) }
            }
        }
    }
    private var controls: some View {
        HStack(spacing: 9) {
            Text(verbatim: "\(start + 1)–\(start + metrics.columns) / \(entries.count)")
                .font(.callout.monospacedDigit()).foregroundStyle(.secondary)
            arrow(-1, enabled: start > 0)
            arrow(1, enabled: start < metrics.last)
        }
    }
    private func arrow(_ delta: Int, enabled: Bool) -> some View {
        let size = options.points("sliderSize", 30)
        let shape = RoundedRectangle(cornerRadius: options.points("sliderRadius", 15))
        return Button {
            _ = step(delta)
        } label: {
            Image(systemName: delta < 0 ? "chevron.left" : "chevron.right")
                .font(.system(size: 12, weight: .semibold))
                .frame(width: size, height: size)
                .background(.primary.opacity(0.075), in: shape).contentShape(shape)
        }
        .buttonStyle(.plain).disabled(!enabled).opacity(enabled ? 1 : 0.38)
        .accessibilityLabel(delta < 0 ? "Zurück" : "Weiter")
        .accessibilityIdentifier(group.rawValue + (delta < 0 ? "-previous" : "-next"))
        .help(delta < 0 ? "Zurück" : "Weiter")
    }
    private func step(_ delta: Int) -> KeyPress.Result {
        let target = start + delta
        guard target >= 0 && target <= metrics.last else { return .ignored }
        withAnimation(reduceMotion ? nil : .easeOut(duration: 0.25)) { leading = entries[target].id }
        return .handled
    }
}

struct OfferArtwork: View {
    let photo: Photo?
    let membership: Bool
    @Environment(Session.self) private var session
    @State private var loaded: NSImage?
    @State private var loading = false
    static let passes = Bundle.main.url(forResource: "memberships", withExtension: "webp").flatMap {
        NSImage(contentsOf: $0)
    }
    static let shop = Bundle.main.url(forResource: "discover", withExtension: "webp").flatMap {
        NSImage(contentsOf: $0)
    }

    var body: some View {
        Rectangle().fill(.quaternary)
            .overlay {
                if let loaded {
                    FittedPhoto(image: loaded, crop: photo?.crop)
                } else if loading {
                    ProgressView().controlSize(.small)
                } else if let sample = membership ? Self.passes : Self.shop {
                    FittedPhoto(image: sample)
                }
            }
            .clipped()
            .accessibilityLabel(loaded == nil ? "" : photo?.alt ?? "")
            .accessibilityHidden(loaded == nil || photo?.alt == nil)
            .task(id: photo?.path) {
                loaded = nil
                loading = false
                guard let path = photo?.path else { return }
                loading = true
                let image = try? await session.api.image(path)
                guard !Task.isCancelled else { return }
                loaded = image
                loading = false
            }
    }
}
