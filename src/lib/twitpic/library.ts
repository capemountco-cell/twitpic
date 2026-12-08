// Saved videos and watch history, persisted in localStorage (the web app has no accounts).
import { useSyncExternalStore } from "react";
import type { Video } from "./types";

export type Entry = { video: Video; at: string };
export type Library = { saved: Entry[]; history: Entry[]; voted: string[] };

const KEY = "twitpic.library.v1";
const HISTORY_MAX = 200;
const EMPTY: Library = { saved: [], history: [], voted: [] };

type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;

export function parseLibrary(raw: string | null): Library {
  if (!raw) return EMPTY;
  try {
    const v = JSON.parse(raw) as Partial<Library>;
    const ok = (e: unknown): e is Entry =>
      !!e &&
      typeof e === "object" &&
      typeof (e as Entry).at === "string" &&
      typeof (e as Entry).video?.id === "string";
    return {
      saved: Array.isArray(v.saved) ? v.saved.filter(ok) : [],
      history: Array.isArray(v.history) ? v.history.filter(ok) : [],
      voted: Array.isArray(v.voted)
        ? v.voted.filter((x): x is string => typeof x === "string")
        : [],
    };
  } catch {
    return EMPTY;
  }
}

export function toggleSaved(lib: Library, video: Video, now = new Date()): Library {
  const exists = lib.saved.some((e) => e.video.id === video.id);
  return {
    ...lib,
    saved: exists
      ? lib.saved.filter((e) => e.video.id !== video.id)
      : [{ video, at: now.toISOString() }, ...lib.saved],
  };
}

export function addHistory(lib: Library, video: Video, now = new Date()): Library {
  const rest = lib.history.filter((e) => e.video.id !== video.id);
  return { ...lib, history: [{ video, at: now.toISOString() }, ...rest].slice(0, HISTORY_MAX) };
}

export function setVoted(lib: Library, id: string, on: boolean): Library {
  const rest = lib.voted.filter((x) => x !== id);
  return { ...lib, voted: on ? [id, ...rest].slice(0, 2000) : rest };
}

/** Random per-browser id for thumbs-up votes (one vote per browser per video). */
export function voterId(): string {
  const KEY_V = "twitpic.voter";
  const s = storage();
  let id = s?.getItem(KEY_V) ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    id = crypto.randomUUID();
    s?.setItem(KEY_V, id);
  }
  return id;
}

export function clearHistory(lib: Library): Library {
  return { ...lib, history: [] };
}

// ---- store ----

const listeners = new Set<() => void>();
let cache: Library | null = null;

function storage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function readLibrary(): Library {
  if (cache) return cache;
  cache = parseLibrary(storage()?.getItem(KEY) ?? null);
  return cache;
}

export function updateLibrary(fn: (lib: Library) => Library) {
  cache = fn(readLibrary());
  try {
    storage()?.setItem(KEY, JSON.stringify(cache));
  } catch {
    /* storage full or blocked: keep in memory */
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cache = null;
      l();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

export function useLibrary(): Library {
  return useSyncExternalStore(subscribe, readLibrary, () => EMPTY);
}
