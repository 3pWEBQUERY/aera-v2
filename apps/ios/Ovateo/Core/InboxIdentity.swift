import Foundation
import CryptoKit
import CommonCrypto

enum ChatError: LocalizedError {
    case invalid, identity, changed, unavailable, password
    var errorDescription: String? {
        switch self {
        case .invalid: "Die Nachricht konnte nicht sicher geprüft werden."
        case .identity: "Öffne dein bisheriges Postfach und bestätige die Verbindung."
        case .changed: "Die Empfängerschlüssel haben sich geändert. Prüfe sie vor dem Senden."
        case .unavailable: "Ein Schlüssel fehlt noch. Versuche es später erneut."
        case .password: "Prüfe die Sicherung und das Passwort. Zum Sichern sind mindestens 14 Zeichen nötig."
        }
    }
}

private extension Record {
    var bytes: Data {
        get throws {
            guard !string.isEmpty, let result = Data(base64URL: string) else { throw ChatError.invalid }
            return result
        }
    }
}

extension SymmetricKey {
    fileprivate var exported: Data { withUnsafeBytes { Data($0) } }
}

/// Kompatibel mit dem gemeinsamen Ovateo-Nachrichtenformat in packages/core/src/group-seal.ts.
struct InboxIdentity {
    static let type = "ovateo.group.v1"
    static let wrapping = "ECDH-ES+A256KW"
    private let encryption: P256.KeyAgreement.PrivateKey
    private let signing: P256.Signing.PrivateKey
    let kid: String
    var publicPart: [String: String] {
        ["kid": kid, "enc": encryption.publicKey.x963Representation.base64URL, "sign": signing.publicKey.x963Representation.base64URL]
    }

    static func identifier(_ enc: Data, _ sign: Data) throws -> String {
        guard enc != sign else { throw ChatError.invalid }
        return try Data(SHA256.hash(data: Record([type, enc.base64URL, sign.base64URL]).data())).base64URL
    }
    init(encryption: P256.KeyAgreement.PrivateKey = .init(), signing: P256.Signing.PrivateKey = .init()) throws {
        self.encryption = encryption
        self.signing = signing
        kid = try Self.identifier(encryption.publicKey.x963Representation, signing.publicKey.x963Representation)
    }
    private static func slot(_ owner: String, _ kid: String) -> String { "inbox." + owner + "." + kid }
    static func load(_ owner: String, expected: String) throws -> Self? {
        guard !owner.isEmpty, !expected.isEmpty else { return nil }
        let name = slot(owner, expected)
        let local = try SecureStorage.read(name)
        let synced = try? SecureStorage.read(name, synchronized: true)
        guard let data = local ?? synced else { return nil }
        guard data.count == 64 else { throw ChatError.identity }
        let pair = try Self(encryption: .init(rawRepresentation: data.prefix(32)), signing: .init(rawRepresentation: data.suffix(32)))
        guard pair.kid == expected else { throw ChatError.identity }
        // A device-only copy keeps the inbox usable when iCloud Keychain is disabled later.
        if local == nil { try SecureStorage.save(data, as: name) }
        if synced == nil { try? SecureStorage.save(data, as: name, synchronized: true) }
        return pair
    }
    func persist(owner: String) throws {
        guard !owner.isEmpty else { throw ChatError.identity }
        let name = Self.slot(owner, kid)
        let data = encryption.rawRepresentation + signing.rawRepresentation
        try SecureStorage.save(data, as: name)
        try? SecureStorage.save(data, as: name, synchronized: true)
    }

    private func signed(_ payload: Any, type: String) throws -> String {
        let header = try Record(["alg":"ES256", "typ":type, "kid":kid]).data().base64URL
        let protected = try header + "." + Record(payload).data().base64URL
        let signature = try signing.signature(for: Data(protected.utf8))
        return protected + "." + signature.rawRepresentation.base64URL
    }

    func registration(owner: String, previous: String? = nil) throws -> [String: Any] {
        let before: Any = previous as Any? ?? NSNull()
        let claim: [Any] = [owner, before, kid]
        return ["owner": owner, "previous": before, "key": publicPart, "proof": try signed(claim, type: Self.type + ".register")]
    }

    // JOSE Concat KDF, RFC 7518 §4.6.2, ohne optionale Party-Informationen.
    private static func wrappingKey(_ secret: SharedSecret) -> SymmetricKey {
        let alg = Data(wrapping.utf8)
        var input = Data([0, 0, 0, 1])
        secret.withUnsafeBytes { input.append(contentsOf: $0) }
        input.append(contentsOf: [0, 0, 0, UInt8(alg.count)])
        input.append(alg)
        input.append(contentsOf: [0,0,0,0, 0,0,0,0, 0,0,1,0])
        return SymmetricKey(data: SHA256.hash(data: input))
    }
    private static func jwk(_ point: Data) -> [String: String] {
        ["kty": "EC", "crv": "P-256", "x": point.dropFirst().prefix(32).base64URL, "y": point.suffix(32).base64URL]
    }

    func seal(body: String, files: [[String: Any]] = [], room: Record, group: String?, post: String = UUID().uuidString.lowercased(),
              reply: Record = Record(), kind: String = "message", revision: Int = 0, before: Int? = nil, price: String? = nil) throws -> String {
        let peers = room["peers"].array.filter { peer in before.map { peer["start"].number <= $0 } ?? true }
        guard room["waiting"].number == 0, peers.count <= 256,
              let sender = peers.first(where: { $0["me"].bool && $0["kid"].string == kid }),
              group != nil || sender["admin"].bool == room["admin"].bool,
              price == nil || (group == nil && sender["admin"].bool && ["offer", "files"].contains(kind)),
              !body.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || !files.isEmpty else { throw ChatError.unavailable }
        // Group reactions carry no role. Other messages use the authenticated directory entry.
        let creator = sender["admin"].bool && (group == nil || kind != "reaction")
        let headers: [String: Any] = ["group": group ?? room["creator"].string, "post": post, "creator": creator, "revision": revision,
                                      "action": kind == "reaction" ? "reaction" : "post", "enc": "A256GCM", "typ": Self.type,
                                      "sender": kid, "files": files.compactMap { $0["id"] as? String }]
        var h = headers
        h["reply"] = group == nil ? NSNull() : reply.raw
        if group == nil {
            h["direct"] = ["fan": room["fan"].string, "kind": kind, "reply": reply.raw, "price": Record(price).raw] as [String: Any]
        }
        let contentKey = SymmetricKey(size: .bits256)
        var recipients: [[String: Any]] = []
        for peer in peers {
            let pub = try peer["enc"].bytes
            let id = try Self.identifier(pub, peer["sign"].bytes)
            guard id == peer["kid"].string else { throw ChatError.invalid }
            let ephemeral = P256.KeyAgreement.PrivateKey()
            let shared = try ephemeral.sharedSecretFromKeyAgreement(with: .init(x963Representation: pub))
            let wrapped = try AES.KeyWrap.wrap(contentKey, using: Self.wrappingKey(shared))
            let header: [String: Any] = ["kid": id, "alg": Self.wrapping, "epk": Self.jwk(ephemeral.publicKey.x963Representation)]
            recipients.append(["header": header, "encrypted_key": wrapped.base64URL])
        }
        let protected = try Record(h).data().base64URL
        let plaintext = try Record(["body": body, "files": files]).data()
        let box = try AES.GCM.seal(plaintext, using: contentKey, authenticating: Data(protected.utf8))
        let envelope: [String: Any] = ["protected": protected, "iv": Data(box.nonce).base64URL, "tag": box.tag.base64URL,
                                       "ciphertext": box.ciphertext.base64URL, "recipients": recipients]
        return try signed(envelope, type: Self.type)
    }

    static let reactions = ["❤️", "👍", "😂", "😮", "😢", "🔥", "👏"]

    func reaction(_ value: Record, post: String, room: Record, group: String?) throws -> String {
        var row = value.object
        row["id"] = post
        row["revision"] = 0
        let result = try open(Record(row), room: room, group: group, reaction: true)
        guard Self.reactions.contains(result["body"].string), result["files"].array.isEmpty else { throw ChatError.invalid }
        return result["body"].string
    }

    func open(_ message: Record, room: Record, group: String?, fileSeal: Bool = false, reaction: Bool = false) throws -> Record {
        let wire = message[fileSeal ? "file_seal" : "seal"].string
        let parts = wire.components(separatedBy: ".")
        let sender = message["sender"]
        let from = message["from_creator"].bool
        let groupReaction = reaction && group != nil
        let id = try Self.identifier(sender["enc"].bytes, sender["sign"].bytes)
        guard parts.count == 3, sender["kid"].string == id,
              room["peers"].array.contains(where: { $0["kid"].string == id && (groupReaction || $0["admin"].bool == from) }) else { throw ChatError.invalid }
        let signingKey = try P256.Signing.PublicKey(x963Representation: sender["sign"].bytes)
        let signature = try P256.Signing.ECDSASignature(rawRepresentation: Record(parts[2]).bytes)
        guard signingKey.isValidSignature(signature, for: Data((parts[0] + "." + parts[1]).utf8)) else { throw ChatError.invalid }
        let jws = try Record(data: Record(parts[0]).bytes)
        guard jws["typ"].string == Self.type, jws["kid"].string == id, jws["alg"].string == "ES256" else { throw ChatError.invalid }
        let box = try Record(data: Record(parts[1]).bytes)
        let h = try Record(data: box["protected"].bytes)
        let recipients = box["recipients"].array
        let kids = Set(recipients.map { $0["header"]["kid"].string })
        guard h["typ"].string == Self.type, h["enc"].string == "A256GCM", h["sender"].string == id,
              h["post"].string == message.id, h["creator"].bool == from, h["action"].string == (reaction ? "reaction" : "post"),
              h["revision"].number == message["revision"].number, h["group"].string == (group ?? room["creator"].string),
              kids.count == recipients.count, kids.contains(id),
              let mine = recipients.first(where: { $0["header"]["kid"].string == kid }),
              mine["header"]["alg"].string == Self.wrapping else { throw ChatError.invalid }
        if group == nil {
            let direct = h["direct"]
            let unlock = message["unlock"]
            let kind = reaction ? "reaction" : fileSeal ? "files" : message["paid"].exists ? "paid" : unlock.exists ? "offer" : "message"
            let price = unlock["price"]
            let tag = price.exists ? price["currency"].string + "-" + String(price["amount_minor"].number) : ""
            guard !h["reply"].exists, direct["fan"].string == room["fan"].string, direct["kind"].string == kind,
                  direct["reply"].string == message["reply_to_id"].string, direct["price"].string == tag else { throw ChatError.invalid }
        } else {
            guard !h["direct"].exists, h["reply"].exists == message["reply_seq"].exists,
                  h["reply"].number == message["reply_seq"].number else { throw ChatError.invalid }
        }
        let epk = mine["header"]["epk"].exists ? mine["header"]["epk"] : h["epk"]
        guard epk["kty"].string == "EC", epk["crv"].string == "P-256" else { throw ChatError.invalid }
        let point = try Data([4]) + epk["x"].bytes + epk["y"].bytes
        let shared = try encryption.sharedSecretFromKeyAgreement(with: .init(x963Representation: point))
        let key = try AES.KeyWrap.unwrap(mine["encrypted_key"].bytes, using: Self.wrappingKey(shared))
        let encrypted = try AES.GCM.SealedBox(nonce: AES.GCM.Nonce(data: box["iv"].bytes), ciphertext: box["ciphertext"].bytes, tag: box["tag"].bytes)
        let clear = try Record(data: AES.GCM.open(encrypted, using: key, authenticating: Data(box["protected"].string.utf8)))
        guard clear["files"].array.map(\.id) == h["files"].array.map(\.string) else { throw ChatError.invalid }
        return clear
    }

    static func encryptFile(_ bytes: Data, scope: String, id: String, name: String, mime: String) throws -> (Data, [String: Any]) {
        let key = SymmetricKey(size: .bits256)
        let box = try AES.GCM.seal(bytes, using: key, authenticating: Record([type, scope, id]).data())
        return (box.ciphertext + box.tag, ["id": id, "key": key.exported.base64URL, "iv": Data(box.nonce).base64URL,
                                           "name": name, "type": mime, "bytes": bytes.count])
    }
    static func decryptFile(_ data: Data, scope: String, file: Record) throws -> Data {
        guard data.count == file["bytes"].number + 16 else { throw ChatError.invalid }
        let box = try AES.GCM.SealedBox(nonce: .init(data: file["iv"].bytes), ciphertext: data.dropLast(16), tag: data.suffix(16))
        return try AES.GCM.open(box, using: SymmetricKey(data: file["key"].bytes), authenticating: Record([type, scope, file.id]).data())
    }

    // Passwortgeschützte .ovkey-Dateien nutzen dasselbe PBES2-Profil wie der Webclient.
    private static let passwordAlg = "PBES2-HS512+A256KW"
    private static func backupKey(_ password: String, salt: Data) throws -> SymmetricKey {
        let input = Data(password.utf8)
        let salted = Data(passwordAlg.utf8) + Data([0]) + salt
        var result = Data(count: 32)
        let code = result.withUnsafeMutableBytes { out in
            input.withUnsafeBytes { pass in
                salted.withUnsafeBytes { bytes in
                    CCKeyDerivationPBKDF(CCPBKDFAlgorithm(kCCPBKDF2), pass.bindMemory(to: Int8.self).baseAddress, input.count,
                                      bytes.bindMemory(to: UInt8.self).baseAddress, salted.count,
                                      CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA512), 220000, out.bindMemory(to: UInt8.self).baseAddress, 32)
                }
            }
        }
        guard code == kCCSuccess else { throw ChatError.password }
        return SymmetricKey(data: result)
    }
    func backup(password: String) throws -> Data {
        guard password.count >= 14 else { throw ChatError.password }
        let salt = SymmetricKey(size: .bits128).exported
        let h = try Record(["typ": Self.type + ".backup", "alg": Self.passwordAlg, "p2c": 220000,
                            "p2s": salt.base64URL, "enc": "A256GCM"]).data().base64URL
        let cek = SymmetricKey(size: .bits256)
        let wrapped = try AES.KeyWrap.wrap(cek, using: Self.backupKey(password, salt: salt))
        let clear = try serialized()
        let box = try AES.GCM.seal(clear, using: cek, authenticating: Data(h.utf8))
        return Data([h, wrapped.base64URL, Data(box.nonce).base64URL, box.ciphertext.base64URL, box.tag.base64URL].joined(separator: ".").utf8)
    }
    static func restore(_ data: Data, password: String, expected: String) throws -> Self {
        guard data.count < 32000, let value = String(data: data, encoding: .utf8) else { throw ChatError.password }
        let parts = value.trimmingCharacters(in: .whitespacesAndNewlines).components(separatedBy: ".")
        guard parts.count == 5 else { throw ChatError.password }
        let h = try Record(data: Record(parts[0]).bytes)
        guard h["alg"].string == passwordAlg, h["enc"].string == "A256GCM", h["typ"].string == type + ".backup",
              h["p2c"].number == 220000 else { throw ChatError.password }
        let key = try AES.KeyWrap.unwrap(Record(parts[1]).bytes, using: backupKey(password, salt: h["p2s"].bytes))
        let box = try AES.GCM.SealedBox(nonce: .init(data: Record(parts[2]).bytes), ciphertext: Record(parts[3]).bytes, tag: Record(parts[4]).bytes)
        return try fromSerialized(AES.GCM.open(box, using: key, authenticating: Data(parts[0].utf8)), expected: expected)
    }

    private func serialized() throws -> Data {
        var enc = Self.jwk(encryption.publicKey.x963Representation)
        enc["d"] = encryption.rawRepresentation.base64URL
        var sign = Self.jwk(signing.publicKey.x963Representation)
        sign["d"] = signing.rawRepresentation.base64URL
        return try Record(["public": publicPart, "enc": enc, "sign": sign]).data()
    }

    private static func fromSerialized(_ data: Data, expected: String) throws -> Self {
        let identity = try Record(data: data)
        let recovered = try Self(encryption: .init(rawRepresentation: identity["enc"]["d"].bytes), signing: .init(rawRepresentation: identity["sign"]["d"].bytes))
        guard recovered.kid == expected, identity["public"]["kid"].string == expected else { throw ChatError.identity }
        return recovered
    }
}

extension InboxIdentity {
    private static let syncType = "ovateo.inbox.sync.v1"

    private static func validate(_ part: Record) throws -> String {
        let enc = try part["enc"].bytes, sign = try part["sign"].bytes
        let id = try identifier(enc, sign)
        guard part["kid"].string == id else { throw ChatError.invalid }
        _ = try P256.KeyAgreement.PublicKey(x963Representation: enc)
        _ = try P256.Signing.PublicKey(x963Representation: sign)
        return id
    }

    static func pairingCode(_ target: Record) throws -> String {
        let id = try validate(target)
        let bytes = try Record(id).bytes
        return stride(from: 0, to: 8, by: 2).map {
            String(format: "%02X%02X", bytes[$0], bytes[$0 + 1])
        }.joined(separator: " ")
    }

    /// Only after the user has compared the two locally derived codes.
    func transfer(owner: String, request: String, target: Record) throws -> String {
        let id = try Self.validate(target)
        guard id != kid else { throw ChatError.invalid }
        let ephemeral = P256.KeyAgreement.PrivateKey()
        let shared = try ephemeral.sharedSecretFromKeyAgreement(with: .init(x963Representation: target["enc"].bytes))
        let h = try Record(["typ": Self.syncType, "alg": Self.wrapping, "enc": "A256GCM", "kid": id,
                            "epk": Self.jwk(ephemeral.publicKey.x963Representation)] as [String: Any]).data().base64URL
        let key = SymmetricKey(size: .bits256)
        let wrapped = try AES.KeyWrap.wrap(key, using: Self.wrappingKey(shared))
        let box = try AES.GCM.seal(serialized(), using: key, authenticating: Data(h.utf8))
        let wire = [h, wrapped.base64URL, Data(box.nonce).base64URL, box.ciphertext.base64URL, box.tag.base64URL].joined(separator: ".")
        return try signed(["owner": owner, "request": request, "target": id, "box": wire], type: Self.syncType)
    }

    func receive(_ wire: String, owner: String, request: String, sender: Record) throws -> Self {
        let expected = try Self.validate(sender)
        let parts = wire.components(separatedBy: ".")
        guard wire.utf8.count <= 6400, parts.count == 3 else { throw ChatError.invalid }
        let signer = try P256.Signing.PublicKey(x963Representation: sender["sign"].bytes)
        let signature = try P256.Signing.ECDSASignature(rawRepresentation: Record(parts[2]).bytes)
        guard signer.isValidSignature(signature, for: Data((parts[0] + "." + parts[1]).utf8)) else { throw ChatError.invalid }
        let header = try Record(data: Record(parts[0]).bytes)
        let claim = try Record(data: Record(parts[1]).bytes)
        guard header["typ"].string == Self.syncType, header["kid"].string == expected, header["alg"].string == "ES256",
              claim["owner"].string == owner, claim["request"].string == request, claim["target"].string == kid else {
            throw ChatError.invalid
        }
        let fields = claim["box"].string.components(separatedBy: ".")
        guard fields.count == 5 else { throw ChatError.invalid }
        let h = try Record(data: Record(fields[0]).bytes)
        let epk = h["epk"]
        guard h["alg"].string == Self.wrapping, h["enc"].string == "A256GCM", h["typ"].string == Self.syncType,
              h["kid"].string == kid, epk["kty"].string == "EC", epk["crv"].string == "P-256" else { throw ChatError.invalid }
        let point = try Data([4]) + epk["x"].bytes + epk["y"].bytes
        let secret = try encryption.sharedSecretFromKeyAgreement(with: .init(x963Representation: point))
        let key = try AES.KeyWrap.unwrap(Record(fields[1]).bytes, using: Self.wrappingKey(secret))
        let box = try AES.GCM.SealedBox(nonce: .init(data: Record(fields[2]).bytes), ciphertext: Record(fields[3]).bytes, tag: Record(fields[4]).bytes)
        return try Self.fromSerialized(AES.GCM.open(box, using: key, authenticating: Data(fields[0].utf8)), expected: expected)
    }
}
