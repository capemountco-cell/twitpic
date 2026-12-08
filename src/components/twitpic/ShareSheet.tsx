import { Check, ExternalLink, Link2, MessageCircle, Share, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { compact, duration } from "@/lib/twitpic/format";
import { tinyPath } from "@/lib/twitpic/shortlink";
import { track } from "@/lib/twitpic/taste";
import type { Video } from "@/lib/twitpic/types";

let current: Video | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Opens the share sheet for a video (from any Share button). */
export function openShare(v: Video) {
  track({ kind: "share", id: v.id });
  current = v;
  emit();
}

function closeShare() {
  current = null;
  emit();
}

/** The tiny link for a video, e.g. https://site/s/2dS64DIYqS5. */
export function tinyURL(v: Video): string {
  const path = tinyPath(v.id);
  return typeof window !== "undefined" ? `${window.location.origin}${path}` : path;
}

export function ShareSheet() {
  const video = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => null,
  );
  const [copied, setCopied] = useState(false);
  useEffect(() => setCopied(false), [video]);
  useEffect(() => {
    if (!video) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeShare();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [video]);
  if (!video) return null;

  const url = tinyURL(video);
  const host = url.replace(/^https?:\/\//, "");
  const cut = host.lastIndexOf("/") + 1;
  const title = `${video.author.name} on xvideo`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      toast.error("Couldn't copy the link");
    }
  };
  const canShare = typeof navigator !== "undefined" && !!navigator.share;
  const target =
    "flex min-h-[76px] flex-col items-center gap-1.5 text-[12px] font-semibold text-foreground";
  const disc = "grid size-[52px] place-items-center rounded-full bg-[#202327]";

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/55"
      onClick={closeShare}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-title"
        className="w-full max-w-md space-y-4 rounded-t-3xl bg-[#101113] px-4 pt-2.5 pb-[max(1.75rem,env(safe-area-inset-bottom))] text-foreground sm:mb-6 sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto h-[5px] w-9 rounded-full bg-[#333639]" />
        <div className="flex items-center justify-between">
          <h2 id="share-title" className="text-[18px] font-bold">
            Share video
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={closeShare}
            className="grid size-11 place-items-center rounded-full bg-[#202327]"
          >
            <X className="size-[18px]" />
          </button>
        </div>

        <div className="flex items-center gap-3">
          {video.video.poster ? (
            <img
              src={video.video.poster}
              alt=""
              referrerPolicy="no-referrer"
              className="h-[84px] w-14 shrink-0 rounded-[10px] bg-secondary object-cover"
            />
          ) : (
            <div className="h-[84px] w-14 shrink-0 rounded-[10px] bg-secondary" />
          )}
          <div className="min-w-0 space-y-0.5">
            <div className="truncate text-[15px] font-bold">{video.author.name}</div>
            {video.text && (
              <p className="line-clamp-2 text-[14px] leading-snug text-[#C4CBD1]">{video.text}</p>
            )}
            <div className="text-[13px] text-muted-foreground">
              {compact(video.stats.likes)} likes
              {video.video.durationMs ? ` · ${duration(video.video.durationMs)}` : ""}
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-[13px] font-semibold text-muted-foreground">Tiny link</div>
          <div className="space-y-2.5 rounded-2xl border bg-[#1A1C20] p-3">
            <div className="flex min-w-0 items-center gap-2 px-1">
              <Link2 className="size-[18px] shrink-0 text-primary" aria-hidden />
              <span className="truncate font-mono text-[14px]">
                <span className="text-muted-foreground">{host.slice(0, cut)}</span>
                {host.slice(cut)}
              </span>
            </div>
            <button
              type="button"
              onClick={copy}
              className={`flex h-[46px] w-full items-center justify-center gap-1.5 rounded-xl text-[15px] font-bold transition-colors ${
                copied ? "bg-[#00BA7C] text-white" : "bg-foreground text-background"
              }`}
            >
              {copied && <Check className="size-4" strokeWidth={3} />}
              {copied ? "Link copied" : "Copy link"}
            </button>
          </div>
          <p className="text-[12px] text-muted-foreground">
            Opens this video on xvideo. Works forever, no sign-in needed.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <a href={`sms:?&body=${encodeURIComponent(`${title} ${url}`)}`} className={target}>
            <span className={disc}>
              <MessageCircle className="size-[22px]" />
            </span>
            Messages
          </a>
          {canShare ? (
            <button
              type="button"
              className={target}
              onClick={() => {
                navigator.share({ title, text: video.text.slice(0, 120), url }).catch(() => {});
              }}
            >
              <span className={disc}>
                <Share className="size-[22px]" />
              </span>
              More…
            </button>
          ) : (
            <a
              href={`https://x.com/intent/post?url=${encodeURIComponent(url)}`}
              target="_blank"
              rel="noreferrer"
              className={target}
            >
              <span className={disc}>
                <Share className="size-[22px]" />
              </span>
              Post on X
            </a>
          )}
          <a
            href={video.url}
            target="_blank"
            rel="noreferrer"
            onClick={() => track({ kind: "open_x", id: video.id })}
            className={target}
          >
            <span className={disc}>
              <ExternalLink className="size-[22px]" />
            </span>
            On X
          </a>
        </div>
      </section>
    </div>
  );
}
