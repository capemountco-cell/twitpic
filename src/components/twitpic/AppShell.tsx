import { Link, useNavigate } from "@tanstack/react-router";
import { Flame, Heart, Search, Sparkles } from "lucide-react";
import { useState, type ReactNode } from "react";
import { CoinButton, CoinsDialog, useCheckoutReturn } from "./Coins";
import { Logo } from "./icons";

const TABS = [
  { to: "/", label: "Top", icon: Flame },
  { to: "/feed", label: "For you", icon: Sparkles },
  { to: "/saved", label: "Like", icon: Heart },
] as const;

const DESKTOP_NAV = [...TABS, { to: "/search", label: "Search", icon: Search }] as const;

export function AppShell({ children, bare = false }: { children: ReactNode; bare?: boolean }) {
  useCheckoutReturn();
  return (
    <div className="min-h-dvh bg-background font-sans text-foreground">
      {!bare && (
        <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur">
          <div className="mx-auto grid h-14 max-w-6xl grid-cols-[1fr_auto_1fr] items-center px-4">
            <nav className="hidden items-center gap-1 md:flex">
              {DESKTOP_NAV.map(({ to, label, icon: Icon }) => (
                <Link
                  key={to}
                  to={to}
                  activeOptions={{ exact: to === "/" }}
                  className="flex min-h-11 items-center gap-2 rounded-full px-3 text-[15px] font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground data-[status=active]:text-foreground"
                >
                  <Icon className="size-[18px]" />
                  {label}
                </Link>
              ))}
            </nav>
            <Link
              to="/"
              aria-label="xvideo home"
              className="col-start-2 flex min-h-11 items-center justify-center"
            >
              <Logo />
            </Link>
            <div className="col-start-3 flex justify-end">
              <CoinButton />
            </div>
          </div>
        </header>
      )}
      <main
        className={bare ? "" : "pb-[calc(139px+max(0.5rem,env(safe-area-inset-bottom)))] md:pb-10"}
      >
        {children}
      </main>
      <CoinsDialog />
      <MobileBar dark={bare} />
    </div>
  );
}

/** Phones: the search field on top, the three tabs (icons only) under it. */
function MobileBar({ dark }: { dark: boolean }) {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  return (
    <div
      className={`fixed inset-x-0 bottom-0 z-40 space-y-3.5 border-t px-4 pt-3.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:hidden ${
        dark ? "border-white/10 bg-black/90 text-white" : "bg-background/95 backdrop-blur"
      }`}
    >
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          const q = text.trim();
          if (!q) return;
          (document.activeElement as HTMLElement | null)?.blur();
          void navigate({ to: "/search", search: { q, go: 1 } });
        }}
        className={`flex h-[50px] items-center gap-3 rounded-full border px-[18px] focus-within:ring-2 focus-within:ring-primary ${
          dark ? "border-white/15 bg-white/10" : "bg-secondary"
        }`}
      >
        <Search className="size-5 shrink-0" aria-hidden />
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Search videos"
          aria-label="Search videos"
          enterKeyHint="search"
          maxLength={100}
          className={`h-full min-w-0 flex-1 bg-transparent text-[16px] outline-none ${
            dark ? "placeholder:text-white/60" : "placeholder:text-muted-foreground"
          }`}
        />
      </form>
      <nav aria-label="Tabs" className="grid grid-cols-3 gap-2">
        {TABS.map(({ to, label, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            activeOptions={{ exact: to === "/" }}
            className={`group flex min-h-[60px] flex-col items-center justify-center gap-[5px] rounded-2xl ${
              dark
                ? "text-white/60 data-[status=active]:text-white"
                : "text-muted-foreground data-[status=active]:text-primary"
            }`}
          >
            <span className="grid h-8 w-[60px] place-items-center">
              <Icon className="size-6 group-data-[status=active]:fill-current" />
            </span>
            <span className="text-[12px] font-semibold group-data-[status=active]:font-bold">
              {label}
            </span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
