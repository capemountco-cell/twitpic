import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { AppShell } from "@/components/twitpic/AppShell";
import { PlayerDialog } from "@/components/twitpic/PlayerDialog";
import { StatusMessage, pillButton } from "@/components/twitpic/StatusMessage";
import { VideoTile } from "@/components/twitpic/VideoTile";
import { Segmented } from "@/components/twitpic/Segmented";
import {
  ContentSettings,
  PlaybackSettings,
  RecommendationSettings,
} from "@/components/twitpic/PlaybackSettings";
import { clearHistory, updateLibrary, useLibrary } from "@/lib/twitpic/library";

export const Route = createFileRoute("/saved")({
  head: () => ({
    meta: [
      { title: "Like — xvideo" },
      { name: "description", content: "Videos you liked and watched on xvideo." },
      { property: "og:title", content: "Like — xvideo" },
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
      <section className="mx-auto max-w-6xl px-4 pt-5">
        <h1 className="text-[26px] font-extrabold tracking-tight">Like</h1>
        <div className="mt-3 flex items-center justify-between border-b pb-3">
          <Segmented
            label="Like"
            options={[
              { value: "saved", label: `Liked${lib.saved.length ? ` · ${lib.saved.length}` : ""}` },
              { value: "history", label: "Watched" },
            ]}
            value={tab}
            onChange={(t) => setTab(t as "saved" | "history")}
          />
          {tab === "history" && lib.history.length > 0 && (
            <button
              type="button"
              className="min-h-11 px-3 text-[14px] font-semibold text-like"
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
        <ContentSettings />
        <PlaybackSettings />
        <RecommendationSettings />
      </section>
      <PlayerDialog videos={videos} index={open} onIndex={setOpen} />
    </AppShell>
  );
}
