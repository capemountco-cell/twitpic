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

/// Full-screen player for a list (ranking, search, library): swipe sideways between videos.
struct PlayerScreen: View {
    let videos: [Video]
    @State private var index: Int
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var context

    init(videos: [Video], startIndex: Int) {
        self.videos = videos
        _index = State(initialValue: startIndex)
    }

    var body: some View {
        ZStack(alignment: .topTrailing) {
            Color.black.ignoresSafeArea()
            TabView(selection: $index) {
                ForEach(Array(videos.enumerated()), id: \.element.id) { i, video in
                    PlayerPage(video: video, isActive: i == index)
                        .tag(i)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .never))
            .ignoresSafeArea(edges: .bottom)

            Button { dismiss() } label: {
                Image(systemName: "xmark")
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(.white)
                    .frame(width: 44, height: 44)
                    .background(.white.opacity(0.15), in: Circle())
            }
            .padding(.trailing, 12)
            .padding(.top, 4)
            .accessibilityLabel("Close")
        }
        .preferredColorScheme(.dark)
        .onChange(of: index, initial: true) { _, i in
            if videos.indices.contains(i) {
                Library.recordWatch(videos[i], in: context)
                APIClient.shared.recordView(videos[i].id)
            }
        }
    }
}

private struct PlayerPage: View {
    let video: Video
    let isActive: Bool
    @State private var player: AVPlayer?
    /// Off until the viewer taps for sound; the choice carries over to the next videos.
    @AppStorage(Settings.soundOnOpenKey) private var soundOn = false

    var body: some View {
        VStack(spacing: 0) {
            ZStack {
                Color.black
                if let player {
                    VideoPlayer(player: player)
                    VStack {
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
                        .padding(12)
                        if !soundOn {
                            TapForSoundButton { soundOn = true }
                        }
                        Spacer()
                    }
                } else {
                    AsyncImage(url: video.video.poster) { $0.resizable().scaledToFit() } placeholder: { ProgressView().tint(.white) }
                }
            }
            .frame(maxHeight: .infinity)

            VStack(alignment: .leading, spacing: 12) {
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
            .padding(16)
            .padding(.bottom, 8)
            .background(Color(white: 0.08))
        }
        .onChange(of: isActive, initial: true) { _, active in
            if active {
                if player == nil {
                    let p = AVPlayer(url: video.video.url)
                    // "Sound on when opening a video" (default off); "Tap for sound" turns it on.
                    p.isMuted = !soundOn
                    player = p
                }
                AudioSession.useSound()
                player?.play()
            } else {
                player?.pause()
                player = nil
            }
        }
        .onChange(of: soundOn) { _, on in
            guard isActive else { return }
            if on { AudioSession.useSound() }
            player?.isMuted = !on
        }
        .onDisappear { player?.pause() }
    }
}
