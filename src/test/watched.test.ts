import { describe, expect, it } from "vitest";
import { WATCHED_SECONDS, addPlayed } from "@/lib/twitpic/watched";

describe("watched history", () => {
  it("counts only real playing time", () => {
    let played = 0;
    let last = 0;
    for (const t of [0.25, 0.5, 0.75, 1, 1.25]) {
      played = addPlayed(played, last, t);
      last = t;
    }
    expect(played).toBeCloseTo(1.25);
    // A seek forward, a loop back to the start or a paused clock adds nothing.
    expect(addPlayed(played, 1.25, 30)).toBe(played);
    expect(addPlayed(played, 9, 0.1)).toBe(played);
    expect(addPlayed(played, 1.25, 1.25)).toBe(played);
  });

  it("needs six seconds", () => {
    expect(WATCHED_SECONDS).toBe(6);
  });
});
