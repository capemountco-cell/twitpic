import { useQueryClient } from "@tanstack/react-query";
import { Coins, Loader2, RefreshCw, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ApiError, claimCoins, refreshRanking, startCheckout } from "@/lib/twitpic/api";
import {
  closeCoins,
  openCoins,
  price,
  setBalance,
  useCoinsDialog,
  useWallet,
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
      className={`flex min-h-11 items-center gap-1.5 rounded-full px-3 text-[15px] font-bold tabular-nums ${
        dark ? "bg-white/10 text-white" : "bg-secondary text-foreground hover:bg-accent"
      }`}
    >
      <Coins className="size-[18px] text-gold" aria-hidden />
      {w.data?.balance ?? "–"}
    </button>
  );
}

/** The coin shop: balance, what coins buy, and the Stripe packs. Mounted once in AppShell. */
export function CoinsDialog() {
  const { open, reason } = useCoinsDialog();
  const w = useWallet();
  const [busy, setBusy] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeCoins();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open) return null;
  const wallet = w.data;

  const buy = async (pack: string) => {
    setBusy(pack);
    try {
      const { url } = await startCheckout(pack);
      window.location.assign(url);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't start checkout");
      setBusy(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 sm:items-center sm:p-6"
      onClick={closeCoins}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="coins-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-2xl bg-background p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="coins-title" className="text-[22px] font-extrabold tracking-tight">
              Coins
            </h2>
            <p className="mt-0.5 text-[14px] text-muted-foreground">
              {reason ?? "Use coins to search X and to refresh rankings for everyone."}
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            aria-label="Close"
            onClick={closeCoins}
            className="-mr-2 -mt-1 grid size-11 shrink-0 place-items-center rounded-full hover:bg-secondary"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="mt-4 flex items-center justify-between rounded-xl bg-secondary px-4 py-3">
          <span className="text-[14px] font-semibold text-muted-foreground">Your balance</span>
          <span className="flex items-center gap-1.5 text-[22px] font-extrabold tabular-nums">
            <Coins className="size-5 text-gold" aria-hidden />
            {wallet?.balance ?? "–"}
          </span>
        </div>

        <ul className="mt-3 grid grid-cols-2 gap-2 text-[13px] text-muted-foreground">
          <li className="rounded-lg border px-3 py-2">
            <strong className="block text-[15px] text-foreground">
              {wallet?.costs.search ?? 1} coin
            </strong>
            per search
          </li>
          <li className="rounded-lg border px-3 py-2">
            <strong className="block text-[15px] text-foreground">
              {wallet?.costs.refresh ?? 2} coins
            </strong>
            per ranking refresh
          </li>
        </ul>

        <div className="mt-4 space-y-2">
          {wallet && !wallet.payments ? (
            <p className="rounded-xl bg-secondary px-4 py-3 text-[14px]">
              Coin purchases aren't available yet.
            </p>
          ) : (
            (wallet?.packs ?? []).map((p) => (
              <button
                key={p.id}
                type="button"
                disabled={busy !== null}
                onClick={() => buy(p.id)}
                className="flex min-h-14 w-full items-center justify-between rounded-xl border px-4 text-left transition-colors hover:bg-secondary disabled:opacity-60"
              >
                <span className="flex items-center gap-2 text-[16px] font-bold">
                  <Coins className="size-5 text-gold" aria-hidden />
                  {p.coins} coins
                </span>
                <span className="flex h-10 min-w-20 items-center justify-center rounded-full bg-primary px-4 text-[15px] font-bold text-primary-foreground">
                  {busy === p.id ? <Loader2 className="size-4 animate-spin" /> : price(p.cents)}
                </span>
              </button>
            ))
          )}
          {w.isPending && <div className="h-14 animate-pulse rounded-xl bg-secondary" />}
        </div>
        <p className="mt-3 text-[12px] leading-[17px] text-muted-foreground">
          Secure card payment by Stripe. Coins stay in this browser; they don't move to other
          devices. Searches or refreshes that fail are refunded.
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
}: {
  range: Range;
  refreshedAt: string | null | undefined;
  onDone: () => void;
  dark?: boolean;
}) {
  const qc = useQueryClient();
  const w = useWallet();
  const [busy, setBusy] = useState(false);
  const cost = w.data?.costs.refresh ?? 2;
  const cooldownMs = (w.data?.refreshCooldownMin ?? 5) * 60_000;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);
  const fresh = !!refreshedAt && now - Date.parse(refreshedAt) < cooldownMs;

  const run = async () => {
    if ((w.data?.balance ?? 0) < cost) {
      openCoins(`Refreshing pulls the newest videos from X for everyone. It costs ${cost} coins.`);
      return;
    }
    setBusy(true);
    try {
      const r = await refreshRanking(range);
      setBalance(qc, r.balance);
      toast.success("Ranking updated");
      onDone();
    } catch (e) {
      if (e instanceof ApiError) {
        setBalance(qc, e.balance);
        if (e.code === "coins") openCoins(`You need ${cost} coins to refresh.`);
        else toast(e.message);
        if (e.code === "cooldown") onDone();
      } else toast.error("Couldn't refresh");
    } finally {
      setBusy(false);
    }
  };

  if (dark) {
    return (
      <button
        type="button"
        onClick={run}
        disabled={busy || fresh}
        className="flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-white/15 px-4 text-[14px] font-bold text-white transition-colors disabled:opacity-60"
      >
        <RefreshCw className={`size-4 ${busy ? "animate-spin" : ""}`} aria-hidden />
        {busy ? (
          "Refreshing…"
        ) : fresh ? (
          "New"
        ) : (
          <span className="flex items-center gap-0.5 tabular-nums">
            <Coins className="size-3.5" aria-hidden />
            {cost}
          </span>
        )}
      </button>
    );
  }

  // "Updated 1h ago ↻": a green dot right after an update; tapping refreshes for coins (after a confirm).
  const ago = refreshedAt ? timeAgo(refreshedAt, now) : "";
  const updated = !refreshedAt
    ? "Refresh"
    : ago === "now"
      ? "Updated just now"
      : `Updated ${ago} ago`;
  return (
    <button
      type="button"
      onClick={() => {
        if (
          window.confirm(
            `Refresh this ranking now for ${cost} coins? It pulls the newest videos from X for everyone.`,
          )
        )
          void run();
      }}
      disabled={busy || fresh}
      aria-label={fresh ? "Ranking just updated" : `${updated}. Refresh now for ${cost} coins`}
      className="flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-secondary px-4 text-[14px] font-semibold transition-colors hover:bg-secondary/70 disabled:cursor-default disabled:hover:bg-secondary"
    >
      {busy ? (
        <Loader2 className="size-4 animate-spin" aria-hidden />
      ) : fresh ? (
        <span className="size-2 rounded-full bg-emerald-500" aria-hidden />
      ) : null}
      <span className="text-muted-foreground">{busy ? "Refreshing…" : updated}</span>
      {!fresh && !busy && <RefreshCw className="size-4" aria-hidden />}
    </button>
  );
}
