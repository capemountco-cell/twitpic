import Foundation
import SwiftData

/// A video the user saved. The full video JSON is kept so Saved works offline and after it leaves the ranking.
@Model
final class SavedVideo {
    @Attribute(.unique) var videoID: String
    var payload: Data
    var savedAt: Date

    init(video: Video, savedAt: Date = .now) {
        videoID = video.id
        payload = (try? JSON.encoder.encode(video)) ?? Data()
        self.savedAt = savedAt
    }

    var video: Video? { try? JSON.decoder.decode(Video.self, from: payload) }
}

/// A video the user watched (most recent first, capped at `Library.historyLimit`).
@Model
final class WatchedVideo {
    @Attribute(.unique) var videoID: String
    var payload: Data
    var watchedAt: Date

    init(video: Video, watchedAt: Date = .now) {
        videoID = video.id
        payload = (try? JSON.encoder.encode(video)) ?? Data()
        self.watchedAt = watchedAt
    }

    var video: Video? { try? JSON.decoder.decode(Video.self, from: payload) }
}

@MainActor
enum Library {
    static let historyLimit = 200

    static func isSaved(_ id: String, in context: ModelContext) -> Bool {
        var d = FetchDescriptor<SavedVideo>(predicate: #Predicate { $0.videoID == id })
        d.fetchLimit = 1
        return ((try? context.fetchCount(d)) ?? 0) > 0
    }

    /// Saves the video, or removes it if it was already saved. Returns whether it is saved afterwards.
    @discardableResult
    static func toggleSave(_ video: Video, in context: ModelContext, now: Date = .now) -> Bool {
        let id = video.id
        let existing = (try? context.fetch(FetchDescriptor<SavedVideo>(predicate: #Predicate { $0.videoID == id }))) ?? []
        if existing.isEmpty {
            context.insert(SavedVideo(video: video, savedAt: now))
            try? context.save()
            return true
        }
        existing.forEach(context.delete)
        try? context.save()
        return false
    }

    static func recordWatch(_ video: Video, in context: ModelContext, now: Date = .now) {
        let id = video.id
        let existing = (try? context.fetch(FetchDescriptor<WatchedVideo>(predicate: #Predicate { $0.videoID == id }))) ?? []
        if let item = existing.first {
            item.watchedAt = now
            item.payload = (try? JSON.encoder.encode(video)) ?? item.payload
        } else {
            context.insert(WatchedVideo(video: video, watchedAt: now))
        }
        trimHistory(in: context)
        try? context.save()
    }

    static func clearHistory(in context: ModelContext) {
        try? context.delete(model: WatchedVideo.self)
        try? context.save()
    }

    static func trimHistory(in context: ModelContext) {
        var d = FetchDescriptor<WatchedVideo>(sortBy: [SortDescriptor(\.watchedAt, order: .reverse)])
        d.fetchOffset = historyLimit
        let overflow = (try? context.fetch(d)) ?? []
        overflow.forEach(context.delete)
    }
}
