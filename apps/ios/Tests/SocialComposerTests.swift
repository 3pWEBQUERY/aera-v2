#if os(iOS)
  import XCTest
  @testable import Ovateo

  @MainActor
  final class SocialComposerTests: XCTestCase {
    private let id = "647a281d-7d29-4d53-80ef-459ee094b44d"

    func testProtectedPhotosRequireDescriptionsAndNeverSendPublicAccess() throws {
      var form = SocialComposition()
      form.title = "Sommertour"
      form.audience = .members
      form.media = [.init(id: id, kind: "image", name: "Bühne")]
      XCTAssertThrowsError(try form.fields(publishing: false))
      form.tiers = [id]
      XCTAssertNoThrow(try form.fields(publishing: false))
      XCTAssertThrowsError(try form.fields(publishing: true))
      form.media[0].alt = "Ein Konzert im Regen"
      let fields = try form.fields(publishing: true)
      XCTAssertEqual(fields["access"] as? [[String: String]], [["kind": "tier", "tier_id": id]])
      XCTAssertEqual(fields["locked_visibility"] as? String, "title_only")
      let attachments = try XCTUnwrap(fields["media"] as? [[String: Any]])
      XCTAssertEqual(attachments.first?["is_locked"] as? Bool, true)
      form.audience = .followers
      XCTAssertEqual(
        try form.fields(publishing: true)["access"] as? [[String: String]], [["kind": "follower"]])
      form.audience = .everyone
      XCTAssertEqual(
        try form.fields(publishing: true)["access"] as? [[String: String]], [["kind": "public"]])
    }

    func testPollOptionsAndSchedule() throws {
      var form = SocialComposition()
      form.title = "Wünsche"
      form.question = "Wo spielen wir?"
      form.poll = true
      form.multiple = true
      form.choices = ["Bern", "Bern "]
      XCTAssertThrowsError(try form.fields(publishing: true))
      form.choices = ["Bern", "Basel"]
      let now = Date(timeIntervalSince1970: 1_700_000_000)
      form.planned = now.addingTimeInterval(500)
      form.closes = now.addingTimeInterval(400)
      XCTAssertThrowsError(try form.fields(publishing: true, now: now))
      form.closes = now.addingTimeInterval(600)
      let poll = try XCTUnwrap(
        try form.fields(publishing: true, now: now)["poll"] as? [String: Any])
      XCTAssertEqual(poll["options"] as? [String], ["Bern", "Basel"])
      XCTAssertEqual(poll["multiple_choice"] as? Bool, true)
      form.planned = now.addingTimeInterval(-1)
      XCTAssertThrowsError(try form.fields(publishing: true, now: now))
    }

    func testResumingKeepsExistingRightsAndRefusesUnsupportedWebDrafts() throws {
      var draft: [String: Any] = [
        "id": id, "type": "image", "title": "Morgen", "status": "draft",
        "access": [["kind": "follower"]], "locked_visibility": "hidden", "comments_enabled": true,
        "media": [
          [
            "media": ["kind": "image", "id": id, "alt_text": "Birke"], "is_locked": true,
            "show_file_details": false,
          ] as [String: Any]
        ],
      ]
      let resumed = try SocialComposition.resume(Record(draft))
      XCTAssertEqual(resumed.audience, .followers)
      XCTAssertEqual(resumed.preview, .hidden)
      XCTAssertEqual(resumed.media.first?.savedAlt, "Birke")
      XCTAssertEqual(resumed.media.first?.showDetails, false)
      draft["access"] = [["kind": "purchase"]]
      XCTAssertThrowsError(try SocialComposition.resume(Record(draft)))
      draft["access"] = [["kind": "follower"]]
      draft["blocks"] = [["kind": "paywall_start"]]
      XCTAssertThrowsError(try SocialComposition.resume(Record(draft)))
    }

    func testUploadFileKinds() {
      XCTAssertEqual(API.socialFileKind("MOV")?.mime, "video/quicktime")
      XCTAssertEqual(API.socialFileKind("mp4")?.kind, "video")
      XCTAssertEqual(API.socialFileKind("m4a")?.mime, "audio/mp4")
      XCTAssertEqual(API.socialFileKind("wav")?.kind, "audio")
      XCTAssertNil(API.socialFileKind("zip"))
    }

    func testFailedPublishRetainsDraftAndRetryPinsWithoutDuplicate() async throws {
      let transport = TestTransport()
      let store = SocialComposerStore()
      let api = API(transport)
      let path = "/v1/posts/" + id
      store.draft.title = "Test"
      store.draft.text = "Neue Tour"
      store.draft.pin = true
      let row = "{\"id\":\"\(id)\",\"status\":\"draft\",\"updated_at\":\"zeit\"}"
      transport.responses["/v1/posts"] = row
      transport.responses[path + "/draft"] = row
      transport.responses[path] = row
      transport.failures[path + "/publish"] = .service(422, nil)
      do {
        try await store.save(api, publish: true)
        XCTFail("Die Veröffentlichung wurde vom Server abgelehnt.")
      } catch {}
      XCTAssertFalse(store.finished)
      XCTAssertEqual(store.draftID, id)
      XCTAssertEqual(transport.calls.map(\.path), ["/v1/posts", path + "/publish"])
      transport.failures.removeAll()
      transport.responses[path + "/publish"] = #"{"status":"published"}"#
      transport.failures[path + "/pin"] = .service(409, nil)
      try await store.save(api, publish: true)
      XCTAssertTrue(store.finished)
      XCTAssertTrue(store.pinRetry)
      transport.failures.removeAll()
      await store.pin(api)
      XCTAssertFalse(store.pinRetry)
      XCTAssertEqual(transport.calls.filter { $0.path == "/v1/posts" }.count, 1)
      XCTAssertEqual(transport.calls.suffix(2).map(\.path), [path + "/pin", path + "/pin"])
      XCTAssertEqual(transport.calls.filter { $0.method == .patch }.map(\.path), [path])
    }

    func testScheduledVideoDoesNotAttemptPrematurePin() async throws {
      let transport = TestTransport()
      let store = SocialComposerStore()
      store.draft.title = "Video"
      store.draft.media = [.init(id: id, kind: "video", name: "Film")]
      store.draft.pin = true
      transport.responses["/v1/posts"] = "{\"id\":\"\(id)\",\"status\":\"draft\"}"
      transport.responses["/v1/posts/" + id + "/publish"] = #"{"status":"scheduled"}"#
      try await store.save(API(transport), publish: true)
      XCTAssertTrue(store.finished)
      XCTAssertFalse(store.pinRetry)
      XCTAssertFalse(transport.calls.contains { $0.path.hasSuffix("/pin") })
    }

    func testChangedServerDraftRefusesOverwriting() async throws {
      let transport = TestTransport()
      let store = SocialComposerStore()
      let api = API(transport)
      store.draft.title = "Entwurf"
      transport.responses["/v1/posts"] =
        "{\"id\":\"\(id)\",\"status\":\"draft\",\"updated_at\":\"1\"}"
      try await store.save(api, publish: false)
      transport.responses["/v1/posts/" + id + "/draft"] = #"{"status":"draft","updated_at":"2"}"#
      store.draft.text = "Neu"
      do {
        try await store.save(api, publish: false)
        XCTFail("Version darf nicht überschrieben werden.")
      } catch { XCTAssertTrue(error is CompositionError) }
      XCTAssertTrue(store.changed)
      XCTAssertEqual(transport.calls.map(\.method), [.post, .get])
    }
  }
#endif
