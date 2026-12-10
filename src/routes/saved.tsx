import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { AppShell } from "@/components/twitpic/AppShell";
import { PlayerDialog } from "@/components/twitpic/PlayerDialog";
import { StatusMessage, pillButton } from "@/components/twitpic/StatusMessage";
import { VideoTile } from "@/components/twitpic/VideoTile";
import { EyeIcon, HeartIcon } from "@/components/twitpic/icons";
import { clearHistory, updateLibrary, useLibrary } from "@/lib/twitpic/library";

export const Route = createFileRoute("/saved")({
  head: () => ({
    meta: [
      { title: "Library — xvideo" },
      { name: "description", content: "Videos you liked and watched on xvideo." },
      { property: "og:title", content: "Library — xvideo" },
      { property: "og:description", content: "Videos you liked and watched on xvideo." },
    ],
  }),
  component: SavedPage,
});

function SavedPage() {
  const lib = useLibrary();
  const [tab, setTab] = useState<"saved" | "history">("saved");
  const [open, setOpen] = useState<number | null>(null);
  const entries = tab === "saved" ? lib.saved : lib.history;
  const videos = entries.map((e) => e.video);

  return (
    <AppShell>
      <section className="mx-auto max-w-6xl px-4 pt-3">
        <div className="mb-4 flex items-center justify-between">
          <h1 className="font-display text-[30px] font-semibold leading-tight tracking-[-0.02em]">
            Library
          </h1>
          {tab === "history" && lib.history.length > 0 && (
            <button
              type="button"
              className="min-h-11 rounded-xl px-3 text-[15px] font-semibold text-like transition-colors hover:bg-surface"
              onClick={() => updateLibrary(clearHistory)}
            >
              Clear
            </button>
          )}
        </div>
        <div
          role="tablist"
          aria-label="Library"
          className="flex rounded-2xl bg-surface p-1 md:max-w-sm"
        >
          {(
            [
              ["saved", "Liked", lib.saved.length, HeartIcon],
              ["history", "Watched", lib.history.length, EyeIcon],
            ] as const
          ).map(([id, label, count, Icon]) => {
            const on = tab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setTab(id)}
                className={`flex h-10 flex-1 items-center justify-center gap-2 rounded-xl text-[15px] font-semibold transition-colors ${
                  on
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="size-[18px]" filled={on && id === "saved"} />
                {label}
                <span
                  className={`min-w-6 rounded-full px-[7px] text-center text-[12px] font-semibold leading-5 tabular-nums ${
                    on ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
        {videos.length === 0 ? (
          <StatusMessage
            icon={
              tab === "saved" ? <HeartIcon className="size-10" /> : <EyeIcon className="size-10" />
            }
            title={tab === "saved" ? "Nothing liked yet" : "Nothing watched yet"}
            action={
              <Link to="/" className={pillButton}>
                Browse trending
              </Link>
            }
          >
            {tab === "saved"
              ? "Tap the heart on any video to keep it here. Liked videos stay on this device."
              : "Videos you watch show up here."}
          </StatusMessage>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
            {videos.map((v, i) => (
              <VideoTile key={v.id} video={v} onOpen={() => setOpen(i)} />
            ))}
          </div>
        )}
      </section>
      <PlayerDialog videos={videos} index={open} onIndex={setOpen} />
    </AppShell>
  );
}
