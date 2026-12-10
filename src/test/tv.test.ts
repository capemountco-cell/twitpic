import { describe, expect, it } from "vitest";
import { detectTv, isBackKey, isPlayPauseKey, isTvUserAgent, pickNext } from "@/lib/twitpic/tv";

const SAMSUNG =
  "Mozilla/5.0 (SMART-TV; LINUX; Tizen 7.0) AppleWebKit/537.36 (KHTML, like Gecko) 94.0.4606.31/7.0 TV Safari/537.36";
const LG =
  "Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/94.0 Safari/537.36";
const FIRE =
  "Mozilla/5.0 (Linux; Android 9; AFTMM Build/PS7633) AppleWebKit/537.36 Silk/120.3 like Chrome";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const ANDROID_PHONE =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";

describe("TV mode", () => {
  it("turns on for TV browsers only", () => {
    expect([SAMSUNG, LG, FIRE].map(isTvUserAgent)).toEqual([true, true, true]);
    expect([IPHONE, MAC, ANDROID_PHONE].map(isTvUserAgent)).toEqual([false, false, false]);
  });

  it("can be forced on or off with ?tv=, and remembers it", () => {
    expect(detectTv(MAC, "?tv=1", null)).toBe(true);
    expect(detectTv(SAMSUNG, "?tv=0", null)).toBe(false);
    expect(detectTv(MAC, "", "1")).toBe(true);
    expect(detectTv(SAMSUNG, "", null)).toBe(true);
    expect(detectTv(MAC, "", null)).toBe(false);
  });

  it("knows the remote's Back and play/pause keys", () => {
    expect(isBackKey({ key: "Unidentified", keyCode: 10009 })).toBe(true); // Samsung
    expect(isBackKey({ key: "Unidentified", keyCode: 461 })).toBe(true); // LG
    expect(isBackKey({ key: "GoBack", keyCode: 0 })).toBe(true);
    expect(isBackKey({ key: "a", keyCode: 65 })).toBe(false);
    expect(isPlayPauseKey({ key: "MediaPlayPause", keyCode: 179 })).toBe(true);
    expect(isPlayPauseKey({ key: "Unidentified", keyCode: 10252 })).toBe(true);
  });

  it("moves to the nearest control in the pressed direction", () => {
    const box = (left: number, top: number, w = 100, h = 100) => ({
      left,
      top,
      right: left + w,
      bottom: top + h,
    });
    // A 3×2 grid of tiles.
    const grid = [box(0, 0), box(120, 0), box(240, 0), box(0, 120), box(120, 120), box(240, 120)];
    const from = grid[1]!;
    const others = grid.filter((b) => b !== from);
    expect(others[pickNext(from, others, "right")]).toBe(grid[2]);
    expect(others[pickNext(from, others, "left")]).toBe(grid[0]);
    expect(others[pickNext(from, others, "down")]).toBe(grid[4]);
    expect(pickNext(from, others, "up")).toBe(-1);
    // A wide header bar above still counts as up.
    expect(pickNext(box(120, 120), [box(0, 0, 400, 40)], "up")).toBe(0);
  });
});
