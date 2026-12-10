import { compactCount } from "./seo";
import type { Video } from "./types";

/** What was typical for a week's viral videos (medians), from the API. */
export type WeekBaseline = { likeRate: number; repostRate: number; likes: number; count: number };

/** "Dec 7–13, 2026" (or "Dec 29, 2025 – Jan 4, 2026") for a week starting Monday `start`. */
export function weekLabel(start: string): string {
  const a = new Date(`${start}T00:00:00Z`);
  const b = new Date(a.getTime() + 6 * 86_400_000);
  const md = (d: Date) =>
    d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const y = (d: Date) => d.getUTCFullYear();
  if (y(a) !== y(b)) return `${md(a)}, ${y(a)} – ${md(b)}, ${y(b)}`;
  if (a.getUTCMonth() === b.getUTCMonth()) return `${md(a)}–${b.getUTCDate()}, ${y(b)}`;
  return `${md(a)} – ${md(b)}, ${y(b)}`;
}

function times(x: number): string {
  return x >= 10 ? `${Math.round(x)}×` : `${x.toFixed(1).replace(/\.0$/, "")}×`;
}

/**
 * Why a video took off, from its own numbers against the week's typical viral video. Only facts
 * the counts support; at least one sentence.
 */
export function whyItBlewUp(v: Video, base: WeekBaseline): string[] {
  const s = v.stats;
  const out: string[] = [];
  if (s.views > 0 && s.likes > 0 && base.likeRate > 0) {
    const rate = s.likes / s.views;
    const vs = rate / base.likeRate;
    const oneIn = Math.max(1, Math.round(s.views / s.likes));
    if (vs >= 1.5) {
      out.push(
        `Viewers loved it: about 1 in ${oneIn} people who watched it hit like, ${times(vs)} the week's typical rate for a viral clip.`,
      );
    } else if (vs <= 0.67) {
      out.push(
        `It spread on reach more than reaction: ${compactCount(s.views)} views, with about 1 in ${oneIn} viewers liking it.`,
      );
    }
  }
  if (s.likes > 0 && base.repostRate > 0) {
    const vs = s.retweets / s.likes / base.repostRate;
    if (vs >= 1.5 && s.retweets >= 100) {
      out.push(
        `People passed it on: ${compactCount(s.retweets)} reposts, ${times(vs)} as many per like as the week's typical viral video.`,
      );
    }
  }
  if (s.likes > 0 && s.replies / s.likes >= 0.08 && s.replies >= 100) {
    out.push(`It got people talking, with ${compactCount(s.replies)} replies.`);
  }
  if (s.likes > 0 && s.bookmarks / s.likes >= 0.1 && s.bookmarks >= 100) {
    out.push(`${compactCount(s.bookmarks)} people bookmarked it to come back to later.`);
  }
  const sec = v.video.durationMs ? Math.round(v.video.durationMs / 1000) : 0;
  if (sec > 0 && sec <= 15) out.push(`At ${sec} seconds, it's made to be rewatched and shared.`);
  if (base.likes > 0 && s.likes >= base.likes * 2) {
    out.push(
      `Its ${compactCount(s.likes)} likes are ${times(s.likes / base.likes)} what the week's typical viral video got.`,
    );
  }
  if (!out.length) {
    out.push(`It drew ${compactCount(s.likes)} likes and ${compactCount(s.views)} views on X.`);
  }
  return out;
}

/** The article's opening paragraph, from the ten videos' totals. */
export function weekIntro(start: string, videos: Video[], live: boolean): string {
  const likes = videos.reduce((n, v) => n + v.stats.likes, 0);
  const views = videos.reduce((n, v) => n + v.stats.views, 0);
  const head = `Every week xvideo ranks the videos spreading fastest on X. These ${videos.length}, posted ${weekLabel(start)}, pulled in ${compactCount(likes)} likes and ${compactCount(views)} views between them.`;
  return live ? `${head} The week isn't over yet, so this list updates until Sunday.` : head;
}
