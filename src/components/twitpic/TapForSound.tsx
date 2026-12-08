import { useEffect, type RefObject } from "react";
import { updateSettings } from "@/lib/twitpic/settings";

/**
 * For a player <video>: turning sound on or off with the video's own controls is remembered as the
 * "Sound on when opening a video" setting. Draws nothing.
 */
export function SoundOverlay({ video }: { video: RefObject<HTMLVideoElement | null> }) {
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    const onVolume = () => {
      // Only a viewer's own click counts: a browser forcing mute on autoplay isn't a choice.
      const ua = (navigator as Navigator & { userActivation?: { isActive: boolean } })
        .userActivation;
      if (ua?.isActive) updateSettings({ soundOnOpen: !el.muted });
    };
    el.addEventListener("volumechange", onVolume);
    return () => el.removeEventListener("volumechange", onVolume);
  }, [video]);

  return null;
}
