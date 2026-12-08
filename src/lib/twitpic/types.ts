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
  { value: "live", label: "Live" },
  { value: "24h", label: "24 hours" },
  { value: "3d", label: "3 days" },
  { value: "7d", label: "Week" },
];

export const SORT_OPTIONS: { value: Sort; label: string }[] = [
  { value: "trending", label: "Trending" },
  { value: "likes", label: "Most liked" },
  { value: "views", label: "Most viewed" },
  { value: "latest", label: "Newest" },
];
