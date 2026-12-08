import AVFoundation
import SwiftData
import SwiftUI

@MainActor
@Observable
final class LiveFeedModel {
    private(set) var videos: [Video] = []
    private(set) var newCount = 0
    private(set) var isLoading = false
    private(set) var sourceOffline = false
    private(set) var refreshedAt: Date?
    private(set) var error: String?
    let api: APIClient

    init(api: APIClient = .shared) { self.api = api }

    /// Live window first; tops up from the 24-hour ranking when the live window is thin.
    func refresh(filter: ContentFilter) async {
        isLoading = videos.isEmpty
        defer { isLoading = false }
        do {
            let live = try await api.feed(range: .live, sort: .trending, limit: 60, filter: filter)
            var incoming = live.videos
            if incoming.count < 5 {
                incoming += (try? await api.feed(range: .day, sort: .trending, limit: 60, filter: filter).videos) ?? []
            }
            sourceOffline = live.error != nil
            refreshedAt = live.refreshedAt
            let merged = FeedMerge.merge(videos, incoming)
            if !videos.isEmpty { newCount += merged.added }
            videos = merged.list
            error = nil
        } catch is CancellationError {
        } catch {
            if videos.isEmpty { self.error = error.localizedDescription }
        }
    }

    func clearNew() { newCount = 0 }
}

struct LiveFeedView: View {
    let isActive: Bool
    @State private var model = LiveFeedModel()
    @State private var current: String?
    /// The "Sound on when opening a video" setting: off until the viewer taps for sound, which is remembered.
    @AppStorage(Settings.soundOnOpenKey) private var soundOn = false
    private var muted: Binding<Bool> { Binding(get: { !soundOn }, set: { soundOn = !$0 }) }
    @AppStorage(Settings.showSensitiveKey) private var showSensitive = false
    @AppStorage(Settings.sensitiveOnlyKey) private var sensitiveOnly = false
    private var filter: ContentFilter { Settings.contentFilter(showSensitive: showSensitive, sensitiveOnly: sensitiveOnly) }
    @Environment(\.modelContext) private var context

    var body: some View {
        ZStack(alignment: .top) {
            Color.black.ignoresSafeArea()
            if model.isLoading {
                ProgressView().tint(.white).controlSize(.large).frame(maxHeight: .infinity)
            } else if let error = model.error {
                StatusView(title: "Couldn't load the feed", message: error, actionTitle: "Try again") {
                    Task { await model.refresh(filter: filter) }
                }
                .foregroundStyle(.white)
            } else if model.videos.isEmpty {
                StatusView(
                    title: model.sourceOffline ? "The live source is offline" : "Nothing live yet",
                    message: model.sourceOffline
                        ? "The feed fills in automatically as soon as X is reachable again."
                        : "New videos appear here as they take off.",
                    systemImage: "play.tv",
                    actionTitle: "Check again"
                ) { Task { await model.refresh(filter: filter) } }
            } else {
                feed
            }
            topBar
        }
        .preferredColorScheme(.dark)
        .toolbarBackground(.black, for: .tabBar)
        .toolbarBackground(.visible, for: .tabBar)
        .task(id: filter.rawValue) {
            await model.refresh(filter: filter)
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(120))
                if Task.isCancelled { break }
                await model.refresh(filter: filter)
            }
        }
        .onChange(of: current) { _, id in
            if let v = model.videos.first(where: { $0.id == id }) {
                Library.recordWatch(v, in: context)
                APIClient.shared.recordView(v.id)
            }
        }
    }

    private var feed: some View {
        ScrollViewReader { proxy in
            ScrollView(.vertical) {
                LazyVStack(spacing: 0) {
                    ForEach(Array(model.videos.enumerated()), id: \.element.id) { i, video in
                        let active = isActive && video.id == (current ?? model.videos.first?.id)
                        let currentIndex = model.videos.firstIndex { $0.id == (current ?? model.videos.first?.id) } ?? 0
                        FeedCell(video: video, isActive: active, isNear: abs(i - currentIndex) <= 1, muted: muted)
                            .containerRelativeFrame([.horizontal, .vertical])
                            .id(video.id)
                    }
                }
                .scrollTargetLayout()
            }
            .scrollTargetBehavior(.paging)
            .scrollPosition(id: $current)
            .scrollIndicators(.hidden)
            .ignoresSafeArea(edges: .top)
            .overlay(alignment: .top) {
                if model.newCount > 0 {
                    Button {
                        let target = model.videos[max(0, model.videos.count - model.newCount)].id
                        withAnimation { proxy.scrollTo(target, anchor: .top) }
                        model.clearNew()
                    } label: {
                        Text("\(model.newCount) new video\(model.newCount == 1 ? "" : "s")")
                            .font(.system(size: 14, weight: .bold))
                            .padding(.horizontal, 16)
                            .frame(minHeight: 44)
                            .background(Theme.accent, in: Capsule())
                            .foregroundStyle(.white)
                    }
                    .padding(.top, 56)
                    .transition(.move(edge: .top).combined(with: .opacity))
                }
            }
        }
    }

    private var topBar: some View {
        HStack {
            HStack(spacing: 6) {
                (Text("x").foregroundStyle(.white) + Text("video").foregroundStyle(Theme.accent))
                    .font(.system(size: 20, weight: .heavy))
                Text("LIVE")
                    .font(.system(size: 11, weight: .bold))
                    .foregroundStyle(.white)
                    .padding(.horizontal, 6).padding(.vertical, 2)
                    .background(Theme.like, in: RoundedRectangle(cornerRadius: 4))
            }
            .shadow(radius: 4)
            Spacer()
            PaidRefreshButton(range: .live, refreshedAt: model.refreshedAt, dark: true) {
                await model.refresh(filter: filter)
            }
            CoinBadge(dark: true)
            Button { soundOn.toggle() } label: {
                Image(systemName: soundOn ? "speaker.wave.2.fill" : "speaker.slash.fill")
                    .font(.system(size: 17))
                    .foregroundStyle(.white)
                    .frame(width: 44, height: 44)
                    .background(.black.opacity(0.35), in: Circle())
            }
            .accessibilityLabel(soundOn ? "Mute" : "Unmute")
        }
        .padding(.horizontal, 16)
    }
}

private struct FeedCell: View {
    let video: Video
    let isActive: Bool
    let isNear: Bool
    @Binding var muted: Bool
    @State private var looper: LoopingPlayer?
    @State private var paused = false

    var body: some View {
        ZStack {
            Color.black
            if let looper {
                PlayerLayerView(player: looper.player)
                    .onTapGesture { togglePause() }
                    .accessibilityAddTraits(.isButton)
                    .accessibilityLabel(paused ? "Play" : "Pause")
            } else {
                AsyncImage(url: video.video.poster) { $0.resizable().scaledToFit() } placeholder: { Color.black }
            }
            if muted && isActive && looper != nil {
                VStack {
                    TapForSoundButton { muted = false }
                        .padding(.top, 72)
                    Spacer()
                }
            }
            if paused && isActive {
                Image(systemName: "play.fill")
                    .font(.system(size: 56))
                    .foregroundStyle(.white.opacity(0.85))
                    .allowsHitTesting(false)
            }
            LinearGradient(colors: [.clear, .black.opacity(0.75)], startPoint: .center, endPoint: .bottom)
                .allowsHitTesting(false)
            overlay
        }
        .onChange(of: isNear, initial: true) { _, near in
            if near, looper == nil { looper = LoopingPlayer(url: video.video.url) }
            if !near { looper?.pause(); looper = nil }
        }
        .onChange(of: isActive, initial: true) { _, active in syncPlayback(active) }
        .onChange(of: looper == nil) { _, _ in syncPlayback(isActive) }
        .onChange(of: muted, initial: true) { _, m in
            if !m, isActive { AudioSession.useSound() }
            looper?.player.isMuted = m
        }
    }

    private func syncPlayback(_ active: Bool) {
        guard let looper else { return }
        looper.player.isMuted = muted
        if active {
            if !muted { AudioSession.useSound() }
            paused = false
            looper.play()
        } else {
            looper.pause()
            looper.restart()
        }
    }

    private func togglePause() {
        guard let looper else { return }
        if paused { looper.play() } else { looper.pause() }
        paused.toggle()
    }

    private var overlay: some View {
        HStack(alignment: .bottom, spacing: 12) {
            VStack(alignment: .leading, spacing: 8) {
                AuthorRow(video: video, dark: true)
                if !video.text.isEmpty {
                    Text(video.text).font(.system(size: 15)).lineLimit(3)
                }
            }
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity, alignment: .leading)
            SideActions(video: video)
        }
        .padding(.horizontal, 16)
        .padding(.bottom, 24)
        .frame(maxHeight: .infinity, alignment: .bottom)
    }
}

private struct SideActions: View {
    let video: Video
    @Environment(\.modelContext) private var context
    @Environment(\.openURL) private var openURL
    @Query private var saved: [SavedVideo]
    @Query private var voted: [VotedVideo]

    init(video: Video) {
        self.video = video
        let id = video.id
        _saved = Query(filter: #Predicate<SavedVideo> { $0.videoID == id })
        _voted = Query(filter: #Predicate<VotedVideo> { $0.videoID == id })
    }

    var body: some View {
        let isSaved = !saved.isEmpty
        let isVoted = !voted.isEmpty
        VStack(spacing: 16) {
            Button {
                Library.toggleVote(video.id, currentlyVoted: isVoted, in: context)
            } label: {
                item("hand.thumbsup.fill", isVoted ? "Voted" : Format.compact(video.stats.likes), tint: isVoted ? VideoTile.voteTeal : .white)
            }
            .accessibilityLabel(isVoted ? "Remove thumbs up" : "Thumbs up")
            Button {
                Library.toggleSave(video, in: context)
                UIImpactFeedbackGenerator(style: .light).impactOccurred()
            } label: {
                item(isSaved ? "bookmark.fill" : "bookmark", isSaved ? "Saved" : "Save", tint: isSaved ? Theme.accent : .white)
            }
            ShareLink(item: video.url) { item("square.and.arrow.up", "Share") }
            Button { openURL(video.url) } label: { item("arrow.up.right.square", "X") }
                .accessibilityLabel("Open on X")
        }
        .buttonStyle(.plain)
    }

    private func item(_ icon: String, _ text: String, tint: Color = .white) -> some View {
        VStack(spacing: 4) {
            Image(systemName: icon)
                .font(.system(size: 22))
                .foregroundStyle(tint)
                .frame(width: 48, height: 48)
                .background(.white.opacity(0.12), in: Circle())
            Text(text).font(.system(size: 12, weight: .semibold)).foregroundStyle(.white)
        }
    }
}
