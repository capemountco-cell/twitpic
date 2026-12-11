import Combine
import SwiftData
import SwiftUI

/// Ranking card: tall 9:16 thumbnail, a "#N" rank pill (podium colours for the top three) and a heart.
struct VideoTile: View {
    let video: Video
    var rank: Int?
    /// Plays a silent looping preview over the poster (the grid turns this on for one tile at a time).
    var previewing = false
    var onOpen: () -> Void = {}

    @Environment(\.modelContext) private var context
    @Query private var liked: [SavedVideo]

    init(video: Video, rank: Int? = nil, previewing: Bool = false, onOpen: @escaping () -> Void = {}) {
        self.video = video
        self.rank = rank
        self.previewing = previewing
        self.onOpen = onOpen
        let id = video.id
        _liked = Query(filter: #Predicate<SavedVideo> { $0.videoID == id })
    }

    static let glass = Color(white: 0.27).opacity(0.6)

    var body: some View {
        let isLiked = !liked.isEmpty
        Theme.surface
            .aspectRatio(9.0 / 16.0, contentMode: .fit)
            .overlay {
                AsyncImage(url: video.video.poster, transaction: Transaction(animation: .easeOut(duration: 0.2))) { phase in
                    if let image = phase.image {
                        image.resizable().scaledToFill()
                    } else {
                        Image(systemName: "play.fill").font(.title2).foregroundStyle(.secondary)
                    }
                }
                // A poster wider than the tile spills past it when filled. clipped() hides that, but
                // the spill still took taps, so the next tile opened this video. Only the tile's own
                // rectangle takes taps.
                .allowsHitTesting(false)
            }
            .overlay {
                if previewing { GridPreview(url: video.video.url).allowsHitTesting(false) }
            }
            .overlay(alignment: .bottom) {
                LinearGradient(colors: [.clear, .black.opacity(0.6)], startPoint: .top, endPoint: .bottom)
                    .frame(height: 64)
                    .allowsHitTesting(false)
            }
            .clipped()
            .contentShape(Rectangle())
            .onTapGesture(perform: onOpen)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(accessibilityText)
            .accessibilityAddTraits(.isButton)
            .accessibilityAction(.default, onOpen)
            .overlay(alignment: .topLeading) {
                if let rank {
                    Text("#\(rank)")
                        .font(.system(size: 13, weight: .bold, design: .rounded).monospacedDigit())
                        .foregroundStyle(Theme.rankText(rank))
                        .padding(.horizontal, 8)
                        .frame(height: 24)
                        .background(Theme.rankColor(rank), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                        .overlay {
                            if rank > 3 { RoundedRectangle(cornerRadius: 8, style: .continuous).strokeBorder(Color.white.opacity(0.15)) }
                        }
                        .padding(8)
                        .allowsHitTesting(false)
                        .accessibilityHidden(true)
                }
            }
            .overlay(alignment: .bottomTrailing) {
                Button {
                    Library.toggleLike(video, in: context)
                } label: {
                    XIcon(isLiked ? "TabHeartFill" : "TabHeart", size: 24)
                        .foregroundStyle(isLiked ? Theme.like : .white)
                        .shadow(color: .black.opacity(0.55), radius: 2, y: 1)
                        .frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                        .padding(2)
                }
                .accessibilityLabel(isLiked ? "Unlike" : "Like")
                .accessibilityAddTraits(isLiked ? .isSelected : [])
            }
            .buttonStyle(.plain)
            .clipShape(RoundedRectangle(cornerRadius: Theme.tileRadius, style: .continuous))
    }

    private var accessibilityText: String {
        var parts: [String] = []
        if let rank { parts.append("Number \(rank)") }
        parts.append("Video by \(video.author.name)")
        parts.append("\(Format.compact(video.stats.likes)) likes")
        if !video.text.isEmpty { parts.append(String(video.text.prefix(80))) }
        return parts.joined(separator: ", ")
    }
}

/// The X logo, drawn as a shape so it scales crisply.
struct XLogo: View {
    var body: some View {
        XLogoShape().fill(style: FillStyle(eoFill: true))
    }
}

struct XLogoShape: Shape {
    func path(in rect: CGRect) -> Path {
        // Normalised from the 24×24 X glyph.
        let s = min(rect.width, rect.height) / 24
        func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: rect.minX + x * s, y: rect.minY + y * s) }
        var path = Path()
        path.move(to: p(18.244, 2.25)); path.addLine(to: p(21.552, 2.25)); path.addLine(to: p(14.325, 10.51))
        path.addLine(to: p(22.827, 21.75)); path.addLine(to: p(16.17, 21.75)); path.addLine(to: p(10.956, 14.933))
        path.addLine(to: p(4.99, 21.75)); path.addLine(to: p(1.68, 21.75)); path.addLine(to: p(9.41, 12.915))
        path.addLine(to: p(1.254, 2.25)); path.addLine(to: p(8.08, 2.25)); path.addLine(to: p(12.793, 8.481))
        path.closeSubpath()
        path.move(to: p(17.083, 19.77)); path.addLine(to: p(18.916, 19.77)); path.addLine(to: p(7.084, 4.126))
        path.addLine(to: p(5.117, 4.126)); path.closeSubpath()
        return path
    }
}

struct TightLabel: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        HStack(spacing: 3) {
            configuration.icon.imageScale(.small)
            configuration.title
        }
    }
}

struct VideoGrid: View {
    let videos: [Video]
    var showRank = false
    let onOpen: (Int) -> Void

    @AppStorage(Settings.autoplayPreviewsKey) private var autoplay = true
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.previewsPaused) private var paused
    @State private var onScreen = false
    @State private var activeID: String?
    @State private var lowPower = ProcessInfo.processInfo.isLowPowerModeEnabled

    private let columns = [GridItem(.adaptive(minimum: 160, maximum: 280), spacing: 12)]

    var body: some View {
        // Previews are silent, one at a time, and stop in Low Power Mode, with Reduce Motion,
        // when the grid is off screen, or while a player covers it.
        let enabled = autoplay && !reduceMotion && !lowPower && onScreen && !paused && scenePhase == .active
        LazyVGrid(columns: columns, spacing: 12) {
            ForEach(Array(videos.enumerated()), id: \.element.id) { index, video in
                VideoTile(video: video, rank: showRank ? index + 1 : nil, previewing: enabled && activeID == video.id) {
                    onOpen(index)
                }
                .background {
                    if enabled {
                        GeometryReader { g in
                            Color.clear.preference(key: TileFramesKey.self, value: [video.id: g.frame(in: .global)])
                        }
                    }
                }
            }
        }
        .onPreferenceChange(TileFramesKey.self) { frames in
            let id = PreviewPicker.pick(frames: frames, viewport: UIScreen.main.bounds)
            if id != activeID { activeID = id }
        }
        .animation(.easeOut(duration: 0.2), value: activeID)
        .onAppear { onScreen = true }
        .onDisappear { onScreen = false }
        .onReceive(
            NotificationCenter.default.publisher(for: .NSProcessInfoPowerStateDidChange).receive(on: RunLoop.main)
        ) { _ in
            lowPower = ProcessInfo.processInfo.isLowPowerModeEnabled
        }
    }
}

private struct TileFramesKey: PreferenceKey {
    static var defaultValue: [String: CGRect] { [:] }
    static func reduce(value: inout [String: CGRect], nextValue: () -> [String: CGRect]) {
        value.merge(nextValue()) { $1 }
    }
}

private struct PreviewsPausedKey: EnvironmentKey {
    static let defaultValue = false
}

private struct BottomBarHeightKey: EnvironmentKey {
    static let defaultValue: CGFloat = 0
}

extension EnvironmentValues {
    /// Height of the root's bottom bar (search field and tabs), drawn over every tab.
    var bottomBarHeight: CGFloat {
        get { self[BottomBarHeightKey.self] }
        set { self[BottomBarHeightKey.self] = newValue }
    }

    /// Set while something covers a grid (a player), so its preview stops.
    var previewsPaused: Bool {
        get { self[PreviewsPausedKey.self] }
        set { self[PreviewsPausedKey.self] = newValue }
    }
}

/// A silent, looping preview drawn over a tile's poster. Never has sound.
struct GridPreview: View {
    let url: URL
    @State private var looper: LoopingPlayer?

    var body: some View {
        Color.clear
            .overlay {
                if let looper {
                    PlayerLayerView(player: looper.player, gravity: .resizeAspectFill, background: .clear)
                }
            }
            .allowsHitTesting(false)
            .accessibilityHidden(true)
            .onAppear {
                AudioSession.usePreviews()
                let l = LoopingPlayer(url: url)
                l.player.isMuted = true
                l.player.preventsDisplaySleepDuringVideoPlayback = false
                l.play()
                looper = l
            }
            .onDisappear {
                looper?.pause()
                looper = nil
            }
    }
}

struct PressableStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(.easeOut(duration: 0.15), value: configuration.isPressed)
    }
}

/// A row of options on a dark rounded track; the chosen one is a light pill.
struct PillSegmented<T: Hashable & Identifiable>: View {
    let options: [T]
    @Binding var selection: T
    let label: (T) -> String
    /// Options share the width equally (otherwise they hug their labels).
    var fill = false
    /// Marks options that are locked (a lock glyph before the label).
    var locked: (T) -> Bool = { _ in false }
    var onPick: ((T) -> Void)?

    init(options: [T], selection: Binding<T>, label: KeyPath<T, String>, fill: Bool = false,
         locked: @escaping (T) -> Bool = { _ in false }, onPick: ((T) -> Void)? = nil) {
        self.options = options
        self._selection = selection
        self.label = { $0[keyPath: label] }
        self.fill = fill
        self.locked = locked
        self.onPick = onPick
    }

    var body: some View {
        HStack(spacing: 0) {
            ForEach(options) { option in
                let on = option == selection
                Button {
                    if let onPick { onPick(option) } else { withAnimation(.snappy) { selection = option } }
                } label: {
                    HStack(spacing: 5) {
                        if locked(option) { XIcon("IconLock", size: 13) }
                        Text(label(option))
                    }
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(on ? Theme.background : Theme.muted)
                    .padding(.horizontal, 13)
                    .frame(maxWidth: fill ? .infinity : nil, minHeight: 38)
                    .background {
                        if on { RoundedRectangle(cornerRadius: 10, style: .continuous).fill(Color.white.opacity(0.95)) }
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(label(option) + (locked(option) ? ", locked" : ""))
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .padding(3)
        .background(Theme.surface, in: RoundedRectangle(cornerRadius: 13, style: .continuous))
    }
}

/// Capsule chips, like the web app's range tabs.
struct ChipPicker<T: Hashable & Identifiable>: View {
    let options: [T]
    @Binding var selection: T
    let label: (T) -> String
    var filled = true

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: filled ? 4 : 8) {
                ForEach(options) { option in
                    let selected = option == selection
                    Button {
                        withAnimation(.snappy) { selection = option }
                    } label: {
                        Text(label(option))
                            .font(.system(size: filled ? 15 : 14, weight: .semibold))
                            .padding(.horizontal, 16)
                            .frame(minHeight: 44)
                            .foregroundStyle(chipForeground(selected))
                            .background(chipBackground(selected), in: Capsule())
                            .overlay {
                                if !filled {
                                    Capsule().strokeBorder(selected ? Theme.accent : Color(.separator), lineWidth: 1)
                                }
                            }
                            .contentShape(Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(selected ? .isSelected : [])
                }
            }
            .padding(.horizontal, 16)
        }
    }

    private func chipForeground(_ selected: Bool) -> Color {
        if filled { return selected ? Color(.systemBackground) : .secondary }
        return selected ? Theme.accent : .secondary
    }

    private func chipBackground(_ selected: Bool) -> Color {
        if filled { return selected ? Color.primary : .clear }
        return selected ? Theme.accent.opacity(0.1) : .clear
    }
}

/// An empty or error state: an icon tile, a title, a line of text and up to two buttons.
struct StatusView: View {
    let title: String
    let message: String
    var systemImage = "exclamationmark.triangle"
    /// One of xvideo's own icons, used instead of `systemImage` when set.
    var icon: String?
    var actionTitle: String?
    /// A second, outlined button under the first.
    var secondary: SecondaryAction?
    var action: (() -> Void)?

    struct SecondaryAction {
        let title: String
        let run: () -> Void
    }

    var body: some View {
        VStack(spacing: 18) {
            Group {
                if let icon {
                    XIcon(icon, size: 40)
                } else {
                    Image(systemName: systemImage).font(.system(size: 34, weight: .regular))
                }
            }
            .foregroundStyle(Theme.muted)
            .frame(width: 88, height: 88)
            .background(Theme.card, in: RoundedRectangle(cornerRadius: 28, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 28, style: .continuous).strokeBorder(Theme.line))
            VStack(spacing: 8) {
                Text(title)
                    .font(.system(size: 22, weight: .semibold, design: .rounded))
                    .accessibilityAddTraits(.isHeader)
                Text(message)
                    .font(.system(size: 15))
                    .foregroundStyle(Theme.muted)
            }
            .multilineTextAlignment(.center)
            if let actionTitle, let action {
                VStack(spacing: 10) {
                    Button(action: action) {
                        Text(actionTitle)
                            .font(.system(size: 16, weight: .semibold))
                            .foregroundStyle(.white)
                            .frame(maxWidth: .infinity, minHeight: 50)
                            .background(Theme.accent, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                    if let secondary {
                        Button(action: secondary.run) {
                            Text(secondary.title)
                                .font(.system(size: 16, weight: .semibold))
                                .foregroundStyle(.primary)
                                .frame(maxWidth: .infinity, minHeight: 50)
                                .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(Theme.line))
                        }
                    }
                }
                .buttonStyle(PressableStyle())
                .padding(.top, 8)
            }
        }
        .frame(maxWidth: 340)
        .padding(.horizontal, 24)
        .padding(.vertical, 48)
        .frame(maxWidth: .infinity)
    }
}

struct SkeletonGrid: View {
    var count = 12
    private let columns = [GridItem(.adaptive(minimum: 160, maximum: 280), spacing: 12)]
    @State private var dim = false

    var body: some View {
        LazyVGrid(columns: columns, spacing: 12) {
            ForEach(0..<count, id: \.self) { _ in
                RoundedRectangle(cornerRadius: Theme.tileRadius, style: .continuous)
                    .fill(Theme.surface)
                    .aspectRatio(9.0 / 16.0, contentMode: .fit)
                    .opacity(dim ? 0.5 : 1)
            }
        }
        .onAppear { withAnimation(.easeInOut(duration: 0.9).repeatForever()) { dim = true } }
        .accessibilityLabel("Loading")
    }
}

struct AuthorRow: View {
    let video: Video
    var dark = false

    var body: some View {
        HStack(spacing: 10) {
            AsyncImage(url: video.author.avatar) { image in
                image.resizable().scaledToFill()
            } placeholder: {
                Text(String(video.author.name.prefix(1)).uppercased())
                    .font(.headline)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(dark ? Color.white.opacity(0.2) : Color(.secondarySystemBackground))
            }
            .frame(width: 40, height: 40)
            .clipShape(Circle())
            VStack(alignment: .leading, spacing: 1) {
                HStack(spacing: 3) {
                    Text(video.author.name).font(.system(size: 15, weight: .bold)).lineLimit(1)
                    if video.author.verified {
                        Image(systemName: "checkmark.seal.fill")
                            .font(.system(size: 14))
                            .foregroundStyle(.white, Theme.accent)
                            .accessibilityLabel("Verified")
                    }
                }
                Text("@\(video.author.handle) · \(Format.timeAgo(video.createdAt))")
                    .font(.system(size: 14))
                    .foregroundStyle(dark ? Color.white.opacity(0.75) : .secondary)
                    .lineLimit(1)
            }
        }
    }
}

struct StatsRow: View {
    let video: Video
    var dark = false

    var body: some View {
        HStack(spacing: 18) {
            stat("heart.fill", video.stats.likes, tint: Theme.like, label: "likes")
            stat("arrow.2.squarepath", video.stats.retweets, label: "reposts")
            stat("bubble.right", video.stats.replies, label: "replies")
            if video.stats.views > 0 { stat("eye", video.stats.views, label: "views") }
        }
        .font(.system(size: 14).monospacedDigit())
        .foregroundStyle(dark ? Color.white.opacity(0.85) : .secondary)
    }

    private func stat(_ icon: String, _ n: Int, tint: Color? = nil, label: String) -> some View {
        HStack(spacing: 5) {
            Image(systemName: icon).foregroundStyle(tint ?? (dark ? Color.white.opacity(0.85) : .secondary))
            Text(Format.compact(n))
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(Format.compact(n)) \(label)")
    }
}

extension View {
    /// The top header, 12 pt taller than the navigation bar: one solid band in the page's own
    /// background colour (black in dark mode) from the top of the screen to a little below the
    /// bar's buttons, with no divider, so it reads as part of the page and the content never runs
    /// up against the buttons.
    /// `below`: extra solid room under the header for something laid over it, such as the search
    /// field, so scrolled content never shows around it.
    func roomyHeader(below: CGFloat = 0) -> some View {
        safeAreaInset(edge: .top, spacing: 0) {
            Color.clear
                .frame(height: 12 + below)
                .background(Color(uiColor: .systemBackground), ignoresSafeAreaEdges: .top)
        }
        .toolbarBackground(.hidden, for: .navigationBar)
    }
}
