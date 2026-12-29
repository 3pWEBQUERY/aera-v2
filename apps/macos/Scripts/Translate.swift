// Optional authoring step on a Mac with the six target languages installed.
// No service, network translation API or runtime dependency in the app.
import Foundation
import Translation

let languages = ["en", "fr", "it", "es", "pt", "nl"]
let file = URL(fileURLWithPath: "Scripts/GeneratedLabels.json")
let input = URL(fileURLWithPath: "dist/missing.json")
let missing = try JSONDecoder().decode([String].self, from: Data(contentsOf: input))
var catalog: [String: [String]] = [:]
if FileManager.default.fileExists(atPath: file.path) {
    catalog = try JSONDecoder().decode([String: [String]].self, from: Data(contentsOf: file))
}
let format = try NSRegularExpression(pattern: "%(?:lld|@|%)")
let protected = ["Ovateo", "Apple", "FM", "WebRTC", "Stripe", "vs.", "CH, DE, AT", "PDF", "E-Mail", "Passkey", "Apple Pay", "Google Pay", "Discord", "YouTube", "Instagram", "TikTok", "Twitch", "Spotify"]
struct Entry {
    var source: String
    var tokens: [String] = []
    var masked: String
    var prefix: String
    var suffix: String
    init(_ key: String) {
        source = key
        prefix = String(key.prefix(while: \.isWhitespace))
        suffix = String(key.reversed().prefix(while: \.isWhitespace).reversed())
        let plain = key.trimmingCharacters(in: .whitespacesAndNewlines)
        masked = plain
        let matches = format.matches(in: plain, range: NSRange(plain.startIndex..., in: plain))
        for (i, match) in matches.enumerated().reversed() {
            tokens.insert((plain as NSString).substring(with: match.range), at: 0)
            masked = (masked as NSString).replacingCharacters(in: match.range, with: String(8510 + i))
        }
    }
    var literal: Bool {
        !masked.contains(where: \.isLetter) || protected.contains(masked) ||
            masked.hasPrefix("https://") || masked.hasPrefix("ovateo.com/")
    }
    func restore(_ translation: String) -> String? {
        var result = translation.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !result.isEmpty else { return nil }
        for (i, token) in tokens.enumerated() {
            let value = String(8510 + i)
            guard result.components(separatedBy: value).count == 2 else { return nil }
            result = result.replacingOccurrences(of: value, with: token)
        }
        let arguments = format.matches(in: result, range: NSRange(result.startIndex..., in: result)).map {
            (result as NSString).substring(with: $0.range)
        }
        guard arguments == tokens else { return nil }
        if masked.first?.isUppercase == true && result.first?.isLowercase == true {
            result = result.prefix(1).uppercased() + result.dropFirst()
        }
        return prefix + result + suffix
    }
}
let entries = missing.map(Entry.init)
let encoder = JSONEncoder()
encoder.outputFormatting = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
for (i, language) in languages.enumerated() {
    let source = Locale.Language(identifier: "de")
    let target = Locale.Language(identifier: language)
    guard await LanguageAvailability().status(from: source, to: target) == .installed else {
        fatalError("Install \(language) before generating translations")
    }
    let session = TranslationSession(installedSource: source, target: target)
    let items = entries.filter { (catalog[$0.source]?.count ?? 0) == i }
    for e in items where e.literal { catalog[e.source, default: []].append(e.source) }
    let translatable = items.filter { !$0.literal }
    for start in stride(from: 0, to: translatable.count, by: 45) {
        let chunk = translatable[start..<min(start + 45, translatable.count)]
        let requests = chunk.indices.map { TranslationSession.Request(sourceText: translatable[$0].masked, clientIdentifier: String($0)) }
        for response in try await session.translations(from: requests) {
            guard let id = response.clientIdentifier, let index = Int(id) else { continue }
            let entry = translatable[index]
            if let value = entry.restore(response.targetText) {
                catalog[entry.source, default: []].append(value)
            } else {
                print("Review", language, entry.source)
            }
        }
    }
    print(language, items.count)
}
for key in missing where catalog[key]?.count != languages.count { catalog[key] = nil }
try (encoder.encode(catalog) + Data([10])).write(to: file, options: .atomic)
