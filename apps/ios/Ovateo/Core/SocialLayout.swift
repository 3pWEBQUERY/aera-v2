import Foundation
import SwiftUI

extension Member {
  // Website publication is owner-only. A team selection always takes precedence over the personal page.
  var socialEditorID: String? { team == nil ? creatorId : nil }
  var socialComposerID: String? {
    guard let team else { return creatorId }
    return team.roles.contains("editorial") ? team.creatorId : nil
  }
}

/// Only a published, server-projected profile is eligible for display.
/// Audience levels, accessible collections and forum membership are decided by the API.
struct SocialLayout {
  let profile: CreatorProfile
  let site, page, block, social: Record
  let targets: [Record]
  var slug: String { page["slug"].string }
  var creator: Creator { profile.creator }
  var board: String? { target(social["board"].string, prefix: "board:")?["key"].string }
  var highlights: [Record] {
    social["highlights"].array.compactMap { target($0.string, prefix: "collection:") }
  }
  var style: Record { site["style"] }
  var hasDiscussion: Bool { site["article"]["forum"].raw as? Bool != false }
  var title: String { block["title"].string.nonempty ?? creator.name }
  var bio: String { block["text"].string.nonempty ?? creator.bio ?? "" }
  var membership: Bool {
    social["showMembership"].raw as? Bool != false && !profile.page["tiers"].array.isEmpty
  }
  var showFollow: Bool { block["showFollow"].raw as? Bool != false }
  var showMessage: Bool {
    block["showMessage"].raw as? Bool != false && profile.page["messages_enabled"].bool
  }
  var hasShare: Bool { social["showShare"].raw as? Bool != false }

  init?(_ profile: CreatorProfile) {
    let website = profile.page["website"]
    let site = website["site"]
    guard site["format"].number == 1 else { return nil }
    for page in site["pages"].array {
      guard
        let block = page["blocks"].array.first(where: {
          $0["visible"].bool && $0["kind"].string == "hero"
            && ["gallery", "club", "feed"].contains($0["social"]["variant"].string)
        })
      else { continue }
      self.profile = profile
      self.site = site
      self.page = page
      self.block = block
      self.social = block["social"]
      self.targets = website["targets"].array
      return
    }
    return nil
  }
  func matches(_ url: URL) -> Bool {
    guard let link = SocialLink(url), link.handle == creator.handle else { return false }
    return link.slug == slug
      || profile.page["website"]["aliases"][link.slug].string.nonempty == page.id
  }
  func url(tab: String) -> URL? {
    let path = creator.site + (slug.isEmpty ? "" : "/" + slug.segment)
    let key = social["tabs"].array.first { $0["key"].string == tab }?["key"].string
    return Routes.url(Routes.query(path, [("ansicht", key)]))
  }
  func target(_ key: String, prefix: String) -> Record? {
    guard key.hasPrefix(prefix) else { return nil }
    return targets.first { $0["key"].string == key && !$0["locked"].bool }
  }
  func galleryPhoto(_ post: Post) -> Photo? {
    guard post.hasAccess else { return post.locked?.preview }
    guard var result = post.cover else { return nil }
    if let crop = social["crops"].array.first(where: { $0["post"].string == "post:" + post.id }) {
      result.crop = Photo.Crop(x: Double(crop["x"].number), y: Double(crop["y"].number), zoom: 100)
    }
    return result
  }
  func cover(phone: Bool) -> Photo? {
    let mobile = phone ? social : Record()
    let x = mobile["phoneFocalX"].raw as? Int ?? block["focalX"].raw as? Int ?? 50
    let y = mobile["phoneFocal"].raw as? Int ?? block["focal"].raw as? Int ?? 50
    let crop = Photo.Crop(
      x: Double(x), y: Double(y), zoom: Double(max(100, block["imageZoom"].number)))
    return Self.photo(id: block["img"].string, crop: crop, alt: block["alt"].string.nonempty)
  }
  static func photo(id: String, crop: Photo.Crop? = nil, alt: String? = nil) -> Photo? {
    guard let id = UUID(uuidString: id) else { return nil }
    return Photo(crop: crop, url: "/v1/images/" + id.uuidString.lowercased() + "/display", alt: alt)
  }
  var events: [Record] {
    let today = Date.now.ISO8601Format().prefix(10)
    return site["pages"].array.flatMap { $0["blocks"].array }
      .filter { $0["kind"].string == "events" && $0["visible"].bool }
      .flatMap { $0["entries"].array }
      .filter {
        $0["body"].string.count == 10 && $0["body"].string >= today
          && ($0["body"].string + "T00:00:00Z").apiDate != nil
      }
      .sorted { $0["body"].string < $1["body"].string }
  }
  var groups: [Record] {
    profile.page["group_offers"].array.filter {
      $0["starts_at"].string.prefix(10) >= Date.now.ISO8601Format().prefix(10)
    }
  }
  func tabs(hasPosts: Bool) -> [Record] {
    var seen = Set<String>()
    return social["tabs"].array.filter { tab in
      let key = tab["key"].string
      guard seen.insert(key).inserted else { return false }
      switch key {
      case "gallery", "feed": return hasPosts
      case "club": return board != nil
      case "chat":
        return targets.contains { $0["key"].string.hasPrefix("room:") && !$0["locked"].bool }
      case "events": return !events.isEmpty || !groups.isEmpty
      case "shop":
        return !profile.page["products"].array.isEmpty || !profile.page["bundles"].array.isEmpty
      case "courses": return !profile.page["courses"].array.isEmpty
      case "live": return !profile.page["live"].array.isEmpty
      case "membership":
        return !profile.page["tiers"].array.isEmpty || !profile.page["passes"].array.isEmpty
      default: return false
      }
    }
  }
  func selection(_ requested: String?, tabs: [Record]) -> String {
    let keys = tabs.map { $0["key"].string }
    return [requested, social["start"].string, keys.first].compactMap { $0 }.first(
      where: keys.contains) ?? ""
  }
  var actions: [(String, String)] {
    var pairs = [
      (block["button"].string, block["target"].string),
      (block["second"].string, block["secondTarget"].string),
    ]
    pairs += block["items"].array.filter { !$0["hidden"].bool }.map {
      ($0["label"].string, $0["target"].string)
    }
    return pairs.filter { !$0.0.isEmpty && !$0.1.isEmpty }
  }
}

struct SocialLink {
  let handle, slug: String
  enum Filter: Hashable {
    case search(String)
    case tag(String)
    case collectionSlug(String)
    case collection(String, String)
    var title: String {
      switch self {
      case .search(let query), .collectionSlug(let query), .collection(_, let query): return query
      case .tag(let value): return "#" + value
      }
    }
  }
  let filter: Filter?
  let tab: String?
  init?(_ url: URL) {
    guard Routes.secure(url), Routes.belongsToOvateo(url), let host = url.host?.lowercased() else {
      return nil
    }
    var parts = url.path(percentEncoded: false).split(separator: "/").map(String.init)
    if host == Routes.host {
      guard parts.first == "c", parts.count >= 2 else { return nil }
      parts.removeFirst()
    } else {
      guard host.split(separator: ".").count == 3, let name = host.split(separator: ".").first,
        !["help", "hilfe", "fm", "sponsoring"].contains(String(name))
      else { return nil }
      parts.insert(String(name), at: 0)
    }
    guard (1...2).contains(parts.count),
      parts[0].range(of: "^[a-z0-9][a-z0-9_-]{0,59}$", options: .regularExpression) != nil
    else { return nil }
    handle = parts[0]
    slug = parts.dropFirst().first ?? ""
    guard slug.isEmpty || Self.isSubpage(slug) else { return nil }
    let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
    func value(_ key: String, _ limit: Int = 100) -> String? {
      let matches = query.filter { $0.name == key }
      guard matches.count == 1, let raw = matches[0].value else { return nil }
      return String(raw.trimmingCharacters(in: .whitespacesAndNewlines).prefix(limit)).nonempty
    }
    tab = value("ansicht")
    if let text = value("suche") {
      filter = .search(text)
    } else if let tag = value("schlagwort", 40) {
      filter = .tag(tag)
    } else if let slug = value("sammlung") {
      filter = .collectionSlug(slug)
    } else {
      filter = nil
    }
  }
  static func isSubpage(_ slug: String) -> Bool {
    !reserved.contains(slug) && slug.count <= 60
      && slug.range(of: "^[a-z0-9]+(?:-[a-z0-9]+)*$", options: .regularExpression) != nil
  }
  private static let reserved = Set(
    "beitraege forum chat shop kurse mitgliedschaft links aktion beitrag produkt bundle kurs kaufen serie vereinsheft studio seite konto anmelden abmelden start api v1 c impressum datenschutz links bibliothek vorschaubild podcastbild hilfe entdecken folgen nachricht registrieren sponsoring admin auth settings einladen melden passwort zahlungen anfragen calls postfach benachrichtigungen mitglied abo dashboard agb profil einstellungen sicherheit einrichten sprache willkommen checkout passkey email weiter verifizieren newsletter sitemap live stream-shop bestellungen beteiligungen e einbetten einladung einwilligung empfehlen fan-pass fm fm-obs geschenk inhaltsrichtlinie kaeufe kooperationen l leseliste mein-heft mitgliedschaften mitteilungen nutzungsbedingungen offline stream-alerts stream-freigabe stream-overlay team termin uebersicht w warteliste"
      .split(separator: " ").map(String.init))
}

extension Post.Media {
  var socialItem: Record {
    var values: [String: Any] = [
      "id": id, "kind": kind, "progress_ms": progressMs ?? 0, "title": title ?? "",
    ]
    values["chapters"] = (chapters ?? []).map {
      ["starts_at_ms": $0.startsAtMs, "title": $0.title] as [String: Any]
    }
    values["captions"] = (captions ?? []).map {
      ["id": $0.id, "language": $0.language, "label": $0.label]
    }
    return Record(values)
  }
}
