// Playback settings, persisted in localStorage.
import { useSyncExternalStore } from "react";

export type Settings = {
  /** Grid tiles play a silent preview of the video you're scrolling past. */
  autoplayPreviews: boolean;
  /** The player and the Live feed start with sound. Grid previews never have sound. */
  soundOnOpen: boolean;
  /** Rankings show only vertical (portrait) videos. */
  tallOnly: boolean;
  /** The player shows an "On X" button that opens the post on x.com. Off by default. */
  showOnX: boolean;
};

export const DEFAULT_SETTINGS: Settings = {
  autoplayPreviews: true,
  soundOnOpen: false,
  tallOnly: false,
  showOnX: false,
};
const KEY = "twitpic.settings.v1";

export function parseSettings(raw: string | null): Settings {
  if (!raw) return DEFAULT_SETTINGS;
  try {
    const v = JSON.parse(raw) as Partial<Settings>;
    return {
      autoplayPreviews:
        typeof v.autoplayPreviews === "boolean"
          ? v.autoplayPreviews
          : DEFAULT_SETTINGS.autoplayPreviews,
      soundOnOpen:
        typeof v.soundOnOpen === "boolean" ? v.soundOnOpen : DEFAULT_SETTINGS.soundOnOpen,
      tallOnly: typeof v.tallOnly === "boolean" ? v.tallOnly : DEFAULT_SETTINGS.tallOnly,
      showOnX: typeof v.showOnX === "boolean" ? v.showOnX : DEFAULT_SETTINGS.showOnX,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

const listeners = new Set<() => void>();
let cache: Settings | null = null;

function storage() {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function readSettings(): Settings {
  cache ??= parseSettings(storage()?.getItem(KEY) ?? null);
  return cache;
}

export function updateSettings(patch: Partial<Settings>) {
  cache = { ...readSettings(), ...patch };
  try {
    storage()?.setItem(KEY, JSON.stringify(cache));
  } catch {
    /* blocked storage: keep in memory */
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cache = null;
      l();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, readSettings, () => DEFAULT_SETTINGS);
}

/**
 * Starts a player video with sound when "Sound on when opening a video" is on. Browsers may
 * refuse unmuted autoplay; then it plays muted and the video's own controls can unmute it.
 */
export function startPlayback(el: HTMLVideoElement, soundOn = readSettings().soundOnOpen) {
  el.muted = !soundOn;
  el.play().catch(() => {
    if (el.muted) return;
    el.muted = true;
    el.play().catch(() => {});
  });
}
