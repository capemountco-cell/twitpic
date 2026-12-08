import { Link } from "@tanstack/react-router";
import { Bookmark, Flame, Search, Tv } from "lucide-react";
import type { ReactNode } from "react";
import { CoinButton, CoinsDialog, useCheckoutReturn } from "./Coins";
import { Logo } from "./icons";

const NAV = [
  { to: "/", label: "Ranking", icon: Flame },
  { to: "/feed", label: "Live feed", icon: Tv },
  { to: "/search", label: "Search", icon: Search },
  { to: "/saved", label: "Saved", icon: Bookmark },
] as const;

export function AppShell({ children, bare = false }: { children: ReactNode; bare?: boolean }) {
  useCheckoutReturn();
  return (
    <div className="min-h-dvh bg-background font-sans text-foreground">
      {!bare && (
        <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
            <Link to="/" aria-label="twitpic home" className="min-h-11 flex items-center">
              <Logo />
            </Link>
            <div className="flex items-center gap-2">
              <nav className="hidden items-center gap-1 md:flex">
                {NAV.map(({ to, label, icon: Icon }) => (
                  <Link
                    key={to}
                    to={to}
                    activeOptions={{ exact: to === "/" }}
                    className="flex min-h-11 items-center gap-2 rounded-full px-4 text-[15px] font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground data-[status=active]:text-foreground"
                  >
                    <Icon className="size-[18px]" />
                    {label}
                  </Link>
                ))}
              </nav>
              <CoinButton />
            </div>
          </div>
        </header>
      )}
      <main className={bare ? "" : "pb-24 md:pb-10"}>{children}</main>
      <CoinsDialog />
      <nav
        className={`fixed inset-x-0 bottom-0 z-40 border-t pb-[env(safe-area-inset-bottom)] md:hidden ${
          bare ? "border-white/10 bg-black text-white" : "bg-background/95 backdrop-blur"
        }`}
      >
        <div className="grid grid-cols-4">
          {NAV.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              activeOptions={{ exact: to === "/" }}
              className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                bare
                  ? "text-white/60 data-[status=active]:text-white"
                  : "text-muted-foreground data-[status=active]:text-primary"
              }`}
            >
              <Icon className="size-6" />
              {label}
            </Link>
          ))}
        </div>
      </nav>
    </div>
  );
}
