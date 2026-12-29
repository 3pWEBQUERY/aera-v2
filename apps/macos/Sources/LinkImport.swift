import Foundation

enum LinkImport {
    struct Network {
        let key: String
        let name: String
        let base: String
        let pattern: String
    }

    struct Found: Identifiable, Equatable {
        var title: String
        let url: String
        let network: String?
        var id: String { url }
    }

    private static let services = [
        "linktr.ee", "linktree.com", "wonderlink.de", "wonder.link", "beacons.ai", "beacons.page",
        "link.me", "lnk.bio", "bio.link", "campsite.bio", "taplink.cc", "taplink.at", "carrd.co",
    ]

    private static func address(_ input: String) -> URL? {
        var value = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard value.utf16.count <= 2000, !value.contains("\\"),
            value.rangeOfCharacter(from: .controlCharacters) == nil,
            !value.hasPrefix("/"), !value.hasPrefix("#")
        else { return nil }
        if value.range(of: #"^[a-zA-Z][\w+.-]*:"# , options: .regularExpression) == nil ||
            value.range(of: #"^[^/:]+:\d+"#, options: .regularExpression) != nil {
            value = "https://" + value
        }
        guard var parts = URLComponents(string: value),
            let scheme = parts.scheme?.lowercased(), ["https", "http"].contains(scheme),
            let host = parts.host?.lowercased(), host.contains("."), !host.hasPrefix("."),
            !host.hasSuffix("."), parts.user == nil, parts.password == nil,
            !services.contains(where: { host == $0 || host.hasSuffix("." + $0) })
        else { return nil }
        parts.scheme = scheme
        parts.host = host
        if parts.path.isEmpty { parts.path = "/" }
        if parts.port == (scheme == "http" ? 80 : 443) { parts.port = nil }
        guard let url = parts.url, url.absoluteString.utf16.count <= 2000 else { return nil }
        return url
    }

    private static func tidy(_ rows: [(String, String)]) -> [Found] {
        var seen = Set<String>()
        var found: [Found] = []
        for (rawTitle, rawURL) in rows {
            let input = rawURL.trimmingCharacters(in: .whitespacesAndNewlines)
            let mail = input.lowercased().hasPrefix("mailto:") ? String(input.dropFirst(7)) : input
            if !mail.contains("/"), !mail.contains(":"), mail.utf16.count < 1994,
                mail.rangeOfCharacter(from: CharacterSet(charactersIn: "<>\"")) == nil,
                let url = LinkElements.mailto(mail) {
                if seen.insert(url.absoluteString).inserted {
                    found.append(.init(title: "E-Mail", url: url.absoluteString, network: "email"))
                }
                continue
            }
            guard let url = address(input), seen.insert(url.absoluteString).inserted else { continue }
            let host = (url.host ?? "").replacingOccurrences(of: #"^www\."#, with: "", options: .regularExpression)
            let network = networks.first { host.range(of: $0.pattern, options: .regularExpression) != nil }
            var title = rawTitle.split(whereSeparator: \.isWhitespace).joined(separator: " ")
            var profile: String?
            if title.isEmpty, let network, !network.base.isEmpty, let base = URL(string: network.base) {
                func bare(_ u: URL) -> String {
                    let name = (u.host ?? "").replacingOccurrences(of: #"^(www|m)\."#, with: "", options: .regularExpression)
                    return name + u.path(percentEncoded: true)
                }
                let prefix = bare(base)
                let value = bare(url).replacingOccurrences(of: #"/$"#, with: "", options: .regularExpression)
                if value.hasPrefix(prefix), value.count > prefix.count, !value.dropFirst(prefix.count).contains("/") {
                    profile = network.key
                }
            }
            if title.isEmpty { title = network?.name ?? host }
            title = String(title.prefix(maxTitle))
            while title.utf16.count > maxTitle { title.removeLast() }
            guard !title.isEmpty else { continue }
            found.append(.init(title: title, url: url.absoluteString, network: profile))
        }
        return found
    }

    static func text(_ input: String) -> [Found] {
        guard input.utf8.count <= 2_000_000 else { return [] }
        var above = ""
        var rows: [(String, String)] = []
        let trim = CharacterSet.whitespacesAndNewlines.union(CharacterSet(charactersIn: ":–—|-"))
        for line in input.components(separatedBy: .newlines) {
            let range = line.range(of: #"(https?://|mailto:)\S+"#, options: [.regularExpression, .caseInsensitive])
            let rest = (range.map { line.replacingCharacters(in: $0, with: "") } ?? line)
                .trimmingCharacters(in: trim)
            if let range {
                let url = String(line[range]).replacingOccurrences(of: #"[),.;]+$"#, with: "", options: .regularExpression)
                rows.append((rest.isEmpty ? above : rest, url))
            } else if rest.range(of: #"^\S+\.[a-zA-Z]{2,}(/\S*)?$"#, options: .regularExpression) != nil {
                rows.append((above, rest))
            } else {
                above = rest
                continue
            }
            above = ""
        }
        return tidy(rows)
    }

    // Parse clipboard markup as inert data. Never render it or fetch its linked resources.
    static func html(_ data: Data) -> [Found] {
        guard data.count <= 2_000_000, let html = String(data: data, encoding: .utf8),
            html.range(of: #"<!\s*ENTITY"#, options: [.caseInsensitive, .regularExpression]) == nil,
            let doc = try? XMLDocument(xmlString: html, options: [.documentTidyHTML, .nodeLoadExternalEntitiesNever]),
            let anchors = try? doc.nodes(forXPath: "//a[@href]")
        else { return [] }
        return tidy(anchors.compactMap { node -> (String, String)? in
            guard let link = node as? XMLElement, let url = link.attribute(forName: "href")?.stringValue else { return nil }
            let texts = try? link.nodes(forXPath: ".//text()[not(ancestor::script or ancestor::style or ancestor::svg)]")
            let title = texts?.compactMap { $0.stringValue?.trimmingCharacters(in: .whitespacesAndNewlines).nonempty }.first
            return (title ?? "", url)
        })
    }

    static func present(_ sections: StudioField) -> Set<String> {
        var result = Set<String>()
        for section in sections.children {
            guard let content = section.child("content") else { continue }
            for item in [content] + (content.child("items")?.children ?? []) {
                guard let url = item.child("url")?.text.nonempty else { continue }
                result.insert(address(url)?.absoluteString ?? url)
            }
        }
        return result
    }
}

extension LinkImport {
    struct Batch {
        let blocks: Set<UUID>
        let profiles: Set<UUID>
        let addedSocial: UUID?
        let previousEnabled: Bool

        func undo(in sections: StudioField) {
            // Keep all other edits made since import, including new profiles in the same row.
            for row in sections.children where row.text == "socials" {
                guard let items = row.child("content")?.child("items") else { continue }
                items.children.removeAll { profiles.contains($0.id) }
            }
            sections.children.removeAll { row in
                blocks.contains(row.id) || (row.id == addedSocial && row.text == "socials" &&
                    row.child("content")?.child("items")?.children.isEmpty == true)
            }
            sections.enabled = previousEnabled || !sections.children.isEmpty
            sections.edited = true
        }
    }

    static func validate(_ choices: [Found], in sections: StudioField) throws {
        guard !choices.isEmpty else { throw EditFailure("Wähle mindestens einen Link aus.") }
        let urls = Set(choices.map(\.url))
        guard urls.count == choices.count, urls.isDisjoint(with: present(sections)) else {
            throw EditFailure("Mindestens eine Adresse ist bereits auf der Seite.")
        }
        let profileCount = choices.filter { $0.network != nil }.count
        let social = sections.children.first { $0.text == "socials" }
        let count = social?.child("content")?.child("items")?.children.count ?? 0
        guard count + profileCount <= maxProfiles else {
            throw EditFailure("Es sind höchstens 20 soziale Profile möglich.")
        }
        let newRows = choices.count - profileCount + (profileCount > 0 && social == nil ? 1 : 0)
            + (sections.children.isEmpty ? 1 : 0)
        guard sections.children.count + newRows <= maxBlocks else {
            throw EditFailure("Die Seite darf höchstens 100 Bausteine enthalten.")
        }
        guard choices.allSatisfy({ !$0.title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty &&
            $0.title.utf16.count <= maxTitle }) else {
            throw EditFailure("Gib jedem Link einen Titel mit bis zu 80 Zeichen.")
        }
    }

    @discardableResult static func append(_ choices: [Found], to sections: StudioField) throws -> Batch {
        try validate(choices, in: sections)
        let before = sections.enabled
        func newRow(_ kind: String, content: [String: Any]) -> StudioField {
            let row = StudioField(sections.schema["item"], Record([
                "kind": kind, "id": UUID().uuidString.lowercased(), "is_visible": true, "content": content,
            ]), path: sections.path, key: sections.key)
            row.parent = sections
            return row
        }
        let profiles: [[String: String]] = choices.compactMap { item in
            guard let network = item.network else { return nil }
            return ["network": network, "url": item.url]
        }
        var addedSocial: UUID?
        var addedProfiles = Set<UUID>()
        if sections.children.isEmpty {
            sections.children.append(newRow("header", content: [:]))
        }
        if !profiles.isEmpty {
            let existing = sections.children.first { $0.text == "socials" }
            let social = existing ?? newRow("socials", content: ["items": []])
            guard let items = social.child("content")?.child("items") else {
                throw EditFailure("Die Profilreihe konnte nicht geladen werden.")
            }
            if existing == nil {
                addedSocial = social.id
                sections.children.insert(social, at: sections.children.first?.text == "header" ? 1 : 0)
            }
            for profile in profiles {
                let child = StudioField(items.schema["item"], Record(profile), path: sections.path, key: "items")
                child.parent = items
                items.children.append(child)
                addedProfiles.insert(child.id)
            }
            items.enabled = true
            items.edited = true
        }
        let links = choices.filter { $0.network == nil }.map {
            newRow("link", content: ["title": $0.title.trimmingCharacters(in: .whitespacesAndNewlines), "url": $0.url])
        }
        let position = sections.children.firstIndex { !["header", "socials"].contains($0.text) } ?? sections.children.count
        sections.children.insert(contentsOf: links, at: position)
        sections.enabled = true
        sections.edited = true
        return Batch(blocks: Set(links.map(\.id)), profiles: addedProfiles, addedSocial: addedSocial, previousEnabled: before)
    }
}
