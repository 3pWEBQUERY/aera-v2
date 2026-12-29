import SwiftUI

struct CreatorChannel: Identifiable {
    static let names = [
        "twitch": "Twitch", "youtube": "YouTube", "kick": "Kick", "discord": "Discord",
        "instagram": "Instagram", "tiktok": "TikTok", "x": "X", "facebook": "Facebook",
        "spotify": "Spotify", "applemusic": "Apple Music", "applepodcasts": "Apple Podcasts",
        "soundcloud": "SoundCloud", "bandcamp": "Bandcamp", "tidal": "TIDAL", "threads": "Threads",
        "bluesky": "Bluesky", "mastodon": "Mastodon", "linkedin": "LinkedIn", "pinterest": "Pinterest",
        "snapchat": "Snapchat", "reddit": "Reddit", "whatsapp": "WhatsApp", "telegram": "Telegram",
        "signal": "Signal", "github": "GitHub", "behance": "Behance", "dribbble": "Dribbble",
        "medium": "Medium", "substack": "Substack", "etsy": "Etsy", "vimeo": "Vimeo",
        "email": "E-Mail", "website": "Website",
    ]

    let network: String
    let url: URL
    let label: String
    var id: URL { url }

    init?(_ row: Record) {
        let key = row.text("platform", "network").lowercased()
        if key == "email" {
            guard let address = URLComponents(string: row["url"].string),
                  address.scheme == "mailto", address.host == nil, address.path.contains("@"),
                  address.query == nil, address.fragment == nil, let mail = address.url else { return nil }
            url = mail
        } else {
            guard let destination = row.mediaURL, destination.host?.isEmpty == false else { return nil }
            url = destination
        }
        network = Self.names[key] == nil ? "website" : key
        let name = Self.names[key] ?? url.host ?? "Website"
        label = row["channel"].string.nonempty.map { "\($0) auf \(name)" } ?? name
    }

    static func links(_ rows: [Record]) -> [Self] {
        var seen = Set<URL>()
        return rows.compactMap(Self.init).filter { seen.insert($0.url).inserted }
    }

    static func profile(_ page: Record) -> [Self] {
        links(page["channels"].array + page["theme"]["social_links"].array)
    }
}

struct CreatorChannels: View {
    let channels: [CreatorChannel]
    var blockID = ""

    var body: some View {
        if !channels.isEmpty {
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 44, maximum: 48), spacing: 2)],
                      alignment: .leading, spacing: 2) {
                ForEach(channels) { channel in
                    Link(destination: channel.url) {
                        logo(channel.network)
                            .foregroundStyle(.primary)
                            .frame(width: 44, height: 44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    #if os(macOS)
                    .creatorClick(blockID,network:channel.network)
                    #endif
                    .accessibilityLabel(channel.label)
                    .accessibilityIdentifier("creator-channel-" + channel.network)
                }
            }
        }
    }

    @ViewBuilder func logo(_ network: String) -> some View {
        switch network {
        case "email": Image(systemName: "envelope").font(.title2)
        case "website": Image(systemName: "globe").font(.title2)
        default: Image("channel-" + network).resizable().scaledToFit().frame(width: 25, height: 25)
        }
    }
}
