import { toast } from "sonner";
import { tinyPath } from "@/lib/twitpic/shortlink";
import { track } from "@/lib/twitpic/taste";
import type { Video } from "@/lib/twitpic/types";

/** The published site. Previews and editor URLs are long and private, so links always point here. */
const SITE = "https://xvideoz.lovable.app";

/** The tiny link for a video, e.g. https://xvideoz.lovable.app/s/2dS64DIYqS5. */
export function tinyURL(v: Video): string {
  if (typeof window === "undefined") return `${SITE}${tinyPath(v.id)}`;
  const { origin, hostname } = window.location;
  // A custom domain or local dev keeps its own origin; any Lovable host uses the published site.
  const lovable = /\.(lovable\.app|lovableproject\.com|lovable\.dev)$/.test(hostname);
  return `${lovable ? SITE : origin}${tinyPath(v.id)}`;
}

/** One tap: the system share sheet with the tiny link, or (where there is none) copy the link. */
export function openShare(v: Video) {
  track({ kind: "share", id: v.id });
  const url = tinyURL(v);
  if (typeof navigator !== "undefined" && navigator.share) {
    navigator.share({ title: `${v.author.name} on xvideo`, url }).catch(() => {});
    return;
  }
  navigator.clipboard
    ?.writeText(url)
    .then(() => toast.success("Link copied", { description: url.replace(/^https:\/\//, "") }))
    .catch(() => toast.error("Couldn't copy the link"));
}
