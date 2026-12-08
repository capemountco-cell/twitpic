import AVFoundation
import SwiftData
import SwiftUI

@main
struct TwitpicApp: App {
    init() {
        // Play sound even with the ring/silent switch off, like other video apps.
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .moviePlayback)
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .tint(Theme.accent)
        }
        .modelContainer(for: [SavedVideo.self, WatchedVideo.self, VotedVideo.self])
    }
}

struct RootView: View {
    enum Tab: Hashable { case ranking, live, search, library }
    @State private var tab: Tab = .ranking

    var body: some View {
        TabView(selection: $tab) {
            RankingView()
                .tabItem { Label("Ranking", systemImage: "flame") }
                .tag(Tab.ranking)
            LiveFeedView(isActive: tab == .live)
                .tabItem { Label("Live", systemImage: "play.tv") }
                .tag(Tab.live)
            SearchView()
                .tabItem { Label("Search", systemImage: "magnifyingglass") }
                .tag(Tab.search)
            LibraryView()
                .tabItem { Label("Library", systemImage: "bookmark") }
                .tag(Tab.library)
        }
    }
}
