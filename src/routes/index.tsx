import { useInfiniteQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { RefreshCw } from "lucide-react";
import { useMemo, useState } from "react";
import { AppShell } from "@/components/twitpic/AppShell";
import { Segmented } from "@/components/twitpic/Segmented";
import { PlayerDialog } from "@/components/twitpic/PlayerDialog";
import { StatusMessage, pillButton } from "@/components/twitpic/StatusMessage";
import { TileSkeleton, VideoTile } from "@/components/twitpic/VideoTile";
import { fetchFeed } from "@/lib/twitpic/api";
import { timeAgo } from "@/lib/twitpic/format";
import { RANGE_OPTIONS, SORT_OPTIONS, type Range, type Sort } from "@/lib/twitpic/types";
import { parseRange, parseSort } from "../../backend/twitpic-api/parse.ts";

export const Route = createFileRoute("/")({
  validateSearch: (s: Record<string, unknown>): { range?: Range; sort?: Sort } => ({
    ...(s["range"] ? { range: parseRange(String(s["range"])) } : {}),
    ...(s["sort"] ? { sort: parseSort(String(s["sort"])) } : {}),
  }),
  head: () => ({
    meta: [
      { title: "twitpic — trending videos on X, ranked live" },
      {
        name: "description",
        content:
          "The most-liked videos on X right now, ranked and refreshed live. Watch them in one feed.",
      },
      { property: "og:title", content: "twitpic — trending videos on X" },
      {
        property: "og:description",
        content: "The most-liked videos on X right now, ranked and refreshed live.",
      },
    ],
  }),
  component: Ranking,
});

function Ranking() {
  const search = Route.useSearch();
  const range = search.range ?? "24h";
  const sort = search.sort ?? "trending";
  const navigate = useNavigate({ from: "/" });
  const [open, setOpen] = useState<number | null>(null);

  const q = useInfiniteQuery({
    queryKey: ["feed", range, sort],
    queryFn: ({ pageParam, signal }) =>
      fetchFeed({ range, sort, offset: pageParam, limit: 30 }, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset ?? undefined,
    refetchInterval: range === "live" ? 60_000 : 120_000,
    staleTime: 30_000,
  });

  const videos = useMemo(() => q.data?.pages.flatMap((p) => p.videos) ?? [], [q.data]);
  const first = q.data?.pages[0];

  return (
    <AppShell>
      <section className="mx-auto max-w-6xl px-4 pt-5">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">
              Trending videos
            </h1>
            <p className="mt-0.5 flex items-center gap-1.5 text-[14px] text-muted-foreground">
              <span className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-like opacity-60" />
                <span className="relative inline-flex size-2 rounded-full bg-like" />
              </span>
              {first?.refreshedAt
                ? `Live · updated ${timeAgo(first.refreshedAt)} ago`.replace("now ago", "just now")
                : "Live ranking from X"}
            </p>
          </div>
          <button
            type="button"
            aria-label="Refresh"
            onClick={() => q.refetch()}
            className="grid size-11 place-items-center rounded-full text-muted-foreground hover:bg-secondary"
          >
            <RefreshCw className={`size-5 ${q.isFetching ? "animate-spin" : ""}`} />
          </button>
        </div>

        <div className="mt-4 space-y-2 border-b pb-3">
          <Segmented
            label="Time range"
            options={RANGE_OPTIONS}
            value={range}
            onChange={(r) => navigate({ search: (s) => ({ ...s, range: r }) })}
          />
          <div className="no-scrollbar flex gap-2 overflow-x-auto">
            {SORT_OPTIONS.map((o) => (
              <button
                key={o.value}
                type="button"
                aria-pressed={o.value === sort}
                onClick={() => navigate({ search: (s) => ({ ...s, sort: o.value }) })}
                className="min-h-11 shrink-0 rounded-full border px-4 text-[14px] font-semibold text-muted-foreground transition-colors hover:bg-secondary aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary"
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>

        {q.isPending ? (
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 xl:grid-cols-5">
            {Array.from({ length: 15 }, (_, i) => (
              <TileSkeleton key={i} />
            ))}
          </div>
        ) : q.isError ? (
          <StatusMessage
            title="Couldn't load the ranking"
            action={
              <button type="button" className={pillButton} onClick={() => q.refetch()}>
                Try again
              </button>
            }
          >
            {q.error.message}
          </StatusMessage>
        ) : videos.length === 0 ? (
          <StatusMessage
            title={first?.error ? "The live source is offline" : "No videos yet"}
            action={
              <button type="button" className={pillButton} onClick={() => q.refetch()}>
                Check again
              </button>
            }
          >
            {first?.error
              ? "twitpic couldn't reach X just now. The ranking fills in automatically as soon as it's back."
              : "Nothing has crossed the like threshold in this window yet. Try a longer range."}
          </StatusMessage>
        ) : (
          <>
            <ol className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 xl:grid-cols-5">
              {videos.map((v, i) => (
                <li key={v.id}>
                  <VideoTile
                    video={v}
                    rank={sort === "latest" ? undefined : i + 1}
                    onOpen={() => setOpen(i)}
                  />
                </li>
              ))}
            </ol>
            {q.hasNextPage && (
              <div className="flex justify-center py-6">
                <button
                  type="button"
                  className={pillButton}
                  disabled={q.isFetchingNextPage}
                  onClick={() => q.fetchNextPage()}
                >
                  {q.isFetchingNextPage ? "Loading…" : "Show more"}
                </button>
              </div>
            )}
          </>
        )}
      </section>
      <PlayerDialog videos={videos} index={open} onIndex={setOpen} />
    </AppShell>
  );
}
