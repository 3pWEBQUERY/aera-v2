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
                return files.fileExists(atPath: folder.appending(path: "index.html").path)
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

    private func directory(_ item: LibraryItem) -> URL? {
        guard let uuid = UUID(uuidString: item.id) else { return nil }
        return root.appending(path: uuid.uuidString, directoryHint: .isDirectory)
    }

    func article(_ item: LibraryItem) -> URL? {
        guard stored.contains(where: { $0.id == item.id && $0.updatedAt == item.updatedAt }) else { return nil }
        return directory(item)?.appending(path: "index.html")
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
            let stamp = item.updatedAt?.apiDate.map { String(Int($0.timeIntervalSince1970 * 1000)) }
            let bytes = try await api.data(Routes.query("/leseliste/offline/" + item.id, [("stand", stamp)]))
            guard var html = String(data: bytes, encoding: .utf8), html.contains("<main id=\"inhalt\">") else {
                throw APIError.unexpected
            }
            let pattern = try NSRegularExpression(pattern: #"<img src="(/v1/images/[A-Za-z0-9-]+/display)""#)
            let text = html as NSString
            let paths = pattern.matches(in: html, range: NSRange(location: 0, length: text.length)).map {
                text.substring(with: $0.range(at: 1))
            }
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
                html = html.replacingOccurrences(of: "src=\"\(path)\"", with: "src=\"\(name)\"")
            }
            guard generation == version else { throw CancellationError() }
            // Nur die statische Leseansicht bleibt offline verfügbar.
            html = html.replacingOccurrences(of: "</head>", with: "<style>main>a,main>p:has(>a[href^='/c/']){display:none}</style></head>")
            try Data(html.utf8).write(to: folder.appending(path: "index.html"), options: [.atomic, .completeFileProtection])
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
