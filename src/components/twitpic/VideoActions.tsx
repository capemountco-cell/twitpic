import { ExternalLink, Heart, Share } from "lucide-react";
import { toast } from "sonner";
import { vote } from "@/lib/twitpic/api";
import { compact } from "@/lib/twitpic/format";
import { setVoted, toggleSaved, updateLibrary, useLibrary, voterId } from "@/lib/twitpic/library";
import { track } from "@/lib/twitpic/taste";
import type { Video } from "@/lib/twitpic/types";

export function shareURL(v: Video): string {
  return typeof window !== "undefined" ? `${window.location.origin}/v/${v.id}` : `/v/${v.id}`;
}

export async function shareVideo(v: Video) {
  const url = shareURL(v);
  track({ kind: "share", id: v.id });
  const data = { title: `${v.author.name} on xvideo`, text: v.text.slice(0, 120), url };
  try {
    if (navigator.share) {
      await navigator.share(data);
      return;
    }
  } catch {
    return; // user dismissed the share sheet
  }
  try {
    await navigator.clipboard.writeText(url);
    toast.success("Link copied");
  } catch {
    toast.error("Couldn't copy the link");
  }
}

export function useIsSaved(id: string) {
  return useLibrary().saved.some((e) => e.video.id === id);
}

/**
 * One "Like": keeps the video in the Like tab (on this device) and counts as this browser's
 * xvideo vote. Rolls the vote back if the server doesn't take it.
 */
export function useLike(video: Video) {
  const lib = useLibrary();
  const liked = lib.saved.some((e) => e.video.id === video.id);
  const voted = lib.voted.includes(video.id);
  const toggle = async () => {
    const on = !liked;
    updateLibrary((l) => toggleSaved(l, video));
    track({ kind: on ? "like" : "unlike", id: video.id });
    if (voted === on) return;
    updateLibrary((l) => setVoted(l, video.id, on));
    try {
      await vote(video.id, voterId(), on);
    } catch {
      updateLibrary((l) => setVoted(l, video.id, !on));
    }
  };
  return { liked, toggle };
}

/** A big Like button and Share, plus On X unless it is shown elsewhere (as beside the author). */
export function VideoActions({
  video,
  dark = false,
  onX = true,
}: {
  video: Video;
  dark?: boolean;
  onX?: boolean;
}) {
  const { liked, toggle } = useLike(video);
  const round = `grid size-12 shrink-0 place-items-center rounded-full transition-colors ${
    dark ? "bg-white/15 text-white hover:bg-white/25" : "bg-secondary hover:bg-secondary/70"
  }`;
  return (
    <div className="flex gap-2.5">
      <button
        type="button"
        aria-pressed={liked}
        onClick={toggle}
        className={`flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full text-[16px] font-bold transition-colors ${
          liked
            ? "bg-like text-white"
            : dark
              ? "bg-white text-black hover:bg-white/90"
              : "bg-foreground text-background hover:bg-foreground/90"
        }`}
      >
        <Heart className={`size-5 ${liked ? "fill-current" : ""}`} aria-hidden />
        {liked ? "Liked" : "Like"}
        <span className="font-medium tabular-nums opacity-80">{compact(video.stats.likes)}</span>
      </button>
      <button type="button" aria-label="Share" className={round} onClick={() => shareVideo(video)}>
        <Share className="size-5" />
      </button>
      {onX && (
        <a
          className={round}
          href={video.url}
          onClick={() => track({ kind: "open_x", id: video.id })}
          target="_blank"
          rel="noreferrer"
          aria-label="Open on X"
        >
          <ExternalLink className="size-5" />
        </a>
      )}
    </div>
  );
}
