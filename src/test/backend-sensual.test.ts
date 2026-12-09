import { describe, expect, it } from "vitest";
import {
  matchesSensual,
  sensualFirst,
  sensualIntent,
  sensualQueries,
  sensualTerms,
} from "../../backend/twitpic-api/parse";

describe("sensual search intent", () => {
  it("recognises sensual searches, slang included", () => {
    expect(sensualIntent("sloppy toppy")).toBe(true);
    expect(sensualIntent("sloppy blowjob")).toBe(true);
    expect(sensualIntent("#MILF")).toBe(true);
    expect(sensualIntent("pawg twerk")).toBe(true);
    expect(sensualIntent("sonic the hedgehog")).toBe(false);
    expect(sensualIntent("cooking pasta")).toBe(false);
  });

  it("never treats a search that suggests a minor as sensual", () => {
    expect(sensualIntent("teen blowjob")).toBe(false);
    expect(sensualIntent("schoolgirl nude")).toBe(false);
    expect(sensualIntent("barely legal sex")).toBe(false);
    expect(sensualQueries("young milf")).toEqual([]);
  });

  it("widens the search with the forms adult posts use, and the joined hashtag", () => {
    const [wide, joined] = sensualQueries("sloppy blowjob");
    expect(wide).toBe(
      "(sloppy OR messy OR wet) (blowjob OR bj OR head OR toppy OR deepthroat OR sucking)",
    );
    expect(joined).toBe("(#sloppyblowjob OR sloppyblowjob)");
    expect(sensualQueries("cats")).toEqual([]);
  });

  it("matches results that use any form of the words", () => {
    const terms = sensualTerms("sloppy blowjob");
    const v = (text: string) => ({ text, author: { handle: "x" } });
    expect(matchesSensual(v("#sloppy #sloppyhead #deepthroat"), terms)).toBe(true);
    expect(matchesSensual(v("late night bj 👅"), terms)).toBe(true);
    expect(matchesSensual(v("Valorant ACE clip"), terms)).toBe(false);
  });

  it("lists 18+ results first, then sensitive, keeping relevance order within each", () => {
    const r = (id: string, adult = false, sensitive = false) => ({ id, adult, sensitive });
    const out = sensualFirst([
      r("meme1"),
      r("a1", true, true),
      r("s1", false, true),
      r("a2", true, true),
    ]);
    expect(out.map((x) => x.id)).toEqual(["a1", "a2", "s1", "meme1"]);
  });
});
