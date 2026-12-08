import type { Video } from "./types";

/** Merges a fresh page into the list on screen: keeps order of what's already shown, appends new ids. */
export function mergeFeed(current: Video[], incoming: Video[]): { list: Video[]; added: number } {
  const seen = new Set(current.map((v) => v.id));
  const fresh = incoming.filter((v) => !seen.has(v.id));
  const byId = new Map(incoming.map((v) => [v.id, v]));
  return { list: [...current.map((v) => byId.get(v.id) ?? v), ...fresh], added: fresh.length };
}
