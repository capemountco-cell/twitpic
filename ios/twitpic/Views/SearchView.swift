import SwiftUI

/// A search typed in the bottom bar. A new id runs it again, even for the same words.
struct SearchRequest: Equatable {
    let id = UUID()
    let text: String
}

/// How search results are ordered. They arrive most relevant first; the others re-sort on the device
/// (free, no new search).
enum SearchSort: String, CaseIterable, Identifiable {
    case relevant, likes, views, newest
    var id: String { rawValue }
    var label: String {
        switch self {
        case .relevant: "Relevant"
        case .likes: "Most liked"
        case .views: "Most viewed"
        case .newest: "Newest"
        }
    }
    var heading: String { self == .relevant ? "Most relevant" : label }

    func sorted(_ videos: [Video]) -> [Video] {
        switch self {
        case .relevant: videos
        case .likes: videos.sorted { $0.stats.likes > $1.stats.likes }
        case .views: videos.sorted { $0.stats.views > $1.stats.views }
        case .newest: videos.sorted { $0.createdAt > $1.createdAt }
        }
    }
}

/// Search results and suggestions. The search field itself lives in the bottom bar (RootView).
struct SearchView: View {
    @Binding var query: String
    let request: SearchRequest?
    @State private var submitted = ""
    @State private var results: [Video] = []
    @State private var sort: SearchSort = .relevant
    private var shown: [Video] { sort.sorted(results) }
    @State private var isSearching = false
    @State private var error: String?
    @State private var player: PlayerTarget?
    /// True while this tab is hidden behind another one.
    @Environment(\.previewsPaused) private var tabHidden
    @Environment(\.bottomBarHeight) private var barHeight
    /// Results already paid for this session, so going back to a search doesn't cost again.
    @State private var cache: [String: [Video]] = [:]
    private let coins = CoinStore.shared
    @AppStorage("recentSearches") private var recentRaw = ""
    @AppStorage(Settings.sensitiveKey) private var sensitiveLevel = ContentLevel.hide.rawValue
    @AppStorage(Settings.adultKey) private var adultLevel = ContentLevel.hide.rawValue
    private var filter: ContentFilter { Settings.contentFilter(sensitive: sensitiveLevel, adult: adultLevel) }

    /// What's trending on X right now; nil until loaded. The server pulls it hourly, so it costs no search.
    @State private var trends: [String]?

    private var recent: [String] { recentRaw.split(separator: "\n").map(String.init) }

    var body: some View {
        NavigationStack {
            ScrollView {
                Group {
                    if submitted.isEmpty {
                        idle
                    } else if isSearching {
                        SkeletonGrid(count: 8)
                    } else if let error {
                        StatusView(title: "Search didn't work", message: error, actionTitle: "Try again") { run(submitted) }
                    } else if results.isEmpty {
                        StatusView(title: "No videos for “\(submitted)”", message: "Try a different word or a broader topic.", systemImage: "magnifyingglass")
                    } else {
                        VStack(alignment: .leading, spacing: 12) {
                            resultsHeader
                            sortChips
                            VideoGrid(videos: shown) { player = PlayerTarget(videos: shown, index: $0) }
                        }
                    }
                }
                .padding(16)
            }
            .contentMargins(.bottom, barHeight)
            .toolbar {
                ToolbarItem(placement: .principal) { BrandMark() }
                ToolbarItem(placement: .topBarTrailing) { CoinBadge() }
            }
            .navigationBarTitleDisplayMode(.inline)
            .scrollDismissesKeyboard(.immediately)
            .onChange(of: request) { _, r in if let r { run(r.text) } }
            .onChange(of: query) { _, q in
                if q.isEmpty { submitted = ""; results = []; error = nil }
            }
            .environment(\.previewsPaused, tabHidden || player != nil)
            .fullScreenCover(item: $player) { PlayerScreen(videos: $0.videos, startIndex: $0.index) }
        }
    }

    /// The search's words as the heading, its count under them, and a button that clears it.
    private var resultsHeader: some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(submitted)
                    .font(.system(size: 24, weight: .heavy))
                    .lineLimit(1)
                    .truncationMode(.tail)
                    .accessibilityAddTraits(.isHeader)
                Text("\(results.count) video\(results.count == 1 ? "" : "s") · \(sort.heading)")
                    .font(.system(size: 14))
                    .foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Button { query = "" } label: {
                Image(systemName: "xmark")
                    .font(.system(size: 15, weight: .bold))
                    .frame(width: 44, height: 44)
                    .background(Color(.secondarySystemBackground), in: Circle())
            }
            .foregroundStyle(.primary)
            .accessibilityLabel("Clear search")
        }
    }

    /// Relevant (the default) / Most liked / Most viewed / Newest.
    private var sortChips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(SearchSort.allCases) { s in
                    let on = sort == s
                    Button { sort = s } label: {
                        Text(s.label)
                            .font(.system(size: 14, weight: .semibold))
                            .padding(.horizontal, 16)
                            .frame(minHeight: 36)
                            .foregroundStyle(on ? Color(.systemBackground) : .primary)
                            .background(on ? Color.primary : .clear, in: Capsule())
                            .overlay(Capsule().strokeBorder(on ? Color.primary : Color(.separator)))
                            .contentShape(Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
        }
        .accessibilityLabel("Sort results")
    }

        private var allowance: some View {
        HStack(alignment: .top, spacing: 10) {
            CoinIcon(size: 18)
            Group {
                if let free = coins.freeSearchesLeft, free > 0 {
                    Text("**\(free) free search\(free == 1 ? "" : "es") left today** for everyone on xvideo. After that, each search costs \(coins.costs.search) coin.")
                } else if coins.freeSearchesLeft != nil {
                    Text("Today's free searches are used up. Each search costs **\(coins.costs.search) coin**. You have \(coins.balance).")
                } else {
                    Text("Searches are free until today's shared allowance runs out, then \(coins.costs.search) coin each.")
                }
            }
            .font(.system(size: 14))
            .foregroundStyle(.secondary)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(12)
        .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    private var idle: some View {
        VStack(alignment: .leading, spacing: 20) {
            allowance
            if !recent.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        Text("Recent").font(.system(size: 17, weight: .heavy))
                        Spacer()
                        Button("Clear") { recentRaw = "" }.font(.system(size: 15, weight: .semibold)).frame(minHeight: 44)
                    }
                    ForEach(recent, id: \.self) { term in
                        Button { query = term; run(term) } label: {
                            Label(term, systemImage: "clock.arrow.circlepath")
                                .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                        }
                        .foregroundStyle(.primary)
                    }
                }
            }
            if trends == nil || trends?.isEmpty == false {
            VStack(alignment: .leading, spacing: 10) {
                Text("Trending now").font(.system(size: 17, weight: .heavy))
                FlowLayout(spacing: 8) {
                    if trends == nil {
                        ForEach([72, 96, 64, 110, 84, 70], id: \.self) { w in
                            Capsule().fill(Color(.secondarySystemBackground)).frame(width: CGFloat(w), height: 44)
                        }
                        .accessibilityHidden(true)
                    }
                    ForEach(trends ?? [], id: \.self) { term in
                        Button { query = term; run(term) } label: {
                            Text(term)
                                .font(.system(size: 15, weight: .semibold))
                                .padding(.horizontal, 16)
                                .frame(minHeight: 44)
                                .overlay(Capsule().strokeBorder(Color(.separator)))
                                .contentShape(Capsule())
                        }
                        .foregroundStyle(.primary)
                    }
                }
            }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .task {
            // Loaded once per launch (the server's list changes hourly at most); retried if it came back empty.
            guard trends?.isEmpty ?? true else { return }
            trends = (try? await APIClient.shared.topics()) ?? []
        }
    }

    private func run(_ raw: String) {
        let q = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !q.isEmpty else { return }
        let key = q.lowercased() + "|\(filter.rawValue)"
        Taste.track(.search, q: q)
        sort = .relevant
        if let hit = cache[key] {
            submitted = q
            remember(q)
            results = hit
            error = nil
            return
        }
        guard coins.canSearch else {
            coins.open("Today's free searches are used up. Each search costs \(coins.costs.search) coin.")
            return
        }
        submitted = q
        remember(q)
        isSearching = true
        error = nil
        Task {
            do {
                let found = try await APIClient.shared.search(q, filter: filter)
                coins.apply(found)
                cache[key] = found.videos
                if submitted == q { results = found.videos }
            } catch APIError.notEnoughCoins(let balance, let cost) {
                coins.set(balance: balance)
                if submitted == q { submitted = ""; results = [] }
                coins.open("Today's free searches are used up. Each search costs \(cost) coin.")
            } catch {
                if submitted == q { self.error = error.localizedDescription; results = [] }
            }
            if submitted == q || submitted.isEmpty { isSearching = false }
        }
    }

    private func remember(_ q: String) {
        recentRaw = ([q] + recent.filter { $0.caseInsensitiveCompare(q) != .orderedSame }).prefix(8).joined(separator: "\n")
    }
}

/// Wraps chips onto multiple lines.
struct FlowLayout: Layout {
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let rows = arrange(width: proposal.width ?? .infinity, subviews: subviews)
        let height = rows.last.map { $0.y + $0.height } ?? 0
        return CGSize(width: proposal.width ?? rows.map(\.width).max() ?? 0, height: height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let rows = arrange(width: bounds.width, subviews: subviews)
        for row in rows {
            var x = bounds.minX
            for i in row.indices {
                let size = subviews[i].sizeThatFits(.unspecified)
                subviews[i].place(at: CGPoint(x: x, y: bounds.minY + row.y), proposal: ProposedViewSize(size))
                x += size.width + spacing
            }
        }
    }

    private struct Row { var indices: [Int] = []; var y: CGFloat = 0; var width: CGFloat = 0; var height: CGFloat = 0 }

    private func arrange(width: CGFloat, subviews: Subviews) -> [Row] {
        var rows: [Row] = [Row()]
        for (i, sub) in subviews.enumerated() {
            let size = sub.sizeThatFits(.unspecified)
            if !rows[rows.count - 1].indices.isEmpty, rows[rows.count - 1].width + spacing + size.width > width {
                let last = rows[rows.count - 1]
                rows.append(Row(y: last.y + last.height + spacing))
            }
            var row = rows[rows.count - 1]
            row.width += (row.indices.isEmpty ? 0 : spacing) + size.width
            row.height = max(row.height, size.height)
            row.indices.append(i)
            rows[rows.count - 1] = row
        }
        return rows
    }
}
