import { describe, expect, it } from "vitest";
import { weekIntro, weekLabel, whyItBlewUp } from "@/lib/twitpic/article";
import { median, parseWeek, weekEnd, weekStart } from "../../backend/twitpic-api/parse.ts";
import type { Video } from "@/lib/twitpic/types";

const v = (stats: Partial<Video["stats"]>, durationMs: number | null = 30000): Video => ({
  id: "1",
  url: "https://x.com/a/status/1",
  text: "clip",
  author: { handle: "a", name: "A", avatar: null, verified: false },
  video: { url: "u", poster: null, durationMs, width: null, height: null },
  stats: { likes: 0, retweets: 0, replies: 0, quotes: 0, views: 0, bookmarks: 0, ...stats },
  lang: null,
  sensitive: false,
  createdAt: "2026-12-08T00:00:00.000Z",
  votes: 0,
});
const base = { likeRate: 0.01, repostRate: 0.1, likes: 10000, count: 50 };

describe("weeks", () => {
  it("finds Mondays", () => {
    expect(weekStart(new Date("2026-12-10T12:00:00Z"))).toBe("2026-12-07");
    expect(weekStart(new Date("2026-12-13T23:00:00Z"))).toBe("2026-12-07");
    expect(parseWeek("2026-12-07")).toBe("2026-12-07");
    expect(parseWeek("2026-12-08")).toBeNull();
    expect(weekEnd("2026-12-07")).toBe("2026-12-14");
    expect(median([3, 1, 2])).toBe(2);
  });
  it("labels weeks", () => {
    expect(weekLabel("2026-12-07")).toBe("Dec 7–13, 2026");
    expect(weekLabel("2026-11-30")).toBe("Nov 30 – Dec 6, 2026");
    expect(weekLabel("2025-12-29")).toBe("Dec 29, 2025 – Jan 4, 2026");
  });
});

describe("why it blew up", () => {
  it("says what stood out, from the counts", () => {
    const why = whyItBlewUp(
      v({ likes: 50000, views: 1000000, retweets: 20000, replies: 6000 }, 10000),
      base,
    );
    expect(why.join(" ")).toMatch(/1 in 20 people/);
    expect(why.join(" ")).toMatch(/4× as many per like/);
    expect(why.join(" ")).toMatch(/6K replies/);
    expect(why.join(" ")).toMatch(/10 seconds/);
    expect(why.join(" ")).toMatch(/5× what the week's typical/);
  });
  it("always says something", () => {
    expect(whyItBlewUp(v({ likes: 10000, views: 1000000 }), base)).toHaveLength(1);
  });
  it("opens with the totals", () => {
    expect(weekIntro("2026-12-07", [v({ likes: 1500, views: 20000 })], true)).toMatch(
      /These 1, posted Dec 7–13, 2026, pulled in 1.5K likes and 20K views.*updates until Sunday/,
    );
  });
});
