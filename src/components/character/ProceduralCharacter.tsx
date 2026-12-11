"use client";
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { buildRig, JOINT_NAMES } from "./buildRig";
import {
  ALL_STATES,
  newPose,
  writeStatePose,
  POSE_SIZE,
  getHipsOffset,
  strideFor,
  WALK_SPEED,
  RUN_SPEED,
  type PoseContext,
} from "./poses";
import { damp, smoothstep, clamp } from "@/lib/math";
import type { CharacterDriver } from "./CharacterModel";

/** Renders the procedural rig and animates it from the driver each frame. */
export function ProceduralCharacter({ driver }: { driver: CharacterDriver }) {
  const rig = useMemo(() => buildRig(), []);
  useEffect(() => () => rig.dispose(), [rig]);

  const anim = useRef({
    weights: Object.fromEntries(ALL_STATES.map((s) => [s, s === "locomotion" ? 1 : 0])) as Record<string, number>,
    buffers: Object.fromEntries(ALL_STATES.map((s) => [s, newPose()])) as Record<string, Float32Array>,
    tmp: newPose(),
    out: newPose(),
    phase: 0,
    lastDistance: 0,
    runBlend: 0,
    hairSwing: 0,
    hairSwingVel: 0,
    hairSide: 0,
    hairSideVel: 0,
    blinkTimer: 2,
    blink: 0,
    lastSpeed: 0,
  });

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const a = anim.current;
    const t = state.clock.elapsedTime;

    // Gait phase advances with distance travelled, so feet don't slide.
    const runTarget = smoothstep(WALK_SPEED + 0.3, RUN_SPEED - 0.4, driver.speed);
    a.runBlend = damp(a.runBlend, runTarget, 6, dt);
    const dDist = Math.max(0, driver.distance - a.lastDistance);
    a.lastDistance = driver.distance;
    a.phase = (a.phase + (dDist / strideFor(a.runBlend)) * Math.PI * 2) % (Math.PI * 2000);

    const ctx: PoseContext = {
      time: t,
      speed: driver.speed,
      runBlend: a.runBlend,
      phase: a.phase,
      yawRate: driver.yawRate,
    };

    // Cross-fade state weights.
    let total = 0;
    for (const s of ALL_STATES) {
      const target = driver.state === s ? 1 : 0;
      a.weights[s] = damp(a.weights[s], target, 7, dt);
      if (a.weights[s] < 0.002) a.weights[s] = 0;
      total += a.weights[s];
    }
    a.out.fill(0);
    for (const s of ALL_STATES) {
      const w = a.weights[s] / (total || 1);
      if (w === 0) continue;
      const buf = a.buffers[s];
      writeStatePose(s, buf, ctx, a.tmp);
      for (let i = 0; i < POSE_SIZE; i++) a.out[i] += buf[i] * w;
    }

    // Apply to joints.
    for (let i = 0; i < JOINT_NAMES.length; i++) {
      const j = rig.joints[JOINT_NAMES[i]];
      j.rotation.set(a.out[i * 3], a.out[i * 3 + 1], a.out[i * 3 + 2]);
    }
    const [hx, hy, hz] = getHipsOffset(a.out);
    const rest = rig.rest.hips;
    rig.joints.hips.position.set(rest.x + hx, rest.y + hy, rest.z + hz);

    // Hair: a damped spring that trails behind motion and turns.
    const accel = (driver.speed - a.lastSpeed) / Math.max(dt, 1e-4);
    a.lastSpeed = driver.speed;
    const swingTarget = clamp(driver.speed * 0.07 + accel * 0.015, -0.15, 0.5) + Math.sin(a.phase * 2) * 0.03 * smoothstep(0.5, 3, driver.speed);
    a.hairSwingVel += ((swingTarget - a.hairSwing) * 60 - a.hairSwingVel * 9) * dt;
    a.hairSwing += a.hairSwingVel * dt;
    const sideTarget = clamp(driver.yawRate * 0.06, -0.25, 0.25) + Math.sin(t * 0.9) * 0.015;
    a.hairSideVel += ((sideTarget - a.hairSide) * 50 - a.hairSideVel * 8) * dt;
    a.hairSide += a.hairSideVel * dt;
    // Counter the head pitch so the hair keeps hanging down.
    const headPitch = a.out[3 * 4] + a.out[3 * 3] + a.out[3 * 2] + a.out[3 * 1];
    rig.hairSwing.back.set(a.hairSwing - headPitch * 0.85, a.hairSide);
    rig.hairSwing.front.set(a.hairSwing * 0.5 - headPitch * 0.7, a.hairSide * 0.6);

    // Top hem breathes very slightly with movement.
    rig.topMesh.scale.x = 1 + Math.sin(a.phase * 2) * 0.006 * smoothstep(0.5, 3, driver.speed);

    // Blinking.
    a.blinkTimer -= dt;
    if (a.blinkTimer <= 0) {
      a.blink = 1;
      a.blinkTimer = 2 + Math.random() * 4;
    }
    a.blink = Math.max(0, a.blink - dt * 7);
    rig.setBlink(Math.sin(a.blink * Math.PI));

    // Activity props.
    rig.props.brush.visible = a.weights.paint > 0.5;
    rig.props.pen.visible = a.weights.write > 0.5;
    rig.props.guitar.visible = a.weights.guitar > 0.5;
  });

  return <primitive object={rig.root} />;
}
