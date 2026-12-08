import Foundation
import SwiftData
import UIKit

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

/// A video this install gave a thumbs-up (mirrors the vote stored on the server).
@Model
final class VotedVideo {
    @Attribute(.unique) var videoID: String
    var votedAt: Date

    init(videoID: String, votedAt: Date = .now) {
        self.videoID = videoID
        self.votedAt = votedAt
    }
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
        try? context.save()
        trimHistory(in: context)
    }

    static func setVoted(_ id: String, _ on: Bool, in context: ModelContext) {
        let existing = (try? context.fetch(FetchDescriptor<VotedVideo>(predicate: #Predicate { $0.videoID == id }))) ?? []
        if on, existing.isEmpty { context.insert(VotedVideo(videoID: id)) }
        if !on { existing.forEach(context.delete) }
        try? context.save()
    }

    /// Optimistic thumbs-up: flips local state, tells the server, and rolls back if that fails.
    static func toggleVote(_ id: String, currentlyVoted: Bool, in context: ModelContext, api: APIClient = .shared) {
        let on = !currentlyVoted
        setVoted(id, on, in: context)
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
        Task {
            do {
                try await api.vote(id: id, voter: APIClient.voterID, on: on)
            } catch {
                setVoted(id, !on, in: context)
            }
        }
    }

    /// One "Like": keeps the video in the Like tab and counts as this install's xvideo vote.
    static func toggleLike(_ video: Video, in context: ModelContext, api: APIClient = .shared) {
        let id = video.id
        let liked = toggleSave(video, in: context)
        Taste.track(liked ? .like : .unlike, id)
        var d = FetchDescriptor<VotedVideo>(predicate: #Predicate { $0.videoID == id })
        d.fetchLimit = 1
        let voted = ((try? context.fetchCount(d)) ?? 0) > 0
        if voted != liked {
            toggleVote(id, currentlyVoted: voted, in: context, api: api)
        } else {
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
        }
    }

    static func clearHistory(in context: ModelContext) {
        try? context.delete(model: WatchedVideo.self)
        try? context.save()
    }

    static func trimHistory(in context: ModelContext) {
        // Trim in memory: fetchOffset is unreliable for objects inserted in the same context.
        let all = (try? context.fetch(FetchDescriptor<WatchedVideo>(sortBy: [SortDescriptor(\.watchedAt, order: .reverse)]))) ?? []
        guard all.count > historyLimit else { return }
        all.dropFirst(historyLimit).forEach(context.delete)
        try? context.save()
    }
}
