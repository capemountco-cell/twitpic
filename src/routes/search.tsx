import { track } from "@/lib/twitpic/taste";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Search as SearchIcon, X } from "lucide-react";
import { CoinIcon } from "@/components/twitpic/icons";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/twitpic/AppShell";
import { PlayerDialog } from "@/components/twitpic/PlayerDialog";
import { StatusMessage } from "@/components/twitpic/StatusMessage";
import { TileSkeleton, VideoTile } from "@/components/twitpic/VideoTile";
import { pillButton } from "@/components/twitpic/StatusMessage";
import { ApiError, fetchTopics, searchVideos } from "@/lib/twitpic/api";
import { SuggestionList, useSuggestions } from "@/components/twitpic/Suggestions";
import { useQueryClient } from "@tanstack/react-query";
import { openCoins, setSearchResult, useWallet } from "@/lib/twitpic/coins";
import { contentKey, readSettings, useSettings } from "@/lib/twitpic/settings";
import { SEARCH_SORTS, sortSearchResults, type SearchSort, type Video } from "@/lib/twitpic/types";

// Paid results are kept for this browser session, so going back or reloading doesn't charge again.
const CACHE = "twitpic.searches.v1";
/** Results are cached per query and content choice, so a safe search never shows 18+ results. */
const cacheKey = (q: string) => `${q.toLowerCase()}|${contentKey(readSettings())}`;
function readCache(q: string): Video[] | null {
  try {
    const all = JSON.parse(sessionStorage.getItem(CACHE) ?? "{}") as Record<string, Video[]>;
    return all[cacheKey(q)] ?? null;
  } catch {
    return null;
  }
}
function writeCache(q: string, videos: Video[]) {
  try {
    const all = JSON.parse(sessionStorage.getItem(CACHE) ?? "{}") as Record<string, Video[]>;
    all[cacheKey(q)] = videos;
    const keys = Object.keys(all);
    if (keys.length > 30) delete all[keys[0]!];
    sessionStorage.setItem(CACHE, JSON.stringify(all));
  } catch {
    /* storage full or blocked */
  }
}

export const Route = createFileRoute("/search")({
  // go=1 means the search was typed in the bottom bar just now, so it runs (and may cost a coin).
  validateSearch: (s: Record<string, unknown>): { q?: string; go?: 1 } =>
    typeof s["q"] === "string" && s["q"]
      ? { q: s["q"].slice(0, 100), ...(String(s["go"]) === "1" ? { go: 1 as const } : {}) }
      : {},
  head: () => ({
    meta: [
      { title: "Search videos — xvideo" },
      { name: "description", content: "Find videos on X by topic." },
      { property: "og:title", content: "Search videos — xvideo" },
      { property: "og:description", content: "Find videos on X by topic." },
    ],
  }),
  component: SearchPage,
});

function SearchPage() {
  const { q = "", go: typedNow } = Route.useSearch();
  const navigate = useNavigate({ from: "/search" });
  const [text, setText] = useState(q);
  const [open, setOpen] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);
  const [sort, setSort] = useState<SearchSort>("relevant");
  const suggestions = useSuggestions(text, focused);
  // Only searches the user asked for in this session spend a coin; a shared ?q= link waits for a tap.
  const [requested, setRequested] = useState<string | null>(null);
  const wallet = useWallet();
  const { sensitive, adult } = useSettings();
  const content = { sensitive, adult };
  const qc = useQueryClient();
  // What's trending on X right now; the server pulls it hourly, so this costs no search.
  const trends = useQuery({
    queryKey: ["topics"],
    queryFn: ({ signal }) => fetchTopics(signal),
    staleTime: 10 * 60_000,
  });
  const cost = wallet.data?.costs.search ?? 1;
  const freeLeft = wallet.data?.freeSearchesLeft ?? 0;
  const cached = q ? readCache(q) : null;
  const res = useQuery({
    queryKey: ["search", q.toLowerCase(), contentKey(content)],
    queryFn: async ({ signal }) => {
      const hit = readCache(q);
      if (hit) return hit;
      const r = await searchVideos(q, signal);
      setSearchResult(qc, r.balance, r.freeSearchesLeft);
      writeCache(q, r.videos);
      return r.videos;
    },
    enabled: q.trim().length > 0 && (!!cached || requested === q),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const go = (value: string) => {
    const v = value.trim();
    if (!v) {
      void navigate({ search: {} });
      return;
    }
    if (!readCache(v) && wallet.data && freeLeft <= 0 && wallet.data.balance < cost) {
      openCoins(`Each search costs ${cost} coin. Buy coins to search X for videos.`);
      return;
    }
    setRequested(v);
    track({ kind: "search", q: v });
    void navigate({ search: { q: v } });
  };
  useEffect(() => {
    if (!typedNow || !q) return;
    setText(q);
    go(q);
    void navigate({ search: { q }, replace: true });
    // Runs once per search typed in the bottom bar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typedNow, q]);
  const videos = sortSearchResults(res.data ?? [], sort);
  // A new search starts over in relevance order.
  useEffect(() => setSort("relevant"), [q]);
  const coinError = res.error instanceof ApiError && res.error.code === "coins";

  return (
    <AppShell>
      <section className="mx-auto max-w-6xl px-4 pt-5">
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            go(text);
          }}
          className="relative hidden h-12 items-center gap-2 rounded-full bg-secondary px-4 focus-within:bg-background focus-within:ring-2 focus-within:ring-primary md:flex"
        >
          <SuggestionList
            items={suggestions}
            typed={text}
            onPick={(v) => {
              setText(v);
              (document.activeElement as HTMLElement | null)?.blur();
              go(v);
            }}
            onFill={(v) => setText(`${v} `)}
            className="absolute inset-x-0 top-full z-30 mt-2"
          />
          <SearchIcon className="size-5 text-muted-foreground" />
          <input
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setFocused(true);
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            autoComplete="off"
            placeholder="Search videos on X"
            aria-label="Search videos"
            enterKeyHint="search"
            maxLength={100}
            className="h-full flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted-foreground"
          />
          {!text && (
            <span className="flex shrink-0 items-center gap-1 text-[13px] font-semibold text-muted-foreground">
              {freeLeft > 0 ? (
                "Free"
              ) : (
                <>
                  <CoinIcon className="size-4" />
                  {cost}
                </>
              )}
            </span>
          )}
          {text && (
            <button
              type="button"
              aria-label="Clear"
              className="grid size-11 place-items-center"
              onClick={() => {
                setText("");
                go("");
              }}
            >
              <X className="size-5 text-muted-foreground" />
            </button>
          )}
        </form>

        {!q ? (
          <div className="mt-6">
            <p className="mb-5 text-[14px] text-muted-foreground">
              {freeLeft > 0
                ? `${freeLeft} free search${freeLeft === 1 ? "" : "es"} left today for everyone on xvideo. After that, each search costs ${cost} coin.`
                : `Today's free searches are used up. Each search costs ${cost} coin until they reset at midnight UTC.`}
            </p>
            {(trends.isPending || !!trends.data?.length) && (
              <h2 className="text-[17px] font-extrabold">Trending now</h2>
            )}
            <div className="mt-3 flex flex-wrap gap-2" aria-busy={trends.isPending}>
              {trends.isPending &&
                [72, 96, 64, 110, 84, 70].map((w, i) => (
                  <span
                    key={i}
                    className="h-11 animate-pulse rounded-full bg-secondary"
                    style={{ width: w }}
                  />
                ))}
              {(trends.data ?? []).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setText(s);
                    go(s);
                  }}
                  className="min-h-11 rounded-full border px-4 text-[15px] font-semibold hover:bg-secondary"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : !cached && requested !== q && !res.data ? (
          <StatusMessage
            title={`Search “${q}”?`}
            action={
              <button type="button" className={pillButton} onClick={() => go(q)}>
                {freeLeft > 0 ? "Search free" : `Search · ${cost} coin`}
              </button>
            }
          >
            {freeLeft > 0
              ? `${freeLeft} free searches left today.`
              : `Searching X costs ${cost} coin.`}
          </StatusMessage>
        ) : res.isPending ? (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 10 }, (_, i) => (
              <TileSkeleton key={i} />
            ))}
          </div>
        ) : res.isError ? (
          <StatusMessage
            title={coinError ? "You're out of coins" : "Search didn't work"}
            action={
              coinError ? (
                <button type="button" className={pillButton} onClick={() => openCoins()}>
                  Buy coins
                </button>
              ) : undefined
            }
          >
            {coinError
              ? `Today's free searches are used up. Each search costs ${cost} coin.`
              : res.error.message}
          </StatusMessage>
        ) : videos.length === 0 ? (
          <StatusMessage title={`No videos for “${q}”`}>
            Try a different word or a broader topic.
          </StatusMessage>
        ) : (
          <>
            <div className="mt-4 flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <h1 className="truncate text-[24px] font-extrabold leading-tight">{q}</h1>
                <p className="text-[14px] text-muted-foreground">
                  {videos.length} video{videos.length === 1 ? "" : "s"} ·{" "}
                  {SEARCH_SORTS.find((x) => x.id === sort)?.heading}
                </p>
              </div>
              <button
                type="button"
                aria-label="Clear search"
                className="grid size-11 shrink-0 place-items-center rounded-full bg-secondary transition hover:bg-secondary/80"
                onClick={() => {
                  setText("");
                  go("");
                }}
              >
                <X className="size-[18px]" />
              </button>
            </div>
            <div
              role="group"
              aria-label="Sort results"
              className="-mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1"
            >
              {SEARCH_SORTS.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  aria-pressed={sort === x.id}
                  onClick={() => setSort(x.id)}
                  className={`h-9 shrink-0 rounded-full border px-4 text-[14px] font-semibold transition ${
                    sort === x.id
                      ? "border-foreground bg-foreground text-background"
                      : "hover:bg-secondary"
                  }`}
                >
                  {x.label}
                </button>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
              {videos.map((v, i) => (
                <VideoTile key={v.id} video={v} onOpen={() => setOpen(i)} />
              ))}
            </div>
          </>
        )}
      </section>
      <PlayerDialog videos={videos} index={open} onIndex={setOpen} />
    </AppShell>
  );
}
