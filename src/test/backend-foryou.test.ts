import { describe, expect, it } from "vitest";
import {
  eventDelta,
  keywords,
  matchScore,
  parseEvents,
  queryFeatures,
  rankForYou,
  tasteDeltas,
  videoFeatures,
  type Video,
} from "../../backend/twitpic-api/parse.ts";

const NOW = Date.parse("2026-12-08T12:00:00Z");
const vid = (id: string, handle: string, text: string, likes = 1000, hoursAgo = 5): Video => ({
  id,
  url: `https://x.com/${handle}/status/${id}`,
  text,
  author: { handle, name: handle, avatar: null, verified: false },
  video: {
    url: `https://video.twimg.com/${id}.mp4`,
    poster: null,
    durationMs: 10000,
    width: 720,
    height: 1280,
  },
  stats: { likes, retweets: 0, replies: 0, quotes: 0, views: 0, bookmarks: 0 },
  lang: "en",
  sensitive: false,
  votes: 0,
  createdAt: new Date(NOW - hoursAgo * 3600_000).toISOString(),
});

describe("events", () => {
  it("keeps valid events only", () => {
    const e = parseEvents([
      { kind: "like", id: "123" },
      { kind: "like" },
      { kind: "nope", id: "1" },
      { kind: "search", q: "  goals  " },
      { kind: "search" },
      { kind: "watch", id: "5", value: 99 },
    ]);
    expect(e.map((x) => x.kind)).toEqual(["like", "search", "watch"]);
    expect(e[1]!.q).toBe("goals");
    expect(e[2]!.value).toBe(20);
  });

  it("weighs signals", () => {
    const d = (kind: "watch" | "skip" | "like" | "share", value: number | null = null) =>
      eventDelta({ kind, id: "1", value, q: null });
    expect(d("share")).toBeGreaterThan(d("like"));
    expect(d("watch", 2)).toBeGreaterThan(d("watch", 1));
    expect(d("watch", 0.2)).toBe(0);
    expect(d("skip")).toBeLessThan(0);
  });
});

describe("features", () => {
  it("extracts author, hashtags and keywords", () => {
    const f = videoFeatures({
      text: "Insane goal from Messi! #football #messi https://t.co/x",
      author: { handle: "ESPN" },
    });
    expect(f).toContain("a:espn");
    expect(f).toContain("h:football");
    expect(f).toContain("k:insane");
    expect(f).toContain("k:messi");
    expect(f).not.toContain("k:from");
    expect(keywords("the video that https://t.co/abc")).toEqual([]);
    expect(queryFeatures("@NBA dunks")).toEqual(["a:nba", "k:dunks"]);
  });

  it("sums deltas per feature", () => {
    const m = tasteDeltas(
      [
        { kind: "like", id: "1", value: null, q: null },
        { kind: "like", id: "1", value: null, q: null },
      ],
      () => ["a:x", "h:y"],
    );
    expect(m.get("a:x")).toBe(6);
    expect(m.get("h:y")).toBeCloseTo(3.6);
  });
});

describe("rankForYou", () => {
  it("ranks by popularity without a taste", () => {
    const out = rankForYou([vid("1", "a", "x", 10), vid("2", "b", "y", 100000)], new Map(), {
      nowMs: NOW,
      limit: 2,
    });
    expect(out.map((v) => v.id)).toEqual(["2", "1"]);
  });

  it("lifts matching videos and limits author runs", () => {
    const vids = [
      vid("1", "cats", "cat #cats", 500),
      vid("2", "cats", "cat #cats", 400),
      vid("3", "cats", "cat #cats", 300),
      vid("4", "news", "politics", 50000),
    ];
    const taste = new Map([["a:cats", 20]]);
    const out = rankForYou(vids, taste, { nowMs: NOW, limit: 4, explore: 0, random: () => 1 });
    expect(out[0]!.author.handle).toBe("cats");
    expect(out.slice(0, 3).filter((v) => v.author.handle === "cats").length).toBe(2);
    expect(out).toHaveLength(4);
    expect(matchScore(["a:cats"], taste)).toBeGreaterThan(2.5);
    expect(matchScore(["a:cats"], new Map([["a:cats", -50]]))).toBe(0.25);
  });

  it("gives exploration slots to unmatched popular videos", () => {
    const vids = [
      vid("1", "cats", "cat", 500),
      vid("2", "cats2", "cat", 400),
      vid("3", "news", "x", 50000),
    ];
    const taste = new Map([
      ["a:cats", 20],
      ["a:cats2", 20],
    ]);
    const out = rankForYou(vids, taste, { nowMs: NOW, limit: 3, explore: 1, random: () => 0 });
    expect(out[0]!.id).toBe("3");
  });
});
