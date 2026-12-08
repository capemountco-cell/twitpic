// twitpic-api: public read API for the twitpic iOS and web apps.
//
//   GET ?action=feed&range=live|24h|3d|7d&sort=trending|likes|views|latest&limit=30&offset=0&safe=1
//   GET ?action=search&q=<text>&safe=1
//   GET ?action=video&id=<tweet id>
//   GET ?action=health
//   POST ?action=vote  {"id": "<tweet id>", "voter": "<install uuid>", "on": true|false} → {"votes": n}
//
// Trending windows are pulled from TwitterAPI.io (advanced search, native videos only) at most once per
// window's refresh interval, cached in public.twitpic_videos and served from there. The TwitterAPI.io key
// (TWITTERAPI_IO_KEY) stays in this function's secrets and never reaches a device.
import {
  RANGES,
  isVoterId,
  fromRow,
  fxVideo,
  toVideo,
  tweetId,
  parseRange,
  parseSearchPage,
  parseSort,
  searchKey,
  searchQuery,
  sortVideos,
  toRow,
  trendingQuery,
  type Range,
  type Row,
  type Video,
} from "./parse.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const API_KEY = Deno.env.get("TWITTERAPI_IO_KEY") ?? "";
const API = "https://api.twitterapi.io/twitter/tweet/advanced_search";
const SEARCH_CACHE_MIN = 20;
const SEARCHES_PER_DAY = 80;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "apikey, authorization, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function json(body: unknown, status = 200, maxAge = 0): Response {
  const headers: Record<string, string> = { ...CORS, "Content-Type": "application/json" };
  if (maxAge > 0) headers["Cache-Control"] = `public, max-age=${maxAge}`;
  return new Response(JSON.stringify(body), { status, headers });
}

const db = (path: string, init: RequestInit = {}) =>
  fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });

// ---------- TwitterAPI.io ----------

async function searchTwitter(
  query: string,
  queryType: "Top" | "Latest",
  pages: number,
): Promise<Video[]> {
  if (!API_KEY) throw new Error("TWITTERAPI_IO_KEY is not set");
  const all = new Map<string, Video>();
  let cursor = "";
  for (let p = 0; p < pages; p++) {
    const u = new URL(API);
    u.searchParams.set("query", query);
    u.searchParams.set("queryType", queryType);
    u.searchParams.set("cursor", cursor);
    let res: Response | null = null;
    // TwitterAPI.io answers 503 ("retry in a few seconds", not charged) or 429 under load.
    for (let attempt = 0; attempt < 5; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, 1500 * 2 ** (attempt - 1)));
      try {
        res = await fetch(u, {
          headers: { "X-API-Key": API_KEY },
          signal: AbortSignal.timeout(20000),
        });
      } catch (e) {
        res = null;
        console.error("search fetch", e);
        continue;
      }
      if (res.status !== 503 && res.status !== 429 && res.status < 500) break;
      if (attempt < 4) await res.body?.cancel();
    }
    if (!res || !res.ok) {
      const msg = res ? `${res.status} ${(await res.text()).slice(0, 200)}` : "no response";
      if (p === 0) throw new Error(`TwitterAPI.io: ${msg}`);
      break;
    }
    const page = parseSearchPage(await res.json());
    for (const v of page.videos) all.set(v.id, v);
    for (const v of await enrich(page.missing)) all.set(v.id, v);
    if (!page.nextCursor) break;
    cursor = page.nextCursor;
  }
  return [...all.values()];
}

/** Looks up the MP4 for tweets whose search result had no media fields (free fxtwitter API), 6 at a time. */
async function enrich(tweets: unknown[]): Promise<Video[]> {
  const out: Video[] = [];
  for (let i = 0; i < tweets.length; i += 6) {
    const batch = tweets.slice(i, i + 6);
    const found = await Promise.all(
      batch.map(async (t) => {
        try {
          const r = await fetch(`https://api.fxtwitter.com/status/${tweetId(t)}`, {
            headers: { "User-Agent": "twitpic-api/1.0" },
            signal: AbortSignal.timeout(8000),
          });
          return r.ok ? toVideo(t, fxVideo(await r.json())) : null;
        } catch {
          return null;
        }
      }),
    );
    for (const v of found) if (v) out.push(v);
  }
  return out;
}

// ---------- cache ----------

async function upsertVideos(videos: Video[]): Promise<void> {
  if (!videos.length) return;
  const now = new Date().toISOString();
  const r = await db("twitpic_videos?on_conflict=tweet_id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(videos.map((v) => ({ ...toRow(v), updated_at: now }))),
  });
  if (!r.ok) console.error("upsert", r.status, await r.text());
}

type Fetch = { fetch_key: string; tweet_ids: string[]; fetched_at: string; error: string | null };

async function getFetch(key: string): Promise<Fetch | null> {
  const r = await db(`twitpic_fetches?fetch_key=eq.${encodeURIComponent(key)}&select=*`);
  if (!r.ok) return null;
  return ((await r.json()) as Fetch[])[0] ?? null;
}

/** Claims the right to refresh `key` if its last fetch is older than `staleMin`. Only one caller wins. */
async function claim(key: string, staleMin: number): Promise<boolean> {
  await db("twitpic_fetches?on_conflict=fetch_key", {
    method: "POST",
    headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
    body: JSON.stringify({ fetch_key: key, fetched_at: "1970-01-01T00:00:00Z" }),
  });
  const threshold = new Date(Date.now() - staleMin * 60_000).toISOString();
  const r = await db(
    `twitpic_fetches?fetch_key=eq.${encodeURIComponent(key)}&fetched_at=lt.${encodeURIComponent(threshold)}`,
    {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ fetched_at: new Date().toISOString() }),
    },
  );
  return r.ok && ((await r.json()) as unknown[]).length > 0;
}

/** After a failure the next request may retry this soon, instead of waiting the full refresh interval. */
const RETRY_AFTER_ERROR_MIN = 1;

async function recordFetch(key: string, ids: string[], error: string | null, refreshMin: number) {
  // On error, backdate fetched_at so the window turns stale again in RETRY_AFTER_ERROR_MIN.
  const retryAt = new Date(
    Date.now() - Math.max(refreshMin - RETRY_AFTER_ERROR_MIN, 0) * 60_000,
  ).toISOString();
  await db(`twitpic_fetches?fetch_key=eq.${encodeURIComponent(key)}`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify(
      error
        ? { error, fetched_at: retryAt }
        : { tweet_ids: ids.slice(0, 300), fetched_at: new Date().toISOString(), error: null },
    ),
  });
}

async function refreshRange(range: Range): Promise<void> {
  const key = `range:${range}`;
  const cfg = RANGES[range];
  try {
    const videos = await searchTwitter(trendingQuery(range, Date.now()), cfg.queryType, cfg.pages);
    await upsertVideos(videos);
    await recordFetch(
      key,
      videos.map((v) => v.id),
      null,
      cfg.refreshMin,
    );
  } catch (e) {
    console.error("refresh", range, e);
    await recordFetch(key, [], String(e).slice(0, 300), cfg.refreshMin);
  }
}

async function loadRows(query: string): Promise<Video[]> {
  const r = await db(`twitpic_videos?${query}`);
  if (!r.ok) throw new Error(`db ${r.status}`);
  return ((await r.json()) as Row[]).map(fromRow);
}

// ---------- handlers ----------

async function feed(p: URLSearchParams): Promise<Response> {
  const range = parseRange(p.get("range"));
  const sort = parseSort(p.get("sort"));
  const limit = Math.min(Math.max(Number(p.get("limit")) || 30, 1), 60);
  const offset = Math.min(Math.max(Number(p.get("offset")) || 0, 0), 600);
  const safe = p.get("safe") !== "0";
  const cfg = RANGES[range];
  const key = `range:${range}`;

  const state = await getFetch(key);
  const ageMin = state ? (Date.now() - Date.parse(state.fetched_at)) / 60_000 : Infinity;
  const hasData = !!state?.tweet_ids?.length;
  if (ageMin > cfg.refreshMin && (await claim(key, cfg.refreshMin))) {
    // First ever load waits for data; afterwards the refresh runs in the background.
    if (!hasData) {
      await refreshRange(range);
    } else {
      const rt = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } })
        .EdgeRuntime;
      if (rt) rt.waitUntil(refreshRange(range));
      else void refreshRange(range);
    }
  }

  const since = new Date(Date.now() - cfg.hours * 3600_000).toISOString();
  const filter = [`tweeted_at=gte.${encodeURIComponent(since)}`, safe ? "sensitive=eq.false" : ""]
    .filter(Boolean)
    .join("&");
  // Pull a generous slice of the window, then rank in memory (trend score needs the clock).
  const order =
    sort === "latest"
      ? "tweeted_at.desc"
      : sort === "views"
        ? "view_count.desc"
        : "like_count.desc";
  const rows = await loadRows(`select=*&${filter}&order=${order}&limit=600`);
  const sorted = sortVideos(rows, sort, Date.now());
  const page = sorted.slice(offset, offset + limit);
  const fresh = await getFetch(key);
  return json(
    {
      range,
      sort,
      total: sorted.length,
      videos: page,
      nextOffset: offset + limit < sorted.length ? offset + limit : null,
      refreshedAt: fresh && fresh.fetched_at > "1971" ? fresh.fetched_at : null,
      // The raw provider error stays in twitpic_fetches.error; apps get a plain message.
      error: fresh?.error ? "The live video source is unavailable right now." : null,
    },
    200,
    30,
  );
}

async function hashIP(req: Request): Promise<string> {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("cf-connecting-ip") ||
    "unknown";
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("twitpic:" + ip));
  return (
    "ip:" +
    [...new Uint8Array(d)]
      .slice(0, 12)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
  );
}

async function search(req: Request, p: URLSearchParams): Promise<Response> {
  const raw = p.get("q") ?? "";
  const q = searchQuery(raw);
  if (!q) return json({ error: "Type something to search" }, 400);
  const safe = p.get("safe") !== "0";
  const key = searchKey(raw);

  const state = await getFetch(key);
  const fresh =
    state && !state.error && Date.now() - Date.parse(state.fetched_at) < SEARCH_CACHE_MIN * 60_000;
  let ids: string[];
  if (fresh) {
    ids = state.tweet_ids;
  } else {
    const r = await db("rpc/twitpic_bump_usage", {
      method: "POST",
      body: JSON.stringify({ p_caller: await hashIP(req) }),
    });
    const calls = r.ok ? Number(await r.json()) : 0;
    if (calls > SEARCHES_PER_DAY)
      return json({ error: "Daily search limit reached. Try again tomorrow." }, 429);
    try {
      const videos = await searchTwitter(q, "Top", 1);
      await upsertVideos(videos);
      ids = videos.map((v) => v.id);
      await db("twitpic_fetches?on_conflict=fetch_key", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({
          fetch_key: key,
          tweet_ids: ids,
          fetched_at: new Date().toISOString(),
          error: null,
        }),
      });
    } catch (e) {
      console.error("search", e);
      return json({ error: "Search is unavailable right now. Try again in a minute." }, 502);
    }
  }
  if (!ids.length) return json({ query: raw, videos: [] });
  const rows = await loadRows(
    `select=*&tweet_id=in.(${ids.map((i) => `"${i}"`).join(",")})${safe ? "&sensitive=eq.false" : ""}`,
  );
  const byId = new Map(rows.map((v) => [v.id, v]));
  return json({ query: raw, videos: ids.map((i) => byId.get(i)).filter(Boolean) }, 200, 60);
}

async function video(p: URLSearchParams): Promise<Response> {
  const id = p.get("id") ?? "";
  if (!/^\d{1,25}$/.test(id)) return json({ error: "Bad id" }, 400);
  const rows = await loadRows(`select=*&tweet_id=eq.${id}`);
  return rows[0] ? json({ video: rows[0] }, 200, 60) : json({ error: "Not found" }, 404);
}

async function vote(req: Request): Promise<Response> {
  const body = (await req.json().catch(() => null)) as {
    id?: unknown;
    voter?: unknown;
    on?: unknown;
  } | null;
  const id = typeof body?.id === "string" ? body.id : "";
  const voter = body?.voter;
  const on = body?.on;
  if (!/^\d{1,25}$/.test(id) || !isVoterId(voter) || typeof on !== "boolean") {
    return json({ error: "Bad vote" }, 400);
  }
  const r = await db("rpc/twitpic_vote", {
    method: "POST",
    body: JSON.stringify({ p_tweet_id: id, p_voter: voter.toLowerCase(), p_on: on }),
  });
  if (!r.ok)
    return json(
      { error: r.status === 409 ? "Not found" : "Couldn't record the vote" },
      r.status === 409 ? 404 : 500,
    );
  return json({ votes: Number(await r.json()) });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const p = new URL(req.url).searchParams;
  if (req.method === "POST" && p.get("action") === "vote") {
    try {
      return await vote(req);
    } catch (e) {
      console.error(e);
      return json({ error: "Something went wrong" }, 500);
    }
  }
  if (req.method !== "GET") return json({ error: "Use GET" }, 405);
  try {
    switch (p.get("action") ?? "feed") {
      case "feed":
        return await feed(p);
      case "search":
        return await search(req, p);
      case "video":
        return await video(p);
      case "health":
        return json({ ok: true, key: !!API_KEY });
      default:
        return json({ error: "Unknown action" }, 400);
    }
  } catch (e) {
    console.error(e);
    return json({ error: "Something went wrong" }, 500);
  }
});
