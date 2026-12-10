import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ageChoice, updateSettings, useSettings } from "@/lib/twitpic/settings";

/**
 * First visit: asks once per browser whether the viewer is 18 or older. Adults get sensitive and
 * 18+ videos on; everyone else keeps safe videos only. Settings can change either later.
 */
export function AgeGate() {
  const { age } = useSettings();
  // The server can't know the answer (it lives in localStorage), so only ask after hydration.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const open = mounted && age === "unasked";

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open) return null;
  const choose = (a: "adult" | "minor") => {
    updateSettings(ageChoice(a));
    if (a === "adult")
      toast("Everything is on", {
        description:
          "Sensitive and 18+ videos show alongside the rest. Turn either off in Settings.",
      });
    else
      toast("Safe videos only", {
        description:
          "Sensitive and 18+ videos are filtered out. Nothing age-restricted will appear.",
      });
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/55 backdrop-blur-md sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="age-gate-title"
        aria-describedby="age-gate-text"
        className="relative flex w-full max-w-[480px] flex-col items-center gap-3.5 rounded-t-[32px] bg-white px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[104px] text-center text-[#0f1419] sm:rounded-[32px] sm:px-10 sm:pb-8 sm:pt-24"
      >
        <PlayMascot className="absolute -top-[78px] left-1/2 size-[150px] -translate-x-1/2" />
        <Badge18 className="absolute left-6 top-6 size-14" />
        <h1 id="age-gate-title" className="text-[28px] font-extrabold leading-tight tracking-tight">
          Before you watch
        </h1>
        <p id="age-gate-text" className="text-[16px] leading-normal text-[#3b4651]">
          Some videos on xvideo are age-restricted: nudity, sexual content, violence and shocking
          footage. By entering you confirm you are 18 or older, or the age of majority where you
          live.
        </p>
        <button
          type="button"
          onClick={() => choose("adult")}
          className="mt-3.5 h-14 w-full rounded-full bg-[#1d9bf0] text-[17px] font-bold text-white outline-none transition-colors hover:bg-[#1a8cd8] focus-visible:ring-2 focus-visible:ring-[#1d9bf0] focus-visible:ring-offset-2"
        >
          I'm 18 or older
        </button>
        <button
          type="button"
          onClick={() => choose("minor")}
          className="h-11 rounded-full px-4 text-[16px] font-semibold text-[#1d78bf] outline-none hover:underline focus-visible:ring-2 focus-visible:ring-[#1d9bf0]"
        >
          I'm under 18: safe videos only
        </button>
      </div>
    </div>
  );
}

/** xvideo's play tile with a coin, peeking over the top of the sheet. */
function PlayMascot({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 150 150" className={className} aria-hidden>
      <rect x="20" y="26" width="110" height="110" rx="32" fill="#5B8CFF" />
      <path
        d="M60 60c0-5 5.4-8.1 9.7-5.6l35 20.3c4.3 2.5 4.3 8.7 0 11.2l-35 20.3C65.4 108.7 60 105.6 60 100.6z"
        fill="#fff"
      />
      <circle cx="126" cy="30" r="16" fill="#FFC247" />
      <circle cx="126" cy="30" r="11" fill="none" stroke="#E0A020" strokeWidth="2" />
      <path d="M123 24.5v11l9-5.5z" fill="#7A4E00" />
    </svg>
  );
}

/** The 18+ sign: a blue octagon. */
function Badge18({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 56 56" className={className} role="img" aria-label="18 plus">
      <path d="M17 2 H39 L54 17 V39 L39 54 H17 L2 39 V17 Z" fill="#5B8CFF" />
      <text
        x="28"
        y="35"
        textAnchor="middle"
        fontSize="20"
        fontWeight="800"
        fill="#fff"
        fontFamily="inherit"
      >
        18+
      </text>
    </svg>
  );
}
