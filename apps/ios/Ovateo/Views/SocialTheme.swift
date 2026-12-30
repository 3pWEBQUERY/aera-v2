import SwiftUI

struct SocialTheme {
  let paper, ink, accent, buttonInk: Color
  let heading: Font
  let radius: CGFloat

  init(layout: SocialLayout) {
    let style = layout.style
    let bg = Paint(style["bg"].string) ?? Paint(0xffffff)
    let foreground = Paint(style["ink"].string) ?? bg.readable
    let brand = Paint(style["color"].string) ?? Paint(0x294bd9)
    paper = bg.color
    ink = foreground.contrast(bg) >= 4.5 ? foreground.color : bg.readable.color
    accent = brand.contrast(bg) >= 1.4 ? brand.color : ink
    buttonInk = brand.contrast(bg) >= 1.4 ? brand.readable.color : paper
    let design: Font.Design =
      switch style["font"].string {
      case "news": .serif
      case "archivo": .rounded
      default: .default
      }
    heading = .system(.title, design: design, weight: .bold)
    radius = CGFloat(min(26, max(0, style["r"].raw as? Int ?? 14)))
  }

  struct Paint {
    let r, g, b: Double
    init?(_ hex: String) {
      guard hex.hasPrefix("#"), hex.count == 7, let rgb = Int(hex.dropFirst(), radix: 16) else {
        return nil
      }
      self.init(rgb)
    }
    init(_ rgb: Int) {
      r = Double(rgb >> 16 & 255) / 255
      g = Double(rgb >> 8 & 255) / 255
      b = Double(rgb & 255) / 255
    }
    var color: Color { Color(red: r, green: g, blue: b) }
    var brightness: Double {
      func component(_ n: Double) -> Double {
        n <= 0.04045 ? n / 12.92 : pow((n + 0.055) / 1.055, 2.4)
      }
      return component(r) * 0.2126 + component(g) * 0.7152 + component(b) * 0.0722
    }
    func contrast(_ other: Paint) -> Double {
      (max(brightness, other.brightness) + 0.05) / (min(brightness, other.brightness) + 0.05)
    }
    var readable: Paint {
      contrast(Paint(0)) > contrast(Paint(0xffffff)) ? Paint(0) : Paint(0xffffff)
    }
  }
  static func icon(_ tab: String) -> String {
    [
      "gallery": "square.grid.3x3", "feed": "rectangle.stack", "club": "person.2",
      "chat": "bubble.left.and.bubble.right", "events": "calendar",
      "live": "dot.radiowaves.left.and.right", "membership": "heart", "shop": "bag",
      "courses": "book",
    ][tab] ?? "square"
  }
}

extension SocialLayout {
  func actionURL(_ key: String) -> URL? {
    if key.hasPrefix("url:"), let url = URL(string: String(key.dropFirst(4))), Routes.secure(url) {
      return url
    }
    if key.hasPrefix("page:"),
      let item = site["pages"].array.first(where: { $0.id == String(key.dropFirst(5)) })
    {
      return Routes.url(
        creator.site + (item["slug"].string.nonempty.map { "/" + $0.segment } ?? ""))
    }
    guard let destination = targets.first(where: { $0["key"].string == key && !$0["locked"].bool })
    else { return nil }
    if key == "hub:message" { return Routes.url("/nachricht/" + creator.handle.segment) }
    let path = destination["path"].string
    guard path.hasPrefix("/"), !path.hasPrefix("//"),
      let url = Routes.url(creator.site + path), Routes.allowed(url)
    else { return nil }
    return url
  }
}
