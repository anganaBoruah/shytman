/**
 * Character model configuration.
 *
 * To use a custom rigged GLB (e.g. made in Blender):
 *   1. Put it at /public/models/character.glb
 *   2. Set glbUrl below to "/models/character.glb"
 *   3. Make sure its animation clips are named as in `clips` (or edit the map).
 * The model should face +Z, stand on Y = 0 and be about 1.72 units tall.
 */
import type { CharacterState } from "@/world/runtime";

export const CHARACTER_CONFIG: {
  glbUrl: string | null;
  scale: number;
  clips: Record<CharacterState | "idle" | "walk" | "run", string>;
} = {
  glbUrl: null,
  scale: 1,
  clips: {
    idle: "Idle",
    walk: "Walk",
    run: "Run",
    locomotion: "Idle",
    interact: "Interact",
    sit: "Sit",
    paint: "Paint",
    write: "Write",
    guitar: "Guitar",
    crouch: "Crouch",
  },
};
