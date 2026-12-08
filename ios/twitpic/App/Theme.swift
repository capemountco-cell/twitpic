import SwiftUI

enum Theme {
    /// X blue #1D9BF0.
    static let accent = Color(red: 29 / 255, green: 155 / 255, blue: 240 / 255)
    /// Like red #F91880 is X's; xvideo uses #F4212E for likes and the live dot.
    static let like = Color(red: 244 / 255, green: 33 / 255, blue: 46 / 255)
    static let gold = Color(red: 1, green: 212 / 255, blue: 0)
    static let silver = Color(red: 192 / 255, green: 198 / 255, blue: 204 / 255)
    static let bronze = Color(red: 210 / 255, green: 154 / 255, blue: 99 / 255)
    static let tileRadius: CGFloat = 12

    static func rankColor(_ rank: Int) -> Color {
        switch rank {
        case 1: gold
        case 2: silver
        case 3: bronze
        default: .black.opacity(0.7)
        }
    }
}

/// Which videos to ask the server for: X-safe only (default), everything, or only sensitive ones.
enum ContentFilter: String {
    case safe = "1", all = "0", only = "only"

    /// The value sent as the search request's "safe" field.
    var searchValue: Any {
        switch self {
        case .safe: return true
        case .all: return false
        case .only: return "only"
        }
    }
}

enum Settings {
    static let showSensitiveKey = "showSensitive"
    /// With sensitive videos on: show only those (X's "possibly sensitive" posts) and nothing else.
    static let sensitiveOnlyKey = "sensitiveOnly"
    /// Rankings show only vertical (portrait) videos.
    static let tallOnlyKey = "tallOnly"

    static func contentFilter(showSensitive: Bool, sensitiveOnly: Bool) -> ContentFilter {
        showSensitive ? (sensitiveOnly ? .only : .all) : .safe
    }

    static func contentFilter(_ defaults: UserDefaults = .standard) -> ContentFilter {
        contentFilter(showSensitive: defaults.bool(forKey: showSensitiveKey),
                      sensitiveOnly: defaults.bool(forKey: sensitiveOnlyKey))
    }
    /// Grid tiles play a silent preview of the video you're scrolling past (default on).
    static let autoplayPreviewsKey = "autoplayPreviews"
    /// The full player and the Live feed start with sound (default off). Grid previews never have sound.
    static let soundOnOpenKey = "soundOnOpen"

    static func soundOnOpen(_ defaults: UserDefaults = .standard) -> Bool {
        defaults.object(forKey: soundOnOpenKey) as? Bool ?? false
    }
}

/// Shown over a muted video: one tap turns sound on, and later videos keep it (the speaker button turns it off).
struct TapForSoundButton: View {
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Label("Tap for sound", systemImage: "speaker.slash.fill")
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(.white)
                .padding(.horizontal, 16)
                .frame(minHeight: 44)
                .background(.black.opacity(0.6), in: Capsule())
        }
        .accessibilityLabel("Turn sound on")
    }
}
