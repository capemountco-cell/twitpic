import SwiftUI

/// Night Glass: a near-black ground with layered graphite surfaces, electric blue and gold coins.
enum Theme {
    private static func hex(_ v: UInt32) -> Color {
        Color(red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255)
    }

    /// Electric blue #5B8CFF.
    static let accent = hex(0x5B8CFF)
    /// Likes #FF5C7A.
    static let like = hex(0xFF5C7A)
    /// Coins and the #1 rank #FFC247.
    static let gold = hex(0xFFC247)
    static let silver = hex(0xD9DDE6)
    static let bronze = hex(0xE39A62)
    /// The page #0B0B0F, cards #16161C, controls #1B1B22, hairlines #2A2A33.
    static let background = hex(0x0B0B0F)
    static let card = hex(0x16161C)
    static let surface = hex(0x1B1B22)
    static let line = hex(0x2A2A33)
    /// Secondary text #A1A1AE.
    static let muted = hex(0xA1A1AE)
    static let tileRadius: CGFloat = 16

    static func rankColor(_ rank: Int) -> Color {
        switch rank {
        case 1: gold
        case 2: silver
        case 3: bronze
        default: hex(0x0A0A0E).opacity(0.62)
        }
    }

    static func rankText(_ rank: Int) -> Color {
        switch rank {
        case 1: hex(0x2A1C00)
        case 2: hex(0x1A1C22)
        case 3: hex(0x2A1404)
        default: .white
        }
    }
}

/// One of xvideo's icons (Assets › Icons), tinted by the foreground style.
struct XIcon: View {
    let name: String
    var size: CGFloat = 24

    init(_ name: String, size: CGFloat = 24) {
        self.name = name
        self.size = size
    }

    var body: some View {
        Image(name)
            .renderingMode(name == "Coin" ? .original : .template)
            .resizable()
            .scaledToFit()
            .frame(width: size, height: size)
            .accessibilityHidden(true)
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
    /// Paid topic filters (one-time coin unlock each), from the server's vision tags. Show by default.
    var memes: ContentLevel = .show
    var violence: ContentLevel = .show
    /// Ads and promos (product or app showcases, promo graphics): free, hidden by default.
    var ads: ContentLevel = .hide
    /// Who is shown together in romantic or sexual moments. Straight by default.
    var pairing: Pairing = .straight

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
    var rawValue: String {
        "\(sensitive.rawValue)-\(adult.rawValue)" + (people == .all ? "" : "-\(people.rawValue)")
            + (memes == .show ? "" : "-m\(memes.rawValue)") + (violence == .show ? "" : "-v\(violence.rawValue)")
            + (ads == .show ? "" : "-a\(ads.rawValue)")
            + (pairing == .all ? "" : "-p\(pairing.rawValue)")
    }

    /// The query items for GET requests (nothing for the defaults).
    var queryItems: [URLQueryItem] {
        [safeParam.map { URLQueryItem(name: "safe", value: $0) },
         adultParam.map { URLQueryItem(name: "adult", value: $0) },
         people == .all ? nil : URLQueryItem(name: "people", value: people.rawValue),
         memes == .show ? nil : URLQueryItem(name: "memes", value: memes.rawValue),
         violence == .show ? nil : URLQueryItem(name: "violence", value: violence.rawValue),
         ads == .show ? nil : URLQueryItem(name: "ads", value: ads.rawValue),
         pairing == .all ? nil : URLQueryItem(name: "pair", value: pairing.rawValue)].compactMap { $0 }
    }
}

/// Which couples show in romantic or sexual moments. Videos without such a moment always show.
enum Pairing: String, CaseIterable, Identifiable {
    case straight, gay, lesbian, all
    var id: String { rawValue }
    var label: String {
        switch self {
        case .straight: "Straight"
        case .gay: "Gay"
        case .lesbian: "Lesbian"
        case .all: "All"
        }
    }
}

enum Settings {
    /// Sensitive videos (X's "possibly sensitive" posts): hide, show or only. A ContentLevel raw value.
    static let sensitiveKey = "sensitiveLevel"
    /// 18+ adult videos: hide, show or only. A ContentLevel raw value.
    static let adultKey = "adultLevel"
    /// Everyone, women or men (a PeopleFilter raw value). Women and men need the one-time unlock.
    static let peopleKey = "peopleFilter"
    /// Memes and Violence: hide, show or only (ContentLevel raw values). Hide and Only need the unlock.
    static let memesKey = "memesLevel"
    static let violenceKey = "violenceLevel"
    /// Ads & promos: hide (the default), show or only. Free.
    static let adsKey = "adsLevel"
    /// Straight, gay, lesbian or all (a Pairing raw value). Free; straight by default.
    static let pairingKey = "pairing"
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

    static func contentFilter(sensitive: String, adult: String, people: String = "",
                              memes: String = "", violence: String = "", ads: String = "",
                              pairing: String = Pairing.straight.rawValue) -> ContentFilter {
        ContentFilter(sensitive: ContentLevel(rawValue: sensitive) ?? .hide,
                      adult: ContentLevel(rawValue: adult) ?? .hide,
                      people: PeopleFilter(rawValue: people) ?? .all,
                      memes: ContentLevel(rawValue: memes) ?? .show,
                      violence: ContentLevel(rawValue: violence) ?? .show,
                      ads: ContentLevel(rawValue: ads) ?? .hide,
                      pairing: Pairing(rawValue: pairing) ?? .straight)
    }

    static func contentFilter(_ defaults: UserDefaults = .standard) -> ContentFilter {
        contentFilter(sensitive: defaults.string(forKey: sensitiveKey) ?? "",
                      adult: defaults.string(forKey: adultKey) ?? "",
                      people: defaults.string(forKey: peopleKey) ?? "",
                      memes: defaults.string(forKey: memesKey) ?? "",
                      violence: defaults.string(forKey: violenceKey) ?? "",
                      ads: defaults.string(forKey: adsKey) ?? "",
                      pairing: defaults.string(forKey: pairingKey) ?? "")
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
