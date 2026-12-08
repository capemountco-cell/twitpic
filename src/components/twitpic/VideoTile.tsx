import { Play, Star, ThumbsUp } from "lucide-react";
import { toast } from "sonner";
import { vote } from "@/lib/twitpic/api";
import { setVoted, toggleSaved, updateLibrary, useLibrary, voterId } from "@/lib/twitpic/library";
import type { Video } from "@/lib/twitpic/types";

export function XLogo({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

export function useVote(video: Video) {
  const voted = useLibrary().voted.includes(video.id);
  const toggle = async () => {
    const on = !voted;
    updateLibrary((l) => setVoted(l, video.id, on));
    try {
      await vote(video.id, voterId(), on);
    } catch {
      updateLibrary((l) => setVoted(l, video.id, !on));
      toast.error("Couldn't record your vote");
    }
  };
  return { voted, toggle };
}

const glass = "bg-[rgba(70,70,70,0.55)] text-white backdrop-blur-[2px]";

/** Ranking card: tall 9:16 thumbnail, "No.N" pill, X badge, Save pill and thumbs-up. */
export function VideoTile({
  video,
  rank,
  onOpen,
}: {
  video: Video;
  rank?: number | undefined;
  onOpen: () => void;
}) {
  const saved = useLibrary().saved.some((e) => e.video.id === video.id);
  const { voted, toggle } = useVote(video);

  return (
    <div className="relative aspect-[9/16] w-full overflow-hidden rounded-md bg-secondary">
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

      {rank !== undefined && (
        <span
          className={`pointer-events-none absolute left-1 top-1 flex h-8 items-center rounded-full px-3 text-[15px] tabular-nums sm:left-1.5 sm:top-1.5 ${glass}`}
        >
          No.{rank}
        </span>
      )}

      <a
        href={video.url}
        target="_blank"
        rel="noreferrer"
        aria-label="Open on X"
        className="absolute right-1 top-1 grid size-9 place-items-center rounded-md bg-black text-white sm:right-1.5 sm:top-1.5"
      >
        <XLogo className="size-[22px]" />
      </a>

      <button
        type="button"
        aria-pressed={saved}
        onClick={() => {
          updateLibrary((l) => toggleSaved(l, video));
          toast(saved ? "Removed from Saved" : "Saved");
        }}
        className={`absolute bottom-1 left-1 flex h-11 items-center gap-1.5 rounded-full pl-4 pr-3.5 text-[16px] sm:bottom-1.5 sm:left-1.5 ${glass}`}
      >
        Save
        <Star className={`size-5 ${saved ? "fill-gold text-gold" : "fill-white text-white"}`} />
      </button>

      <button
        type="button"
        aria-pressed={voted}
        aria-label={voted ? "Remove thumbs up" : "Thumbs up"}
        onClick={toggle}
        className={`absolute bottom-1 right-1 grid size-11 place-items-center rounded-[3px] transition-colors sm:bottom-1.5 sm:right-1.5 ${
          voted ? "bg-[#3e7c80] text-white" : "bg-[#d6dee1] text-[#3e7c80]"
        }`}
      >
        <ThumbsUp className="size-6 fill-current" strokeWidth={1.5} />
      </button>
    </div>
  );
}

export function TileSkeleton() {
  return <div className="aspect-[9/16] w-full animate-pulse rounded-md bg-secondary" />;
}
