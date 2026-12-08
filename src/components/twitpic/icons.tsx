import { BadgeCheck } from "lucide-react";

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
        <svg viewBox="0 0 24 24" className="size-4 fill-current" aria-hidden>
          <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" />
        </svg>
      </span>
      <span className="text-[22px] font-extrabold tracking-tight">
        twit<span className="text-primary">pic</span>
      </span>
    </span>
  );
}

export function Verified() {
  return <BadgeCheck className="size-4 shrink-0 fill-primary text-white" aria-label="Verified" />;
}
