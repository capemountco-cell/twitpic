import SwiftUI

struct SearchView: View {
    @State private var query = ""
    @State private var submitted = ""
    @State private var results: [Video] = []
    @State private var isSearching = false
    @State private var error: String?
    @State private var player: PlayerTarget?
    @AppStorage("recentSearches") private var recentRaw = ""
    @AppStorage(Settings.showSensitiveKey) private var showSensitive = false

    static let suggestions = ["NBA", "cats", "F1", "anime", "music", "football", "gaming", "news"]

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
                        VStack(alignment: .leading, spacing: 8) {
                            Text("\(results.count) popular video\(results.count == 1 ? "" : "s") for “\(submitted)”")
                                .font(.system(size: 14))
                                .foregroundStyle(.secondary)
                            VideoGrid(videos: results) { player = PlayerTarget(videos: results, index: $0) }
                        }
                    }
                }
                .padding(16)
            }
            .navigationTitle("Search")
            .searchable(text: $query, prompt: "Search videos on X")
            .onSubmit(of: .search) { run(query) }
            .onChange(of: query) { _, q in
                if q.isEmpty { submitted = ""; results = []; error = nil }
            }
            .environment(\.previewsPaused, player != nil)
            .fullScreenCover(item: $player) { PlayerScreen(videos: $0.videos, startIndex: $0.index) }
        }
    }

    private var idle: some View {
        VStack(alignment: .leading, spacing: 20) {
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
            VStack(alignment: .leading, spacing: 10) {
                Text("Popular topics").font(.system(size: 17, weight: .heavy))
                FlowLayout(spacing: 8) {
                    ForEach(Self.suggestions, id: \.self) { term in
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
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func run(_ raw: String) {
        let q = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !q.isEmpty else { return }
        submitted = q
        remember(q)
        isSearching = true
        error = nil
        Task {
            do {
                let found = try await APIClient.shared.search(q, safe: !showSensitive)
                if submitted == q { results = found }
            } catch {
                if submitted == q { self.error = error.localizedDescription; results = [] }
            }
            if submitted == q { isSearching = false }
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
