import type { ReactNode } from "react";

export function StatusMessage({
  title,
  children,
  action,
  icon,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  /** A glyph shown in a tile above the title. */
  icon?: ReactNode;
}) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center px-6 py-16 text-center">
      {icon && (
        <span className="mb-5 grid size-[88px] place-items-center rounded-[28px] border border-line bg-card text-muted-foreground">
          {icon}
        </span>
      )}
      <h2 className="font-display text-[22px] font-semibold tracking-[-0.01em]">{title}</h2>
      {children && (
        <p className="mt-2 text-[15px] leading-normal text-muted-foreground">{children}</p>
      )}
      {action && <div className="mt-6 flex w-full flex-col items-stretch gap-2.5">{action}</div>}
    </div>
  );
}

export const pillButton =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-primary px-6 text-[15px] font-semibold text-primary-foreground transition-opacity hover:opacity-90";

export const ghostButton =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-line px-6 text-[15px] font-semibold text-foreground transition-colors hover:bg-surface";
