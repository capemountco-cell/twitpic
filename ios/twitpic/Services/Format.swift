import Foundation

enum Format {
    /// 1234 → "1.2K", 1_250_000 → "1.2M" (truncates, like X does).
    static func compact(_ n: Int) -> String {
        guard n >= 1000 else { return String(max(0, n)) }
        let units: [(Double, String)] = [(1e9, "B"), (1e6, "M"), (1e3, "K")]
        for (size, suffix) in units where Double(n) >= size {
            let v = Double(n) / size
            if v >= 100 { return "\(Int(v))\(suffix)" }
            let tenth = (v * 10).rounded(.down) / 10
            let s = tenth == tenth.rounded(.down) ? String(Int(tenth)) : String(format: "%.1f", tenth)
            return s + suffix
        }
        return String(n)
    }

    /// 83_000 ms → "1:23", 3_723_000 → "1:02:03", nil → "".
    static func duration(_ ms: Int?) -> String {
        guard let ms, ms > 0 else { return "" }
        let total = Int((Double(ms) / 1000).rounded())
        let h = total / 3600, m = (total % 3600) / 60, s = total % 60
        return h > 0 ? String(format: "%d:%02d:%02d", h, m, s) : String(format: "%d:%02d", m, s)
    }

    /// "now", "5m", "3h", "2d", or "Dec 3".
    static func timeAgo(_ date: Date, now: Date = Date()) -> String {
        let sec = max(0, Int(now.timeIntervalSince(date)))
        if sec < 60 { return "now" }
        if sec < 3600 { return "\(sec / 60)m" }
        if sec < 86400 { return "\(sec / 3600)h" }
        if sec < 7 * 86400 { return "\(sec / 86400)d" }
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "MMM d"
        return f.string(from: date)
    }
}

enum FeedMerge {
    /// Keeps the order of what's on screen (refreshing their stats) and appends videos not seen yet.
    static func merge(_ current: [Video], _ incoming: [Video]) -> (list: [Video], added: Int) {
        let seen = Set(current.map(\.id))
        let byID = Dictionary(incoming.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        var fresh: [Video] = []
        var freshIDs = Set<String>()
        for v in incoming where !seen.contains(v.id) && !freshIDs.contains(v.id) {
            fresh.append(v)
            freshIDs.insert(v.id)
        }
        return (current.map { byID[$0.id] ?? $0 } + fresh, fresh.count)
    }
}
