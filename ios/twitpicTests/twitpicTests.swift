import SwiftData
import XCTest
@testable import twitpic

final class DecodingTests: XCTestCase {
    /// A response shaped exactly like twitpic-api's feed action (nulls, +00:00 and Z dates, big counts).
    static let feedJSON = """
    {"range":"24h","sort":"trending","total":2,"videos":[
      {"id":"1866000000000000001","url":"https://x.com/alice/status/1866000000000000001","text":"Look at this",
       "author":{"handle":"alice","name":"Alice","avatar":"https://pbs.twimg.com/a_bigger.jpg","verified":true},
       "video":{"url":"https://video.twimg.com/720.mp4","poster":"https://pbs.twimg.com/thumb.jpg","durationMs":15400,"width":720,"height":1280},
       "stats":{"likes":12000,"retweets":800,"replies":90,"quotes":10,"views":9000000000,"bookmarks":50},
       "lang":"en","sensitive":false,"createdAt":"2024-12-10T07:00:30.000Z","votes":4},
      {"id":"2","url":"https://x.com/b/status/2","text":"",
       "author":{"handle":"b","name":"B","avatar":null,"verified":false},
       "video":{"url":"https://video.twimg.com/b.mp4","poster":null,"durationMs":null,"width":null,"height":null},
       "stats":{"likes":1,"retweets":0,"replies":0,"quotes":0,"views":0,"bookmarks":0},
       "lang":null,"sensitive":false,"createdAt":"2024-12-10T07:00:30Z"}],
     "nextOffset":30,"refreshedAt":"2026-12-08T14:04:16.569+00:00","error":null}
    """

    func testDecodesFeedPage() throws {
        let page = try JSON.decoder.decode(FeedPage.self, from: Data(Self.feedJSON.utf8))
        XCTAssertEqual(page.videos.count, 2)
        XCTAssertEqual(page.nextOffset, 30)
        XCTAssertNil(page.error)
        XCTAssertNotNil(page.refreshedAt)
        let v = page.videos[0]
        XCTAssertEqual(v.author.handle, "alice")
        XCTAssertTrue(v.author.verified)
        XCTAssertEqual(v.stats.views, 9_000_000_000)
        XCTAssertEqual(v.video.durationMs, 15400)
        XCTAssertEqual(v.video.aspectRatio, 720.0 / 1280.0, accuracy: 0.0001)
        XCTAssertEqual(v.createdAt.timeIntervalSince1970, 1_733_814_030, accuracy: 0.5)
        XCTAssertEqual(v.votes, 4)
        XCTAssertNil(page.videos[1].votes)
        XCTAssertNil(page.videos[1].video.poster)
        XCTAssertEqual(page.videos[1].video.aspectRatio, 9.0 / 16.0, accuracy: 0.0001)
    }

    func testOfflineSourcePage() throws {
        let json = #"{"range":"live","sort":"trending","total":0,"videos":[],"nextOffset":null,"refreshedAt":null,"error":"The live video source is unavailable right now."}"#
        let page = try JSON.decoder.decode(FeedPage.self, from: Data(json.utf8))
        XCTAssertTrue(page.videos.isEmpty)
        XCTAssertNotNil(page.error)
    }

    func testVideoRoundTripsThroughStorageEncoding() throws {
        let page = try JSON.decoder.decode(FeedPage.self, from: Data(Self.feedJSON.utf8))
        let data = try JSON.encoder.encode(page.videos[0])
        let back = try JSON.decoder.decode(Video.self, from: data)
        XCTAssertEqual(back.id, page.videos[0].id)
        XCTAssertEqual(back.createdAt.timeIntervalSince1970, page.videos[0].createdAt.timeIntervalSince1970, accuracy: 1)
    }
}

final class FormatTests: XCTestCase {
    func testCompact() {
        XCTAssertEqual(Format.compact(999), "999")
        XCTAssertEqual(Format.compact(1000), "1K")
        XCTAssertEqual(Format.compact(1250), "1.2K")
        XCTAssertEqual(Format.compact(123_456), "123K")
        XCTAssertEqual(Format.compact(1_250_000), "1.2M")
        XCTAssertEqual(Format.compact(2_000_000_000), "2B")
        XCTAssertEqual(Format.compact(-5), "0")
    }

    func testDuration() {
        XCTAssertEqual(Format.duration(83_000), "1:23")
        XCTAssertEqual(Format.duration(3_723_000), "1:02:03")
        XCTAssertEqual(Format.duration(nil), "")
        XCTAssertEqual(Format.duration(0), "")
    }

    func testTimeAgo() {
        let now = Date(timeIntervalSince1970: 1_733_832_000) // 2024-12-10 12:00 UTC
        XCTAssertEqual(Format.timeAgo(now.addingTimeInterval(-30), now: now), "now")
        XCTAssertEqual(Format.timeAgo(now.addingTimeInterval(-300), now: now), "5m")
        XCTAssertEqual(Format.timeAgo(now.addingTimeInterval(-3 * 3600), now: now), "3h")
        XCTAssertEqual(Format.timeAgo(now.addingTimeInterval(-2 * 86400), now: now), "2d")
        XCTAssertEqual(Format.timeAgo(now.addingTimeInterval(-40 * 86400), now: now), "Oct 31")
    }
}

final class APIClientTests: XCTestCase {
    func testFeedURL() throws {
        let url = APIClient().feedURL(range: .threeDays, sort: .views, offset: 30, limit: 20)
        let items = Dictionary(uniqueKeysWithValues: URLComponents(url: url, resolvingAgainstBaseURL: false)!.queryItems!.map { ($0.name, $0.value ?? "") })
        XCTAssertEqual(items["action"], "feed")
        XCTAssertEqual(items["range"], "3d")
        XCTAssertEqual(items["sort"], "views")
        XCTAssertEqual(items["offset"], "30")
        XCTAssertEqual(items["limit"], "20")
        XCTAssertNil(items["safe"])
        XCTAssertTrue(url.absoluteString.hasPrefix("https://qxicmbqqyedtggaowvrr.supabase.co/functions/v1/twitpic-api"))
        let unsafe = APIClient().feedURL(range: .live, sort: .trending, safe: false)
        XCTAssertTrue(unsafe.absoluteString.contains("safe=0"))
    }

    func testSearchURLTrimsLongQueries() {
        let url = APIClient().searchURL(String(repeating: "a", count: 300))
        let q = URLComponents(url: url, resolvingAgainstBaseURL: false)!.queryItems!.first { $0.name == "q" }!.value!
        XCTAssertEqual(q.count, 100)
    }

    func testRangeAndSortLabels() {
        XCTAssertEqual(TimeRange.allCases.map(\.rawValue), ["live", "24h", "3d", "7d"])
        XCTAssertFalse(SortOrder.latest.showsRank)
        XCTAssertTrue(SortOrder.trending.showsRank)
    }
}

final class FeedMergeTests: XCTestCase {
    func video(_ id: String, likes: Int = 1) -> Video {
        Video(
            id: id, url: URL(string: "https://x.com/a/status/\(id)")!, text: "",
            author: .init(handle: "a", name: "A", avatar: nil, verified: false),
            video: .init(url: URL(string: "https://video.twimg.com/\(id).mp4")!, poster: nil, durationMs: nil, width: nil, height: nil),
            stats: .init(likes: likes, retweets: 0, replies: 0, quotes: 0, views: 0, bookmarks: 0),
            lang: nil, sensitive: false, createdAt: Date(timeIntervalSince1970: 0)
        )
    }

    func testMergeKeepsOrderAndAppendsNew() {
        let r = FeedMerge.merge([video("1"), video("2")], [video("3"), video("2", likes: 99), video("3")])
        XCTAssertEqual(r.list.map(\.id), ["1", "2", "3"])
        XCTAssertEqual(r.list[1].stats.likes, 99)
        XCTAssertEqual(r.added, 1)
    }

    @MainActor
    func testLibrarySaveAndHistory() throws {
        let container = try ModelContainer(for: SavedVideo.self, WatchedVideo.self, VotedVideo.self, configurations: ModelConfiguration(isStoredInMemoryOnly: true))
        let ctx = container.mainContext
        let a = video("1"), b = video("2")

        XCTAssertTrue(Library.toggleSave(a, in: ctx))
        XCTAssertTrue(Library.isSaved("1", in: ctx))
        XCTAssertFalse(Library.toggleSave(a, in: ctx))
        XCTAssertFalse(Library.isSaved("1", in: ctx))

        Library.recordWatch(a, in: ctx, now: Date(timeIntervalSince1970: 1))
        Library.recordWatch(b, in: ctx, now: Date(timeIntervalSince1970: 2))
        Library.recordWatch(a, in: ctx, now: Date(timeIntervalSince1970: 3))
        let history = try ctx.fetch(FetchDescriptor<WatchedVideo>(sortBy: [SortDescriptor(\.watchedAt, order: .reverse)]))
        XCTAssertEqual(history.map(\.videoID), ["1", "2"])
        XCTAssertEqual(history.first?.video?.id, "1")

        Library.clearHistory(in: ctx)
        XCTAssertEqual(try ctx.fetchCount(FetchDescriptor<WatchedVideo>()), 0)
    }

    @MainActor
    func testLocalVoteState() throws {
        let container = try ModelContainer(for: SavedVideo.self, WatchedVideo.self, VotedVideo.self, configurations: ModelConfiguration(isStoredInMemoryOnly: true))
        let ctx = container.mainContext
        Library.setVoted("9", true, in: ctx)
        Library.setVoted("9", true, in: ctx)
        XCTAssertEqual(try ctx.fetchCount(FetchDescriptor<VotedVideo>()), 1)
        Library.setVoted("9", false, in: ctx)
        XCTAssertEqual(try ctx.fetchCount(FetchDescriptor<VotedVideo>()), 0)
    }

    func testVoterIDIsStableUUID() {
        let a = APIClient.voterID, b = APIClient.voterID
        XCTAssertEqual(a, b)
        XCTAssertNotNil(UUID(uuidString: a))
    }

    @MainActor
    func testHistoryIsCapped() throws {
        let container = try ModelContainer(for: SavedVideo.self, WatchedVideo.self, VotedVideo.self, configurations: ModelConfiguration(isStoredInMemoryOnly: true))
        let ctx = container.mainContext
        for i in 0..<(Library.historyLimit + 5) {
            Library.recordWatch(video("\(i)"), in: ctx, now: Date(timeIntervalSince1970: TimeInterval(i)))
        }
        XCTAssertEqual(try ctx.fetchCount(FetchDescriptor<WatchedVideo>()), Library.historyLimit)
    }
}

final class PreviewPickerTests: XCTestCase {
    let screen = CGRect(x: 0, y: 0, width: 390, height: 844)

    func testPicksTileNearestCentre() {
        let frames: [String: CGRect] = [
            "top": CGRect(x: 16, y: 120, width: 173, height: 307),
            "middle": CGRect(x: 16, y: 300, width: 173, height: 307),
            "right": CGRect(x: 190, y: 300, width: 173, height: 307),
        ]
        // "right" is nearer the horizontal centre than "middle" (both at the same height).
        XCTAssertEqual(PreviewPicker.pick(frames: frames, viewport: screen), "right")
    }

    func testIgnoresMostlyHiddenTiles() {
        let frames: [String: CGRect] = [
            "cut": CGRect(x: 100, y: 700, width: 173, height: 307), // under half visible
            "seen": CGRect(x: 16, y: 40, width: 173, height: 307),
        ]
        XCTAssertEqual(PreviewPicker.pick(frames: frames, viewport: screen), "seen")
        XCTAssertNil(PreviewPicker.pick(frames: ["cut": frames["cut"]!], viewport: screen))
        XCTAssertNil(PreviewPicker.pick(frames: [:], viewport: screen))
    }

    func testSoundOnOpenDefaultsToOn() {
        let defaults = UserDefaults(suiteName: "twitpic.tests.\(UUID().uuidString)")!
        XCTAssertTrue(Settings.soundOnOpen(defaults))
        defaults.set(false, forKey: Settings.soundOnOpenKey)
        XCTAssertFalse(Settings.soundOnOpen(defaults))
    }
}
