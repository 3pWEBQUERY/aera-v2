import Foundation
import XCTest

@testable import Ovateo

/// Only part of the test bundle. The endpoint is always a disposable test harness on this Mac.
@MainActor private final class ContractClient: Transport {
  let user: String
  private let port: UInt16
  private let run: String
  private let http = StreamSource.transport()
  init(_ user: String) throws {
    let parts =
      ProcessInfo.processInfo.environment["OVATEO_CONTRACT"]?.split(separator: "-", maxSplits: 1)
      ?? []
    guard parts.count == 2, let number = UInt16(parts[0]), number > 1024,
      UUID(uuidString: String(parts[1])) != nil
    else {
      throw XCTSkip("Scripts/isolated-tests.sh --mac")
    }
    self.user = user
    port = number
    run = String(parts[1])
  }
  func sessionMarker() async -> String? { user == "visitor" ? nil : user }
  func erase() async {}
  func authenticate(_ action: AuthAction) async throws -> Data { throw APIError.rejected }
  func request(_ path: String, method: HTTPMethod, body: Data?, key: String?) async throws -> Data {
    guard path.hasPrefix("/v1/") || ["/fixture", "/complete"].contains(path),
      let url = URL(string: "http://127.0.0.1:\(port)" + path), url.host == "127.0.0.1",
      url.port == Int(port)
    else { throw APIError.rejected }
    var req = URLRequest(url: url)
    req.httpMethod = method.rawValue
    req.setValue(user, forHTTPHeaderField: "X-Test-User")
    req.setValue(run, forHTTPHeaderField: "X-Test-Run")
    req.setValue(key ?? UUID().uuidString, forHTTPHeaderField: "Idempotency-Key")
    req.setValue("application/json", forHTTPHeaderField: "Content-Type")
    req.httpBody = body
    let (data, response) = try await http.data(for: req)
    guard let http = response as? HTTPURLResponse else { throw APIError.unexpected }
    guard (200..<300).contains(http.statusCode) else {
      throw APIError.service(http.statusCode, (try? Record(data: data))?["code"].string)
    }
    return data
  }
  func session() async -> Session {
    let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    let s = Session(transport: self, shelf: OfflineShelf(root: root))
    await s.verify()
    return s
  }
}
@MainActor final class BackendContractTests: XCTestCase {
  func testStudioSubpagesAndTranslationRoundTrip() async throws {
    let s = try await ContractClient("owner").session()
    XCTAssertEqual(s.phase, .signedIn)
    let endpoints = [
      "/studio/activity?limit=25", "/posts?status=scheduled&limit=100", "/comments?filter=open&limit=25",
      "/comments?filter=hidden&limit=25", "/members?at_risk=true", "/payments?kind=course", "/balance",
      "/link-pages", "/link-page/requests", "/link-page/bookings", "/ecosystem/studio", "/social-profiles",
      "/conversations?as=creator&groups=1&filter=paid",
    ]
    for path in endpoints {
      do {
        let result = try await s.api.record(path)
        XCTAssertTrue(result.exists, path)
      } catch { XCTFail("GET \(path) – \(error)") }
    }
    let translation = StudioTranslation()
    await translation.open("fr", api: s.api)
    XCTAssertNil(translation.issue)
    XCTAssertTrue(translation.valid)
    let row = try XCTUnwrap(translation.entries.first)
    let prior = row.text
    translation.edit(row.id, text: "Bonjour atelier", api: s.api)
    await translation.save(s.api)
    XCTAssertFalse(translation.modified, translation.issue ?? "")
    let check = StudioTranslation()
    await check.open(translation.locale, api: s.api)
    let saved = try XCTUnwrap(check.entries.first { $0.source == row.source })
    XCTAssertEqual(saved.text, "Bonjour atelier")
    check.edit(saved.id, text: prior, api: s.api)
    await check.save(s.api)
    XCTAssertNil(check.issue)
  }

  func testPublishPreviewConflictAndRestore() async throws {
    let s = try await ContractClient("owner").session()
    XCTAssertEqual(s.phase, .signedIn)
    let guest = try await ContractClient("visitor").session()
    let model = WebsiteModel()
    await model.load(s)
    XCTAssertTrue(model.ready, model.problem ?? "")
    let page = "/creators/" + model.source.creator["handle"].string
    let other = WebsiteModel()
    await other.load(s)
    let hero = model.source.block("hero").setting("title", "Atelier").setting("visible", true)
    let privateText = model.source.block("text").setting("title", "Im Studio").setting(
      "text", "Mitglied"
    ).setting("level", 2)
    model.binding.write("nav", [])
    model.binding.write("foot", [])
    model.pageBinding.write("blocks", [hero.raw, privateText.raw])
    let preview = try await model.preview(s, role: "visitor")
    XCTAssertEqual(preview["site"]["pages"].array.first?["blocks"].array.count, 1)
    await model.send(.save, s)
    XCTAssertNil(model.problem)
    XCTAssertFalse(model.dirty)
    let before = try await guest.api.record(page)
    XCTAssertFalse(before["website"].exists)
    other.binding.write("brand", "Nicht überschreiben")
    await other.send(.save, s)
    XCTAssertTrue(other.conflict && other.dirty)
    await model.send(.template("Studio"), s)
    let template = try XCTUnwrap(model.state["templates"].array.first)
    await model.send(.remove(template.id), s)
    XCTAssertTrue(model.state["templates"].array.isEmpty)
    await model.send(.publish, s)
    XCTAssertNil(model.problem)
    let published = try await guest.api.record(page)
    let blocks = try XCTUnwrap(published["website"]["site"]["pages"].array.first)["blocks"].array
    XCTAssertEqual(blocks.map(\.name), ["Atelier"])
    XCTAssertFalse(published["website"]["history"].exists)
    await model.send(.classic, s)
    XCTAssertNil(model.problem)
    let restored = try await guest.api.record(page)
    XCTAssertFalse(restored["website"].exists)
  }

  func testTeamEntryAndRevocation() async throws {
    let s = try await ContractClient("editor").session()
    let invitations = try await s.api.record("/me/teams")
    let invite = TeamWorkspace(row: try XCTUnwrap(invitations.items.first))
    XCTAssertTrue(invite.invited)
    try await invite.accept(s)
    let account = try await s.api.record("/me")
    let teams = try await s.api.record("/me/teams")
    let team = TeamWorkspace(row: try XCTUnwrap(teams.items.first))
    let target = try await TeamWorkspace.select(team, account: account, session: s)
    XCTAssertEqual(target, "/studio")
    XCTAssertEqual(s.member?.team?.roles, ["editorial"])
    _ = try await s.api.record("/posts")
    do {
      _ = try await s.api.record("/creators/me/website")
      XCTFail("Owner-only editor allowed for team")
    } catch APIError.service(403, _) {}
    let editor = WebsiteModel()
    await editor.load(s)
    XCTAssertFalse(editor.ready)
    let current = try await team.remove(s)
    XCTAssertTrue(current)
    XCTAssertNil(s.member?.team)
    let list = try await s.api.record("/me/teams")
    XCTAssertTrue(list.items.isEmpty)
  }

  func testCheckoutRequiresConfirmedPayment() async throws {
    let client = try ContractClient("buyer")
    let s = await client.session()
    let ids = try Record(data: await client.request("/fixture", method: .get, body: nil, key: nil))
    var body: [String: Any] = [
      "creator_id": ids["creator_id"].string, "currency": "CHF", "age_confirmed": true,
      "withdrawal_waiver": true, "item": ["kind": "post", "id": ids["post_id"].string],
    ]
    let quote = try await s.api.record("/checkout/quote", .post, body)
    XCTAssertTrue(MacCheckout.supports(quote, method: "", kind: "post"))
    XCTAssertEqual(quote["total"]["amount_minor"].number, 450)
    body["desktop"] = quote["total"].raw
    let key = UUID().uuidString
    let first = try await s.api.record("/checkout", .post, body, key: key)
    let repeated = try await s.api.record("/checkout", .post, body, key: key)
    XCTAssertEqual(first["order_id"].string, repeated["order_id"].string)
    XCTAssertEqual(try MacCheckout.destination(first).host, "checkout.stripe.com")
    XCTAssertFalse(first["client_secret"].exists)
    let status = "/checkout/" + first["checkout_token"].string.segment
    let pending = try await s.api.record(status)
    XCTAssertEqual(pending["status"].string, "processing")
    XCTAssertFalse(pending["has_access"].bool)
    _ = try await client.request("/complete", method: .post, body: nil, key: nil)
    let paid = try await s.api.record(status)
    XCTAssertTrue(paid["has_access"].bool)
    XCTAssertEqual(paid["status"].string, "paid")
    let visitor = try await ContractClient("visitor").session()
    let hidden = try await visitor.api.record(status)
    XCTAssertFalse(hidden["has_access"].bool)
  }

  func testLiveSourcesRoundTrip() async throws {
    let s = try await ContractClient("owner").session()
    for overlay in [false, true] {
      var draft = LiveSourceDraft(overlay: overlay)
      draft.name = "Studio"
      let created = try await draft.save(s.api)
      let row = created[overlay ? "overlay" : "widget"]
      XCTAssertFalse(row.id.isEmpty)
      let path = overlay ? "/overlay-widgets" : "/alert-widgets"
      let first = try await s.api.record(path)
      let saved = try XCTUnwrap(first.items.first { $0.id == row.id })
      var changes = LiveSourceDraft(overlay: overlay, row: saved)
      if !overlay { XCTAssertEqual(changes.rules.count, 7) }
      changes.name = "Neu"
      changes.transparent = true
      let update = try await changes.save(s.api)
      XCTAssertEqual(update.name, "Neu")
      let fresh = try await LiveSourceAction.rotate(row.id, overlay).perform(s.api)
      XCTAssertTrue(fresh["source_url"].exists)
      XCTAssertNotEqual(fresh["source_url"].string, created["source_url"].string)
      _ = try await LiveSourceAction.remove(row.id, overlay).perform(s.api)
      let end = try await s.api.record(path)
      XCTAssertTrue(end.items.isEmpty)
    }
  }
}
