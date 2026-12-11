"use client";
/** Drives footsteps (per surface) and the ambience mix from the world each frame. */
import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { player, world } from "@/world/runtime";
import { surfaceAt, type Surface } from "@/world/terrain";
import { distToStream, pondEllipse } from "@/world/layout";
import { playFootstep, setAmbientMix } from "@/lib/audio";
import { useGameStore } from "@/store/gameStore";
import { smoothstep } from "@/lib/math";

export function AudioDirector({ indoorSurface }: { indoorSurface?: Surface }) {
  const lastStep = useRef(0);
  const mixTimer = useRef(0);

  useFrame((_, dt) => {
    const { phase, location } = useGameStore.getState();
    if (phase !== "playing") return;

    // Footsteps: one every ~half stride, louder when running.
    const stepLen = player.speed > 3.6 ? 1.25 : 0.78;
    if (player.distance - lastStep.current > stepLen) {
      lastStep.current = player.distance;
      if (player.speed > 0.4) {
        const surface = location === "village" ? surfaceAt(player.position.x, player.position.z) : (indoorSurface ?? "wood");
        playFootstep(surface, player.speed > 3.6 ? 1 : 0.7);
      }
    }

    mixTimer.current -= dt;
    if (mixTimer.current <= 0) {
      mixTimer.current = 0.25;
      const x = player.position.x;
      const z = player.position.z;
      const nearPond = 1 - smoothstep(1.2, 3.2, pondEllipse(x, z));
      const nearStream = 1 - smoothstep(2, 14, distToStream(x, z, 16));
      setAmbientMix({
        water: location === "village" ? Math.max(nearPond, nearStream) : 0,
        night: world.nightAmount,
        rain: world.rain,
        indoor: location !== "village",
      });
    }
  });
  return null;
}
