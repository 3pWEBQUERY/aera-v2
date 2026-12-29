import SwiftUI

struct PageSection: View {
    @Binding var part: HomePart
    let draft: CreatorPageDraft
    let open: (PageSheet) -> Void
    @Binding var course: String?
    @State private var targeted = false
    @State private var folded = false

    var body: some View {
        let id = part.id
        let rows = draft.edits.layout.sections
        return VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 12) {
                Image(systemName: "line.3.horizontal").foregroundStyle(.secondary)
                    .padding(.vertical, 6).contentShape(Rectangle()).draggable(id)
                Image(systemName: part.kind.icon).foregroundStyle(Color.ovateo)
                TextField(
                    "Titel", text: $part.title,
                    prompt: Text(LocalizedStringKey(part.kind.title)).foregroundColor(.primary)
                )
                .font(.title3.bold()).textFieldStyle(.plain).help(LocalizedStringKey(part.kind.title))
                Toggle("Sichtbar", isOn: $part.visible).toggleStyle(.switch).controlSize(.small).fixedSize()
                HStack(spacing: 8) {
                    Button("Nach oben", systemImage: "arrow.up") { draft.edits.layout.move(id, by: -1) }
                        .disabled(rows.dropFirst().first?.id == id).help("Nach oben")
                    Button("Nach unten", systemImage: "arrow.down") { draft.edits.layout.move(id, by: 1) }
                        .disabled(rows.last?.id == id).help("Nach unten")
                    Button("Entfernen", systemImage: "trash", role: .destructive) { draft.remove(id) }.help("Entfernen")
                    Button("Details", systemImage: folded ? "chevron.right" : "chevron.down") { folded.toggle() }
                        .help("Details")
                }.labelStyle(.iconOnly).buttonStyle(.borderless).foregroundStyle(.secondary)
            }
            .contentShape(Rectangle())
            .dropDestination(for: String.self) { ids, _ in
                guard let first = ids.first else { return false }
                return draft.move(first, to: id)
            } isTargeted: {
                targeted = $0
            }
            if !folded {
                switch part.kind {
                case .offers:
                    PageFeatures(keys: ["memberships", "tips"], draft: draft)
                    collection(.tiers)
                    collection(.passes)
                case .shop:
                    PageFeatures(keys: ["shop"], draft: draft)
                    collection(.products)
                    collection(.bundles)
                case .posts:
                    PageFeatures(keys: ["posts"], draft: draft)
                    collection(.posts)
                    NavigationLink {
                        FanPreview(editing: true)
                    } label: {
                        Label("Beitragsansicht", systemImage: "square.grid.2x2")
                    }
                case .courses:
                    PageFeatures(keys: ["courses"], draft: draft)
                    collection(.courses)
                default:
                    HomeFields(part: $part, showTitle: false).textFieldStyle(.roundedBorder).controlSize(.large)
                }
            }
        }.padding(18).deskSurface(radius: 16, highlighted: targeted)
    }

    private func collection(_ key: StudioCatalog) -> some View {
        StudioCollection(key: key, draft: draft, open: open, course: $course)
    }
}

private struct PageFeatures: View {
    let keys: [String]
    let draft: CreatorPageDraft
    @Environment(Session.self) private var session
    @State private var pending = false
    @State private var issue: String?
    var body: some View {
        HStack(spacing: 20) {
            ForEach(keys, id: \.self) { key in
                if let row = draft.features.first(where: { $0["key"].string == key }) {
                    Toggle(
                        LocalizedStringKey(CreatorOptions.features[key] ?? key),
                        isOn: Binding(
                            get: { row["enabled"].bool },
                            set: { next in
                                pending = true
                                Task {
                                    defer { pending = false }
                                    await draft.save(session)
                                    guard !draft.dirty else { return }
                                    do {
                                        _ = try await session.api.record(
                                            "/creators/me/features/" + key.segment, .patch, ["enabled": next])
                                        await draft.load(session)
                                    } catch { issue = error.localizedDescription }
                                }
                            }
                        )
                    ).disabled(pending || !row["available"].bool)
                }
            }
            if pending { ProgressView().controlSize(.small) }
        }.toggleStyle(.switch).controlSize(.small).problem($issue)
    }
}

struct StudioCollection: View {
    let key: StudioCatalog
    let draft: CreatorPageDraft
    let open: (PageSheet) -> Void
    @Binding var course: String?

    @State private var viewport: CGFloat = 440
    private var cardWidth: CGFloat {
        let cols = max(1, min(items.count, Int((viewport + 12) / 212)))
        return min(330, max(176, (viewport + 12) / CGFloat(cols) - 12))
    }
    private var data: Record { draft.lists[key] ?? Record() }
    private var items: [Record] { data.items }
    private var newTitle: String {
        switch key {
        case .tiers: "Neue Stufe"
        case .products: "Neues Produkt"
        case .courses: "Neuer Kurs"
        case .posts: "Neuer Beitrag"
        case .bundles: "Neues Paket"
        case .wishlist: "Wunsch hinzufügen"
        case .passes: "Zeitpässe"
        }
    }
    private var needsCurrency: Bool { (key == .tiers || key == .products) && draft.currency == nil }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 12) {
                NavigationLink {
                    DeskDestination(area: key.area)
                } label: {
                    HStack(spacing: 6) {
                        Text(LocalizedStringKey(key.title)).fontWeight(.semibold)
                        Image(systemName: "chevron.right").font(.caption.bold())
                    }
                }.buttonStyle(.plain)
                Spacer()
                if key == .wishlist {
                    Menu("Weitere Aktionen") {
                        ForEach(key.area.topActions(data).dropFirst()) { action in
                            Button(LocalizedStringKey(action.title)) { open(.form(action)) }
                        }
                    }.fixedSize()
                }
                if key == .passes {
                    ForEach([24, 168], id: \.self) { duration in
                        if data.exists && !items.contains(where: { $0["hours"].number == duration }) {
                            Button {
                                edit(Record(["hours": duration, "status": "draft", "prices": []]))
                            } label: {
                                Label(duration == 24 ? "24 Stunden" : "7 Tage", systemImage: "plus")
                            }
                        }
                    }
                } else {
                    Button(LocalizedStringKey(newTitle), systemImage: "plus") {
                        if key == .bundles || key == .wishlist {
                            if let action = key.area.topActions(data).first { open(.form(action)) }
                        } else {
                            open(.edit(key, Record()))
                        }
                    }.disabled(needsCurrency || !data.exists)
                }
            }
            if !items.isEmpty {
                ScrollView(.horizontal) {
                    LazyHStack(spacing: 12) {
                        ForEach(Array(items.enumerated()), id: \.offset) { _, row in
                            Button {
                                edit(row)
                            } label: {
                                StudioPreviewTile(key: key, row: row, creator: draft.creator, width: cardWidth)
                            }.buttonStyle(.plain).disabled(row["status"].string == "blocked" || needsCurrency)
                                .help("Bearbeiten")
                        }
                    }.padding(.bottom, 5)
                }.onGeometryChange(for: CGFloat.self) {
                    $0.size.width
                } action: { width in
                    if width > 0 { viewport = width }
                }
            }
        }
    }

    private func edit(_ row: Record) {
        switch key {
        case .products, .tiers, .posts: open(.edit(key, row))
        case .courses: course = row.id
        case .passes, .bundles, .wishlist:
            if let action = key.area.rowActions(row, detail: row).first {
                open(.form(action))
            }
        }
    }
}

private struct StudioPreviewTile: View {
    let key: StudioCatalog
    let row: Record
    let creator: Record
    let width: CGFloat
    @State private var hovering = false
    private var title: String {
        if key == .passes { return "\(row["hours"].number) h" }
        return row.name.nonempty ?? "Ohne Titel"
    }
    private var image: Photo? {
        if let photo = row.offerPhoto { return photo }
        if key == .posts {
            for media in row["media"].array {
                let picture = media["media"]
                let id =
                    media["cover_media_id"].string.nonempty ?? (picture["kind"].string == "image" ? picture.id : "")
                if UUID(uuidString: id) != nil {
                    return Photo(url: "/v1/images/" + id + "/display", alt: nil)
                }
            }
        }
        return nil
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if key != .passes {
                Group {
                    if key == .posts || key == .wishlist {
                        Picture(photo: image, icon: key.area.icon)
                    } else {
                        OfferArtwork(photo: image, membership: key == .tiers)
                    }
                }.frame(height: min(140, width * 0.50)).clipped()
            }
            VStack(alignment: .leading, spacing: 5) {
                HStack {
                    Text(title).font(.headline).lineLimit(1)
                    Spacer()
                    Image(systemName: "pencil").foregroundStyle(.secondary)
                }
                HStack(spacing: 6) {
                    if let price = row.preferredPrice(for: creator) { Text(price.money).fontWeight(.medium) }
                    if row["status"].exists {
                        Text(LocalizedStringKey(row["status"].string == "draft" ? "Entwurf" : row.status))
                            .foregroundStyle(row["status"].string == "published" ? Color.green : .secondary)
                    } else if key == .wishlist {
                        Text(row["amount"].money)
                    }
                }.font(.callout).lineLimit(1)
            }.padding(12)
        }.frame(width: width).clipShape(.rect(cornerRadius: 12)).deskSurface(radius: 12, highlighted: hovering)
    }
}
