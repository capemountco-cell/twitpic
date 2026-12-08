// twitpic: pure helpers for turning TwitterAPI.io search results into feed videos.
// No I/O here so they can be unit-tested with Vitest (src/test/backend-parse.test.ts).

export type Video = {
  id: string;
  url: string;
  text: string;
  author: { handle: string; name: string; avatar: string | null; verified: boolean };
  video: {
    url: string;
    poster: string | null;
    durationMs: number | null;
    width: number | null;
    height: number | null;
  };
  stats: {
    likes: number;
    retweets: number;
    replies: number;
    quotes: number;
    views: number;
    bookmarks: number;
  };
  lang: string | null;
  sensitive: boolean;
  createdAt: string; // ISO 8601
  /** Thumbs-up votes from xvideo viewers. */
  votes: number;
};

export type Range = "live" | "24h" | "3d" | "7d";
export type Sort = "trending" | "likes" | "views" | "latest";

/** The fixed shape of each window; its tunable limits (pages, likes, refresh) live in Limits.ranges. */
export const RANGES: Record<Range, { hours: number; queryType: "Top" | "Latest" }> = {
  live: { hours: 6, queryType: "Latest" },
  "24h": { hours: 24, queryType: "Top" },
  "3d": { hours: 72, queryType: "Top" },
  "7d": { hours: 168, queryType: "Top" },
};

// ---- coins and the credit guard (defaults; the admin center can change them) ----

export type Pack = { id: string; coins: number; cents: number };
export type RangeLimits = { refreshMin: number; pages: number; minFaves: number };

/** Every limit the admin center can change. Stored in public.twitpic_settings; missing fields use DEFAULT_LIMITS. */
export type Limits = {
  /** TwitterAPI.io credits the server may spend per UTC day ($1 = 100,000 credits). */
  dailyCreditCap: number;
  /** Searches anyone can run for free each UTC day, shared by the whole site. */
  freeSearchesPerDay: number;
  /** Coins per search once the free pool is used up (0 = searches stay free). */
  searchCost: number;
  /** Coins for a "refresh now" of a ranking (0 = free). */
  refreshCost: number;
  /** After any refresh, nobody can pay for another one of the same window for this long. */
  refreshCooldownMin: number;
  /** A repeated search within this many minutes reuses the stored results (no TwitterAPI.io call). */
  searchCacheMin: number;
  /** Stops every TwitterAPI.io call; the site keeps serving what it has. */
  paused: boolean;
  packs: Pack[];
  ranges: Record<Range, RangeLimits>;
};

export const DEFAULT_LIMITS: Limits = {
  dailyCreditCap: 200_000,
  freeSearchesPerDay: 100,
  searchCost: 1,
  refreshCost: 2,
  refreshCooldownMin: 5,
  searchCacheMin: 20,
  paused: false,
  packs: [
    { id: "small", coins: 50, cents: 99 },
    { id: "large", coins: 300, cents: 499 },
  ],
  ranges: {
    live: { refreshMin: 1440, pages: 2, minFaves: 300 },
    "24h": { refreshMin: 1440, pages: 3, minFaves: 1500 },
    "3d": { refreshMin: 1440, pages: 3, minFaves: 5000 },
    "7d": { refreshMin: 1440, pages: 3, minFaves: 10000 },
  },
};

function int(v: unknown, fallback: number, min: number, max: number): number {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

/** Reads stored or submitted limits: unknown fields are dropped, numbers are clamped to safe ranges. */
export function parseLimits(raw: unknown): Limits {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_LIMITS;
  const rangesIn = (r["ranges"] && typeof r["ranges"] === "object" ? r["ranges"] : {}) as Record<
    string,
    Record<string, unknown> | undefined
  >;
  const ranges = {} as Record<Range, RangeLimits>;
  for (const key of Object.keys(d.ranges) as Range[]) {
    const x = rangesIn[key] ?? {};
    const def = d.ranges[key];
    ranges[key] = {
      refreshMin: int(x["refreshMin"], def.refreshMin, 5, 10_080),
      pages: int(x["pages"], def.pages, 1, 10),
      minFaves: int(x["minFaves"], def.minFaves, 0, 10_000_000),
    };
  }
  let packs = d.packs;
  if (Array.isArray(r["packs"])) {
    const seen = new Set<string>();
    const parsed: Pack[] = [];
    for (const p of r["packs"] as Record<string, unknown>[]) {
      const id = typeof p?.["id"] === "string" ? p["id"].trim().toLowerCase() : "";
      if (!/^[a-z0-9_-]{1,20}$/.test(id) || seen.has(id)) continue;
      seen.add(id);
      // Stripe's smallest USD charge is $0.50.
      parsed.push({
        id,
        coins: int(p["coins"], 1, 1, 100_000),
        cents: int(p["cents"], 99, 50, 100_000),
      });
    }
    if (parsed.length) packs = parsed.slice(0, 6);
  }
  return {
    dailyCreditCap: int(r["dailyCreditCap"], d.dailyCreditCap, 0, 100_000_000),
    freeSearchesPerDay: int(r["freeSearchesPerDay"], d.freeSearchesPerDay, 0, 1_000_000),
    searchCost: int(r["searchCost"], d.searchCost, 0, 1000),
    refreshCost: int(r["refreshCost"], d.refreshCost, 0, 1000),
    refreshCooldownMin: int(r["refreshCooldownMin"], d.refreshCooldownMin, 0, 1440),
    searchCacheMin: int(r["searchCacheMin"], d.searchCacheMin, 0, 1440),
    paused: typeof r["paused"] === "boolean" ? r["paused"] : d.paused,
    packs,
    ranges,
  };
}

export function findPack(packs: Pack[], id: unknown): Pack | null {
  return packs.find((p) => p.id === id) ?? null;
}

/** TwitterAPI.io bills 15 credits per tweet returned, with a 15-credit minimum per call. */
export function creditsFor(tweets: number): number {
  return Math.max(15, 15 * Math.max(0, Math.floor(tweets)));
}

/** Web origins Stripe may send buyers back to: Lovable hosting, local dev, or ones listed in `extra`. */
export function isAllowedOrigin(origin: string | null | undefined, extra: string[] = []): boolean {
  if (!origin) return false;
  let u: URL;
  try {
    u = new URL(origin);
  } catch {
    return false;
  }
  if (u.origin !== origin) return false;
  if (extra.includes(origin)) return true;
  if (u.protocol === "http:") return u.hostname === "localhost" || u.hostname === "127.0.0.1";
  if (u.protocol !== "https:") return false;
  return [".lovable.app", ".lovableproject.com", ".lovable.dev"].some((d) =>
    u.hostname.endsWith(d),
  );
}

export function isCheckoutSessionId(s: unknown): s is string {
  return typeof s === "string" && /^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(s);
}

export function parseRange(s: string | null | undefined): Range {
  return s === "live" || s === "3d" || s === "7d" ? s : "24h";
}
export function parseSort(s: string | null | undefined): Sort {
  return s === "likes" || s === "views" || s === "latest" ? s : "trending";
}

/** Search query for a trending window. since_time is Unix seconds (TwitterAPI.io does not accept since:YYYY-MM-DD_…). */
export function trendingQuery(
  range: Range,
  nowMs: number,
  minFaves = DEFAULT_LIMITS.ranges[range].minFaves,
): string {
  const since = Math.floor(nowMs / 1000) - RANGES[range].hours * 3600;
  return `filter:native_video min_faves:${minFaves} -filter:replies -filter:retweets since_time:${since}`;
}

/** Cleans a user search into a safe query fragment (≤ 100 chars, no operators that widen the search). */
export function searchQuery(q: string): string | null {
  const cleaned = q
    .replace(/\p{Cc}/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
  if (!cleaned) return null;
  return `${cleaned} filter:native_video -filter:replies -filter:retweets`;
}

export function searchKey(q: string): string {
  return "search:" + q.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 100);
}

/** "Tue Dec 10 07:00:30 +0000 2024" (classic X) or ISO → ISO string, or null. */
export function parseTwitterDate(s: unknown): string | null {
  if (typeof s !== "string" || !s) return null;
  const m = s.match(/^\w{3} (\w{3}) (\d{1,2}) (\d{2}):(\d{2}):(\d{2}) ([+-]\d{4}) (\d{4})$/);
  if (m) {
    const months = [
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "May",
      "Jun",
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec",
    ];
    const mon = months.indexOf(m[1]!);
    if (mon < 0) return null;
    const off = m[6]!;
    const offMin =
      (off[0] === "-" ? -1 : 1) * (Number(off.slice(1, 3)) * 60 + Number(off.slice(3, 5)));
    const t =
      Date.UTC(Number(m[7]), mon, Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5])) -
      offMin * 60_000;
    return new Date(t).toISOString();
  }
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped third-party JSON, read defensively
type J = any;

const num = (v: unknown): number => {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : 0;
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const httpsURL = (v: unknown): string | null => {
  const s = str(v);
  if (!s) return null;
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:"
      ? u.toString().replace(/^http:/, "https:")
      : null;
  } catch {
    return null;
  }
};

/** Picks the best MP4 (highest bitrate, capped so phones on cellular cope) from a video_info.variants list. */
export function bestVariant(variants: J[]): string | null {
  const mp4 = (Array.isArray(variants) ? variants : [])
    .filter((v) => (v?.content_type ?? v?.contentType) === "video/mp4" && httpsURL(v?.url))
    .map((v) => ({ url: httpsURL(v.url)!, bitrate: num(v.bitrate ?? v.bit_rate) }))
    .sort((a, b) => b.bitrate - a.bitrate);
  if (!mp4.length) return null;
  const capped = mp4.find((v) => v.bitrate <= 2_500_000);
  return (capped ?? mp4[mp4.length - 1]!).url;
}

function mediaList(t: J): J[] {
  const lists = [
    t?.extendedEntities?.media,
    t?.extended_entities?.media,
    t?.media,
    t?.entities?.media,
  ];
  for (const l of lists) if (Array.isArray(l) && l.length) return l;
  return [];
}

/** First video (not photo) in a tweet, from whichever media field the API filled. */
export function extractVideo(t: J): Video["video"] | null {
  for (const m of mediaList(t)) {
    if (m?.type !== "video" && m?.type !== "animated_gif") continue;
    const url = bestVariant(m?.video_info?.variants ?? m?.videoInfo?.variants ?? m?.variants ?? []);
    if (!url) continue;
    const ar = m?.video_info?.aspect_ratio;
    const w =
      num(m?.original_info?.width ?? m?.sizes?.large?.w ?? (Array.isArray(ar) ? ar[0] : 0)) || null;
    const h =
      num(m?.original_info?.height ?? m?.sizes?.large?.h ?? (Array.isArray(ar) ? ar[1] : 0)) ||
      null;
    return {
      url,
      poster: httpsURL(m?.media_url_https ?? m?.media_url ?? m?.thumbnail),
      durationMs: num(m?.video_info?.duration_millis ?? m?.duration_millis) || null,
      width: w,
      height: h,
    };
  }
  return null;
}

/** Strips the trailing t.co media link X appends to text. */
export function cleanText(text: string): string {
  return text.replace(/\s*https:\/\/t\.co\/\w+\s*$/g, "").trim();
}

/** A TwitterAPI.io tweet → Video, or null if it has no playable video. Retweets resolve to the original. */
export function toVideo(raw: J, override?: Video["video"] | null): Video | null {
  const t = raw?.retweeted_tweet ?? raw;
  const id = str(t?.id);
  if (!id || !/^\d+$/.test(id)) return null;
  const video = extractVideo(t) ?? override ?? null;
  if (!video) return null;
  const createdAt = parseTwitterDate(t?.createdAt ?? t?.created_at);
  if (!createdAt) return null;
  const a = t?.author ?? {};
  const handle = str(a.userName) ?? str(a.screen_name) ?? "";
  return {
    id,
    url: httpsURL(t?.url) ?? `https://x.com/${handle || "i"}/status/${id}`,
    text: cleanText(str(t?.text) ?? ""),
    author: {
      handle,
      name: str(a.name) ?? handle,
      avatar: httpsURL(a.profilePicture)?.replace("_normal.", "_bigger.") ?? null,
      verified: a.isBlueVerified === true || !!str(a.verifiedType),
    },
    video,
    stats: {
      likes: num(t?.likeCount),
      retweets: num(t?.retweetCount),
      replies: num(t?.replyCount),
      quotes: num(t?.quoteCount),
      views: num(t?.viewCount),
      bookmarks: num(t?.bookmarkCount),
    },
    lang: str(t?.lang),
    sensitive: t?.possiblySensitive === true,
    createdAt,
    votes: 0,
  };
}

/** Tweet id whose video must be looked up elsewhere (the search result carried no media fields). */
export function tweetId(raw: J): string | null {
  const id = str((raw?.retweeted_tweet ?? raw)?.id);
  return id && /^\d+$/.test(id) ? id : null;
}

export function parseSearchPage(body: J): {
  videos: Video[];
  missing: J[];
  nextCursor: string | null;
} {
  const tweets: J[] = Array.isArray(body?.tweets) ? body.tweets : [];
  const seen = new Set<string>();
  const videos: Video[] = [];
  const missing: J[] = [];
  for (const t of tweets) {
    const id = tweetId(t);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const v = toVideo(t);
    if (v) videos.push(v);
    else missing.push(t);
  }
  const nextCursor = body?.has_next_page && str(body?.next_cursor) ? body.next_cursor : null;
  return { videos, missing, nextCursor };
}

/** api.fxtwitter.com/status/<id> → video, used when TwitterAPI.io omits media. */
export function fxVideo(body: J): Video["video"] | null {
  const vids: J[] = body?.tweet?.media?.videos ?? [];
  const v = vids.find((m) => m?.type === "video" || m?.type === "gif") ?? vids[0];
  const url = httpsURL(v?.url);
  if (!url) return null;
  const dur = typeof v?.duration === "number" ? Math.round(v.duration * 1000) : 0;
  return {
    url,
    poster: httpsURL(v?.thumbnail_url),
    durationMs: dur || null,
    width: num(v?.width) || null,
    height: num(v?.height) || null,
  };
}

/** Engagement score with time decay, so a fresh post with fast likes beats an old post with more. */
export function trendScore(v: Video, nowMs: number): number {
  const s = v.stats;
  // An xvideo vote counts like 50 likes on X, so viewers can lift a video.
  const engagement =
    50 * (v.votes ?? 0) +
    s.likes +
    2 * s.retweets +
    0.5 * s.replies +
    1.5 * s.quotes +
    0.5 * s.bookmarks +
    s.views / 200;
  const hours = Math.max(0, (nowMs - Date.parse(v.createdAt)) / 3_600_000);
  return engagement / Math.pow(hours + 2, 1.3);
}

export function sortVideos(videos: Video[], sort: Sort, nowMs: number): Video[] {
  const out = [...videos];
  switch (sort) {
    case "likes":
      return out.sort((a, b) => b.stats.likes - a.stats.likes);
    case "views":
      return out.sort((a, b) => b.stats.views - a.stats.views);
    case "latest":
      return out.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    default:
      return out.sort((a, b) => trendScore(b, nowMs) - trendScore(a, nowMs));
  }
}

// ---- database row mapping (public.twitpic_videos) ----

export type Row = {
  tweet_id: string;
  tweet_url: string;
  text: string;
  author_handle: string;
  author_name: string;
  author_avatar: string | null;
  author_verified: boolean;
  video_url: string;
  poster_url: string | null;
  duration_ms: number | null;
  width: number | null;
  height: number | null;
  like_count: number;
  retweet_count: number;
  reply_count: number;
  quote_count: number;
  view_count: number;
  bookmark_count: number;
  lang: string | null;
  sensitive: boolean;
  tweeted_at: string;
  updated_at?: string;
  /** Maintained by twitpic_vote(); toRow never writes it, so refreshes don't reset votes. */
  vote_count?: number;
};

export function toRow(v: Video): Row {
  return {
    tweet_id: v.id,
    tweet_url: v.url,
    text: v.text,
    author_handle: v.author.handle,
    author_name: v.author.name,
    author_avatar: v.author.avatar,
    author_verified: v.author.verified,
    video_url: v.video.url,
    poster_url: v.video.poster,
    duration_ms: v.video.durationMs,
    width: v.video.width,
    height: v.video.height,
    like_count: v.stats.likes,
    retweet_count: v.stats.retweets,
    reply_count: v.stats.replies,
    quote_count: v.stats.quotes,
    view_count: v.stats.views,
    bookmark_count: v.stats.bookmarks,
    lang: v.lang,
    sensitive: v.sensitive,
    tweeted_at: v.createdAt,
  };
}

export function fromRow(r: Row): Video {
  return {
    id: r.tweet_id,
    url: r.tweet_url,
    text: r.text,
    author: {
      handle: r.author_handle,
      name: r.author_name,
      avatar: r.author_avatar,
      verified: r.author_verified,
    },
    video: {
      url: r.video_url,
      poster: r.poster_url,
      durationMs: r.duration_ms,
      width: r.width,
      height: r.height,
    },
    stats: {
      likes: Number(r.like_count),
      retweets: Number(r.retweet_count),
      replies: Number(r.reply_count),
      quotes: Number(r.quote_count),
      views: Number(r.view_count),
      bookmarks: Number(r.bookmark_count),
    },
    lang: r.lang,
    sensitive: r.sensitive,
    createdAt: new Date(r.tweeted_at).toISOString(),
    votes: Number(r.vote_count ?? 0),
  };
}

/** Per-install voter id sent by the apps: a random UUID. */
export function isVoterId(s: unknown): s is string {
  return (
    typeof s === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)
  );
}

// ---- admin account (one account, password + PIN) ----

/** Why a new password can't be used, or null if it's fine. */
export function passwordProblem(p: unknown): string | null {
  if (typeof p !== "string" || p.length < 10) return "Use a password of at least 10 characters.";
  if (p.length > 200) return "That password is too long.";
  return null;
}

/** Why a new PIN can't be used, or null if it's fine. */
export function pinProblem(p: unknown): string | null {
  if (typeof p !== "string" || !/^\d{4,8}$/.test(p)) return "The PIN must be 4 to 8 digits.";
  return null;
}

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function pbkdf2(
  secret: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    256,
  );
  return new Uint8Array(bits);
}

/** Salted PBKDF2-SHA256 hash, stored as "pbkdf2$<iterations>$<salt>$<hash>". */
export async function hashSecret(secret: string, iterations = 210_000): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${iterations}$${b64(salt)}$${b64(await pbkdf2(secret, salt, iterations))}`;
}

export async function verifySecret(secret: string, stored: string): Promise<boolean> {
  const [kind, iter, salt, hash] = stored.split("$");
  if (kind !== "pbkdf2" || !iter || !salt || !hash) return false;
  const got = await pbkdf2(secret, unb64(salt), Number(iter));
  const want = unb64(hash);
  if (got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got[i]! ^ want[i]!;
  return diff === 0;
}

/** A random session token (sent to the browser) and the hash stored in the database. */
export async function newSessionToken(): Promise<{ token: string; hash: string }> {
  const token = b64(crypto.getRandomValues(new Uint8Array(32)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return { token, hash: await tokenHash(token) };
}

export async function tokenHash(token: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return b64(new Uint8Array(d));
}
