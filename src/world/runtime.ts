/**
 * Mutable per-frame state shared between the player, camera, frogs and audio.
 * Deliberately not React state: it changes every frame and nothing re-renders.
 */
import * as THREE from "three";
import { PLAYER_SPAWN } from "./layout";
import type { CollisionWorld } from "./collision";

export type CharacterState =
  | "locomotion"
  | "interact"
  | "sit"
  | "paint"
  | "write"
  | "guitar"
  | "crouch";

export const player = {
  position: new THREE.Vector3(PLAYER_SPAWN.x, 0, PLAYER_SPAWN.z),
  velocity: new THREE.Vector3(),
  yaw: PLAYER_SPAWN.yaw,
  yawRate: 0,
  speed: 0,
  /** Current animation state; locomotion covers idle/walk/run via speed. */
  state: "locomotion" as CharacterState,
  /** When set, the player is posed at a spot (bench, easel) and can't walk. */
  anchored: false,
  /** Accumulated distance, drives footstep timing and gait phase. */
  distance: 0,
  /** Seconds left in a timed action pose (crouch to greet a frog, reach...). */
  actionTimer: 0,
};

export const camera = {
  yaw: 0,
  pitch: 0.36,
  distance: 6.2,
  /** Seconds since the user last moved the camera manually. */
  idleTime: 10,
  /** Intro→play blend (0 = orbiting intro shot, 1 = follow camera). */
  introBlend: 0,
};

export const world = {
  /** Active collision set: the village, or the current interior. */
  collision: { colliders: [] } as CollisionWorld,
  /** Ground height function for the active location. */
  groundAt: (x: number, z: number) => {
    void x;
    void z;
    return 0;
  },
  /** Meshes the follow camera must not pass through. */
  cameraBlockers: [] as THREE.Object3D[],
  /** 0..1 day phase: 0.25 morning, 0.5 noon, 0.75 dusk, 0/1 midnight. */
  timeOfDay: 0.58,
  /** 0..1, how dark it is (drives lamps, fireflies). */
  nightAmount: 0,
  /** 0..1 rain intensity. */
  rain: 0,
};

export function setCameraBehindPlayer() {
  camera.yaw = player.yaw + Math.PI;
}

/** The birthday cake's candle (shared by the 3D cake and the birthday overlay). */
export const celebration = {
  candleLit: true,
  /** Set by the overlay; the cake consumes it to burst petals in 3D. */
  burst: false,
  /** Clock time (s) when the candle should quietly relight, so the moment can be revisited. */
  relightAt: 0,
};

export function blowOutCandle() {
  if (!celebration.candleLit) return;
  celebration.candleLit = false;
  celebration.burst = true;
  celebration.relightAt = 0;
}
