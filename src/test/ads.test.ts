import { describe, expect, it } from "vitest";
import { adsAllowed } from "@/lib/twitpic/ads";

describe("ads", () => {
  it("only show in safe mode", () => {
    expect(adsAllowed({ sensitive: "hide", adult: "hide" })).toBe(true);
    expect(adsAllowed({ sensitive: "show", adult: "hide" })).toBe(false);
    expect(adsAllowed({ sensitive: "show", adult: "show" })).toBe(false);
    expect(adsAllowed({ sensitive: "hide", adult: "only" })).toBe(false);
  });
});
