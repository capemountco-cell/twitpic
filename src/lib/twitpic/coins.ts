// Coins: the wallet balance (React Query cache) and the shared "buy coins" dialog state.
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { fetchWallet, type Pack, type Wallet } from "./api";

export const WALLET_KEY = ["wallet"] as const;

export function useWallet() {
  return useQuery({
    queryKey: WALLET_KEY,
    queryFn: ({ signal }) => fetchWallet(signal),
    staleTime: 60_000,
  });
}

/** Records the balance the server returned with an action. */
export function setBalance(qc: QueryClient, balance: number | undefined) {
  if (typeof balance !== "number") return;
  qc.setQueryData<Wallet>(WALLET_KEY, (w) => (w ? { ...w, balance } : w));
}

/** Updates the wallet cache after a search (balance and the shared free pool). */
export function setSearchResult(qc: QueryClient, balance: number, freeSearchesLeft: number) {
  qc.setQueryData<Wallet>(WALLET_KEY, (w) => (w ? { ...w, balance, freeSearchesLeft } : w));
}

export function useSetBalance() {
  const qc = useQueryClient();
  return (balance: number | undefined) => setBalance(qc, balance);
}

// ---- buy dialog ----

type DialogState = { open: boolean; reason: string | null; need: number };
let dialog: DialogState = { open: false, reason: null, need: 0 };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/**
 * Opens the coin shop, optionally saying why ("You need 2 coins to refresh") and what the blocked
 * action costs, so the pack it recommends covers it.
 */
export function openCoins(reason: string | null = null, need = 0) {
  dialog = { open: true, reason, need };
  emit();
}
export function closeCoins() {
  dialog = { open: false, reason: null, need: 0 };
  emit();
}
export function useCoinsDialog(): DialogState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => dialog,
    () => dialog,
  );
}

export function price(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

/** Packs with labels: savings against the smallest pack's per-coin price. */
export function packOffers(packs: Pack[]) {
  if (!packs.length) return [];
  const base = packs[0]!.cents / packs[0]!.coins;
  return packs.map((p, i) => {
    const full = Math.round(base * p.coins);
    const save = full > 0 ? Math.round((1 - p.cents / full) * 100) : 0;
    const tag =
      packs.length > 2 && i === packs.length - 1 ? "Best value" : i === 1 ? "Most popular" : null;
    return { ...p, full, save: save >= 5 ? save : 0, tag };
  });
}

/**
 * The pack to recommend: the most popular one, unless it wouldn't cover the coins still needed;
 * then the smallest that would (or the largest there is).
 */
export function recommendedOffer<T extends { coins: number; tag: string | null }>(
  offers: T[],
  short: number,
): T | undefined {
  const usual = offers.find((o) => o.tag === "Most popular") ?? offers[0];
  if (!usual || short <= 0 || usual.coins >= short) return usual;
  return (
    offers.find((o) => o.coins >= short) ??
    offers.reduce((a, b) => (b.coins > a.coins ? b : a), usual)
  );
}

/** "About 14 days" at the current pace, or null without a pace. */
export function daysLeft(balance: number, perDay: number): number | null {
  return perDay > 0 ? Math.floor(balance / perDay) : null;
}
