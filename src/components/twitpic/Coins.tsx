import { useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, Loader2, X } from "lucide-react";
import { CoinIcon, RefreshIcon } from "./icons";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ApiError,
  claimCoins,
  refreshRanking,
  startCheckout,
  type Wallet,
} from "@/lib/twitpic/api";
import {
  closeCoins,
  daysLeft,
  openCoins,
  packOffers,
  price,
  setBalance,
  recommendedOffer,
  useCoinsDialog,
  useWallet,
  WALLET_KEY,
} from "@/lib/twitpic/coins";
import { timeAgo } from "@/lib/twitpic/format";
import type { Range } from "@/lib/twitpic/types";

/** Header pill with the coin balance; opens the shop. */
export function CoinButton({ dark = false }: { dark?: boolean }) {
  const w = useWallet();
  return (
    <button
      type="button"
      onClick={() => openCoins()}
      aria-label={`Coins: ${w.data?.balance ?? 0}. Buy coins`}
      className={`flex h-11 items-center gap-1.5 rounded-full border pl-1.5 pr-3.5 font-display text-[15px] font-semibold tabular-nums transition-colors ${
        dark
          ? "border-white/18 bg-black/45 text-white backdrop-blur-md"
          : "border-line bg-surface text-foreground hover:bg-secondary"
      }`}
    >
      <CoinIcon className="size-[26px]" />
      {w.data?.balance?.toLocaleString() ?? "–"}
    </button>
  );
}

function Ring({ value, max, label }: { value: number; max: number; label: string }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const f = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <div className="relative grid size-[132px] shrink-0 place-items-center">
      <svg viewBox="0 0 120 120" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="60" cy="60" r={r} fill="none" strokeWidth="10" className="stroke-secondary" />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - f)}
          className={value === 0 ? "stroke-destructive" : "stroke-gold"}
        />
      </svg>
      <div className="text-center">
        <div className="text-[34px] font-extrabold leading-none tabular-nums">{value}</div>
        <div className="mt-1 text-[12px] font-semibold text-muted-foreground">{label}</div>
      </div>
    </div>
  );
}

type Mode = "usage" | "buy" | "out";

/** The coin sheet: usage (default), packs (buy), or "out of coins" when an action was blocked. */
export function CoinsDialog() {
  const { open, reason, need } = useCoinsDialog();
  const w = useWallet();
  const [mode, setMode] = useState<Mode>("usage");
  const [pick, setPick] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    setMode(reason ? "out" : "usage");
    setBusy(false);
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeCoins();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, reason]);

  if (!open) return null;
  const wallet = w.data;
  const balance = wallet?.balance ?? 0;
  const usage = wallet?.usage ?? { searches: 0, refreshes: 0, spent: 0, perDay: 0, lastTopUp: 0 };
  const costs = wallet?.costs ?? { search: 1, refresh: 2 };
  const offers = packOffers(wallet?.packs ?? []);
  const popular = recommendedOffer(offers, mode === "out" ? need - balance : 0);
  const chosen = offers.find((o) => o.id === pick) ?? popular;
  const days = daysLeft(balance, usage.perDay);
  const payments = wallet?.payments !== false;

  const buy = async (pack: string | undefined) => {
    if (!pack) return;
    setBusy(true);
    try {
      const { url } = await startCheckout(pack);
      window.location.assign(url);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't start checkout");
      setBusy(false);
    }
  };

  const primary =
    "flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-[16px] font-bold text-primary-foreground disabled:opacity-60";
  const secondary =
    "flex min-h-11 w-full items-center justify-center rounded-full px-5 text-[15px] font-semibold text-muted-foreground hover:bg-secondary";
  const title = mode === "buy" ? "Get more coins" : mode === "out" ? "Out of coins" : "Coins";

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 sm:items-center sm:p-6"
      onClick={closeCoins}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="coins-title"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-3xl"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-muted sm:hidden" aria-hidden />
        <div className="flex items-center justify-between gap-3">
          {mode === "buy" && !reason ? (
            <button
              type="button"
              onClick={() => setMode("usage")}
              className="-ml-2 grid size-11 place-items-center rounded-full hover:bg-secondary"
              aria-label="Back"
            >
              <ChevronLeft className="size-5" />
            </button>
          ) : (
            <span className="size-11" aria-hidden />
          )}
          <h2 id="coins-title" className="text-[18px] font-extrabold tracking-tight">
            {title}
          </h2>
          <button
            ref={closeRef}
            type="button"
            aria-label="Close"
            onClick={closeCoins}
            className="-mr-2 grid size-11 place-items-center rounded-full hover:bg-secondary"
          >
            <X className="size-5" />
          </button>
        </div>

        {mode === "usage" && (
          <>
            {days !== null && (
              <p className="mt-3 rounded-2xl bg-secondary px-4 py-3 text-[14px] leading-5">
                <strong>Heads up:</strong> at your pace (~{usage.perDay} a day) your coins last{" "}
                {days === 0 ? "less than a day" : `about ${days} day${days === 1 ? "" : "s"}`}.
              </p>
            )}
            <div className="mt-5 flex items-center gap-5">
              <Ring value={balance} max={Math.max(usage.lastTopUp, balance)} label="coins left" />
              <div className="min-w-0 text-[14px] leading-5 text-muted-foreground">
                <p className="text-[16px] font-bold text-foreground">
                  About {Math.floor(balance / costs.search)} searches
                </p>
                <p>or {Math.floor(balance / costs.refresh)} ranking refreshes</p>
                <p className="mt-2 text-[12px]">
                  {costs.search} coin a search · {costs.refresh} a refresh
                </p>
              </div>
            </div>
            {wallet?.freeSearchesPerDay ? (
              <div className="mt-5">
                <div className="flex justify-between text-[13px] font-semibold">
                  <span>Free searches today</span>
                  <span className="tabular-nums text-muted-foreground">
                    {wallet.freeSearchesLeft} of {wallet.freeSearchesPerDay} left
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-secondary">
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{
                      width: `${Math.min(100, (wallet.freeSearchesLeft / wallet.freeSearchesPerDay) * 100)}%`,
                    }}
                  />
                </div>
                <p className="mt-1 text-[12px] text-muted-foreground">
                  Shared by everyone; then searches use coins.
                </p>
              </div>
            ) : null}
            <h3 className="mt-5 text-[13px] font-bold uppercase tracking-wide text-muted-foreground">
              Last 7 days
            </h3>
            <ul className="mt-2 divide-y rounded-2xl border text-[15px]">
              <li className="flex justify-between px-4 py-3">
                <span>Searches</span>
                <span className="tabular-nums">{usage.searches * costs.search} coins</span>
              </li>
              <li className="flex justify-between px-4 py-3">
                <span>Ranking refreshes</span>
                <span className="tabular-nums">{usage.refreshes * costs.refresh} coins</span>
              </li>
              <li className="flex justify-between px-4 py-3 font-bold">
                <span>Total</span>
                <span className="tabular-nums">{usage.spent} coins</span>
              </li>
            </ul>
            <button type="button" className={`${primary} mt-5`} onClick={() => setMode("buy")}>
              <CoinIcon className="size-5" />
              Buy more coins
            </button>
          </>
        )}

        {mode === "out" && (
          <>
            <div className="mt-4 flex flex-col items-center text-center">
              <Ring value={balance} max={Math.max(usage.lastTopUp, 1)} label="coins left" />
              <p className="mt-4 max-w-xs text-[15px] leading-[21px] text-muted-foreground">
                {reason}
              </p>
            </div>
            {popular && payments && (
              <div className="mt-5 flex items-center justify-between rounded-2xl border-2 border-primary px-4 py-3">
                <div>
                  <p className="text-[12px] font-bold uppercase tracking-wide text-primary">
                    Recommended
                  </p>
                  <p className="text-[17px] font-extrabold">{popular.coins} coins</p>
                  <p className="text-[13px] text-muted-foreground">
                    About {Math.floor(popular.coins / costs.search)} searches
                  </p>
                </div>
                <span className="text-[18px] font-extrabold">{price(popular.cents)}</span>
              </div>
            )}
            {payments ? (
              <button
                type="button"
                className={`${primary} mt-4`}
                disabled={busy || !popular}
                onClick={() => buy(popular?.id)}
              >
                {busy ? <Loader2 className="size-5 animate-spin" /> : null}
                {popular ? `Buy ${popular.coins} coins · ${price(popular.cents)}` : "Buy coins"}
              </button>
            ) : (
              <p className="mt-4 rounded-2xl bg-secondary px-4 py-3 text-[14px]">
                Coin purchases aren't available yet.
              </p>
            )}
            <button type="button" className={`${secondary} mt-2`} onClick={() => setMode("buy")}>
              See all packs
            </button>
            <button type="button" className={secondary} onClick={closeCoins}>
              Not now
            </button>
          </>
        )}

        {mode === "buy" && (
          <>
            <p className="mt-1 text-center text-[14px] text-muted-foreground">
              You have {balance} coins
              {usage.perDay > 0 ? ` · you use about ${usage.perDay} a day` : ""}
            </p>
            {!payments ? (
              <p className="mt-4 rounded-2xl bg-secondary px-4 py-3 text-[14px]">
                Coin purchases aren't available yet.
              </p>
            ) : (
              <div role="radiogroup" aria-label="Coin packs" className="mt-4 space-y-2.5">
                {offers.map((o) => {
                  const on = o.id === chosen?.id;
                  const lasts = usage.perDay > 0 ? Math.floor(o.coins / usage.perDay) : null;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setPick(o.id)}
                      className={`flex min-h-[68px] w-full items-center gap-3 rounded-2xl border-2 px-4 py-2.5 text-left transition-colors ${
                        on ? "border-primary bg-primary/10" : "border-border hover:bg-secondary"
                      }`}
                    >
                      <span
                        className={`grid size-5 shrink-0 place-items-center rounded-full border-2 ${
                          on ? "border-primary" : "border-muted-foreground"
                        }`}
                        aria-hidden
                      >
                        {on && <span className="size-2.5 rounded-full bg-primary" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-[16px] font-bold">{o.coins} coins</span>
                          {o.tag && (
                            <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold text-primary-foreground">
                              {o.tag}
                            </span>
                          )}
                        </span>
                        <span className="block text-[13px] text-muted-foreground">
                          {lasts !== null
                            ? `Lasts about ${lasts} day${lasts === 1 ? "" : "s"} at your pace`
                            : `About ${Math.floor(o.coins / costs.search)} searches`}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-[16px] font-extrabold">{price(o.cents)}</span>
                        {o.save > 0 && (
                          <span className="block text-[12px] text-muted-foreground">
                            <s>{price(o.full)}</s>{" "}
                            <span className="font-bold text-emerald-500">−{o.save}%</span>
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
                {w.isPending && <div className="h-[68px] animate-pulse rounded-2xl bg-secondary" />}
              </div>
            )}
            {payments && (
              <button
                type="button"
                className={`${primary} mt-5`}
                disabled={busy || !chosen}
                onClick={() => buy(chosen?.id)}
              >
                {busy ? <Loader2 className="size-5 animate-spin" /> : null}
                {chosen ? `Continue · ${price(chosen.cents)}` : "Continue"}
              </button>
            )}
          </>
        )}

        <p className="mt-4 text-center text-[12px] leading-[17px] text-muted-foreground">
          Secure payment by Stripe. Coins stay on this device and never expire. Failed searches and
          refreshes are refunded.
        </p>
      </div>
    </div>
  );
}

/** Handles the return from Stripe Checkout (?coins_session=… or ?coins_cancel=1). */
export function useCheckoutReturn() {
  const qc = useQueryClient();
  useEffect(() => {
    const url = new URL(window.location.href);
    const session = url.searchParams.get("coins_session");
    const cancelled = url.searchParams.has("coins_cancel");
    if (!session && !cancelled) return;
    url.searchParams.delete("coins_session");
    url.searchParams.delete("coins_cancel");
    window.history.replaceState(window.history.state, "", url.toString());
    if (cancelled) {
      toast("Checkout cancelled. No charge was made.");
      return;
    }
    const PENDING = "twitpic.pendingCheckout";
    try {
      localStorage.setItem(PENDING, session!);
    } catch {
      /* ignore */
    }
    const claim = async (tries: number): Promise<void> => {
      try {
        const r = await claimCoins(session!);
        setBalance(qc, r.balance);
        localStorage.removeItem(PENDING);
        toast.success(
          r.added ? `Added ${r.added} coins` : "Your coins are already in your balance",
        );
      } catch (e) {
        // Card payments can take a moment to settle.
        if (e instanceof ApiError && e.code === "unpaid" && tries > 0) {
          await new Promise((r) => setTimeout(r, 2500));
          return claim(tries - 1);
        }
        toast.error(e instanceof Error ? e.message : "Couldn't add your coins");
      }
    };
    void claim(4);
  }, [qc]);
}

/** "Updated 3h ago · Refresh (2 coins)": pulls a fresh ranking for everyone. */
export function PaidRefresh({
  range,
  refreshedAt,
  onDone,
  dark = false,
  iconOnly = false,
}: {
  range: Range;
  refreshedAt: string | null | undefined;
  onDone: () => void;
  dark?: boolean;
  /** Just the refresh arrow (faded while a refresh isn't possible yet), for the header. */
  iconOnly?: boolean;
}) {
  const qc = useQueryClient();
  const w = useWallet();
  const [busy, setBusy] = useState(false);
  const cost = w.data?.costs.refresh ?? 2;
  // The first refreshes of each day are free.
  const freeLeft = cost > 0 ? (w.data?.freeRefreshesLeft ?? 0) : 0;
  const priceText =
    freeLeft > 0
      ? `free (${freeLeft} free ${freeLeft === 1 ? "refresh" : "refreshes"} left today)`
      : `for ${cost} coins`;
  const cooldownMs = (w.data?.refreshCooldownMin ?? 5) * 60_000;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);
  const fresh = !!refreshedAt && now - Date.parse(refreshedAt) < cooldownMs;

  const run = async () => {
    if (freeLeft === 0 && (w.data?.balance ?? 0) < cost) {
      openCoins(
        `Refreshing pulls the newest videos from X for everyone. It costs ${cost} coins.`,
        cost,
      );
      return;
    }
    setBusy(true);
    try {
      const r = await refreshRanking(range);
      setBalance(qc, r.balance);
      if (typeof r.freeRefreshesLeft === "number") {
        const left = r.freeRefreshesLeft;
        qc.setQueryData<Wallet>(WALLET_KEY, (old) =>
          old ? { ...old, freeRefreshesLeft: left } : old,
        );
      }
      toast.success("Ranking updated");
      onDone();
    } catch (e) {
      if (e instanceof ApiError) {
        setBalance(qc, e.balance);
        if (e.code === "coins") openCoins(`You need ${cost} coins to refresh.`, cost);
        else toast(e.message);
        if (e.code === "cooldown") onDone();
      } else toast.error("Couldn't refresh");
    } finally {
      setBusy(false);
    }
  };

  if (dark) {
    // Right after an update there is nothing to pay for: the button steps aside until it can refresh.
    if (fresh && !busy) return null;
    return (
      <button
        type="button"
        onClick={run}
        disabled={busy || fresh}
        className="flex h-11 shrink-0 items-center gap-2 rounded-full border border-white/18 bg-black/45 px-4 font-display text-[14px] font-semibold text-white backdrop-blur-md transition-colors disabled:opacity-60"
      >
        <RefreshIcon className={`size-[18px] ${busy ? "animate-spin" : ""}`} />
        {busy ? (
          "Refreshing…"
        ) : freeLeft > 0 ? (
          "Free"
        ) : (
          <span className="flex items-center gap-0.5 tabular-nums">
            <CoinIcon className="size-[18px]" />
            {cost}
          </span>
        )}
      </button>
    );
  }

  // "Updated 1h ago ↻": tapping refreshes for coins (after a confirm).
  const ago = refreshedAt ? timeAgo(refreshedAt, now) : "";
  const updated = !refreshedAt
    ? "Refresh"
    : ago === "now"
      ? "Updated just now"
      : `Updated ${ago} ago`;
  const confirmRun = () => {
    if (
      window.confirm(
        `${updated}. Refresh this ranking now ${priceText}? It pulls the newest videos from X for everyone.`,
      )
    )
      void run();
  };
  if (iconOnly) {
    return (
      <button
        type="button"
        onClick={confirmRun}
        disabled={busy || fresh}
        title={updated}
        aria-label={fresh ? updated : `${updated}. Refresh now ${priceText}`}
        className="relative grid size-11 shrink-0 place-items-center rounded-full border border-line bg-surface transition-colors hover:bg-secondary disabled:cursor-default"
      >
        {busy ? (
          <Loader2 className="size-5 animate-spin" aria-hidden />
        ) : (
          <RefreshIcon
            className={`size-5 ${fresh ? "text-muted-foreground" : "text-foreground"}`}
          />
        )}
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={() => {
        if (
          window.confirm(
            `Refresh this ranking now ${priceText}? It pulls the newest videos from X for everyone.`,
          )
        )
          void run();
      }}
      disabled={busy || fresh}
      aria-label={fresh ? updated : `${updated}. Refresh now ${priceText}`}
      className="flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-secondary px-4 text-[14px] font-semibold transition-colors hover:bg-secondary/70 disabled:cursor-default disabled:hover:bg-secondary"
    >
      {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
      <span className="text-muted-foreground">{busy ? "Refreshing…" : updated}</span>
      {!fresh && !busy && <RefreshIcon className="size-4" />}
    </button>
  );
}
