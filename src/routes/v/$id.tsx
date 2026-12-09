import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { AppShell } from "@/components/twitpic/AppShell";
import { AuthorRow, Stats } from "@/components/twitpic/PlayerDialog";
import { StatusMessage, pillButton } from "@/components/twitpic/StatusMessage";
import { VideoActions } from "@/components/twitpic/VideoActions";
import { fetchVideo, recordView } from "@/lib/twitpic/api";
import { addHistory, updateLibrary } from "@/lib/twitpic/library";
import { canWatch, startPlayback, useSettings } from "@/lib/twitpic/settings";
import { SoundOverlay } from "@/components/twitpic/TapForSound";
import { showNotice } from "@/components/twitpic/TopNotice";

const GENERIC = "Watch this trending video from X on xvideo.";

export const Route = createFileRoute("/v/$id")({
  // On the server only: link previews (Messages, X, WhatsApp…) read this page's tags, so each
  // shared link shows its own video's poster. In the browser the page loads the video itself.
  loader: async ({ params }) => {
    if (typeof window !== "undefined") return { video: null };
    try {
      return { video: await fetchVideo(params.id, AbortSignal.timeout(4000)) };
    } catch {
      return { video: null };
    }
  },
  head: ({ loaderData }) => {
    const v = loaderData?.video;
    if (!v) {
      return {
        meta: [
          { title: "Video — xvideo" },
          { name: "description", content: GENERIC },
          { property: "og:title", content: "Video — xvideo" },
          { property: "og:description", content: GENERIC },
        ],
      };
    }
    const title = `${v.author.name} on xvideo`;
    // One line, without the t.co link X adds to every post with media.
    const plain = v.text
      .replace(/https?:\/\/t\.co\/\S+/g, "")
      .replace(/\s+/g, " ")
      .trim();
    const text = plain ? plain.slice(0, 200) : GENERIC;
    const poster = v.video.poster;
    return {
      meta: [
        { title },
        { name: "description", content: text },
        { property: "og:title", content: title },
        { property: "og:description", content: text },
        { property: "og:type", content: "video.other" },
        ...(poster
          ? [
              { property: "og:image", content: poster },
              ...(v.video.width && v.video.height
                ? [
                    { property: "og:image:width", content: String(v.video.width) },
                    { property: "og:image:height", content: String(v.video.height) },
                  ]
                : []),
              { name: "twitter:image", content: poster },
            ]
          : []),
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: text },
      ],
    };
  },
  component: VideoPage,
});

function VideoPage() {
  const { id } = Route.useParams();
  const q = useQuery({
    queryKey: ["video", id],
    queryFn: ({ signal }) => fetchVideo(id, signal),
    retry: false,
  });
  const settings = useSettings();
  const blocked = !!q.data && !canWatch(q.data, settings);
  const video = blocked ? undefined : q.data;
  const player = useRef<HTMLVideoElement | null>(null);
  const navigate = useNavigate();
  const gone = q.isError;
  // A link to a video that can't be shown never dead-ends: back to the feed, with a short notice.
  useEffect(() => {
    if (!gone) return;
    showNotice("This video was removed or is unavailable");
    void navigate({ to: "/", replace: true });
  }, [gone, navigate]);
  useEffect(() => {
    if (video) {
      updateLibrary((l) => addHistory(l, video));
      recordView(video.id);
    }
  }, [video]);

  return (
    <AppShell>
      <section className="mx-auto max-w-[560px] px-0 pt-0 sm:px-4 sm:pt-5">
        {q.isPending ? (
          <div className="aspect-[9/12] w-full animate-pulse bg-secondary sm:rounded-2xl" />
        ) : blocked ? (
          <StatusMessage
            title="Hidden by your settings"
            action={
              <Link to="/settings" className={pillButton}>
                Open settings
              </Link>
            }
          >
            This video is marked sensitive or 18+. Turn those videos on in Settings to watch it.
          </StatusMessage>
        ) : !video ? (
          <div className="aspect-[9/12] w-full animate-pulse bg-secondary sm:rounded-2xl" />
        ) : (
          <article className="overflow-hidden sm:rounded-2xl sm:border">
            <div className="relative">
              <video
                ref={(el) => {
                  player.current = el;
                  if (el && !el.dataset["started"]) {
                    el.dataset["started"] = "1";
                    startPlayback(el);
                  }
                }}
                src={video.video.url}
                poster={video.video.poster ?? undefined}
                controls
                playsInline
                loop
                className="max-h-[75dvh] w-full bg-black object-contain"
              />
              <SoundOverlay video={player} />
            </div>
            <div className="space-y-3 p-4">
              <AuthorRow video={video} />
              {video.text && (
                <p className="whitespace-pre-line text-[15px] leading-snug">{video.text}</p>
              )}
              <Stats video={video} />
              <VideoActions video={video} />
            </div>
          </article>
        )}
      </section>
    </AppShell>
  );
}
