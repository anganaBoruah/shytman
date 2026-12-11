"use client";
/**
 * The swappable character. Movement code only talks to `CharacterDriver`, so
 * replacing the procedural stand-in with a Blender GLB is a config change.
 */
import { Suspense } from "react";
import type { CharacterState } from "@/world/runtime";
import { ProceduralCharacter } from "./ProceduralCharacter";
import { GLBCharacter } from "./GLBCharacter";
import { CHARACTER_CONFIG } from "@/config/character";

export interface CharacterDriver {
  state: CharacterState;
  /** Horizontal speed in m/s. */
  speed: number;
  /** Turning speed in rad/s (positive = turning left). */
  yawRate: number;
  /** Total distance walked; drives gait phase. */
  distance: number;
}

export function CharacterModel({ driver }: { driver: CharacterDriver }) {
  if (CHARACTER_CONFIG.glbUrl) {
    return (
      <Suspense fallback={<ProceduralCharacter driver={driver} />}>
        <GLBCharacter url={CHARACTER_CONFIG.glbUrl} driver={driver} />
      </Suspense>
    );
  }
  return <ProceduralCharacter driver={driver} />;
}
