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

/// Hide, show alongside the rest, or show only: the choice for sensitive videos and for 18+ ones.
enum ContentLevel: String, CaseIterable, Identifiable {
    case hide, show, only
    var id: String { rawValue }
    var label: String {
        switch self {
        case .hide: "Hide"
        case .show: "Show"
        case .only: "Only"
        }
    }
}

/// Whose videos to show: everyone, or only videos of women or of men. Women and men are a paid
/// one-time unlock; the server ignores the choice for a device that hasn't unlocked it.
enum PeopleFilter: String, CaseIterable, Identifiable {
    case all, female, male
    var id: String { rawValue }
    var label: String {
        switch self {
        case .all: "Everyone"
        case .female: "Women"
        case .male: "Men"
        }
    }
}

/// Which videos to ask the server for. Sensitive videos are the ones X marks as possibly sensitive
/// (violence, shocking news, …); 18+ adult videos (nudity, sexual content) are a part of them that
/// the server tells apart. Both are hidden by default.
struct ContentFilter: Equatable {
    var sensitive: ContentLevel = .hide
    var adult: ContentLevel = .hide
    var people: PeopleFilter = .all

    static let safe = ContentFilter()

    /// The feed's "safe" parameter, or nil for the default (X-safe only).
    var safeParam: String? {
        switch sensitive {
        case .hide: nil
        case .show: "0"
        case .only: "only"
        }
    }

    /// The "adult" parameter, or nil for the default (hidden).
    var adultParam: String? { adult == .hide ? nil : adult.rawValue }

    /// The value sent as a POST body's "safe" field.
    var searchValue: Any {
        switch sensitive {
        case .hide: true
        case .show: false
        case .only: "only"
        }
    }

    /// Stable key for caches and task ids.
    var rawValue: String { "\(sensitive.rawValue)-\(adult.rawValue)" + (people == .all ? "" : "-\(people.rawValue)") }

    /// The query items for GET requests (nothing for the defaults).
    var queryItems: [URLQueryItem] {
        [safeParam.map { URLQueryItem(name: "safe", value: $0) },
         adultParam.map { URLQueryItem(name: "adult", value: $0) },
         people == .all ? nil : URLQueryItem(name: "people", value: people.rawValue)].compactMap { $0 }
    }
}

enum Settings {
    /// Sensitive videos (X's "possibly sensitive" posts): hide, show or only. A ContentLevel raw value.
    static let sensitiveKey = "sensitiveLevel"
    /// 18+ adult videos: hide, show or only. A ContentLevel raw value.
    static let adultKey = "adultLevel"
    /// Everyone, women or men (a PeopleFilter raw value). Women and men need the one-time unlock.
    static let peopleKey = "peopleFilter"
    /// Set once the viewer has confirmed they are 18 or older.
    static let ageConfirmedKey = "ageConfirmed"
    /// Set once the first-launch age question has been answered (either way).
    static let ageGateKey = "ageGateAnswered"
    /// Older builds' two switches, read once by migrateContentSettings().
    static let legacyShowSensitiveKey = "showSensitive"
    static let legacySensitiveOnlyKey = "sensitiveOnly"
    /// Rankings show only vertical (portrait) videos.
    static let tallOnlyKey = "tallOnly"
    /// The player shows an "On X" button that opens the post on x.com. Off by default.
    static let showOnXKey = "showOnX"

    static func contentFilter(sensitive: String, adult: String, people: String = "") -> ContentFilter {
        ContentFilter(sensitive: ContentLevel(rawValue: sensitive) ?? .hide,
                      adult: ContentLevel(rawValue: adult) ?? .hide,
                      people: PeopleFilter(rawValue: people) ?? .all)
    }

    static func contentFilter(_ defaults: UserDefaults = .standard) -> ContentFilter {
        contentFilter(sensitive: defaults.string(forKey: sensitiveKey) ?? "",
                      adult: defaults.string(forKey: adultKey) ?? "",
                      people: defaults.string(forKey: peopleKey) ?? "")
    }

    /// The age gate's answer: sensitive and 18+ videos on for adults, safe videos only otherwise.
    static func answerAgeGate(adult: Bool, _ defaults: UserDefaults = .standard) {
        let level: ContentLevel = adult ? .show : .hide
        defaults.set(level.rawValue, forKey: sensitiveKey)
        defaults.set(level.rawValue, forKey: adultKey)
        defaults.set(adult, forKey: ageConfirmedKey)
        defaults.set(true, forKey: ageGateKey)
    }

    /// Carries the old "Show sensitive videos" / "Only show sensitive videos" switches over once.
    /// Anyone who already chose content settings (or confirmed 18+) isn't asked the age question.
    static func migrateContentSettings(_ defaults: UserDefaults = .standard) {
        defer {
            if defaults.bool(forKey: ageConfirmedKey) || defaults.object(forKey: sensitiveKey) != nil
                || defaults.object(forKey: adultKey) != nil {
                defaults.set(true, forKey: ageGateKey)
            }
        }
        guard defaults.object(forKey: sensitiveKey) == nil,
              defaults.bool(forKey: legacyShowSensitiveKey) else { return }
        let only = defaults.bool(forKey: legacySensitiveOnlyKey)
        defaults.set((only ? ContentLevel.only : .show).rawValue, forKey: sensitiveKey)
        defaults.set(true, forKey: ageConfirmedKey)
        defaults.removeObject(forKey: legacyShowSensitiveKey)
        defaults.removeObject(forKey: legacySensitiveOnlyKey)
    }

    /// Applies one row's new choice, keeping the pair consistent: only one row can be on Only (the
    /// other drops to Show).
    static func choose(_ level: ContentLevel, adultRow: Bool, current: ContentFilter) -> ContentFilter {
        var f = current
        if adultRow {
            f.adult = level
            if level == .only, f.sensitive == .only { f.sensitive = .show }
        } else {
            f.sensitive = level
            if level == .only, f.adult == .only { f.adult = .show }
        }
        return f
    }

    /// The text under the two rows.
    static func contentFooter(_ f: ContentFilter) -> String {
        if f.adult == .only { return "Rankings, For you and Search show only 18+ adult videos." }
        if f.sensitive == .only {
            return "Rankings, For you and Search show only videos X marks as possibly sensitive"
                + (f.adult == .show ? "." : ", leaving out 18+ adult ones.")
        }
        return "Sensitive covers videos X marks as possibly sensitive, like violence or shocking news. 18+ covers nudity and sexual content. Both are hidden unless you turn them on."
    }

    /// Grid tiles play a silent preview of the video you're scrolling past (default on).
    static let autoplayPreviewsKey = "autoplayPreviews"
    /// The full player and the Live feed start with sound (default off). Grid previews never have sound.
    static let soundOnOpenKey = "soundOnOpen"

    static func soundOnOpen(_ defaults: UserDefaults = .standard) -> Bool {
        defaults.object(forKey: soundOnOpenKey) as? Bool ?? false
    }
}
