import Foundation

struct Member: Decodable, Identifiable {
    let id: String
    let email: String
    let displayName: String?
    let avatar: Photo?
    let creatorId: String?
    var roles: [String]? = nil
    var teamCount: Int? = nil
    var team: Team? = nil
    struct Team: Decodable { let name: String; let roles: [String]; let creatorId: String }
    var mfaVerified: Bool? = nil
    let mfaRequired: Bool
    let mfaMethods: [String]?
    let colorMode: String?
    let locale: String?
    var timeZone: String? = nil
    var name: String { displayName ?? email }
}

struct Page<Item: Decodable>: Decodable {
    let items: [Item]
    let nextCursor: String?
    let types: [String]?
}

struct Photo: Codable, Hashable {
    struct Crop: Codable, Hashable {
        let x, y, zoom: Double
    }
    var crop: Crop? = nil
    let url: String
    let alt: String?
    var path: String? {
        guard let parts = URLComponents(string: url),
              parts.path.hasPrefix("/v1/images/") || parts.path.hasPrefix("/avatare/") else { return nil }
        return parts.percentEncodedPath + (parts.percentEncodedQuery.map { "?" + $0 } ?? "")
    }
}

struct Creator: Codable, Identifiable, Hashable {
    let id: String
    let handle: String
    let name: String
    var avatar: Photo?
    var bio: String?
    var cover: Photo?
    var creatorTypes: [String]?
    var following: Bool?
    var emailOptIn: Bool?
    var membershipTierId: String?
    var membership: String?
    var online: Bool?
    var accentColor: String?

    var isMember: Bool { membershipTierId != nil || membership != nil }
    var site: String { "/c/\(handle)" }
    func post(_ slug: String) -> String { site + "/beitrag/" + slug }
}

struct CreatorPage: Decodable {
    let creator: Creator
    let memberCount: Int?
    let postCount: Int
    let messagesEnabled: Bool
    let forumEnabled: Bool
    let chatEnabled: Bool
}

struct FeedEntry: Decodable, Identifiable {
    let creator: Creator
    let post: Post
    var id: String { post.id }
}

struct Post: Decodable, Identifiable {
    struct Locked: Decodable {
        struct ImageReference: Decodable {
            let mediaId: String
            let width, height: Int?
        }
        struct Offer: Decodable {
            struct Price: Decodable {
                let currency: String
                let amountMinor: Int
                let billingInterval: String?
                var label: String {
                    let amount = (Decimal(amountMinor) / 100).formatted(.currency(code: currency).locale(Locale(identifier: "de_CH")))
                    return amount + (["month": " / Monat", "year": " / Jahr"][billingInterval ?? ""] ?? "")
                }
            }
            let kind: String
            let actionLabel: String?
            let price: Price?
        }
        let blurredImages: [ImageReference]?
        let coverMediaId: String?
        let cheapestOffer: Offer?
        let message: String?
        var action: String {
            if let label = cheapestOffer?.actionLabel?.nonempty { return label }
            switch cheapestOffer?.kind {
            case "follow": return "Creator folgen"
            case "tier": return "Mitglied werden"
            case "purchase": return "Freischalten"
            default: return "Zugang ansehen"
            }
        }
        // Only use media explicitly returned in the locked preview. The original
        // and the preview must never share an image-cache key.
        var preview: Photo? {
            guard let id = blurredImages?.first?.mediaId ?? coverMediaId,
                  let uuid = UUID(uuidString: id) else { return nil }
            return Photo(url: "/v1/images/\(uuid.uuidString.lowercased())/blur", alt: nil)
        }
        var aspect: CGFloat? {
            guard let ref = blurredImages?.first, let width = ref.width, let height = ref.height,
                  width > 0, height > 0 else { return nil }
            return CGFloat(width) / CGFloat(height)
        }
    }
    var locked: Locked? = nil
    var commentsEnabled: Bool? = nil
    var sponsorName: String? = nil

    struct Media: Decodable {
        let id: String
        let kind: String
        let altText: String?
        let coverMediaId: String?
        #if os(macOS)
        struct Chapter: Decodable { let startsAtMs: Int; let title: String }
        struct Caption: Decodable { let id, language, label: String }
        var fileName: String? = nil
        var status: String? = nil
        var title: String? = nil
        var progressMs: Int? = nil
        var chapters: [Chapter]? = nil
        var captions: [Caption]? = nil
        #endif
    }
    struct Block: Decodable {
        struct Content: Decodable {
            struct Style: Decodable { let type: String }
            let text: String?
            let styles: [Style]?
        }
        let content: Content
    }
    struct Reaction: Decodable, Equatable {
        let emoji: String
        let count: Int
        let mine: Bool
    }
    struct Poll: Decodable, Equatable {
        struct Option: Decodable, Identifiable, Equatable {
            let id: String
            let label: String
            let votes: Int?
        }
        let question: String
        let multipleChoice: Bool
        let closesAt: String?
        let options: [Option]
        let myOptionIds: [String]
        var closed: Bool { (closesAt?.apiDate ?? .distantFuture) <= Date() }
    }
    let poll: Poll?
    let id: String
    let title: String
    let slug: String
    let type: String
    let publishedAt: String
    let hasAccess: Bool
    let excerpt: String?
    let blocks: [Block]
    let media: [Media]
    var tags: [String]? = nil
    var pinned: Bool? = nil
    let commentCount: Int?
    let reactions: [Reaction]?

    var summary: String {
        if let excerpt, !excerpt.isEmpty { return excerpt }
        return bodyText
    }
    var bodyText: String {
        guard hasAccess else { return "" }
        return blocks.compactMap { block in
            block.content.styles?.contains { $0.type == "spoiler" } == true ? "…" : block.content.text
        }.joined(separator: "\n")
    }
    var cover: Photo? {
        guard hasAccess, let item = media.first(where: { $0.kind == "image" || $0.coverMediaId != nil || $0.kind == "video" }) else { return nil }
        return Photo(url: "/v1/images/\(item.coverMediaId ?? item.id)/display", alt: item.altText)
    }
}

struct LibraryItem: Codable, Identifiable, Hashable {
    let id: String
    let kind: String?
    let creator: Creator
    let title: String
    let slug: String
    let cover: Photo?
    let postType: String?
    let progressMs: Int?
    let durationMs: Int?
    let lessons: Int?
    let lessonsDone: Int?
    let updatedAt: String?
    var path: String {
        switch kind {
        case "product": "/bibliothek/produkt/" + id
        case "course": "/bibliothek/kurs/" + id
        default: creator.post(slug)
        }
    }
    var fraction: Double? {
        guard let total = lessons ?? durationMs, total > 0,
              let done = lessonsDone ?? progressMs else { return nil }
        return min(1, max(0, Double(done) / Double(total)))
    }
}

struct Conversation: Decodable, Identifiable {
    struct Message: Decodable {
        let body: String?
        let seal: String?
        var preview: String { seal != nil ? "Verschlüsselte Nachricht" : body ?? "Anhang" }
    }
    let id: String
    let creator: Creator
    let unread: Bool
    let blocked: Bool
    let lastMessage: Message?
}

struct GroupChat: Decodable, Identifiable {
    let id: String
    let name: String
    let creator: String
    let unread: Int
    let invited: Bool
    let encrypted: Bool
    let body: String?
    let deleted: Bool?
    var preview: String {
        if invited { return "Einladung zur Gruppe" }
        if encrypted { return "Verschlüsselte Gruppe" }
        if deleted == true { return "Nachricht gelöscht" }
        return body ?? creator
    }
}

struct Inbox: Decodable {
    let items: [Conversation]
    let groups: [GroupChat]?
    let nextCursor: String?
}

struct Notices: Decodable {
    struct Notice: Decodable, Identifiable {
        struct Subject: Decodable { let title: String }
        let id: String
        let actor: String?
        let creator: Creator
        let kind: String
        let path: String
        let excerpt: String
        let reason: String?
        let read: Bool
        let createdAt: String
        let thread: Subject?
        let post: Subject?
        var title: String { post?.title ?? thread?.title ?? creator.name }
    }
    let items: [Notice]
    let unread: Int
    let nextCursor: String?
}

enum Topic: String, CaseIterable {
    case streamer, video = "video,podcast", music, art = "art,photography", writing, education = "education,coaching", community
    var label: String {
        switch self {
        case .streamer: "Streaming"
        case .video: "Video & Podcast"
        case .music: "Musik"
        case .art: "Kunst & Fotografie"
        case .writing: "Schreiben"
        case .education: "Wissen & Coaching"
        case .community: "Community"
        }
    }

    func matches(_ types: [String]) -> Bool {
        !Set(rawValue.components(separatedBy: ",")).isDisjoint(with: types)
    }
}

extension String {
    var apiDate: Date? {
        (try? Date(self, strategy: .iso8601.time(includingFractionalSeconds: true))) ??
        (try? Date(self, strategy: .iso8601))
    }
}
