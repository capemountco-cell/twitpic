import Combine
import SwiftData
import SwiftUI

/// Ranking card, as on the reference site: tall 9:16 thumbnail, "No.N" pill, X badge, Save pill and thumbs-up.
struct VideoTile: View {
    let video: Video
    var rank: Int?
    /// Plays a silent looping preview over the poster (the grid turns this on for one tile at a time).
    var previewing = false
    var onOpen: () -> Void = {}

    @Environment(\.modelContext) private var context
    @Environment(\.openURL) private var openURL
    @Query private var saved: [SavedVideo]
    @Query private var voted: [VotedVideo]

    init(video: Video, rank: Int? = nil, previewing: Bool = false, onOpen: @escaping () -> Void = {}) {
        self.video = video
        self.rank = rank
        self.previewing = previewing
        self.onOpen = onOpen
        let id = video.id
        _saved = Query(filter: #Predicate<SavedVideo> { $0.videoID == id })
        _voted = Query(filter: #Predicate<VotedVideo> { $0.videoID == id })
    }

    static let glass = Color(white: 0.27).opacity(0.6)
    static let voteTeal = Color(red: 62 / 255, green: 124 / 255, blue: 128 / 255)
    static let voteBackground = Color(red: 214 / 255, green: 222 / 255, blue: 225 / 255)

    var body: some View {
        let isSaved = !saved.isEmpty
        let isVoted = !voted.isEmpty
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
            }
            .overlay {
                if previewing { GridPreview(url: video.video.url) }
            }
            .clipped()
            .contentShape(Rectangle())
            .onTapGesture(perform: onOpen)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(accessibilityText)
            .accessibilityAddTraits(.isButton)
            .accessibilityAction(.default, onOpen)
            .overlay(alignment: .topLeading) {
                VStack(alignment: .leading, spacing: 6) {
                    if let rank {
                        Text("No.\(rank)")
                            .font(.system(size: 15).monospacedDigit())
                            .foregroundStyle(.white)
                            .padding(.horizontal, 12)
                            .frame(height: 32)
                            .background(Self.glass, in: Capsule())
                    }
                    if previewing {
                        Label("Muted", systemImage: "speaker.slash.fill")
                            .labelStyle(TightLabel())
                            .font(.system(size: 12, weight: .semibold))
                            .foregroundStyle(.white)
                            .padding(.horizontal, 8)
                            .frame(height: 24)
                            .background(.black.opacity(0.6), in: Capsule())
                            .transition(.opacity)
                    }
                }
                .padding(5)
                .allowsHitTesting(false)
                .accessibilityHidden(true)
            }
            .overlay(alignment: .topTrailing) {
                Button { openURL(video.url) } label: {
                    XLogo()
                        .frame(width: 20, height: 20)
                        .foregroundStyle(.white)
                        .frame(width: 34, height: 34)
                        .background(.black, in: RoundedRectangle(cornerRadius: 6, style: .continuous))
                        .padding(5)
                        .contentShape(Rectangle())
                }
                .accessibilityLabel("Open on X")
            }
            .overlay(alignment: .bottomLeading) {
                Button {
                    Library.toggleSave(video, in: context)
                    UIImpactFeedbackGenerator(style: .light).impactOccurred()
                } label: {
                    HStack(spacing: 6) {
                        Text("Save")
                        Image(systemName: "star.fill").foregroundStyle(isSaved ? Theme.gold : .white)
                    }
                    .font(.system(size: 16))
                    .foregroundStyle(.white)
                    .padding(.horizontal, 14)
                    .frame(height: 44)
                    .background(Self.glass, in: Capsule())
                    .padding(5)
                }
                .accessibilityLabel(isSaved ? "Saved" : "Save")
                .accessibilityAddTraits(isSaved ? .isSelected : [])
            }
            .overlay(alignment: .bottomTrailing) {
                Button {
                    Library.toggleVote(video.id, currentlyVoted: isVoted, in: context)
                } label: {
                    Image(systemName: "hand.thumbsup.fill")
                        .font(.system(size: 22))
                        .foregroundStyle(isVoted ? .white : Self.voteTeal)
                        .frame(width: 44, height: 44)
                        .background(isVoted ? Self.voteTeal : Self.voteBackground, in: RoundedRectangle(cornerRadius: 3))
                        .padding(5)
                }
                .accessibilityLabel(isVoted ? "Remove thumbs up" : "Thumbs up")
                .accessibilityAddTraits(isVoted ? .isSelected : [])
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

extension EnvironmentValues {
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

struct LiveDot: View {
    @State private var pulse = false

    var body: some View {
        ZStack {
            Circle().fill(Theme.like.opacity(0.5)).frame(width: 8, height: 8)
                .scaleEffect(pulse ? 2.2 : 1).opacity(pulse ? 0 : 1)
            Circle().fill(Theme.like).frame(width: 8, height: 8)
        }
        .onAppear {
            withAnimation(.easeOut(duration: 1.2).repeatForever(autoreverses: false)) { pulse = true }
        }
        .accessibilityHidden(true)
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
