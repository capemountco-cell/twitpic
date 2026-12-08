// Chooses the single grid tile that plays a silent preview: the one most in view,
// nearest the middle of the screen. Previews never have sound.
import { useEffect, useState, useSyncExternalStore, type RefObject } from "react";

export type TileBox = { top: number; bottom: number; left: number; right: number };

/** Id of the tile at least `minVisible` on screen whose centre is nearest the viewport's centre. */
export function pickActive(
  boxes: Map<string, TileBox>,
  viewport: { width: number; height: number },
  minVisible = 0.6,
): string | null {
  let best: { id: string; d: number } | null = null;
  const cx = viewport.width / 2;
  const cy = viewport.height / 2;
  for (const [id, b] of boxes) {
    const w = b.right - b.left;
    const h = b.bottom - b.top;
    if (w <= 0 || h <= 0) continue;
    const vw = Math.max(0, Math.min(b.right, viewport.width) - Math.max(b.left, 0));
    const vh = Math.max(0, Math.min(b.bottom, viewport.height) - Math.max(b.top, 0));
    if ((vw * vh) / (w * h) < minVisible) continue;
    const d = ((b.left + b.right) / 2 - cx) ** 2 + ((b.top + b.bottom) / 2 - cy) ** 2;
    if (!best || d < best.d || (d === best.d && id < best.id)) best = { id, d };
  }
  return best?.id ?? null;
}

// ---- one shared tracker for every tile on the page ----

const elements = new Map<string, HTMLElement>();
const listeners = new Set<() => void>();
let active: string | null = null;
let frame = 0;
let pausers = 0;

/** Stops grid previews while something covers the grid (the player). Returns the undo. */
export function pausePreviews() {
  pausers++;
  listeners.forEach((l) => l());
  return () => {
    pausers--;
    listeners.forEach((l) => l());
  };
}

function recompute() {
  frame = 0;
  const boxes = new Map<string, TileBox>();
  for (const [id, el] of elements) boxes.set(id, el.getBoundingClientRect());
  const next = pickActive(boxes, { width: window.innerWidth, height: window.innerHeight });
  if (next !== active) {
    active = next;
    listeners.forEach((l) => l());
  }
}

function schedule() {
  if (!frame) frame = requestAnimationFrame(recompute);
}

function track(id: string, el: HTMLElement) {
  if (elements.size === 0) {
    window.addEventListener("scroll", schedule, { passive: true, capture: true });
    window.addEventListener("resize", schedule);
  }
  elements.set(id, el);
  schedule();
  return () => {
    if (elements.get(id) === el) elements.delete(id);
    if (elements.size === 0) {
      window.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", schedule);
    }
    schedule();
  };
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduced;
}

/** Whether this tile should play its silent preview right now. */
export function usePreviewActive(id: string, ref: RefObject<HTMLElement | null>, enabled: boolean) {
  const reduced = usePrefersReducedMotion();
  const on = enabled && !reduced;
  useEffect(() => {
    const el = ref.current;
    if (!on || !el) return;
    return track(id, el);
  }, [id, ref, on]);
  const current = useSyncExternalStore(
    subscribe,
    () => (pausers > 0 ? null : active),
    () => null,
  );
  return on && current === id;
}
