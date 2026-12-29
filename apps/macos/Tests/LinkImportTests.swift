import XCTest
@testable import Ovateo

@MainActor final class LinkImportTests: XCTestCase {
    func testAddressesFromClipboardAndText() throws {
        let html = """
        <html><body><a href="https://example.org/news?q=1&amp;b=2"><svg><title>Logo</title></svg><b>Neuigkeiten</b><br>Weitere Infos</a>
        <a href="https://www.instagram.com/mira/?ref=foo"><svg><title>My icon</title></svg></a>
        <a href="https://example.org/news?q=1&amp;b=2">Doppelt</a>
        <a href="https://app.linktr.ee/auth">Login</a><a href="javascript:alert(1)">Nein</a>
        <a href="https://user@site.org">Zugang</a><a href="mailto:test@example.org">Mail</a></body></html>
        """
        let links = LinkImport.html(Data(html.utf8))
        XCTAssertEqual(links.map(\.title), ["Neuigkeiten", "Instagram", "E-Mail"])
        XCTAssertEqual(links.map(\.network), [nil, "instagram", "email"])
        XCTAssertEqual(links.first?.url, "https://example.org/news?q=1&b=2")
        XCTAssertTrue(LinkImport.html(Data("<!ENTITY x SYSTEM 'file:///missing'>".utf8)).isEmpty)
        let text = LinkImport.text("""
            Mein Shop
            example.org/shop
            Musik — https://music.example.org/album.
            https://www.youtube.com/@neu
            https://www.youtube.com/watch?v=123
            https://example.org/shop
            https://wonderlink.de/creator
            https://beacons.ai/creator
            """)
        XCTAssertEqual(text.map(\.title), ["Mein Shop", "Musik", "YouTube", "YouTube"])
        XCTAssertEqual(text.map(\.network), [nil, nil, "youtube", nil])
        XCTAssertEqual(text.first?.url, "https://example.org/shop")
        XCTAssertEqual(LinkImport.networks.count, 31)
    }

    func testSelectedImportRoundTripAndUndo() throws {
        let id = UUID().uuidString.lowercased()
        let stamp = "2026-03-11T12:00:00Z"
        let page = Record(["updated_at": stamp, "sections": [
            ["kind": "header", "is_visible": true, "content": [String: String]()],
            ["kind": "socials", "is_visible": false, "id": id,
                "content": ["items": [["network": "email", "url": "mailto:mira@example.org"]]]],
            ["kind": "link", "is_visible": true, "content": ["title": "Blog", "url": "https://example.org/blog"]],
        ]])
        let action = try XCTUnwrap(DeskArea("Links", "/pages/links?slug=neu", "link").topActions(page).first)
        let root = action.fields()
        let sections = try XCTUnwrap(root.child("sections"))
        XCTAssertEqual(action.path, "/pages/links?slug=neu")
        XCTAssertTrue(LinkImport.present(sections).contains("https://example.org/blog"))
        XCTAssertThrowsError(try LinkImport.append(LinkImport.text("https://example.org/blog"), to: sections))
        let batch = try LinkImport.append(LinkImport.text("https://github.com/mira\nNeu https://example.org/neu"), to: sections)
        let payload = Record(try XCTUnwrap(action.payload(root)))
        XCTAssertEqual(payload["updated_at"].string, stamp)
        let rows = payload["sections"].array
        XCTAssertEqual(rows.map { $0["kind"].string }, ["header", "socials", "link", "link"])
        let old = try XCTUnwrap(rows.first { $0.id == id })
        XCTAssertFalse(old["is_visible"].bool)
        XCTAssertEqual(old["content"]["items"].array.map { $0["network"].string }, ["email", "github"])
        XCTAssertEqual(rows.dropFirst(2).first?["content"]["title"].string, "Neu")
        try LinkImport.append(LinkImport.text("https://example.org/later"), to: sections)
        batch.undo(in: sections)
        XCTAssertEqual(LinkImport.present(sections), Set(["https://example.org/blog", "https://example.org/later", "mailto:mira@example.org"]))
    }

    func testNoImportMayDisplaceAnExistingBlock() throws {
        let action = StudioAction(title: "Links", operation: "patch /pages/links", path: "/pages/links")
        let root = action.fields()
        let sections = try XCTUnwrap(root.child("sections"))
        let links = LinkImport.text((1...99).map { "https://example.org/\($0)" }.joined(separator: "\n"))
        XCTAssertEqual(links.count, 99)
        try LinkImport.append(links, to: sections)
        XCTAssertThrowsError(try LinkImport.append(LinkImport.text("mailto:mail@example.org"), to: sections))
        XCTAssertEqual(sections.children.count, 100)
        let profiles = LinkImport.text((1...21).map { "https://github.com/mira\($0)" }.joined(separator: "\n"))
        let empty = try XCTUnwrap(action.fields().child("sections"))
        XCTAssertThrowsError(try LinkImport.append(profiles, to: empty))
        XCTAssertTrue(empty.children.isEmpty)
    }

    func testBlockKindsMovementAndVisibility() throws {
        let action = StudioAction(title: "Links", operation: "patch /pages/links", path: "/pages/links")
        let root = action.fields()
        let sections = try XCTUnwrap(root.child("sections"))
        let kinds = sections.schema["item"]["choices"].array.map { $0["kind"].string }
        XCTAssertEqual(Set(kinds), Set(LinkPageBlocks.names.keys))
        XCTAssertNil(LinkPageBlocks.insert("posts", in: sections))
        let header = try XCTUnwrap(LinkPageBlocks.insert("header", in: sections))
        let posts = try XCTUnwrap(LinkPageBlocks.insert("posts", in: sections))
        let offers = try XCTUnwrap(LinkPageBlocks.insert("offers", in: sections))
        XCTAssertNil(LinkPageBlocks.insert("posts", in: sections))
        XCTAssertFalse(LinkPageBlocks.move(header.id, to: offers.id, in: sections))
        XCTAssertFalse(LinkPageBlocks.move(offers.id, to: header.id, in: sections))
        XCTAssertTrue(LinkPageBlocks.move(offers.id, to: posts.id, in: sections))
        posts.child("is_visible")?.flag = false
        let payload = Record(try XCTUnwrap(action.payload(root)))
        let rows = payload["sections"].array
        XCTAssertEqual(rows.map { $0["kind"].string }, ["header", "offers", "posts"])
        XCTAssertEqual(Set(rows.compactMap { UUID(uuidString: $0.id) }).count, 3)
        XCTAssertFalse(try XCTUnwrap(rows.last)["is_visible"].bool)
        sections.children.swapAt(0, 1)
        XCTAssertThrowsError(try action.payload(root))
    }
}

final class LanguageCatalogTests: XCTestCase {
    func testAllCatalogsHaveSameKeysAndFormatArguments() throws {
        func strings(_ language: String) throws -> [String: String] {
            let folder = try XCTUnwrap(Bundle.main.path(forResource: language, ofType: "lproj"))
            let file = URL(fileURLWithPath: folder).appendingPathComponent("Localizable.strings")
            let value = try PropertyListSerialization.propertyList(from: Data(contentsOf: file), format: nil)
            return try XCTUnwrap(value as? [String: String])
        }
        let de = try strings("de")
        XCTAssertGreaterThan(de.count, 2500)
        let regex = try NSRegularExpression(pattern: "%(?:@|lld|%)")
        func tokens(_ value: String) -> [String] {
            regex.matches(in: value, range: NSRange(value.startIndex..., in: value)).map {
                (value as NSString).substring(with: $0.range)
            }
        }
        for (code, _) in MacLanguage.options {
            let localized = try strings(code)
            XCTAssertEqual(Set(de.keys), Set(localized.keys))
            for (key, value) in localized {
                XCTAssertFalse(value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, key)
                XCTAssertEqual(tokens(value), tokens(try XCTUnwrap(de[key])), "\(code) \(key)")
            }
        }
        XCTAssertEqual(MacLanguage.label("Links importieren", Locale(identifier: "en_US")), "Import links")
        XCTAssertEqual(MacLanguage.label("100%% %@ %lld", Locale(identifier: "fr")), "100%% %@ %lld")
        XCTAssertEqual(MacLanguage.label("Nora · 100%%", Locale(identifier: "pt")), "Nora · 100%%")
        XCTAssertEqual(MacLanguage.text("%lld Beiträge", "en"), "%lld posts")
    }
}
