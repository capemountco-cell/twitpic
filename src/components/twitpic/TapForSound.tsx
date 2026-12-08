import { useEffect, useState, type RefObject } from "react";
import { VolumeX } from "lucide-react";
import { updateSettings } from "@/lib/twitpic/settings";

/** The "Tap for sound" pill shown over a muted video. */
export function TapForSound({
  onClick,
  className = "",
}: {
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label="Turn sound on"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={`inline-flex min-h-11 items-center gap-2 rounded-full bg-black/60 px-4 text-[15px] font-semibold text-white shadow-lg backdrop-blur ${className}`}
    >
      <VolumeX className="size-5" />
      Tap for sound
    </button>
  );
}

/**
 * For a player <video>: shows "Tap for sound" while it's muted. Turning sound on (here or with the
 * video's own controls) is remembered as the "Sound on when opening a video" setting; so is muting.
 */
export function SoundOverlay({ video }: { video: RefObject<HTMLVideoElement | null> }) {
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    setMuted(el.muted);
    const onVolume = () => {
      setMuted(el.muted);
      // Only a viewer's own click counts: a browser forcing mute on autoplay isn't a choice.
      const ua = (navigator as Navigator & { userActivation?: { isActive: boolean } })
        .userActivation;
      if (ua?.isActive) updateSettings({ soundOnOpen: !el.muted });
    };
    el.addEventListener("volumechange", onVolume);
    return () => el.removeEventListener("volumechange", onVolume);
  }, [video]);

  if (!muted) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex justify-center">
      <TapForSound
        className="pointer-events-auto"
        onClick={() => {
          const el = video.current;
          if (!el) return;
          el.muted = false;
          updateSettings({ soundOnOpen: true });
          el.play().catch(() => {});
        }}
      />
    </div>
  );
}
