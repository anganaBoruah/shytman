"use client";
/** Top-level game: the 3D canvas plus all DOM overlays. */
import { useEffect } from "react";
import { WorldCanvas } from "./world/WorldCanvas";
import { StartScreen } from "./ui/StartScreen";
import { GameHUD } from "./ui/GameHUD";
import { InteractionPrompt } from "./ui/InteractionPrompt";
import { VirtualJoystick } from "./ui/VirtualJoystick";
import { Toasts } from "./ui/Toasts";
import { ScreenFade, LocationTitle, ExitButton } from "./ui/LocationOverlay";
import { AppHost } from "./applications/AppHost";
import { YouTubeDock } from "./ui/YouTubeDock";
import { installActivityRelease } from "@/world/activities";
import { enterHouse, exitHouse } from "@/world/transitions";
import { useKeyboard } from "@/input/useKeyboard";
import { useGameStore } from "@/store/gameStore";
import { player, camera, world } from "@/world/runtime";

export default function Game() {
  useKeyboard();
  const isTouch = useGameStore((s) => s.isTouch);
  const setIsTouch = useGameStore((s) => s.setIsTouch);
  const phase = useGameStore((s) => s.phase);
  const openApp = useGameStore((s) => s.openApp);
  const location = useGameStore((s) => s.location);

  useEffect(() => {
    const mq = window.matchMedia("(pointer: coarse)");
    const update = () => setIsTouch(mq.matches || navigator.maxTouchPoints > 0 && window.innerWidth < 1024);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [setIsTouch]);

  // stand up from the easel / desk / stool when the app is closed
  useEffect(() => installActivityRelease(), []);

  // `?debug` exposes runtime state for automated testing (no data, just positions).
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("debug")) {
      (window as unknown as Record<string, unknown>).__alwfy = { player, camera, world, store: useGameStore, enterHouse, exitHouse };
    }
  }, []);

  return (
    <main className="fixed inset-0 select-none bg-cream">
      <WorldCanvas />
      <StartScreen />
      <GameHUD />
      <LocationTitle key={location} />
      <ExitButton />
      {isTouch && phase === "playing" && !openApp && <VirtualJoystick />}
      <InteractionPrompt />
      <AppHost />
      <YouTubeDock />
      <Toasts />
      <ScreenFade />
    </main>
  );
}
