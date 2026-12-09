import Combine
import SwiftData
import SwiftUI

/// Ranking card: tall 9:16 thumbnail, a small "No.N" pill and a heart to like it.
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
        Color(.secondarySystemBackground)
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
            .clipped()
            .contentShape(Rectangle())
            .onTapGesture(perform: onOpen)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(accessibilityText)
            .accessibilityAddTraits(.isButton)
            .accessibilityAction(.default, onOpen)
            .overlay(alignment: .topLeading) {
                if let rank {
                    Text("No.\(rank)")
                        .font(.system(size: 11, weight: .semibold).monospacedDigit())
                        .foregroundStyle(.white)
                        .padding(.horizontal, 6)
                        .frame(height: 18)
                        .background(Self.glass, in: Capsule())
                        .padding(5)
                        .allowsHitTesting(false)
                        .accessibilityHidden(true)
                }
            }
            .overlay(alignment: .bottomTrailing) {
                Button {
                    Library.toggleLike(video, in: context)
                } label: {
                    Image(systemName: isLiked ? "heart.fill" : "heart")
                        .font(.system(size: 21, weight: .semibold))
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
            .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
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

struct StatusView: View {
    let title: String
    let message: String
    var systemImage = "exclamationmark.triangle"
    var actionTitle: String?
    var action: (() -> Void)?

    var body: some View {
        ContentUnavailableView {
            Label(title, systemImage: systemImage)
        } description: {
            Text(message)
        } actions: {
            if let actionTitle, let action {
                Button(actionTitle, action: action)
                    .buttonStyle(.borderedProminent)
                    .buttonBorderShape(.capsule)
                    .controlSize(.large)
            }
        }
    }
}

struct SkeletonGrid: View {
    var count = 12
    private let columns = [GridItem(.adaptive(minimum: 160, maximum: 280), spacing: 12)]
    @State private var dim = false

    var body: some View {
        LazyVGrid(columns: columns, spacing: 12) {
            ForEach(0..<count, id: \.self) { _ in
                RoundedRectangle(cornerRadius: 6, style: .continuous)
                    .fill(Color(.secondarySystemBackground))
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

/// The bottom bar's tab icons. All 26 pt with a 2 pt line: outline when idle, filled when selected.
/// All three are drawn here from the same 24-unit paths as the web app.
struct TabIcon: View {
    enum Kind { case flame, sparkles, heart }
    let kind: Kind
    let filled: Bool

    var body: some View {
        Group {
            switch kind {
            case .flame: drawn(FlameShape())
            case .sparkles: drawn(SparklesShape())
            case .heart: drawn(HeartShape())
            }
        }
        .frame(width: 26, height: 26)
    }

    @ViewBuilder private func drawn<S: Shape>(_ shape: S) -> some View {
        let line = StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round)
        if filled {
            shape.fill().overlay(shape.stroke(style: line))
        } else {
            shape.stroke(style: line)
        }
    }
}

private extension Path {
    /// From the 24-unit drawing to `rect`. `center` is the middle of the drawing's own shape, moved
    /// to the frame's middle so every icon sits on the same line; `scale` evens out their weight.
    func scaled24(to rect: CGRect, center: CGPoint = CGPoint(x: 12, y: 12), scale: CGFloat = 1) -> Path {
        applying(
            CGAffineTransform(translationX: -center.x, y: -center.y)
                .concatenating(CGAffineTransform(scaleX: scale, y: scale))
                .concatenating(CGAffineTransform(translationX: 12, y: 12))
                .concatenating(CGAffineTransform(scaleX: rect.width / 24, y: rect.height / 24))
                .concatenating(CGAffineTransform(translationX: rect.minX, y: rect.minY))
        )
    }
}

/// "Top": the web app's flame (24-unit drawing, scaled to fit).
struct FlameShape: Shape {
    func path(in rect: CGRect) -> Path {
        var p = Path()
        p.move(to: CGPoint(x: 12, y: 3))
        p.addCurve(to: CGPoint(x: 17, y: 13), control1: CGPoint(x: 13, y: 7), control2: CGPoint(x: 17, y: 8.5))
        p.addArc(center: CGPoint(x: 12, y: 13), radius: 5, startAngle: .degrees(0), endAngle: .degrees(180), clockwise: false)
        p.addCurve(to: CGPoint(x: 9, y: 8), control1: CGPoint(x: 7, y: 10.5), control2: CGPoint(x: 8.5, y: 9.5))
        p.addCurve(to: CGPoint(x: 10.5, y: 11), control1: CGPoint(x: 10, y: 9), control2: CGPoint(x: 10.5, y: 10))
        p.addCurve(to: CGPoint(x: 12, y: 3), control1: CGPoint(x: 11.5, y: 9), control2: CGPoint(x: 12, y: 6))
        p.closeSubpath()
        return p.scaled24(to: rect, center: CGPoint(x: 12, y: 10.5), scale: 1.1)
    }
}

/// "For you": a large and a small four-point star, as on the web.
struct SparklesShape: Shape {
    func path(in rect: CGRect) -> Path {
        var p = Path()
        p.addLines([(10, 3), (11.8, 8.2), (17, 10), (11.8, 11.8), (10, 17), (8.2, 11.8), (3, 10), (8.2, 8.2)].map { CGPoint(x: $0.0, y: $0.1) })
        p.closeSubpath()
        p.addLines([(18, 2), (18.9, 4.1), (21, 5), (18.9, 5.9), (18, 8), (17.1, 5.9), (15, 5), (17.1, 4.1)].map { CGPoint(x: $0.0, y: $0.1) })
        p.closeSubpath()
        return p.scaled24(to: rect, center: CGPoint(x: 12, y: 9))
    }
}

/// "Like": the web app's heart.
struct HeartShape: Shape {
    func path(in rect: CGRect) -> Path {
        var p = Path()
        p.move(to: CGPoint(x: 12, y: 20))
        p.addCurve(to: CGPoint(x: 5, y: 10), control1: CGPoint(x: 12, y: 20), control2: CGPoint(x: 5, y: 15.6))
        p.addCurve(to: CGPoint(x: 12, y: 7.4), control1: CGPoint(x: 5, y: 6.4), control2: CGPoint(x: 9.6, y: 4.6))
        p.addCurve(to: CGPoint(x: 19, y: 10), control1: CGPoint(x: 14.4, y: 4.6), control2: CGPoint(x: 19, y: 6.4))
        p.addCurve(to: CGPoint(x: 12, y: 20), control1: CGPoint(x: 19, y: 15.6), control2: CGPoint(x: 12, y: 20))
        p.closeSubpath()
        return p.scaled24(to: rect, center: CGPoint(x: 12, y: 12.7))
    }
}

extension View {
    /// The top header, 12 pt taller than the navigation bar: one frosted band from the top of the
    /// screen to a little below the bar's buttons, so the content never runs up against them.
    func roomyHeader() -> some View {
        safeAreaInset(edge: .top, spacing: 0) {
            Color.clear
                .frame(height: 12)
                .overlay(alignment: .bottom) { Divider() }
                .background(.bar, ignoresSafeAreaEdges: .top)
        }
        .toolbarBackground(.hidden, for: .navigationBar)
    }
}
