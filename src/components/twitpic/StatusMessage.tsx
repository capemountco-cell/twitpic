import type { ReactNode } from "react";

export function StatusMessage({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center px-6 py-16 text-center">
      <h2 className="text-[20px] font-extrabold">{title}</h2>
      {children && <p className="mt-2 text-[15px] text-muted-foreground">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export const pillButton =
  "inline-flex min-h-11 items-center justify-center rounded-full bg-foreground px-5 text-[15px] font-bold text-background transition-opacity hover:opacity-90";
