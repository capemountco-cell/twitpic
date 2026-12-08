// twitpic-api: public read API for the twitpic iOS and web apps.
//
//   GET  ?action=feed&range=live|24h|3d|7d&sort=trending|likes|views|latest&limit=30&offset=0&safe=1
//   GET  ?action=video&id=<tweet id>
//   GET  ?action=health
//   POST ?action=vote      {"id", "voter", "on"}               → {"votes"}
//   Coins (header X-Twitpic-Device: <install uuid>, the device's wallet key):
//   GET  ?action=wallet                                         → {"balance", "costs", "packs", ...}
//   POST ?action=search    {"q", "safe"}  (free while today's shared pool lasts, then 1 coin)
//                                                               → {"query", "videos", "balance", "free"}
//   POST ?action=refresh   {"range"}            (2 coins)       → {"refreshedAt", "balance"}
//   POST ?action=checkout  {"pack", "platform": "web"|"ios"}    → {"url"}   (Stripe Checkout)
//   POST ?action=claim     {"sessionId"}                        → {"balance", "added"}
//   GET  ?action=checkout_done&session_id=…  (iOS return page: redirects to twitpic://coins?…)
//
// Trending windows are pulled from TwitterAPI.io (advanced search, native videos only) once a day, or
// when a viewer pays for a refresh, cached in public.twitpic_videos and served from there. Spending is
// capped at DAILY_CREDIT_CAP TwitterAPI.io credits per UTC day. The TwitterAPI.io and Stripe keys
// (TWITTERAPI_IO_KEY, STRIPE_SECRET_KEY) stay in this function's secrets and never reach a device.
import {
  COSTS,
  DAILY_CREDIT_CAP,
  FREE_SEARCHES_PER_DAY,
  PACKS,
  REFRESH_COOLDOWN_MIN,
  creditsFor,
  findPack,
  isAllowedOrigin,
  isCheckoutSessionId,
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
const STRIPE_KEY = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
const EXTRA_ORIGINS = (Deno.env.get("TWITPIC_SITE_ORIGINS") ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const SELF_URL = `${SUPABASE_URL}/functions/v1/twitpic-api`;
const SEARCH_CACHE_MIN = 20;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "apikey, authorization, content-type, x-client-info, x-twitpic-device",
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
    if ((await creditsToday()) >= DAILY_CREDIT_CAP) {
      if (p === 0) throw new BudgetError();
      break;
    }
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
    const body = await res.json();
    await addCredits(creditsFor(Array.isArray(body?.tweets) ? body.tweets.length : 0));
    const page = parseSearchPage(body);
    for (const v of page.videos) all.set(v.id, v);
    for (const v of await enrich(page.missing)) all.set(v.id, v);
    if (!page.nextCursor) break;
    cursor = page.nextCursor;
  }
  return [...all.values()];
}

/** The day's TwitterAPI.io budget is used up; nothing was fetched or charged. */
class BudgetError extends Error {
  constructor() {
    super("budget: daily TwitterAPI.io credit cap reached");
  }
}

async function creditsToday(): Promise<number> {
  const day = new Date().toISOString().slice(0, 10);
  const r = await db(`twitpic_credit_spend?day=eq.${day}&select=credits`);
  if (!r.ok) return 0;
  return Number(((await r.json()) as { credits: number }[])[0]?.credits ?? 0);
}

async function addCredits(n: number): Promise<void> {
  const r = await db("rpc/twitpic_add_credits", {
    method: "POST",
    body: JSON.stringify({ p_credits: n }),
  });
  if (!r.ok) console.error("add credits", r.status, await r.text());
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

/** Pulls a window from TwitterAPI.io into the cache. Returns whether it worked. */
async function refreshRange(range: Range): Promise<boolean> {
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
    return true;
  } catch (e) {
    console.error("refresh", range, e);
    await recordFetch(key, [], String(e).slice(0, 300), cfg.refreshMin);
    return false;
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

  // Serve the videos of the last successful pull (refreshes are daily, so a clock-based window would
  // empty out); fall back to the time window before the first pull.
  const fresh = await getFetch(key);
  const ids = fresh?.tweet_ids ?? [];
  const since = new Date(Date.now() - cfg.hours * 3600_000).toISOString();
  const filter = [
    ids.length
      ? `tweet_id=in.(${ids.map((i) => `"${i}"`).join(",")})`
      : `tweeted_at=gte.${encodeURIComponent(since)}`,
    safe ? "sensitive=eq.false" : "",
  ]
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
  // A spent daily budget isn't an outage: apps keep showing the last ranking.
  const failed = !!fresh?.error && !fresh.error.startsWith("budget");
  return json(
    {
      range,
      sort,
      total: sorted.length,
      videos: page,
      nextOffset: offset + limit < sorted.length ? offset + limit : null,
      refreshedAt: lastRefresh(fresh),
      // The raw provider error stays in twitpic_fetches.error; apps get a plain message.
      error: failed && !page.length ? "The live video source is unavailable right now." : null,
    },
    200,
    30,
  );
}

/** When the window's videos were last pulled successfully (fetched_at is backdated after errors). */
function lastRefresh(f: Fetch | null): string | null {
  return f && !f.error && f.fetched_at > "1971" ? f.fetched_at : null;
}

// ---------- coins ----------

function deviceOf(req: Request): string | null {
  const d = req.headers.get("x-twitpic-device")?.trim().toLowerCase() ?? "";
  return isVoterId(d) ? d : null;
}

async function rpcNumber(fn: string, args: Record<string, unknown>): Promise<number> {
  const r = await db(`rpc/${fn}`, { method: "POST", body: JSON.stringify(args) });
  if (!r.ok) throw new Error(`${fn} ${r.status} ${await r.text()}`);
  return Number(await r.json());
}

async function balanceOf(device: string): Promise<number> {
  const r = await db(`twitpic_wallets?device_id=eq.${device}&select=balance`);
  if (!r.ok) throw new Error(`wallet ${r.status}`);
  return Number(((await r.json()) as { balance: number }[])[0]?.balance ?? 0);
}

/** Takes coins; returns the new balance, or null if the balance is too low. */
async function spend(device: string, amount: number, reason: string): Promise<number | null> {
  const b = await rpcNumber("twitpic_spend_coins", {
    p_device: device,
    p_amount: amount,
    p_reason: reason,
  });
  return b < 0 ? null : b;
}

function refund(device: string, amount: number, reason: string): Promise<number> {
  return rpcNumber("twitpic_grant_coins", {
    p_device: device,
    p_amount: amount,
    p_reason: `refund: ${reason}`,
    p_ref: null,
  });
}

const noDevice = () => json({ error: "Missing device id" }, 400);
const notEnough = (balance: number, cost: number) =>
  json({ error: "Not enough coins", code: "coins", balance, cost }, 402);
const budgetSpent = () =>
  json(
    {
      error: "twitpic has used today's search allowance. Try again tomorrow.",
      code: "budget",
    },
    503,
  );

const FREE_POOL = "free-search";

/** Free searches left in today's shared pool (the pool's count lives in twitpic_usage). */
async function freeSearchesLeft(): Promise<number> {
  const day = new Date().toISOString().slice(0, 10);
  const r = await db(`twitpic_usage?caller=eq.${FREE_POOL}&day=eq.${day}&select=calls`);
  const used = r.ok ? Number(((await r.json()) as { calls: number }[])[0]?.calls ?? 0) : 0;
  return Math.max(0, FREE_SEARCHES_PER_DAY - used);
}

/** Takes one search from today's free pool; false once it's used up. */
async function takeFreeSearch(): Promise<boolean> {
  if ((await freeSearchesLeft()) <= 0) return false;
  const n = await rpcNumber("twitpic_bump_usage", { p_caller: FREE_POOL });
  return n <= FREE_SEARCHES_PER_DAY;
}

async function wallet(req: Request): Promise<Response> {
  const device = deviceOf(req);
  if (!device) return noDevice();
  return json({
    balance: await balanceOf(device),
    freeSearchesLeft: await freeSearchesLeft(),
    costs: COSTS,
    packs: PACKS,
    refreshCooldownMin: REFRESH_COOLDOWN_MIN,
    payments: !!STRIPE_KEY,
  });
}

async function readBody(req: Request): Promise<Record<string, unknown>> {
  const b = await req.json().catch(() => null);
  return b && typeof b === "object" ? (b as Record<string, unknown>) : {};
}

async function search(req: Request): Promise<Response> {
  const device = deviceOf(req);
  if (!device) return noDevice();
  const body = await readBody(req);
  const raw = typeof body["q"] === "string" ? body["q"] : "";
  const q = searchQuery(raw);
  if (!q) return json({ error: "Type something to search" }, 400);
  const safe = body["safe"] !== false;
  const key = searchKey(raw);

  const state = await getFetch(key);
  const cached =
    !!state &&
    !state.error &&
    Date.now() - Date.parse(state.fetched_at) < SEARCH_CACHE_MIN * 60_000;
  if (!cached && (await creditsToday()) >= DAILY_CREDIT_CAP) return budgetSpent();

  const free = await takeFreeSearch();
  const balance = free
    ? await balanceOf(device)
    : await spend(device, COSTS.search, `search: ${raw.slice(0, 60)}`);
  if (balance === null) return notEnough(await balanceOf(device), COSTS.search);
  const meta = { balance, free, freeSearchesLeft: free ? await freeSearchesLeft() : 0 };

  let ids: string[];
  if (cached) {
    ids = state.tweet_ids;
  } else {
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
      const back = free ? balance : await refund(device, COSTS.search, "search failed");
      if (e instanceof BudgetError) return budgetSpent();
      return json(
        {
          error: free
            ? "Search is unavailable right now. Try again in a minute."
            : "Search is unavailable right now. Your coin was refunded.",
          balance: back,
        },
        502,
      );
    }
  }
  if (!ids.length) return json({ query: raw, videos: [], ...meta });
  const rows = await loadRows(
    `select=*&tweet_id=in.(${ids.map((i) => `"${i}"`).join(",")})${safe ? "&sensitive=eq.false" : ""}`,
  );
  const byId = new Map(rows.map((v) => [v.id, v]));
  return json({ query: raw, videos: ids.map((i) => byId.get(i)).filter(Boolean), ...meta });
}

/** A paid refresh of one window. Free if it's refused (cooldown, budget, failure). */
async function paidRefresh(req: Request): Promise<Response> {
  const device = deviceOf(req);
  if (!device) return noDevice();
  const body = await readBody(req);
  const range = parseRange(typeof body["range"] === "string" ? body["range"] : null);
  const key = `range:${range}`;

  const state = await getFetch(key);
  const ageMin = state ? (Date.now() - Date.parse(state.fetched_at)) / 60_000 : Infinity;
  if (ageMin < REFRESH_COOLDOWN_MIN) {
    return json(
      {
        error: "This ranking was just updated.",
        code: "cooldown",
        refreshedAt: lastRefresh(state),
        retryInSec: Math.ceil((REFRESH_COOLDOWN_MIN - ageMin) * 60),
        balance: await balanceOf(device),
      },
      409,
    );
  }
  if ((await creditsToday()) >= DAILY_CREDIT_CAP) return budgetSpent();

  const balance = await spend(device, COSTS.refresh, `refresh: ${range}`);
  if (balance === null) return notEnough(await balanceOf(device), COSTS.refresh);
  if (!(await claim(key, REFRESH_COOLDOWN_MIN))) {
    const back = await refund(device, COSTS.refresh, "refresh already running");
    return json(
      { error: "Someone just refreshed this ranking.", code: "cooldown", balance: back },
      409,
    );
  }
  if (!(await refreshRange(range))) {
    const back = await refund(device, COSTS.refresh, "refresh failed");
    const f = await getFetch(key);
    if (f?.error?.startsWith("budget")) return budgetSpent();
    return json(
      { error: "Couldn't refresh right now. Your coins were refunded.", balance: back },
      502,
    );
  }
  return json({ refreshedAt: lastRefresh(await getFetch(key)), balance });
}

// ---------- Stripe ----------

async function stripe(path: string, form?: URLSearchParams): Promise<Record<string, unknown>> {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: form ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${STRIPE_KEY}`,
      ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    body: form,
    signal: AbortSignal.timeout(15000),
  });
  const body = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) throw new Error(`stripe ${r.status} ${JSON.stringify(body).slice(0, 300)}`);
  return body;
}

async function checkout(req: Request): Promise<Response> {
  const device = deviceOf(req);
  if (!device) return noDevice();
  if (!STRIPE_KEY) return json({ error: "Coin purchases aren't set up yet." }, 503);
  const body = await readBody(req);
  const pack = findPack(body["pack"]);
  if (!pack) return json({ error: "Unknown coin pack" }, 400);

  let success: string;
  let cancel: string;
  if (body["platform"] === "ios") {
    success = `${SELF_URL}?action=checkout_done&session_id={CHECKOUT_SESSION_ID}`;
    cancel = `${SELF_URL}?action=checkout_done&cancel=1`;
  } else {
    const origin = req.headers.get("origin");
    if (!isAllowedOrigin(origin, EXTRA_ORIGINS)) return json({ error: "Unknown site" }, 400);
    success = `${origin}/?coins_session={CHECKOUT_SESSION_ID}`;
    cancel = `${origin}/?coins_cancel=1`;
  }
  const f = new URLSearchParams({
    mode: "payment",
    success_url: success,
    cancel_url: cancel,
    client_reference_id: device,
    "metadata[device]": device,
    "metadata[pack]": pack.id,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(pack.cents),
    "line_items[0][price_data][product_data][name]": `${pack.coins} twitpic coins`,
    "line_items[0][price_data][product_data][description]": `Use coins to search and refresh rankings on twitpic.`,
  });
  try {
    const session = await stripe("checkout/sessions", f);
    return json({ url: session["url"], sessionId: session["id"] });
  } catch (e) {
    console.error("checkout", e);
    return json({ error: "Couldn't start checkout. Try again in a minute." }, 502);
  }
}

/** Credits a paid Checkout session to its device, once. */
async function claimCoins(req: Request): Promise<Response> {
  const device = deviceOf(req);
  if (!device) return noDevice();
  if (!STRIPE_KEY) return json({ error: "Coin purchases aren't set up yet." }, 503);
  const body = await readBody(req);
  const id = body["sessionId"];
  if (!isCheckoutSessionId(id)) return json({ error: "Bad session" }, 400);
  let session: Record<string, unknown>;
  try {
    session = await stripe(`checkout/sessions/${id}`);
  } catch (e) {
    console.error("claim", e);
    return json({ error: "Couldn't check the payment. Try again in a minute." }, 502);
  }
  const meta = (session["metadata"] ?? {}) as Record<string, string>;
  if (meta["device"] !== device)
    return json({ error: "This purchase belongs to another device" }, 403);
  if (session["payment_status"] !== "paid") {
    return json(
      { error: "Payment not completed", code: "unpaid", balance: await balanceOf(device) },
      402,
    );
  }
  const pack = findPack(meta["pack"]);
  if (!pack) return json({ error: "Unknown coin pack" }, 400);
  const before = await balanceOf(device);
  const balance = await rpcNumber("twitpic_grant_coins", {
    p_device: device,
    p_amount: pack.coins,
    p_reason: `purchase: ${pack.id}`,
    p_ref: id,
  });
  return json({ balance, added: balance - before > 0 ? pack.coins : 0 });
}

/** Stripe's success/cancel page for the iOS app: hands the result back to the app. */
function checkoutDone(p: URLSearchParams): Response {
  const id = p.get("session_id");
  const target = isCheckoutSessionId(id)
    ? `twitpic://coins?session_id=${id}`
    : "twitpic://coins?cancel=1";
  return new Response(null, { status: 303, headers: { Location: target } });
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
  const action = p.get("action") ?? "feed";
  if (req.method === "POST") {
    try {
      switch (action) {
        case "vote":
          return await vote(req);
        case "search":
          return await search(req);
        case "refresh":
          return await paidRefresh(req);
        case "checkout":
          return await checkout(req);
        case "claim":
          return await claimCoins(req);
        default:
          return json({ error: "Unknown action" }, 400);
      }
    } catch (e) {
      console.error(e);
      return json({ error: "Something went wrong" }, 500);
    }
  }
  if (req.method !== "GET") return json({ error: "Use GET or POST" }, 405);
  try {
    switch (action) {
      case "feed":
        return await feed(p);
      case "wallet":
        return await wallet(req);
      case "checkout_done":
        return checkoutDone(p);
      case "search":
        return json({ error: "Update twitpic: search now costs coins." }, 410);
      case "video":
        return await video(p);
      case "health":
        return json({
          ok: true,
          key: !!API_KEY,
          payments: !!STRIPE_KEY,
          creditsToday: await creditsToday(),
          creditCap: DAILY_CREDIT_CAP,
        });
      default:
        return json({ error: "Unknown action" }, 400);
    }
  } catch (e) {
    console.error(e);
    return json({ error: "Something went wrong" }, 500);
  }
});
