import { Bookmark, ExternalLink, Share } from "lucide-react";
import { toast } from "sonner";
import { toggleSaved, updateLibrary, useLibrary } from "@/lib/twitpic/library";
import type { Video } from "@/lib/twitpic/types";

export function shareURL(v: Video): string {
  return typeof window !== "undefined" ? `${window.location.origin}/v/${v.id}` : `/v/${v.id}`;
}

export async function shareVideo(v: Video) {
  const url = shareURL(v);
  const data = { title: `${v.author.name} on twitpic`, text: v.text.slice(0, 120), url };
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

export function VideoActions({ video, dark = false }: { video: Video; dark?: boolean }) {
  const saved = useIsSaved(video.id);
  const base = `flex min-h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full border px-3 text-[14px] font-semibold transition-colors ${
    dark ? "border-white/20 text-white hover:bg-white/10" : "hover:bg-secondary"
  }`;
  return (
    <div className="flex gap-2">
      <button
        type="button"
        className={`${base} ${saved ? "border-primary text-primary" : ""}`}
        aria-pressed={saved}
        onClick={() => {
          updateLibrary((l) => toggleSaved(l, video));
          toast(saved ? "Removed from Saved" : "Saved");
        }}
      >
        <Bookmark className={`size-[18px] ${saved ? "fill-primary" : ""}`} />
        {saved ? "Saved" : "Save"}
      </button>
      <button type="button" className={base} onClick={() => shareVideo(video)}>
        <Share className="size-[18px]" />
        Share
      </button>
      <a className={base} href={video.url} target="_blank" rel="noreferrer">
        <ExternalLink className="size-[18px]" />
        On X
      </a>
    </div>
  );
}
