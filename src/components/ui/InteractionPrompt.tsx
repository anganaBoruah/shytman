"use client";
/** Contextual prompt: "[E] enter the Art Studio" on desktop, a big tap button on touch. */
import { useGameStore } from "@/store/gameStore";
import { triggerNearby } from "@/interaction/registry";

export function InteractionPrompt() {
  const nearby = useGameStore((s) => s.nearby);
  const isTouch = useGameStore((s) => s.isTouch);
  const openApp = useGameStore((s) => s.openApp);
  const phase = useGameStore((s) => s.phase);
  if (!nearby || openApp || phase !== "playing") return null;

  const label = nearby.label.charAt(0).toUpperCase() + nearby.label.slice(1);

  if (isTouch) {
    return (
      <button
        key={nearby.id}
        onClick={() => triggerNearby()}
        className="pop-in btn-soft btn-primary fixed z-20 flex items-center gap-2.5 py-4 pl-4 pr-5 text-base"
        style={{ right: "calc(1.25rem + var(--safe-right))", bottom: "calc(2.2rem + var(--safe-bottom))", maxWidth: "60vw" }}
      >
        <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/25 text-xs">
          ✿
        </span>
        <span className="truncate">{label}</span>
      </button>
    );
  }

  return (
    <div
      key={nearby.id}
      className="pop-in glass fixed z-20 flex items-center gap-2.5 rounded-full py-1.5 pl-1.5 pr-4 text-[0.82rem] font-semibold text-ink"
      style={{ right: "calc(1.5rem + var(--safe-right))", bottom: "calc(1.5rem + var(--safe-bottom))" }}
    >
      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-[#f7a9bb] to-[#e7788f] text-[0.7rem] font-bold text-white shadow-[0_4px_10px_-4px_rgba(231,120,143,0.9)]">
        E
      </span>
      <span>{label}</span>
    </div>
  );
}
