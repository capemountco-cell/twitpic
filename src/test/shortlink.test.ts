import { describe, expect, it } from "vitest";
import { decodeCode, encodeId, tinyPath } from "@/lib/twitpic/shortlink";

describe("tiny share links", () => {
  it("round-trips X ids", () => {
    for (const id of ["1866392615822012801", "20", "9223372036854775807", "1"]) {
      const code = encodeId(id)!;
      expect(decodeCode(code)).toBe(id);
    }
    expect(encodeId("1866392615822012801")).toBe("2dS64DIYqS5");
  });
  it("is short", () => {
    expect(tinyPath("1866392615822012801")).toBe("/s/2dS64DIYqS5");
  });
  it("rejects junk", () => {
    expect(encodeId("12a")).toBeNull();
    expect(decodeCode("bad-code")).toBeNull();
    expect(decodeCode("")).toBeNull();
    expect(tinyPath("abc")).toBe("/v/abc");
  });
});
