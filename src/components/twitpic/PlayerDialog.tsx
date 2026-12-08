import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Heart,
  MessageCircle,
  Pause,
  Play,
  Repeat2,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type RefObject } from "react";
import { compact, timeAgo } from "@/lib/twitpic/format";
import { recordView } from "@/lib/twitpic/api";
import { addHistory, updateLibrary } from "@/lib/twitpic/library";
import { pausePreviews } from "@/lib/twitpic/preview";
import { startPlayback, updateSettings } from "@/lib/twitpic/settings";
import type { Video } from "@/lib/twitpic/types";
import { Verified } from "./icons";
import { VideoActions } from "./VideoActions";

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
  // Videos play with nothing on top; a tap on the video shows the controls, the post and its buttons.
  const [chrome, setChrome] = useState(false);
  const playback = usePlayback(ref, video?.id ?? "");

  useEffect(() => {
    if (video) {
      updateLibrary((l) => addHistory(l, video));
      recordView(video.id);
    }
    setChrome(false);
  }, [video]);

  const open = index !== null;
  useEffect(() => (open ? pausePreviews() : undefined), [open]);

  useEffect(() => {
    if (ref.current && video) startPlayback(ref.current);
  }, [video]);

  useEffect(() => {
    if (index === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onIndex(null);
      if (e.key === "ArrowRight" && index < videos.length - 1) onIndex(index + 1);
      if (e.key === "ArrowLeft" && index > 0) onIndex(index - 1);
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [index, videos.length, onIndex]);

  if (!video || index === null) return null;
  const navBtn =
    "grid size-11 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20 disabled:opacity-30";
  const roundBtn =
    "pointer-events-auto grid size-11 place-items-center rounded-full bg-black/45 text-white backdrop-blur";

  const el = () => ref.current;
  const togglePlay = () => {
    const v = el();
    if (!v) return;
    if (v.paused) v.play().catch(() => {});
    else v.pause();
  };
  const skip = (s: number) => {
    const v = el();
    if (!v) return;
    v.currentTime = Math.min(Math.max(v.currentTime + s, 0), Math.max((v.duration || 0) - 0.5, 0));
  };
  const toggleSound = () => {
    const v = el();
    if (!v) return;
    v.muted = !v.muted;
    updateSettings({ soundOnOpen: !v.muted });
    v.play().catch(() => {});
  };
  const fade = `transition-opacity duration-200 ${chrome ? "opacity-100" : "pointer-events-none opacity-0"}`;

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
        className="relative h-dvh w-full max-w-[520px] overflow-hidden bg-black text-white sm:h-[min(90dvh,900px)] sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <video
          key={video.id}
          ref={ref}
          src={video.video.url}
          poster={video.video.poster ?? undefined}
          className="absolute inset-0 size-full cursor-pointer object-contain"
          playsInline
          loop
          aria-label={chrome ? "Hide details" : "Show details and controls"}
          onClick={() => setChrome((c) => !c)}
        />

        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/55 to-transparent ${fade}`}
        />
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 bottom-0 h-[420px] bg-gradient-to-t from-black/90 to-transparent ${fade}`}
        />

        <div
          className={`pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between p-3 pt-[max(0.75rem,env(safe-area-inset-top))] ${fade}`}
          inert={!chrome}
        >
          <button
            type="button"
            aria-label={playback.muted ? "Unmute" : "Mute"}
            className={roundBtn}
            onClick={toggleSound}
          >
            {playback.muted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
          </button>
          <button
            type="button"
            aria-label="Close"
            className={roundBtn}
            onClick={() => onIndex(null)}
          >
            <X className="size-6" />
          </button>
        </div>

        <div
          className={`pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 items-center justify-center gap-12 ${fade}`}
          inert={!chrome}
        >
          <button
            type="button"
            aria-label="Back 10 seconds"
            className="pointer-events-auto grid size-14 place-items-center"
            onClick={() => skip(-10)}
          >
            <RotateCcw className="size-8" />
          </button>
          <button
            type="button"
            aria-label={playback.playing ? "Pause" : "Play"}
            className="pointer-events-auto grid size-[72px] place-items-center rounded-full bg-black/40"
            onClick={togglePlay}
          >
            {playback.playing ? (
              <Pause className="size-9 fill-current" />
            ) : (
              <Play className="size-9 translate-x-0.5 fill-current" />
            )}
          </button>
          <button
            type="button"
            aria-label="Forward 10 seconds"
            className="pointer-events-auto grid size-14 place-items-center"
            onClick={() => skip(10)}
          >
            <RotateCw className="size-8" />
          </button>
        </div>

        <div
          className={`absolute inset-x-0 bottom-0 space-y-3 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] ${fade}`}
          inert={!chrome}
        >
          <div className="flex items-center gap-3 text-[13px] font-medium tabular-nums text-white/85">
            <span className="min-w-9">{clock(playback.time)}</span>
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
              className="h-1 flex-1 cursor-pointer accent-white"
            />
            <span className="min-w-10 text-right">-{clock(playback.duration - playback.time)}</span>
          </div>
          <AuthorRow video={video} dark />
          {video.text && (
            <p className="line-clamp-4 whitespace-pre-line text-[15px] leading-snug">
              {video.text}
            </p>
          )}
          <Stats video={video} dark />
          <VideoActions video={video} dark />
          <div className="flex justify-between sm:hidden">
            <button
              type="button"
              className="min-h-11 px-2 text-[14px] font-semibold text-white disabled:opacity-30"
              disabled={index === 0}
              onClick={() => onIndex(index - 1)}
            >
              ‹ Previous
            </button>
            <button
              type="button"
              className="min-h-11 px-2 text-[14px] font-semibold text-white disabled:opacity-30"
              disabled={index >= videos.length - 1}
              onClick={() => onIndex(index + 1)}
            >
              Next ›
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
