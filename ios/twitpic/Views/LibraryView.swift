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
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    Picker("Like", selection: $section) {
                        Text(saved.isEmpty ? "Liked" : "Liked · \(saved.count)").tag(Section.saved)
                        Text("Watched").tag(Section.history)
                    }
                    .pickerStyle(.segmented)
                    .controlSize(.large)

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
            .navigationTitle("Like")
            .toolbar {
                if section == .history && !history.isEmpty {
                    Button("Clear", role: .destructive) { confirmClear = true }
                }
            }
            .confirmationDialog("Clear watch history?", isPresented: $confirmClear, titleVisibility: .visible) {
                Button("Clear History", role: .destructive) { Library.clearHistory(in: context) }
            }
            .environment(\.previewsPaused, tabHidden || player != nil)
            .fullScreenCover(item: $player) { PlayerScreen(videos: $0.videos, startIndex: $0.index) }
        }
    }
}

struct SettingsView: View {
    @AppStorage(Settings.showSensitiveKey) private var showSensitive = false
    @AppStorage(Settings.sensitiveOnlyKey) private var sensitiveOnly = false
    @State private var askAge = false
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
                    // Turning sensitive videos on asks for an age confirmation first.
                    Toggle("Show sensitive videos", isOn: Binding(
                        get: { showSensitive },
                        set: { on in
                            if on { askAge = true } else { showSensitive = false; sensitiveOnly = false }
                        }
                    ))
                    if showSensitive {
                        Toggle("Only show sensitive videos", isOn: $sensitiveOnly)
                    }
                } footer: {
                    Text(showSensitive && sensitiveOnly
                         ? "Rankings, For you and Search show only videos X marks as possibly sensitive."
                         : "Sensitive videos are the ones X marks as possibly sensitive. They're hidden unless you turn this on.")
                }
                .alert("Are you 18 or older?", isPresented: $askAge) {
                    Button("I'm 18 or older") { showSensitive = true }
                    Button("Cancel", role: .cancel) {}
                } message: {
                    Text("Sensitive videos can include nudity, violence or other content X marks as possibly sensitive.")
                }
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
        }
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
