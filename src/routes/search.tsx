import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Search as SearchIcon, X } from "lucide-react";
import { useState } from "react";
import { AppShell } from "@/components/twitpic/AppShell";
import { PlayerDialog } from "@/components/twitpic/PlayerDialog";
import { StatusMessage } from "@/components/twitpic/StatusMessage";
import { TileSkeleton, VideoTile } from "@/components/twitpic/VideoTile";
import { searchVideos } from "@/lib/twitpic/api";

const SUGGESTIONS = ["NBA", "cats", "F1", "anime", "music", "football", "gaming", "news"];

export const Route = createFileRoute("/search")({
  validateSearch: (s: Record<string, unknown>): { q?: string } =>
    typeof s["q"] === "string" && s["q"] ? { q: s["q"].slice(0, 100) } : {},
  head: () => ({
    meta: [
      { title: "Search videos — twitpic" },
      { name: "description", content: "Find popular videos on X by topic." },
      { property: "og:title", content: "Search videos — twitpic" },
      { property: "og:description", content: "Find popular videos on X by topic." },
    ],
  }),
  component: SearchPage,
});

function SearchPage() {
  const { q = "" } = Route.useSearch();
  const navigate = useNavigate({ from: "/search" });
  const [text, setText] = useState(q);
  const [open, setOpen] = useState<number | null>(null);
  const res = useQuery({
    queryKey: ["search", q],
    queryFn: ({ signal }) => searchVideos(q, signal),
    enabled: q.trim().length > 0,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const go = (value: string) => navigate({ search: value.trim() ? { q: value.trim() } : {} });
  const videos = res.data?.videos ?? [];

  return (
    <AppShell>
      <section className="mx-auto max-w-6xl px-4 pt-5">
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            go(text);
          }}
          className="flex h-12 items-center gap-2 rounded-full bg-secondary px-4 focus-within:bg-background focus-within:ring-2 focus-within:ring-primary"
        >
          <SearchIcon className="size-5 text-muted-foreground" />
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Search videos on X"
            aria-label="Search videos"
            enterKeyHint="search"
            maxLength={100}
            className="h-full flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted-foreground"
          />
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
            <h2 className="text-[17px] font-extrabold">Popular topics</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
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
        ) : res.isPending ? (
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 xl:grid-cols-5">
            {Array.from({ length: 10 }, (_, i) => (
              <TileSkeleton key={i} />
            ))}
          </div>
        ) : res.isError ? (
          <StatusMessage title="Search didn't work">{res.error.message}</StatusMessage>
        ) : videos.length === 0 ? (
          <StatusMessage title={`No videos for “${q}”`}>
            Try a different word or a broader topic.
          </StatusMessage>
        ) : (
          <>
            <p className="mt-4 text-[14px] text-muted-foreground">
              {videos.length} popular video{videos.length === 1 ? "" : "s"} for “{q}”
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 xl:grid-cols-5">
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
