import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/twitpic/AppShell";
import {
  ContentSettings,
  PeopleSettings,
  PlaybackSettings,
  RecommendationSettings,
} from "@/components/twitpic/PlaybackSettings";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Settings — xvideo" },
      { name: "description", content: "Content, playback and recommendation settings." },
    ],
  }),
  component: SettingsPage,
});

/** The gear in the header opens this, as it opens Settings in the iOS app. */
function SettingsPage() {
  return (
    <AppShell>
      <section className="mx-auto max-w-6xl px-4 pb-10 pt-5">
        <h1 className="text-[26px] font-extrabold tracking-tight">Settings</h1>
        <ContentSettings />
        <PeopleSettings />
        <PlaybackSettings />
        <RecommendationSettings />
      </section>
    </AppShell>
  );
}
