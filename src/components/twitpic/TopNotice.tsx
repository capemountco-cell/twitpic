import { Ban } from "lucide-react";
import { useEffect, useState } from "react";

/** How long a top notice stays before it fades. */
export const NOTICE_MS = 2000;

type Notice = { id: number; text: string };
let current: Notice | null = null;
const listeners = new Set<(n: Notice | null) => void>();

/** Shows a short notice at the top of the screen that fades on its own after two seconds. */
export function showNotice(text: string) {
  current = { id: Date.now(), text };
  for (const l of listeners) l(current);
}

/** Renders the notice. Mounted once, in the root layout. */
export function TopNotice() {
  const [notice, setNotice] = useState<Notice | null>(current);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    listeners.add(setNotice);
    return () => {
      listeners.delete(setNotice);
    };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const show = requestAnimationFrame(() => setShown(true));
    const hide = setTimeout(() => setShown(false), NOTICE_MS);
    return () => {
      cancelAnimationFrame(show);
      clearTimeout(hide);
    };
  }, [notice]);

  if (!notice) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[max(12px,env(safe-area-inset-top))] z-[60] flex justify-center px-4">
      <button
        type="button"
        role="status"
        aria-live="polite"
        aria-label={`${notice.text}. Dismiss`}
        onClick={() => setShown(false)}
        onTransitionEnd={() => {
          if (!shown) {
            current = null;
            setNotice(null);
          }
        }}
        className={`flex max-w-[480px] items-center gap-2.5 rounded-[22px] border border-white/10 bg-[rgba(39,44,48,0.96)] py-3 pl-3.5 pr-[18px] text-left text-[15px] font-semibold leading-tight text-[#f7f9f9] shadow-[0_10px_30px_rgba(0,0,0,0.5)] transition-[opacity,transform] duration-[450ms] ease-out ${
          shown ? "pointer-events-auto translate-y-0 opacity-100" : "-translate-y-3.5 opacity-0"
        }`}
      >
        <Ban className="size-5 shrink-0 text-[#8b98a5]" strokeWidth={2} aria-hidden />
        {notice.text}
      </button>
    </div>
  );
}
