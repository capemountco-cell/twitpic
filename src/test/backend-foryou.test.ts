import { describe, expect, it } from "vitest";
import {
  eventDelta,
  keywords,
  matchScore,
  notRepeatsOf,
  parseLookAnswer,
  parseEvents,
  queryFeatures,
  kindAffinity,
  rankForYou,
  relatedCount,
  spacedOutAuthors,
  spreadStories,
  tasteDeltas,
  videoFeatures,
  type Video,
  STORY_GAP,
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

  it("lifts matching videos and repeats an author on a page only when nothing else is left", () => {
    const vids = [
      vid("1", "cats", "cat #cats", 500),
      vid("2", "cats", "cat #cats", 400),
      vid("3", "kitty", "cat #cats", 300),
      vid("4", "news", "politics", 50000),
    ];
    const taste = new Map([
      ["a:cats", 20],
      ["h:cats", 10],
    ]);
    const out = rankForYou(vids, taste, { nowMs: NOW, limit: 4, explore: 0, random: () => 1 });
    expect(out[0]!.author.handle).toBe("cats");
    expect(out.slice(0, 3).filter((v) => v.author.handle === "cats")).toHaveLength(1);
    expect(out.map((v) => v.id)).toContain("3");
    // The feed never ends early: the author's second video fills the last slot.
    expect(out[3]!.author.handle).toBe("cats");
    expect(matchScore(["a:cats"], taste)).toBeGreaterThan(2.5);
    expect(matchScore(["a:cats"], new Map([["a:cats", -50]]))).toBe(0.25);
  });

  it("keeps unrelated videos out while related ones remain, and disliked ones until the very end", () => {
    const vids = [
      vid("1", "cats", "kitten", 500),
      vid("2", "kitty", "kitten", 400),
      vid("3", "news", "politics", 90000),
      vid("4", "spam", "boring", 90000),
    ];
    const taste = new Map([
      ["k:kitten", 30],
      ["a:spam", -20],
    ]);
    const top2 = rankForYou(vids, taste, { nowMs: NOW, limit: 2, random: () => 1 });
    expect(top2.map((v) => v.id).sort()).toEqual(["1", "2"]);
    const all = rankForYou(vids, taste, { nowMs: NOW, limit: 4, random: () => 1 });
    expect(all.map((v) => v.id)).toHaveLength(4);
    expect(all[3]!.id).toBe("4");
  });

  it("puts blocked authors last, only when nothing else is left", () => {
    const out = rankForYou([vid("1", "a", "x"), vid("2", "b", "y")], new Map(), {
      nowMs: NOW,
      limit: 2,
      blocked: new Set(["a"]),
    });
    expect(out.map((v) => v.id)).toEqual(["2", "1"]);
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

describe("kind of video as taste", () => {
  it("adds the kind and who it shows", () => {
    const f = videoFeatures({
      text: "x",
      author: { handle: "a" },
      sensitive: true,
      adult: true,
      people: "female",
    });
    expect(f).toContain("c:adult");
    expect(
      videoFeatures({ text: "x", author: { handle: "a" }, sensitive: false, suggestive: true }),
    ).toEqual(expect.arrayContaining(["c:general", "c:suggestive"]));
    expect(f).toContain("p:female");
    expect(videoFeatures({ text: "x", author: { handle: "a" }, sensitive: false })).toContain(
      "c:general",
    );
  });

  it("learns the kind from likes, and skips barely count against it", () => {
    const like = tasteDeltas([{ kind: "like", id: "1", value: null, q: null }], () => ["c:adult"]);
    const skip = tasteDeltas([{ kind: "skip", id: "1", value: null, q: null }], () => ["c:adult"]);
    expect(like.get("c:adult")).toBeCloseTo(1.5);
    expect(skip.get("c:adult")).toBeCloseTo(-0.06);
  });

  it("fills the page with the liked kind, from many different accounts", () => {
    const adult = (id: string, h: string) => ({
      ...vid(id, h, "random caption " + id, 100),
      sensitive: true,
      adult: true,
    });
    const general = (id: string, h: string) => ({
      ...vid(id, h, "news " + id, 90000),
      sensitive: false,
    });
    const vids = [adult("1", "a"), adult("2", "b"), general("3", "c"), adult("4", "d")];
    const taste = new Map([
      ["c:adult", 40],
      ["c:general", -10],
    ]);
    const out = rankForYou(vids, taste, { nowMs: NOW, limit: 4, random: () => 1 });
    expect(
      out
        .slice(0, 3)
        .map((v) => v.id)
        .sort(),
    ).toEqual(["1", "2", "4"]);
    // The disliked kind only fills what's left, so the feed doesn't end.
    expect(out[3]!.id).toBe("3");
    expect(relatedCount(vids, taste)).toBe(3);
  });
});

describe("visual tags", () => {
  it("keeps only known tags from the look answer", () => {
    const a = parseLookAnswer(
      '{"people":"female","tags":["Bedroom","full body","made-up","bedroom","lingerie"]}',
    );
    expect(a.people).toBe("female");
    expect(a.tags).toEqual(["bedroom", "full-body", "lingerie"]);
    expect(parseLookAnswer("I can't help with that").people).toBeNull();
  });

  it("makes tags taste features that likes teach", () => {
    const f = videoFeatures({ text: "x", author: { handle: "a" }, tags: ["bedroom", "lingerie"] });
    expect(f).toEqual(expect.arrayContaining(["v:bedroom", "v:lingerie"]));
    const m = tasteDeltas([{ kind: "like", id: "1", value: null, q: null }], () => ["v:bedroom"]);
    expect(m.get("v:bedroom")).toBeCloseTo(1.2);
  });
});

describe("spacing and repeats", () => {
  const min = 60_000;
  it("allows 3 per 30 minutes, 8 minutes apart", () => {
    const at = (m: number) => NOW - m * min;
    expect([...spacedOutAuthors([{ handle: "A", atMs: at(5) }], NOW)]).toEqual(["a"]);
    expect(spacedOutAuthors([{ handle: "a", atMs: at(12) }], NOW).size).toBe(0);
    const three = [at(25), at(18), at(10)].map((atMs) => ({ handle: "a", atMs }));
    expect(spacedOutAuthors(three, NOW).has("a")).toBe(true);
    expect(spacedOutAuthors(three.slice(0, 2), NOW).has("a")).toBe(false);
    expect(spacedOutAuthors([{ handle: "a", atMs: at(40) }], NOW).size).toBe(0);
  });

  it("drops re-posts of seen videos", () => {
    const seen = vid("1", "a", "x");
    seen.video.url = "https://video.twimg.com/ext_tw_video/777/pu/vid/a.mp4";
    const repost = vid("2", "b", "y");
    repost.video.url = "https://video.twimg.com/ext_tw_video/777/pu/vid/b.mp4";
    const fresh = vid("3", "c", "z");
    fresh.video.durationMs = 23456;
    expect(notRepeatsOf([repost, fresh], [seen]).map((v) => v.id)).toEqual(["3"]);
  });
});

describe("story spacing", () => {
  // Filler posts about other things, so the story's words are rare among the candidates.
  const filler = Array.from({ length: 30 }, (_, i) =>
    vid(`f${i}`, `f${i}`, `random clip number ${i} about topic${i}`),
  );
  const ids = (vs: Video[]) => vs.map((v) => v.id);

  it("keeps fan re-cuts of the same moment apart", () => {
    const a = vid("a", "fan1", 'gehlee: "potpot gising" jeo: "HEY, HEY" #JEOLEE');
    const b = vid("b", "fan2", "jeo: i'll sleep muna gehlee ah! gehlee: *ginising*");
    const c = vid("c", "fan3", "JEO HUMIGA SA TABI NI GEHLEE #JEOLEE");
    const out = spreadStories([a, b, c, ...filler], [], 9);
    const pos = (id: string) => ids(out).indexOf(id);
    expect(pos("a")).toBe(0);
    expect(pos("b")).toBeGreaterThanOrEqual(STORY_GAP);
    expect(pos("c") - pos("b")).toBeGreaterThanOrEqual(STORY_GAP);
    expect(out).toHaveLength(9);
  });

  it("counts the videos the viewer already has", () => {
    const before = [vid("x", "fan9", "gehlee and jeo #JEOLEE")];
    const a = vid("a", "fan1", "#JEOLEE moment");
    const out = spreadStories([a, ...filler], before, 4);
    // The viewer's last video counts as just before slot 0.
    expect(ids(out).indexOf("a")).toBeGreaterThanOrEqual(STORY_GAP);
  });

  it("leaves unrelated videos in their ranked order", () => {
    expect(ids(spreadStories(filler, [], 5))).toEqual(ids(filler.slice(0, 5)));
  });
});

import { coinUsage, DEFAULT_LIMITS } from "../../backend/twitpic-api/parse";

describe("coin usage", () => {
  const now = Date.parse("2026-12-08T12:00:00Z");
  const at = (h: number) => new Date(now - h * 3_600_000).toISOString();
  it("counts paid searches and refreshes, net of refunds", () => {
    const u = coinUsage(
      [
        { delta: -1, reason: "search: cats", created_at: at(1) },
        { delta: -1, reason: "search: f1", created_at: at(30) },
        { delta: 1, reason: "refund: search failed", created_at: at(30) },
        { delta: -2, reason: "refresh: 24h", created_at: at(50) },
        { delta: 300, reason: "purchase: large", created_at: at(60) },
        { delta: -1, reason: "search: old", created_at: at(24 * 9) },
      ],
      now,
      300,
    );
    expect(u).toEqual({ searches: 1, refreshes: 1, spent: 3, perDay: 1.0, lastTopUp: 300 });
  });
  it("is zero for a new device", () => {
    expect(coinUsage([], now)).toEqual({
      searches: 0,
      refreshes: 0,
      spent: 0,
      perDay: 0,
      lastTopUp: 0,
    });
  });
  it("offers four packs by default", () => {
    expect(DEFAULT_LIMITS.packs.map((p) => p.coins)).toEqual([50, 300, 800, 2000]);
  });
});

describe("kind affinity", () => {
  it("boosts the kind a viewer engages with by rate, even when taste weights are maxed out", () => {
    const k = kindAffinity({
      adult: { shown: 117, engaged: 63 },
      general: { shown: 1700, engaged: 120 },
    });
    expect(k.adult).toBeGreaterThan(3);
    expect(k.general).toBeLessThan(1);
    expect(kindAffinity({ adult: { shown: 5, engaged: 5 } }).adult).toBe(1);
  });

  it("ranks the preferred kind first when both kinds match the taste", () => {
    const adult = (id: string, h: string) => ({
      ...vid(id, h, "caption " + id, 100),
      sensitive: true,
      adult: true,
    });
    const general = (id: string, h: string) => ({
      ...vid(id, h, "news " + id, 90000),
      sensitive: false,
    });
    const vids = [general("1", "a"), general("2", "b"), adult("3", "c"), adult("4", "d")];
    const taste = new Map([
      ["c:adult", 50],
      ["c:general", 50],
    ]);
    const out = rankForYou(vids, taste, {
      nowMs: NOW,
      limit: 4,
      random: () => 1,
      kindBoost: { adult: 3.5, general: 0.4 },
    });
    expect(
      out
        .slice(0, 2)
        .map((v) => v.id)
        .sort(),
    ).toEqual(["3", "4"]);
    // The other kind still fills the page when nothing else is left, instead of repeats.
    expect(out).toHaveLength(4);
  });
});
