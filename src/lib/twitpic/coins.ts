// Coins: the wallet balance (React Query cache) and the shared "buy coins" dialog state.
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { fetchWallet, type Wallet } from "./api";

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

type DialogState = { open: boolean; reason: string | null };
let dialog: DialogState = { open: false, reason: null };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Opens the coin shop, optionally saying why ("You need 2 coins to refresh"). */
export function openCoins(reason: string | null = null) {
  dialog = { open: true, reason };
  emit();
}
export function closeCoins() {
  dialog = { open: false, reason: null };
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
