"use client";
/**
 * Player movement: camera-relative input → velocity with acceleration and
 * deceleration → collision → ground snapping → smooth turning. Also polls for
 * the nearest interactable. Writes only to the mutable `player` object.
 */
import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { readMove } from "@/input/inputState";
import { player, camera, world } from "@/world/runtime";
import { resolveCollisions } from "@/world/collision";
import { findNearest } from "@/interaction/registry";
import { useGameStore } from "@/store/gameStore";
import { damp, dampAngle, wrapAngle, clamp } from "@/lib/math";
import { WALK_SPEED, RUN_SPEED } from "./poses";
import { CharacterModel } from "./CharacterModel";
import type { CharacterState } from "@/world/runtime";

export const PLAYER_RADIUS = 0.32;

/** Called when the player walks away from an anchored pose (bench, easel...). */
export const anchorHooks: { onRelease: (() => void) | null } = { onRelease: null };

/**
 * Play a short pose (crouch, interact) in place, facing a point, then return to walking.
 * Moving cancels it early.
 */
export function playAction(state: CharacterState, seconds: number, face?: { x: number; z: number }) {
  if (player.anchored && player.actionTimer <= 0) return; // sitting / painting: don't interrupt
  player.anchored = true;
  player.state = state;
  player.actionTimer = seconds;
  player.velocity.set(0, 0, 0);
  if (face) player.yaw = Math.atan2(face.x - player.position.x, face.z - player.position.z);
}

/** Anchor the player into a held pose at a spot (bench, easel, desk). */
export function anchorPlayer(state: CharacterState, x: number, z: number, yaw: number, onRelease?: () => void) {
  player.anchored = true;
  player.actionTimer = 0;
  player.state = state;
  player.position.x = x;
  player.position.z = z;
  player.yaw = yaw;
  player.velocity.set(0, 0, 0);
  anchorHooks.onRelease = onRelease ?? null;
}

export function releaseAnchor() {
  if (!player.anchored) return;
  player.anchored = false;
  player.actionTimer = 0;
  player.state = "locomotion";
  const cb = anchorHooks.onRelease;
  anchorHooks.onRelease = null;
  cb?.();
}

export function CharacterController() {
  const group = useRef<THREE.Group>(null);
  const pollTimer = useRef(0);
  const tmp = useRef({ x: 0, z: 0 });

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const g = group.current;
    if (!g) return;
    const { phase, openApp, transitioning, location } = useGameStore.getState();
    const canMove = phase === "playing" && !openApp && !transitioning;

    const move = canMove ? readMove() : { x: 0, y: 0, run: false };
    const hasInput = Math.hypot(move.x, move.y) > 0.05;

    if (player.anchored) {
      if (hasInput && canMove) releaseAnchor();
      else if (player.actionTimer > 0) {
        player.actionTimer -= dt;
        if (player.actionTimer <= 0) releaseAnchor();
      }
    }

    // Desired velocity, relative to where the camera looks.
    let tvx = 0;
    let tvz = 0;
    if (!player.anchored && hasInput) {
      const fx = -Math.sin(camera.yaw);
      const fz = -Math.cos(camera.yaw);
      const rx = Math.cos(camera.yaw);
      const rz = -Math.sin(camera.yaw);
      const dx = fx * move.y + rx * move.x;
      const dz = fz * move.y + rz * move.x;
      const mag = clamp(Math.hypot(move.x, move.y), 0, 1);
      const speed = (move.run ? RUN_SPEED : WALK_SPEED) * (move.run ? 1 : Math.max(0.35, mag));
      const len = Math.hypot(dx, dz) || 1;
      tvx = (dx / len) * speed;
      tvz = (dz / len) * speed;
    }

    // Acceleration / deceleration.
    const accel = hasInput ? 9 : 11;
    player.velocity.x = damp(player.velocity.x, tvx, accel, dt);
    player.velocity.z = damp(player.velocity.z, tvz, accel, dt);
    const speed = Math.hypot(player.velocity.x, player.velocity.z);
    if (speed < 0.01) player.velocity.set(0, 0, 0);

    // Turn toward the direction of travel; turning slows sharp reversals naturally.
    const prevYaw = player.yaw;
    if (speed > 0.15 && !player.anchored) {
      const targetYaw = Math.atan2(player.velocity.x, player.velocity.z);
      player.yaw = dampAngle(player.yaw, targetYaw, 10, dt);
    }
    player.yawRate = damp(player.yawRate, wrapAngle(player.yaw - prevYaw) / Math.max(dt, 1e-4), 10, dt);

    // Move, then resolve collisions.
    if (!player.anchored) {
      const p = tmp.current;
      p.x = player.position.x + player.velocity.x * dt;
      p.z = player.position.z + player.velocity.z * dt;
      resolveCollisions(p, PLAYER_RADIUS, world.collision);
      const moved = Math.hypot(p.x - player.position.x, p.z - player.position.z);
      // If a wall stopped us, bleed off the velocity so we don't "push" forever.
      if (dt > 0 && speed > 0) {
        const actual = moved / dt;
        if (actual < speed * 0.98) {
          const k = actual / speed;
          player.velocity.x *= 0.5 + 0.5 * k;
          player.velocity.z *= 0.5 + 0.5 * k;
        }
      }
      player.position.x = p.x;
      player.position.z = p.z;
      player.distance += moved;
      player.speed = dt > 0 ? damp(player.speed, moved / dt, 14, dt) : 0;
    } else {
      player.speed = damp(player.speed, 0, 14, dt);
    }

    // Stick to the ground (gently, so small bumps feel soft).
    const ground = world.groundAt(player.position.x, player.position.z);
    player.position.y = Math.abs(player.position.y - ground) > 1.5 ? ground : damp(player.position.y, ground, 25, dt);

    g.position.copy(player.position);
    g.rotation.y = player.yaw;

    // Interaction prompt polling (10x/sec is plenty).
    pollTimer.current -= dt;
    if (pollTimer.current <= 0) {
      pollTimer.current = 0.1;
      const store = useGameStore.getState();
      if (phase === "playing") {
        const nearest = player.anchored ? null : findNearest(player.position.x, player.position.z, location);
        store.setNearby(nearest ? { id: nearest.id, label: nearest.label } : null);
      } else if (store.nearby) {
        store.setNearby(null);
      }
    }
  });

  return (
    <group ref={group} position={[player.position.x, player.position.y, player.position.z]}>
      <CharacterModel driver={player} />
    </group>
  );
}
