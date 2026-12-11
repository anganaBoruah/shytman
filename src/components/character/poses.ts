/**
 * Procedural animation for the character rig. Each state writes joint
 * rotations into a pose buffer; buffers are cross-faded by state weights so
 * transitions are smooth (idle ↔ walk ↔ run ↔ sit ↔ paint ...).
 */
import { JOINT_NAMES, type JointName } from "./buildRig";
import { smoothstep, clamp, lerp } from "@/lib/math";
import type { CharacterState } from "@/world/runtime";

export const J: Record<JointName, number> = Object.fromEntries(JOINT_NAMES.map((n, i) => [n, i])) as Record<JointName, number>;
/** Per joint: rx, ry, rz. Then hips offset x, y, z. */
export const POSE_SIZE = JOINT_NAMES.length * 3 + 3;
const HIPS_OFF = JOINT_NAMES.length * 3;

export type Pose = Float32Array;
export const newPose = () => new Float32Array(POSE_SIZE);

function set(p: Pose, j: JointName, x: number, y = 0, z = 0) {
  const i = J[j] * 3;
  p[i] = x;
  p[i + 1] = y;
  p[i + 2] = z;
}
function add(p: Pose, j: JointName, x: number, y = 0, z = 0) {
  const i = J[j] * 3;
  p[i] += x;
  p[i + 1] += y;
  p[i + 2] += z;
}
function hipsOffset(p: Pose, x: number, y: number, z: number) {
  p[HIPS_OFF] = x;
  p[HIPS_OFF + 1] = y;
  p[HIPS_OFF + 2] = z;
}
export function getHipsOffset(p: Pose) {
  return [p[HIPS_OFF], p[HIPS_OFF + 1], p[HIPS_OFF + 2]] as const;
}

export interface PoseContext {
  time: number;
  speed: number;
  /** 0 = walk, 1 = run */
  runBlend: number;
  /** Gait phase in radians. */
  phase: number;
  yawRate: number;
}

export const WALK_SPEED = 2.2;
export const RUN_SPEED = 4.8;
export const strideFor = (runBlend: number) => lerp(1.55, 3.0, runBlend);

/** Relaxed standing pose with breathing and gentle weight shifts. */
function idle(p: Pose, c: PoseContext) {
  p.fill(0);
  const t = c.time;
  const breath = Math.sin(t * 1.7);
  const shift = Math.sin(t * 0.42) * 0.5 + Math.sin(t * 0.17) * 0.5;
  hipsOffset(p, shift * 0.018, -0.004 + breath * 0.002, 0);
  set(p, "hips", 0, shift * 0.05, shift * 0.035);
  set(p, "spine", 0.015 + breath * 0.01, -shift * 0.03, -shift * 0.03);
  set(p, "chest", breath * 0.012, 0, -shift * 0.01);
  set(p, "neck", 0.02, 0, 0);
  // occasional look around
  const look = Math.sin(t * 0.23) * Math.sin(t * 0.11);
  set(p, "head", 0.03 + Math.sin(t * 0.31) * 0.02, look * 0.35, shift * 0.025);
  // arms hang softly clear of the jacket, elbows a little bent, palms toward the thighs
  set(p, "upperArmL", 0.04, 0.0, 0.12 + breath * 0.01);
  set(p, "upperArmR", 0.06, 0.0, -0.12 - breath * 0.01);
  set(p, "forearmL", -0.22, -0.3, 0);
  set(p, "forearmR", -0.26, 0.3, 0);
  set(p, "handL", 0.04, 0, -0.12);
  set(p, "handR", 0.04, 0, 0.12);
  // weight shifting onto one leg
  set(p, "thighL", -0.02, 0, -shift * 0.035);
  set(p, "thighR", 0.01, 0, -shift * 0.035);
  set(p, "shinL", 0.04 + Math.max(0, -shift) * 0.06, 0, 0);
  set(p, "shinR", 0.02 + Math.max(0, shift) * 0.06, 0, 0);
  set(p, "footL", -0.02, 0, shift * 0.03);
  set(p, "footR", -0.02, 0, shift * 0.03);
}

/** Walk ↔ run gait, driven by distance travelled (no foot sliding). */
function gait(p: Pose, c: PoseContext) {
  p.fill(0);
  const ph = c.phase;
  const r = c.runBlend;
  const s = Math.sin(ph);
  const co = Math.cos(ph);
  const A = lerp(0.46, 0.78, r);
  const kneeAmp = lerp(0.75, 1.45, r);

  // legs
  const thighL = -s * A;
  const thighR = s * A;
  const kneeL = lerp(0.06, 0.25, r) + kneeAmp * Math.pow(Math.max(0, co), 1.4);
  const kneeR = lerp(0.06, 0.25, r) + kneeAmp * Math.pow(Math.max(0, -co), 1.4);
  set(p, "thighL", thighL - lerp(0.02, 0.15, r), 0, 0.02);
  set(p, "thighR", thighR - lerp(0.02, 0.15, r), 0, -0.02);
  set(p, "shinL", kneeL);
  set(p, "shinR", kneeR);
  set(p, "footL", -(thighL + kneeL) * 0.7 + Math.max(0, s) * 0.15);
  set(p, "footR", -(thighR + kneeR) * 0.7 + Math.max(0, -s) * 0.15);

  // body
  const bob = lerp(0.032, 0.06, r);
  hipsOffset(p, 0, -bob * (1 - Math.cos(2 * ph)) * 0.5 - lerp(0.01, 0.05, r), 0);
  set(p, "hips", 0, -0.1 * s * lerp(1, 0.7, r), 0.035 * co);
  const lean = lerp(0.05, 0.2, r) + clamp(c.speed / RUN_SPEED, 0, 1) * 0.02;
  set(p, "spine", lean, 0.06 * s, -0.02 * co);
  set(p, "chest", 0.02, 0.1 * s, 0);
  set(p, "neck", -lean * 0.4, 0, 0);
  set(p, "head", -lean * 0.3, -0.06 * s, 0);

  // arms swing opposite to legs; elbows bend more when running
  const armA = lerp(0.34, 0.62, r);
  set(p, "upperArmL", s * armA, 0, lerp(0.08, 0.14, r));
  set(p, "upperArmR", -s * armA, 0, -lerp(0.08, 0.14, r));
  set(p, "forearmL", -lerp(0.26, 1.25, r) - Math.max(0, -s) * 0.25, lerp(-0.3, -0.6, r), 0);
  set(p, "forearmR", -lerp(0.26, 1.25, r) - Math.max(0, s) * 0.25, lerp(0.3, 0.6, r), 0);
  set(p, "handL", 0.06, 0, -0.14);
  set(p, "handR", 0.06, 0, 0.14);

  // lean into turns
  const turn = clamp(-c.yawRate * 0.05 * lerp(0.6, 1.3, r), -0.18, 0.18);
  add(p, "hips", 0, 0, turn);
  add(p, "spine", 0, 0, turn * 0.4);
}

function locomotion(p: Pose, c: PoseContext, tmp: Pose) {
  const moveW = smoothstep(0.08, 0.9, c.speed);
  if (moveW <= 0.001) return idle(p, c);
  gait(p, c);
  if (moveW >= 0.999) return;
  idle(tmp, c);
  for (let i = 0; i < POSE_SIZE; i++) p[i] = lerp(tmp[i], p[i], moveW);
}

function interact(p: Pose, c: PoseContext) {
  idle(p, c);
  const t = c.time;
  set(p, "spine", 0.18, 0, 0);
  set(p, "upperArmR", -1.05, 0.15, -0.12);
  set(p, "forearmR", -0.45 + Math.sin(t * 3) * 0.04, 0, 0);
  set(p, "handR", -0.1, 0, 0);
  set(p, "head", 0.22, 0, 0);
}

function seatedBase(p: Pose, c: PoseContext) {
  p.fill(0);
  const breath = Math.sin(c.time * 1.5);
  hipsOffset(p, 0, -0.4, -0.08);
  set(p, "thighL", -1.5, 0, 0.06);
  set(p, "thighR", -1.5, 0, -0.06);
  set(p, "shinL", 1.42, 0, 0);
  set(p, "shinR", 1.5, 0, 0);
  set(p, "footL", 0.05, 0, 0);
  set(p, "footR", 0.0, 0, 0);
  set(p, "spine", -0.04 + breath * 0.01, 0, 0);
  set(p, "chest", breath * 0.01, 0, 0);
  set(p, "head", 0.05, Math.sin(c.time * 0.2) * 0.25, 0);
}

function sit(p: Pose, c: PoseContext) {
  seatedBase(p, c);
  // hands resting palm-down on her thighs: upper arms nearly vertical, forearms
  // forward and turned in, wrists eased back so the hands lie along the thigh
  set(p, "upperArmL", -0.1, -0.32, 0.08);
  set(p, "upperArmR", -0.1, 0.32, -0.08);
  set(p, "forearmL", -0.86, -1.35, 0);
  set(p, "forearmR", -0.86, 1.35, 0);
  set(p, "handL", 0, 0, 0.5);
  set(p, "handR", 0, 0, -0.5);
}

function write(p: Pose, c: PoseContext) {
  seatedBase(p, c);
  const t = c.time;
  set(p, "spine", 0.26, 0, 0);
  set(p, "chest", 0.08, 0, 0);
  set(p, "head", 0.4, 0.05, 0);
  set(p, "upperArmL", -0.62, 0, 0.3);
  set(p, "forearmL", -1.25, 0.6, 0);
  set(p, "upperArmR", -0.55 + Math.sin(t * 6.5) * 0.02, 0, -0.2);
  set(p, "forearmR", -1.35, -0.45 + Math.sin(t * 2.1) * 0.12, Math.sin(t * 9) * 0.04);
  set(p, "handR", 0.3, 0, 0);
}

function guitar(p: Pose, c: PoseContext) {
  seatedBase(p, c);
  const t = c.time;
  const strum = Math.sin(t * 7.5);
  set(p, "spine", 0.1, -0.05, 0);
  set(p, "head", 0.28 + Math.sin(t * 1.7) * 0.03, -0.25, 0.06 + Math.sin(t * 1.7) * 0.03);
  // left hand on the neck, right hand strumming
  set(p, "upperArmL", -0.85, 0.2, 0.75);
  set(p, "forearmL", -1.1, 0.5, 0);
  set(p, "handL", 0, 0, Math.sin(t * 1.3) * 0.08);
  set(p, "upperArmR", -0.3, 0, -0.35);
  set(p, "forearmR", -1.3 + strum * 0.18, -0.3, 0);
  set(p, "handR", strum * 0.25, 0, 0);
  // tapping foot
  set(p, "footR", -Math.max(0, Math.sin(t * 3.75)) * 0.25, 0, 0);
}

function paint(p: Pose, c: PoseContext) {
  idle(p, c);
  const t = c.time;
  set(p, "spine", 0.06, -0.15, 0);
  set(p, "head", 0.05 + Math.sin(t * 0.7) * 0.05, -0.12 + Math.sin(t * 0.5) * 0.1, 0.06);
  // brush hand making small strokes on the canvas
  set(p, "upperArmR", -1.25 + Math.sin(t * 2.2) * 0.12, 0.1, -0.25 + Math.cos(t * 2.2) * 0.1);
  set(p, "forearmR", -0.55 + Math.sin(t * 4.4) * 0.12, 0, 0);
  set(p, "handR", -0.25, 0, 0);
  // palette hand at the waist
  set(p, "upperArmL", -0.25, 0, 0.32);
  set(p, "forearmL", -1.45, 0.4, 0);
  set(p, "handL", 0, 0, 0.3);
}

function crouch(p: Pose, c: PoseContext) {
  p.fill(0);
  const t = c.time;
  hipsOffset(p, 0, -0.5, -0.1);
  set(p, "thighL", -1.85, 0, 0.18);
  set(p, "thighR", -1.55, 0, -0.18);
  set(p, "shinL", 2.15, 0, 0);
  set(p, "shinR", 2.3, 0, 0);
  set(p, "footL", -0.3, 0, 0);
  set(p, "footR", -0.6, 0, 0);
  set(p, "spine", 0.45, 0, 0);
  set(p, "chest", 0.15, 0, 0);
  set(p, "head", 0.1 + Math.sin(t * 1.1) * 0.05, Math.sin(t * 0.6) * 0.1, 0.1);
  // reaching gently towards a little frog
  set(p, "upperArmR", -1.0, 0, -0.1);
  set(p, "forearmR", -0.35 + Math.sin(t * 2.3) * 0.05, 0, 0);
  set(p, "upperArmL", -0.35, 0, 0.25);
  set(p, "forearmL", -1.1, 0.2, 0);
}

export function writeStatePose(state: CharacterState, p: Pose, c: PoseContext, tmp: Pose) {
  switch (state) {
    case "locomotion":
      return locomotion(p, c, tmp);
    case "interact":
      return interact(p, c);
    case "sit":
      return sit(p, c);
    case "write":
      return write(p, c);
    case "guitar":
      return guitar(p, c);
    case "paint":
      return paint(p, c);
    case "crouch":
      return crouch(p, c);
  }
}

export const ALL_STATES: CharacterState[] = ["locomotion", "interact", "sit", "write", "guitar", "paint", "crouch"];
