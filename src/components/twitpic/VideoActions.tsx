import { HeartIcon, OpenIcon, ShareIcon } from "./icons";
import { vote } from "@/lib/twitpic/api";
import { compact } from "@/lib/twitpic/format";
import { setVoted, toggleSaved, updateLibrary, useLibrary, voterId } from "@/lib/twitpic/library";
import { useSettings } from "@/lib/twitpic/settings";
import { track } from "@/lib/twitpic/taste";
import { openShare, tinyURL } from "./ShareSheet";
import type { Video } from "@/lib/twitpic/types";

export function shareURL(v: Video): string {
  return tinyURL(v);
}

/** Every Share button opens the system share sheet with the video's tiny link. */
export function shareVideo(v: Video) {
  openShare(v);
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

/** A big Like button and Share, plus On X when the "Show On X button" setting is on. */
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
  const showOnX = useSettings().showOnX && onX;
  const round = `grid size-12 shrink-0 place-items-center rounded-full transition-colors ${
    dark
      ? "border border-white/12 bg-black/45 text-white backdrop-blur-md hover:bg-black/60"
      : "border border-line bg-surface hover:bg-secondary"
  }`;
  return (
    <div className="flex gap-2.5">
      <button
        type="button"
        aria-pressed={liked}
        onClick={toggle}
        className={`flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl text-[16px] font-semibold transition-colors ${
          liked
            ? "bg-like text-white"
            : dark
              ? "bg-white text-black hover:bg-white/90"
              : "bg-foreground text-background hover:bg-foreground/90"
        }`}
      >
        <HeartIcon className="size-5" filled={liked} />
        {liked ? "Liked" : "Like"}
        <span className="font-medium tabular-nums opacity-80">{compact(video.stats.likes)}</span>
      </button>
      <button type="button" aria-label="Share" className={round} onClick={() => shareVideo(video)}>
        <ShareIcon className="size-5" />
      </button>
      {showOnX && (
        <a
          className={round}
          href={video.url}
          onClick={() => track({ kind: "open_x", id: video.id })}
          target="_blank"
          rel="noreferrer"
          aria-label="Open on X"
        >
          <OpenIcon className="size-5" />
        </a>
      )}
    </div>
  );
}
