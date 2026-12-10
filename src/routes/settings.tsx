import { createFileRoute, useRouter } from "@tanstack/react-router";
import { AppShell } from "@/components/twitpic/AppShell";
import { BackIcon, CoinIcon } from "@/components/twitpic/icons";
import {
  ContentSettings,
  TopicSettings,
  PairingSettings,
  PeopleSettings,
  PlaybackSettings,
  RecommendationSettings,
} from "@/components/twitpic/PlaybackSettings";
import { openCoins, useWallet } from "@/lib/twitpic/coins";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Settings — xvideo" },
      { name: "description", content: "Content, playback and recommendation settings." },
    ],
  }),
  component: SettingsPage,
});

/** The sliders button in the header opens this, as it opens Settings in the iOS app. */
function SettingsPage() {
  const router = useRouter();
  const wallet = useWallet();
  return (
    <AppShell>
      <section className="mx-auto max-w-xl px-4 pb-10 pt-4 md:box-content">
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Back"
            onClick={() => router.history.back()}
            className="grid size-11 shrink-0 place-items-center rounded-full border border-line bg-surface transition-colors hover:bg-secondary"
          >
            <BackIcon className="size-5" />
          </button>
          <h1 className="font-display text-[26px] font-semibold tracking-[-0.01em]">Settings</h1>
        </div>
        <div className="mt-5 flex max-w-xl items-center gap-3.5 rounded-[20px] border border-line bg-card p-[18px]">
          <CoinIcon className="size-11" />
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-medium text-muted-foreground">Your coins</div>
            <div className="font-display text-[26px] font-semibold tabular-nums leading-tight">
              {wallet.data?.balance?.toLocaleString() ?? "–"}
            </div>
          </div>
          <button
            type="button"
            onClick={() => openCoins()}
            className="min-h-11 rounded-xl bg-gold px-4 text-[14px] font-bold text-[#2A1C00] transition-opacity hover:opacity-90"
          >
            Get more
          </button>
        </div>
        <ContentSettings />
        <TopicSettings />
        <PairingSettings />
        <PeopleSettings />
        <PlaybackSettings />
        <RecommendationSettings />
      </section>
    </AppShell>
  );
}
