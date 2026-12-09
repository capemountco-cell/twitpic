import { useEffect, type RefObject } from "react";
import type { Video } from "./types";
import { addHistory, updateLibrary } from "./library";

/** Seconds a video must really play before it counts as watched (scrolling past doesn't). */
export const WATCHED_SECONDS = 6;

/** Adds playing time from one time update to the next; a seek or a loop back to the start adds nothing. */
export function addPlayed(played: number, last: number, now: number): number {
  const d = now - last;
  return d > 0 && d < 2 ? played + d : played;
}

/**
 * Puts `video` in Watched once it has played for WATCHED_SECONDS while `active`. Playing time is
 * counted from the element's own clock, so a paused or stalled video isn't counted.
 */
export function useWatchedHistory(
  ref: RefObject<HTMLVideoElement | null>,
  video: Video | undefined,
  active: boolean,
) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !video || !active) return;
    let played = 0;
    let last = el.currentTime;
    const onTime = () => {
      played = addPlayed(played, last, el.currentTime);
      last = el.currentTime;
      if (played >= WATCHED_SECONDS) {
        el.removeEventListener("timeupdate", onTime);
        updateLibrary((l) => addHistory(l, video));
      }
    };
    el.addEventListener("timeupdate", onTime);
    return () => el.removeEventListener("timeupdate", onTime);
  }, [ref, video, active]);
}
