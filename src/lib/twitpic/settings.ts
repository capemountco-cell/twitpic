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
  /** Videos X marks sensitive (violence, shocking footage, nudity): hidden, shown, or the only ones. */
  sensitive: ContentLevel;
  /** 18+ adult videos (a part of the sensitive ones): hidden, shown, or the only ones. */
  adult: ContentLevel;
  /** The first-visit age question: not answered yet, 18 or older, or under 18. */
  age: AgeAnswer;
  /** Paid filter (one-time coin unlock): everyone, or only videos mainly showing women or men. */
  people: PeopleFilter;
  /** Paid topic filters (one-time coin unlock each), from the vision model's tags. Show by default. */
  memes: ContentLevel;
  violence: ContentLevel;
  /** Ads and promos (product or app showcases, promo graphics): free, hidden by default. */
  ads: ContentLevel;
  /** Who is shown together in romantic or sexual moments. Straight by default; other videos stay. */
  pairing: Pairing;
};

export type Pairing = "straight" | "gay" | "lesbian" | "all";
export const PAIRINGS: { value: Pairing; label: string }[] = [
  { value: "straight", label: "Straight" },
  { value: "gay", label: "Gay" },
  { value: "lesbian", label: "Lesbian" },
  { value: "all", label: "All" },
];

export type Topic = "memes" | "violence" | "ads";
export const TOPICS: { key: Topic; label: string; hint: string }[] = [
  { key: "memes", label: "Memes", hint: "Meme edits, captioned clips and reaction videos." },
  {
    key: "violence",
    label: "Violence",
    hint: "Fights, weapons, shootings, injuries and accidents.",
  },
  {
    key: "ads",
    label: "Ads & promos",
    hint: "Product and app showcases, promo graphics and sales pitches. Hidden unless you show them.",
  },
];

export type PeopleFilter = "all" | "female" | "male";
export const PEOPLE_FILTERS: { value: PeopleFilter; label: string }[] = [
  { value: "all", label: "Everyone" },
  { value: "female", label: "Women" },
  { value: "male", label: "Men" },
];
/** What a content choice includes: the sensitive / 18+ levels and, once unlocked, the people filter. */
export type ContentChoice = Pick<Settings, "sensitive" | "adult"> & {
  people?: PeopleFilter;
  memes?: ContentLevel;
  violence?: ContentLevel;
  ads?: ContentLevel;
  pairing?: Pairing;
};

export type ContentLevel = "hide" | "show" | "only";
export type AgeAnswer = "unasked" | "adult" | "minor";
export const CONTENT_LEVELS: ContentLevel[] = ["hide", "show", "only"];

export const DEFAULT_SETTINGS: Settings = {
  autoplayPreviews: true,
  soundOnOpen: false,
  tallOnly: false,
  showOnX: false,
  sensitive: "hide",
  adult: "hide",
  age: "unasked",
  people: "all",
  memes: "show",
  violence: "show",
  ads: "hide",
  pairing: "straight",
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
      sensitive: level(v.sensitive),
      adult: level(v.adult),
      age: v.age === "adult" || v.age === "minor" ? v.age : "unasked",
      people: v.people === "female" || v.people === "male" ? v.people : "all",
      memes: v.memes === "hide" || v.memes === "only" ? v.memes : "show",
      violence: v.violence === "hide" || v.violence === "only" ? v.violence : "show",
      ads: v.ads === "show" || v.ads === "only" ? v.ads : "hide",
      pairing:
        v.pairing === "gay" || v.pairing === "lesbian" || v.pairing === "all"
          ? v.pairing
          : "straight",
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function level(v: unknown): ContentLevel {
  return v === "show" || v === "only" ? v : "hide";
}

/** What the age gate's two buttons set: everything on for adults, safe videos only otherwise. */
export function ageChoice(age: "adult" | "minor"): Partial<Settings> {
  return age === "adult"
    ? { age, sensitive: "show", adult: "show" }
    : { age, sensitive: "hide", adult: "hide" };
}

/** One row's new choice. Only one row can be on Only: the other drops to Show (as in the iOS app). */
export function chooseContent(
  row: "sensitive" | "adult",
  v: ContentLevel,
  cur: Pick<Settings, "sensitive" | "adult">,
): Pick<Settings, "sensitive" | "adult"> {
  const next = { sensitive: cur.sensitive, adult: cur.adult, [row]: v };
  const other = row === "sensitive" ? "adult" : "sensitive";
  if (v === "only" && next[other] === "only") next[other] = "show";
  return next;
}

/** The content choice as API parameters (the same ones the iOS app sends). */
export type ContentParams = {
  safe?: "0" | "only";
  adult?: "show" | "only";
  people?: "female" | "male";
  memes?: "hide" | "only";
  violence?: "hide" | "only";
  ads?: "hide" | "only";
  pair?: Pairing;
};

export function contentParams(s: ContentChoice): ContentParams {
  return {
    ...(s.sensitive === "show" ? { safe: "0" } : s.sensitive === "only" ? { safe: "only" } : {}),
    ...(s.adult === "hide" ? {} : { adult: s.adult }),
    ...(s.people && s.people !== "all" ? { people: s.people } : {}),
    ...(s.memes && s.memes !== "show" ? { memes: s.memes } : {}),
    ...(s.violence && s.violence !== "show" ? { violence: s.violence } : {}),
    ...(s.ads && s.ads !== "show" ? { ads: s.ads } : {}),
    ...(s.pairing && s.pairing !== "all" ? { pair: s.pairing } : {}),
  } as ContentParams;
}

/** A short key for caches that differ by content choice ("hide-hide" for safe videos only). */
export const contentKey = (s: ContentChoice) =>
  `${s.sensitive}-${s.adult}${s.people && s.people !== "all" ? `-${s.people}` : ""}` +
  `${s.memes && s.memes !== "show" ? `-m${s.memes}` : ""}` +
  `${s.violence && s.violence !== "show" ? `-v${s.violence}` : ""}` +
  `${s.ads && s.ads !== "show" ? `-a${s.ads}` : ""}` +
  `${s.pairing && s.pairing !== "all" ? `-p${s.pairing}` : ""}`;

/** The note under the Content settings, saying what the current choice shows. */
export function contentFooter(s: Pick<Settings, "sensitive" | "adult">): string {
  if (s.adult === "only") return "Only 18+ adult videos show.";
  if (s.sensitive === "only")
    return s.adult === "show"
      ? "Only sensitive videos show, 18+ ones included."
      : "Only sensitive videos show, without 18+ ones.";
  if (s.sensitive === "show")
    return s.adult === "show"
      ? "Everything shows, sensitive and 18+ videos included."
      : "Sensitive videos show alongside the rest; 18+ ones stay hidden.";
  return s.adult === "show"
    ? "18+ videos show; other sensitive videos stay hidden."
    : "Safe videos only: sensitive and 18+ videos are filtered out.";
}

/**
 * Whether a video opened by link may play under this content choice. Shared links skip the "Only"
 * filters (a safe video still opens), but never show what the viewer hides.
 */
export function canWatch(
  v: { sensitive: boolean; adult?: boolean },
  s: Pick<Settings, "sensitive" | "adult">,
): boolean {
  if (!v.sensitive) return true;
  if (v.adult === true) return s.adult !== "hide";
  // Not yet checked for 18+: counts as adult while 18+ is hidden.
  if (v.adult === undefined && s.adult === "hide") return false;
  return s.sensitive !== "hide" || s.adult === "only";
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
