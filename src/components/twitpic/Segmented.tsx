export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  compact = false,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  /** Tighter pills, for sharing a row with other controls. */
  compact?: boolean;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className={`no-scrollbar flex min-w-0 overflow-x-auto ${compact ? "gap-0.5" : "gap-1"}`}
    >
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          type="button"
          aria-selected={o.value === value}
          onClick={() => onChange(o.value)}
          className={`min-h-11 shrink-0 rounded-full ${compact ? "px-3" : "px-4"} text-[15px] font-semibold text-muted-foreground transition-colors hover:bg-secondary aria-selected:bg-foreground aria-selected:text-background`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
