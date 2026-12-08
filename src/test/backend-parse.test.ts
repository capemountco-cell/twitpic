import { describe, expect, it } from "vitest";
import {
  hashSecret,
  verifySecret,
  newSessionToken,
  tokenHash,
  passwordProblem,
  pinProblem,
  DEFAULT_LIMITS,
  parseLimits,
  creditsFor,
  findPack,
  isAllowedOrigin,
  isCheckoutSessionId,
  bestVariant,
  cleanText,
  fromRow,
  isVoterId,
  fxVideo,
  parseRange,
  parseSearchPage,
  parseSort,
  parseTwitterDate,
  searchKey,
  searchQuery,
  sortVideos,
  toRow,
  toVideo,
  trendingQuery,
  type Video,
} from "../../backend/twitpic-api/parse.ts";

const tweet = (over: Record<string, unknown> = {}) => ({
  type: "tweet",
  id: "1866000000000000001",
  url: "https://x.com/alice/status/1866000000000000001",
  text: "Look at this https://t.co/abc123",
  createdAt: "Tue Dec 10 07:00:30 +0000 2024",
  likeCount: 12000,
  retweetCount: 800,
  replyCount: 90,
  quoteCount: 10,
  viewCount: 900000,
  bookmarkCount: 50,
  lang: "en",
  possiblySensitive: false,
  author: {
    userName: "alice",
    name: "Alice",
    profilePicture: "https://pbs.twimg.com/a_normal.jpg",
    isBlueVerified: true,
  },
  extendedEntities: {
    media: [
      {
        type: "video",
        media_url_https: "https://pbs.twimg.com/thumb.jpg",
        original_info: { width: 720, height: 1280 },
        video_info: {
          duration_millis: 15400,
          variants: [
            { content_type: "application/x-mpegURL", url: "https://video.twimg.com/pl.m3u8" },
            { content_type: "video/mp4", bitrate: 632000, url: "https://video.twimg.com/320.mp4" },
            { content_type: "video/mp4", bitrate: 2176000, url: "https://video.twimg.com/720.mp4" },
            {
              content_type: "video/mp4",
              bitrate: 10368000,
              url: "https://video.twimg.com/1080.mp4",
            },
          ],
        },
      },
    ],
  },
  ...over,
});

describe("twitpic backend parsing", () => {
  it("parses classic X dates with offsets", () => {
    expect(parseTwitterDate("Tue Dec 10 07:00:30 +0000 2024")).toBe("2024-12-10T07:00:30.000Z");
    expect(parseTwitterDate("Tue Dec 10 09:00:30 +0200 2024")).toBe("2024-12-10T07:00:30.000Z");
    expect(parseTwitterDate("2024-12-10T07:00:30Z")).toBe("2024-12-10T07:00:30.000Z");
    expect(parseTwitterDate("nope")).toBeNull();
    expect(parseTwitterDate(undefined)).toBeNull();
  });

  it("picks the best MP4 under the bitrate cap", () => {
    expect(bestVariant(tweet().extendedEntities.media[0]!.video_info.variants)).toBe(
      "https://video.twimg.com/720.mp4",
    );
    expect(bestVariant([{ content_type: "video/mp4", bitrate: 9e6, url: "https://v/x.mp4" }])).toBe(
      "https://v/x.mp4",
    );
    expect(
      bestVariant([{ content_type: "application/x-mpegURL", url: "https://v/x.m3u8" }]),
    ).toBeNull();
  });

  it("turns a tweet into a video", () => {
    const v = toVideo(tweet())!;
    expect(v.id).toBe("1866000000000000001");
    expect(v.text).toBe("Look at this");
    expect(v.author).toEqual({
      handle: "alice",
      name: "Alice",
      avatar: "https://pbs.twimg.com/a_bigger.jpg",
      verified: true,
    });
    expect(v.video).toEqual({
      url: "https://video.twimg.com/720.mp4",
      poster: "https://pbs.twimg.com/thumb.jpg",
      durationMs: 15400,
      width: 720,
      height: 1280,
    });
    expect(v.stats.likes).toBe(12000);
    expect(v.stats.views).toBe(900000);
  });

  it("resolves retweets to the original and skips tweets without video", () => {
    const rt = tweet({ id: "5", retweeted_tweet: tweet({ id: "77" }) });
    expect(toVideo(rt)?.id).toBe("77");
    expect(toVideo(tweet({ extendedEntities: { media: [{ type: "photo" }] } }))).toBeNull();
  });

  it("reports tweets without media fields as missing so they can be looked up", () => {
    const page = parseSearchPage({
      tweets: [tweet(), tweet(), tweet({ id: "2", extendedEntities: undefined })],
      has_next_page: true,
      next_cursor: "c1",
    });
    expect(page.videos).toHaveLength(1);
    expect(page.missing).toHaveLength(1);
    expect(page.nextCursor).toBe("c1");
    expect(
      parseSearchPage({ tweets: [], has_next_page: false, next_cursor: "" }).nextCursor,
    ).toBeNull();
    expect(parseSearchPage(null).videos).toEqual([]);
  });

  it("builds video info from fxtwitter", () => {
    const fx = fxVideo({
      tweet: {
        media: {
          videos: [
            {
              type: "video",
              url: "https://video.twimg.com/a.mp4",
              thumbnail_url: "https://pbs/t.jpg",
              width: 1280,
              height: 720,
              duration: 12.5,
            },
          ],
        },
      },
    });
    expect(fx).toEqual({
      url: "https://video.twimg.com/a.mp4",
      poster: "https://pbs/t.jpg",
      durationMs: 12500,
      width: 1280,
      height: 720,
    });
    expect(toVideo(tweet({ extendedEntities: undefined }), fx)?.video.url).toBe(
      "https://video.twimg.com/a.mp4",
    );
    expect(fxVideo({})).toBeNull();
  });

  it("builds safe queries", () => {
    expect(trendingQuery("24h", 1_700_000_000_000)).toBe(
      "filter:native_video min_faves:1500 -filter:replies -filter:retweets since_time:1699913600",
    );
    expect(searchQuery("  cats \n dogs ")).toBe(
      "cats dogs filter:native_video -filter:replies -filter:retweets",
    );
    expect(searchQuery("   ")).toBeNull();
    expect(searchQuery("x".repeat(300))!.startsWith("x".repeat(100) + " ")).toBe(true);
    expect(searchKey(" Cats  Dogs")).toBe("search:cats dogs");
  });

  it("validates range and sort", () => {
    expect(parseRange("7d")).toBe("7d");
    expect(parseRange("bogus")).toBe("24h");
    expect(parseSort("views")).toBe("views");
    expect(parseSort(null)).toBe("trending");
  });

  it("ranks fresh fast videos above old ones when trending", () => {
    const now = Date.parse("2024-12-10T12:00:00Z");
    const old = {
      ...toVideo(
        tweet({ id: "1", createdAt: "Mon Dec 09 12:00:00 +0000 2024", likeCount: 20000 }),
      )!,
    };
    const fresh = {
      ...toVideo(tweet({ id: "2", createdAt: "Tue Dec 10 11:00:00 +0000 2024", likeCount: 8000 }))!,
    };
    expect(sortVideos([old, fresh], "trending", now).map((v) => v.id)).toEqual(["2", "1"]);
    expect(sortVideos([fresh, old], "likes", now).map((v) => v.id)).toEqual(["1", "2"]);
    expect(sortVideos([old, fresh], "latest", now).map((v) => v.id)).toEqual(["2", "1"]);
  });

  it("lets twitpic votes lift a video in the trending sort", () => {
    const now = Date.parse("2024-12-10T12:00:00Z");
    const a = toVideo(tweet({ id: "1", likeCount: 1000 }))!;
    const b = { ...toVideo(tweet({ id: "2", likeCount: 900 }))!, votes: 10 };
    expect(sortVideos([a, b], "trending", now).map((v) => v.id)).toEqual(["2", "1"]);
    expect(isVoterId("3f2a1c4e-1111-4a2b-9c3d-123456789abc")).toBe(true);
    expect(isVoterId("nope")).toBe(false);
  });

  it("never writes votes when upserting, and reads them back", () => {
    const v = toVideo(tweet())!;
    expect("vote_count" in toRow(v)).toBe(false);
    expect(fromRow({ ...toRow(v), vote_count: 7 }).votes).toBe(7);
  });

  it("round-trips through a database row", () => {
    const v = toVideo(tweet()) as Video;
    expect(fromRow(toRow(v))).toEqual(v);
    expect(cleanText("hi https://t.co/x1")).toBe("hi");
  });
});

describe("coins and credit guard", () => {
  it("bills TwitterAPI.io credits per tweet with a minimum", () => {
    expect(creditsFor(0)).toBe(15);
    expect(creditsFor(3)).toBe(45);
    expect(creditsFor(20)).toBe(300);
  });
  it("defaults: daily refreshes, 100 free searches, coin prices", () => {
    for (const r of Object.values(DEFAULT_LIMITS.ranges)) expect(r.refreshMin).toBe(1440);
    expect(DEFAULT_LIMITS.searchCost).toBe(1);
    expect(DEFAULT_LIMITS.refreshCost).toBe(2);
    expect(DEFAULT_LIMITS.freeSearchesPerDay).toBe(100);
    expect(DEFAULT_LIMITS.dailyCreditCap).toBe(200_000);
    expect(DEFAULT_LIMITS.packs.map((p) => [p.coins, p.cents])).toEqual([
      [50, 99],
      [300, 499],
    ]);
    expect(findPack(DEFAULT_LIMITS.packs, "large")?.coins).toBe(300);
    expect(findPack(DEFAULT_LIMITS.packs, "free")).toBeNull();
  });
  it("reads admin limits safely", () => {
    expect(parseLimits(null)).toEqual(DEFAULT_LIMITS);
    expect(parseLimits({ bogus: 1 })).toEqual(DEFAULT_LIMITS);
    const l = parseLimits({
      dailyCreditCap: "500000",
      freeSearchesPerDay: -5,
      searchCost: 0,
      refreshCost: 9999,
      paused: true,
      ranges: { live: { refreshMin: 1, pages: 50 }, "7d": { minFaves: 2000 } },
      packs: [
        { id: "Big", coins: 1000, cents: 10 },
        { id: "big", coins: 5, cents: 500 },
        { id: "bad id!", coins: 1, cents: 99 },
      ],
    });
    expect(l.dailyCreditCap).toBe(500_000);
    expect(l.freeSearchesPerDay).toBe(0);
    expect(l.searchCost).toBe(0);
    expect(l.refreshCost).toBe(1000);
    expect(l.paused).toBe(true);
    expect(l.ranges.live).toEqual({ refreshMin: 5, pages: 10, minFaves: 300 });
    expect(l.ranges["7d"].minFaves).toBe(2000);
    expect(l.ranges["24h"]).toEqual(DEFAULT_LIMITS.ranges["24h"]);
    // Duplicate and malformed ids dropped; Stripe's $0.50 minimum enforced.
    expect(l.packs).toEqual([{ id: "big", coins: 1000, cents: 50 }]);
    expect(parseLimits({ packs: [] }).packs).toEqual(DEFAULT_LIMITS.packs);
  });
  it("uses the admin's like threshold in the trending query", () => {
    expect(trendingQuery("live", 1_700_000_000_000, 42)).toContain("min_faves:42 ");
  });
  it("only sends buyers back to known sites", () => {
    expect(isAllowedOrigin("https://twitpic.lovable.app")).toBe(true);
    expect(isAllowedOrigin("http://localhost:5173")).toBe(true);
    expect(isAllowedOrigin("https://evil.com")).toBe(false);
    expect(isAllowedOrigin("https://lovable.app.evil.com")).toBe(false);
    expect(isAllowedOrigin("http://twitpic.lovable.app")).toBe(false);
    expect(isAllowedOrigin("https://twitpic.com", ["https://twitpic.com"])).toBe(true);
    expect(isAllowedOrigin(null)).toBe(false);
  });
  it("recognises Stripe Checkout session ids", () => {
    expect(isCheckoutSessionId("cs_test_a1B2c3D4e5F6g7")).toBe(true);
    expect(isCheckoutSessionId("cs_live_a1B2c3D4e5F6g7")).toBe(true);
    expect(isCheckoutSessionId("cs_test_../../x")).toBe(false);
    expect(isCheckoutSessionId(42)).toBe(false);
  });
});

describe("admin account", () => {
  it("requires a 10+ character password and a 4-8 digit PIN", () => {
    expect(passwordProblem("short")).not.toBeNull();
    expect(passwordProblem("long enough pass")).toBeNull();
    expect(pinProblem("123")).not.toBeNull();
    expect(pinProblem("12a4")).not.toBeNull();
    expect(pinProblem("123456")).toBeNull();
    expect(pinProblem(1234)).not.toBeNull();
  });
  it("hashes with a salt and verifies", async () => {
    const h = await hashSecret("correct horse", 1000);
    expect(h).toMatch(/^pbkdf2\$1000\$/);
    expect(h).not.toBe(await hashSecret("correct horse", 1000));
    expect(await verifySecret("correct horse", h)).toBe(true);
    expect(await verifySecret("wrong horse", h)).toBe(false);
    expect(await verifySecret("x", "garbage")).toBe(false);
  });
  it("makes unguessable session tokens and stores only their hash", async () => {
    const a = await newSessionToken();
    const b = await newSessionToken();
    expect(a.token).not.toBe(b.token);
    expect(a.token.length).toBeGreaterThanOrEqual(40);
    expect(a.hash).toBe(await tokenHash(a.token));
    expect(a.hash).not.toContain(a.token);
  });
});
