import SwiftData
import SwiftUI

/// The Like tab: videos you liked (kept on this iPhone) and the ones you watched.
struct LibraryView: View {
    enum Section: String, CaseIterable, Identifiable {
        case saved = "Liked", history = "Watched"
        var id: String { rawValue }
    }

    @State private var section: Section = .saved
    @State private var player: PlayerTarget?
    /// True while this tab is hidden behind another one.
    @Environment(\.previewsPaused) private var tabHidden
    @Environment(\.bottomBarHeight) private var barHeight
    @State private var confirmClear = false
    @Query(sort: \SavedVideo.savedAt, order: .reverse) private var saved: [SavedVideo]
    @Query(sort: \WatchedVideo.watchedAt, order: .reverse) private var history: [WatchedVideo]
    @Environment(\.modelContext) private var context

    private var videos: [Video] {
        section == .saved ? saved.compactMap(\.video) : history.compactMap(\.video)
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                header
                ScrollView {
                    VStack(alignment: .leading, spacing: 12) {
                        if videos.isEmpty {
                            StatusView(
                                title: section == .saved ? "Nothing liked yet" : "Nothing watched yet",
                                message: section == .saved
                                    ? "Tap the heart on any video to keep it here. Liked videos stay on this iPhone."
                                    : "Videos you watch show up here.",
                                systemImage: section == .saved ? "heart" : "clock"
                            )
                            .padding(.top, 40)
                        } else {
                            VideoGrid(videos: videos) { player = PlayerTarget(videos: videos, index: $0) }
                        }
                    }
                    .padding(16)
                }
                .contentMargins(.bottom, barHeight)
            }
            .toolbar(.hidden, for: .navigationBar)
            .confirmationDialog("Clear watch history?", isPresented: $confirmClear, titleVisibility: .visible) {
                Button("Clear History", role: .destructive) { Library.clearHistory(in: context) }
            }
            .environment(\.previewsPaused, tabHidden || player != nil)
            .fullScreenCover(item: $player) { PlayerScreen(videos: $0.videos, startIndex: $0.index) }
        }
    }
}

extension LibraryView {
    /// Liked / Watched tabs at the top, left, with counts and a blue underline; Clear (Watched only)
    /// at the right end of the same row, so nothing moves when switching tabs.
    fileprivate var header: some View {
        HStack(spacing: 0) {
            tab(.saved, "Liked", saved.count)
            tab(.history, "Watched", history.count)
            Spacer(minLength: 0)
            if section == .history && !history.isEmpty {
                Button("Clear", role: .destructive) { confirmClear = true }
                    .font(.system(size: 16))
                    .padding(.horizontal, 8)
                    .frame(minHeight: 44)
            }
        }
        .padding(.leading, 4)
        .padding(.trailing, 8)
        .frame(height: 52)
        .overlay(alignment: .bottom) { Divider() }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Likes")
    }

    private func tab(_ s: Section, _ label: String, _ count: Int) -> some View {
        let on = section == s
        return Button {
            withAnimation(.easeOut(duration: 0.18)) { section = s }
        } label: {
            HStack(spacing: 8) {
                Text(label).font(.system(size: 17, weight: .bold))
                Text("\(count)")
                    .font(.system(size: 13, weight: .bold))
                    .padding(.horizontal, 7)
                    .frame(minWidth: 24, minHeight: 22)
                    .background(on ? Theme.accent : Color(.systemGray5), in: Capsule())
                    .foregroundStyle(on ? Color.black : Color.secondary)
            }
            .foregroundStyle(on ? Color.primary : Color.secondary)
            .padding(.horizontal, 12)
            .frame(maxHeight: .infinity)
            .overlay(alignment: .bottom) {
                Capsule().fill(on ? Theme.accent : .clear).frame(height: 3).padding(.horizontal, 12)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

struct SettingsView: View {
    @AppStorage(Settings.sensitiveKey) private var sensitiveLevel = ContentLevel.hide.rawValue
    @AppStorage(Settings.adultKey) private var adultLevel = ContentLevel.hide.rawValue
    @AppStorage(Settings.ageConfirmedKey) private var ageConfirmed = false
    @AppStorage(Settings.peopleKey) private var peopleLevel = PeopleFilter.all.rawValue
    private let coins = CoinStore.shared
    /// Women or men, waiting for the unlock confirmation.
    @State private var pendingPeople: PeopleFilter?
    /// A choice that waits for the age confirmation.
    @State private var pendingFilter: ContentFilter?
    @AppStorage(Settings.autoplayPreviewsKey) private var autoplayPreviews = true
    @AppStorage(Settings.soundOnOpenKey) private var soundOnOpen = false
    @AppStorage(Settings.showOnXKey) private var showOnX = false
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var context
    @State private var cleared = false
    @State private var askReset = false
    @State private var resetState: ResetState = .idle
    private enum ResetState { case idle, busy, done, failed }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Toggle(isOn: $autoplayPreviews) {
                        Text("Autoplay previews in grid")
                        Text("Plays the video you're scrolling past. Previews are always muted.")
                    }
                    Toggle(isOn: $soundOnOpen) {
                        Text("Sound on when opening a video")
                        Text("Off: videos start muted. The speaker button changes this setting.")
                    }
                    Toggle(isOn: $showOnX) {
                        Text("Show “On X” button")
                        Text("Adds a button to the player that opens the post on X.")
                    }
                } header: {
                    Text("Playback")
                } footer: {
                    Text("Grid previews never play sound, whatever these settings say. They pause in Low Power Mode and with Reduce Motion on.")
                }
                Section {
                    contentRow("Sensitive videos", adultRow: false)
                        // 18+ only shows nothing else, so the sensitive choice doesn't apply.
                        .disabled(contentFilter.adult == .only)
                    contentRow("18+ adult videos", adultRow: true)
                } header: {
                    Text("Content")
                } footer: {
                    Text(Settings.contentFooter(contentFilter))
                }
                .alert("Are you 18 or older?", isPresented: Binding(
                    get: { pendingFilter != nil },
                    set: { if !$0 { pendingFilter = nil } }
                )) {
                    Button("I'm 18 or older") {
                        ageConfirmed = true
                        if let f = pendingFilter { apply(f) }
                        pendingFilter = nil
                    }
                    Button("Cancel", role: .cancel) { pendingFilter = nil }
                } message: {
                    Text("Sensitive videos can include violence or shocking news. 18+ videos include nudity and sexual content.")
                }
                peopleSection
                Section {
                    Button(resetLabel, role: .destructive) { askReset = true }
                        .disabled(resetState == .busy || resetState == .done)
                } header: {
                    Text("For you")
                } footer: {
                    Text("For you learns from what you watch to the end, skip, like, share and search, on this device only.")
                }
                .confirmationDialog("Reset your recommendations?", isPresented: $askReset, titleVisibility: .visible) {
                    Button("Reset recommendations", role: .destructive) { Task { await resetTaste() } }
                    Button("Cancel", role: .cancel) {}
                } message: {
                    Text("For you forgets what you watched, liked and searched, and starts over from what's popular. Your Like tab stays.")
                }
                Section {
                    Button(cleared ? "History cleared" : "Clear watch history", role: .destructive) {
                        Library.clearHistory(in: context)
                        cleared = true
                    }
                    .disabled(cleared)
                }
                Section("About") {
                    LabeledContent("Version", value: Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "1.0")
                    Text("xvideo ranks the most-liked videos posted on X and refreshes the list live. Videos play from X's servers; xvideo doesn't host them.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
            }
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .alert("Couldn't reset", isPresented: Binding(get: { resetState == .failed }, set: { if !$0 { resetState = .idle } })) {
                Button("OK", role: .cancel) {}
            } message: {
                Text("Check your connection and try again.")
            }
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
            }
            // Settings is itself a sheet, so the coin sheet opens on top of it from here.
            .sheet(isPresented: Binding(get: { coins.showSheet }, set: { coins.showSheet = $0 })) { CoinsSheet() }
        }
    }

    private var people: PeopleFilter { coins.hasPeopleFilter ? PeopleFilter(rawValue: peopleLevel) ?? .all : .all }

    /// Everyone / Women / Men. Women and men are a one-time coin unlock.
    private var peopleSection: some View {
        Section {
            LabeledContent {
                Picker("Show videos of", selection: Binding(
                    get: { people },
                    set: { choose($0) }
                )) {
                    ForEach(PeopleFilter.allCases) { Text($0.label).tag($0) }
                }
                .pickerStyle(.segmented)
                .labelsHidden()
                .fixedSize()
                .disabled(coins.unlocking)
            } label: {
                if coins.hasPeopleFilter {
                    Text("Show videos of")
                } else {
                    Label("Show videos of", systemImage: "lock.fill")
                }
            }
            if !coins.hasPeopleFilter {
                Button {
                    pendingPeople = .female
                } label: {
                    LabeledContent("Unlock once") {
                        HStack(spacing: 4) {
                            CoinIcon()
                            Text(coins.peopleCost.formatted()).monospacedDigit()
                        }
                    }
                }
                .disabled(coins.unlocking)
            }
        } header: {
            Text("People")
        } footer: {
            Text(coins.hasPeopleFilter
                ? "Rankings and For you show only videos of the people you pick. Search shows everyone."
                : "Show only videos of women or only videos of men in rankings and For you. A one-time unlock for \(coins.peopleCost.formatted()) coins; it stays on this device.")
        }
        .confirmationDialog("Unlock the people filter?", isPresented: Binding(
            get: { pendingPeople != nil },
            set: { if !$0 { pendingPeople = nil } }
        ), titleVisibility: .visible) {
            Button("Unlock for \(coins.peopleCost.formatted()) coins") {
                let pick = pendingPeople ?? .female
                pendingPeople = nil
                Task {
                    if await coins.unlockPeople() { peopleLevel = pick.rawValue }
                }
            }
            Button("Cancel", role: .cancel) { pendingPeople = nil }
        } message: {
            Text("You have \(coins.balance.formatted()) coins. Unlocking lets you show only women or only men, whenever you like.")
        }
    }

    private func choose(_ p: PeopleFilter) {
        if p == .all || coins.hasPeopleFilter {
            peopleLevel = p.rawValue
        } else if coins.balance < coins.peopleCost {
            coins.open("Showing only women or only men is a one-time unlock for \(coins.peopleCost.formatted()) coins.")
        } else {
            pendingPeople = p
        }
    }

    private var contentFilter: ContentFilter {
        Settings.contentFilter(sensitive: sensitiveLevel, adult: adultLevel)
    }

    /// One Hide / Show / Only row. Leaving Hide asks once for an age confirmation.
    private func contentRow(_ title: String, adultRow: Bool) -> some View {
        let current = adultRow ? contentFilter.adult : contentFilter.sensitive
        return LabeledContent(title) {
            Picker(title, selection: Binding(
                get: { current },
                set: { level in
                    let next = Settings.choose(level, adultRow: adultRow, current: contentFilter)
                    if level != .hide && !ageConfirmed { pendingFilter = next } else { apply(next) }
                }
            )) {
                ForEach(ContentLevel.allCases) { Text($0.label).tag($0) }
            }
            .pickerStyle(.segmented)
            .labelsHidden()
            .fixedSize()
        }
    }

    private func apply(_ f: ContentFilter) {
        sensitiveLevel = f.sensitive.rawValue
        adultLevel = f.adult.rawValue
    }

    private var resetLabel: String {
        switch resetState {
        case .busy: "Resetting…"
        case .done: "Recommendations reset"
        default: "Reset my recommendations"
        }
    }

    private func resetTaste() async {
        resetState = .busy
        do {
            try await APIClient.shared.resetTaste()
            resetState = .done
        } catch {
            resetState = .failed
        }
    }
}
