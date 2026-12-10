/**
 * TV mode: smart-TV browsers (Samsung Tizen, LG webOS, Android/Google TV, Fire TV …) are driven by a
 * remote: arrow keys, OK (Enter) and Back. Only on those browsers, the arrows move focus to the
 * nearest control in that direction, Back closes the open dialog or goes back a page, and the
 * play/pause key toggles the video on screen. Phones, tablets and computers are left as they are.
 */

const TV_UA =
  /SMART-?TV|SmartTV|Tizen|Web0S|webOS|NetCast|HbbTV|BRAVIA|Android TV|GoogleTV|AFT[A-Z]|CrKey|Roku|Viera|AppleTV|Opera TV|PhilipsTV|VIDAA|Hisense|DTV|TV Safari|Large Screen/i;

const STORE = "xvideo:tv";

export function isTvUserAgent(ua: string): boolean {
  return TV_UA.test(ua);
}

/** On a TV browser, or forced with ?tv=1 (remembered on that device; ?tv=0 turns it off). */
export function detectTv(ua: string, search: string, stored: string | null): boolean {
  const q = new URLSearchParams(search).get("tv");
  if (q === "1" || q === "0") return q === "1";
  if (stored === "1" || stored === "0") return stored === "1";
  return isTvUserAgent(ua);
}

export type Dir = "up" | "down" | "left" | "right";
export type Box = { left: number; top: number; right: number; bottom: number };

const ARROWS: Record<string, Dir> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
};

/** Remote keys that mean Back: Samsung (10009), LG (461), and the standard names. */
export function isBackKey(e: { key: string; keyCode: number }): boolean {
  return e.key === "GoBack" || e.key === "BrowserBack" || e.keyCode === 10009 || e.keyCode === 461;
}

export function isPlayPauseKey(e: { key: string; keyCode: number }): boolean {
  return (
    e.key === "MediaPlayPause" ||
    e.key === "MediaPlay" ||
    e.key === "MediaPause" ||
    e.keyCode === 10252 ||
    e.keyCode === 415 ||
    e.keyCode === 19
  );
}

/**
 * The index of the box to move to from `from` in direction `dir`, or -1: the nearest box lying that
 * way, counting sideways drift double, so a straight move wins over a diagonal one.
 */
export function pickNext(from: Box, boxes: Box[], dir: Dir): number {
  const cx = (b: Box) => (b.left + b.right) / 2;
  const cy = (b: Box) => (b.top + b.bottom) / 2;
  let best = -1;
  let bestScore = Infinity;
  boxes.forEach((b, i) => {
    let main: number;
    let side: number;
    // A box counts as lying that way once its centre is past the current box's centre and it
    // doesn't start behind the current box's leading edge.
    switch (dir) {
      case "down":
        if (cy(b) <= cy(from) || b.bottom <= from.bottom) return;
        main = Math.max(0, b.top - from.bottom);
        side = Math.abs(cx(b) - cx(from));
        break;
      case "up":
        if (cy(b) >= cy(from) || b.top >= from.top) return;
        main = Math.max(0, from.top - b.bottom);
        side = Math.abs(cx(b) - cx(from));
        break;
      case "right":
        if (cx(b) <= cx(from) || b.right <= from.right) return;
        main = Math.max(0, b.left - from.right);
        side = Math.abs(cy(b) - cy(from));
        break;
      case "left":
        if (cx(b) >= cx(from) || b.left >= from.left) return;
        main = Math.max(0, from.left - b.right);
        side = Math.abs(cy(b) - cy(from));
        break;
    }
    const score = main + 2 * side;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])';

function visible(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  if (el.closest("[hidden], [inert], [aria-hidden='true']")) return false;
  const s = getComputedStyle(el);
  if (s.visibility === "hidden" || s.pointerEvents === "none") return false;
  // Controls faded out with their parent (the For you chrome) can't be pressed either.
  for (let p: HTMLElement | null = el; p; p = p.parentElement) {
    const ps = getComputedStyle(p);
    if (ps.opacity === "0" || ps.pointerEvents === "none") return false;
  }
  return true;
}

/** The open dialog on top, if any: focus stays inside it. */
function scope(): HTMLElement {
  const dialogs = document.querySelectorAll<HTMLElement>('[aria-modal="true"]');
  return dialogs[dialogs.length - 1] ?? document.body;
}

function typing(el: Element | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable || el instanceof HTMLTextAreaElement) return true;
  return (
    el instanceof HTMLInputElement && !["checkbox", "radio", "button", "range"].includes(el.type)
  );
}

/** Moves focus one step; false when nothing lies that way (the page then scrolls as usual). */
function move(dir: Dir): boolean {
  const root = scope();
  const items = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(visible);
  if (!items.length) return false;
  const current = document.activeElement as HTMLElement | null;
  if (!current || current === document.body || !root.contains(current) || !visible(current)) {
    // Nothing focused yet: start at the control nearest the top left of what's on screen.
    const onScreen = items.filter((el) => {
      const r = el.getBoundingClientRect();
      return r.bottom > 0 && r.top < innerHeight;
    });
    const first = (onScreen.length ? onScreen : items).sort((a, b) => {
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      return ra.top - rb.top || ra.left - rb.left;
    })[0]!;
    focus(first);
    return true;
  }
  const others = items.filter((el) => el !== current && !current.contains(el));
  const i = pickNext(
    current.getBoundingClientRect(),
    others.map((el) => el.getBoundingClientRect()),
    dir,
  );
  if (i < 0) return false;
  focus(others[i]!);
  return true;
}

function focus(el: HTMLElement) {
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
}

/** The video taking up most of the screen. */
function mainVideo(): HTMLVideoElement | null {
  let best: HTMLVideoElement | null = null;
  let area = 0;
  for (const v of scope().querySelectorAll("video")) {
    const r = v.getBoundingClientRect();
    const w = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
    const h = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
    if (w * h > area) {
      area = w * h;
      best = v;
    }
  }
  return best;
}

function onKey(e: KeyboardEvent) {
  // Pages that use a key themselves (the For you feed, the player) claim it first.
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  const active = document.activeElement;

  if (isBackKey(e) || (e.key === "Backspace" && !typing(active))) {
    if (typing(active)) {
      (active as HTMLElement).blur();
    } else if (document.querySelector('[aria-modal="true"]')) {
      // Dialogs close on Escape.
      (active ?? document.body).dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    } else if (history.length > 1) {
      history.back();
    } else {
      return; // On the first page Back leaves the site, as the TV expects.
    }
    e.preventDefault();
    return;
  }

  if (isPlayPauseKey(e)) {
    const v = mainVideo();
    if (v) {
      if (v.paused) void v.play().catch(() => {});
      else v.pause();
      e.preventDefault();
    }
    return;
  }

  const dir = ARROWS[e.key];
  if (!dir) return;
  // Left and right move the cursor inside a text field; up and down leave it.
  if (typing(active) && (dir === "left" || dir === "right")) return;
  if (move(dir)) e.preventDefault();
}

let installed = false;

/** Turns TV mode on when this is a TV browser. Call once, in the browser. */
export function installTv(): void {
  if (installed || typeof window === "undefined") return;
  let stored: string | null = null;
  try {
    const q = new URLSearchParams(location.search).get("tv");
    if (q === "1" || q === "0") localStorage.setItem(STORE, q);
    stored = localStorage.getItem(STORE);
  } catch {
    // Storage blocked: detection still works from the browser name.
  }
  if (!detectTv(navigator.userAgent, location.search, stored)) return;
  installed = true;
  document.documentElement.dataset["tv"] = "";
  window.addEventListener("keydown", onKey);
}
