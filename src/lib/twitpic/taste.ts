import { useEffect, type RefObject } from "react";
import { sendEvents, type TasteEvent } from "./api";

// Engagement events for "For you", batched: sent every few seconds, and when the page is hidden.
const queue: TasteEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

function flush(keepalive = false): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = null;
  const sends: Promise<void>[] = [];
  while (queue.length) sends.push(sendEvents(queue.splice(0, 50), keepalive).catch(() => {}));
  return Promise.all(sends).then(() => {});
}

/**
 * Sends what's queued and waits (at most a second) for it to land, so the next "For you" page is
 * ranked with the viewer's latest likes and skips. Never throws.
 */
export function flushEvents(): Promise<void> {
  return Promise.race([flush(), new Promise<void>((r) => setTimeout(r, 1000))]);
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush(true);
  });
}

/** Records one engagement signal. Never throws. */
export function track(e: TasteEvent): void {
  if (typeof window === "undefined") return;
  queue.push(e);
  if (queue.length >= 20) flush();
  else if (!timer) timer = setTimeout(() => flush(), 4000);
}

/** A quick skip is leaving within this many seconds. */
export const SKIP_SECONDS = 2;

/**
 * While `active`, counts how much of the video plays (loops included). When it stops being active,
 * records a skip (left within 2 seconds) or a watch with the share played (2 = watched twice).
 */
export function useWatchTracking(
  ref: RefObject<HTMLVideoElement | null>,
  id: string,
  active: boolean,
) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !active) return;
    const start = Date.now();
    let played = 0;
    let last = el.currentTime;
    let done = false;
    const onTime = () => {
      const d = el.currentTime - last;
      if (d > 0 && d < 2) played += d;
      last = el.currentTime;
    };
    const finish = () => {
      if (done) return;
      done = true;
      const seconds = (Date.now() - start) / 1000;
      // Flicked past (or remounted) before it could be seen: no signal either way.
      if (seconds < 0.4) return;
      if (seconds < SKIP_SECONDS) {
        track({ kind: "skip", id });
        return;
      }
      const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
      if (dur) track({ kind: "watch", id, value: Math.round((played / dur) * 100) / 100 });
    };
    el.addEventListener("timeupdate", onTime);
    window.addEventListener("pagehide", finish);
    return () => {
      el.removeEventListener("timeupdate", onTime);
      window.removeEventListener("pagehide", finish);
      finish();
      flush();
    };
  }, [ref, id, active]);
}
