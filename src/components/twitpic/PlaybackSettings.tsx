import { useQueryClient } from "@tanstack/react-query";
import { Lock, VolumeX } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { ApiError, resetTaste, unlockFeature, type Wallet } from "@/lib/twitpic/api";
import { WALLET_KEY, openCoins, useWallet } from "@/lib/twitpic/coins";
import { CoinIcon } from "@/components/twitpic/icons";
import { Segmented } from "@/components/twitpic/Segmented";
import {
  chooseContent,
  contentFooter,
  updateSettings,
  useSettings,
  PEOPLE_FILTERS,
  type ContentLevel,
  type PeopleFilter,
  type Settings,
} from "@/lib/twitpic/settings";

const LEVELS: { value: ContentLevel; label: string }[] = [
  { value: "hide", label: "Hide" },
  { value: "show", label: "Show" },
  { value: "only", label: "Only" },
];

/** Sensitive and 18+ videos: Hide, Show or Only each. Turning either on asks for 18+ first. */
export function ContentSettings() {
  const s = useSettings();
  const pick = (row: "sensitive" | "adult", v: ContentLevel) => {
    if (v !== "hide" && s.age !== "adult") {
      if (
        !window.confirm(
          "Are you 18 or older? Sensitive and 18+ videos can show nudity, sexual content, violence and shocking footage.",
        )
      )
        return;
      updateSettings({ age: "adult", ...chooseContent(row, v, s) });
      return;
    }
    updateSettings(chooseContent(row, v, s));
  };
  const rows = [
    {
      key: "sensitive" as const,
      label: "Sensitive videos",
      hint: "Violence, shocking footage and nudity X marks sensitive.",
      disabled: s.adult === "only",
    },
    {
      key: "adult" as const,
      label: "18+ adult videos",
      hint: "Sexual content. A part of the sensitive videos.",
      disabled: false,
    },
  ];
  return (
    <section aria-labelledby="content-heading" className="mt-6 max-w-xl">
      <h2
        id="content-heading"
        className="ml-1 text-[13px] font-bold uppercase tracking-wide text-muted-foreground"
      >
        Content
      </h2>
      <div className="mt-2 divide-y overflow-hidden rounded-xl border bg-card">
        {rows.map((r) => (
          <div
            key={r.key}
            className={`flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 ${r.disabled ? "opacity-50" : ""}`}
          >
            <div className="min-w-0 flex-1">
              <div className="text-[16px] font-semibold">{r.label}</div>
              <p className="mt-0.5 text-[13px] leading-[18px] text-muted-foreground">{r.hint}</p>
            </div>
            <fieldset disabled={r.disabled} className="contents">
              <Segmented
                compact
                label={r.label}
                options={LEVELS}
                value={s[r.key]}
                onChange={(v) => pick(r.key, v)}
              />
            </fieldset>
          </div>
        ))}
      </div>
      <p className="ml-1 mt-2 text-[13px] leading-[18px] text-muted-foreground">
        {contentFooter(s)}
      </p>
    </section>
  );
}

/**
 * The paid Women / Men filter. A one-time coin unlock per browser (wallet); until then Women and
 * Men offer the unlock instead.
 */
export function PeopleSettings() {
  const s = useSettings();
  const wallet = useWallet();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const cost = wallet.data?.costs.people ?? 1000;
  const unlocked = cost === 0 || !!wallet.data?.unlocks?.includes("people");

  const buy = async (want: PeopleFilter) => {
    if (busy) return;
    const balance = wallet.data?.balance ?? 0;
    if (balance < cost) {
      openCoins(
        `The Women / Men filter is a one-time unlock for ${cost.toLocaleString()} coins. You have ${balance.toLocaleString()}.`,
      );
      return;
    }
    if (
      !window.confirm(
        `Unlock the Women / Men filter for ${cost.toLocaleString()} coins? It's a one-time purchase on this browser.`,
      )
    )
      return;
    setBusy(true);
    try {
      const r = await unlockFeature("people");
      qc.setQueryData<Wallet>(WALLET_KEY, (w) =>
        w ? { ...w, balance: r.balance, unlocks: r.unlocks } : w,
      );
      updateSettings({ people: want });
      toast.success("Filter unlocked", {
        description: want === "female" ? "Showing videos of women." : "Showing videos of men.",
      });
    } catch (e) {
      if (e instanceof ApiError && e.code === "coins") openCoins("Not enough coins to unlock.");
      else toast.error(e instanceof Error ? e.message : "Couldn't unlock");
    } finally {
      setBusy(false);
    }
  };

  const pick = (v: PeopleFilter) => {
    if (v === "all" || unlocked) updateSettings({ people: v });
    else void buy(v);
  };

  return (
    <section aria-labelledby="people-heading" className="mt-6 max-w-xl">
      <h2
        id="people-heading"
        className="ml-1 text-[13px] font-bold uppercase tracking-wide text-muted-foreground"
      >
        People
      </h2>
      <div className="mt-2 overflow-hidden rounded-xl border bg-card">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[16px] font-semibold">
              Show videos of
              {!unlocked && <Lock className="size-3.5 text-muted-foreground" aria-label="Locked" />}
            </div>
            <p className="mt-0.5 text-[13px] leading-[18px] text-muted-foreground">
              Videos that mainly show women or men. Sorted automatically, so a few may be off.
            </p>
          </div>
          <fieldset disabled={busy} className="contents">
            <Segmented
              compact
              label="Show videos of"
              options={PEOPLE_FILTERS}
              value={unlocked ? s.people : "all"}
              onChange={pick}
            />
          </fieldset>
        </div>
        {!unlocked && (
          <button
            type="button"
            onClick={() => void buy(s.people === "all" ? "female" : s.people)}
            disabled={busy}
            className="flex min-h-12 w-full items-center justify-between gap-3 border-t px-4 text-left text-[15px] font-semibold text-primary hover:bg-secondary disabled:opacity-60"
          >
            <span>Unlock once</span>
            <span className="flex items-center gap-1.5">
              <CoinIcon className="size-4" />
              {cost.toLocaleString()}
            </span>
          </button>
        )}
      </div>
    </section>
  );
}

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-3 px-4 py-3.5">
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="block text-[16px] font-semibold">
          {label}
        </label>
        <p id={`${id}-hint`} className="mt-0.5 text-[13px] leading-[18px] text-muted-foreground">
          {hint}
        </p>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={`${id}-hint`}
        onClick={() => onChange(!checked)}
        className="grid h-11 w-[51px] shrink-0 place-items-center outline-none focus-visible:[&>span]:ring-2 focus-visible:[&>span]:ring-ring"
      >
        <span
          className={`relative block h-[31px] w-[51px] rounded-full transition-colors ${
            checked ? "bg-primary" : "bg-[#cfd9de]"
          }`}
        >
          <span
            className={`absolute top-0.5 size-[27px] rounded-full bg-white shadow transition-[left] ${
              checked ? "left-[22px]" : "left-0.5"
            }`}
          />
        </span>
      </button>
    </div>
  );
}

/** Playback settings: grid autoplay previews (always muted) and sound when opening a video. */
export function PlaybackSettings() {
  const s = useSettings();
  const set = (patch: Partial<Settings>) => updateSettings(patch);
  return (
    <section aria-labelledby="playback-heading" className="mt-8 max-w-xl">
      <h2
        id="playback-heading"
        className="ml-1 text-[13px] font-bold uppercase tracking-wide text-muted-foreground"
      >
        Playback
      </h2>
      <div className="mt-2 divide-y overflow-hidden rounded-xl border bg-card">
        <Toggle
          label="Autoplay previews in grid"
          hint="Plays the video you're scrolling past. Previews are always muted."
          checked={s.autoplayPreviews}
          onChange={(on) => set({ autoplayPreviews: on })}
        />
        <Toggle
          label="Sound on when opening a video"
          hint="Off: videos start muted. The speaker button turns sound on and changes this setting."
          checked={s.soundOnOpen}
          onChange={(on) => set({ soundOnOpen: on })}
        />
        <Toggle
          label="Show “On X” button"
          hint="Adds a button to the player that opens the post on X."
          checked={s.showOnX}
          onChange={(on) => set({ showOnX: on })}
        />
      </div>
      <p className="mt-3 flex gap-2.5 rounded-xl bg-primary/10 px-3.5 py-3 text-[13px] leading-[18px] text-foreground">
        <VolumeX className="mt-px size-[18px] shrink-0 text-primary" aria-hidden />
        Grid previews never play sound, whatever these settings say. They also stay off if your
        device asks for reduced motion.
      </p>
    </section>
  );
}

/** "For you" settings: forget what this browser watched and liked. */
export function RecommendationSettings() {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  return (
    <section aria-labelledby="foryou-heading" className="mt-8 max-w-xl">
      <h2
        id="foryou-heading"
        className="ml-1 text-[13px] font-bold uppercase tracking-wide text-muted-foreground"
      >
        For you
      </h2>
      <div className="mt-2 overflow-hidden rounded-xl border bg-card">
        <button
          type="button"
          disabled={state === "busy"}
          onClick={async () => {
            if (
              !window.confirm(
                "Reset your recommendations? For you forgets what you watched, liked and searched, and starts over from what's popular. Your Like tab stays.",
              )
            )
              return;
            setState("busy");
            try {
              await resetTaste();
              setState("done");
              toast.success("Recommendations reset");
            } catch {
              setState("idle");
              toast.error("Couldn't reset. Try again.");
            }
          }}
          className="flex min-h-12 w-full items-center px-4 text-left text-[16px] font-semibold text-like disabled:opacity-50"
        >
          {state === "busy" ? "Resetting…" : "Reset my recommendations"}
        </button>
      </div>
      <p className="ml-1 mt-2 text-[13px] leading-[18px] text-muted-foreground">
        For you learns from what you watch to the end, skip, like, share and search, on this device
        only.
      </p>
    </section>
  );
}
