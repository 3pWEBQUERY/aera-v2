import SwiftUI

struct Picture: View {
    let photo: Photo?
    var icon = "photo"
    var initials: String?
    @Environment(Session.self) private var session
    @State private var image: UIImage?

    var body: some View {
        Rectangle().fill(Color.ovateo.opacity(0.09))
            .overlay {
                if let image { FittedPhoto(image: image, crop: URL(string:photo?.url ?? "")?.lastPathComponent == "avatar" ? nil : photo?.crop) }
                else if let initials {
                    Text(initials.split(separator: " ").prefix(2).compactMap(\.first).map(String.init).joined().uppercased())
                        .font(.headline.bold()).foregroundStyle(Color.ovateo)
                } else { Image(systemName: icon).font(.title2).foregroundStyle(Color.ovateo) }
            }.clipped().accessibilityLabel(photo?.alt ?? "").accessibilityHidden(photo?.alt == nil)
            .task(id: photo?.path) {
                image = nil
                guard let path = photo?.path else { return }
                image = try? await session.api.image(path)
            }
    }
}

/// The feed reserves space while loading, then uses the photo's original proportions.
struct ContentPhoto: View {
    let photo: Photo
    @Environment(Session.self) private var session
    @State private var image: UIImage?
    @State private var unavailable = false

    var body: some View {
        Group {
            if let image {
                Image(uiImage: image).resizable().scaledToFit()
                    .frame(maxWidth: .infinity)
            } else if unavailable {
                Label("Bild nicht verfügbar", systemImage: "photo")
                    .font(.footnote).foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, minHeight: 64)
            } else {
                Color.clear.aspectRatio(1.6, contentMode: .fit).overlay { ProgressView() }
            }
        }
        .accessibilityLabel(photo.alt?.nonempty ?? "Bild")
        .task(id: photo.path) {
            image = nil
            unavailable = false
            guard let path = photo.path else { unavailable = true; return }
            do {
                let result = try await session.api.image(path)
                if !Task.isCancelled { image = result }
            } catch {
                if !Task.isCancelled { unavailable = true }
            }
        }
    }
}

struct FittedPhoto: View {
    let image: UIImage
    var crop: Photo.Crop?
    var body: some View {
        GeometryReader { proxy in
            let rect = proxy.size
            let scale = max(rect.width / max(1, image.size.width), rect.height / max(1, image.size.height))
                * min(4, max(1, (crop?.zoom ?? 100) / 100))
            let width = image.size.width * scale
            let height = image.size.height * scale
            let x = min(100, max(0, crop?.x ?? 50)) / 100
            let y = min(100, max(0, crop?.y ?? 50)) / 100
            Image(uiImage: image).resizable().frame(width: width, height: height)
                .offset(x: (rect.width - width) * x, y: (rect.height - height) * y)
        }.clipped()
    }
}

struct Avatar: View {
    var creator: Creator
    var size: CGFloat = 44
    var body: some View {
        Picture(photo: creator.avatar, initials: creator.name)
            .frame(width: size, height: size).clipShape(Circle())
            .overlay(alignment: .bottomTrailing) {
                if creator.online == true {
                    Circle().fill(.green).frame(width: 12, height: 12)
                        .overlay(Circle().stroke(Color(uiColor: .systemBackground), lineWidth: 2))
                        .accessibilityLabel("Online")
                }
            }
    }
}

struct CreatorStrip: View {
    let creators: [Creator]
    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            LazyHStack(alignment: .top, spacing: 12) {
                ForEach(creators) { creator in
                    NavigationLink(value: creator) {
                        VStack(spacing: 7) {
                            Avatar(creator: creator, size: 60).padding(3)
                                .overlay(Circle().stroke(Color.ovateo.opacity(0.4), lineWidth: 1.5))
                            Text(creator.name).font(.caption.weight(.medium)).lineLimit(1)
                        }.frame(width: 78)
                    }.buttonStyle(.plain)
                }
            }.padding(.horizontal, 1).padding(.vertical, 3)
        }
    }
}

struct Chip: View {
    let title: String
    let selected: Bool
    var action: () -> Void
    var body: some View {
        Button(action: action) {
            Text(title).font(.subheadline.weight(.medium)).padding(.horizontal, 15).padding(.vertical, 9)
                .foregroundStyle(selected ? Color(uiColor: .systemBackground) : .primary)
                .background(selected ? Color.primary : Color.clear, in: Capsule())
                .overlay(Capsule().strokeBorder(Color.primary.opacity(selected ? 0 : 0.18), lineWidth: 1))
                .frame(minHeight: 44)
        }.buttonStyle(.plain).accessibilityAddTraits(selected ? .isSelected : [])
    }
}

struct EmptyPanel: View {
    let icon: String
    let title: String
    let detail: String
    var body: some View {
        VStack(spacing: 12) {
            Image(systemName: icon).font(.system(size: 29, weight: .medium)).foregroundStyle(Color.ovateo)
                .frame(width: 66, height: 66).background(Color.ovateo.opacity(0.09), in: Circle())
            Text(title).font(.title3.bold())
            Text(detail).font(.subheadline).foregroundStyle(.secondary)
        }.multilineTextAlignment(.center).padding(26).frame(maxWidth: .infinity)
    }
}

struct Retry: View {
    let error: String
    let action: () async -> Void
    var body: some View {
        VStack(spacing: 12) {
            #if os(macOS)
            MacMessage(error).font(.subheadline).foregroundStyle(.secondary).multilineTextAlignment(.center)
            #else
            Text(error).font(.subheadline).foregroundStyle(.secondary).multilineTextAlignment(.center)
            #endif
            Button("Erneut versuchen") { Task { await action() } }.buttonStyle(.bordered)
        }.padding().frame(maxWidth: .infinity)
    }
}

extension View {
    func memberSurface() -> some View {
        listStyle(.plain)
            .scrollContentBackground(.hidden)
            .background(Color(uiColor: .systemBackground))
    }
    func canvas() -> some View {
        frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color(uiColor: .systemBackground))
    }
    func fullWidthMediaRow() -> some View {
        listRowInsets(EdgeInsets())
            .listRowSeparator(.hidden)
    }
}

@MainActor @Observable final class Paged<Item: Decodable & Identifiable> {
    private(set) var items: [Item] = []
    private(set) var cursor: String?
    private(set) var types: [String]?
    private(set) var loading = false
    private(set) var loaded = false
    private(set) var error: String?
    private var current: String?
    private var generation = 0

    func fetch(_ api: API, path: String, more: Bool = false, debounce: Bool = false) async {
        if more && (loading || cursor == nil || current != path) { return }
        generation += 1
        let version = generation
        if current != path {
            items = []
            loaded = false
            cursor = nil
            current = path
        }
        error = nil
        loading = true
        defer { if version == generation { loading = false } }
        do {
            if debounce { try await Task.sleep(for: .milliseconds(260)) }
            var address = path
            if more, let cursor {
                #if os(macOS)
                // A linked page may already supply the first cursor.
                var components = URLComponents(string: path)
                var filters = components?.queryItems?.filter { $0.name != "cursor" } ?? []
                filters.append(URLQueryItem(name: "cursor", value: cursor))
                components?.queryItems = filters
                address = components?.string?.replacingOccurrences(of: "+", with: "%2B") ?? path
                #else
                address += (path.contains("?") ? "&" : "?") + String(Routes.query("", [("cursor", cursor)]).dropFirst())
                #endif
            }
            let page: Page<Item> = try await api.get(address)
            guard version == generation else { return }
            var seen = Set((more ? items : []).map(\.id))
            items = (more ? items : []) + page.items.filter { seen.insert($0.id).inserted }
            self.cursor = page.nextCursor
            if let types = page.types { self.types = types }
            loaded = true
        } catch {
            if version == generation && !Task.isCancelled { self.error = error.localizedDescription }
        }
    }
}

struct PageEnd<Item: Decodable & Identifiable>: View {
    let page: Paged<Item>
    let path: String
    @Environment(Session.self) private var session
    var body: some View {
        if let error = page.error {
            Retry(error: error) { await page.fetch(session.api, path: path, more: page.cursor != nil) }
        } else if page.loading {
            ProgressView().frame(maxWidth: .infinity).padding()
        } else if page.cursor != nil {
            Button("Mehr laden") { Task { await page.fetch(session.api, path: path, more: true) } }
                .buttonStyle(.bordered).frame(maxWidth: .infinity)
        }
    }
}

struct BookmarkButton: View {
    @Environment(Session.self) private var session
    let id: String
    @Environment(Community.self) private var community
    var body: some View {
        let saved = community.saved.contains { $0.id == id }
        Button {
            #if os(macOS)
            guard session.member != nil else { session.signInPage = .email; return }
            #endif
            Task {
                await community.toggleBookmark(id)
                #if os(macOS)
                if !saved, let item = community.saved.first(where: { $0.id == id }) {
                    await session.shelf.cacheReadingList([item], api: session.api)
                }
                #endif
            }
        } label: {
            Image(systemName: saved ? "bookmark.fill" : "bookmark")
                .frame(width: 40, height: 44).foregroundStyle(saved ? Color.ovateo : Color.secondary)
        }
        .disabled(community.pending.contains(id))
        .buttonStyle(.plain)
        .accessibilityLabel(saved ? "Von Leseliste entfernen" : "Zur Leseliste hinzufügen")
    }
}

struct FollowButton: View {
    let creator: Creator
    @Environment(Community.self) private var community
    @Environment(Session.self) private var session
    @State private var confirm = false
    var body: some View {
        if session.member?.creatorId != creator.id {
            let follows = community.following(creator)
            Button {
                #if os(macOS)
                guard session.member != nil else { session.signInPage = .email; return }
                #endif
                if follows { confirm = true }
                else { Task { await community.follow(creator, active: true) } }
            } label: {
                HStack(spacing: 6) {
                    if community.pending.contains(creator.id) { ProgressView().controlSize(.small) }
                    else { Image(systemName: follows ? "checkmark" : "plus") }
                    Text(follows ? "Gefolgt" : "Folgen")
                }
                .font(.subheadline.bold()).padding(.horizontal, 15).padding(.vertical, 10)
                .background(follows ? Color.clear : Color.ovateo, in: Capsule())
                .overlay(Capsule().strokeBorder(Color.primary.opacity(follows ? 0.18 : 0), lineWidth: 1))
                .foregroundStyle(follows ? Color.primary : Color(uiColor: .systemBackground))
                .frame(minHeight: 44)
            }
            .buttonStyle(.plain)
            .disabled(community.pending.contains(creator.id))
            .confirmationDialog("\(creator.name) nicht mehr folgen?", isPresented: $confirm, titleVisibility: .visible) {
                Button("Entfolgen", role: .destructive) { Task { await community.follow(creator, active: false) } }
                Button("Abbrechen", role: .cancel) {}
            } message: { Text("Eine bestehende bezahlte Mitgliedschaft bleibt erhalten.") }
        }
    }
}

struct DateLabel: View {
    let value: String
    var body: some View {
        if let date = value.apiDate {
            Text(date, format: .dateTime.day().month(.abbreviated).year()).font(.caption).foregroundStyle(.secondary)
        }
    }
}
