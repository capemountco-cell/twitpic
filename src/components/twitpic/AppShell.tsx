import { Link, useNavigate } from "@tanstack/react-router";
import { CircleX, Search } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AgeGate } from "./AgeGate";
import { CoinButton, CoinsDialog, useCheckoutReturn } from "./Coins";
import { Logo } from "./icons";
import { SuggestionList, useSuggestions } from "./Suggestions";

const TABS = [
  { to: "/", label: "Top", icon: FlameIcon },
  { to: "/feed", label: "For you", icon: SparklesIcon },
  { to: "/saved", label: "Like", icon: HeartIcon },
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
          <div className="mx-auto grid h-14 max-w-6xl max-md:h-[68px] max-md:pb-3 max-md:pt-1 grid-cols-[1fr_auto_1fr] items-center px-4">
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
  const input = useRef<HTMLInputElement>(null);
  // Once the field is tapped the bar rises to the top of the screen, its suggestions drop down from
  // it, and the page behind is covered. The same input stays mounted, so the keyboard stays up.
  const typing = focused && !hidden;
  const view = useVisibleArea(typing);
  // With the keyboard up, iPhones scroll the page so a field at the bottom stays in sight; "the top
  // of the page" is then off screen. The search screen fills the area actually visible instead.
  const place: CSSProperties | undefined = typing
    ? { top: view.top, height: view.height, bottom: "auto" }
    : undefined;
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
      style={place}
      // A tap on the empty area under the suggestions closes search, as on any phone search screen.
      // On touch-down, not click: the tap that focuses the field moves it to the top, and its click
      // then lands on this empty area.
      onPointerDown={(e) => {
        if (typing && e.target === e.currentTarget) input.current?.blur();
      }}
      className={`fixed inset-x-0 z-40 space-y-2.5 overflow-y-auto px-4 transition-opacity duration-200 md:hidden ${
        typing
          ? "bg-background pt-[calc(env(safe-area-inset-top)+0.75rem)] animate-in fade-in duration-200"
          : `bottom-0 border-t pt-3 pb-[max(0px,calc(env(safe-area-inset-bottom)-16px))] ${
              // Over the feed the bar has no edge: a shadow fades up from the bottom so the video runs behind it.
              dark
                ? "border-transparent bg-gradient-to-t bg-origin-border from-black/85 via-black/55 to-transparent pt-8 text-white"
                : "bg-background/95 backdrop-blur"
            }`
      } ${hidden ? "pointer-events-none opacity-0" : ""}`}
    >
      <div className="flex items-center gap-3">
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            search(text);
          }}
          className={`relative flex h-[50px] min-w-0 flex-1 items-center gap-3 rounded-full border px-[18px] focus-within:ring-2 focus-within:ring-primary ${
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
            plain={typing}
            className={
              typing
                ? "absolute inset-x-0 top-full mt-3.5 animate-in fade-in duration-200"
                : "absolute inset-x-0 bottom-full mb-2"
            }
          />
          <Search className="size-5 shrink-0" aria-hidden />
          <input
            ref={input}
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
          {text && (
            <button
              type="button"
              aria-label="Clear search"
              // Before the input's blur, so focus stays in the field.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setText("")}
              className="-mr-3 flex size-11 shrink-0 items-center justify-center"
            >
              <CircleX
                className={`size-5 ${dark ? "fill-white/60 text-black" : "fill-muted-foreground text-background"}`}
                aria-hidden
              />
            </button>
          )}
        </form>
      </div>
      <nav aria-label="Tabs" hidden={typing} className="grid grid-cols-3 gap-2 pt-2">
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

/**
 * The part of the screen the user can see (above the keyboard, at the page's scroll), in px from the
 * top of the layout viewport. Tracked only while `on`; otherwise the whole window.
 */
function useVisibleArea(on: boolean): { top: number; height: number } {
  const read = () => {
    const vv = typeof window === "undefined" ? null : window.visualViewport;
    return vv
      ? { top: vv.offsetTop, height: vv.height }
      : { top: 0, height: typeof window === "undefined" ? 0 : window.innerHeight };
  };
  const [area, setArea] = useState(read);
  useEffect(() => {
    if (!on) return;
    const vv = window.visualViewport;
    const update = () => setArea(read());
    update();
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [on]);
  return area;
}

type IconProps = { className?: string | undefined };

function Glyph({ className, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinejoin="round"
      strokeLinecap="round"
      className={className}
      aria-hidden
    >
      {children}
    </svg>
  );
}

/** "Top": a single flame. Outline; the active tab fills it. */
function FlameIcon({ className }: IconProps) {
  return (
    <Glyph className={className}>
      <path
        transform="translate(12 12) scale(1.1) translate(-12 -10.5)"
        d="M12 3c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-3.5 2-5 1 1 1.5 2 1.5 3 1-2 1.5-5 1.5-8z"
      />
    </Glyph>
  );
}

/** "For you": a large and a small four-point star. */
function SparklesIcon({ className }: IconProps) {
  return (
    <Glyph className={className}>
      <g transform="translate(0 3)">
        <path d="M10 3l1.8 5.2L17 10l-5.2 1.8L10 17l-1.8-5.2L3 10l5.2-1.8z" />
        <path d="M18 2l.9 2.1L21 5l-2.1.9L18 8l-.9-2.1L15 5l2.1-.9z" />
      </g>
    </Glyph>
  );
}

/** "Like": a heart. */
function HeartIcon({ className }: IconProps) {
  return (
    <Glyph className={className}>
      <path
        transform="translate(0 -0.7)"
        d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"
      />
    </Glyph>
  );
}
