import { BadgeCheck } from "lucide-react";

/** The "xvideo" wordmark. */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`text-[22px] font-extrabold tracking-tight ${className}`}>
      x<span className="text-primary">video</span>
    </span>
  );
}

export function Verified() {
  return <BadgeCheck className="size-4 shrink-0 fill-primary text-white" aria-label="Verified" />;
}
