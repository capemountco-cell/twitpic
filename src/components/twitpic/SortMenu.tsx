import { Check, ChevronDown, RectangleVertical } from "lucide-react";
import { SortIcon } from "./icons";
import { useEffect, useRef, useState } from "react";
import { SORT_OPTIONS, type Sort } from "@/lib/twitpic/types";

/** "Trending ▾": the sort, plus a Tall videos only switch. */
export function SortMenu({
  sort,
  tallOnly,
  onSort,
  onTallOnly,
}: {
  sort: Sort;
  tallOnly: boolean;
  onSort: (s: Sort) => void;
  onTallOnly: (on: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (
        e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  const label = SORT_OPTIONS.find((o) => o.value === sort)?.label ?? "Trending";
  const item =
    "flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 text-left text-[15px] hover:bg-secondary";

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-11 items-center gap-1.5 rounded-xl border border-line px-2.5 text-[14px] font-semibold transition-colors hover:bg-surface aria-expanded:bg-surface"
      >
        {tallOnly ? (
          <RectangleVertical className="size-4 fill-current" aria-hidden />
        ) : (
          <SortIcon className="size-4" />
        )}
        <span className="max-[359px]:sr-only">{label}</span>
        <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
        {tallOnly && <span className="sr-only">, tall videos only</span>}
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-12 z-30 w-60 rounded-2xl border border-line bg-popover p-1.5 text-popover-foreground shadow-xl"
        >
          {SORT_OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              role="menuitemradio"
              aria-checked={o.value === sort}
              className={item}
              onClick={() => {
                onSort(o.value);
                setOpen(false);
              }}
            >
              {o.label}
              {o.value === sort && <Check className="size-4 text-primary" aria-hidden />}
            </button>
          ))}
          <div className="my-1 border-t" />
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={tallOnly}
            className={item}
            onClick={() => onTallOnly(!tallOnly)}
          >
            <span className="flex items-center gap-2">
              <RectangleVertical className="size-4" aria-hidden />
              Tall videos only
            </span>
            {tallOnly && <Check className="size-4 text-primary" aria-hidden />}
          </button>
        </div>
      )}
    </div>
  );
}
