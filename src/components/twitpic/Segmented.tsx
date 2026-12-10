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
      className="no-scrollbar flex min-w-0 overflow-x-auto rounded-xl bg-surface p-[3px]"
    >
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          type="button"
          aria-selected={o.value === value}
          onClick={() => onChange(o.value)}
          className={`min-h-[38px] shrink-0 rounded-[9px] ${compact ? "px-3" : "px-4"} text-[14px] font-semibold text-muted-foreground transition-colors hover:text-foreground aria-selected:bg-foreground aria-selected:text-background`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
