import AVFoundation
import AVKit
import Combine
import SwiftData
import SwiftUI

/// Loops one video. Created lazily so off-screen cells hold no decoder.
///
/// One plain AVPlayer that seeks back to the start at the end. (AVPlayerLooper queues several
/// copies of the item, and each copy downloads the video again.) It starts as soon as it has a
/// frame to show instead of first building up a buffer.
@MainActor
final class LoopingPlayer: ObservableObject {
    let player: AVPlayer
    @Published private(set) var failed = false
    private var observations: [NSKeyValueObservation] = []
    private var cancellables = Set<AnyCancellable>()

    init(url: URL) {
        let item = AVPlayerItem(url: url)
        item.preferredForwardBufferDuration = 4
        player = AVPlayer(playerItem: item)
        player.actionAtItemEnd = .none
        player.automaticallyWaitsToMinimizeStalling = false
        NotificationCenter.default.publisher(for: .AVPlayerItemDidPlayToEndTime, object: item)
            .receive(on: DispatchQueue.main)
            .sink { [weak self] _ in
                guard let self else { return }
                self.player.seek(to: .zero)
                if self.player.rate == 0, self.wantsToPlay { self.player.play() }
            }
            .store(in: &cancellables)
        observations.append(item.observe(\.status, options: [.new]) { [weak self] it, _ in
            let failed = it.status == .failed
            Task { @MainActor in self?.failed = failed }
        })
    }

    /// Whether the feed wants this video playing (the loop restarts it only then).
    private var wantsToPlay = false

    func play() {
        wantsToPlay = true
        player.play()
    }

    func pause() {
        wantsToPlay = false
        player.pause()
    }

    func restart() {
        player.seek(to: .zero)
    }
}

/// AVPlayerLayer in a UIView, aspect-fit, no controls (the feed draws its own).
struct PlayerLayerView: UIViewRepresentable {
    let player: AVPlayer
    var gravity: AVLayerVideoGravity = .resizeAspect
    var background: UIColor = .black
    /// Called once the layer has a frame to draw.
    var onReady: (() -> Void)? = nil

    final class LayerView: UIView {
        override class var layerClass: AnyClass { AVPlayerLayer.self }
        var playerLayer: AVPlayerLayer { layer as! AVPlayerLayer }
        var readyObservation: NSKeyValueObservation?
    }

    func makeUIView(context: Context) -> LayerView {
        let v = LayerView()
        v.playerLayer.videoGravity = gravity
        v.playerLayer.player = player
        v.backgroundColor = background
        if let onReady {
            v.readyObservation = v.playerLayer.observe(\.isReadyForDisplay, options: [.initial, .new]) { layer, _ in
                if layer.isReadyForDisplay { DispatchQueue.main.async { onReady() } }
            }
        }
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
                    XIcon(isLiked ? "TabHeartFill" : "TabHeart", size: 20)
                    Text(isLiked ? "Liked" : "Like")
                    Text(Format.compact(video.stats.likes))
                        .fontWeight(.medium)
                        .opacity(0.8)
                        .monospacedDigit()
                }
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(isLiked ? Color.white : Color.black)
                .frame(maxWidth: .infinity, minHeight: 48)
                .background(isLiked ? Theme.like : Color.white, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(isLiked ? "Liked. \(Format.compact(video.stats.likes)) likes on X" : "Like. \(Format.compact(video.stats.likes)) likes on X")
            .accessibilityAddTraits(isLiked ? .isSelected : [])

            ShareLink(item: Shortlink.url(for: video)) {
                XIcon("IconShare", size: 22)
                    .foregroundStyle(.white)
                    .frame(width: 48, height: 48)
                    .background(.black.opacity(0.45), in: Circle())
                    .overlay(Circle().strokeBorder(.white.opacity(0.12)))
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

/// Full-screen player for a list (ranking, search, library), TikTok-style: swipe up for the next video,
/// down for the previous one (on the first video, pulling down closes it); tap to pause, double-tap to
/// like. The close button sits top left.
struct PlayerScreen: View {
    let videos: [Video]
    let startIndex: Int
    @State private var position: Int?
    @State private var closing = false
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var context

    init(videos: [Video], startIndex: Int) {
        self.videos = videos
        self.startIndex = startIndex
        _position = State(initialValue: startIndex)
    }

    var body: some View {
        GeometryReader { geo in
            let insets = geo.safeAreaInsets
            ScrollViewReader { proxy in
            ScrollView(.vertical) {
                LazyVStack(spacing: 0) {
                    ForEach(Array(videos.enumerated()), id: \.element.id) { i, video in
                        PlayerPage(video: video, isActive: i == position, insets: insets) { dismiss() } onUnavailable: {
                            // Removed on X or otherwise unplayable: back to the feed, with a notice.
                            guard !closing else { return }
                            closing = true
                            dismiss()
                            TopNotice.shared.show(TopNotice.unavailable)
                        }
                            .containerRelativeFrame([.horizontal, .vertical])
                            .id(i)
                    }
                }
                .scrollTargetLayout()
                // Above the first video the list bounces down; pulled far enough, that closes the player.
                .onGeometryChange(for: CGFloat.self) { $0.frame(in: .scrollView).minY } action: { y in
                    if y > 110, !closing {
                        closing = true
                        dismiss()
                    }
                }
            }
            .scrollTargetBehavior(.paging)
            .scrollPosition(id: $position)
            .scrollIndicators(.hidden)
            .ignoresSafeArea()
            // A lazy list ignores the starting position on its first layout and shows the first
            // video, so a tap on any other tile seemed to open the first one. Jump to it explicitly.
            .onAppear {
                guard startIndex > 0 else { return }
                proxy.scrollTo(startIndex, anchor: .top)
                DispatchQueue.main.async {
                    proxy.scrollTo(startIndex, anchor: .top)
                    position = startIndex
                }
            }
            }
        }
        .background(Color.black.ignoresSafeArea())
        .preferredColorScheme(.dark)
        .statusBarHidden()
        .onChange(of: position, initial: true) { _, i in
            if let i, videos.indices.contains(i) {
                APIClient.shared.recordView(videos[i].id)
            }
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
    let onClose: () -> Void
    let onUnavailable: () -> Void
    @State private var looper: LoopingPlayer?
    @State private var tracker: WatchTracker?
    @StateObject private var clock = PlaybackClock()
    @State private var scrubbing: Double?
    @State private var rate: Float = 1
    @State private var captionExpanded = false
    @State private var burst = false
    /// Paused by a tap (not by leaving the page).
    @State private var paused = false
    @Query private var liked: [SavedVideo]
    @Environment(\.modelContext) private var context
    @Environment(\.openURL) private var openURL

    init(video: Video, isActive: Bool, insets: EdgeInsets, onClose: @escaping () -> Void, onUnavailable: @escaping () -> Void) {
        self.video = video
        self.isActive = isActive
        self.insets = insets
        self.onClose = onClose
        self.onUnavailable = onUnavailable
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
            AmbientBackdrop(url: video.video.poster)
            Group {
                if let looper {
                    PlayerLayerView(player: looper.player, gravity: gravity, background: .clear)
                } else {
                    AsyncImage(url: video.video.poster) { $0.resizable().scaledToFit() } placeholder: { ProgressView().tint(.white) }
                }
            }
            .scrollTransition(.interactive, axis: .vertical) { content, phase in
                content.opacity(1 - min(abs(phase.value), 1) * 0.5)
            }

            // The whole screen is the tap target: one tap pauses or plays, two taps like.
            Color.clear
                .contentShape(Rectangle())
                .onTapGesture(count: 2) { doubleTapLike() }
                .onTapGesture { togglePlay() }
                .accessibilityElement()
                .accessibilityLabel("Video by \(video.author.name)")
                .accessibilityHint(paused ? "Double-tap to play" : "Double-tap to pause")
                .accessibilityAddTraits(.isButton)
                .accessibilityAction(named: liked.isEmpty ? "Like" : "Unlike") { Library.toggleLike(video, in: context) }

            if paused {
                Image(systemName: "play.fill")
                    .font(.system(size: 34))
                    .foregroundStyle(.white)
                    .frame(width: 80, height: 80)
                    .background(.black.opacity(0.45), in: Circle())
                    .allowsHitTesting(false)
                    .transition(.scale(scale: 0.8).combined(with: .opacity))
                    .accessibilityHidden(true)
            }

            overlay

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
        .onReceive(looper?.$failed.eraseToAnyPublisher() ?? Empty().eraseToAnyPublisher()) { failed in
            if failed, isActive { onUnavailable() }
        }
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
                paused = false
                AudioSession.useSound()
                looper?.play()
                if tracker == nil, let p = looper?.player {
                    tracker = WatchTracker(video: video, player: p) { [video, context] in
                        Library.recordWatch(video, in: context)
                    }
                }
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

    /// Always on screen, kept light: close, speed and sound on top; like, share and X on the right;
    /// the post bottom left; a thin seek bar at the very bottom.
    private var overlay: some View {
        ZStack {
            VStack(spacing: 0) {
                LinearGradient(colors: [.black.opacity(0.45), .clear], startPoint: .top, endPoint: .bottom)
                    .frame(height: 120)
                Spacer(minLength: 0)
                LinearGradient(colors: [.clear, .black.opacity(0.7)], startPoint: .top, endPoint: .bottom)
                    .frame(height: 300)
            }
            .allowsHitTesting(false)

            VStack(spacing: 0) {
                HStack(spacing: 4) {
                    roundButton("chevron.down", label: "Close", action: onClose)
                    Spacer()
                    speedButton
                    roundButton(soundOn ? "speaker.wave.2.fill" : "speaker.slash.fill", label: soundOn ? "Mute" : "Unmute") {
                        soundOn.toggle()
                    }
                }
                .padding(.horizontal, 8)
                .padding(.top, insets.top + 2)

                Spacer(minLength: 0)

                HStack(alignment: .bottom, spacing: 12) {
                    VStack(alignment: .leading, spacing: 8) {
                        AuthorRow(video: video, dark: true)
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
                    }
                    .shadow(color: .black.opacity(0.35), radius: 4)
                    SideRail(video: video, openOnX: {
                        Taste.track(.openX, video.id)
                        openURL(video.url)
                    })
                }
                .foregroundStyle(.white)
                .padding(.leading, 16)
                .padding(.trailing, 8)

                SeekBar(
                    current: scrubbing ?? clock.current,
                    duration: clock.duration,
                    showThumb: paused || scrubbing != nil,
                    onScrub: { scrubbing = $0 },
                    onEnd: { s in
                        looper?.player.seek(to: CMTime(seconds: s, preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero)
                        scrubbing = nil
                    }
                )
                .padding(.horizontal, 12)
                .padding(.top, 10)
                .padding(.bottom, max(insets.bottom, 8))
            }
        }
    }

    private func roundButton(_ icon: String, label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon)
                .font(.system(size: 18, weight: .semibold))
                .foregroundStyle(.white)
                .shadow(color: .black.opacity(0.4), radius: 3)
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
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
                .font(.system(size: 14, weight: .bold).monospacedDigit())
                .foregroundStyle(.white)
                .shadow(color: .black.opacity(0.4), radius: 3)
                .frame(minWidth: 44, minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Playback speed \(rate == 1 ? "normal" : "\(rate) times")")
    }

    private func togglePlay() {
        guard let p = looper else { return }
        withAnimation(.easeOut(duration: 0.15)) { paused.toggle() }
        if paused { p.pause() } else { p.play() }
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

    static func time(_ s: Double) -> String {
        let total = Int(s.rounded(.down))
        return String(format: "%d:%02d", total / 60, total % 60)
    }
}

/// Like (with X's count plus yours), share and open on X, stacked on the right like TikTok.
private struct SideRail: View {
    let video: Video
    let openOnX: () -> Void
    @Environment(\.modelContext) private var context
    @Query private var liked: [SavedVideo]
    @AppStorage(Settings.showOnXKey) private var showOnX = false

    init(video: Video, openOnX: @escaping () -> Void) {
        self.video = video
        self.openOnX = openOnX
        let id = video.id
        _liked = Query(filter: #Predicate<SavedVideo> { $0.videoID == id })
    }

    var body: some View {
        let isLiked = !liked.isEmpty
        let likes = Format.compact(video.stats.likes + (isLiked ? 1 : 0))
        VStack(spacing: 18) {
            Button { Library.toggleLike(video, in: context) } label: {
                item(isLiked ? "TabHeartFill" : "TabHeart", likes, tint: isLiked ? Theme.like : .white)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(isLiked ? "Liked, \(likes) likes" : "Like, \(likes) likes")
            .accessibilityAddTraits(isLiked ? .isSelected : [])

            ShareLink(item: Shortlink.url(for: video)) {
                item("IconShare", "Share", tint: .white)
            }
            .simultaneousGesture(TapGesture().onEnded { Taste.track(.share, video.id) })
            .accessibilityLabel("Share")

            if showOnX {
                Button(action: openOnX) { item("IconOpen", "Open", tint: .white) }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Open on X")
            }
        }
        .frame(width: 60)
    }

    private func item(_ icon: String, _ text: String, tint: Color) -> some View {
        VStack(spacing: 4) {
            XIcon(icon, size: 26)
                .foregroundStyle(tint)
                .frame(width: 48, height: 48)
                .background(.black.opacity(0.45), in: Circle())
                .overlay(Circle().strokeBorder(.white.opacity(0.12)))
            Text(text)
                .font(.system(size: 12, weight: .semibold).monospacedDigit())
                .foregroundStyle(.white)
        }
        .shadow(color: .black.opacity(0.4), radius: 3)
        .contentShape(Rectangle())
    }
}

/// A 3pt progress line; drag anywhere on it to seek. Shows a thumb while paused or dragging.
private struct SeekBar: View {
    let current: Double
    let duration: Double
    let showThumb: Bool
    let onScrub: (Double) -> Void
    let onEnd: (Double) -> Void

    var body: some View {
        let length = max(duration, 0.1)
        let f = min(max(current / length, 0), 1)
        GeometryReader { geo in
            let w = geo.size.width
            ZStack(alignment: .leading) {
                Capsule().fill(.white.opacity(0.25)).frame(height: showThumb ? 5 : 3)
                Capsule().fill(.white).frame(width: w * f, height: showThumb ? 5 : 3)
                if showThumb {
                    Circle().fill(.white).frame(width: 14, height: 14).offset(x: w * f - 7)
                }
            }
            .frame(maxHeight: .infinity)
            .contentShape(Rectangle())
            .gesture(
                DragGesture(minimumDistance: 0)
                    .onChanged { v in onScrub(min(max(v.location.x / w, 0), 1) * length) }
                    .onEnded { v in onEnd(min(max(v.location.x / w, 0), 1) * length) }
            )
        }
        .frame(height: 24)
        .accessibilityElement()
        .accessibilityLabel("Playback position")
        .accessibilityValue("\(PlayerPageTime.format(current)) of \(PlayerPageTime.format(length))")
        .accessibilityAdjustableAction { dir in
            let step = length / 10
            onEnd(min(max(current + (dir == .increment ? step : -step), 0), length))
        }
    }
}

private enum PlayerPageTime {
    static func format(_ s: Double) -> String {
        let total = Int(s.rounded(.down))
        return String(format: "%d:%02d", total / 60, total % 60)
    }
}
