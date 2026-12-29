import Foundation
import Observation

/// Pro Sitzung genau eine geschützte Leseliste. Die API liefert nur lesbare, gemerkte Beiträge.
@MainActor @Observable final class OfflineShelf {
    private struct Manifest: Codable {
        let session: String
        var items: [LibraryItem]
    }
    private let root: URL
    private let files = FileManager.default
    private var marker: String?
    private var generation = 0
    private(set) var stored: [LibraryItem] = []
    private(set) var downloading = Set<String>()
    var error: String?

    init(root: URL = URL.applicationSupportDirectory.appending(path: "Offline", directoryHint: .isDirectory)) {
        self.root = root
    }

    private var index: URL { root.appending(path: "reading.json") }

    func restore(for marker: String) {
        guard self.marker != marker else { return }
        if let data = try? Data(contentsOf: index), let list = try? JSONDecoder().decode(Manifest.self, from: data),
           list.session == marker {
            stored = list.items.filter { item in
                guard let folder = directory(item) else { return false }
                return files.fileExists(atPath: folder.appending(path: "article.json").path)
            }
        } else { clear() }
        self.marker = marker
    }

    func clear() {
        generation += 1
        stored = []
        marker = nil
        downloading = []
        try? files.removeItem(at: root)
    }

    #if os(macOS)
    /// Drafts share the protected session directory and its logout/expiry cleanup.
    func linkDraftDirectory(create: Bool) throws -> URL {
        guard marker != nil else { throw APIError.expired }
        var folder = root.appending(path: "LinkDrafts", directoryHint: .isDirectory)
        if create && (!files.fileExists(atPath: folder.path) || !files.fileExists(atPath: index.path)) {
            try files.createDirectory(at: folder, withIntermediateDirectories: true,
                                      attributes: [.posixPermissions: 0o700])
            var flags = URLResourceValues()
            flags.isExcludedFromBackup = true
            try folder.setResourceValues(flags)
            try persist()
        }
        return folder
    }
    #endif

    private func directory(_ item: LibraryItem) -> URL? {
        guard let uuid = UUID(uuidString: item.id) else { return nil }
        return root.appending(path: uuid.uuidString, directoryHint: .isDirectory)
    }

    func article(_ item: LibraryItem) -> URL? {
        guard stored.contains(where: { $0.id == item.id && $0.updatedAt == item.updatedAt }) else { return nil }
        return directory(item)?.appending(path: "article.json")
    }

    private func persist() throws {
        guard let marker else { return }
        try JSONEncoder().encode(Manifest(session: marker, items: stored)).write(to: index, options: [.atomic, .completeFileProtection])
    }

    func reconcile(_ current: [LibraryItem]) {
        generation += 1
        for old in stored where !current.contains(where: { $0.id == old.id && $0.updatedAt == old.updatedAt }) {
            remove(old)
        }
    }

    func remove(_ item: LibraryItem) {
        if let folder = directory(item) { try? files.removeItem(at: folder) }
        stored.removeAll { $0.id == item.id }
        try? persist()
    }

    func save(_ item: LibraryItem, api: API) async {
        guard marker != nil, let folder = directory(item), downloading.insert(item.id).inserted else { return }
        defer { downloading.remove(item.id) }
        let version = generation
        do {
            let endpoint = Routes.query("/creators/" + item.creator.handle.segment + "/posts", [("slug", item.slug)])
            let page = try await api.record(endpoint)
            guard generation == version else { throw CancellationError() }
            guard let record = page.items.first(where: { $0.id == item.id }), record["has_access"].bool,
                  !record["blocks"].array.contains(where: { $0["is_locked"].bool }) else { throw APIError.rejected }
            let paths = record["media"].array.filter { $0["kind"].string == "image" }.map {
                "/v1/images/" + $0.id.segment + "/display"
            }
            var article = OfflineContent(title: record.name, author: item.creator.name,
                paragraphs: record["blocks"].array.compactMap { block in
                    guard let text = block["content"]["text"].string.nonempty else { return nil }
                    return .init(kind: block["kind"].string, text: text,
                                 spoiler: block["content"]["styles"].array.contains { $0["type"].string == "spoiler" })
                }, images: [])
            if article.paragraphs.isEmpty, let excerpt = record["excerpt"].string.nonempty {
                article.paragraphs.append(.init(kind: "paragraph", text: excerpt, spoiler: false))
            }
            guard !article.paragraphs.isEmpty || !paths.isEmpty else { throw APIError.unexpected }
            var cache = root
            try files.createDirectory(at: cache, withIntermediateDirectories: true, attributes: [.protectionKey: FileProtectionType.complete])
            var flags = URLResourceValues()
            flags.isExcludedFromBackup = true
            try cache.setResourceValues(flags)
            try files.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.protectionKey: FileProtectionType.complete])
            for (index, path) in paths.enumerated() {
                let data = try await api.data(path)
                guard generation == version else { throw CancellationError() }
                let name = "bild-\(index).jpg"
                try data.write(to: folder.appending(path: name), options: [.atomic, .completeFileProtection])
                article.images.append(name)
            }
            guard generation == version else { throw CancellationError() }
            try JSONEncoder().encode(article).write(to: folder.appending(path: "article.json"), options: [.atomic, .completeFileProtection])
            stored.removeAll { $0.id == item.id }
            stored.insert(item, at: 0)
            try persist()
        } catch {
            if version == generation {
                remove(item)
                if !Task.isCancelled { self.error = "Speichern fehlgeschlagen. " + error.localizedDescription }
            }
        }
    }
}
