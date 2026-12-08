import SwiftUI

@MainActor
@Observable
final class RankingModel {
    var range: TimeRange = .day
    var sort: SortOrder = .trending
    private(set) var videos: [Video] = []
    private(set) var refreshedAt: Date?
    private(set) var sourceOffline = false
    private(set) var error: String?
    private(set) var isLoading = false
    private(set) var isLoadingMore = false
    private(set) var nextOffset: Int?
    private var loadedKey = ""

    let api: APIClient
    init(api: APIClient = .shared) { self.api = api }

    var key: String { "\(range.rawValue)|\(sort.rawValue)" }

    func load(filter: ContentFilter, force: Bool = false) async {
        let key = self.key + "|\(filter.rawValue)"
        if !force, key == loadedKey, !videos.isEmpty { return }
        if key != loadedKey { videos = []; nextOffset = nil }
        isLoading = videos.isEmpty
        defer { isLoading = false }
        do {
            let page = try await api.feed(range: range, sort: sort, offset: 0, limit: 30, filter: filter)
            guard key == self.key + "|\(filter.rawValue)" else { return } // the user switched tabs meanwhile
            videos = page.videos
            nextOffset = page.nextOffset
            refreshedAt = page.refreshedAt
            sourceOffline = page.error != nil
            error = nil
            loadedKey = key
        } catch is CancellationError {
        } catch let e as URLError where e.code == .cancelled {
        } catch {
            if videos.isEmpty { self.error = error.localizedDescription }
        }
    }

    func loadMore(filter: ContentFilter) async {
        guard let offset = nextOffset, !isLoadingMore else { return }
        isLoadingMore = true
        defer { isLoadingMore = false }
        if let page = try? await api.feed(range: range, sort: sort, offset: offset, limit: 30, filter: filter) {
            videos = FeedMerge.merge(videos, page.videos).list
            nextOffset = page.nextOffset
        }
    }
}

struct PlayerTarget: Identifiable {
    let videos: [Video]
    let index: Int
    var id: String { videos[index].id }
}

struct RankingView: View {
    @State private var model = RankingModel()
    @State private var player: PlayerTarget?
    @State private var showSettings = false
    @AppStorage(Settings.showSensitiveKey) private var showSensitive = false
    @AppStorage(Settings.sensitiveOnlyKey) private var sensitiveOnly = false
    private var filter: ContentFilter { Settings.contentFilter(showSensitive: showSensitive, sensitiveOnly: sensitiveOnly) }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    header
                    VStack(alignment: .leading, spacing: 4) {
                        ChipPicker(options: TimeRange.allCases, selection: $model.range, label: \.label)
                        ChipPicker(options: SortOrder.allCases, selection: $model.sort, label: \.label, filled: false)
                    }
                    .padding(.vertical, 8)
                    Divider()
                    content.padding(16)
                }
            }
            .refreshable { await model.load(filter: filter, force: true) }
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { BrandMark() }
                ToolbarItem(placement: .topBarTrailing) {
                    HStack(spacing: 4) {
                        CoinBadge()
                        Button { showSettings = true } label: { Image(systemName: "gearshape") }
                            .accessibilityLabel("Settings")
                    }
                }
            }
            .navigationBarTitleDisplayMode(.inline)
            .sheet(isPresented: $showSettings) { SettingsView() }
            .environment(\.previewsPaused, player != nil)
            .fullScreenCover(item: $player) { target in
                PlayerScreen(videos: target.videos, startIndex: target.index)
            }
            .task(id: model.key + filter.rawValue) {
                await model.load(filter: filter)
            }
            .task {
                // Rankings refresh daily on the server (or when someone pays); pick that up while the screen is up.
                while !Task.isCancelled {
                    try? await Task.sleep(for: .seconds(120))
                    if Task.isCancelled { break }
                    await model.load(filter: filter, force: true)
                }
            }
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Trending videos")
                .font(.system(size: 28, weight: .heavy))
            HStack(spacing: 6) {
                LiveDot()
                Text(updatedText)
                    .font(.system(size: 14))
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
                Spacer(minLength: 8)
                PaidRefreshButton(range: model.range, refreshedAt: model.refreshedAt) {
                    await model.load(filter: filter, force: true)
                }
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, 8)
    }

    private var updatedText: String {
        guard let d = model.refreshedAt else { return "Updates daily from X" }
        let ago = Format.timeAgo(d)
        return ago == "now" ? "Updated just now" : "Updated \(ago) ago"
    }

    @ViewBuilder private var content: some View {
        if model.isLoading {
            SkeletonGrid()
        } else if let error = model.error {
            StatusView(title: "Couldn't load the ranking", message: error, actionTitle: "Try again") {
                Task { await model.load(filter: filter, force: true) }
            }
        } else if model.videos.isEmpty {
            StatusView(
                title: model.sourceOffline ? "The live source is offline" : "No videos yet",
                message: model.sourceOffline
                    ? "xvideo couldn't reach X just now. The ranking fills in automatically as soon as it's back."
                    : "Nothing has crossed the like threshold in this window yet. Try a longer range.",
                systemImage: model.sourceOffline ? "antenna.radiowaves.left.and.right.slash" : "film.stack",
                actionTitle: "Check again"
            ) {
                Task { await model.load(filter: filter, force: true) }
            }
        } else {
            VideoGrid(videos: model.videos, showRank: model.sort.showsRank) { index in
                player = PlayerTarget(videos: model.videos, index: index)
            }
            if model.nextOffset != nil {
                ProgressView()
                    .frame(maxWidth: .infinity, minHeight: 60)
                    .task { await model.loadMore(filter: filter) }
            }
        }
    }
}

struct BrandMark: View {
    var body: some View {
        HStack(spacing: 6) {
            Image(systemName: "play.fill")
                .font(.system(size: 12, weight: .bold))
                .foregroundStyle(.white)
                .frame(width: 26, height: 26)
                .background(Theme.accent, in: RoundedRectangle(cornerRadius: 7, style: .continuous))
            (Text("x").foregroundStyle(.primary) + Text("video").foregroundStyle(Theme.accent))
                .font(.system(size: 20, weight: .heavy))
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("xvideo")
    }
}
