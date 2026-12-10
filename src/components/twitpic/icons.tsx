import { BadgeCheck } from "lucide-react";
import type { ReactNode } from "react";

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

/** The coin: a gold disc carrying the brand's play mark. */
export function CoinIcon({ className = "size-[18px]" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden>
      <circle cx="12" cy="12" r="11" fill="#FFC247" />
      <circle cx="12" cy="12" r="7.6" fill="none" stroke="#E0A020" strokeWidth="1.3" />
      <path d="M10 8.6v6.8l5.6-3.4z" fill="#7A4E00" strokeLinejoin="round" />
    </svg>
  );
}

/*
 * The xvideo icon set: a 24px grid, 1.8 stroke, round ends. Tab icons take `filled` for their
 * selected state (a solid glyph instead of a colour change alone).
 */
export type IconProps = { className?: string | undefined; filled?: boolean | undefined };

function Glyph({
  className,
  children,
  stroke = 1.8,
}: {
  className?: string | undefined;
  children: ReactNode;
  stroke?: number;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={stroke}
      strokeLinejoin="round"
      strokeLinecap="round"
      className={`shrink-0 ${className ?? ""}`}
      aria-hidden
    >
      {children}
    </svg>
  );
}

const FLAME =
  "M12.5 2.5c.4 3.9 5.5 6 5.5 11.3A6 6 0 0 1 6 13.8c0-2.6 1.3-4.4 2.6-5.9.5 1.4 1.2 2.4 2.3 3.1.6-2.6 1.2-5.4 1.6-8.5z";
const SPARKS = [
  "M9.5 5Q10.4 11.1 16.5 12 10.4 12.9 9.5 19 8.6 12.9 2.5 12 8.6 11.1 9.5 5z",
  "M18 3Q18.4 6.1 21.2 6.5 18.4 6.9 18 10 17.6 6.9 14.8 6.5 17.6 6.1 18 3z",
  "M18.5 15.6Q18.7 17.3 20.3 17.5 18.7 17.7 18.5 19.4 18.3 17.7 16.7 17.5 18.3 17.3 18.5 15.6z",
];
const HEART =
  "M12 20.5c-.4 0-.8-.1-1.1-.4C6.3 16.3 3 13.3 3 9.4 3 6.6 5.1 4.5 7.8 4.5c1.7 0 3.2.8 4.2 2.1 1-1.3 2.5-2.1 4.2-2.1 2.7 0 4.8 2.1 4.8 4.9 0 3.9-3.3 6.9-7.9 10.7-.3.3-.7.4-1.1.4z";

/** "Top": a flame. Outline; the selected tab fills it. */
export function TopIcon({ className, filled }: IconProps) {
  return (
    <Glyph className={className} stroke={1.9}>
      <path d={FLAME} fill={filled ? "currentColor" : "none"} />
    </Glyph>
  );
}

/** "For you": a large star with two small glints. */
export function ForYouIcon({ className, filled }: IconProps) {
  return (
    <Glyph className={className} stroke={1.9}>
      {SPARKS.map((d) => (
        <path key={d} d={d} fill={filled ? "currentColor" : "none"} />
      ))}
    </Glyph>
  );
}

/** "Liked": a heart. */
export function HeartIcon({ className, filled }: IconProps) {
  return (
    <Glyph className={className} stroke={1.9}>
      <path d={HEART} fill={filled ? "currentColor" : "none"} />
    </Glyph>
  );
}

export function EyeIcon({ className }: IconProps) {
  return (
    <Glyph className={className}>
      <path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.8" />
    </Glyph>
  );
}

export function SearchIcon({ className }: IconProps) {
  return (
    <Glyph className={className} stroke={2}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </Glyph>
  );
}

/** Settings: two sliders. */
export function SlidersIcon({ className }: IconProps) {
  return (
    <Glyph className={className} stroke={1.9}>
      <path d="M4 7h9M18 7h2M4 17h2M11 17h9" />
      <circle cx="15.5" cy="7" r="2.3" />
      <circle cx="8.5" cy="17" r="2.3" />
    </Glyph>
  );
}

export function RefreshIcon({ className }: IconProps) {
  return (
    <Glyph className={className} stroke={2}>
      <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
      <path d="M19.8 4.2v3.6h-3.6" />
    </Glyph>
  );
}

export function LockIcon({ className }: IconProps) {
  return (
    <Glyph className={className} stroke={2}>
      <rect x="5" y="10.5" width="14" height="10" rx="3" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </Glyph>
  );
}

export function PeopleIcon({ className }: IconProps) {
  return (
    <Glyph className={className}>
      <circle cx="9" cy="8.5" r="3.3" />
      <path d="M3 19.5c.8-3.3 3.2-5 6-5s5.2 1.7 6 5" />
      <path d="M16 5.6a3.2 3.2 0 0 1 0 6M18 14.8c1.5.6 2.6 2 3 4.7" />
    </Glyph>
  );
}

export function SortIcon({ className }: IconProps) {
  return (
    <Glyph className={className} stroke={2}>
      <path d="M4 7h16M7 12h10M10 17h4" />
    </Glyph>
  );
}

export function OfflineIcon({ className }: IconProps) {
  return (
    <Glyph className={className} stroke={1.6}>
      <path d="M7 17h-.5A4.5 4.5 0 0 1 6 8a6 6 0 0 1 11.5 1.5H18a3.8 3.8 0 0 1 1.5 7.3" />
      <path d="M3.5 3.5l17 17" />
    </Glyph>
  );
}

export function ShareIcon({ className }: IconProps) {
  return (
    <Glyph className={className} stroke={1.9}>
      <path d="M12 15V3.5M7.5 8 12 3.5 16.5 8" />
      <path d="M5 13v5a2.5 2.5 0 0 0 2.5 2.5h9A2.5 2.5 0 0 0 19 18v-5" />
    </Glyph>
  );
}

/** Open the post on X. */
export function OpenIcon({ className }: IconProps) {
  return (
    <Glyph className={className} stroke={1.9}>
      <path d="M14 4h6v6M20 4l-9 9" />
      <path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />
    </Glyph>
  );
}

export function BackIcon({ className }: IconProps) {
  return (
    <Glyph className={className} stroke={2}>
      <path d="M15 5l-7 7 7 7" />
    </Glyph>
  );
}

/** Rank pill colours: gold, silver and bronze for the podium, dark glass for the rest. */
export function rankBadgeClass(rank: number): string {
  if (rank === 1) return "bg-[#FFC247] text-[#2A1C00]";
  if (rank === 2) return "bg-[#D9DDE6] text-[#1A1C22]";
  if (rank === 3) return "bg-[#E39A62] text-[#2A1404]";
  return "border border-white/15 bg-[rgba(10,10,14,0.62)] text-white backdrop-blur-sm";
}
