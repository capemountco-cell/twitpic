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
    @AppStorage("recentSearches") private var recentRaw = ""
    /// The bar's opacity: on a tap it jumps to the top unseen, then fades in there.
    @State private var barOpacity = 1.0
    /// Height of the search field and tabs, so scrolling screens can end above them.
    @State private var barHeight: CGFloat = 140
    /// For you shows only the video until a tap brings the logo, buttons, caption and bars back.
    @State private var feedChrome = false
    @State private var feedLoadingMore = false
    private var immersive: Bool { tab == .live && !searching && !feedChrome }
    @FocusState private var fieldFocused: Bool
    @AppStorage(Settings.ageGateKey) private var ageGateAnswered = false
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        ZStack {
            page(RankingView(), shown: tab == .ranking && !searching)
            page(LiveFeedView(isActive: tab == .live && !searching, chrome: $feedChrome, loadingMore: $feedLoadingMore) { tab = .ranking },
                 shown: tab == .live && !searching)
            page(LibraryView(), shown: tab == .like && !searching)
            page(SearchView(query: $query, request: request) { q in query = q; submit() }, shown: searching)
            if typing {
                // While typing words, the page under the field gives way to the suggestions. With the
                // field still empty it stays in view: Recent and Trending sit right under the field.
                Color(.systemBackground)
                    .padding(.top, 48)
                    .ignoresSafeArea(edges: .bottom)
                    .transition(.opacity)
                    .onTapGesture { fieldFocused = false }
            }
        }
        .environment(\.bottomBarHeight, barHeight)
        // An overlay, not a safe-area inset: the inset did not reach the scroll views inside each
        // NavigationStack, so their last row stayed hidden behind the bar. They add barHeight themselves.
        // Once something is typed the same bar (one field, so the keyboard stays up) rises to just
        // under the header and its suggestions drop down from it; the tabs fade away meanwhile.
        .overlay(alignment: searching ? .top : .bottom) {
            bottomBar
                .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { if !searching { barHeight = $0 } }
                .opacity(immersive ? 0 : barOpacity)
                .allowsHitTesting(!immersive)
                .accessibilityHidden(immersive)
        }
        .statusBarHidden(immersive)
        .animation(.easeInOut(duration: 0.2), value: immersive)
        // Below the tab icons, centred in the gap between them and the home indicator, inset like
        // the search field. A full-height frame that ignores the safe area places it from the
        // screen's edge: given ignoresSafeArea alone, the bar stopped at the home-indicator inset
        // and ran through the tab icons.
        .overlay {
            if onFeed && feedLoadingMore {
                LoadMoreBar()
                    .padding(.horizontal, 16)
                    .padding(.bottom, LoadMoreBar.bottomOffset(homeIndicator: windowBottomInset))
                    .frame(maxHeight: .infinity, alignment: .bottom)
                    .ignoresSafeArea()
                    .allowsHitTesting(false)
                    .transition(.opacity)
            }
        }
        .animation(.easeInOut(duration: 0.25), value: feedLoadingMore)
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
            // One tap puts the bar at the top: it moves there unseen and fades in, never slides.
            // Once in search it stays put, keyboard up or down.
            guard focused, !searching else { return }
            var still = Transaction()
            still.disablesAnimations = true
            withTransaction(still) { barOpacity = 0 }
            DispatchQueue.main.async {
                withAnimation(.easeOut(duration: 0.2)) { barOpacity = 1 }
            }
            // Search replaces the page at once: a cross-fade showed a black frame in between.
            withTransaction(still) { searching = true }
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

    /// Words are being typed: suggestions drop down under the field, over the page.
    private var typing: Bool {
        fieldFocused && !query.trimmingCharacters(in: .whitespaces).isEmpty
    }

    /// Under the field while typing: suggestions for what's typed. Before that the search page
    /// itself shows Recent and Trending under the field, so the list is never shown twice.
    private var listed: [String] { typing ? suggestions : [] }

    /// The search field sits on top; the three tabs, icons only, sit under it. While typing, the
    /// whole bar moves to the top: the full-width field, then the suggestions dropping down.
    private var bottomBar: some View {
        VStack(spacing: 10) {
            HStack(spacing: 10) {
                HStack(spacing: 12) {
                    XIcon("IconSearch", size: 20)
                        .foregroundStyle(.primary)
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
                .overlay(Capsule().strokeBorder(fieldFocused ? Color.primary : onFeed ? Color.white.opacity(0.2) : Color(.separator)))
                .contentShape(Capsule())
                .onTapGesture { fieldFocused = true }
                if searching {
                    // Always a way out of search, keyboard up or down.
                    Button("Cancel") { endSearch() }
                        .font(.system(size: 17, weight: .medium))
                        .foregroundStyle(.primary)
                        .frame(minHeight: 44)
                        .transition(.opacity)
                }
            }
            if typing, !listed.isEmpty {
                // Where Recent was, as the same plain rows: no floating card.
                SuggestionList(
                    items: listed,
                    typed: query,
                    onPick: { s in
                        query = s
                        submit()
                    },
                    onFill: { s in query = s + " " },
                    plain: true
                )
                .padding(.top, 4)
                .transition(.opacity)
            }
            if !searching {
                // The tabs sit under the field. In search the bar moves to the top with Cancel
                // beside the field, and the tabs wait until search is left.
                HStack(spacing: 8) {
                    tabButton(.ranking, icon: "TabTop", label: "Top")
                    tabButton(.live, icon: "TabForYou", label: "For you")
                    tabButton(.like, icon: "TabHeart", label: "Like")
                }
                // A little lower, closer to the edge, with the bar's height unchanged.
                .padding(.top, 8)
                .transition(.opacity)
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, searching ? 4 : 12)
        // Tucks the tab row a little into the home-indicator area so it sits closer to the edge.
        .padding(.bottom, searching ? 8 : -14)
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
            } else if searching {
                // Results scroll under the field, so it keeps a solid ground of its own.
                Rectangle().fill(Color(.systemBackground))
            } else {
                Rectangle().fill(.bar).ignoresSafeArea(edges: .bottom)
            }
        }
        .overlay(alignment: .top) { if !onFeed && !searching { Divider() } }
        .environment(\.colorScheme, onFeed ? .dark : colorScheme)
        // At the top it sits under the header (the inline title bar plus its extra room).
        .padding(.top, searching ? 54 : 0)
    }

    private var onFeed: Bool { tab == .live && !searching }

    /// The window's bottom safe area (the home indicator), which the full-screen overlays ignore.
    private var windowBottomInset: CGFloat {
        UIApplication.shared.connectedScenes
            .compactMap { ($0 as? UIWindowScene)?.keyWindow }
            .first?.safeAreaInsets.bottom ?? 0
    }

    private func tabButton(_ t: Tab, icon: String, label: String) -> some View {
        let on = tab == t
        return Button {
            if searching { endSearch() }
            tab = t
        } label: {
            XIcon(on ? icon + "Fill" : icon, size: 26)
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
        suggestions = []
        var still = Transaction()
        still.disablesAnimations = true
        withTransaction(still) { searching = false }
    }
}
