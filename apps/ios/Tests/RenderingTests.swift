import SwiftUI
import XCTest
@testable import Ovateo

/// Alle Daten stammen aus dem Testtarget. Kein Testzugang oder eigener Anmeldemodus im App-Build.
@MainActor final class RenderingTests: XCTestCase {
    func testMemberScreens() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        await session.verify()
        let member = try XCTUnwrap(session.member)
        let community = Community(api: session.api, shelf: session.shelf)
        await community.reload()
        guard let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first else {
            throw XCTSkip("Eine aktive iOS-Szene ist für die Ansichtstests erforderlich.")
        }
        let window = UIWindow(windowScene: scene)
        let previous = scene.windows.first(where: \.isKeyWindow)
        defer { window.isHidden = true; previous?.makeKeyAndVisible() }
        let creator = Creator(id: "c", handle: "lina", name: "Lina Keller")
        let cases: [(String, AnyView, String)] = [
            ("Übersicht", AnyView(MemberTabs(user: member, api: session.api, shelf: session.shelf)), "/v1/feed?limit=10"),
            ("Entdecken", AnyView(NavigationStack { DiscoveryView() }), "/v1/creators?limit=24"),
            ("Creator", AnyView(NavigationStack { CreatorView(original: creator) }), "/v1/creators/lina"),
            ("Bibliothek", AnyView(NavigationStack { LibraryView() }), "/v1/library?limit=24"),
            ("Postfach", AnyView(NavigationStack { InboxView() }.environment(\.scenePhase, .active)), "/v1/conversations?as=fan&filter=all&groups=1&limit=24"),
            ("Profil", AnyView(NavigationStack { ProfileView(user: member) }), "/v1/me")
        ]
        for (index, page) in cases.enumerated() {
            let controller = UIHostingController(rootView: page.1.environment(session).environment(community).tint(.ovateo))
            window.rootViewController = controller
            window.overrideUserInterfaceStyle = index.isMultiple(of: 2) ? .light : .dark
            window.makeKeyAndVisible()
            controller.view.layoutIfNeeded()
            try await Task.sleep(for: .milliseconds(450))
            XCTAssertTrue(transport.calls.contains { $0.path == page.2 }, page.0)
            let image = UIGraphicsImageRenderer(bounds: window.bounds).image { _ in
                window.drawHierarchy(in: window.bounds, afterScreenUpdates: true)
            }
            let attachment = XCTAttachment(image: image)
            attachment.name = page.0
            attachment.lifetime = .keepAlways
            add(attachment)
        }
        XCTAssertNil(community.failure)
    }
}
