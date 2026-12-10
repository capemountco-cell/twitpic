import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  Heart,
  MessageCircle,
  Play,
  Repeat2,
  Share,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { compact, timeAgo } from "@/lib/twitpic/format";
import { recordView } from "@/lib/twitpic/api";
import { useWatchedHistory } from "@/lib/twitpic/watched";
import { pausePreviews } from "@/lib/twitpic/preview";
import { startPlayback, updateSettings, useSettings } from "@/lib/twitpic/settings";
import { track, useWatchTracking } from "@/lib/twitpic/taste";
import type { Video } from "@/lib/twitpic/types";
import { Verified } from "./icons";
import { shareVideo, useLike } from "./VideoActions";

export function AuthorRow({ video, dark = false }: { video: Video; dark?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      {video.author.avatar ? (
        <img
          src={video.author.avatar}
          alt=""
          referrerPolicy="no-referrer"
          className="size-10 rounded-full bg-secondary object-cover"
        />
      ) : (
        <div
          className={`grid size-10 place-items-center rounded-full font-bold uppercase ${dark ? "bg-white/20 text-white" : "bg-secondary"}`}
        >
          {video.author.name[0] ?? "?"}
        </div>
      )}
      <div className="min-w-0 leading-tight">
        <div className="flex items-center gap-1 text-[15px] font-bold">
          <span className="truncate">{video.author.name}</span>
          {video.author.verified && <Verified />}
        </div>
        <div className={`truncate text-[14px] ${dark ? "text-white/70" : "text-muted-foreground"}`}>
          @{video.author.handle} · {timeAgo(video.createdAt)}
        </div>
      </div>
    </div>
  );
}

export function Stats({ video, dark = false }: { video: Video; dark?: boolean }) {
  const cls = `flex items-center gap-1.5 ${dark ? "text-white/80" : "text-muted-foreground"}`;
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-1 text-[14px] tabular-nums">
      <span className={cls}>
        <Heart className="size-4 text-like" /> {compact(video.stats.likes)}
      </span>
      <span className={cls}>
        <Repeat2 className="size-4" /> {compact(video.stats.retweets)}
      </span>
      <span className={cls}>
        <MessageCircle className="size-4" /> {compact(video.stats.replies)}
      </span>
      {video.stats.views > 0 && (
        <span className={cls}>
          <Eye className="size-4" /> {compact(video.stats.views)}
        </span>
      )}
    </div>
  );
}

/** "1.2K views · 340 reposts · 12 replies" */
export function statsLine(video: Video) {
  const parts = [
    video.stats.views > 0 ? `${compact(video.stats.views)} views` : null,
    `${compact(video.stats.retweets)} reposts`,
    `${compact(video.stats.replies)} replies`,
  ];
  return parts.filter(Boolean).join(" · ");
}

const SPEEDS = [1, 1.5, 2, 0.5];

function clock(s: number) {
  const t = Math.max(0, Math.floor(Number.isFinite(s) ? s : 0));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}

/** Play/pause, skip, sound and the scrub bar for the player's <video>, which has no built-in controls. */
function usePlayback(ref: RefObject<HTMLVideoElement | null>, id: string) {
  const [state, setState] = useState({ playing: false, muted: true, time: 0, duration: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const sync = () =>
      setState({
        playing: !el.paused,
        muted: el.muted,
        time: el.currentTime,
        duration: Number.isFinite(el.duration) ? el.duration : 0,
      });
    const events = [
      "play",
      "pause",
      "timeupdate",
      "durationchange",
      "volumechange",
      "loadedmetadata",
    ];
    events.forEach((e) => el.addEventListener(e, sync));
    sync();
    return () => events.forEach((e) => el.removeEventListener(e, sync));
  }, [ref, id]);
  return state;
}

type Props = { videos: Video[]; index: number | null; onIndex: (i: number | null) => void };

export function PlayerDialog({ videos, index, onIndex }: Props) {
  const video = index !== null ? videos[index] : undefined;
  const ref = useRef<HTMLVideoElement>(null);
  const playback = usePlayback(ref, video?.id ?? "");
  useWatchTracking(ref, video?.id ?? "", !!video);
  useWatchedHistory(ref, video, !!video);
  const [expanded, setExpanded] = useState(false);
  const [rate, setRate] = useState(1);
  const swipe = useRef<number | null>(null);

  useEffect(() => {
    if (video) {
      recordView(video.id);
    }
    setExpanded(false);
  }, [video]);

  useEffect(() => {
    if (ref.current) ref.current.playbackRate = rate;
  }, [rate, video]);

  const open = index !== null;
  const [pull, setPull] = useState(0);
  useEffect(() => (open ? pausePreviews() : undefined), [open]);

  useEffect(() => {
    if (ref.current && video) startPlayback(ref.current);
  }, [video]);

  useEffect(() => {
    if (index === null) return;
    // On the document, so it runs before TV remote navigation (on the window) and can claim a key.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onIndex(null);
      else if (e.key === "ArrowRight" && index < videos.length - 1) onIndex(index + 1);
      else if (e.key === "ArrowLeft" && index > 0) onIndex(index - 1);
      else return;
      e.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [index, videos.length, onIndex]);

  if (!video || index === null) return null;
  const navBtn =
    "grid size-11 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20 disabled:opacity-30";

  const el = () => ref.current;
  const togglePlay = () => {
    const v = el();
    if (!v) return;
    if (v.paused) v.play().catch(() => {});
    else v.pause();
  };
  const toggleSound = () => {
    const v = el();
    if (!v) return;
    v.muted = !v.muted;
    updateSettings({ soundOnOpen: !v.muted });
    v.play().catch(() => {});
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Video by ${video.author.name}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-0 sm:p-6"
      onClick={() => onIndex(null)}
    >
      <button
        type="button"
        aria-label="Previous video"
        className={`${navBtn} absolute left-4 top-1/2 hidden -translate-y-1/2 sm:grid`}
        disabled={index === 0}
        onClick={(e) => {
          e.stopPropagation();
          onIndex(index - 1);
        }}
      >
        <ChevronLeft className="size-6" />
      </button>
      <button
        type="button"
        aria-label="Next video"
        className={`${navBtn} absolute right-4 top-1/2 hidden -translate-y-1/2 sm:grid`}
        disabled={index >= videos.length - 1}
        onClick={(e) => {
          e.stopPropagation();
          onIndex(index + 1);
        }}
      >
        <ChevronRight className="size-6" />
      </button>

      <div
        className="relative h-dvh w-full max-w-[520px] touch-pan-x overflow-hidden bg-black text-white sm:h-[min(90dvh,900px)] sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
        style={
          pull > 0
            ? { transform: `translateY(${pull}px)`, opacity: 1 - Math.min(pull / 400, 0.5) }
            : undefined
        }
        onTouchStart={(e) => {
          swipe.current = e.touches[0]?.clientY ?? null;
        }}
        onTouchMove={(e) => {
          // On the first video there is nothing above, so pulling down drags the player away.
          const start = swipe.current;
          const y = e.touches[0]?.clientY;
          if (index === 0 && start !== null && y !== undefined) setPull(Math.max(0, y - start));
        }}
        onTouchEnd={(e) => {
          const start = swipe.current;
          swipe.current = null;
          setPull(0);
          const end = e.changedTouches[0]?.clientY;
          if (start === null || end === undefined) return;
          const dy = end - start;
          if (dy < -60 && index < videos.length - 1) onIndex(index + 1);
          else if (dy > 60 && index > 0) onIndex(index - 1);
          else if (dy > 100 && index === 0) onIndex(null);
        }}
        onTouchCancel={() => {
          swipe.current = null;
          setPull(0);
        }}
      >
        {video.video.poster && (
          <img
            key={`glow-${video.id}`}
            src={video.video.poster}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 size-full scale-125 object-cover blur-3xl brightness-[0.45] saturate-150"
          />
        )}
        <video
          key={video.id}
          ref={ref}
          src={video.video.url}
          poster={video.video.poster ?? undefined}
          className="absolute inset-0 size-full object-contain"
          playsInline
          loop
        />
        <TapLayer
          key={`tap-${video.id}`}
          video={video}
          label={playback.playing ? "Pause" : "Play"}
          onTap={togglePlay}
        />

        {!playback.playing && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-1/2 grid size-20 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-black/40"
          >
            <Play className="size-9 translate-x-0.5 fill-white text-white" />
          </div>
        )}

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/50 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-80 bg-gradient-to-t from-black/75 to-transparent"
        />

        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between px-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
          <button
            type="button"
            aria-label="Close"
            className="pointer-events-auto grid size-11 place-items-center"
            onClick={() => onIndex(null)}
          >
            <ChevronDown className="size-7 drop-shadow" />
          </button>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label={`Playback speed ${rate}x`}
              className="pointer-events-auto grid h-11 min-w-11 place-items-center text-[15px] font-bold drop-shadow"
              onClick={() => setRate((r) => SPEEDS[(SPEEDS.indexOf(r) + 1) % SPEEDS.length]!)}
            >
              {rate}x
            </button>
            <button
              type="button"
              aria-label={playback.muted ? "Unmute" : "Mute"}
              className="pointer-events-auto grid size-11 place-items-center"
              onClick={toggleSound}
            >
              {playback.muted ? (
                <VolumeX className="size-6 drop-shadow" />
              ) : (
                <Volume2 className="size-6 drop-shadow" />
              )}
            </button>
          </div>
        </div>

        <SideRail video={video} />

        <div className="pointer-events-none absolute bottom-[calc(2.5rem+env(safe-area-inset-bottom))] left-4 right-[84px] space-y-1.5">
          <div className="flex items-center gap-1.5 text-[16px] font-bold drop-shadow">
            <span className="truncate">{video.author.name}</span>
            {video.author.verified && <Verified />}
            <span className="shrink-0 font-normal text-white/75">· {timeAgo(video.createdAt)}</span>
          </div>
          {video.text && (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((e) => !e)}
              className={`pointer-events-auto block w-full whitespace-pre-line text-left text-[15px] leading-snug drop-shadow ${expanded ? "max-h-48 overflow-y-auto" : "line-clamp-2"}`}
            >
              {video.text}
            </button>
          )}
          <p className="text-[13px] tabular-nums text-white/70">{statsLine(video)}</p>
        </div>

        <div className="absolute inset-x-0 bottom-[env(safe-area-inset-bottom)] flex h-10 items-center gap-2.5 px-4 text-[12px] tabular-nums">
          {!playback.playing && <span>{clock(playback.time)}</span>}
          <input
            type="range"
            aria-label="Playback position"
            min={0}
            max={playback.duration || 0}
            step={0.1}
            value={Math.min(playback.time, playback.duration || 0)}
            onChange={(e) => {
              const v = el();
              if (v) v.currentTime = Number(e.target.value);
            }}
            style={
              {
                "--p": `${playback.duration ? (playback.time / playback.duration) * 100 : 0}%`,
              } as CSSProperties
            }
            className={`seek h-4 flex-1 cursor-pointer ${playback.playing ? "" : "seek-paused"}`}
          />
          {!playback.playing && <span>{clock(playback.duration)}</span>}
        </div>
      </div>
    </div>
  );
}

/** TikTok-style column on the right: like (with count), share, open on X. */
function SideRail({ video }: { video: Video }) {
  const { liked, toggle } = useLike(video);
  const { showOnX } = useSettings();
  const item =
    "pointer-events-auto flex w-14 flex-col items-center gap-0.5 text-[13px] font-bold drop-shadow";
  return (
    <div className="pointer-events-none absolute bottom-[calc(7rem+env(safe-area-inset-bottom))] right-2 flex flex-col items-center gap-[18px]">
      <button
        type="button"
        aria-label={liked ? "Unlike" : "Like"}
        aria-pressed={liked}
        className={item}
        onClick={() => void toggle()}
      >
        <Heart className={`size-[34px] ${liked ? "fill-like text-like" : ""}`} strokeWidth={1.8} />
        {compact(video.stats.likes + (liked ? 1 : 0))}
      </button>
      <button
        type="button"
        aria-label="Share"
        className={item}
        onClick={() => void shareVideo(video)}
      >
        <Share className="size-8" strokeWidth={1.8} />
        Share
      </button>
      {showOnX && (
        <a
          href={video.url}
          target="_blank"
          rel="noreferrer"
          aria-label="Open on X"
          onClick={() => track({ kind: "open_x", id: video.id })}
          className={item}
        >
          <ExternalLink className="size-[30px]" strokeWidth={1.8} />
          On X
        </a>
      )}
    </div>
  );
}

/** Over the video: one tap shows or hides the controls; a double tap likes it, with a heart burst. */
function TapLayer({ video, label, onTap }: { video: Video; label: string; onTap: () => void }) {
  const { liked, toggle } = useLike(video);
  const [burst, setBurst] = useState(0);
  const timer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    [],
  );
  return (
    <button
      type="button"
      aria-label={label}
      className="absolute inset-0 size-full cursor-pointer"
      onClick={() => {
        if (timer.current) {
          window.clearTimeout(timer.current);
          timer.current = null;
          if (!liked) toggle();
          setBurst((b) => b + 1);
          return;
        }
        timer.current = window.setTimeout(() => {
          timer.current = null;
          onTap();
        }, 250);
      }}
    >
      {burst > 0 && (
        <Heart
          key={burst}
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-1/2 size-24 animate-[heart-burst_700ms_ease-out_forwards] fill-like text-like drop-shadow-lg"
        />
      )}
    </button>
  );
}
