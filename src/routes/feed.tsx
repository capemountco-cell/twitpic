import { createFileRoute, Link } from "@tanstack/react-router";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppShell } from "@/components/twitpic/AppShell";
import { PaidRefresh } from "@/components/twitpic/Coins";
import { AuthorRow } from "@/components/twitpic/PlayerDialog";
import { StatusMessage, ghostButton, pillButton } from "@/components/twitpic/StatusMessage";
import {
  HeartIcon,
  Logo,
  OfflineIcon,
  OpenIcon,
  RefreshIcon,
  ShareIcon,
} from "@/components/twitpic/icons";
import { shareVideo, useLike } from "@/components/twitpic/VideoActions";
import { fetchForYou, recordView, reportStart } from "@/lib/twitpic/api";
import { compact } from "@/lib/twitpic/format";
import { useWatchedHistory } from "@/lib/twitpic/watched";
import { mergeFeed } from "@/lib/twitpic/merge";
import { contentKey, readSettings, updateSettings, useSettings } from "@/lib/twitpic/settings";
import { flushEvents, track, useWatchTracking } from "@/lib/twitpic/taste";
import type { Video } from "@/lib/twitpic/types";
import { dropSnapshot, readSnapshot, saveSnapshot } from "@/lib/twitpic/snapshot";

/** Unreached For You videos older than this are not shown on the next visit. */
const FORYOU_SNAPSHOT_MAX_AGE = 6 * 3_600_000;

export const Route = createFileRoute("/feed")({
  head: () => ({
    meta: [
      { title: "For you — xvideo" },
      { name: "description", content: "Swipe through videos from X picked for what you watch." },
      { property: "og:title", content: "For you — xvideo" },
      {
        property: "og:description",
        content: "Swipe through videos from X picked for what you watch.",
      },
      // Different for every viewer: nothing for a search engine to list.
      { name: "robots", content: "noindex, follow" },
    ],
  }),
  component: Feed,
});

function Feed() {
  // "For you": videos ranked for this browser's taste, loaded in pages as the viewer swipes.
  const [list, setList] = useState<Video[]>([]);
  const [meta, setMeta] = useState<{
    loading: boolean;
    error: string | null;
    sourceError: string | null;
    refreshedAt: string | null;
    done: boolean;
  }>({ loading: true, error: null, sourceError: null, refreshedAt: null, done: false });
  const busy = useRef(false);
  // Bumped when the content choice changes, so a page loaded for the old choice is dropped.
  const gen = useRef(0);
  const content = contentKey(useSettings());
  const listRef = useRef<Video[]>([]);
  listRef.current = list;
  // Videos whose file wouldn't load (a deleted post, an expired link): dropped from the feed and
  // never taken back, so nobody swipes onto a blank screen.
  const broken = useRef(new Set<string>());
  const activeRef = useRef(0);
  const dropBroken = useCallback((id: string, index: number) => {
    broken.current.add(id);
    // One already swiped past stays put: taking it out would shift the screen to the next video.
    if (index >= activeRef.current) setList((cur) => cur.filter((v) => v.id !== id));
  }, []);
  // Starts from "Sound on when opening a video"; the speaker button changes it for this visit.
  const [muted, setMuted] = useState(true);
  useEffect(() => setMuted(!readSettings().soundOnOpen), []);
  /** The viewer's choice, remembered as "Sound on when opening a video". */
  const setSound = (on: boolean) => {
    setMuted(!on);
    updateSettings({ soundOnOpen: on });
  };
  const [active, setActive] = useState(0);
  activeRef.current = active;
  const scroller = useRef<HTMLDivElement>(null);
  // Only the video shows; a tap on it brings the logo, buttons, caption and bars back (and hides them).
  const [chrome, setChrome] = useState(false);

  const load = useCallback(async (reset = false) => {
    if (busy.current && !reset) return;
    busy.current = true;
    const mine = reset ? ++gen.current : gen.current;
    try {
      // The viewer's latest likes and skips first, so this page already follows them.
      await flushEvents();
      const page = await fetchForYou({
        // Small pages: each one is ranked with what the viewer did on the one before.
        limit: 6,
        exclude: [...(reset ? [] : listRef.current.map((v) => v.id)), ...broken.current],
      });
      if (mine !== gen.current) return;
      const fresh = page.videos.filter((v) => !broken.current.has(v.id));
      setList((cur) => (reset ? fresh : mergeFeed(cur, fresh).list));
      if (reset) {
        scroller.current?.scrollTo({ top: 0 });
        setActive(0);
      }
      setMeta({
        loading: false,
        error: null,
        sourceError: page.error,
        refreshedAt: page.refreshedAt,
        done: page.videos.length === 0,
      });
    } catch (e) {
      if (mine !== gen.current) return;
      setMeta((m) => ({ ...m, loading: false, error: e instanceof Error ? e.message : "Error" }));
    } finally {
      if (mine === gen.current) busy.current = false;
    }
  }, []);
  // Loads again from the top when the sensitive / 18+ choice changes. The videos this browser was
  // sent last time but hadn't reached yet play at once, while the next page loads behind them.
  useEffect(() => {
    const snap = readSnapshot<Video[]>(`foryou:${content}`, FORYOU_SNAPSHOT_MAX_AGE);
    if (snap?.value.length) {
      gen.current += 1;
      busy.current = false;
      listRef.current = snap.value;
      setList(snap.value);
      setActive(0);
      scroller.current?.scrollTo({ top: 0 });
      setMeta((m) => ({ ...m, loading: false, error: null }));
      void load();
    } else void load(true);
  }, [load, content]);
  // What's still ahead is kept for the next visit (never what was already on screen).
  useEffect(() => {
    if (!list.length) return;
    const ahead = list.slice(active + 1).filter((v) => !broken.current.has(v.id));
    if (ahead.length) saveSnapshot(`foryou:${content}`, ahead.slice(0, 12));
    else dropSnapshot(`foryou:${content}`);
  }, [list, active, content]);
  // Next page when the viewer is three videos from the end.
  useEffect(() => {
    if (list.length && !meta.done && active >= list.length - 3) void load();
  }, [active, list.length, meta.done, load]);
  // An empty page means the server is fetching more: ask again a little later.
  useEffect(() => {
    if (!meta.done) return;
    const t = setTimeout(() => setMeta((m) => ({ ...m, done: false })), 20_000);
    return () => clearTimeout(t);
  }, [meta.done]);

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

  // Keyboard and TV remote: down / up go to the next / previous video; left, right or OK bring the
  // buttons back so the remote can reach them. On the document, ahead of TV remote navigation.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const el = document.activeElement;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return;
      const root = scroller.current;
      if (!root || !listRef.current.length) return;
      const go = (i: number) => {
        if (el instanceof HTMLElement && root.contains(el)) el.blur();
        root.scrollTo({ top: i * root.clientHeight, behavior: "smooth" });
      };
      const at = activeRef.current;
      if (e.key === "ArrowDown" || e.key === "PageDown") {
        if (at < listRef.current.length - 1) go(at + 1);
      } else if ((e.key === "ArrowUp" || e.key === "PageUp") && at > 0) {
        go(at - 1);
      } else if (
        !chrome &&
        (e.key === "ArrowLeft" ||
          e.key === "ArrowRight" ||
          e.key === "ArrowUp" ||
          (e.key === "Enter" && (el === document.body || el === null)))
      ) {
        setChrome(true);
      } else return;
      e.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [chrome]);

  const loading = meta.loading && !list.length;
  // Loading, an error or an empty feed keep everything on, so the viewer can always get elsewhere.
  const showChrome = chrome || !list.length;
  const hidden = showChrome ? "" : "pointer-events-none opacity-0";

  return (
    <AppShell bare hideBar={!showChrome}>
      <div className="relative h-dvh bg-black text-white">
        {/* A soft shadow behind the header instead of a band, so the video runs to the top edge. */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 top-0 z-10 h-40 bg-gradient-to-b from-black/60 to-transparent transition-opacity duration-200 ${hidden}`}
        />
        <div
          inert={!showChrome}
          className={`absolute inset-x-4 top-[max(0.75rem,env(safe-area-inset-top))] z-20 flex items-center gap-2 transition-opacity duration-200 ${hidden}`}
        >
          <Link to="/" aria-label="xvideo home" className="flex min-h-11 items-center drop-shadow">
            <Logo className="h-5 opacity-70" />
          </Link>
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              aria-label={muted ? "Unmute" : "Mute"}
              onClick={() => setSound(muted)}
              className="grid size-11 place-items-center rounded-full border border-white/18 bg-black/45 backdrop-blur-md"
            >
              {muted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
            </button>
            <PaidRefresh
              range="live"
              refreshedAt={meta.refreshedAt}
              onDone={() => void load(true)}
              dark
            />
          </div>
        </div>

        {loading ? (
          <div className="grid h-full place-items-center">
            <div className="size-10 animate-spin rounded-full border-4 border-white/20 border-t-white" />
          </div>
        ) : !list.length ? (
          <div className="grid h-full place-items-center [&_p]:text-white/70">
            <StatusMessage
              icon={<OfflineIcon className="size-10" />}
              title={
                meta.error
                  ? "Your feed is taking a while"
                  : meta.sourceError
                    ? "The video source is offline"
                    : "Nothing here yet"
              }
              action={
                <>
                  <button type="button" className={pillButton} onClick={() => void load(true)}>
                    <RefreshIcon className="size-[18px]" />
                    Try again
                  </button>
                  <Link to="/" className={ghostButton}>
                    Browse Top instead
                  </Link>
                </>
              }
            >
              {(meta.error ?? meta.sourceError)
                ? "The server didn't answer in time. Your coins and likes are safe."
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
                next={i === active + 1}
                muted={muted}
                onSoundBlocked={() => setMuted(true)}
                chrome={showChrome}
                onToggleChrome={() => setChrome((c) => !c)}
                onBroken={dropBroken}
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
  next,
  muted,
  onSoundBlocked,
  chrome,
  onToggleChrome,
  onBroken,
}: {
  video: Video;
  index: number;
  active: boolean;
  near: boolean;
  /** The video after the one on screen: it downloads now, so a swipe starts it at once. */
  next: boolean;
  muted: boolean;
  onSoundBlocked: () => void;
  chrome: boolean;
  onToggleChrome: () => void;
  onBroken: (id: string, index: number) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const { liked, toggle: toggleLike } = useLike(video);
  const { showOnX } = useSettings();
  useWatchTracking(ref, video.id, active && near);
  useWatchedHistory(ref, video, active && near);
  const [paused, setPaused] = useState(false);
  // Safari takes the poster down as soon as play() is called, long before the first frame is
  // drawn, which left only the blurred glow on screen. The still stays on top until it moves.
  const [moving, setMoving] = useState(false);
  // When this video came on screen, to report how long it took to start (see reportStart).
  const startedAt = useRef<number | null>(null);
  const wasActive = useRef(false);
  /** Its file was let go after the viewer swiped past (see below). */
  const unloaded = useRef(false);
  const soundBlocked = useRef(onSoundBlocked);
  soundBlocked.current = onSoundBlocked;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (active) {
      // Unloaded when the viewer swiped past it (below): load it again.
      if (unloaded.current) {
        unloaded.current = false;
        el.src = video.video.url;
      }
      el.play().catch(() => {
        if (el.muted) return setPaused(true);
        // The browser refused autoplay with sound: play muted; the speaker button unmutes.
        el.muted = true;
        soundBlocked.current();
        el.play().catch(() => setPaused(true));
      });
      recordView(video.id);
      startedAt.current = performance.now();
      wasActive.current = true;
      return undefined;
    }
    el.pause();
    setMoving(false);
    if (startedAt.current !== null) {
      // Swiped on before it started: report how long the viewer waited.
      reportStart(video, (performance.now() - startedAt.current) / 1000, true);
      startedAt.current = null;
    }
    if (wasActive.current) {
      // A video swiped past would keep downloading the rest of its file in the background, slowing
      // the one on screen. It stops, and loads again if the viewer comes back to it.
      unloaded.current = true;
      el.removeAttribute("src");
      el.load();
    } else {
      el.currentTime = 0;
    }
    wasActive.current = false;
    return undefined;
  }, [active, video]);

  const togglePause = () => {
    const el = ref.current;
    if (!el) return;
    // The button shows what the video is really doing: the element's play and pause events set it,
    // so a play the browser refuses (Low Power Mode, no autoplay) leaves a single play button.
    if (el.paused) el.play().catch(() => setPaused(true));
    else el.pause();
  };

  // Vertical videos fill the screen (a sliver off the sides) so a swipe shows picture meeting
  // picture; only wide ones, which would lose too much, sit in the middle on their glow.
  const { width: w, height: h } = video.video;
  const fit = (w && h ? w / h : 9 / 16) <= 0.62 ? "object-cover" : "object-contain";

  const side = "flex flex-col items-center gap-1 text-[12px] font-semibold";
  const sideBtn =
    "grid size-12 place-items-center rounded-full border border-white/12 bg-black/45 backdrop-blur-md";

  return (
    <section
      data-index={index}
      className="relative h-dvh w-full snap-start snap-always overflow-hidden"
    >
      {/* A 3-pixel line between one video and the next, the only gap a swipe shows. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 z-[5] h-[3px] bg-black"
      />
      {/* The bars around a wide or short video glow with its own colours instead of staying black,
          so a swipe never passes through an empty screen. Only nearby videos draw it (blur costs). */}
      {near && video.video.poster && (
        <img
          src={video.video.poster}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 size-full scale-125 object-cover blur-3xl brightness-[0.45] saturate-150"
        />
      )}
      {near ? (
        <video
          ref={ref}
          src={video.video.url}
          poster={video.video.poster ?? undefined}
          className={`feed-fade absolute inset-0 size-full ${fit}`}
          muted={muted}
          loop
          playsInline
          preload={active || next ? "auto" : "metadata"}
          onClick={onToggleChrome}
          onPlay={() => setPaused(false)}
          onTimeUpdate={(e) => {
            if (moving || e.currentTarget.currentTime <= 0) return;
            setMoving(true);
            if (active && startedAt.current !== null) {
              reportStart(video, (performance.now() - startedAt.current) / 1000);
              startedAt.current = null;
            }
          }}
          // The next video loads while this one plays, so one that won't load is gone before the
          // viewer gets to it (and the one on screen is replaced by the next).
          onError={() => !unloaded.current && onBroken(video.id, index)}
          onPause={() => active && setPaused(true)}
        />
      ) : (
        video.video.poster && (
          <img
            src={video.video.poster}
            alt=""
            className={`absolute inset-0 size-full ${fit}`}
            onClick={onToggleChrome}
          />
        )
      )}
      {near && !moving && video.video.poster && (
        <img
          src={video.video.poster}
          alt=""
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 size-full ${fit}`}
        />
      )}
      {chrome && active && near ? (
        <button
          type="button"
          aria-label={paused ? "Play" : "Pause"}
          onClick={togglePause}
          className="absolute left-1/2 top-1/2 grid size-[72px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-black/40"
        >
          {paused ? (
            <Play className="size-8 fill-white" />
          ) : (
            <Pause className="size-8 fill-white" />
          )}
        </button>
      ) : (
        paused &&
        active && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center opacity-80">
            <Play className="size-14 fill-white" />
          </div>
        )
      )}
      <div
        className={`pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/80 to-transparent transition-opacity duration-200 ${chrome ? "" : "opacity-0"}`}
      />

      <div
        inert={!chrome}
        className={`absolute bottom-[calc(9rem+env(safe-area-inset-bottom))] right-3 flex flex-col gap-4 transition-opacity duration-200 md:bottom-8 ${chrome ? "" : "pointer-events-none opacity-0"}`}
      >
        <button
          type="button"
          className={side}
          aria-pressed={liked}
          aria-label={liked ? "Unlike" : "Like"}
          onClick={toggleLike}
        >
          <span className={sideBtn}>
            <HeartIcon className={`size-[26px] ${liked ? "text-like" : ""}`} filled={liked} />
          </span>
          {compact(video.stats.likes)}
        </button>
        <button type="button" className={side} onClick={() => shareVideo(video)}>
          <span className={sideBtn}>
            <ShareIcon className="size-6" />
          </span>
          Share
        </button>
        {showOnX && (
          <a
            className={side}
            href={video.url}
            target="_blank"
            rel="noreferrer"
            onClick={() => track({ kind: "open_x", id: video.id })}
          >
            <span className={sideBtn}>
              <OpenIcon className="size-[22px]" />
            </span>
            Open
          </a>
        )}
      </div>

      <div
        inert={!chrome}
        className={`absolute bottom-[calc(9rem+env(safe-area-inset-bottom))] left-4 right-20 space-y-2 transition-opacity duration-200 md:bottom-8 ${chrome ? "" : "pointer-events-none opacity-0"}`}
      >
        <AuthorRow video={video} dark />
        {video.text && (
          <p className="line-clamp-3 text-[15px] leading-snug drop-shadow">{video.text}</p>
        )}
      </div>
    </section>
  );
}
