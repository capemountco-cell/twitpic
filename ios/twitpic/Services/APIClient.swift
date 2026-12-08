import Foundation

enum APIError: LocalizedError, Equatable {
    case server(String)
    case status(Int)
    case offline

    var errorDescription: String? {
        switch self {
        case .server(let message): message
        case .status(let code): "The server answered with an error (\(code)). Try again in a moment."
        case .offline: "You're offline. Check your connection and try again."
        }
    }
}

/// Talks to the public twitpic-api Supabase Edge Function. The TwitterAPI.io key lives there, never in the app.
struct APIClient: Sendable {
    static let defaultBase = URL(string: "https://qxicmbqqyedtggaowvrr.supabase.co/functions/v1/twitpic-api")!
    static let shared = APIClient()

    var base: URL = APIClient.defaultBase
    var session: URLSession = .shared

    func feedURL(range: TimeRange, sort: SortOrder, offset: Int = 0, limit: Int = 30, safe: Bool = true) -> URL {
        var c = URLComponents(url: base, resolvingAgainstBaseURL: false)!
        var items = [
            URLQueryItem(name: "action", value: "feed"),
            URLQueryItem(name: "range", value: range.rawValue),
            URLQueryItem(name: "sort", value: sort.rawValue),
            URLQueryItem(name: "limit", value: String(limit)),
            URLQueryItem(name: "offset", value: String(offset)),
        ]
        if !safe { items.append(URLQueryItem(name: "safe", value: "0")) }
        c.queryItems = items
        return c.url!
    }

    func searchURL(_ query: String, safe: Bool = true) -> URL {
        var c = URLComponents(url: base, resolvingAgainstBaseURL: false)!
        var items = [URLQueryItem(name: "action", value: "search"), URLQueryItem(name: "q", value: String(query.prefix(100)))]
        if !safe { items.append(URLQueryItem(name: "safe", value: "0")) }
        c.queryItems = items
        return c.url!
    }

    func feed(range: TimeRange, sort: SortOrder, offset: Int = 0, limit: Int = 30, safe: Bool = true) async throws -> FeedPage {
        try await get(feedURL(range: range, sort: sort, offset: offset, limit: limit, safe: safe))
    }

    func search(_ query: String, safe: Bool = true) async throws -> [Video] {
        let result: SearchResult = try await get(searchURL(query, safe: safe))
        return result.videos
    }

    /// Records (or removes) this install's thumbs-up. Returns the video's vote count.
    @discardableResult
    func vote(id: String, voter: String, on: Bool) async throws -> Int {
        var c = URLComponents(url: base, resolvingAgainstBaseURL: false)!
        c.queryItems = [URLQueryItem(name: "action", value: "vote")]
        var request = URLRequest(url: c.url!)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: ["id": id, "voter": voter, "on": on])
        let (data, response) = try await session.data(for: request)
        let code = (response as? HTTPURLResponse)?.statusCode ?? 0
        struct VoteBody: Decodable { let votes: Int?; let error: String? }
        let body = try? JSONDecoder().decode(VoteBody.self, from: data)
        guard (200..<300).contains(code), let votes = body?.votes else {
            throw APIError.server(body?.error ?? "Couldn't record your vote.")
        }
        return votes
    }

    /// Random per-install id used for votes (not tied to a person).
    static var voterID: String {
        let key = "twitpic.voterID"
        if let id = UserDefaults.standard.string(forKey: key), UUID(uuidString: id) != nil { return id }
        let id = UUID().uuidString.lowercased()
        UserDefaults.standard.set(id, forKey: key)
        return id
    }

    private struct ErrorBody: Decodable { let error: String? }

    func get<T: Decodable>(_ url: URL) async throws -> T {
        var request = URLRequest(url: url)
        request.timeoutInterval = 30
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await session.data(for: request)
        } catch let error as URLError where [.notConnectedToInternet, .networkConnectionLost, .dataNotAllowed].contains(error.code) {
            throw APIError.offline
        }
        let code = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(code) else {
            if let body = try? JSONDecoder().decode(ErrorBody.self, from: data), let message = body.error {
                throw APIError.server(message)
            }
            throw APIError.status(code)
        }
        return try JSON.decoder.decode(T.self, from: data)
    }
}
