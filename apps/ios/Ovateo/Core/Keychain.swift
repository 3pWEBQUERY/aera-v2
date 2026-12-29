import Foundation
import Security

enum SecureStorage {
    #if os(macOS)
    // An ad-hoc XCTest host must never access a Developer ID session or a member's saved keys.
    #if DEBUG
    static let isTesting = NSClassFromString("XCTestCase") != nil ||
        ProcessInfo.processInfo.environment["XCTestConfigurationFilePath"] != nil ||
        ProcessInfo.processInfo.environment["OVATEO_TEST_HOST"] == "1"
    static let service = isTesting ? "com.ovateo.mac.tests." + UUID().uuidString : "com.ovateo.mac.debug"
    #else
    static let service = "com.ovateo.mac"
    #endif
    #endif
    static func query(_ account: String, synchronized: Bool = false) -> [String: Any] {
        #if os(macOS)
        // The locally signed app uses the login keychain, without an iCloud access group.
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
         kSecAttrAccount as String: (synchronized ? "identity." : "") + account]
        #else
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "com.ovateo.members",
         kSecAttrAccount as String: account, kSecAttrSynchronizable as String: synchronized]
        #endif
    }
    static func read(_ account: String, synchronized: Bool = false) throws -> Data? {
        var query = query(account, synchronized: synchronized)
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        let code = SecItemCopyMatching(query as CFDictionary, &result)
        if code == errSecItemNotFound { return nil }
        guard code == errSecSuccess, let data = result as? Data else { throw APIError.unexpected }
        return data
    }
    static func save(_ data: Data, as account: String, synchronized: Bool = false) throws {
        let query = query(account, synchronized: synchronized)
        let attrs = [kSecValueData as String: data as Any, kSecAttrAccessible as String: synchronized ? kSecAttrAccessibleWhenUnlocked : kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
        let status = SecItemUpdate(query as CFDictionary, attrs as CFDictionary)
        if status == errSecSuccess { return }
        guard status == errSecItemNotFound,
              SecItemAdd(query.merging(attrs) { _, v in v } as CFDictionary, nil) == errSecSuccess else { throw APIError.unexpected }
    }
    static func remove(_ account: String, synchronized: Bool = false) {
        SecItemDelete(query(account, synchronized: synchronized) as CFDictionary)
    }
}

struct NativeSession: Codable {
    let token: String
    let csrf: String
    let expires: Date
    static let key = "session.v1"

    init(cookies: [HTTPCookie]) throws {
        guard let auth = cookies.first(where: { $0.name == "session" && $0.isSecure && $0.isHTTPOnly }),
              let anti = cookies.first(where: { $0.name == "csrf" && $0.isSecure }),
              let end = auth.expiresDate, end > Date() else { throw APIError.expired }
        token = auth.value
        csrf = anti.value
        expires = end
    }

    var cookies: [HTTPCookie] {
        guard expires > Date() else { return [] }
        return [("session", token), ("csrf", csrf)].compactMap { name, value in
            HTTPCookie(properties: [.name: name, .value: value, .domain: Routes.host, .path: "/", .secure: "TRUE", .expires: expires])
        }
    }
    static func load() -> [HTTPCookie] {
        guard let data = try? SecureStorage.read(key),
              let value = try? JSONDecoder().decode(Self.self, from: data) else { return [] }
        return value.cookies
    }
}
