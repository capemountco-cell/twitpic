import Foundation

/// Tiny share links: a video's numeric X id in base 62, e.g. xvideoz.lovable.app/s/2dS64DIYqS5.
/// The website turns /s/<code> back into the video page; no database involved.
enum Shortlink {
    static let site = URL(string: "https://xvideoz.lovable.app")!
    private static let alphabet = Array("0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ")

    static func code(for id: String) -> String? {
        guard var n = UInt64(id) else { return nil }
        if n == 0 { return "0" }
        var out: [Character] = []
        while n > 0 {
            out.append(alphabet[Int(n % 62)])
            n /= 62
        }
        return String(out.reversed())
    }

    /// The link to share for a video: the tiny one, else the post on X.
    static func url(for video: Video) -> URL {
        guard let c = code(for: video.id) else { return video.url }
        return site.appendingPathComponent("s").appendingPathComponent(c)
    }
}
