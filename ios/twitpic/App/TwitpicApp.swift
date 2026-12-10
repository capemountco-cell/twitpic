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
            page(LiveFeedView(isActive: tab == .live && !searching, chrome: $feedChrome) { tab = .ranking },
                 shown: tab == .live && !searching)
            page(LibraryView(), shown: tab == .like && !searching)
            page(SearchView(query: $query, request: request), shown: searching)
            if typing {
                // While typing, the page under the header fades away behind the field and suggestions.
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
        .overlay(alignment: typing ? .top : .bottom) {
            bottomBar
                .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { if !typing { barHeight = $0 } }
                .opacity(immersive ? 0 : 1)
                .allowsHitTesting(!immersive)
                .accessibilityHidden(immersive)
        }
        .animation(.easeOut(duration: 0.22), value: typing)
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

    /// Typing in the field: the bar sits at the top with its suggestions below it.
    private var typing: Bool { fieldFocused && !query.trimmingCharacters(in: .whitespaces).isEmpty }

    /// The search field sits on top; the three tabs, icons only, sit under it. While typing, the
    /// whole bar moves to the top: the full-width field, then the suggestions dropping down.
    private var bottomBar: some View {
        VStack(spacing: 10) {
            HStack(spacing: 10) {
                HStack(spacing: 12) {
                    XIcon("IconSearch", size: 20)
                        .foregroundStyle(onFeed ? Color.white.opacity(0.8) : Theme.muted)
                    TextField("Search videos, people, tags", text: $query)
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
                .padding(.horizontal, 16)
                .frame(height: 48)
                .background(onFeed ? AnyShapeStyle(.ultraThinMaterial) : AnyShapeStyle(Theme.surface), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(fieldFocused ? Theme.accent : onFeed ? Color.white.opacity(0.15) : Theme.line))
                .contentShape(Rectangle())
                .onTapGesture { fieldFocused = true }
            }
            if typing, !suggestions.isEmpty {
                // Where Recent was, as the same plain rows: no floating card.
                SuggestionList(
                    items: suggestions,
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
            if !typing {
                // The tabs stay under the field while searching: tapping one leaves search, so the
                // bar needs no close button of its own. The field's own X only clears what was typed.
                // A floating glass pill: each tab an icon (filled once chosen) over a short label.
                HStack(spacing: 0) {
                    tabButton(.ranking, icon: "TabTop", label: "Top")
                    tabButton(.live, icon: "TabForYou", label: "For You")
                    tabButton(.like, icon: "TabHeart", label: "Library")
                }
                .frame(height: 66)
                .background(onFeed ? AnyShapeStyle(.ultraThinMaterial) : AnyShapeStyle(Color(red: 24 / 255, green: 24 / 255, blue: 31 / 255).opacity(0.92)),
                            in: RoundedRectangle(cornerRadius: 24, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 24, style: .continuous).strokeBorder(onFeed ? Color.white.opacity(0.12) : Theme.line))
                .shadow(color: .black.opacity(0.5), radius: 20, y: 12)
                .transition(.opacity)
            }
        }
        .padding(.horizontal, 16)
        // At the top it sits under the header (the inline title bar plus its extra room).
        .padding(.top, typing ? 58 : 12)
        // Sits the floating tab pill just above the home indicator.
        .padding(.bottom, typing ? 0 : -6)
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
            } else if typing {
                Color.clear
            } else {
                // No hard edge: the page fades out under the field and the floating tabs.
                LinearGradient(
                    stops: [.init(color: Theme.background.opacity(0), location: 0),
                            .init(color: Theme.background.opacity(0.9), location: 0.35),
                            .init(color: Theme.background, location: 1)],
                    startPoint: .top, endPoint: .bottom
                )
                .padding(.top, -28)
                .ignoresSafeArea(edges: .bottom)
                .allowsHitTesting(false)
            }
        }
        .environment(\.colorScheme, onFeed ? .dark : colorScheme)
    }

    private var onFeed: Bool { tab == .live && !searching }

    private func tabButton(_ t: Tab, icon: String, label: String) -> some View {
        let on = tab == t
        return Button {
            if searching { endSearch() }
            tab = t
        } label: {
            VStack(spacing: 3) {
                XIcon(on ? icon + "Fill" : icon, size: 26)
                    .foregroundStyle(on ? Theme.accent : onFeed ? Color.white.opacity(0.7) : Theme.muted)
                Text(label)
                    .font(.system(size: 11, weight: .semibold))
                    .foregroundStyle(on ? (onFeed ? Color.white : Theme.accent) : onFeed ? Color.white.opacity(0.7) : Theme.muted)
            }
            .frame(maxWidth: .infinity, minHeight: 54)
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
