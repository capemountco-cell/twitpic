import { describe, expect, it } from "vitest";
import { compact, duration, timeAgo } from "@/lib/twitpic/format";
import {
  addHistory,
  clearHistory,
  parseLibrary,
  setVoted,
  toggleSaved,
} from "@/lib/twitpic/library";
import { mergeFeed } from "@/lib/twitpic/merge";
import { feedURL } from "@/lib/twitpic/api";
import { pickActive } from "@/lib/twitpic/preview";
import {
  DEFAULT_SETTINGS,
  ageChoice,
  canWatch,
  chooseContent,
  contentFooter,
  contentKey,
  contentParams,
  parseSettings,
} from "@/lib/twitpic/settings";
import type { Video } from "@/lib/twitpic/types";

const v = (id: string, likes = 1): Video => ({
  id,
  url: `https://x.com/a/status/${id}`,
  text: "",
  author: { handle: "a", name: "A", avatar: null, verified: false },
  video: {
    url: `https://video.twimg.com/${id}.mp4`,
    poster: null,
    durationMs: null,
    width: null,
    height: null,
  },
  stats: { likes, retweets: 0, replies: 0, quotes: 0, views: 0, bookmarks: 0 },
  lang: null,
  sensitive: false,
  createdAt: "2024-12-10T00:00:00.000Z",
  votes: 0,
});

describe("format", () => {
  it("compacts numbers", () => {
    expect(compact(999)).toBe("999");
    expect(compact(1000)).toBe("1K");
    expect(compact(1250)).toBe("1.2K");
    expect(compact(123_456)).toBe("123K");
    expect(compact(1_250_000)).toBe("1.2M");
    expect(compact(-3)).toBe("0");
  });
  it("formats durations", () => {
    expect(duration(83_000)).toBe("1:23");
    expect(duration(3_723_000)).toBe("1:02:03");
    expect(duration(null)).toBe("");
  });
  it("formats relative times", () => {
    const now = Date.parse("2024-12-10T12:00:00Z");
    expect(timeAgo("2024-12-10T11:59:30Z", now)).toBe("now");
    expect(timeAgo("2024-12-10T11:55:00Z", now)).toBe("5m");
    expect(timeAgo("2024-12-10T09:00:00Z", now)).toBe("3h");
    expect(timeAgo("2024-12-08T12:00:00Z", now)).toBe("2d");
    expect(timeAgo("2024-11-01T12:00:00Z", now)).toBe("Nov 1");
  });
});

describe("library", () => {
  it("toggles saved videos", () => {
    let lib = parseLibrary(null);
    lib = toggleSaved(lib, v("1"));
    lib = toggleSaved(lib, v("2"));
    expect(lib.saved.map((e) => e.video.id)).toEqual(["2", "1"]);
    lib = toggleSaved(lib, v("1"));
    expect(lib.saved.map((e) => e.video.id)).toEqual(["2"]);
  });
  it("keeps history unique, newest first, and clears it", () => {
    let lib = parseLibrary(null);
    for (const id of ["1", "2", "1"]) lib = addHistory(lib, v(id));
    expect(lib.history.map((e) => e.video.id)).toEqual(["1", "2"]);
    expect(clearHistory(lib).history).toEqual([]);
  });
  it("records thumbs-up votes once per video", () => {
    let lib = parseLibrary(null);
    lib = setVoted(lib, "1", true);
    lib = setVoted(lib, "1", true);
    expect(lib.voted).toEqual(["1"]);
    expect(setVoted(lib, "1", false).voted).toEqual([]);
  });
  it("survives corrupt storage", () => {
    expect(parseLibrary("{not json")).toEqual({ saved: [], history: [], voted: [] });
    expect(parseLibrary(JSON.stringify({ saved: [{ bad: 1 }], history: "x" }))).toEqual({
      saved: [],
      history: [],
      voted: [],
    });
  });
});

describe("feed", () => {
  it("merges new videos after the ones on screen", () => {
    const { list, added } = mergeFeed([v("1"), v("2")], [v("3"), v("2", 99)]);
    expect(list.map((x) => x.id)).toEqual(["1", "2", "3"]);
    expect(list[1]!.stats.likes).toBe(99);
    expect(added).toBe(1);
  });
  it("builds feed URLs", () => {
    const safe = { sensitive: "hide", adult: "hide" } as const;
    const u = new URL(feedURL({ range: "3d", sort: "views", offset: 30, content: safe }));
    expect(u.searchParams.get("action")).toBe("feed");
    expect(u.searchParams.get("range")).toBe("3d");
    expect(u.searchParams.get("offset")).toBe("30");
    expect(u.searchParams.has("safe")).toBe(false);
    expect(u.searchParams.has("adult")).toBe(false);
    const all = new URL(
      feedURL({ range: "24h", sort: "trending", content: { sensitive: "show", adult: "show" } }),
    );
    expect(all.searchParams.get("safe")).toBe("0");
    expect(all.searchParams.get("adult")).toBe("show");
    const only = new URL(
      feedURL({ range: "24h", sort: "trending", content: { sensitive: "only", adult: "hide" } }),
    );
    expect(only.searchParams.get("safe")).toBe("only");
    expect(only.searchParams.has("adult")).toBe(false);
  });
});

describe("playback settings", () => {
  it("defaults to autoplay previews, sound off and no On X button", () => {
    expect(parseSettings(null)).toEqual({
      autoplayPreviews: true,
      soundOnOpen: false,
      tallOnly: false,
      showOnX: false,
      sensitive: "hide",
      adult: "hide",
      age: "unasked",
      people: "all",
      memes: "show",
      violence: "show",
      ads: "hide",
      pairing: "straight",
    });
    expect(parseSettings("{oops")).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings(JSON.stringify({ autoplayPreviews: false, soundOnOpen: "x" }))).toEqual({
      autoplayPreviews: false,
      soundOnOpen: false,
      tallOnly: false,
      showOnX: false,
      sensitive: "hide",
      adult: "hide",
      age: "unasked",
      people: "all",
      memes: "show",
      violence: "show",
      ads: "hide",
      pairing: "straight",
    });
  });
});

describe("content settings and age gate", () => {
  it("reads stored choices and ignores bad ones", () => {
    const s = parseSettings(JSON.stringify({ sensitive: "only", adult: "nope", age: "minor" }));
    expect([s.sensitive, s.adult, s.age]).toEqual(["only", "hide", "minor"]);
  });
  it("turns everything on for adults and keeps safe videos only otherwise", () => {
    expect(ageChoice("adult")).toEqual({ age: "adult", sensitive: "show", adult: "show" });
    expect(ageChoice("minor")).toEqual({ age: "minor", sensitive: "hide", adult: "hide" });
  });
  it("keeps only one row on Only", () => {
    expect(chooseContent("adult", "only", { sensitive: "only", adult: "hide" })).toEqual({
      sensitive: "show",
      adult: "only",
    });
    expect(chooseContent("sensitive", "hide", { sensitive: "show", adult: "only" })).toEqual({
      sensitive: "hide",
      adult: "only",
    });
  });
  it("maps the choice to API parameters", () => {
    expect(contentParams({ sensitive: "hide", adult: "hide" })).toEqual({});
    expect(contentParams({ sensitive: "show", adult: "only" })).toEqual({
      safe: "0",
      adult: "only",
    });
  });
  it("says what shows", () => {
    expect(contentFooter({ sensitive: "hide", adult: "hide" })).toMatch(/Safe videos only/);
    expect(contentFooter({ sensitive: "show", adult: "show" })).toMatch(/Everything shows/);
    expect(contentFooter({ sensitive: "show", adult: "only" })).toMatch(/Only 18\+/);
  });
  it("hides linked videos the viewer filters out", () => {
    const safe = { sensitive: "hide", adult: "hide" } as const;
    const all = { sensitive: "show", adult: "show" } as const;
    expect(canWatch({ sensitive: false }, safe)).toBe(true);
    expect(canWatch({ sensitive: true, adult: false }, safe)).toBe(false);
    expect(canWatch({ sensitive: true, adult: true }, safe)).toBe(false);
    expect(canWatch({ sensitive: true, adult: true }, all)).toBe(true);
    expect(canWatch({ sensitive: true }, { sensitive: "show", adult: "hide" })).toBe(false);
    expect(canWatch({ sensitive: true, adult: false }, { sensitive: "show", adult: "hide" })).toBe(
      true,
    );
  });
});

describe("grid preview picker", () => {
  const vp = { width: 390, height: 844 };
  const box = (left: number, top: number) => ({ left, top, right: left + 173, bottom: top + 307 });
  it("plays the visible tile nearest the centre", () => {
    const boxes = new Map([
      ["a", box(16, 120)],
      ["b", box(16, 300)],
      ["c", box(190, 300)],
    ]);
    expect(pickActive(boxes, vp)).toBe("c");
  });
  it("skips tiles that are mostly off screen", () => {
    expect(pickActive(new Map([["cut", box(100, 700)]]), vp)).toBeNull();
    expect(pickActive(new Map(), vp)).toBeNull();
  });
});

import { daysLeft, packOffers, recommendedOffer } from "@/lib/twitpic/coins";

describe("coin packs", () => {
  it("labels popular and best value, with savings per coin", () => {
    const o = packOffers([
      { id: "small", coins: 50, cents: 99 },
      { id: "large", coins: 300, cents: 499 },
      { id: "xl", coins: 800, cents: 1199 },
      { id: "max", coins: 2000, cents: 2499 },
    ]);
    expect(o.map((x) => x.tag)).toEqual([null, "Most popular", null, "Best value"]);
    expect(o[0]!.save).toBe(0);
    expect(o[1]!.full).toBe(594);
    expect(o[1]!.save).toBe(16);
    expect(o[3]!.save).toBe(37);
  });
  it("estimates days left at the current pace", () => {
    expect(daysLeft(74, 5)).toBe(14);
    expect(daysLeft(74, 0)).toBeNull();
  });
});

describe("people filter settings", () => {
  it("adds people to the API params and cache key only when filtering", () => {
    expect(contentParams({ sensitive: "hide", adult: "hide", people: "all" })).toEqual({});
    expect(
      contentParams({ sensitive: "hide", adult: "hide", memes: "hide", violence: "show" }),
    ).toEqual({ memes: "hide" });
    expect(contentParams({ sensitive: "show", adult: "show", people: "female" })).toEqual({
      safe: "0",
      adult: "show",
      people: "female",
    });
    expect(contentKey({ sensitive: "hide", adult: "hide" })).toBe("hide-hide");
    expect(contentKey({ sensitive: "hide", adult: "hide", people: "male" })).toBe("hide-hide-male");
  });
  it("keeps a saved filter and defaults to everyone", () => {
    expect(parseSettings(null).people).toBe("all");
    expect(parseSettings('{"people":"male"}').people).toBe("male");
    expect(parseSettings('{"people":"robots"}').people).toBe("all");
  });
});

describe("recommendedOffer", () => {
  const offers = packOffers([
    { id: "s", coins: 100, cents: 199 },
    { id: "m", coins: 300, cents: 499 },
    { id: "l", coins: 1200, cents: 1499 },
    { id: "xl", coins: 3000, cents: 2999 },
  ]);
  it("keeps the most popular pack when it covers what's needed", () => {
    expect(recommendedOffer(offers, 0)?.id).toBe("m");
    expect(recommendedOffer(offers, 2)?.id).toBe("m");
  });
  it("picks the smallest pack that covers a bigger cost", () => {
    expect(recommendedOffer(offers, 1000)?.id).toBe("l");
    expect(recommendedOffer(offers, 1500)?.id).toBe("xl");
  });
  it("falls back to the largest pack", () => {
    expect(recommendedOffer(offers, 99999)?.id).toBe("xl");
  });
});
