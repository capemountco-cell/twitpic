import SwiftData
import SwiftUI

/// The Library tab: videos you liked (kept on this iPhone) and the ones you watched.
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
    @State private var showSettings = false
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
                                icon: section == .saved ? "TabHeart" : "IconEye"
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
            // The same header as Top and For you: the logo, then coins and settings.
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { BrandMark(height: 22) }
                ToolbarItem(placement: .topBarTrailing) {
                    HStack(spacing: 8) {
                        CoinBadge()
                        Button { showSettings = true } label: {
                            XIcon("IconSliders", size: 20)
                                .foregroundStyle(.primary)
                                .frame(width: 44, height: 44)
                                .background(Theme.surface, in: Circle())
                                .overlay(Circle().strokeBorder(Theme.line))
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Settings")
                    }
                }
            }
            .navigationBarTitleDisplayMode(.inline)
            .roomyHeader()
            .sheet(isPresented: $showSettings) { SettingsView() }
            .confirmationDialog("Clear watch history?", isPresented: $confirmClear, titleVisibility: .visible) {
                Button("Clear History", role: .destructive) { Library.clearHistory(in: context) }
            }
            .environment(\.previewsPaused, tabHidden || player != nil)
            .fullScreenCover(item: $player) { PlayerScreen(videos: $0.videos, startIndex: $0.index) }
        }
    }
}

extension LibraryView {
    /// Liked / Watched as one switcher with counts (Clear beside it for Watched). The page has no
    /// title of its own: the header above it carries the logo, as on the other tabs.
    fileprivate var header: some View {
        HStack(spacing: 8) {
            HStack(spacing: 0) {
                tab(.saved, "Liked", saved.count, icon: "TabHeart")
                tab(.history, "Watched", history.count, icon: "IconEye")
            }
            .padding(4)
            .background(Theme.surface, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .accessibilityElement(children: .contain)
            .accessibilityLabel("Library")
            if section == .history && !history.isEmpty {
                Button("Clear", role: .destructive) { confirmClear = true }
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(Theme.like)
                    .padding(.horizontal, 8)
                    .frame(minHeight: 44)
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, 12)
        .padding(.bottom, 4)
    }

    private func tab(_ s: Section, _ label: String, _ count: Int, icon: String) -> some View {
        let on = section == s
        return Button {
            withAnimation(.easeOut(duration: 0.18)) { section = s }
        } label: {
            HStack(spacing: 8) {
                XIcon(on && s == .saved ? "TabHeartFill" : icon, size: 18)
                Text(label).font(.system(size: 15, weight: .semibold))
                Text("\(count)")
                    .font(.system(size: 12, weight: .semibold).monospacedDigit())
                    .padding(.horizontal, 7)
                    .frame(minWidth: 24, minHeight: 20)
                    .background(on ? Theme.accent : Color.white.opacity(0.1), in: Capsule())
                    .foregroundStyle(on ? Color.white : Theme.muted)
            }
            .foregroundStyle(on ? Theme.background : Theme.muted)
            .frame(maxWidth: .infinity, minHeight: 40)
            .background {
                if on { RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color.white.opacity(0.95)) }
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
    @AppStorage(Settings.memesKey) private var memesLevel = ContentLevel.show.rawValue
    @AppStorage(Settings.pairingKey) private var pairing = Pairing.straight.rawValue
    @AppStorage(Settings.adsKey) private var adsLevel = ContentLevel.hide.rawValue
    @AppStorage(Settings.violenceKey) private var violenceLevel = ContentLevel.show.rawValue
    /// A topic level waiting for the unlock confirmation.
    @State private var pendingTopic: (key: String, label: String, level: ContentLevel)?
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
                    HStack(spacing: 14) {
                        XIcon("Coin", size: 44)
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Your coins").font(.system(size: 13, weight: .medium)).foregroundStyle(Theme.muted)
                            Text(coins.balance.formatted())
                                .font(.system(size: 26, weight: .semibold, design: .rounded).monospacedDigit())
                        }
                        Spacer(minLength: 8)
                        Button { coins.open() } label: {
                            Text("Get more")
                                .font(.system(size: 14, weight: .bold))
                                .foregroundStyle(Color(red: 42 / 255, green: 28 / 255, blue: 0))
                                .padding(.horizontal, 16)
                                .frame(minHeight: 40)
                                .background(Theme.gold, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                        }
                        .buttonStyle(.plain)
                    }
                    .padding(.vertical, 6)
                    .listRowBackground(Theme.card)
                }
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
                topicsSection
                couplesSection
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
            .scrollContentBackground(.hidden)
            .background(Theme.background)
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

    /// Memes and Violence: Show by default; Hide or Only is a one-time coin unlock per topic.
    private var topicsSection: some View {
        Section {
            topicRow("Memes", key: "memes", value: $memesLevel)
            topicRow("Violence", key: "violence", value: $violenceLevel)
            topicRow("Ads & promos", key: "ads", value: $adsLevel)
        } header: {
            Text("Topics")
        } footer: {
            Text("Memes covers meme edits, captioned clips and reaction videos; Violence covers fights, weapons, shootings and injuries; Ads & promos covers product and app showcases, promo graphics and sales pitches, and is hidden unless you show it. Sorted automatically from each video's picture, so a few may be off." + memesPriceNote)
        }
        .confirmationDialog("Unlock this filter?", isPresented: Binding(
            get: { pendingTopic != nil },
            set: { if !$0 { pendingTopic = nil } }
        ), titleVisibility: .visible) {
            if let t = pendingTopic {
                Button("Unlock \(t.label) for \(coins.topicCost(t.key).formatted()) coins") {
                    pendingTopic = nil
                    Task {
                        if await coins.unlockTopic(t.key, label: t.label) {
                            if t.key == "memes" { memesLevel = t.level.rawValue } else { violenceLevel = t.level.rawValue }
                        }
                    }
                }
            }
            Button("Cancel", role: .cancel) { pendingTopic = nil }
        } message: {
            Text("You have \(coins.balance.formatted()) coins. It's a one-time purchase on this device.")
        }
    }

    /// Which couples show in romantic or sexual moments: Straight (the default), Gay, Lesbian or All.
    private var couplesSection: some View {
        Section {
            Picker("Couples", selection: $pairing) {
                ForEach(Pairing.allCases) { Text($0.label).tag($0.rawValue) }
            }
            .pickerStyle(.segmented)
            .labelsHidden()
        } header: {
            Text("Couples")
        } footer: {
            Text("Which couples you see kissing or getting intimate. Other videos aren't affected. Sorted automatically from each video's picture, so a few may be off.")
        }
    }

    /// The Memes price, until it's unlocked (Violence is free).
    private var memesPriceNote: String {
        if coins.hasTopic("memes") { return "" }
        let cost = coins.topicCost("memes").formatted()
        return " Hiding or keeping to memes is a one-time unlock for \(cost) coins."
    }

    private func topicRow(_ title: String, key: String, value: Binding<String>) -> some View {
        let owned = coins.hasTopic(key)
        let current = owned ? ContentLevel(rawValue: value.wrappedValue) ?? .show : .show
        return LabeledContent {
            Picker(title, selection: Binding(
                get: { current },
                set: { level in
                    if level == .show || owned {
                        value.wrappedValue = level.rawValue
                    } else if coins.balance < coins.topicCost(key) {
                        coins.open("Filtering \(title.lowercased()) is a one-time unlock for \(coins.topicCost(key).formatted()) coins.",
                                   need: coins.topicCost(key))
                    } else {
                        pendingTopic = (key, title, level)
                    }
                }
            )) {
                ForEach(ContentLevel.allCases) { Text($0.label).tag($0) }
            }
            .pickerStyle(.segmented)
            .labelsHidden()
            .fixedSize()
            .disabled(coins.unlocking)
        } label: {
            HStack(spacing: 6) {
                Text(title)
                if !owned {
                    Image(systemName: "lock.fill")
                        .font(.system(size: 12))
                        .foregroundStyle(Theme.muted)
                        .accessibilityLabel("Locked")
                }
            }
        }
    }

    private var people: PeopleFilter { coins.hasPeopleFilter ? PeopleFilter(rawValue: peopleLevel) ?? .all : .all }

    /// Everyone / Women / Men. Women and men are a one-time coin unlock.
    private var peopleSection: some View {
        Section {
            VStack(alignment: .leading, spacing: 16) {
                HStack(alignment: .top, spacing: 12) {
                    XIcon("IconPeople", size: 22)
                        .foregroundStyle(Theme.accent)
                        .frame(width: 40, height: 40)
                        .background(Theme.accent.opacity(0.16), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    VStack(alignment: .leading, spacing: 3) {
                        Text("Show videos of").font(.system(size: 16, weight: .semibold))
                        Text("Filter rankings and For you to only women or only men.")
                            .font(.system(size: 13))
                            .foregroundStyle(Theme.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                PillSegmented(
                    options: PeopleFilter.allCases,
                    selection: Binding(get: { people }, set: { choose($0) }),
                    label: \.label,
                    fill: true,
                    locked: { $0 != .all && !coins.hasPeopleFilter },
                    onPick: { choose($0) }
                )
                .disabled(coins.unlocking)
                if !coins.hasPeopleFilter {
                    Button {
                        if coins.balance < coins.peopleCost {
                            coins.open("Showing only women or only men is a one-time unlock for \(coins.peopleCost.formatted()) coins.", need: coins.peopleCost)
                        } else {
                            pendingPeople = .female
                        }
                    } label: {
                        HStack(spacing: 8) {
                            Text("Unlock for")
                            XIcon("Coin", size: 20)
                            Text(coins.peopleCost.formatted()).monospacedDigit()
                        }
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(.white)
                        .frame(maxWidth: .infinity, minHeight: 48)
                        .background(Theme.accent, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                    .buttonStyle(PressableStyle())
                    .disabled(coins.unlocking)
                }
            }
            .padding(.vertical, 8)
            .listRowBackground(Theme.card)
        } header: {
            Text("People")
        } footer: {
            Text(coins.hasPeopleFilter
                ? "Rankings and For you show only videos of the people you pick. Search shows everyone."
                : "One-time unlock. Stays on this device.")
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
            coins.open("Showing only women or only men is a one-time unlock for \(coins.peopleCost.formatted()) coins.", need: coins.peopleCost)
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
