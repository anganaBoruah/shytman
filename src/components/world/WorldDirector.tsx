"use client";
/**
 * Time and weather. In "cycle" mode a full day passes in about 24 minutes
 * (nights go a little quicker); fixed modes ease to their time of day.
 * Auto weather brings a gentle shower every so often.
 */
import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { world } from "@/world/runtime";
import { useSettings } from "@/store/settingsStore";
import { useGameStore } from "@/store/gameStore";
import { damp } from "@/lib/math";

const DAY_SECONDS = 24 * 60;
const FIXED = { day: 0.5, sunset: 0.735, night: 0.96 } as const;

export function WorldDirector() {
  // the first shower comes after a few quiet minutes
  const weather = useRef({ raining: false, next: 330 });

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const { timeMode, weather: weatherMode } = useSettings.getState();
    const playing = useGameStore.getState().phase === "playing";

    // ---- time of day
    if (timeMode === "cycle") {
      if (playing) {
        const night = world.timeOfDay < 0.2 || world.timeOfDay > 0.82;
        world.timeOfDay = (world.timeOfDay + (dt / DAY_SECONDS) * (night ? 1.7 : 1)) % 1;
      }
    } else {
      const target = FIXED[timeMode];
      // ease the short way round the clock
      let d = target - world.timeOfDay;
      if (d > 0.5) d -= 1;
      if (d < -0.5) d += 1;
      world.timeOfDay = (world.timeOfDay + d * (1 - Math.exp(-1.2 * dt)) + 1) % 1;
    }

    // ---- weather
    let target = 0;
    if (weatherMode === "rain") target = 1;
    else if (weatherMode === "auto") {
      const w = weather.current;
      if (playing) w.next -= dt;
      if (w.next <= 0) {
        w.raining = !w.raining;
        // showers last 1.5–3 minutes, clear spells 6–14 minutes
        w.next = w.raining ? 90 + Math.random() * 90 : 360 + Math.random() * 480;
      }
      target = w.raining ? 0.85 : 0;
    }
    world.rain = damp(world.rain, target, 0.12, dt);
    if (world.rain < 0.002 && target === 0) world.rain = 0;
  });
  return null;
}
