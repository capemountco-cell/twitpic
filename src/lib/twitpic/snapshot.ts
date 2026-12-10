/**
 * The last page a list showed, kept in this browser so the next visit draws it at once while the
 * fresh one loads (instead of a blank grid or a spinner). Best effort: a full or blocked storage
 * just means no head start.
 */
const PREFIX = "xv:snap:";

export function readSnapshot<T>(key: string, maxAgeMs: number): { at: number; value: T } | null {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const snap = JSON.parse(raw) as { at: number; value: T };
    if (typeof snap?.at !== "number" || Date.now() - snap.at > maxAgeMs) return null;
    return snap;
  } catch {
    return null;
  }
}

export function saveSnapshot(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify({ at: Date.now(), value }));
  } catch {
    // Out of space or storage blocked: the next visit loads as before.
  }
}

export function dropSnapshot(key: string): void {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    // Nothing to do.
  }
}
