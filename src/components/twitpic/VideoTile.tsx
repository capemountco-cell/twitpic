import { Eye, Heart, Play } from "lucide-react";
import { compact, duration } from "@/lib/twitpic/format";
import type { Video } from "@/lib/twitpic/types";

const RANK_STYLES = ["bg-gold text-black", "bg-[#c0c6cc] text-black", "bg-[#d29a63] text-black"];

export function VideoTile({
  video,
  rank,
  onOpen,
}: {
  video: Video;
  rank?: number | undefined;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group relative block aspect-square w-full overflow-hidden rounded-xl bg-secondary text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={`Play video by ${video.author.name}${video.text ? `: ${video.text.slice(0, 80)}` : ""}`}
    >
      {video.video.poster ? (
        <img
          src={video.video.poster}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      ) : (
        <div className="grid size-full place-items-center text-muted-foreground">
          <Play className="size-8" />
        </div>
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/10" />
      {rank !== undefined && (
        <span
          className={`absolute left-2 top-2 grid h-7 min-w-7 place-items-center rounded-md px-1.5 text-[13px] font-bold tabular-nums shadow ${
            RANK_STYLES[rank - 1] ?? "bg-black/70 text-white"
          }`}
        >
          {rank}
        </span>
      )}
      {video.video.durationMs ? (
        <span className="absolute right-2 top-2 rounded bg-black/70 px-1.5 py-0.5 text-[12px] font-semibold tabular-nums text-white">
          {duration(video.video.durationMs)}
        </span>
      ) : null}
      <div className="absolute inset-x-2 bottom-2 flex items-center gap-3 text-[12px] font-semibold text-white">
        <span className="flex items-center gap-1">
          <Heart className="size-3.5 fill-white" />
          {compact(video.stats.likes)}
        </span>
        {video.stats.views > 0 && (
          <span className="flex items-center gap-1">
            <Eye className="size-3.5" />
            {compact(video.stats.views)}
          </span>
        )}
      </div>
      <span className="absolute inset-0 grid place-items-center opacity-0 transition-opacity group-hover:opacity-100">
        <span className="grid size-12 place-items-center rounded-full bg-black/60 text-white">
          <Play className="ml-0.5 size-6 fill-white" />
        </span>
      </span>
    </button>
  );
}

export function TileSkeleton() {
  return <div className="aspect-square w-full animate-pulse rounded-xl bg-secondary" />;
}
