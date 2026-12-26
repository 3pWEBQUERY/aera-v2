import XCTest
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
