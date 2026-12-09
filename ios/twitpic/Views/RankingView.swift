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
    /// True while this tab is hidden behind another one.
    @Environment(\.previewsPaused) private var tabHidden
    @Environment(\.bottomBarHeight) private var barHeight
    @State private var showSettings = false
    @AppStorage(Settings.sensitiveKey) private var sensitiveLevel = ContentLevel.hide.rawValue
    @AppStorage(Settings.adultKey) private var adultLevel = ContentLevel.hide.rawValue
    @AppStorage(Settings.peopleKey) private var peopleLevel = PeopleFilter.all.rawValue
    @AppStorage(Settings.tallOnlyKey) private var tallOnly = false
    private var filter: ContentFilter { Settings.contentFilter(sensitive: sensitiveLevel, adult: adultLevel, people: peopleLevel) }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    header
                    content.padding(16)
                }
            }
            .contentMargins(.bottom, barHeight)
            .refreshable { await model.load(filter: filter, force: true) }
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    HStack(spacing: 4) {
                        Button { showSettings = true } label: { Image(systemName: "gearshape") }
                            .accessibilityLabel("Settings")
                        PaidRefreshButton(range: model.range, refreshedAt: model.refreshedAt, iconOnly: true) {
                            await model.load(filter: filter, force: true)
                        }
                    }
                }
                ToolbarItem(placement: .principal) { BrandMark() }
                ToolbarItem(placement: .topBarTrailing) { CoinBadge() }
            }
            .navigationBarTitleDisplayMode(.inline)
            .roomyHeader()
            .sheet(isPresented: $showSettings) { SettingsView() }
            .environment(\.previewsPaused, tabHidden || player != nil)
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

    /// The time range and the sort menu on one line (the paid refresh lives in the toolbar).
    private var header: some View {
        HStack(spacing: 12) {
            Picker("Time range", selection: $model.range) {
                ForEach(TimeRange.allCases) { Text($0.label).tag($0) }
            }
            .pickerStyle(.segmented)
            .controlSize(.large)
            Menu {
                Picker("Sort by", selection: $model.sort) {
                    ForEach(SortOrder.menuCases) { Text($0.label).tag($0) }
                }
                Toggle(isOn: $tallOnly) { Label("Tall videos only", systemImage: "rectangle.portrait") }
            } label: {
                HStack(spacing: 6) {
                    Image(systemName: tallOnly ? "rectangle.portrait.fill" : "line.3.horizontal.decrease")
                    Text(model.sort.label)
                    Image(systemName: "chevron.down").font(.system(size: 12, weight: .bold))
                }
                .font(.system(size: 15, weight: .bold))
                .foregroundStyle(.primary)
                .frame(minHeight: 44)
                .contentShape(Rectangle())
            }
            .fixedSize()
            .accessibilityLabel("Sort by \(model.sort.label)\(tallOnly ? ", tall videos only" : "")")
        }
        .padding(.horizontal, 16)
        .padding(.top, 8)
    }

    /// The ranking as shown: with "Tall videos only" on, just the portrait videos.
    private var shown: [Video] {
        tallOnly ? model.videos.filter { $0.video.aspectRatio < 0.9 } : model.videos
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
            let list = shown
            if list.isEmpty {
                StatusView(
                    title: "No tall videos here yet",
                    message: "None of the videos loaded so far are vertical. Try another time range, or turn off Tall videos only.",
                    systemImage: "rectangle.portrait",
                    actionTitle: "Show all videos"
                ) { tallOnly = false }
            }
            VideoGrid(videos: list, showRank: model.sort.showsRank) { index in
                player = PlayerTarget(videos: list, index: index)
            }
            if model.nextOffset != nil {
                ProgressView()
                    .frame(maxWidth: .infinity, minHeight: 60)
                    .task { await model.loadMore(filter: filter) }
            }
        }
    }
}

/// The "xvideo" wordmark, centered in the top bar.
struct BrandMark: View {
    var dark = false

    var body: some View {
        (Text("x").foregroundStyle(dark ? Color.white : Color.primary) + Text("video").foregroundStyle(Theme.accent))
            .font(.system(size: 22, weight: .heavy))
            .accessibilityLabel("xvideo")
            .accessibilityAddTraits(.isHeader)
    }
}
