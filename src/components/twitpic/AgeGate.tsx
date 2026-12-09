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
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4 backdrop-blur-md">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="age-gate-title"
        aria-describedby="age-gate-text"
        className="flex w-full max-w-[520px] flex-col items-center gap-5 rounded-3xl border border-[#2f3336] bg-[#0b0b0c] px-6 pb-7 pt-9 text-center text-white sm:px-10 sm:pb-8 sm:pt-10"
      >
        <div
          aria-hidden
          className="grid size-14 place-items-center rounded-full border-2 border-[#1d9bf0] text-[20px] font-extrabold text-[#1d9bf0]"
        >
          18+
        </div>
        <h1 id="age-gate-title" className="text-[26px] font-bold">
          Before you watch
        </h1>
        <p id="age-gate-text" className="text-[16px] leading-[1.55] text-[#c4c8cc]">
          xvideo shows trending videos from X, and some of them are age-restricted: nudity, sexual
          content, violence and shocking footage. By entering you confirm you are at least 18, or
          the age of majority where you live, and agree to see that content.
        </p>
        <div className="mt-1 flex w-full flex-col gap-3">
          <button
            type="button"
            autoFocus
            onClick={() => choose("adult")}
            className="h-14 rounded-full bg-white text-[17px] font-bold text-black outline-none focus-visible:ring-2 focus-visible:ring-[#1d9bf0] focus-visible:ring-offset-2 focus-visible:ring-offset-black"
          >
            I'm 18 or older: Enter
          </button>
          <button
            type="button"
            onClick={() => choose("minor")}
            className="h-14 rounded-full border border-[#536471] text-[17px] font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-[#1d9bf0]"
          >
            I'm under 18: Safe videos only
          </button>
        </div>
        <p className="text-[13px] leading-normal text-[#8b98a5]">
          You can change this any time in Settings. We ask once per browser.
        </p>
      </div>
    </div>
  );
}
