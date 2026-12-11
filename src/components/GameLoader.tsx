"use client";
/**
 * The game is browser-only (WebGL, Web Audio, IndexedDB), so it is loaded with
 * `ssr: false`. The fallback is a calm cream screen that matches the opening.
 */
import dynamic from "next/dynamic";

const Game = dynamic(() => import("./Game"), {
  ssr: false,
  loading: () => (
    <div className="fixed inset-0 flex flex-col items-center justify-center bg-cream text-ink">
      <h1 className="font-display text-3xl sm:text-4xl">A Little World for You</h1>
      <p className="mt-3 font-hand text-xl text-brown/80">gathering petals…</p>
    </div>
  ),
});

export default function GameLoader() {
  return <Game />;
}
