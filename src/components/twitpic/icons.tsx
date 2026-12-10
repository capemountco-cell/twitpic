import { BadgeCheck } from "lucide-react";

/** The "xvideo" wordmark (bold italic, white). */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <img
      src="/xvideo-wordmark.svg"
      alt="xvideo"
      width={99}
      height={24}
      className={`h-6 w-auto select-none ${className}`}
      draggable={false}
    />
  );
}

export function Verified() {
  return <BadgeCheck className="size-4 shrink-0 fill-primary text-white" aria-label="Verified" />;
}

/** The coin, drawn like the iOS app's: a gold disc with a ring. */
export function CoinIcon({ className = "size-[18px]" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden>
      <circle cx="12" cy="12" r="11" fill="#ffb800" />
      <circle cx="12" cy="12" r="5.2" fill="none" stroke="#5c4300" strokeWidth="2.6" />
    </svg>
  );
}
