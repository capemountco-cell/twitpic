import AVFoundation
import AVKit
import SwiftData
import SwiftUI

/// Loops one video. Created lazily so off-screen cells hold no decoder.
@MainActor
final class LoopingPlayer: ObservableObject {
    let player = AVQueuePlayer()
    private var looper: AVPlayerLooper?
    @Published private(set) var failed = false
    private var statusObservation: NSKeyValueObservation?

    init(url: URL) {
        let item = AVPlayerItem(url: url)
        item.preferredForwardBufferDuration = 4
        looper = AVPlayerLooper(player: player, templateItem: item)
        player.actionAtItemEnd = .advance
        statusObservation = player.observe(\.currentItem?.status, options: [.new]) { [weak self] p, _ in
            let failed = p.currentItem?.status == .failed
            Task { @MainActor in self?.failed = failed }
        }
    }

    func play() { player.play() }
    func pause() { player.pause() }
    func restart() {
        player.seek(to: .zero)
    }
}

/// AVPlayerLayer in a UIView, aspect-fit, no controls (the feed draws its own).
struct PlayerLayerView: UIViewRepresentable {
    let player: AVPlayer
    var gravity: AVLayerVideoGravity = .resizeAspect
    var background: UIColor = .black

    final class LayerView: UIView {
        override class var layerClass: AnyClass { AVPlayerLayer.self }
        var playerLayer: AVPlayerLayer { layer as! AVPlayerLayer }
    }

    func makeUIView(context: Context) -> LayerView {
        let v = LayerView()
        v.playerLayer.videoGravity = gravity
        v.playerLayer.player = player
        v.backgroundColor = background
        return v
    }

    func updateUIView(_ uiView: LayerView, context: Context) {
        if uiView.playerLayer.player !== player { uiView.playerLayer.player = player }
    }
}

/// Save / Share / Open in X.
struct VideoActionsRow: View {
    let video: Video
    var dark = false
    @Environment(\.modelContext) private var context
    @Environment(\.openURL) private var openURL
    @Query private var saved: [SavedVideo]

    init(video: Video, dark: Bool = false) {
        self.video = video
        self.dark = dark
        let id = video.id
        _saved = Query(filter: #Predicate<SavedVideo> { $0.videoID == id })
    }

    var body: some View {
        let isSaved = !saved.isEmpty
        HStack(spacing: 8) {
            Button {
                Library.toggleSave(video, in: context)
                UIImpactFeedbackGenerator(style: .light).impactOccurred()
            } label: {
                Label(isSaved ? "Saved" : "Save", systemImage: isSaved ? "bookmark.fill" : "bookmark")
                    .frame(maxWidth: .infinity, minHeight: 44)
            }
            .tint(isSaved ? Theme.accent : (dark ? .white : .primary))
            ShareLink(item: video.url, subject: Text(video.author.name), message: Text(String(video.text.prefix(120)))) {
                Label("Share", systemImage: "square.and.arrow.up").frame(maxWidth: .infinity, minHeight: 44)
            }
            .tint(dark ? .white : .primary)
            Button {
                openURL(video.url)
            } label: {
                Label("On X", systemImage: "arrow.up.right.square").frame(maxWidth: .infinity, minHeight: 44)
            }
            .tint(dark ? .white : .primary)
        }
        .buttonStyle(.bordered)
        .buttonBorderShape(.capsule)
        .font(.system(size: 14, weight: .semibold))
        .lineLimit(1)
    }
}

/// Full-screen player for a list (ranking, search, library): swipe sideways between videos,
/// pull down to close. Videos play edge to edge with nothing on top; one tap shows the controls,
/// the post and its buttons.
struct PlayerScreen: View {
    let videos: [Video]
    @State private var index: Int
    @State private var showChrome = false
    /// How far the viewer has pulled the player down (and a little sideways).
    @State private var pull: CGSize = .zero
    /// Decided at the start of each drag: true for a downward pull, false for anything else.
    @State private var pulling: Bool?
    @State private var pastThreshold = false
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var context

    private static let closeDistance: CGFloat = 120
    private static let closeProjection: CGFloat = 420

    init(videos: [Video], startIndex: Int) {
        self.videos = videos
        _index = State(initialValue: startIndex)
    }

    /// 0 at rest, 1 when pulled a long way down.
    private var progress: CGFloat { min(max(pull.height / 500, 0), 1) }

    var body: some View {
        ZStack(alignment: .topTrailing) {
            Color.black
                .opacity(1 - progress * 0.85)
                .ignoresSafeArea()

            GeometryReader { geo in
                let insets = geo.safeAreaInsets
                TabView(selection: $index) {
                    ForEach(Array(videos.enumerated()), id: \.element.id) { i, video in
                        PlayerPage(video: video, isActive: i == index, insets: insets, showChrome: $showChrome)
                            .tag(i)
                    }
                }
                .tabViewStyle(.page(indexDisplayMode: .never))
                .ignoresSafeArea()
            }
            .mask {
                RoundedRectangle(cornerRadius: min(progress * 240, 36), style: .continuous)
                    .ignoresSafeArea()
            }
            .scaleEffect(1 - progress * 0.18)
            .offset(pull)

            if showChrome {
                Button { dismiss() } label: {
                    Image(systemName: "xmark")
                        .font(.system(size: 17, weight: .semibold))
                        .foregroundStyle(.white)
                        .frame(width: 44, height: 44)
                        .background(.black.opacity(0.45), in: Circle())
                }
                .padding(.trailing, 12)
                .padding(.top, 4)
                .accessibilityLabel("Close")
                .opacity(1 - min(progress * 4, 1))
                .transition(.opacity)
            }
        }
        .presentationBackground(.clear)
        .preferredColorScheme(.dark)
        .statusBarHidden(!showChrome && pull == .zero)
        .simultaneousGesture(pullToClose)
        .onChange(of: index, initial: true) { _, i in
            showChrome = false
            if videos.indices.contains(i) {
                Library.recordWatch(videos[i], in: context)
                APIClient.shared.recordView(videos[i].id)
            }
        }
    }

    private var pullToClose: some Gesture {
        DragGesture(minimumDistance: 12)
            .onChanged { value in
                let t = value.translation
                if pulling == nil { pulling = t.height > 0 && abs(t.height) > abs(t.width) }
                guard pulling == true else { return }
                // Follows the finger downward; upward and sideways movement is damped like a rubber band.
                pull = CGSize(width: t.width * 0.4, height: t.height > 0 ? t.height : t.height / 6)
                let past = t.height > Self.closeDistance
                if past != pastThreshold {
                    pastThreshold = past
                    UIImpactFeedbackGenerator(style: .light).impactOccurred()
                }
            }
            .onEnded { value in
                defer { pulling = nil; pastThreshold = false }
                guard pulling == true else { return }
                let projected = value.predictedEndTranslation.height
                if value.translation.height > Self.closeDistance || projected > Self.closeProjection {
                    close(velocity: value.velocity.height)
                } else {
                    withAnimation(.spring(response: 0.38, dampingFraction: 0.68)) { pull = .zero }
                }
            }
    }

    /// Lets the player fly off the bottom at the speed it was thrown, then removes it without a second animation.
    private func close(velocity: CGFloat) {
        let remaining = max(1000 - pull.height, 200)
        let duration = min(max(Double(remaining / max(velocity, 1)), 0.18), 0.32)
        withAnimation(.easeOut(duration: duration)) {
            pull = CGSize(width: pull.width, height: 1000)
        } completion: {
            var t = Transaction()
            t.disablesAnimations = true
            withTransaction(t) { dismiss() }
        }
    }
}

/// Current time, length and play state of a player, for the controls.
@MainActor
final class PlaybackClock: ObservableObject {
    @Published private(set) var current: Double = 0
    @Published private(set) var duration: Double = 0
    @Published private(set) var isPlaying = false
    private var token: Any?
    private var statusObservation: NSKeyValueObservation?
    private weak var player: AVPlayer?

    func attach(_ p: AVPlayer) {
        detach()
        player = p
        token = p.addPeriodicTimeObserver(forInterval: CMTime(seconds: 0.25, preferredTimescale: 600), queue: .main) { [weak self] t in
            let now = t.seconds
            Task { @MainActor in
                guard let self, let p = self.player else { return }
                self.current = now.isFinite ? now : 0
                if let d = p.currentItem?.duration.seconds, d.isFinite, d > 0 { self.duration = d }
            }
        }
        statusObservation = p.observe(\.timeControlStatus, options: [.initial, .new]) { [weak self] p, _ in
            let playing = p.timeControlStatus != .paused
            Task { @MainActor in self?.isPlaying = playing }
        }
    }

    func detach() {
        if let token, let player { player.removeTimeObserver(token) }
        token = nil
        statusObservation = nil
        player = nil
        current = 0
        duration = 0
        isPlaying = false
    }
}

private struct PlayerPage: View {
    let video: Video
    let isActive: Bool
    /// The screen's safe area, read outside the edge-to-edge pager.
    let insets: EdgeInsets
    @Binding var showChrome: Bool
    @State private var looper: LoopingPlayer?
    @StateObject private var clock = PlaybackClock()
    @State private var scrubbing: Double?
    /// Off until the viewer turns sound on; the choice carries over to the next videos.
    @AppStorage(Settings.soundOnOpenKey) private var soundOn = false

    var body: some View {
        ZStack {
            Color.black
            if let looper {
                PlayerLayerView(player: looper.player)
            } else {
                AsyncImage(url: video.video.poster) { $0.resizable().scaledToFit() } placeholder: { ProgressView().tint(.white) }
            }

            // The whole screen is the tap target that shows and hides everything else.
            Color.clear
                .contentShape(Rectangle())
                .onTapGesture { withAnimation(.easeInOut(duration: 0.2)) { showChrome.toggle() } }
                .accessibilityElement()
                .accessibilityLabel("Video by \(video.author.name)")
                .accessibilityHint(showChrome ? "Double-tap to hide the details" : "Double-tap to show the details and controls")
                .accessibilityAddTraits(.isButton)

            if showChrome {
                chrome.transition(.opacity)
            }
        }
        .ignoresSafeArea()
        .onChange(of: isActive, initial: true) { _, active in
            if active {
                if looper == nil {
                    let l = LoopingPlayer(url: video.video.url)
                    // "Sound on when opening a video" (default off); the speaker button changes it.
                    l.player.isMuted = !soundOn
                    looper = l
                    clock.attach(l.player)
                }
                AudioSession.useSound()
                looper?.play()
            } else {
                looper?.pause()
                clock.detach()
                looper = nil
            }
        }
        .onChange(of: soundOn) { _, on in
            guard isActive else { return }
            if on { AudioSession.useSound() }
            looper?.player.isMuted = !on
        }
        .onDisappear { looper?.pause() }
    }

    private var chrome: some View {
        ZStack {
            VStack(spacing: 0) {
                LinearGradient(colors: [.black.opacity(0.55), .clear], startPoint: .top, endPoint: .bottom)
                    .frame(height: 140)
                Spacer(minLength: 0)
                LinearGradient(colors: [.clear, .black.opacity(0.85)], startPoint: .top, endPoint: .bottom)
                    .frame(height: 420)
            }
            .allowsHitTesting(false)

            VStack(spacing: 0) {
                HStack {
                    Button { soundOn.toggle() } label: {
                        Image(systemName: soundOn ? "speaker.wave.2.fill" : "speaker.slash.fill")
                            .font(.system(size: 17))
                            .foregroundStyle(.white)
                            .frame(width: 44, height: 44)
                            .background(.black.opacity(0.45), in: Circle())
                    }
                    .accessibilityLabel(soundOn ? "Mute" : "Unmute")
                    Spacer()
                }
                .padding(.horizontal, 12)
                .padding(.top, insets.top + 4)

                Spacer(minLength: 0)
                transport
                Spacer(minLength: 0)

                VStack(alignment: .leading, spacing: 12) {
                    scrubBar
                    AuthorRow(video: video, dark: true)
                    if !video.text.isEmpty {
                        Text(video.text)
                            .font(.system(size: 15))
                            .lineLimit(4)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    StatsRow(video: video, dark: true)
                    VideoActionsRow(video: video, dark: true)
                }
                .foregroundStyle(.white)
                .padding(.horizontal, 16)
                .padding(.bottom, insets.bottom + 8)
            }
        }
    }

    private var transport: some View {
        HStack(spacing: 48) {
            Button { skip(-10) } label: {
                Image(systemName: "gobackward.10").font(.system(size: 30, weight: .medium))
            }
            .accessibilityLabel("Back 10 seconds")
            Button {
                if clock.isPlaying { looper?.pause() } else { looper?.play() }
            } label: {
                Image(systemName: clock.isPlaying ? "pause.fill" : "play.fill")
                    .font(.system(size: 34))
                    .frame(width: 72, height: 72)
                    .background(.black.opacity(0.4), in: Circle())
            }
            .accessibilityLabel(clock.isPlaying ? "Pause" : "Play")
            Button { skip(10) } label: {
                Image(systemName: "goforward.10").font(.system(size: 30, weight: .medium))
            }
            .accessibilityLabel("Forward 10 seconds")
        }
        .foregroundStyle(.white)
        .frame(minHeight: 72)
    }

    private var scrubBar: some View {
        let length = max(clock.duration, 0.1)
        let shown = min(scrubbing ?? clock.current, length)
        return HStack(spacing: 10) {
            Text(Self.time(shown)).frame(minWidth: 36, alignment: .leading)
            Slider(
                value: Binding(get: { shown }, set: { scrubbing = $0 }),
                in: 0...length
            ) { editing in
                if !editing, let s = scrubbing {
                    looper?.player.seek(to: CMTime(seconds: s, preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero)
                    scrubbing = nil
                }
            }
            .tint(.white)
            .accessibilityLabel("Playback position")
            Text("-" + Self.time(max(length - shown, 0))).frame(minWidth: 40, alignment: .trailing)
        }
        .font(.system(size: 13, weight: .medium).monospacedDigit())
        .foregroundStyle(.white.opacity(0.85))
    }

    private func skip(_ seconds: Double) {
        guard let p = looper?.player else { return }
        let target = min(max(clock.current + seconds, 0), max(clock.duration - 0.5, 0))
        p.seek(to: CMTime(seconds: target, preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero)
    }

    static func time(_ s: Double) -> String {
        let total = Int(s.rounded(.down))
        return String(format: "%d:%02d", total / 60, total % 60)
    }
}
