import CoreText
import SwiftUI

enum CreatorTypeface {
    static let fonts = ["system", "fraunces", "newsreader", "grotesk", "nunito", "archivo"]
    static let titles = [
        "system": "System", "fraunces": "Fraunces", "newsreader": "Newsreader", "grotesk": "Space Grotesk",
        "nunito": "Nunito", "archivo": "Archivo",
    ]
    // Register only inside this process. The family names of the variable fonts vary with the default axis.
    static let available: [String: CTFontDescriptor] = {
        var descriptors = [String: CTFontDescriptor]()
        for key in Array(fonts.dropFirst()) + ["sans"] {
            let file = key == "grotesk" ? "space-grotesk" : key
            guard let url = Bundle.main.url(forResource: file, withExtension: "woff2", subdirectory: "CreatorFonts")
            else { continue }
            CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
            if let descriptor = (CTFontManagerCreateFontDescriptorsFromURL(url as CFURL) as? [CTFontDescriptor])?.first
            {
                descriptors[key] = descriptor
            }
        }
        return descriptors
    }()
    static func font(_ key: String, title: Bool, points: CGFloat? = nil) -> Font {
        guard let base = available[key], title || key != "fraunces" else { return points.map { Font.system(size:$0,weight:title ? .bold : .regular) } ?? (title ? .title.bold() : .body) }
        let weight: CGFloat = title ? (key == "nunito" ? 800 : 600) : 400
        var descriptor = CTFontDescriptorCreateCopyWithVariation(base, NSNumber(value: 0x7767_6874), weight)
        if key == "archivo" && title {
            descriptor = CTFontDescriptorCreateCopyWithVariation(descriptor, NSNumber(value: 0x7764_7468), 118)
        }
        return Font(CTFontCreateWithFontDescriptor(descriptor, points ?? (title ? 26 : 14), nil))
    }
}

struct CreatorSurface: ViewModifier {
    let theme: Record
    @Environment(\.colorScheme) private var fallback
    func body(content: Content) -> some View {
        let bg = theme["background_color"].string
        let fg = theme["text_color"].string.nonempty ?? StudioColors.foreground(bg)
        let mode = theme["mode"].string
        let scheme: ColorScheme = mode == "light" ? .light : mode == "dark" ? .dark : fallback
        content
            .font(CreatorTypeface.font(theme["font"].string, title: false))
            .foregroundColor(bg.isEmpty ? nil : StudioColors.color(fg))
            .tint(StudioColors.color(theme["accent_color"].string))
            .background(bg.isEmpty ? Color(nsColor: .windowBackgroundColor) : StudioColors.color(bg))
            .environment(\.colorScheme, bg.isEmpty ? scheme : StudioColors.luminance(bg) < 0.18 ? .dark : .light)
    }
}

struct BrandImage: View {
    let id: String
    let tint: String
    @Environment(Session.self) private var session
    @State private var picture: NSImage?
    var body: some View {
        Group {
            if let picture {
                Image(nsImage: picture).renderingMode(tint.isEmpty ? .original : .template)
                    .resizable().scaledToFit().foregroundStyle(StudioColors.color(tint))
                    .frame(maxWidth: 180, maxHeight: 66, alignment: .leading)
            }
        }.task(id: id) {
            picture = nil
            if !id.isEmpty { picture = try? await session.api.image("/v1/images/" + id.segment + "/display") }
        }
    }
}

enum CreatorNetworks {
    static let keys = ["instagram", "x", "facebook", "tiktok"]
    static let names = ["instagram": "Instagram", "x": "X (Twitter)", "facebook": "Facebook", "tiktok": "TikTok"]
    static func address(_ text: String, network: String) -> String? {
        let bases = [
            "instagram": "https://www.instagram.com/", "x": "https://x.com/", "facebook": "https://www.facebook.com/",
            "tiktok": "https://www.tiktok.com/@",
        ]
        guard let base = bases[network], text.marketLength(1, 500) else { return nil }
        var name = text.trimmedMarketText
        if name.contains("/") {
            let input = name.contains("://") ? name : "https://" + name
            guard let parts = URLComponents(string: input), let scheme = parts.scheme?.lowercased(),
                ["http", "https"].contains(scheme),
                parts.user == nil, parts.password == nil, parts.port == nil, let host = parts.host?.lowercased()
            else { return nil }
            let domain = host.replacingOccurrences(of: "^(www|m)[.]", with: "", options: .regularExpression)
            guard domain == network + ".com" || (network == "x" && domain == "twitter.com") else { return nil }
            var path = parts.percentEncodedPath
            if path.hasSuffix("/") { path.removeLast() }
            if network == "facebook" {
                if path == "/profile.php" {
                    guard let code = parts.queryItems?.first(where: { $0.name == "id" })?.value,
                        code.range(of: "^[0-9]{1,25}$", options: .regularExpression) != nil
                    else { return nil }
                    return base + "profile.php?id=" + code
                }
                if path.range(of: "^/app_scoped_user_id/[0-9]{1,25}$", options: .regularExpression) != nil {
                    return base + String(path.dropFirst()) + "/"
                }
            }
            guard path.hasPrefix("/") else { return nil }
            name = String(path.dropFirst())
        }
        if name.first == "@" { name.removeFirst() }
        let pattern =
            network == "x"
            ? "^[A-Za-z0-9_]{1,15}$" : network == "instagram" ? "^[A-Za-z0-9_.]{1,30}$" : "^[A-Za-z0-9_.-]{1,100}$"
        guard name.range(of: pattern, options: .regularExpression) != nil,
            name.range(of: "[A-Za-z0-9_]", options: .regularExpression) != nil
        else { return nil }
        return base + name
    }
}

struct CreatorDesignDraft {
    let original: Record
    var accent: String
    var background: String
    var text: String
    var font: String
    var mode: String
    var layout: String
    var logo: String
    var vector: Bool
    var tint: String
    var hidden: Bool
    var links = [String: String]()
    init(_ theme: Record) {
        original = theme
        accent = theme["accent_color"].string.nonempty ?? "#006c70"
        background = theme["background_color"].string
        text = theme["text_color"].string
        font = theme["font"].string.nonempty ?? "system"
        mode = theme["mode"].string.nonempty ?? "auto"
        layout = theme["layout"].string.nonempty ?? "split"
        logo = theme["logo"]["media_id"].string
        vector = theme["logo_is_svg"].bool
        tint = theme["logo_color"].string
        hidden = theme["hide_platform_badge"].bool
        for row in theme["social_links"].array { links[row["network"].string] = row["url"].string }
    }
    var contrast: Double {
        let a = StudioColors.luminance(background)
        let b = StudioColors.luminance(text.nonempty ?? StudioColors.foreground(background))
        return (max(a, b) + 0.05) / (min(a, b) + 0.05)
    }
    var preview: Record {
        Record([
            "accent_color": accent, "background_color": background, "text_color": text, "font": font, "mode": mode,
            "layout": layout,
        ])
    }
    func data() throws -> [String: Any] {
        guard background.isEmpty || contrast >= 4.5 else {
            throw EditFailure("Wähle für Text und Hintergrund einen Kontrast von mindestens 4,5 zu 1.")
        }
        let before = CreatorDesignDraft(original)
        var result = [String: Any]()
        for key in ["accent_color", "background_color", "text_color", "mode", "layout", "font"] {
            let value = key == "text_color" && background.isEmpty ? "" : preview[key].string
            if value != before.preview[key].string { result[key] = value.nonempty as Any? ?? NSNull() }
        }
        if logo != before.logo {
            result["logo_media_id"] = logo.nonempty as Any? ?? NSNull()
            result["logo_is_svg"] = vector && !logo.isEmpty
        }
        if tint != before.tint || logo != before.logo {
            result["logo_color"] = vector && !logo.isEmpty ? (tint.nonempty as Any? ?? NSNull()) : NSNull()
        }
        if hidden != before.hidden { result["hide_platform_badge"] = hidden }
        if links != before.links {
            result["social_links"] = try CreatorNetworks.keys.compactMap { network -> [String: String]? in
                guard let raw = links[network]?.trimmedMarketText.nonempty else { return nil }
                guard let url = CreatorNetworks.address(raw, network: network) else {
                    throw EditFailure(
                        "Prüfe die Profiladresse für " + (CreatorNetworks.names[network] ?? network) + ".")
                }
                return ["network": network, "url": url]
            }
        }
        return result
    }
}
