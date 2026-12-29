import CryptoKit
import Foundation

/// The wire payload rejects incomplete URLs and omits disabled fields. Keep their editor
/// state locally, but always reconstruct fields and validation rules from the app's schema.
struct LinkDraftArchive: Codable {
    struct Field: Codable {
        let key: String
        let type: String
        let enabled: Bool
        let edited: Bool
        let text: String
        let flag: Bool
        let date: Date?
        let children: [Field]

        init(_ value: LinkStudioSnapshot) {
            key = value.field.key
            type = value.field.type
            enabled = value.enabled
            edited = value.edited
            text = value.text
            flag = value.flag
            date = value.field.isDate ? value.date : nil
            children = value.children.map(Self.init)
        }

        func apply(to field: StudioField) throws {
            guard field.key == key, field.type == type else { throw APIError.unexpected }
            if field.schema["fixed"].exists { return }
            if type == "variant" {
                guard field.variants.contains(where: { $0["kind"].string == text }) else { throw APIError.unexpected }
                if field.text != text { field.choose(text) }
            }
            field.text = text
            field.enabled = enabled
            field.edited = edited
            field.flag = flag
            if let date { field.date = date }
            if type == "array" {
                let limit = field.schema["maxItems"].number
                guard children.count <= (limit > 0 ? limit : 1000) else { throw APIError.unexpected }
                field.children = try children.map { child in
                    let node = StudioField(field.schema["item"], Record(), path: field.path, key: field.key)
                    node.parent = field
                    try child.apply(to: node)
                    return node
                }
            } else {
                for child in children {
                    guard let node = field.child(child.key) else { throw APIError.unexpected }
                    try child.apply(to: node)
                }
            }
        }
    }

    let format: Int
    let revision: UUID
    let serverVersion: String
    let fields: [Field]

    init(version: String, changes: [LinkStudioSnapshot]) {
        format = 1
        revision = UUID()
        serverVersion = version
        fields = changes.map(Field.init)
    }

    func restore(in root: StudioField) throws {
        guard format == 1, !fields.isEmpty else { throw APIError.unexpected }
        // A damaged or outdated record must not partially replace a working form.
        let original = LinkStudioSnapshot(root)
        do {
            for item in fields {
                guard item.key != "updated_at", let field = root.child(item.key) else { throw APIError.unexpected }
                try item.apply(to: field)
            }
        } catch {
            original.restore()
            throw error
        }
    }
}

@MainActor final class LinkDraftFile {
    private let shelf: OfflineShelf
    private let name: String
    private var revision: UUID?

    init?(shelf: OfflineShelf, scope: DeskScope, slug: String) {
        guard scope.isOwner, let user = scope.userID?.nonempty, let owner = scope.ownerID?.nonempty,
              slug.isEmpty || LinkStudioRoute.valid(slug) else { return nil }
        self.shelf = shelf
        // Never interpolate a server identifier into a filesystem path.
        let key = Data([user, owner, slug].joined(separator: "\0").utf8)
        name = SHA256.hash(data: key).map { String(format: "%02x", $0) }.joined() + ".json"
    }

    private func current(_ url: URL) throws -> LinkDraftArchive? {
        guard FileManager.default.fileExists(atPath: url.path) else { return nil }
        let info = try url.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey, .isSymbolicLinkKey])
        guard info.isSymbolicLink != true, info.isRegularFile == true, let size = info.fileSize,
              size <= 8_388_608 else { throw APIError.unexpected }
        return try JSONDecoder().decode(LinkDraftArchive.self, from: Data(contentsOf: url))
    }

    func read() throws -> LinkDraftArchive? {
        let file = try shelf.linkDraftDirectory(create: false).appending(path: name)
        let contents = try current(file)
        revision = contents?.revision
        return contents
    }

    func replace(with archive: LinkDraftArchive?) throws {
        if archive == nil && revision == nil { return }
        let file = try shelf.linkDraftDirectory(create: archive != nil).appending(path: name)
        // A late save from the previous editor must not erase a newer local edit.
        guard try current(file)?.revision == revision else { throw APIError.rejected }
        if let archive {
            let data = try JSONEncoder().encode(archive)
            guard data.count <= 8_388_608 else { throw APIError.rejected }
            try data.write(to: file, options: [.atomic, .completeFileProtection])
        } else {
            try FileManager.default.removeItem(at: file)
        }
        revision = archive?.revision
    }
}
