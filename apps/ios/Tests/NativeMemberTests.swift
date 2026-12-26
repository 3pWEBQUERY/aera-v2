import XCTest
import UIKit
import CryptoKit
@testable import Ovateo

final class NativeMemberTests: XCTestCase {
    func testEncryptedMessagesAndDeviceTransfer() throws {
        let first = try InboxIdentity(), second = try InboxIdentity()
        let author = UUID().uuidString.lowercased()
        let creator = UUID().uuidString.lowercased()
        let group = UUID().uuidString.lowercased()
        let post = UUID().uuidString.lowercased()
        func peer(_ identity: InboxIdentity, me: Bool) -> [String: Any] {
            var row: [String:Any] = identity.publicPart
            row["admin"] = false
            row["me"] = me
            return row
        }
        let peers = [peer(first, me: true), peer(second, me: false)]
        let room = Record(["peers":peers, "creator":creator, "fan":author, "waiting":0])
        let password = UUID().uuidString
        let file = try second.backup(password: password)
        let restored = try InboxIdentity.restore(file, password: password, expected: second.kid)
        XCTAssertEqual(restored.publicPart, second.publicPart)
        XCTAssertThrowsError(try InboxIdentity.restore(file, password: password, expected: first.kid))
        for target: String? in [group, nil] {
            let seal = try first.seal(body: "Text mit Umlauten, é und 🎧", room: room, group: target, post: post)
            let message = Record(["id":post, "seal":seal, "sender":first.publicPart, "from_creator":false, "revision":0])
            let opened = try restored.open(message, room: room, group: target)
            XCTAssertEqual(opened["body"].string, "Text mit Umlauten, é und 🎧")
            XCTAssertThrowsError(try restored.open(message, room: room, group: UUID().uuidString))
        }
    }

    func testReactionAndGroupRevision() throws {
        let key = try InboxIdentity()
        let id = UUID().uuidString.lowercased()
        let group = UUID().uuidString.lowercased()
        let peer = key.publicPart
        var fields: [String:Any] = peer
        fields["me"] = true
        fields["start"] = 2
        fields["admin"] = false
        let room = Record(["peers":[fields], "creator":group, "fan":id, "waiting":0])
        for target: String? in [group,nil] {
            let seal = try key.seal(body: "👏", room: room, group: target, post: id, kind: "reaction", before: 3)
            let value = Record(["sender":peer, "seal":seal, "from_creator":false])
            XCTAssertEqual(try key.reaction(value, post: id, room: room, group: target), "👏")
            XCTAssertThrowsError(try key.reaction(value, post: "elsewhere", room: room, group: target))
            XCTAssertThrowsError(try key.open(Record(["id":id,"sender":peer,"seal":seal]), room: room, group: target))
        }
        let edited = try key.seal(body: "Neue Fassung", room:room, group:group, post:id, reply:Record(2), revision:1, before:3)
        let row = Record(["id":id,"seal":edited,"revision":1,"reply_seq":2,"sender":peer])
        XCTAssertEqual(try key.open(row, room:room, group:group)["body"].string, "Neue Fassung")
        XCTAssertThrowsError(try key.seal(body:"Text", room:room, group:group, before:1))
    }

    func testNativeLinksAndNoEmbeddedResources() throws {
        for key in Routes.legal {
            let url = try XCTUnwrap(Routes.url("/" + key))
            XCTAssertEqual(Routes.document(url), key)
            XCTAssertNil(Routes.document(url.appending(path: "unknown")))
        }
        for path in ["/abmelden", "/e", "/w", "/l", "/studio", "/c/name/studio", "/admin", "/konto/seite"] {
            XCTAssertNil(Routes.memberLink(Routes.origin + path))
        }
        XCTAssertNil(Routes.document(try XCTUnwrap(URL(string:"https://example.test/datenschutz"))))
        let resources = try FileManager.default.contentsOfDirectory(at: XCTUnwrap(Bundle.main.resourceURL), includingPropertiesForKeys: nil)
        XCTAssertTrue(resources.filter { ["html", "htm", "js"].contains($0.pathExtension) }.isEmpty)
    }

    func testPrivateAttachment() throws {
        let bytes = Data("Datei".utf8)
        let encrypted = try InboxIdentity.encryptFile(bytes, scope: "dm:123", id: "attachment", name: "Info.txt", mime: "text/plain")
        XCTAssertEqual(try InboxIdentity.decryptFile(encrypted.0, scope: "dm:123", file: Record(encrypted.1)), bytes)
        XCTAssertThrowsError(try InboxIdentity.decryptFile(encrypted.0, scope: "other", file: Record(encrypted.1)))
    }

    @MainActor func testNativeSessionCookieScopeAndLifetime() throws {
        let url = try XCTUnwrap(Routes.url("/v1/auth/ios/apple"))
        func make(_ value: String) -> [HTTPCookie] { HTTPCookie.cookies(withResponseHeaderFields: ["Set-Cookie":value], for: url) }
        let cookies = make("session=test; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax")
            + make("csrf=test-csrf; Path=/; Max-Age=600; Secure; SameSite=Lax")
        let value = try NativeSession(cookies: cookies)
        let local = try JSONDecoder().decode(NativeSession.self, from: JSONEncoder().encode(value))
        let request = try OvateoTransport.makeRequest("/v1/me", method: .patch, body: Data(), cookies: local.cookies)
        XCTAssertEqual(request.value(forHTTPHeaderField: "X-CSRF-Token"), "test-csrf")
        XCTAssertThrowsError(try NativeSession(cookies: Array(cookies.dropFirst())))
        XCTAssertThrowsError(try OvateoTransport.makeRequest("//attacker.invalid", method: .get, body: nil, cookies: local.cookies))
    }

    @MainActor func testPaginationRefreshAndMemberIsolation() async throws {
        let transport = TestTransport()
        transport.responses["/v1/orders"] = #"{"items":[{"id":"a"}],"next_cursor":"p2"}"#
        transport.responses["/v1/orders?cursor=p2"] = #"{"items":[{"id":"b"}]}"#
        let api = API(transport)
        let feed = MemberResource()
        await feed.fetch("/orders", api)
        await feed.fetch("/orders", api, more: true)
        XCTAssertEqual(feed.rows.map(\.id), ["a","b"])
        await feed.fetch("/does-not-exist", api)
        XCTAssertTrue(feed.rows.isEmpty)
        XCTAssertNotNil(feed.problem)
        XCTAssertFalse(Routes.allowed(try XCTUnwrap(Routes.url("/studio"))))
    }

    func testNativePublishedDocuments() {
        for key in Routes.legal {
            let page = MemberInfo.values["pages"][key]
            XCTAssertFalse(page.name.isEmpty)
            XCTAssertFalse(page["sections"].array.isEmpty)
        }
    }
}

@MainActor final class MemberSettingsTests: XCTestCase {
    func testPersonalDataPreservesUnchangedServerFields() throws {
        let source = Record(["display_name":"Liv","country":"CH","time_zone":"Europe/Zurich","birth_date":"2000-02-29","locale":"fr","color_mode":"auto"])
        let initial = ProfileDraft(source)
        XCTAssertEqual(initial.birthday.map(ProfileDate.string),"2000-02-29")
        XCTAssertNil(ProfileDate.parse("2001-02-29"))
        XCTAssertTrue(initial.patch(from:initial,appearance:false).isEmpty)
        var updated = initial
        updated.name = "  Liv M.  "
        updated.theme = "dark"
        XCTAssertEqual(updated.patch(from:initial,appearance:false) as? [String:String],["display_name":"Liv M."])
        XCTAssertEqual(updated.patch(from:initial,appearance:true) as? [String:String],["color_mode":"dark"])
        updated.name = "Liv"
        updated.country = "DE"
        updated.zone = "Europe/Berlin"
        updated.birthday = try XCTUnwrap(ProfileDate.parse("1999-12-31"))
        XCTAssertEqual(updated.patch(from:initial,appearance:false) as? [String:String],
                       ["country":"DE","time_zone":"Europe/Berlin","birth_date":"1999-12-31"])
    }

    func testSavePublishesOnlyTheConfirmedAccount() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        await session.verify()
        let revision = session.revision
        transport.failures["/v1/me"] = .service(422,nil)
        do { _ = try await session.savePreferences(["display_name":"Fehler"]); XCTFail() } catch {}
        XCTAssertEqual(session.member?.name,"Liv Meier")
        XCTAssertEqual(session.revision,revision)
        transport.failures.removeAll()
        transport.responses["/v1/me"] = #"{"id":"alice","email":"ich@example.test","display_name":"Liv M.","mfa_required":false,"locale":"fr","color_mode":"dark"}"#
        _ = try await session.savePreferences(["display_name":"Liv M."])
        XCTAssertEqual(transport.calls.last?.method,.patch)
        XCTAssertEqual(session.member?.name,"Liv M.")
        XCTAssertEqual(session.member?.locale,"fr")
        XCTAssertEqual(session.member?.colorMode,"dark")
        XCTAssertEqual(session.revision,revision+1)
        transport.responses["/v1/me"] = #"{"id":"else","email":"else@example.test","mfa_required":false}"#
        do { _ = try await session.savePreferences(["color_mode":"auto"]); XCTFail() } catch {}
        XCTAssertEqual(session.member?.id,"alice")
    }

    func testLibraryRequestsFailIndependently() async {
        let transport = TestTransport()
        let session = transport.makeSession()
        let community = Community(api:session.api,shelf:session.shelf)
        transport.responses["/v1/library/creators"] = "{\"items\":[\(TestTransport.creator)]}"
        transport.failures["/v1/library/reading-list"] = .unexpected
        await community.reload()
        XCTAssertEqual(community.creators.map(\.id),["c"])
        XCTAssertNotNil(community.loadError)
        transport.failures = ["/v1/library/creators":.unexpected]
        transport.responses["/v1/library/reading-list"] = "{\"items\":[{\"id\":\"p\",\"title\":\"Bild\",\"slug\":\"bild\",\"creator\":\(TestTransport.creator)}]}"
        await community.reload()
        XCTAssertEqual(community.saved.map(\.id),["p"])
        XCTAssertEqual(community.creators.map(\.id),["c"])
        XCTAssertNotNil(community.loadError)
        transport.failures.removeAll()
        await community.reload()
        XCTAssertNil(community.loadError)
    }

    func testChannelsAndCurrencyOptions() {
        func entry(_ type:String) -> NotificationOptions.Entry {
            .init(kind:type,creatorId:"c",pushEnabled:true,emailEnabled:true)
        }
        XCTAssertTrue(entry("new_post").offersPush && entry("new_post").offersEmail)
        XCTAssertFalse(entry("post_comment").offersEmail)
        XCTAssertFalse(entry("offer").offersPush)
        XCTAssertNotNil(entry("creator_tasks").title)
        XCTAssertNil(entry("unsupported").title)
        XCTAssertEqual(PaymentMethods.choices("CHF"),["card","twint"])
        XCTAssertEqual(PaymentMethods.choices("EUR"),["card","sepa_debit"])
        XCTAssertEqual(PaymentMethods.choices("USD"),["card"])
    }

    func testCreatorChannelDestinationsAndLabels() {
        let url = "https://www.twitch.tv/atelier"
        let page = Record([
            "channels": [["platform": "twitch", "channel": "Atelier", "url": url]],
            "theme": ["social_links": [
                ["network": "twitch", "url": url],
                ["network": "instagram", "url": "https://www.instagram.com/atelier/"],
                ["network": "youtube", "url": "javascript:alert(1)"],
                ["network": "x", "url": "https://"],
                ["network": "tiktok"],
            ]],
        ])
        let links = CreatorChannel.profile(page)
        XCTAssertEqual(links.map(\.network), ["twitch", "instagram"])
        XCTAssertEqual(links.map(\.label), ["Atelier auf Twitch", "Instagram"])
        XCTAssertEqual(links.first?.url.absoluteString, url)
        XCTAssertEqual(CreatorChannel(Record(["network": "email", "url": "mailto:a@example.test"]))?.network, "email")
        XCTAssertNil(CreatorChannel(Record(["network": "email", "url": "mailto:a@example.test?body=data"])))
    }

    @MainActor func testAllChannelLogosAreBundled() throws {
        for network in CreatorChannel.names.keys where !["email", "website"].contains(network) {
            for style in [UIUserInterfaceStyle.light, .dark] {
                let traits = UITraitCollection(userInterfaceStyle: style)
                let icon = try XCTUnwrap(UIImage(named: "channel-" + network, in: .main, compatibleWith: traits), network)
                XCTAssertEqual(icon.size, CGSize(width: 24, height: 24), network)
                // Rasterize template and full-color assets into the same RGBA format.
                let context = try XCTUnwrap(CGContext(data: nil, width: 72, height: 72, bitsPerComponent: 8,
                    bytesPerRow: 288, space: CGColorSpaceCreateDeviceRGB(),
                    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue))
                context.scaleBy(x: 3, y: 3)
                UIGraphicsPushContext(context)
                icon.draw(at: .zero)
                UIGraphicsPopContext()
                let pixels = try XCTUnwrap(context.makeImage()?.dataProvider?.data) as Data
                let opacity = stride(from: 3, to: pixels.count, by: 4).map { pixels[$0] }
                let corners = [opacity[0], opacity[71], opacity[71 * 72], opacity[72 * 72 - 1]]
                XCTAssertGreaterThanOrEqual(corners.filter { $0 == 0 }.count, 2, "Hintergrund bei \(network)")
                XCTAssertTrue(opacity.contains { $0 > 0 }, "Leeres Logo bei \(network)")
            }
        }
    }

    func testPublishedProfileSections() throws {
        let data = Record(["creator":["id":"a","name":"Lina","handle":"lina"],
                           "page":["sections":[["kind":"about","is_visible":true],["kind":"events","is_visible":false]]],
                           "theme":["social_links":[["network":"instagram","url":"https://www.instagram.com/"]]],
                           "channels":[["platform":"youtube","url":"https://www.youtube.com/@lina"]],"tiers":[["name":"Atelier"]],"courses":[["name":"Siebdruck"]]])
        let profile = try CreatorProfile.read(data,fallback:nil)
        XCTAssertEqual(profile.sections.count,1)
        XCTAssertEqual(profile.networks.count,2)
        XCTAssertEqual(profile.offers.map(\.rawValue),["tiers","courses"])
    }
}

extension NativeMemberTests {
    func testInboxPairingIsBoundToBothDevicesAccountAndRequest() throws {
        let sender = try InboxIdentity(), target = try InboxIdentity(), other = try InboxIdentity()
        let owner = UUID().uuidString.lowercased(), id = UUID().uuidString.lowercased()
        let wire = try sender.transfer(owner: owner, request: id, target: Record(target.publicPart))
        let key = Record(sender.publicPart)
        XCTAssertEqual(try target.receive(wire, owner: owner, request: id, sender: key).publicPart, sender.publicPart)
        XCTAssertThrowsError(try target.receive(wire, owner: "other", request: id, sender: key))
        XCTAssertThrowsError(try target.receive(wire, owner: owner, request: "other", sender: key))
        XCTAssertThrowsError(try other.receive(wire, owner: owner, request: id, sender: key))
        XCTAssertThrowsError(try target.receive(wire, owner: owner, request: id, sender: Record(other.publicPart)))
        var invalid = target.publicPart
        invalid["enc"] = other.publicPart["enc"]
        XCTAssertThrowsError(try InboxIdentity.pairingCode(Record(invalid)))
        XCTAssertThrowsError(try sender.transfer(owner: owner, request: id, target: Record(invalid)))
    }

    @MainActor func testInboxSyncUsesTrustedDeviceWithoutApprovalOrReplacement() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        await session.verify()
        let owner = try XCTUnwrap(session.member?.id)
        let identity = try InboxIdentity()
        let name = "inbox." + owner + "." + identity.kid
        defer {
            SecureStorage.remove(name)
            SecureStorage.remove(name, synchronized: true)
        }
        try identity.persist(owner: owner)
        let keychainCopy = try SecureStorage.read(name, synchronized: true)
        XCTAssertNotNil(keychainCopy)
        SecureStorage.remove(name)
        transport.responses["/v1/inbox/key"] = String(decoding: try Record(["owner": owner, "key": identity.publicPart] as [String:Any]).data(), as: UTF8.self)
        transport.responses["/v1/inbox/sync"] = #"{"pending":null}"#
        await session.inboxSync.update(session)
        guard case .ready = session.inboxSync.status else { return XCTFail("Kein automatischer Zugriff") }
        XCTAssertEqual(try SecureStorage.read(name), keychainCopy)
        XCTAssertTrue(transport.calls.allSatisfy { $0.method == .get })
        XCTAssertNil(try InboxIdentity.load("different-owner", expected: identity.kid))
        SecureStorage.remove(name, synchronized: true)
        XCTAssertEqual(try InboxIdentity.load(owner, expected: identity.kid)?.publicPart, identity.publicPart)
        XCTAssertEqual(try SecureStorage.read(name, synchronized: true), keychainCopy)
    }
}

extension NativeMemberTests {
    @MainActor func testInboxSyncWaitsForApprovalThenUnlocksAndAcknowledges() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        await session.verify()
        let owner = try XCTUnwrap(session.member?.id)
        let sender = try InboxIdentity(), request = UUID().uuidString.lowercased()
        let name = "inbox." + owner + "." + sender.kid
        defer {
            SecureStorage.remove(name)
            SecureStorage.remove(name, synchronized: true)
        }
        transport.responses["/v1/inbox/key"] = String(decoding: try Record(["owner": owner, "key": sender.publicPart] as [String:Any]).data(), as: UTF8.self)
        transport.responses["/v1/inbox/setup"] = #"{"owner":"alice","eligible":null}"#
        let lost = try InboxIdentity(), previous = UUID().uuidString.lowercased()
        var pending: [String:Any]? = ["owner": owner, "id": previous, "kid": sender.kid, "mine": true, "target": lost.publicPart]
        transport.respond = { call in
            if call.path == "/v1/inbox/sync/" + previous && call.method == .delete {
                pending = nil
                return Data()
            }
            guard call.path == "/v1/inbox/sync" else { return nil }
            if call.method == .post {
                var invitation = try Record(data: XCTUnwrap(call.body)).object
                invitation["id"] = request
                invitation["mine"] = true
                pending = invitation
            }
            return try Record(["pending": pending as Any? ?? NSNull()]).data()
        }
        await session.inboxSync.update(session)
        XCTAssertNil(pending)
        await session.inboxSync.update(session)
        guard case let .waiting(code) = session.inboxSync.status else { return XCTFail("Anfrage fehlt") }
        XCTAssertNotEqual(code, try InboxIdentity.pairingCode(Record(lost.publicPart)))
        let target = Record(pending)["target"]
        XCTAssertEqual(code, try InboxIdentity.pairingCode(target))
        XCTAssertNil(try InboxIdentity.load(owner, expected: sender.kid))
        pending?["transfer"] = try sender.transfer(owner: owner, request: request, target: target)
        await session.inboxSync.update(session)
        guard case .ready = session.inboxSync.status else { return XCTFail("Verbindung fehlt") }
        XCTAssertEqual(try InboxIdentity.load(owner, expected: sender.kid)?.publicPart, sender.publicPart)
        XCTAssertEqual(transport.calls.last?.method, .delete)
        XCTAssertEqual(transport.calls.last?.path, "/v1/inbox/sync/" + request)
        XCTAssertFalse(transport.calls.contains { $0.method == .put })
    }

    @MainActor func testInboxSyncFirstRegistrationNeverOverwrites() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        await session.verify()
        let owner = try XCTUnwrap(session.member?.id)
        transport.responses["/v1/inbox/key"] = #"{"owner":"alice","key":null}"#
        await session.inboxSync.update(session)
        let call = try XCTUnwrap(transport.calls.last)
        let registration = try Record(data: XCTUnwrap(call.body))
        let kid = registration["key"]["kid"].string
        defer {
            SecureStorage.remove("inbox." + owner + "." + kid)
            SecureStorage.remove("inbox." + owner + "." + kid, synchronized: true)
        }
        XCTAssertEqual(call.method, .put)
        XCTAssertEqual(call.path, "/v1/inbox/key")
        XCTAssertTrue(registration.object["previous"] is NSNull)
        XCTAssertEqual(try InboxIdentity.load(owner, expected: kid)?.kid, kid)
    }
}

extension NativeMemberTests {
    @MainActor func testLoginSilentlyPreparesUnusedInboxOnceEvenWithWaitingBrowser() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        await session.verify()
        let owner = try XCTUnwrap(session.member?.id)
        let first = try InboxIdentity(), other = try InboxIdentity()
        let pending: [String:Any] = ["id": TestTransport.id, "owner": owner, "kid": first.kid,
                                     "target": other.publicPart, "mine": false]
        transport.responses["/v1/inbox/key"] = String(decoding: try Record(["owner": owner, "key": first.publicPart] as [String:Any]).data(), as: UTF8.self)
        transport.responses["/v1/inbox/setup"] = String(decoding: try Record(["owner": owner, "eligible": first.kid]).data(), as: UTF8.self)
        transport.responses["/v1/inbox/sync"] = String(decoding: try Record(["pending":pending]).data(), as: UTF8.self)
        let sync = session.inboxSync
        async let login: Void = sync.prepare(session)
        async let compose: Void = sync.prepare(session)
        _ = await (login, compose)
        await sync.prepare(session)
        XCTAssertEqual(transport.calls.filter { $0.method == .put }.count, 1)
        XCTAssertFalse(transport.calls.contains { $0.path == "/v1/inbox/sync" })
        let call = try XCTUnwrap(transport.calls.last)
        XCTAssertEqual(call.path, "/v1/inbox/setup")
        XCTAssertEqual(call.method, .put)
        let registration = try Record(data: XCTUnwrap(call.body))
        let kid = registration["key"]["kid"].string
        let account = "inbox." + owner + "." + kid
        defer {
            SecureStorage.remove(account)
            SecureStorage.remove(account, synchronized: true)
        }
        XCTAssertEqual(registration["previous"].string, first.kid)
        XCTAssertNotEqual(kid, first.kid)
        XCTAssertEqual(try InboxIdentity.load(owner, expected: kid)?.kid, kid)
        guard case .ready = sync.status else { return XCTFail("Postfach nicht eingerichtet") }
    }

    @MainActor func testRetryActuallyChecksAgainAndCannotReplaceAnExistingInbox() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        await session.verify()
        let sync = session.inboxSync
        await sync.update(session)
        guard case .stopped = sync.status else { return XCTFail("Fehler fehlt") }
        let owner = try XCTUnwrap(session.member?.id)
        let first = try InboxIdentity()
        transport.responses["/v1/inbox/key"] = String(decoding: try Record(["owner": owner, "key": first.publicPart] as [String:Any]).data(), as: UTF8.self)
        transport.responses["/v1/inbox/setup"] = #"{"owner":"alice","eligible":null}"#
        transport.responses["/v1/inbox/sync"] = String(decoding: try Record(["pending":["id":TestTransport.id, "owner":owner, "kid":first.kid, "mine":false] as [String:Any]]).data(), as: UTF8.self)
        await sync.retry(session)
        guard case .anotherDevice = sync.status else { return XCTFail("Kein neuer Versuch") }
        XCTAssertTrue(transport.calls.allSatisfy { $0.method == .get })
    }
}

extension NativeMemberTests {
    @MainActor func testNewConversationDuringAutomaticSetupPreservesThePreviousKey() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        await session.verify()
        let owner = try XCTUnwrap(session.member?.id)
        let key = try InboxIdentity()
        let sync = session.inboxSync
        transport.responses["/v1/inbox/key"] = String(decoding: try Record(["owner": owner, "key": key.publicPart] as [String:Any]).data(), as: UTF8.self)
        transport.responses["/v1/inbox/setup"] = String(decoding: try Record(["owner": owner, "eligible": key.kid]).data(), as: UTF8.self)
        transport.responses["/v1/inbox/sync"] = String(decoding: try Record(["pending":["id":TestTransport.id, "owner":owner, "kid":key.kid, "mine":false] as [String:Any]]).data(), as: UTF8.self)
        transport.respond = { call in
            if call.path == "/v1/inbox/setup", call.method == .put { throw APIError.service(409, nil) }
            return nil
        }
        await sync.prepare(session)
        let put = try XCTUnwrap(transport.calls.last)
        let registration = try Record(data: XCTUnwrap(put.body))
        let name = "inbox." + owner + "." + registration["key"]["kid"].string
        defer {
            SecureStorage.remove(name)
            SecureStorage.remove(name, synchronized: true)
        }
        await sync.update(session)
        guard case .anotherDevice = sync.status else { return XCTFail("Kopplung des bestehenden Postfachs fehlt") }
        XCTAssertEqual(sync.revision, 0)
        XCTAssertEqual(transport.calls.filter { $0.method == .put }.map(\.path), ["/v1/inbox/setup"])
        XCTAssertNil(try InboxIdentity.load(owner, expected: key.kid))
    }

    @MainActor func testLoginCannotReplaceAKeyFromAnotherAccountOrGeneration() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        await session.verify()
        let key = try InboxIdentity()
        transport.responses["/v1/inbox/key"] = String(decoding: try Record(["owner": "alice", "key": key.publicPart] as [String:Any]).data(), as: UTF8.self)
        for response in [["owner": "bob", "eligible": key.kid], ["owner":"alice", "eligible": "changed"]] {
            transport.responses["/v1/inbox/setup"] = String(decoding: try Record(response).data(), as: UTF8.self)
            await session.inboxSync.prepare(session)
        }
        XCTAssertEqual(transport.calls.filter { $0.path == "/v1/inbox/setup" }.count, 2)
        XCTAssertTrue(transport.calls.allSatisfy { $0.method == .get })
    }
}
