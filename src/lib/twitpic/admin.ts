import { API_BASE } from "./config";
import type { Range } from "./types";

// Admin center client. The key is the XVIDEO_ADMIN_KEY secret set in Supabase; it is typed in by the
// admin and kept in this tab's sessionStorage only, never in the site's code.

export const ADMIN_KEY_STORE = "xvideo.adminKey";

export type Pack = { id: string; coins: number; cents: number };
export type RangeLimits = { refreshMin: number; pages: number; minFaves: number };
export type Limits = {
  dailyCreditCap: number;
  freeSearchesPerDay: number;
  searchCost: number;
  refreshCost: number;
  refreshCooldownMin: number;
  searchCacheMin: number;
  paused: boolean;
  packs: Pack[];
  ranges: Record<Range, RangeLimits>;
};

export type DayStats = {
  day: string;
  credits: number;
  searches: number;
  free_searches: number;
  refreshes: number;
  coins_spent: number;
  coins_sold: number;
  revenue_cents: number;
  visitors: number;
  views: number;
};

export type VideoStat = {
  tweet_id: string;
  author_handle: string;
  text: string;
  poster_url: string | null;
  tweet_url: string;
  like_count: number;
  views?: number;
  votes?: number;
  vote_count?: number;
  retweet_count?: number;
  reply_count?: number;
  view_count?: number;
  engagement?: number;
};

export type AdminStats = {
  stats: {
    days: number;
    daily: DayStats[];
    totals: {
      wallets: number;
      coins_outstanding: number;
      revenue_cents: number;
      purchases: number;
      videos: number;
      votes: number;
      visitors: number;
    };
    top_viewed: VideoStat[];
    top_voted: VideoStat[];
    top_engagement: VideoStat[];
    top_searches: { query: string; searches: number; free: number }[];
    purchases: {
      created_at: string;
      device_id: string;
      coins: number;
      cents: number | null;
      reason: string;
    }[];
    fetches: { fetch_key: string; fetched_at: string; error: string | null; videos: number }[];
  };
  limits: Limits;
  defaults: Limits;
  creditsToday: number;
  freeSearchesLeft: number;
  payments: boolean;
  stripeMode: "live" | "test" | null;
};

export class AdminError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function adminCall<T>(key: string, action: string, body: unknown = {}): Promise<T> {
  const u = new URL(API_BASE);
  u.searchParams.set("action", action);
  const res = await fetch(u.toString(), {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Admin-Key": key },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !data)
    throw new AdminError(data?.error ?? `Request failed (${res.status})`, res.status);
  return data;
}

export const money = (cents: number) =>
  (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

/** TwitterAPI.io: $1 buys 100,000 credits. */
export const creditsToDollars = (credits: number) => money(Math.round(credits / 1000));
