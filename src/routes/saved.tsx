import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { AppShell } from "@/components/twitpic/AppShell";
import { PlayerDialog } from "@/components/twitpic/PlayerDialog";
import { StatusMessage, pillButton } from "@/components/twitpic/StatusMessage";
import { VideoTile } from "@/components/twitpic/VideoTile";
import { clearHistory, updateLibrary, useLibrary } from "@/lib/twitpic/library";

export const Route = createFileRoute("/saved")({
  head: () => ({
    meta: [
      { title: "Likes — xvideo" },
      { name: "description", content: "Videos you liked and watched on xvideo." },
      { property: "og:title", content: "Likes — xvideo" },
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
        <h1 className="sr-only">Likes</h1>
        <div className="-mx-4 flex h-[52px] items-stretch border-b pl-1 pr-2">
          <div role="tablist" aria-label="Likes" className="flex">
            {(
              [
                ["saved", "Liked", lib.saved.length],
                ["history", "Watched", lib.history.length],
              ] as const
            ).map(([id, label, count]) => {
              const on = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setTab(id)}
                  className={`relative flex items-center gap-2 px-3 text-[17px] font-bold ${
                    on ? "text-foreground" : "text-muted-foreground"
                  }`}
                >
                  {label}
                  <span
                    className={`min-w-6 rounded-full px-[7px] text-center text-[13px] font-bold leading-[22px] ${
                      on
                        ? "bg-primary text-primary-foreground"
                        : "bg-secondary text-muted-foreground"
                    }`}
                  >
                    {count}
                  </span>
                  <span
                    aria-hidden
                    className={`absolute inset-x-3 -bottom-px h-[3px] rounded-full ${on ? "bg-primary" : ""}`}
                  />
                </button>
              );
            })}
          </div>
          <div className="flex-1" />
          {tab === "history" && lib.history.length > 0 && (
            <button
              type="button"
              className="min-h-11 self-center px-2 text-[16px] text-like"
              onClick={() => updateLibrary(clearHistory)}
            >
              Clear
            </button>
          )}
        </div>
        {videos.length === 0 ? (
          <StatusMessage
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
