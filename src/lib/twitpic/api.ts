import { API_BASE } from "./config";
import { voterId } from "./library";
import { contentParams, readSettings, type ContentChoice } from "./settings";
import type { FeedPage, Range, Sort, Video } from "./types";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** "coins" (not enough), "cooldown", "budget" or "unpaid", when the server says why. */
    readonly code?: string,
    /** The wallet balance the server reported with the error, if any. */
    readonly balance?: number,
  ) {
    super(message);
  }
}

export function feedURL(p: {
  range: Range;
  sort: Sort;
  offset?: number;
  limit?: number;
  /** The viewer's content choice; their settings when left out. */
  content?: Content;
}): string {
  const u = new URL(API_BASE);
  u.searchParams.set("action", "feed");
  u.searchParams.set("range", p.range);
  u.searchParams.set("sort", p.sort);
  u.searchParams.set("limit", String(p.limit ?? 30));
  u.searchParams.set("offset", String(p.offset ?? 0));
  withContent(u, p.content);
  return u.toString();
}

type Content = ContentChoice;

/** Adds the viewer's sensitive / 18+ choice to a GET URL (nothing for safe videos only). */
function withContent(u: URL, content: Content = readSettings()) {
  const c = contentParams(content);
  if (c.safe) u.searchParams.set("safe", c.safe);
  if (c.adult) u.searchParams.set("adult", c.adult);
  if (c.people) u.searchParams.set("people", c.people);
  if (c.memes) u.searchParams.set("memes", c.memes);
  if (c.violence) u.searchParams.set("violence", c.violence);
  if (c.ads) u.searchParams.set("ads", c.ads);
  if (c.pair) u.searchParams.set("pair", c.pair);
}

/** The same choice in a POST body: safe true / false / "only", adult "hide" / "show" / "only". */
function contentBody(content: Content = readSettings()) {
  return {
    safe: content.sensitive === "hide" ? true : content.sensitive === "show" ? false : "only",
    adult: content.adult,
  };
}

async function get<T>(url: string, signal?: AbortSignal): Promise<T> {
  // The Women / Men filter is checked against this browser's unlock, so it sends its wallet id.
  // The topic filters (Memes, Violence) are paid unlocks too.
  const headers: Record<string, string> = /[?&](people|memes|violence)=/.test(url)
    ? { "X-Twitpic-Device": voterId() }
    : {};
  const res = await fetch(url, { headers, ...(signal ? { signal } : {}) });
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !body)
    throw new ApiError(body?.error ?? `Request failed (${res.status})`, res.status);
  return body;
}

export const fetchFeed = (p: Parameters<typeof feedURL>[0], signal?: AbortSignal) =>
  get<FeedPage>(feedURL(p), signal);

/** POST to a coin action, as this browser's wallet (the same random id that votes use). */
async function post<T>(action: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const u = new URL(API_BASE);
  u.searchParams.set("action", action);
  const res = await fetch(u.toString(), {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Twitpic-Device": voterId() },
    body: JSON.stringify(body),
    ...(signal ? { signal } : {}),
  });
  const data = (await res.json().catch(() => null)) as
    (T & { error?: string; code?: string; balance?: number }) | null;
  if (!res.ok || !data)
    throw new ApiError(
      data?.error ?? `Request failed (${res.status})`,
      res.status,
      data?.code,
      data?.balance,
    );
  return data;
}

export type Pack = { id: string; coins: number; cents: number };
export type Wallet = {
  balance: number;
  /** Free searches left today in the pool everyone shares; after that a search costs a coin. */
  freeSearchesLeft: number;
  /** Ranking refreshes this browser has left free today; after that a refresh costs coins. */
  freeRefreshesLeft?: number;
  costs: {
    search: number;
    refresh: number;
    people?: number;
    memes?: number;
    violence?: number;
    ads?: number;
  };
  /** One-time features this browser has bought, e.g. ["people"]. */
  unlocks?: string[];
  packs: Pack[];
  refreshCooldownMin: number;
  payments: boolean;
  /** Free searches everyone shares each day. */
  freeSearchesPerDay?: number;
  /** This device's last 7 days of coin spending. */
  usage?: CoinUsage;
};
export type CoinUsage = {
  searches: number;
  refreshes: number;
  spent: number;
  perDay: number;
  lastTopUp: number;
};

export async function fetchWallet(signal?: AbortSignal): Promise<Wallet> {
  const u = new URL(API_BASE);
  u.searchParams.set("action", "wallet");
  const res = await fetch(u.toString(), {
    headers: { "X-Twitpic-Device": voterId() },
    ...(signal ? { signal } : {}),
  });
  const body = (await res.json().catch(() => null)) as (Wallet & { error?: string }) | null;
  if (!res.ok || !body) throw new ApiError(body?.error ?? "Couldn't load coins", res.status);
  return body;
}

/** Searches X for videos. Free while today's shared pool lasts, then 1 coin. */
export const searchVideos = (q: string, signal?: AbortSignal) =>
  post<{
    query: string;
    videos: Video[];
    balance: number;
    free: boolean;
    freeSearchesLeft: number;
  }>("search", { q, ...contentBody() }, signal);

/** Pulls a fresh ranking from X for everyone. Costs 2 coins. */
export const refreshRanking = (range: Range) =>
  post<{ refreshedAt: string | null; balance: number; free?: boolean; freeRefreshesLeft?: number }>(
    "refresh",
    { range, ...contentBody() },
  );

/** Starts Stripe Checkout for a coin pack; returns the page to send the buyer to. */
export const startCheckout = (pack: string) =>
  post<{ url: string }>("checkout", { pack, platform: "web" });

/** Adds the coins of a paid Checkout session to this browser's wallet (once). */
/** Buys a one-time feature (the Women / Men filter) with coins. */
export const unlockFeature = (feature: "people" | "memes" | "violence" | "ads") =>
  post<{ balance: number; unlocks: string[] }>("unlock", { feature });

export const claimCoins = (sessionId: string) =>
  post<{ balance: number; added: number }>("claim", { sessionId });

/** What's trending on X right now (worldwide), refreshed hourly by the server. Empty if unavailable. */
export async function fetchTopics(signal?: AbortSignal): Promise<string[]> {
  const u = new URL(API_BASE);
  u.searchParams.set("action", "topics");
  return (await get<{ topics: string[] }>(u.toString(), signal)).topics ?? [];
}

/** Autocomplete for the search field: past xvideo searches, then Google's. Free. */
export async function fetchSuggestions(q: string, signal?: AbortSignal): Promise<string[]> {
  const u = new URL(API_BASE);
  u.searchParams.set("action", "suggest");
  u.searchParams.set("q", q);
  return (await get<{ suggestions: string[] }>(u.toString(), signal)).suggestions ?? [];
}

export async function fetchVideo(id: string, signal?: AbortSignal): Promise<Video> {
  const u = new URL(API_BASE);
  u.searchParams.set("action", "video");
  u.searchParams.set("id", id);
  return (await get<{ video: Video }>(u.toString(), signal)).video;
}

export async function vote(id: string, voter: string, on: boolean): Promise<number> {
  const u = new URL(API_BASE);
  u.searchParams.set("action", "vote");
  const res = await fetch(u.toString(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, voter, on }),
  });
  const body = (await res.json().catch(() => null)) as { votes?: number; error?: string } | null;
  if (!res.ok || typeof body?.votes !== "number")
    throw new ApiError(body?.error ?? "Vote failed", res.status);
  return body.votes;
}

/** Counts a site view (one per browser per video per day) for the admin center. Never throws. */
export function recordView(id: string): void {
  post("view", { id }).catch(() => {});
}

export type ForYouPage = {
  videos: Video[];
  /** False until this browser has engaged with something (the page is then plain trending). */
  personalized: boolean;
  refreshedAt: string | null;
  error: string | null;
};

/** This browser's "For you" page: stored videos it hasn't watched, ranked by what it engages with. */
export async function fetchForYou(
  p: { limit?: number; exclude?: string[] },
  signal?: AbortSignal,
): Promise<ForYouPage> {
  const u = new URL(API_BASE);
  u.searchParams.set("action", "foryou");
  u.searchParams.set("limit", String(p.limit ?? 20));
  withContent(u);
  if (p.exclude?.length) u.searchParams.set("exclude", p.exclude.slice(-300).join(","));
  const res = await fetch(u.toString(), {
    headers: { "X-Twitpic-Device": voterId() },
    ...(signal ? { signal } : {}),
  });
  const body = (await res.json().catch(() => null)) as (ForYouPage & { error?: string }) | null;
  if (!res.ok || !body) throw new ApiError(body?.error ?? "Couldn't load your feed", res.status);
  return body;
}

export type TasteEvent = {
  kind: "watch" | "skip" | "like" | "unlike" | "share" | "open_x" | "search";
  id?: string;
  value?: number;
  q?: string;
};

/** Sends engagement events. `keepalive` lets the request finish while the page closes. */
export async function sendEvents(events: TasteEvent[], keepalive = false): Promise<void> {
  const u = new URL(API_BASE);
  u.searchParams.set("action", "events");
  await fetch(u.toString(), {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Twitpic-Device": voterId() },
    body: JSON.stringify({ events }),
    keepalive,
  });
}

/** Forgets what this browser watched and liked for "For you". */
export const resetTaste = () => post<{ ok: boolean }>("taste_reset", {});

/**
 * Tells the server how many seconds a feed video took to start playing, so slow starts on real
 * phones show in its logs. A beacon: it never delays anything, and a lost one doesn't matter.
 */
export function reportStart(video: Video, seconds: number, left = false): void {
  try {
    const u = new URL(API_BASE);
    u.searchParams.set("action", "perf");
    const host = new URL(video.video.url).host;
    const body = JSON.stringify({
      id: video.id,
      s: Math.round(seconds * 10) / 10,
      // The viewer swiped on before it started.
      left,
      host,
      w: video.video.width,
      h: video.video.height,
      ua: navigator.userAgent.slice(0, 160),
    });
    // text/plain needs no CORS preflight.
    navigator.sendBeacon?.(u.toString(), new Blob([body], { type: "text/plain" }));
  } catch {
    // Reporting is best effort.
  }
}
