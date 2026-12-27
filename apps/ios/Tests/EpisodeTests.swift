import XCTest

@testable import Ovateo

@MainActor final class EpisodeTests: XCTestCase {
    static let path = "/v1/episodes/read?handle=lina&id=" + TestTransport.id
    static let sample = """
        {
          "creator":"Lina Keller", "choice":null, "extra":"risotto",
          "episode":{
            "id":"\(TestTransport.id)", "version":3, "live":true, "ended":false, "votes":[2,1],
            "content":{
              "field":"cooking", "title":"Zitronenrisotto mit Salbei", "intro":"Röste den Reis, bis die Körner am Rand glasig werden.",
              "replay":"https://youtu.be/demo?list=atelier&t=5s", "question":"Was kommt zum Schluss dazu?",
              "choices":["Salbei","Petersilie"], "closed":false, "offers":["buch"], "servings":2,
              "steps":[
                {"title":"Risottoreis","amount":180,"unit":"g","note":"Carnaroli oder Arborio","seconds":65,"link":""},
                {"title":"Gemüsebrühe","amount":0.75,"unit":"l","note":"","seconds":0,"link":""}
              ]
            }
          },
          "offers":[{"id":"buch","name":"Mein Kochbuch","kind":"product","left":3}]
        }
        """
    private let transport = TestTransport()

    static let recipePass = """
        {
        "saved":[
          {"id":"a","creator":"Lina","handle":"lina","title":"Risotto","note":"Privat","planned_on":"2027-02-03",
           "steps":3,"done":[2],"revision":2,"changed":false,"live":false,"servings":4,
           "ingredients":[{"title":"Reis","unit":"g","amount":360},{"title":"Salz","unit":"","amount":0}]},
          {"id":"b","creator":"Lea","handle":"lea","title":"Bowl","note":"Wichtig","planned_on":"2027-02-04",
           "steps":3,"done":[],"revision":1,"changed":false,"live":false,"servings":2,
           "ingredients":[{"title":"reis","unit":"g","amount":120},{"title":"Reis","unit":"kg","amount":1},
                          {"title":"Salz","unit":"","amount":1}]},
          {"id":"c","creator":"Lea","handle":"lea","title":"Andere Folge","note":"","steps":1,
           "done":[],"revision":2,"changed":true,"live":false,"ingredients":[{"title":"Reis","unit":"g","amount":1}]}
        ],"memberships":[],"library":[],"history":[],"tickets":[],"rewards":[]}
        """

    func testShoppingListCombinesOpenQuantitiesWithoutMixingUnits() throws {
        let pass = try Record(data: Data(Self.recipePass.utf8)).decode(FanPass.self)
        XCTAssertEqual(pass.recipes.map(\.id), ["a", "b"])
        let all = ShoppingList(recipes: pass.recipes)
        XCTAssertEqual(all.items.map(\.amount), [480, 0, 1, 1])
        XCTAssertEqual(all.shareText(excluding: []), "• 480 g Reis\n• Salz\n• 1 kg Reis\n• 1 Salz")
        let one = ShoppingList(recipes: pass.recipes, excluding: ["b"])
        XCTAssertEqual(one.items.first?.amount, 360)
        let first = try XCTUnwrap(one.items.first)
        XCTAssertEqual(one.shareText(excluding: [first.id]), "• Salz")
        XCTAssertTrue(ShoppingList(recipes: pass.recipes, excluding: ["a", "b"]).items.isEmpty)
    }

    func testFanPassUsesPrivateProgressAndKeepsPlansInOrder() throws {
        let saved = """
            {"revision":4,"done":[1],"note":"Salbei","servings":4,"planned_on":"2027-05-02","changed":false}
            """
        let payload = Self.sample.replacingOccurrences(
            of: "\"choice\":null",
            with: "\"choice\":null,\"challenge\":{\"count\":2,\"goal\":5},\"progress\":\(saved)")
        let reading = try Record(data: Data(payload.utf8)).decode(EpisodeReading.self)
        XCTAssertEqual(reading.progress?.done, [1])
        XCTAssertEqual(reading.progress?.plannedOn, "2027-05-02")
        XCTAssertEqual(reading.challenge?.count, 2)
        let guide = """
            "creator":"Lina","handle":"lina","title":"Plan","note":"Salbei","done":[],"steps":2,"revision":4,"changed":false,"live":false
            """
        let json = """
            {"saved":[{"id":"later",\(guide)},{"id":"now","planned_on":"2027-05-02",\(guide)}],
             "memberships":[],"tickets":[],"history":[],"library":[],"rewards":[]}
            """
        let pass = try Record(data: Data(json.utf8)).decode(FanPass.self)
        XCTAssertEqual(pass.plan.map(\.id), ["now", "later"])
        XCTAssertNotNil(Routes.memberLink("https://ovateo.com/fan-pass"))
    }

    func testLinksToPublishedEpisodes() throws {
        let id = TestTransport.id
        XCTAssertEqual(Routes.pushTarget("/c/lina/serie/" + id)?.path, "/c/lina/serie/" + id)
        for base in ["https://ovateo.com/c/lina", "https://lina.ovateo.com"] {
            XCTAssertNotNil(Routes.memberLink(base + "/serie/" + id + "?utm_source=ovateo-live"))
            for path in ["/serie", "/serie/abc", "/serie/\(id)/bearbeiten", "/serie/../studio"] {
                XCTAssertNil(Routes.memberLink(base + path), path)
            }
        }
        XCTAssertNil(Routes.memberLink("https://ovateo.com/studio/serien"))
        XCTAssertNil(Routes.memberLink("https://lina.ovateo.com.example.org/serie/" + id))
    }

    func testOfflinePollCannotSubmitAndRemovedPollDisappearsImmediately() async {
        let reader = EpisodeReader(handle: "lina", id: TestTransport.id)
        let api = API(transport)
        transport.responses[Self.path] = Self.sample
        await reader.refresh(api)
        transport.failures[Self.path] = .service(503, nil)
        await reader.refresh(api)
        XCTAssertNotNil(reader.reading)
        await reader.vote(0, version: 3, api: api)
        XCTAssertFalse(transport.calls.contains { $0.method == .post })
        transport.failures.removeAll()
        await reader.refresh(api)
        transport.failures["/v1/episodes/vote"] = .service(404, nil)
        await reader.vote(0, version: 3, api: api)
        XCTAssertNil(reader.reading)
        XCTAssertNotNil(reader.problem)
        XCTAssertFalse(reader.voting)
    }

    func testVoteUsesDisplayedVersionAndActualServerTotals() async throws {
        let api = API(transport)
        let reader = EpisodeReader(handle: "lina", id: TestTransport.id.uppercased())
        transport.responses[Self.path] = Self.sample
        await reader.refresh(api)
        XCTAssertNil(reader.reading?.choice)
        await reader.vote(1, version: 2, api: api)
        await reader.vote(2, version: 3, api: api)
        XCTAssertEqual(transport.calls.count, 1)
        transport.responses[Self.path] = Self.sample.replacingOccurrences(
            of: #""choice":null"#, with: #""choice":0"#
        )
        .replacingOccurrences(of: "[2,1]", with: "[5,3]")
        await reader.vote(0, version: 3, api: api)
        XCTAssertEqual(transport.calls.map(\.path), [Self.path, "/v1/episodes/vote", Self.path])
        let call = try XCTUnwrap(transport.calls.first { $0.method == .post })
        let sent = try Record(data: XCTUnwrap(call.body))
        XCTAssertEqual(sent.id, TestTransport.id)
        XCTAssertEqual(sent["version"].number, 3)
        XCTAssertEqual(sent["choice"].raw as? Int, 0)
        XCTAssertEqual(reader.reading?.choice, 0)
        XCTAssertEqual(reader.reading?.episode.votes, [5, 3])
        XCTAssertFalse(reader.voting)
    }

    func testConflictReloadsPollWithoutResubmitting() async {
        let reader = EpisodeReader(handle: "lina", id: TestTransport.id)
        let api = API(transport)
        transport.responses[Self.path] = Self.sample
        await reader.refresh(api)
        transport.failures["/v1/episodes/vote"] = .service(409, "episode_changed")
        transport.responses[Self.path] = Self.sample.replacingOccurrences(
            of: #""closed":false"#, with: #""closed":true"#)
        await reader.vote(1, version: 3, api: api)
        XCTAssertNotNil(reader.voteNotice)
        XCTAssertEqual(reader.reading?.episode.content.closed, true)
        XCTAssertNil(reader.reading?.choice)
        await reader.vote(0, version: 3, api: api)
        XCTAssertEqual(transport.calls.filter { $0.method == .post }.count, 1)
    }

    func testWithdrawnEpisodeClearsContentAndCanBeRetried() async throws {
        let reader = EpisodeReader(handle: "lina", id: TestTransport.id)
        let api = API(transport)
        transport.responses[Self.path] = Self.sample
        await reader.refresh(api)
        let reading = try XCTUnwrap(reader.reading)
        XCTAssertEqual(reading.offers.first?.route, OfferRoute(kind: .products, id: "buch"))
        transport.failures[Self.path] = .service(404, nil)
        await reader.refresh(api)
        XCTAssertNil(reader.reading)
        XCTAssertNotNil(reader.problem)
        transport.failures.removeAll()
        await reader.refresh(api)
        XCTAssertNotNil(reader.reading)
        XCTAssertNil(reader.problem)
    }

    func testQuantitiesAndReplayLinks() throws {
        let reading = try JSONDecoder().decode(EpisodeReading.self, from: Data(Self.sample.utf8))
        let content = reading.episode.content
        XCTAssertEqual(content.steps[0].quantity(for: 4, base: content.servings), "360 g")
        XCTAssertEqual(content.steps[1].quantity(for: 4, base: content.servings), "1.5 l")
        XCTAssertNil(content.steps[0].quantity(for: 4, base: 0))
        XCTAssertEqual(
            EpisodeReading.link(content.replay, second: 65)?.absoluteString,
            "https://youtu.be/demo?list=atelier&t=65s")
        XCTAssertEqual(EpisodeReading.link("https://vimeo.com/1", second: 9)?.fragment, "t=9s")
        XCTAssertNil(EpisodeReading.link("javascript:alert(0)"))
        XCTAssertNil(EpisodeReading.link("https://user:pass@example.org/test"))
        XCTAssertNil(EpisodeReading.link("https://ovateo.com/admin"))
        XCTAssertNil(EpisodeReading.link(""))
    }
}
