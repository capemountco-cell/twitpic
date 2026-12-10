import { describe, expect, it } from "vitest";
import { mergeTopics, parseTrendsRss, trendSlug } from "../../backend/twitpic-api/parse.ts";

const RSS = `<?xml version="1.0"?><rss><channel>
<item><title>spaceballs 2</title><ht:approx_traffic>100K+</ht:approx_traffic>
<pubDate>Wed, 10 Dec 2026 06:10:00 -0800</pubDate>
<ht:news_item><ht:news_item_title>Spaceballs: The New One teaser &amp; more</ht:news_item_title>
<ht:news_item_url>https://arstechnica.com/a</ht:news_item_url><ht:news_item_source>Ars Technica</ht:news_item_source></ht:news_item>
<ht:news_item><ht:news_item_title>Bad</ht:news_item_title><ht:news_item_url>javascript:alert(1)</ht:news_item_url></ht:news_item>
</item>
<item><title>Spaceballs 2</title></item>
<item><title>!!</title></item>
</channel></rss>`;

describe("google trends", () => {
  it("parses the daily feed", () => {
    const t = parseTrendsRss(RSS);
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ slug: "spaceballs-2", q: "spaceballs 2", traffic: "100K+" });
    expect(t[0]!.at).toBe("2026-12-10T14:10:00.000Z");
    expect(t[0]!.news).toEqual([
      {
        title: "Spaceballs: The New One teaser & more",
        url: "https://arstechnica.com/a",
        source: "Ars Technica",
      },
    ]);
  });
  it("makes slugs", () => {
    expect(trendSlug("Beyoncé & Jay-Z")).toBe("beyonce-and-jay-z");
    expect(trendSlug("  ")).toBeNull();
  });
});

describe("Trending now chips", () => {
  it("puts Google searches with videos first, then fills with X trends, without repeats", () => {
    const google = [
      { q: "spaceballs 2", videos: 12 },
      { q: "kash patel", videos: 2 }, // too few videos
      { q: "Sonic 4", videos: 40 },
    ];
    const x = ["#Sonic4", "Mbappe", "Spaceballs 2", "Arsenal"];
    expect(mergeTopics(google, x)).toEqual(["spaceballs 2", "Sonic 4", "Mbappe", "Arsenal"]);
    expect(mergeTopics(google, x, 3)).toEqual(["spaceballs 2", "Sonic 4", "Mbappe"]);
    expect(mergeTopics([], ["a", "b"])).toEqual(["a", "b"]);
  });
});
