import AVFoundation
import SwiftData
import SwiftUI

@main
struct TwitpicApp: App {
    init() {
        // Silent grid previews must not stop the user's music; switch to .playback only for sound.
        AudioSession.usePreviews()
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
    @State private var coins = CoinStore.shared
    @Environment(\.scenePhase) private var scenePhase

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
        .sheet(isPresented: $coins.showSheet) { CoinsSheet() }
        .task { await coins.load() }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { Task { await coins.load() } }
        }
    }
}
