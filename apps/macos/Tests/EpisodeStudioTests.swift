import SwiftUI
import XCTest

@testable import Ovateo

@MainActor final class EpisodeStudioTests: XCTestCase {
    private let episode = "17114c83-03f1-40e9-b778-040c0a524666"
    private let offer = "b73eea1a-b774-42da-9472-435026a64cc9"

    func testLiveOfferUsesServerTimeWithoutExtendingTheSale() throws {
        let header = "Tue, 29 Dec 2026 12:00:00 GMT"
        let server = try XCTUnwrap("2026-12-29T12:00:00Z".apiDate)
        let signal = Record(["id": episode, "until": "2026-12-29T12:00:10.500Z"])
        for skew in [-300.0, 300.0] {
            let start = server.addingTimeInterval(skew)
            let local = StreamReader.localSignal(
                signal, serverDate: header, started: start, now: start.addingTimeInterval(3))
            XCTAssertEqual(local.id, episode)
            XCTAssertEqual(local["until"].string.apiDate, start.addingTimeInterval(10.5))
            XCTAssertFalse(
                StreamReader.localSignal(
                    signal, serverDate: header, started: start, now: start.addingTimeInterval(10.5)
                ).exists)
        }
        for date in [header, nil, "invalid"] {
            let local = StreamReader.localSignal(
                signal, serverDate: date, started: server.addingTimeInterval(1), now: server.addingTimeInterval(2))
            XCTAssertEqual(local["until"].string.apiDate, server.addingTimeInterval(10.5))
        }
        XCTAssertFalse(
            StreamReader.localSignal(
                Record(["until": "invalid"]), serverDate: header, started: server, now: server
            ).exists)
    }

    private func sample() -> Record {
        Record([
            "id": episode, "version": 23, "votes": [0, 1], "published": true, "live": false,
            "content": [
                "title": "Basel", "intro": "", "field": "travel", "question": "Weiter?",
                "choices": ["Ja", "Nein"], "servings": 2, "closed": true, "offers": [offer],
                "replay": "https://youtu.be/abc", "extra": episode,
                "steps": [
                    [
                        "title": "Brücke", "note": "", "seconds": 9, "unit": "km", "amount": 1.75,
                        "location": [47.51, 7.55], "product": offer, "phase": "building",
                    ]
                ],
            ],
        ])
    }
    func testEditRoundTripsDetailAndVersionWithoutChangingVotes() throws {
        var draft = EpisodeComposition(sample())
        let payload = try Record(draft.payload())
        XCTAssertEqual(payload["prior"].id, episode)
        XCTAssertEqual(payload["prior"]["version"].number, 23)
        let content = payload["content"]
        XCTAssertTrue(content["closed"].bool)
        XCTAssertTrue(content["cover"].raw is NSNull)
        let step = try XCTUnwrap(content["steps"].array.first).decode(EpisodeReading.Step.self)
        XCTAssertEqual(step.amount, 1.75)
        XCTAssertEqual(step.product, offer)
        XCTAssertEqual(step.phase, "building")
        XCTAssertEqual(step.map?.host, "www.openstreetmap.org")
        XCTAssertTrue(draft.locked)
        draft.closed = false
        XCTAssertNoThrow(try draft.payload())
        draft.choices.reverse()
        XCTAssertThrowsError(try draft.payload())
    }

    func testDuplicateStartsAsIndependentDraftAndRemovesProductLinks() throws {
        var draft = EpisodeComposition(sample(), duplicate: true)
        XCTAssertFalse(draft.locked)
        XCTAssertFalse(draft.publish)
        XCTAssertTrue(draft.title.isEmpty && draft.replay.isEmpty && draft.extra.isEmpty && !draft.closed)
        draft.title = "Basel II"
        draft.toggle(offer, selected: false)
        let payload = try Record(draft.payload())
        XCTAssertTrue(payload["prior"].raw is NSNull)
        XCTAssertTrue(draft.steps[0].product.isEmpty)
        XCTAssertTrue(payload["content"]["offers"].array.isEmpty)
        XCTAssertNoThrow(try payload.data())
        draft.steps[0].latitude = 91
        XCTAssertThrowsError(try draft.payload())
        draft.steps[0].latitude = 45
        draft.steps[0].link = "https://name:secret@example.org"
        XCTAssertThrowsError(try draft.payload())
        draft.steps[0].link = ""
        draft.choices = ["Ja", "ja"]
        XCTAssertThrowsError(try draft.payload())
    }

    func testPublicationAndTemplateRules() throws {
        var draft = EpisodeComposition(field: "fitness")
        draft.title = "Training"
        XCTAssertNoThrow(try draft.payload())
        draft.publish = true
        XCTAssertThrowsError(try draft.payload())
        draft.offers = [offer, offer]
        XCTAssertThrowsError(try draft.payload())
        draft.offers = [offer]
        XCTAssertNoThrow(try draft.payload())
        let gaming = EpisodeFormat.tools(field: "gaming", goal: "stream")
        XCTAssertEqual(gaming, ["posts", "shop", "memberships", "stream_tools", "tips"])
        XCTAssertEqual(EpisodeFormat.tools(field: "photo", goal: "site"), ["posts", "inbox", "shop"])
    }

    func testPinEnforcesAvailabilitySaleRulesAndVersion() throws {
        let desk = Record(["paid": true, "online": true, "stream": true])
        let live = Record(["id": episode, "version": 19, "live": true, "published": true])
        func pin(_ options: [String: Any], minutes: Int = 5, percent: Int = 10) throws -> Record {
            let item = Record(["id": offer, "kind": "product", "fixed": true].merging(options) { _, new in new })
            return try Record(EpisodeFormat.pin(item, episode: live, desk: desk, minutes: minutes, percent: percent))
        }
        let action = try pin([:])
        XCTAssertEqual(action["action"].string, "pin")
        XCTAssertEqual(action["offer"].string, offer)
        XCTAssertEqual(action["version"].number, 19)
        XCTAssertEqual(action["discount"].number, 10)
        XCTAssertFalse(try pin(["kind": "bundle"], percent: 0)["discount"].exists)
        XCTAssertThrowsError(try pin(["kind": "bundle"]))
        XCTAssertThrowsError(try pin(["fixed": false]))
        XCTAssertThrowsError(try pin(["left": 0]))
        XCTAssertThrowsError(try pin(["restricted": true]))
        XCTAssertThrowsError(try pin([:], minutes: 241))
        XCTAssertThrowsError(try pin([:], percent: 4))
    }

    func testSponsorRequestsRequireFreshCreditAndLocalConsent() async throws {
        let since = "2026-12-27T11:05:33.000Z"
        let info = EpisodeCreditInfo(brand: "Studio", since: since, destination: "https://example.com/idee")
        XCTAssertEqual(
            info.request(episode: episode, click: true), ["episode": episode, "event": "click", "since": since])
        XCTAssertNil(
            EpisodeCreditInfo(brand: "X", since: since, destination: "file:///etc/passwd").request(
                episode: episode, click: true))
        XCTAssertNil(EpisodeCreditInfo(brand: "X", since: "", destination: nil).request(episode: episode, click: false))
        let transport = TestTransport()
        let session = transport.makeSession()
        await session.verify()
        let key = CreatorStatistic.preference(try XCTUnwrap(session.member).id)
        let original = UserDefaults.standard.object(forKey: key)
        defer { UserDefaults.standard.set(original, forKey: key) }
        UserDefaults.standard.set(false, forKey: key)
        await info.send(session, episode: episode, click: false)
        XCTAssertFalse(transport.calls.contains { $0.path == "/v1/episodes/credit" })
        UserDefaults.standard.set(true, forKey: key)
        await info.send(session, episode: episode, click: false)
        let call = try XCTUnwrap(transport.calls.first(where: { $0.path == "/v1/episodes/credit" }))
        XCTAssertEqual(call.method, .post)
        XCTAssertEqual(try Record(data: XCTUnwrap(call.body))["event"].string, "view")
    }

    func testEpisodeSourcePreservesOnlyCurrentCreatorsReferral() throws {
        let previous = try XCTUnwrap(PurchaseOrigin(XCTUnwrap(Routes.url("/c/lina?von=abc&rabatt=print"))))
        let campaign = EpisodeCampaign(handle: "lina", episode: episode, offer: offer, live: false)
        let result = try XCTUnwrap(campaign.origin(for: "studio", previous: previous))
        XCTAssertEqual(result.campaign, ["utm_source": "ovateo-replay", "utm_campaign": episode, "utm_medium": offer])
        XCTAssertEqual(result.referral, "abc")
        XCTAssertEqual(result.promo, "PRINT")
        XCTAssertTrue(result.purchaseFields(for: "other").isEmpty)
        let live = EpisodeCampaign(handle: "jonas", episode: episode, offer: offer, live: true)
        XCTAssertNil(live.origin(for: "other", previous: previous)?.referral)
        XCTAssertEqual(live.origin(for: "other", previous: previous)?.campaign["utm_source"], "ovateo-live")
    }

    func testEpisodeStudioRendersWithoutPublishing() async throws {
        let transport = TestTransport()
        transport.responses["/v1/episodes/studio"] = String(
            decoding: try Record(["items": [sample().raw], "handle": "lina", "stream": true, "online": true]).data(),
            as: UTF8.self)
        transport.responses["/v1/creators/me/features"] = #"{"items":[]}"#
        let session = transport.makeSession()
        await session.verify()
        let screens = [
            AnyView(EpisodeStudio()),
            AnyView(EpisodeComposer(draft: EpisodeComposition(sample()), desk: Record()) { _ in }),
        ]
        let window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 812, height: 654), styleMask: [.titled, .resizable],
            backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        defer { window.close() }
        for screen in screens {
            let view = NSHostingView(
                rootView: NavigationStack { screen }.environment(session).environment(MacNavigation())
                    .environment(Community(api: session.api, shelf: session.shelf)))
            window.contentView = view
            view.layoutSubtreeIfNeeded()
            try await Task.sleep(for: .milliseconds(100))
            XCTAssertGreaterThan(view.bounds.height, 440)
            XCTAssertLessThanOrEqual(view.bounds.width, 812)
        }
        XCTAssertTrue(transport.calls.contains { $0.path == "/v1/episodes/studio" })
        XCTAssertFalse(transport.calls.contains { $0.method != .get })
    }
}
