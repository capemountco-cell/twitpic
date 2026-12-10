import { Play } from "lucide-react";
import { useRef } from "react";
import { useLike } from "./VideoActions";
import { HeartIcon, rankBadgeClass } from "./icons";
import { usePreviewActive } from "@/lib/twitpic/preview";
import { useSettings } from "@/lib/twitpic/settings";
import type { Video } from "@/lib/twitpic/types";

export function XLogo({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

/** Ranking card: tall 9:16 thumbnail, a "#N" rank pill (podium colours for the top three) and a heart. */
export function VideoTile({
  video,
  rank,
  onOpen,
}: {
  video: Video;
  rank?: number | undefined;
  onOpen: () => void;
}) {
  const { liked, toggle } = useLike(video);
  const box = useRef<HTMLDivElement>(null);
  const { autoplayPreviews } = useSettings();
  const previewing = usePreviewActive(video.id, box, autoplayPreviews);

  return (
    <div ref={box} className="relative aspect-[9/16] w-full overflow-hidden rounded-2xl bg-surface">
      <button
        type="button"
        onClick={onOpen}
        className="group absolute inset-0 block outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`Play video by ${video.author.name}${video.text ? `: ${video.text.slice(0, 80)}` : ""}`}
      >
        {video.video.poster ? (
          <img
            src={video.video.poster}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <span className="grid size-full place-items-center text-muted-foreground">
            <Play className="size-8" />
          </span>
        )}
      </button>

      {previewing && <GridPreview src={video.video.url} />}

      <span className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/60 to-transparent" />

      {rank !== undefined && (
        <span
          className={`pointer-events-none absolute left-2 top-2 flex h-6 items-center rounded-lg px-2 font-display text-[13px] font-bold tabular-nums ${rankBadgeClass(rank)}`}
        >
          #{rank}
        </span>
      )}

      <button
        type="button"
        aria-pressed={liked}
        aria-label={liked ? "Unlike" : "Like"}
        onClick={toggle}
        className="absolute bottom-0.5 right-0.5 grid size-11 place-items-center"
      >
        <HeartIcon
          className={`size-6 drop-shadow-[0_1px_2px_rgba(0,0,0,0.55)] ${liked ? "text-like" : "text-white"}`}
          filled={liked}
        />
      </button>
    </div>
  );
}

/** Silent looping preview over the poster. Always muted, whatever the settings say. */
function GridPreview({ src }: { src: string }) {
  return (
    <video
      src={src}
      ref={(el) => {
        if (el) {
          el.muted = true;
          el.defaultMuted = true;
        }
      }}
      muted
      autoPlay
      loop
      playsInline
      preload="auto"
      disablePictureInPicture
      aria-hidden
      tabIndex={-1}
      onVolumeChange={(e) => {
        e.currentTarget.muted = true;
      }}
      onError={(e) => {
        e.currentTarget.style.display = "none";
      }}
      className="pointer-events-none absolute inset-0 size-full object-cover"
    />
  );
}

export function TileSkeleton() {
  return <div className="aspect-[9/16] w-full animate-pulse rounded-2xl bg-surface" />;
}
