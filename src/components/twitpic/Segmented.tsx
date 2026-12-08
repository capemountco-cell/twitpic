export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="no-scrollbar flex gap-1 overflow-x-auto">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          type="button"
          aria-selected={o.value === value}
          onClick={() => onChange(o.value)}
          className="min-h-11 shrink-0 rounded-full px-4 text-[15px] font-semibold text-muted-foreground transition-colors hover:bg-secondary aria-selected:bg-foreground aria-selected:text-background"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
