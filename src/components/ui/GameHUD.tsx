"use client";
/** Minimal heads-up display: world title, controls hint, audio + settings buttons. */
import { useGameStore } from "@/store/gameStore";
import { useSettings } from "@/store/settingsStore";
import { SoundIcon, SettingsIcon, CloseIcon } from "./icons";

export function GameHUD() {
  const phase = useGameStore((s) => s.phase);
  const isTouch = useGameStore((s) => s.isTouch);
  const location = useGameStore((s) => s.location);
  const openApp = useGameStore((s) => s.openApp);
  const openAppWith = useGameStore((s) => s.openAppWith);
  const muted = useSettings((s) => s.muted);
  const showHint = useSettings((s) => s.showControlsHint);
  const set = useSettings((s) => s.set);

  if (phase !== "playing") return null;

  return (
    <>
      <div
        className="glass pointer-events-none fixed z-20 flex select-none items-center gap-2 rounded-full py-1.5 pl-2 pr-4"
        style={{ top: "calc(0.85rem + var(--safe-top))", left: "calc(1rem + var(--safe-left))" }}
      >
        <span aria-hidden className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-[#f7a9bb] to-[#e7788f] text-[0.8rem] text-white shadow-[0_4px_10px_-4px_rgba(231,120,143,0.9)]">
          ✿
        </span>
        <span className="font-display text-lg leading-none text-ink sm:text-xl">
          a little <span className="font-hand">world</span>
        </span>
      </div>

      <div className="fixed z-20 flex gap-2" style={{ top: "calc(0.85rem + var(--safe-top))", right: "calc(1rem + var(--safe-right))" }}>
        <button
          onClick={() => set({ muted: !muted })}
          className="glass flex h-10 w-10 items-center justify-center rounded-full text-[1.15rem] text-ink/80 transition hover:text-ink"
          aria-label={muted ? "Unmute" : "Mute"}
          title={muted ? "Unmute" : "Mute"}
        >
          <SoundIcon muted={muted} />
        </button>
        <button
          onClick={() => openAppWith("settings")}
          className="glass flex h-10 w-10 items-center justify-center rounded-full text-[1.15rem] text-ink/80 transition hover:text-ink"
          aria-label="Settings"
          title="Settings"
          disabled={!!openApp}
        >
          <SettingsIcon />
        </button>
      </div>

      {!isTouch && showHint && location === "village" && !openApp && (
        <div
          className="glass fixed z-20 flex items-center gap-4 rounded-[1.4rem] py-3 pl-3.5 pr-3 text-[0.72rem] text-ink/75"
          style={{ bottom: "calc(1.25rem + var(--safe-bottom))", left: "calc(1.25rem + var(--safe-left))" }}
        >
          <div className="grid grid-cols-3 gap-1">
            <span />
            <span className="key-cap">W</span>
            <span />
            <span className="key-cap">A</span>
            <span className="key-cap">S</span>
            <span className="key-cap">D</span>
          </div>
          <div className="space-y-1.5 leading-none">
            <div className="flex items-center gap-1.5">
              <span className="key-cap">Shift</span> run
              <span className="ml-1.5 key-cap">E</span> interact
            </div>
            <div className="text-ink/50">Drag to look around · scroll to zoom</div>
          </div>
          <button
            onClick={() => set({ showControlsHint: false })}
            className="flex h-6 w-6 items-center justify-center self-start rounded-full text-[0.8rem] text-ink/40 transition hover:bg-white/70 hover:text-ink"
            aria-label="Hide controls hint"
          >
            <CloseIcon />
          </button>
        </div>
      )}
    </>
  );
}
