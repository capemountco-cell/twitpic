import { Link, useNavigate } from "@tanstack/react-router";
import { Flame, Heart, Search } from "lucide-react";
import { useState, type ReactNode } from "react";
import { AgeGate } from "./AgeGate";
import { CoinButton, CoinsDialog, useCheckoutReturn } from "./Coins";
import { Logo } from "./icons";
import { SuggestionList, useSuggestions } from "./Suggestions";

const TABS = [
  { to: "/", label: "Top", icon: Flame },
  { to: "/feed", label: "For you", icon: SparklesIcon },
  { to: "/saved", label: "Like", icon: Heart },
] as const;

const DESKTOP_NAV = [...TABS, { to: "/search", label: "Search", icon: Search }] as const;

export function AppShell({
  children,
  bare = false,
  hideBar = false,
  headerLeft,
}: {
  children: ReactNode;
  bare?: boolean;
  /** Hides the phone's bottom bar (search and tabs), as the full-screen For you feed does. */
  hideBar?: boolean;
  /** A control for the header's left side on phones (desktop shows it by the coins instead). */
  headerLeft?: ReactNode;
}) {
  useCheckoutReturn();
  return (
    <div className="min-h-dvh bg-background font-sans text-foreground">
      {!bare && (
        <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur">
          <div className="mx-auto grid h-14 max-w-6xl grid-cols-[1fr_auto_1fr] items-center px-4">
            {headerLeft && <div className="flex items-center md:hidden">{headerLeft}</div>}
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
            <div className="col-start-3 flex items-center justify-end gap-1">
              {headerLeft && <div className="hidden items-center md:flex">{headerLeft}</div>}
              <CoinButton />
            </div>
          </div>
        </header>
      )}
      <main
        className={bare ? "" : "pb-[calc(117px+max(0px,env(safe-area-inset-bottom)-8px))] md:pb-10"}
      >
        {children}
      </main>
      <CoinsDialog />
      <AgeGate />
      <MobileBar dark={bare} hidden={hideBar} />
    </div>
  );
}

/** Phones: the search field on top, the three tabs (icons only, no labels) under it. */
function MobileBar({ dark, hidden = false }: { dark: boolean; hidden?: boolean }) {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [focused, setFocused] = useState(false);
  const suggestions = useSuggestions(text, focused);
  const search = (value: string) => {
    const q = value.trim();
    if (!q) return;
    (document.activeElement as HTMLElement | null)?.blur();
    void navigate({ to: "/search", search: { q, go: 1 } });
  };
  return (
    <div
      inert={hidden}
      aria-hidden={hidden || undefined}
      className={`fixed inset-x-0 bottom-0 z-40 space-y-2.5 border-t px-4 pt-3 pb-[max(0px,calc(env(safe-area-inset-bottom)-8px))] transition-opacity duration-200 md:hidden ${
        // Over the feed the bar has no edge: a shadow fades up from the bottom so the video runs behind it.
        dark
          ? "border-transparent bg-gradient-to-t bg-origin-border from-black/85 via-black/55 to-transparent pt-8 text-white"
          : "bg-background/95 backdrop-blur"
      } ${hidden ? "pointer-events-none opacity-0" : ""}`}
    >
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          search(text);
        }}
        className={`relative flex h-[50px] items-center gap-3 rounded-full border px-[18px] focus-within:ring-2 focus-within:ring-primary ${
          dark ? "border-white/20 bg-white/15 backdrop-blur-md" : "bg-secondary"
        }`}
      >
        <SuggestionList
          items={suggestions}
          typed={text}
          onPick={(q) => {
            setText(q);
            search(q);
          }}
          onFill={(q) => setText(`${q} `)}
          className="absolute inset-x-0 bottom-full mb-2"
        />
        <Search className="size-5 shrink-0" aria-hidden />
        <input
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setFocused(true);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          autoComplete="off"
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
            aria-label={label}
            className={`group flex min-h-[44px] items-center justify-center rounded-2xl ${
              dark
                ? "text-white/60 data-[status=active]:text-white"
                : "text-muted-foreground data-[status=active]:text-primary"
            }`}
          >
            <span className="grid h-8 w-[60px] place-items-center">
              <Icon className="size-[26px] group-data-[status=active]:fill-current" />
            </span>
          </Link>
        ))}
      </nav>
    </div>
  );
}

/** Three four-point stars, drawn like the iOS app's "For you" icon. Outline; the active tab fills it. */
function SparklesIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <path d="M14 6.5Q15.4 13.1 22 14.5Q15.4 15.9 14 22.5Q12.6 15.9 6 14.5Q12.6 13.1 14 6.5Z" />
      <path d="M6 2.5Q6.7 5.8 10 6.5Q6.7 7.2 6 10.5Q5.3 7.2 2 6.5Q5.3 5.8 6 2.5Z" />
      <path d="M18.5 1.5Q19 4 21.5 4.5Q19 5 18.5 7.5Q18 5 15.5 4.5Q18 4 18.5 1.5Z" />
    </svg>
  );
}
