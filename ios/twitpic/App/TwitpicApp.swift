import AVFoundation
import SwiftData
import SwiftUI

@main
struct TwitpicApp: App {
    init() {
        // Silent grid previews must not stop the user's music; switch to .playback only for sound.
        AudioSession.usePreviews()
        Settings.migrateContentSettings()
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .tint(Theme.accent)
                .preferredColorScheme(.dark)
        }
        .modelContainer(for: [SavedVideo.self, WatchedVideo.self, VotedVideo.self])
    }
}

struct RootView: View {
    enum Tab: Hashable { case ranking, live, like }
    @State private var tab: Tab = .ranking
    @State private var coins = CoinStore.shared
    @State private var notice = TopNotice.shared
    @State private var query = ""
    @State private var request: SearchRequest?
    @State private var searching = false
    @State private var suggestions: [String] = []
    /// Height of the search field and tabs, so scrolling screens can end above them.
    @State private var barHeight: CGFloat = 140
    /// For you shows only the video until a tap brings the logo, buttons, caption and bars back.
    @State private var feedChrome = false
    private var immersive: Bool { tab == .live && !searching && !feedChrome }
    @FocusState private var fieldFocused: Bool
    @AppStorage(Settings.ageGateKey) private var ageGateAnswered = false
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        ZStack {
            page(RankingView(), shown: tab == .ranking && !searching)
            page(LiveFeedView(isActive: tab == .live && !searching, chrome: $feedChrome), shown: tab == .live && !searching)
            page(LibraryView(), shown: tab == .like && !searching)
            page(SearchView(query: $query, request: request), shown: searching)
        }
        .environment(\.bottomBarHeight, barHeight)
        // An overlay, not a safe-area inset: the inset did not reach the scroll views inside each
        // NavigationStack, so their last row stayed hidden behind the bar. They add barHeight themselves.
        .overlay(alignment: .bottom) {
            bottomBar
                .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { barHeight = $0 }
                .opacity(immersive ? 0 : 1)
                .allowsHitTesting(!immersive)
                .accessibilityHidden(immersive)
        }
        .statusBarHidden(immersive)
        .animation(.easeInOut(duration: 0.2), value: immersive)
        .overlay(alignment: .top) { TopNoticeView(notice: notice) }
        // A video that can't be shown never dead-ends: back to the Top feed, with the notice.
        .onChange(of: notice.serial) { _, _ in
            if notice.text == TopNotice.unavailable {
                if searching { endSearch() }
                tab = .ranking
            }
        }
        .sheet(isPresented: $coins.showSheet) { CoinsSheet() }
        .fullScreenCover(isPresented: Binding(get: { !ageGateAnswered }, set: { _ in })) {
            AgeGateView { adult in Settings.answerAgeGate(adult: adult) }
        }
        .task { await coins.load() }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { Task { await coins.load() } }
            if phase == .background { Taste.flush() }
        }
        // Autocomplete, a beat after typing stops.
        .task(id: fieldFocused ? query : "") {
            let q = query.trimmingCharacters(in: .whitespacesAndNewlines)
            guard fieldFocused, !q.isEmpty else { suggestions = []; return }
            try? await Task.sleep(for: .milliseconds(150))
            guard !Task.isCancelled else { return }
            if let s = try? await APIClient.shared.suggestions(for: q), !Task.isCancelled {
                withAnimation(.easeOut(duration: 0.15)) { suggestions = s }
            }
        }
        .onChange(of: fieldFocused) { _, focused in
            if focused { withAnimation(.easeOut(duration: 0.2)) { searching = true } }
        }
    }

    /// Keeps every tab alive (scroll position, loaded videos) and shows one at a time.
    private func page<V: View>(_ view: V, shown: Bool) -> some View {
        view
            .opacity(shown ? 1 : 0)
            .allowsHitTesting(shown)
            .accessibilityHidden(!shown)
            .environment(\.previewsPaused, !shown)
    }

    /// The search field sits on top; the three tabs, icons only, sit under it.
    private var bottomBar: some View {
        VStack(spacing: 10) {
            if fieldFocused, !suggestions.isEmpty, !query.trimmingCharacters(in: .whitespaces).isEmpty {
                SuggestionList(items: suggestions, typed: query) { s in
                    query = s
                    submit()
                } onFill: { s in
                    query = s + " "
                }
                .transition(.opacity)
            }
            HStack(spacing: 10) {
                HStack(spacing: 12) {
                    Image(systemName: "magnifyingglass")
                        .font(.system(size: 17, weight: .semibold))
                        .foregroundStyle(.primary)
                        .accessibilityHidden(true)
                    TextField("Search videos", text: $query)
                        .font(.system(size: 17))
                        .submitLabel(.search)
                        .autocorrectionDisabled()
                        .focused($fieldFocused)
                        .onSubmit(submit)
                    if !query.isEmpty {
                        Button { query = "" } label: {
                            Image(systemName: "xmark.circle.fill")
                                .foregroundStyle(.secondary)
                                .frame(width: 32, height: 44)
                        }
                        .accessibilityLabel("Clear search")
                    }
                }
                .padding(.horizontal, 18)
                .frame(height: 50)
                .background(onFeed ? AnyShapeStyle(.ultraThinMaterial) : AnyShapeStyle(Color(.secondarySystemBackground)), in: Capsule())
                .overlay(Capsule().strokeBorder(fieldFocused ? Theme.accent : onFeed ? Color.white.opacity(0.2) : Color(.separator)))
                .contentShape(Capsule())
                .onTapGesture { fieldFocused = true }

                if searching {
                    Button(action: endSearch) {
                        Image(systemName: "xmark")
                            .font(.system(size: 17, weight: .semibold))
                            .foregroundStyle(.primary)
                            .frame(width: 50, height: 50)
                            .background(Color(.secondarySystemBackground), in: Circle())
                            .overlay(Circle().strokeBorder(Color(.separator)))
                    }
                    .accessibilityLabel("Close search")
                    .transition(.move(edge: .trailing).combined(with: .opacity))
                }
            }
            if !searching {
                HStack(spacing: 8) {
                    tabButton(.ranking, icon: .flame, label: "Top")
                    tabButton(.live, icon: .sparkles, label: "For you")
                    tabButton(.like, icon: .heart, label: "Like")
                }
                .transition(.opacity)
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, 12)
        // Tucks the tab row a little into the home-indicator area so it sits closer to the edge.
        .padding(.bottom, searching ? 8 : -6)
        // Over For you the bar has no panel or edge: a shadow fades up from the bottom so the video
        // runs behind it, and the field is frosted glass. Elsewhere it stays the usual bar.
        .background {
            if onFeed {
                LinearGradient(
                    stops: [.init(color: .black.opacity(0), location: 0),
                            .init(color: .black.opacity(0.55), location: 0.45),
                            .init(color: .black.opacity(0.85), location: 1)],
                    startPoint: .top, endPoint: .bottom
                )
                .padding(.top, -40)
                .ignoresSafeArea(edges: .bottom)
                .allowsHitTesting(false)
            } else {
                Rectangle().fill(.bar).ignoresSafeArea(edges: .bottom)
            }
        }
        .overlay(alignment: .top) { if !onFeed { Divider() } }
        .environment(\.colorScheme, onFeed ? .dark : colorScheme)
    }

    private var onFeed: Bool { tab == .live && !searching }

    private func tabButton(_ t: Tab, icon: TabIcon.Kind, label: String) -> some View {
        let on = tab == t
        return Button {
            tab = t
        } label: {
            TabIcon(kind: icon, filled: on)
                .foregroundStyle(on ? Theme.accent : Color.secondary)
                .frame(maxWidth: .infinity, minHeight: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    private func submit() {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !q.isEmpty else { return }
        request = SearchRequest(text: q)
        fieldFocused = false
        suggestions = []
    }

    private func endSearch() {
        fieldFocused = false
        query = ""
        request = nil
        withAnimation(.easeOut(duration: 0.2)) { searching = false }
    }
}
