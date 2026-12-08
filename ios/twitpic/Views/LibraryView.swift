import SwiftData
import SwiftUI

struct LibraryView: View {
    enum Section: String, CaseIterable, Identifiable {
        case saved = "Saved", history = "History"
        var id: String { rawValue }
    }

    @State private var section: Section = .saved
    @State private var player: PlayerTarget?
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
                    Picker("Library", selection: $section) {
                        Text(saved.isEmpty ? "Saved" : "Saved · \(saved.count)").tag(Section.saved)
                        Text("History").tag(Section.history)
                    }
                    .pickerStyle(.segmented)
                    .controlSize(.large)

                    if videos.isEmpty {
                        StatusView(
                            title: section == .saved ? "Nothing saved yet" : "No history yet",
                            message: section == .saved
                                ? "Tap Save on any video to keep it here. Saved videos stay on this iPhone."
                                : "Videos you watch show up here.",
                            systemImage: section == .saved ? "bookmark" : "clock"
                        )
                        .padding(.top, 40)
                    } else {
                        VideoGrid(videos: videos) { player = PlayerTarget(videos: videos, index: $0) }
                    }
                }
                .padding(16)
            }
            .navigationTitle("Library")
            .toolbar {
                if section == .history && !history.isEmpty {
                    Button("Clear", role: .destructive) { confirmClear = true }
                }
            }
            .confirmationDialog("Clear watch history?", isPresented: $confirmClear, titleVisibility: .visible) {
                Button("Clear History", role: .destructive) { Library.clearHistory(in: context) }
            }
            .environment(\.previewsPaused, player != nil)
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
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var context
    @State private var cleared = false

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
                        Text("Off: videos start muted with a “Tap for sound” button. Tapping it, or the speaker button, changes this setting.")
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
                         ? "Rankings, Live and Search show only videos X marks as possibly sensitive."
                         : "Sensitive videos are the ones X marks as possibly sensitive. They're hidden unless you turn this on.")
                }
                .alert("Are you 18 or older?", isPresented: $askAge) {
                    Button("I'm 18 or older") { showSensitive = true }
                    Button("Cancel", role: .cancel) {}
                } message: {
                    Text("Sensitive videos can include nudity, violence or other content X marks as possibly sensitive.")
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
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
            }
        }
    }
}
