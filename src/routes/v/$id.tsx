import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect } from "react";
import { AppShell } from "@/components/twitpic/AppShell";
import { AuthorRow, Stats } from "@/components/twitpic/PlayerDialog";
import { StatusMessage, pillButton } from "@/components/twitpic/StatusMessage";
import { VideoActions } from "@/components/twitpic/VideoActions";
import { fetchVideo } from "@/lib/twitpic/api";
import { addHistory, updateLibrary } from "@/lib/twitpic/library";
import { startPlayback } from "@/lib/twitpic/settings";

export const Route = createFileRoute("/v/$id")({
  head: () => ({
    meta: [
      { title: "Video — twitpic" },
      { name: "description", content: "Watch this trending video from X on twitpic." },
      { property: "og:title", content: "Video — twitpic" },
      { property: "og:description", content: "Watch this trending video from X on twitpic." },
    ],
  }),
  component: VideoPage,
});

function VideoPage() {
  const { id } = Route.useParams();
  const q = useQuery({
    queryKey: ["video", id],
    queryFn: ({ signal }) => fetchVideo(id, signal),
    retry: false,
  });
  const video = q.data;
  useEffect(() => {
    if (video) updateLibrary((l) => addHistory(l, video));
  }, [video]);

  return (
    <AppShell>
      <section className="mx-auto max-w-[560px] px-0 pt-0 sm:px-4 sm:pt-5">
        {q.isPending ? (
          <div className="aspect-[9/12] w-full animate-pulse bg-secondary sm:rounded-2xl" />
        ) : !video ? (
          <StatusMessage
            title="Video not found"
            action={
              <Link to="/" className={pillButton}>
                See what's trending
              </Link>
            }
          >
            It may have dropped out of the ranking.
          </StatusMessage>
        ) : (
          <article className="overflow-hidden sm:rounded-2xl sm:border">
            <video
              ref={(el) => {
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
