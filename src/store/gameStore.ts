/**
 * Discrete game state (things that change on events, not every frame).
 * Per-frame values (player transform, camera, input) live in plain mutable
 * objects in `src/world/runtime.ts` so they never trigger React re-renders.
 */
import { create } from "zustand";
import type { HouseId } from "@/world/layout";

export type GamePhase = "intro" | "entering" | "playing";
export type Location = "village" | HouseId;
export type AppId = "painting" | "gallery" | "journal" | "memories" | "music" | "birthday" | "letter" | "settings" | "instrument";

export interface NearbyInteractable {
  id: string;
  label: string;
}

export interface Toast {
  id: number;
  text: string;
  tone: "whisper" | "info" | "error";
}

interface GameState {
  phase: GamePhase;
  location: Location;
  /** Where to put the player back when leaving a house. */
  returnSpawn: { x: number; z: number; yaw: number } | null;
  /** True during the fade between village and interior. */
  transitioning: boolean;
  nearby: NearbyInteractable | null;
  openApp: AppId | null;
  /** Extra data for the open app (e.g. which letter to show). */
  appPayload: string | null;
  toasts: Toast[];
  isTouch: boolean;

  setPhase: (phase: GamePhase) => void;
  setNearby: (nearby: NearbyInteractable | null) => void;
  openAppWith: (app: AppId, payload?: string | null) => void;
  closeApp: () => void;
  setLocation: (location: Location, returnSpawn?: GameState["returnSpawn"]) => void;
  setTransitioning: (v: boolean) => void;
  showToast: (text: string, tone?: Toast["tone"], durationMs?: number) => void;
  dismissToast: (id: number) => void;
  setIsTouch: (v: boolean) => void;
}

let toastId = 0;

export const useGameStore = create<GameState>((set, get) => ({
  phase: "intro",
  location: "village",
  returnSpawn: null,
  transitioning: false,
  nearby: null,
  openApp: null,
  appPayload: null,
  toasts: [],
  isTouch: false,

  setPhase: (phase) => set({ phase }),
  setNearby: (nearby) => {
    const cur = get().nearby;
    if (cur?.id === nearby?.id && cur?.label === nearby?.label) return;
    set({ nearby });
  },
  openAppWith: (app, payload = null) => set({ openApp: app, appPayload: payload }),
  closeApp: () => set({ openApp: null, appPayload: null }),
  setLocation: (location, returnSpawn) =>
    set((s) => ({ location, returnSpawn: returnSpawn === undefined ? s.returnSpawn : returnSpawn, nearby: null })),
  setTransitioning: (transitioning) => set({ transitioning }),
  showToast: (text, tone = "info", durationMs = 3800) => {
    const id = ++toastId;
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, tone }] }));
    window.setTimeout(() => get().dismissToast(id), durationMs);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  setIsTouch: (isTouch) => set({ isTouch }),
}));
