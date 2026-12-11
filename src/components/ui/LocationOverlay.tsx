"use client";
/**
 * Door transitions: a soft cream fade while the scene swaps, then a small
 * title card naming the room, plus a "step outside" button while indoors.
 */
import { useEffect, useState } from "react";
import { useGameStore } from "@/store/gameStore";
import { HOUSE_BY_ID, type HouseId } from "@/world/layout";
import { exitHouse } from "@/world/transitions";
import { ArrowIcon } from "./icons";

const SUBTITLES: Record<HouseId, string> = {
  art: "a sunny room for making things",
  journal: "A little space for everything you don't always say.",
  memory: "for the days worth keeping",
  music: "play it loud, or keep it soft",
};

export function ScreenFade() {
  const transitioning = useGameStore((s) => s.transitioning);
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 z-40 bg-cream transition-opacity duration-[420ms] ease-in-out"
      style={{ opacity: transitioning ? 1 : 0 }}
    />
  );
}

/** Shows the room's name for a few seconds after entering. Keyed by location in Game. */
export function LocationTitle() {
  const location = useGameStore((s) => s.location);
  const [done, setDone] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setDone(true), 3200);
    return () => window.clearTimeout(t);
  }, []);
  if (location === "village" || done) return null;
  const shown = location;
  const house = HOUSE_BY_ID[shown];
  return (
    <div className="pointer-events-none fixed inset-x-0 z-30 flex justify-center px-6" style={{ top: "calc(4.5rem + var(--safe-top))" }}>
      <div key={shown} className="fade-up text-center">
        <div className="font-display text-3xl text-ink drop-shadow-[0_1px_6px_rgba(255,255,255,0.9)] sm:text-4xl">{house.name}</div>
        <div className="mt-1 font-hand text-xl text-ink/75 drop-shadow-[0_1px_4px_rgba(255,255,255,0.9)] sm:text-2xl">{SUBTITLES[shown]}</div>
      </div>
    </div>
  );
}

export function ExitButton() {
  const location = useGameStore((s) => s.location);
  const openApp = useGameStore((s) => s.openApp);
  const transitioning = useGameStore((s) => s.transitioning);
  const phase = useGameStore((s) => s.phase);
  if (phase !== "playing" || location === "village" || openApp) return null;
  return (
    <button
      onClick={exitHouse}
      disabled={transitioning}
      className="btn-soft fixed z-20 flex items-center gap-2 rounded-full py-2 pl-3 pr-4 text-[0.82rem]"
      style={{ top: "calc(4rem + var(--safe-top))", left: "calc(1rem + var(--safe-left))" }}
    >
      <ArrowIcon back className="text-base" /> Step outside
    </button>
  );
}
