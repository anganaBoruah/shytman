"use client";
/** Gentle messages that float up near the top centre and fade away. */
import { useGameStore } from "@/store/gameStore";

export function Toasts() {
  const toasts = useGameStore((s) => s.toasts);
  const dismiss = useGameStore((s) => s.dismissToast);
  return (
    <div
      className="pointer-events-none fixed inset-x-0 z-[66] flex flex-col items-center gap-2 px-4"
      style={{ top: "calc(4.5rem + var(--safe-top))" }}
      aria-live="polite"
    >
      {toasts.map((t) => (
        <button
          key={t.id}
          onClick={() => dismiss(t.id)}
          className={`pop-in pointer-events-auto max-w-md text-center ${
            t.tone === "whisper"
              ? "glass rounded-[1.4rem] px-6 py-3 font-hand text-[1.45rem] leading-snug text-ink"
              : t.tone === "error"
                ? "rounded-full bg-[#fdecef]/95 px-5 py-2.5 text-[0.82rem] font-semibold text-[#a3405a] shadow-[0_12px_30px_-14px_rgba(163,64,90,0.6)] ring-1 ring-[#f3b4c2] backdrop-blur-md"
                : "glass rounded-full px-5 py-2.5 text-[0.82rem] font-semibold text-ink"
          }`}
        >
          {t.text}
        </button>
      ))}
    </div>
  );
}
