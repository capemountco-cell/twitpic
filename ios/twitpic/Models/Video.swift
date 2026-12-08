import Foundation

/// One trending video, as served by the twitpic-api edge function.
struct Video: Codable, Identifiable, Hashable, Sendable {
    struct Author: Codable, Hashable, Sendable {
        let handle: String
        let name: String
        let avatar: URL?
        let verified: Bool
    }

    struct Media: Codable, Hashable, Sendable {
        let url: URL
        let poster: URL?
        let durationMs: Int?
        let width: Int?
        let height: Int?

        /// Width / height, falling back to portrait 9:16 when unknown.
        var aspectRatio: Double {
            guard let w = width, let h = height, w > 0, h > 0 else { return 9.0 / 16.0 }
            return Double(w) / Double(h)
        }
    }

    struct Stats: Codable, Hashable, Sendable {
        let likes: Int
        let retweets: Int
        let replies: Int
        let quotes: Int
        let views: Int
        let bookmarks: Int
    }

    let id: String
    let url: URL
    let text: String
    let author: Author
    let video: Media
    let stats: Stats
    let lang: String?
    let sensitive: Bool
    let createdAt: Date
    /// Thumbs-up votes from xvideo viewers (absent in older cached payloads).
    var votes: Int?
}

/// A "For you" page. `personalized` is false until the install has engaged with something.
struct ForYouPage: Codable, Sendable {
    let videos: [Video]
    let personalized: Bool
    let refreshedAt: Date?
    let error: String?
}

struct FeedPage: Codable, Sendable {
    let range: String
    let sort: String
    let total: Int
    let videos: [Video]
    let nextOffset: Int?
    let refreshedAt: Date?
    let error: String?
}

struct SearchResult: Codable, Sendable {
    let query: String
    let videos: [Video]
    /// Coins left on this device after the search.
    var balance: Int?
    /// Whether the search came out of today's free pool.
    var free: Bool?
    var freeSearchesLeft: Int?
}

struct CoinPack: Codable, Sendable, Identifiable, Hashable {
    let id: String
    let coins: Int
    let cents: Int

    var price: String {
        let f = NumberFormatter()
        f.numberStyle = .currency
        f.currencyCode = "USD"
        f.locale = Locale(identifier: "en_US")
        return f.string(from: NSNumber(value: Double(cents) / 100)) ?? "$\(cents / 100)"
    }
}

struct Wallet: Codable, Sendable {
    struct Costs: Codable, Sendable { let search: Int; let refresh: Int }
    let balance: Int
    var freeSearchesLeft: Int?
    let costs: Costs
    let packs: [CoinPack]
    let refreshCooldownMin: Int
    let payments: Bool
}

struct RefreshResult: Codable, Sendable {
    let refreshedAt: Date?
    let balance: Int
}

struct CheckoutStart: Codable, Sendable {
    let url: URL
    let sessionId: String?
}

struct ClaimResult: Codable, Sendable {
    let balance: Int
    let added: Int
}

struct VideoResult: Codable, Sendable {
    let video: Video
}

enum TimeRange: String, CaseIterable, Identifiable, Sendable {
    case live
    case day = "24h"
    case threeDays = "3d"
    case week = "7d"

    var id: String { rawValue }

    var label: String {
        switch self {
        case .live: "Newest"
        case .day: "24h"
        case .threeDays: "3d"
        case .week: "7d"
        }
    }
}

enum SortOrder: String, CaseIterable, Identifiable, Sendable {
    case trending, likes, views, latest

    var id: String { rawValue }

    /// The sorts offered in the menu. "Newest" is the time range of that name, so it isn't repeated here.
    static let menuCases: [SortOrder] = [.trending, .likes, .views]

    var label: String {
        switch self {
        case .trending: "Trending"
        case .likes: "Most liked"
        case .views: "Most viewed"
        case .latest: "Newest"
        }
    }

    var showsRank: Bool { self != .latest }
}

enum JSON {
    static let decoder: JSONDecoder = {
        let d = JSONDecoder()
        d.dateDecodingStrategy = .custom { decoder in
            let c = try decoder.singleValueContainer()
            let s = try c.decode(String.self)
            if let date = parseDate(s) { return date }
            throw DecodingError.dataCorruptedError(in: c, debugDescription: "Bad date \(s)")
        }
        return d
    }()

    static let encoder: JSONEncoder = {
        let e = JSONEncoder()
        e.dateEncodingStrategy = .iso8601
        return e
    }()

    /// Accepts ISO 8601 with or without fractional seconds and with `Z` or `+00:00` offsets.
    static func parseDate(_ s: String) -> Date? {
        let withFraction = ISO8601DateFormatter()
        withFraction.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = withFraction.date(from: s) { return d }
        let plain = ISO8601DateFormatter()
        plain.formatOptions = [.withInternetDateTime]
        return plain.date(from: s)
    }
}
