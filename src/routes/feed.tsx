import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Bookmark, ExternalLink, Share, ThumbsUp, Volume2, VolumeX } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppShell } from "@/components/twitpic/AppShell";
import { CoinButton, PaidRefresh } from "@/components/twitpic/Coins";
import { AuthorRow } from "@/components/twitpic/PlayerDialog";
import { StatusMessage, pillButton } from "@/components/twitpic/StatusMessage";
import { shareVideo, useIsSaved } from "@/components/twitpic/VideoActions";
import { useVote } from "@/components/twitpic/VideoTile";
import { fetchFeed, recordView } from "@/lib/twitpic/api";
import { compact } from "@/lib/twitpic/format";
import { addHistory, toggleSaved, updateLibrary } from "@/lib/twitpic/library";
import { mergeFeed } from "@/lib/twitpic/merge";
import { readSettings, updateSettings } from "@/lib/twitpic/settings";
import { TapForSound } from "@/components/twitpic/TapForSound";
import type { Video } from "@/lib/twitpic/types";

export const Route = createFileRoute("/feed")({
  head: () => ({
    meta: [
      { title: "Live feed — xvideo" },
      { name: "description", content: "Swipe through the hottest videos on X, refreshed live." },
      { property: "og:title", content: "Live feed — xvideo" },
      {
        property: "og:description",
        content: "Swipe through the hottest videos on X, refreshed live.",
      },
    ],
  }),
  component: Feed,
});

function Feed() {
  const q = useQuery({
    queryKey: ["live-feed"],
    queryFn: ({ signal }) => fetchFeed({ range: "live", sort: "trending", limit: 60 }, signal),
    refetchInterval: 120_000,
  });
  const backup = useQuery({
    queryKey: ["live-feed-24h"],
    queryFn: ({ signal }) => fetchFeed({ range: "24h", sort: "trending", limit: 60 }, signal),
    enabled: q.isSuccess && q.data.videos.length < 5,
  });

  const [list, setList] = useState<Video[]>([]);
  const [newCount, setNewCount] = useState(0);
  // Starts from "Sound on when opening a video"; the speaker button changes it for this visit.
  const [muted, setMuted] = useState(true);
  useEffect(() => setMuted(!readSettings().soundOnOpen), []);
  /** The viewer's choice, remembered as "Sound on when opening a video". */
  const setSound = (on: boolean) => {
    setMuted(!on);
    updateSettings({ soundOnOpen: on });
  };
  const [active, setActive] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);

  const incoming = useMemo(
    () => [...(q.data?.videos ?? []), ...(backup.data?.videos ?? [])],
    [q.data, backup.data],
  );
  useEffect(() => {
    setList((cur) => {
      const { list: next, added } = mergeFeed(cur, incoming);
      if (cur.length && added) setNewCount((n) => n + added);
      return next;
    });
  }, [incoming]);

  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset["index"]));
      },
      { root, threshold: 0.6 },
    );
    root.querySelectorAll("[data-index]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [list.length]);

  const loading = q.isPending || (backup.fetchStatus === "fetching" && !list.length);

  return (
    <AppShell bare>
      <div className="relative h-dvh bg-black text-white">
        <Link
          to="/"
          className="absolute left-4 top-[max(1rem,env(safe-area-inset-top))] z-20 text-[20px] font-extrabold drop-shadow"
        >
          x<span className="text-primary">video</span>{" "}
          <span className="ml-1 rounded bg-like px-1.5 py-0.5 align-middle text-[11px] font-bold">
            LIVE
          </span>
        </Link>
        <div className="absolute right-3 top-[max(0.5rem,env(safe-area-inset-top))] z-20 flex items-center gap-2">
          <PaidRefresh
            range="live"
            refreshedAt={q.data?.refreshedAt}
            onDone={() => q.refetch()}
            dark
          />
          <CoinButton dark />
          <button
            type="button"
            aria-label={muted ? "Unmute" : "Mute"}
            onClick={() => setSound(muted)}
            className="grid size-11 place-items-center rounded-full bg-black/40"
          >
            {muted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
          </button>
        </div>
        {muted && list.length > 0 && (
          <TapForSound
            onClick={() => setSound(true)}
            className={`absolute left-1/2 z-20 -translate-x-1/2 ${newCount > 0 ? "top-28" : "top-16"}`}
          />
        )}
        {newCount > 0 && (
          <button
            type="button"
            className="absolute left-1/2 top-16 z-20 min-h-11 -translate-x-1/2 rounded-full bg-primary px-4 text-[14px] font-bold shadow-lg"
            onClick={() => {
              scroller.current?.scrollTo({
                top: (list.length - newCount) * (scroller.current?.clientHeight ?? 0),
                behavior: "smooth",
              });
              setNewCount(0);
            }}
          >
            {newCount} new video{newCount === 1 ? "" : "s"}
          </button>
        )}

        {loading ? (
          <div className="grid h-full place-items-center">
            <div className="size-10 animate-spin rounded-full border-4 border-white/20 border-t-white" />
          </div>
        ) : !list.length ? (
          <div className="grid h-full place-items-center [&_p]:text-white/70">
            <StatusMessage
              title={q.data?.error ? "The live source is offline" : "Nothing live yet"}
              action={
                <button
                  type="button"
                  className={`${pillButton} bg-white text-black`}
                  onClick={() => q.refetch()}
                >
                  Check again
                </button>
              }
            >
              {q.data?.error
                ? "The feed fills in automatically as soon as X is reachable again."
                : "New videos appear here as they take off."}
            </StatusMessage>
          </div>
        ) : (
          <div
            ref={scroller}
            className="no-scrollbar h-full snap-y snap-mandatory overflow-y-scroll"
          >
            {list.map((v, i) => (
              <FeedItem
                key={v.id}
                video={v}
                index={i}
                active={i === active}
                near={Math.abs(i - active) <= 1}
                muted={muted}
                onSoundBlocked={() => setMuted(true)}
              />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}

function FeedItem({
  video,
  index,
  active,
  near,
  muted,
  onSoundBlocked,
}: {
  video: Video;
  index: number;
  active: boolean;
  near: boolean;
  muted: boolean;
  onSoundBlocked: () => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const saved = useIsSaved(video.id);
  const { voted, toggle: toggleVote } = useVote(video);
  const [paused, setPaused] = useState(false);
  const soundBlocked = useRef(onSoundBlocked);
  soundBlocked.current = onSoundBlocked;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (active) {
      el.play().catch(() => {
        if (el.muted) return setPaused(true);
        // The browser refused autoplay with sound: play muted; the speaker button unmutes.
        el.muted = true;
        soundBlocked.current();
        el.play().catch(() => setPaused(true));
      });
      updateLibrary((l) => addHistory(l, video));
      recordView(video.id);
    } else {
      el.pause();
      el.currentTime = 0;
    }
  }, [active, video]);

  const side = "flex flex-col items-center gap-1 text-[12px] font-semibold";
  const sideBtn = "grid size-12 place-items-center rounded-full bg-white/10 backdrop-blur";

  return (
    <section
      data-index={index}
      className="relative h-dvh w-full snap-start snap-always overflow-hidden"
    >
      {near ? (
        <video
          ref={ref}
          src={video.video.url}
          poster={video.video.poster ?? undefined}
          className="absolute inset-0 size-full object-contain"
          muted={muted}
          loop
          playsInline
          preload={active ? "auto" : "metadata"}
          onClick={(e) => {
            const el = e.currentTarget;
            if (el.paused) {
              el.play();
              setPaused(false);
            } else {
              el.pause();
              setPaused(true);
            }
          }}
          onPlay={() => setPaused(false)}
        />
      ) : (
        video.video.poster && (
          <img
            src={video.video.poster}
            alt=""
            className="absolute inset-0 size-full object-contain"
          />
        )
      )}
      {paused && active && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-6xl opacity-80">
          ▶
        </div>
      )}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/80 to-transparent" />

      <div className="absolute bottom-[calc(5.5rem+env(safe-area-inset-bottom))] right-3 flex flex-col gap-4 md:bottom-8">
        <button type="button" className={side} aria-pressed={voted} onClick={toggleVote}>
          <span className={`${sideBtn} ${voted ? "bg-[#3e7c80]" : ""}`}>
            <ThumbsUp className="size-6 fill-white" strokeWidth={1.5} />
          </span>
          {voted ? "Voted" : compact(video.stats.likes)}
        </button>
        <button
          type="button"
          className={side}
          aria-pressed={saved}
          onClick={() => updateLibrary((l) => toggleSaved(l, video))}
        >
          <span className={sideBtn}>
            <Bookmark className={`size-6 ${saved ? "fill-primary text-primary" : ""}`} />
          </span>
          {saved ? "Saved" : "Save"}
        </button>
        <button type="button" className={side} onClick={() => shareVideo(video)}>
          <span className={sideBtn}>
            <Share className="size-6" />
          </span>
          Share
        </button>
        <a className={side} href={video.url} target="_blank" rel="noreferrer">
          <span className={sideBtn}>
            <ExternalLink className="size-6" />
          </span>
          X
        </a>
      </div>

      <div className="absolute bottom-[calc(5.5rem+env(safe-area-inset-bottom))] left-4 right-20 space-y-2 md:bottom-8">
        <AuthorRow video={video} dark />
        {video.text && (
          <p className="line-clamp-3 text-[15px] leading-snug drop-shadow">{video.text}</p>
        )}
      </div>
    </section>
  );
}
