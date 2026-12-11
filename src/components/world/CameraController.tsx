"use client";
/**
 * Third-person follow camera: elevated, behind the character, smoothly damped.
 * - Mouse drag / touch drag to orbit, wheel / pinch to zoom.
 * - Raycasts against `world.cameraBlockers` so walls never come between camera and player.
 * - Drifts back behind the player while walking forward if left alone.
 * - In the intro it slowly orbits the village, then glides down to the player.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { input } from "@/input/inputState";
import { player, camera as cam, world } from "@/world/runtime";
import { useGameStore } from "@/store/gameStore";
import { useSettings } from "@/store/settingsStore";
import { clamp, damp, dampAngle, smoothstep, wrapAngle, lerp } from "@/lib/math";

const MIN_PITCH = 0.06;
const MAX_PITCH = 1.15;
const MIN_DIST = 2.4;
const MAX_DIST = 11;
const HEAD_HEIGHT = 1.45;

export interface CameraLimits {
  minDistance?: number;
  maxDistance?: number;
  /** Interiors are small: keep the camera closer. */
  defaultDistance?: number;
}

export function CameraController({ limits }: { limits?: CameraLimits }) {
  const { camera, gl } = useThree();
  const target = useRef(new THREE.Vector3());
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const dir = useMemo(() => new THREE.Vector3(), []);
  const lookAt = useMemo(() => new THREE.Vector3(), []);
  const introPos = useMemo(() => new THREE.Vector3(), []);
  const introLook = useMemo(() => new THREE.Vector3(), []);
  const followPos = useMemo(() => new THREE.Vector3(), []);
  const actualDist = useRef(cam.distance);
  const initialised = useRef(false);

  const minD = limits?.minDistance ?? MIN_DIST;
  const maxD = limits?.maxDistance ?? MAX_DIST;

  useEffect(() => {
    if (limits?.defaultDistance) cam.distance = limits.defaultDistance;
    initialised.current = false;
  }, [limits?.defaultDistance]);

  // Pointer controls on the canvas: drag to orbit, wheel/pinch to zoom.
  useEffect(() => {
    const el = gl.domElement;
    const pointers = new Map<number, { x: number; y: number }>();
    let pinchStart = 0;

    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0 && e.button !== 2) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinchStart = Math.hypot(a.x - b.x, a.y - b.y);
      }
    };
    const onMove = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      prev.x = e.clientX;
      prev.y = e.clientY;
      if (pointers.size === 1) {
        input.lookDX += dx;
        input.lookDY += dy;
      } else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinchStart > 0) input.zoom += (pinchStart - d) * 0.02;
        pinchStart = d;
      }
    };
    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      pinchStart = 0;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      input.zoom += clamp(e.deltaY, -120, 120) * 0.006;
    };
    const onContext = (e: Event) => e.preventDefault();
    el.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("contextmenu", onContext);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("contextmenu", onContext);
    };
  }, [gl]);

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const { phase, openApp } = useGameStore.getState();
    const { cameraSensitivity, invertY } = useSettings.getState();

    // --- manual look ---
    const lookActive = phase === "playing" && !openApp;
    if (lookActive && (input.lookDX !== 0 || input.lookDY !== 0)) {
      const sens = 0.0055 * cameraSensitivity;
      cam.yaw -= input.lookDX * sens;
      cam.pitch = clamp(cam.pitch + input.lookDY * sens * (invertY ? -1 : 1), MIN_PITCH, MAX_PITCH);
      cam.idleTime = 0;
    } else {
      cam.idleTime += dt;
    }
    if (lookActive && input.zoom !== 0) {
      cam.distance = clamp(cam.distance + input.zoom, minD, maxD);
    }
    input.lookDX = 0;
    input.lookDY = 0;
    input.zoom = 0;

    // --- drift back behind the player when walking forward and not steering the camera ---
    if (phase === "playing" && cam.idleTime > 1.6 && player.speed > 0.5 && !player.anchored) {
      const behind = player.yaw + Math.PI;
      const forwardness = Math.cos(wrapAngle(behind - cam.yaw));
      // only when roughly heading away from the camera; avoids spiralling when strafing
      if (forwardness > 0.2) cam.yaw = dampAngle(cam.yaw, behind, 0.9 * forwardness, dt);
    }

    // --- follow target ---
    const tx = player.position.x;
    const ty = player.position.y + HEAD_HEIGHT;
    const tz = player.position.z;
    if (!initialised.current) {
      target.current.set(tx, ty, tz);
      actualDist.current = cam.distance;
      initialised.current = true;
    }
    target.current.x = damp(target.current.x, tx, 14, dt);
    target.current.z = damp(target.current.z, tz, 14, dt);
    target.current.y = damp(target.current.y, ty, 7, dt);

    const cp = Math.cos(cam.pitch);
    dir.set(Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), Math.cos(cam.yaw) * cp).normalize();

    // --- collision: pull in when a wall is between the player and the camera ---
    let allowed = cam.distance;
    if (world.cameraBlockers.length && useGameStore.getState().location === "village") {
      raycaster.set(target.current, dir);
      raycaster.far = cam.distance + 0.3;
      const hits = raycaster.intersectObjects(world.cameraBlockers, true);
      if (hits.length) allowed = Math.max(0.9, hits[0].distance - 0.35);
    }
    // Pull in quickly, ease back out slowly.
    actualDist.current =
      allowed < actualDist.current ? damp(actualDist.current, allowed, 20, dt) : damp(actualDist.current, allowed, 3, dt);

    followPos.copy(target.current).addScaledVector(dir, actualDist.current);
    // keep above the ground
    const ground = world.groundAt(followPos.x, followPos.z) + 0.45;
    if (followPos.y < ground) followPos.y = ground;
    lookAt.copy(target.current);
    lookAt.y -= 0.12;

    // --- intro orbit, blended into the follow camera ---
    const blend = smoothstep(0, 1, cam.introBlend);
    if (blend < 1) {
      const t = state.clock.elapsedTime * 0.045;
      introPos.set(Math.sin(t) * 27, 11.5 + Math.sin(t * 0.7) * 1.2, Math.cos(t) * 27);
      introLook.set(0, 3.2, 0);
      camera.position.lerpVectors(introPos, followPos, blend);
      lookAt.set(lerp(introLook.x, lookAt.x, blend), lerp(introLook.y, lookAt.y, blend), lerp(introLook.z, lookAt.z, blend));
    } else {
      camera.position.copy(followPos);
    }
    camera.lookAt(lookAt);
  });

  return null;
}
