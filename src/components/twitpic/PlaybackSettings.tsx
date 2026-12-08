import { VolumeX } from "lucide-react";
import { useId } from "react";
import { updateSettings, useSettings, type Settings } from "@/lib/twitpic/settings";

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
    <section aria-labelledby="playback-heading" className="mt-10 max-w-xl">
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
          hint="Off: videos start muted with a “Tap for sound” button. Tapping it, or the speaker button, changes this setting."
          checked={s.soundOnOpen}
          onChange={(on) => set({ soundOnOpen: on })}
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
