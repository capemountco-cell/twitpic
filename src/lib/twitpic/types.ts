export type { Video, Range, Sort } from "../../../backend/twitpic-api/parse.ts";
import type { Range, Sort, Video } from "../../../backend/twitpic-api/parse.ts";

export type FeedPage = {
  range: Range;
  sort: Sort;
  total: number;
  videos: Video[];
  nextOffset: number | null;
  refreshedAt: string | null;
  error: string | null;
};

export const RANGE_OPTIONS: { value: Range; label: string }[] = [
  { value: "live", label: "Newest" },
  { value: "24h", label: "24h" },
  { value: "3d", label: "3d" },
  { value: "7d", label: "7d" },
];

export const SORT_OPTIONS: { value: Sort; label: string }[] = [
  { value: "trending", label: "Trending" },
  { value: "likes", label: "Most liked" },
  { value: "views", label: "Most viewed" },
];

/** A vertical (portrait) video. Unknown sizes count as not tall. */
export function isTall(v: Video): boolean {
  const { width, height } = v.video;
  return !!width && !!height && width / height < 0.9;
}

/** How search results are ordered. They arrive most relevant first; the rest re-sort on the device. */
export type SearchSort = "relevant" | "likes" | "views" | "newest";

export const SEARCH_SORTS: { id: SearchSort; label: string; heading: string }[] = [
  { id: "relevant", label: "Relevant", heading: "Most relevant" },
  { id: "likes", label: "Most liked", heading: "Most liked" },
  { id: "views", label: "Most viewed", heading: "Most viewed" },
  { id: "newest", label: "Newest", heading: "Newest" },
];

/** Search results in the chosen order; "relevant" keeps the server's order. Never changes `videos`. */
export function sortSearchResults(videos: Video[], sort: SearchSort): Video[] {
  if (sort === "relevant") return videos;
  const key = (v: Video) =>
    sort === "likes"
      ? v.stats.likes
      : sort === "views"
        ? v.stats.views
        : Date.parse(v.createdAt) || 0;
  return [...videos].sort((a, b) => key(b) - key(a));
}
