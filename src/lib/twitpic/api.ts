import { API_BASE } from "./config";
import type { FeedPage, Range, Sort, Video } from "./types";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export function feedURL(p: {
  range: Range;
  sort: Sort;
  offset?: number;
  limit?: number;
  safe?: boolean;
}): string {
  const u = new URL(API_BASE);
  u.searchParams.set("action", "feed");
  u.searchParams.set("range", p.range);
  u.searchParams.set("sort", p.sort);
  u.searchParams.set("limit", String(p.limit ?? 30));
  u.searchParams.set("offset", String(p.offset ?? 0));
  if (p.safe === false) u.searchParams.set("safe", "0");
  return u.toString();
}

async function get<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, signal ? { signal } : {});
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !body)
    throw new ApiError(body?.error ?? `Request failed (${res.status})`, res.status);
  return body;
}

export const fetchFeed = (p: Parameters<typeof feedURL>[0], signal?: AbortSignal) =>
  get<FeedPage>(feedURL(p), signal);

export function searchVideos(
  q: string,
  signal?: AbortSignal,
): Promise<{ query: string; videos: Video[] }> {
  const u = new URL(API_BASE);
  u.searchParams.set("action", "search");
  u.searchParams.set("q", q);
  return get(u.toString(), signal);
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
