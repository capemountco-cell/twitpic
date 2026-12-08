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
