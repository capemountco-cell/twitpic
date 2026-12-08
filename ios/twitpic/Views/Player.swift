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

/// Like (one big button: it keeps the video in the Like tab) and Share.
struct PostActions: View {
    let video: Video
    @Environment(\.modelContext) private var context
    @Query private var liked: [SavedVideo]

    init(video: Video) {
        self.video = video
        let id = video.id
        _liked = Query(filter: #Predicate<SavedVideo> { $0.videoID == id })
    }

    var body: some View {
        let isLiked = !liked.isEmpty
        HStack(spacing: 10) {
            Button {
                Library.toggleLike(video, in: context)
            } label: {
                HStack(spacing: 8) {
                    Image(systemName: isLiked ? "heart.fill" : "heart")
                    Text(isLiked ? "Liked" : "Like")
                    Text(Format.compact(video.stats.likes))
                        .fontWeight(.medium)
                        .opacity(0.8)
                        .monospacedDigit()
                }
                .font(.system(size: 16, weight: .bold))
                .foregroundStyle(isLiked ? Color.white : Color.black)
                .frame(maxWidth: .infinity, minHeight: 48)
                .background(isLiked ? Theme.like : Color.white, in: Capsule())
                .contentShape(Capsule())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(isLiked ? "Liked. \(Format.compact(video.stats.likes)) likes on X" : "Like. \(Format.compact(video.stats.likes)) likes on X")
            .accessibilityAddTraits(isLiked ? .isSelected : [])

            ShareLink(item: Shortlink.url(for: video), subject: Text(video.author.name), message: Text(String(video.text.prefix(120)))) {
                Image(systemName: "square.and.arrow.up")
                    .font(.system(size: 18, weight: .semibold))
                    .foregroundStyle(.white)
                    .frame(width: 48, height: 48)
                    .background(.white.opacity(0.16), in: Circle())
            }
            .simultaneousGesture(TapGesture().onEnded { Taste.track(.share, video.id) })
            .accessibilityLabel("Share")
        }
    }
}

/// X's numbers as one quiet line: they're not things you can do in xvideo, so they aren't buttons.
struct StatsLine: View {
    let video: Video

    var body: some View {
        let s = video.stats
        let parts = (s.views > 0 ? ["\(Format.compact(s.views)) views"] : [])
            + ["\(Format.compact(s.retweets)) reposts", "\(Format.compact(s.replies)) replies"]
        Text(parts.joined(separator: " · "))
            .font(.system(size: 14).monospacedDigit())
            .foregroundStyle(.white.opacity(0.7))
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
                .opacity(1 - Double(progress) * 0.85)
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
                .opacity(1 - min(Double(progress) * 4, 1))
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
    @State private var tracker: WatchTracker?
    @StateObject private var clock = PlaybackClock()
    @State private var scrubbing: Double?
    @State private var rate: Float = 1
    @State private var captionExpanded = false
    @State private var burst = false
    @Query private var liked: [SavedVideo]
    @Environment(\.modelContext) private var context
    @Environment(\.openURL) private var openURL

    init(video: Video, isActive: Bool, insets: EdgeInsets, showChrome: Binding<Bool>) {
        self.video = video
        self.isActive = isActive
        self.insets = insets
        _showChrome = showChrome
        let id = video.id
        _liked = Query(filter: #Predicate<SavedVideo> { $0.videoID == id })
    }

    /// Tall videos fill the screen; wide ones are shown whole.
    private var gravity: AVLayerVideoGravity { video.video.aspectRatio <= 0.62 ? .resizeAspectFill : .resizeAspect }
    /// Off until the viewer turns sound on; the choice carries over to the next videos.
    @AppStorage(Settings.soundOnOpenKey) private var soundOn = false

    var body: some View {
        ZStack {
            Color.black
            if let looper {
                PlayerLayerView(player: looper.player, gravity: gravity)
            } else {
                AsyncImage(url: video.video.poster) { $0.resizable().scaledToFit() } placeholder: { ProgressView().tint(.white) }
            }

            // The whole screen is the tap target: one tap shows and hides everything else, two taps like.
            Color.clear
                .contentShape(Rectangle())
                .onTapGesture(count: 2) { doubleTapLike() }
                .onTapGesture { withAnimation(.easeInOut(duration: 0.2)) { showChrome.toggle() } }
                .accessibilityAction(named: liked.isEmpty ? "Like" : "Unlike") { Library.toggleLike(video, in: context) }
                .accessibilityElement()
                .accessibilityLabel("Video by \(video.author.name)")
                .accessibilityHint(showChrome ? "Double-tap to hide the details" : "Double-tap to show the details and controls")
                .accessibilityAddTraits(.isButton)

            if showChrome {
                chrome.transition(.opacity)
            }

            Image(systemName: "heart.fill")
                .font(.system(size: 96))
                .foregroundStyle(Theme.like)
                .shadow(color: .black.opacity(0.3), radius: 12)
                .scaleEffect(burst ? 1 : 0.4)
                .opacity(burst ? 1 : 0)
                .allowsHitTesting(false)
                .accessibilityHidden(true)
        }
        .ignoresSafeArea()
        .onChange(of: isActive, initial: true) { _, active in
            if active {
                if looper == nil {
                    let l = LoopingPlayer(url: video.video.url)
                    // "Sound on when opening a video" (default off); the speaker button changes it.
                    l.player.isMuted = !soundOn
                    l.player.defaultRate = rate
                    looper = l
                    clock.attach(l.player)
                }
                AudioSession.useSound()
                looper?.play()
                if tracker == nil, let p = looper?.player { tracker = WatchTracker(video: video, player: p) }
            } else {
                tracker?.finish()
                tracker = nil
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
        .onDisappear {
            tracker?.finish()
            tracker = nil
            looper?.pause()
        }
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
                    HStack(spacing: 10) {
                        scrubBar
                        speedButton
                    }
                    HStack(spacing: 12) {
                        AuthorRow(video: video, dark: true)
                        Spacer(minLength: 0)
                        Button {
                            Taste.track(.openX, video.id)
                            openURL(video.url)
                        } label: {
                            Image(systemName: "arrow.up.right.square")
                                .font(.system(size: 18, weight: .semibold))
                                .foregroundStyle(.white)
                                .frame(width: 44, height: 44)
                                .background(.white.opacity(0.16), in: Circle())
                        }
                        .accessibilityLabel("Open on X")
                    }
                    if !video.text.isEmpty {
                        Button { withAnimation(.easeOut(duration: 0.2)) { captionExpanded.toggle() } } label: {
                            Text(video.text)
                                .font(.system(size: 15))
                                .multilineTextAlignment(.leading)
                                .lineLimit(captionExpanded ? 10 : 2)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }
                        .buttonStyle(.plain)
                        .accessibilityHint(captionExpanded ? "Shows less" : "Shows the whole post")
                    }
                    StatsLine(video: video)
                    PostActions(video: video)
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

    /// 1× → 1.5× → 2× → 0.5× → 1×.
    private var speedButton: some View {
        Button {
            let steps: [Float] = [1, 1.5, 2, 0.5]
            rate = steps[((steps.firstIndex(of: rate) ?? 0) + 1) % steps.count]
            guard let p = looper?.player else { return }
            p.defaultRate = rate
            if clock.isPlaying { p.rate = rate }
        } label: {
            Text(rate == 1.5 ? "1.5×" : rate == 0.5 ? "0.5×" : "\(Int(rate))×")
                .font(.system(size: 13, weight: .bold).monospacedDigit())
                .foregroundStyle(.white)
                .frame(minWidth: 44, minHeight: 32)
                .background(.white.opacity(0.16), in: Capsule())
                .frame(minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Playback speed \(rate == 1 ? "normal" : "\(rate) times")")
    }

    /// Double-tap: likes the video (never unlikes it) and pops a heart.
    private func doubleTapLike() {
        if liked.isEmpty { Library.toggleLike(video, in: context) }
        withAnimation(.spring(response: 0.3, dampingFraction: 0.55)) { burst = true }
        Task {
            try? await Task.sleep(for: .milliseconds(650))
            withAnimation(.easeOut(duration: 0.25)) { burst = false }
        }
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
