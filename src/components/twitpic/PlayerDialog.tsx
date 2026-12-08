import { ChevronLeft, ChevronRight, Eye, Heart, MessageCircle, Repeat2, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { compact, timeAgo } from "@/lib/twitpic/format";
import { recordView } from "@/lib/twitpic/api";
import { addHistory, updateLibrary } from "@/lib/twitpic/library";
import { pausePreviews } from "@/lib/twitpic/preview";
import { startPlayback } from "@/lib/twitpic/settings";
import { SoundOverlay } from "./TapForSound";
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

type Props = { videos: Video[]; index: number | null; onIndex: (i: number | null) => void };

export function PlayerDialog({ videos, index, onIndex }: Props) {
  const video = index !== null ? videos[index] : undefined;
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (video) {
      updateLibrary((l) => addHistory(l, video));
      recordView(video.id);
    }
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
        aria-label="Close"
        className={`${navBtn} absolute right-3 top-3 z-10`}
        onClick={() => onIndex(null)}
      >
        <X className="size-6" />
      </button>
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
        className="flex max-h-dvh w-full max-w-[520px] flex-col overflow-hidden bg-background sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative flex min-h-0 flex-1 items-center justify-center bg-black">
          <video
            key={video.id}
            ref={ref}
            src={video.video.url}
            poster={video.video.poster ?? undefined}
            className="max-h-[70dvh] w-full object-contain"
            controls
            playsInline
            loop
            onEnded={() => index < videos.length - 1 && onIndex(index + 1)}
          />
          <SoundOverlay key={`s${video.id}`} video={ref} />
        </div>
        <div className="space-y-3 p-4">
          <AuthorRow video={video} />
          {video.text && (
            <p className="whitespace-pre-line text-[15px] leading-snug">{video.text}</p>
          )}
          <Stats video={video} />
          <VideoActions video={video} />
          <div className="flex justify-between sm:hidden">
            <button
              type="button"
              className="min-h-11 px-2 text-[14px] font-semibold text-primary disabled:opacity-30"
              disabled={index === 0}
              onClick={() => onIndex(index - 1)}
            >
              ‹ Previous
            </button>
            <button
              type="button"
              className="min-h-11 px-2 text-[14px] font-semibold text-primary disabled:opacity-30"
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
