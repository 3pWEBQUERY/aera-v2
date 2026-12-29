import SwiftUI
import XCTest

@testable import Ovateo

@MainActor final class CreatorHomeTests: XCTestCase {
    var page: Record {
        Record([
            "updated_at": "2026-06-07T08:09:10.000Z",
            "sections": [
                [
                    "id": UUID().uuidString, "kind": "header", "is_visible": true,
                    "content": [
                        "menu": [
                            ["kind": "about"], ["kind": "posts"],
                            ["kind": "link", "url": "https://example.org/", "title": "Portfolio"],
                        ]
                    ],
                ],
                [
                    "id": UUID().uuidString, "kind": "about", "is_visible": true,
                    "content": ["title": "Im Atelier", "text": "Neue Arbeiten"],
                ],
                [
                    "id": UUID().uuidString, "kind": "events", "is_visible": true,
                    "content": [
                        "items": [
                            ["title": "Vernissage", "date": "2026-05-01"],
                            ["title": "Ausstellung", "date": "2027-01-01"],
                        ]
                    ],
                ],
                [
                    "id": UUID().uuidString, "kind": "faq", "is_visible": true,
                    "content": [
                        "items": [["question": "Wann?", "answer": "Morgen"], ["question": "Wo?", "answer": ""]]
                    ],
                ],
                ["id": UUID().uuidString, "kind": "posts", "is_visible": false, "content": [:]],
                ["id": UUID().uuidString, "kind": "shop", "is_visible": true, "content": [:]],
            ],
        ])
    }
    func testPublishedPageAndMenuAvailability() throws {
        let home = HomeLayout(page)
        let data = Record([
            "funding_goal": ["title": "Ziel"], "wishlist": ["enabled": true, "suggestions": true],
            "recommendations": [["name": "Pia"]], "post_count": 2,
        ])
        let parts = home.published(data, now: try XCTUnwrap("2026-11-01T01:00:00Z".apiDate))
        XCTAssertEqual(parts.map(\.kind), [.goal, .wishlist, .about, .events, .faq, .recommendations])
        XCTAssertEqual(parts[3].entries.map(\.title), ["Ausstellung"])
        XCTAssertEqual(parts[4].entries.map(\.answer), ["Morgen"])
        XCTAssertEqual(home.menu(parts, banner: false).map(\.title), ["Im Atelier", "Portfolio"])
        XCTAssertEqual(home.missing, [.offers, .courses])
    }
    func testVisibilityOrderAndPreservingMetadata() throws {
        let seed = page
        var home = HomeLayout(seed)
        home.move(home.sections[1].id, by: -1)
        XCTAssertEqual(home.sections.first?.kind, .header)
        home.move(home.sections[2].id, by: -1)
        home.hidden = true
        let data = Record(try home.body())
        XCTAssertTrue(JSONSerialization.isValidJSONObject(data.raw))
        XCTAssertEqual(data["updated_at"].string, seed["updated_at"].string)
        let rows = data["sections"].array
        XCTAssertEqual(rows[1].id, seed["sections"].array[2].id)
        XCTAssertEqual(rows[1]["content"]["items"].array[0]["date"].string, "2026-05-01")
        XCTAssertEqual(rows[0]["content"]["menu"].array.count, 3)
        XCTAssertTrue(rows[0]["content"]["menu_hidden"].bool)
        XCTAssertTrue(home.menu(home.sections, banner: true).isEmpty)
        home.hidden = false
        home.automatic = true
        XCTAssertNil(Record(try home.body())["sections"].array.first?["content"].object["menu"])
        XCTAssertTrue(home.menu(home.sections, banner: false).isEmpty)
        XCTAssertEqual(home.menu(home.sections, banner: true).first?.kind, .start)
    }
    func testRejectUnknownContentAndUnsafeOrDuplicateTargets() throws {
        var home = HomeLayout(page)
        home.tabs.append(HomeTab(.about))
        XCTAssertThrowsError(try home.body())
        home.tabs.removeLast()
        home.tabs.append(HomeTab(.link, title: "Test", url: "javascript:alert(1)"))
        XCTAssertThrowsError(try home.body())
        home.tabs.removeLast()
        home.sections.append(HomePart(.about))
        XCTAssertThrowsError(try home.body())
        XCTAssertThrowsError(
            try HomeLayout(Record(["updated_at": "now", "sections": [["kind": "new_feature"]]])).body())
        XCTAssertEqual(try HomeTab(.link, title: "Web", url: "example.com/a").data()["url"], "https://example.com/a")
        XCTAssertThrowsError(try HomeTab(.link, title: "Web", url: "file:///private/test.png").data())
    }
    func testPhotoClampingAndAnchorDrag() throws {
        let crop = CreatorImageCrop(Record(["x": 0, "y": 115, "zoom": 500]))
        XCTAssertEqual(crop.y, 100)
        XCTAssertEqual(crop.zoom, 400)
        let drag = CreatorImageCrop().moved(
            CGSize(width: 25, height: 25), image: CGSize(width: 200, height: 100),
            frame: CGSize(width: 100, height: 100))
        XCTAssertEqual(drag.x, 25, accuracy: 0.01)
        XCTAssertEqual(drag.y, 50)
        XCTAssertEqual(Record(drag.payload)["zoom"].number, 100)
        XCTAssertEqual(try Record(drag.payload).decode(Photo.Crop.self), drag.crop)
    }
    func testHomeWindowsAndPublicProfile() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        let data = page
        let pageJSON = String(decoding: try data.data(), as: UTF8.self)
        transport.responses["/v1/pages/home"] = pageJSON
        transport.responses["/v1/creators/me"] = TestTransport.creator
        transport.responses["/v1/creators/lina"] =
            "{\"creator\":" + TestTransport.creator + ",\"page\":" + pageJSON + ",\"post_count\":1}"
        await session.verify()
        let profile = try CreatorProfile.read(
            Record(data: Data(transport.responses["/v1/creators/lina"]!.utf8)), fallback: nil)
        let window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 815, height: 680), styleMask: [.titled, .resizable],
            backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        defer { window.close() }
        let screens = [
            AnyView(HomeStudio()), AnyView(HomeEditor(data) { _ in }), AnyView(StudioProfile()),
            AnyView(CreatorView(original: profile.creator)),
        ]
        for screen in screens {
            let view = NSHostingView(
                rootView: NavigationStack { screen }.environment(session).environment(MacNavigation()).environment(
                    Community(api: session.api, shelf: session.shelf)))
            window.contentView = view
            view.layoutSubtreeIfNeeded()
            try await Task.sleep(for: .milliseconds(100))
            XCTAssertGreaterThan(view.bounds.height, 450)
            XCTAssertLessThanOrEqual(view.bounds.width, 815)
        }
        XCTAssertFalse(transport.calls.contains { $0.method == .patch })
    }
}
