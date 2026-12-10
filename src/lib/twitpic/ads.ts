import { useEffect } from "react";
import { readSettings, useSettings, type Settings } from "./settings";

/** Google AdSense publisher; public/ads.txt and the verification meta tag in __root.tsx match it. */
export const ADSENSE_CLIENT = "ca-pub-2556813739464984";
const SRC = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`;

/** Ads only show in safe mode: sensitive and 18+ videos both hidden (Google's ad content policy). */
export function adsAllowed(s: Pick<Settings, "sensitive" | "adult">): boolean {
  return s.sensitive === "hide" && s.adult === "hide";
}

type AdsQueue = unknown[] & { pauseAdRequests?: number };
const queue = () => {
  const w = window as unknown as { adsbygoogle?: AdsQueue };
  return (w.adsbygoogle ??= [] as AdsQueue);
};

/**
 * Loads AdSense while the viewer is in safe mode. Turning on sensitive or 18+ videos stops new ad
 * requests and takes the ads already placed off the page; going back to safe mode resumes them.
 */
export function useSafeModeAds(): void {
  const s = useSettings();
  useEffect(() => {
    // Read the stored choice, not the first render's default (which is always safe mode).
    const allowed = adsAllowed(readSettings());
    if (allowed) {
      queue().pauseAdRequests = 0;
      if (!document.querySelector(`script[src^="${SRC.split("?")[0]}"]`)) {
        const el = document.createElement("script");
        el.async = true;
        el.src = SRC;
        el.crossOrigin = "anonymous";
        document.head.appendChild(el);
      }
    } else {
      queue().pauseAdRequests = 1;
      document
        .querySelectorAll(".google-auto-placed, ins.adsbygoogle")
        .forEach((el) => el.remove());
    }
  }, [s.sensitive, s.adult]);
}
