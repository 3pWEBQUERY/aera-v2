import SwiftUI
import XCTest

@testable import Ovateo

@MainActor final class FootballAlbumTests: XCTestCase {
    private let read = "/fm/read?handle=gamex&slug=demo&stand=issue"
    private let path = "/v1/fm/album?book=demo&stand=issue"
    private let issue = """
        {"book":{"id":"demo","handle":"gamex","slug":"demo","title":"Heimspiel"},
         "frames":[{"id":"issue","lineage":"history","season":"2027/28","editorial":{"sections":["squad"]},
         "portraitBackgrounds":{"p1":"gold","p2":"33333333-3333-4333-8333-333333333333","p3":"https://other.invalid/image"},
         "data":{"team":"A","club":"club","clubs":[{"id":"club","name":"FC Flussstadt"}],
         "players":[{"id":"p1","name":"Luca Kern","position":"GK","attributes":{"passing":10,"reflexes":16,"stamina":12}},
                    {"id":"p2","name":"Ben Meier","position":"DR","team":"U21","attributes":{"tackling":15,"pace":14}},
                    {"id":"p3","name":"Nico Blum","position":"DC","attributes":{"heading":14,"tackling":13}},
                    {"id":"p7","name":"Juri Held","position":"MC","attributes":{"passing":17,"pace":14}}],
         "stats":[{"player":"p2","team":"A","kind":"league","appearances":9,"keyPasses":20},
                  {"player":"p2","team":"U21","kind":"non_competitive","appearances":1,"goals":0,"minutes":90,"rating":7.3,
                   "expectedGoals":0.55,"expectedAssists":0,"keyPasses":3}]}}]}
        """
    private let status = #"{"owner":"alice","editable":true,"players":["p1","p3","hidden"]}"#

    func testScopeAndRelease() throws {
        let source = try Record(data: Data(issue.utf8))
        let roster = try FootballRoster(source, requested: "history")
        XCTAssertEqual(roster.club, "FC Flussstadt")
        XCTAssertEqual(roster.cards.first?.illustration, 0)
        XCTAssertEqual(roster.cards.first?.backgroundPath, "/avatare/vereinsheft/gold.webp")
        XCTAssertEqual(roster.cards[1].backgroundPath, "/v1/images/33333333-3333-4333-8333-333333333333/display")
        XCTAssertNil(roster.cards[2].backgroundPath)
        XCTAssertNil(roster.cards[3].backgroundPath)
        XCTAssertEqual(roster.cards.first?.highlights.first?.0, "Reflexe")
        XCTAssertEqual(roster.cards[1].performance["minutes"].number, 90)
        XCTAssertTrue(roster.cards[0].seasonDetails.isEmpty)
        XCTAssertEqual(roster.cards[1].seasonDetails.map(\.name), ["Testspiele"])
        XCTAssertEqual(roster.cards[1].seasonDetails[0].metrics.map { $0.value }, [0.55, 0, 3])
        XCTAssertThrowsError(try FootballRoster(source, requested: "different"))
        let hidden = try Record(data: Data(issue.replacingOccurrences(of: "squad", with: "cover").utf8))
        XCTAssertThrowsError(try FootballRoster(hidden, requested: nil))
    }

    func testCollectAndRemoveAreExplicitAndIsolatedToTheSignedInFan() async throws {
        let transport = TestTransport()
        transport.responses["/v1" + read] = issue
        transport.responses[path] = status
        let session = transport.makeSession()
        await session.verify()
        let album = FootballCollection()
        await album.refresh(session, path: read, stand: "issue")
        XCTAssertEqual(album.owned, ["p1", "p3"])
        transport.responses["/v1/fm/album"] = #"{"owner":"alice","editable":true,"players":["p1","p2","p3"]}"#
        await album.toggle("p2", session: session)
        XCTAssertEqual(album.owned, ["p1", "p2", "p3"])
        transport.responses["/v1/fm/album"] = status
        await album.toggle("p2", session: session)
        XCTAssertEqual(album.owned, ["p1", "p3"])
        await album.toggle("hidden", session: session)
        let writes = try transport.calls.filter { $0.path == "/v1/fm/album" }.map { request in
            XCTAssertEqual(request.method, .post)
            let body = try Record(data: XCTUnwrap(request.body))
            XCTAssertEqual(body["owner"].string, "alice")
            XCTAssertEqual(body["players"].array.map(\.string), ["p2"])
            XCTAssertEqual(body["stand"].string, "issue")
            return body["collect"].bool
        }
        XCTAssertEqual(writes, [true, false])
        transport.responses[path] = #"{"owner":"second","players":["p2"],"editable":true}"#
        await album.refresh(session, path: read, stand: "issue", reload: false)
        XCTAssertFalse(album.editable)
        XCTAssertNil(album.roster)
        XCTAssertTrue(album.owned.isEmpty)
    }

    func testFailedWriteDoesNotCreateLocalOwnershipAndServerRefreshMergesOtherDevices() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        await session.verify()
        transport.responses["/v1" + read] = issue
        transport.responses[path] = status
        let album = FootballCollection()
        await album.refresh(session, path: read, stand: "issue")
        transport.failures["/v1/fm/album"] = .service(503, nil)
        await album.toggle("p2", session: session)
        XCTAssertNotNil(album.error)
        XCTAssertFalse(album.owned.contains("p2"))
        transport.responses[path] = #"{"owner":"alice","players":["p2"],"editable":false}"#
        await album.refresh(session, path: read, stand: "issue", reload: false)
        XCTAssertNil(album.error)
        XCTAssertEqual(album.owned, ["p2"])
        XCTAssertFalse(album.editable)
        await album.toggle("p2", session: session)
        XCTAssertEqual(transport.calls.filter { $0.method == .post }.count, 1)
    }

    func testAlbumOnIPhone() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        await session.verify()
        transport.responses["/v1" + read] = issue
        transport.responses[path] = status
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let previous = scene.windows.first(where: \.isKeyWindow)
        let window = UIWindow(windowScene: scene)
        defer {
            window.isHidden = true
            previous?.makeKeyAndVisible()
        }
        for dark in [false, true] {
            let view = NavigationStack {
                FootballAlbumView(handle: "gamex", slug: "demo", stand: "issue", collectedOnly: dark)
            }
            .environment(session).environment(\.scenePhase, .active).tint(.ovateo)
            let host = UIHostingController(rootView: view)
            window.rootViewController = host
            window.overrideUserInterfaceStyle = dark ? .dark : .light
            window.makeKeyAndVisible()
            host.view.layoutIfNeeded()
            try await Task.sleep(for: .milliseconds(550))
            XCTAssertTrue(transport.calls.contains { $0.path == path })
            XCTAssertTrue(transport.calls.allSatisfy { $0.method == .get })
            let result = UIGraphicsImageRenderer(bounds: window.bounds).image { _ in
                window.drawHierarchy(in: window.bounds, afterScreenUpdates: true)
            }
            let attachment = XCTAttachment(image: result)
            attachment.name = dark ? "Gesammelte Karten" : "Sammelalbum"
            attachment.lifetime = .keepAlways
            add(attachment)
        }
    }
}
