/** Lightweight preferences, persisted to localStorage. */
import { create } from "zustand";
import { persist } from "zustand/middleware";

export type Quality = "auto" | "low" | "high";

interface SettingsState {
  muted: boolean;
  masterVolume: number;
  musicVolume: number;
  ambientVolume: number;
  sfxVolume: number;
  quality: Quality;
  cameraSensitivity: number;
  invertY: boolean;
  showControlsHint: boolean;
  /** Day/night: "cycle" follows a gentle loop, otherwise fixed. */
  timeMode: "cycle" | "day" | "sunset" | "night";
  weather: "auto" | "clear" | "rain";
  set: (patch: Partial<Omit<SettingsState, "set">>) => void;
}

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      muted: false,
      masterVolume: 0.8,
      musicVolume: 0.55,
      ambientVolume: 0.6,
      sfxVolume: 0.7,
      quality: "auto",
      cameraSensitivity: 1,
      invertY: false,
      showControlsHint: true,
      timeMode: "cycle",
      weather: "auto",
      set: (patch) => set(patch),
    }),
    { name: "alwfy-settings", version: 1 },
  ),
);
