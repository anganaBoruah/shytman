"use client";
/**
 * The village frogs: each has a look, a home and a behaviour (lily pad sitter,
 * mushroom sleeper, wanderer, follower...). Click to make one jump and croak;
 * walk up and press E to crouch and say hello. Plus Ghonokanti, the companion frog.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { buildFrog, type FrogLook } from "./frogModel";
import { player, world } from "@/world/runtime";
import { heightAt } from "@/world/terrain";
import { HOUSE_BY_ID, MAILBOX, CAKE_TABLE, POND, OPEN_FIELD, STREAM, BENCHES } from "@/world/layout";
import { LILY_PADS } from "@/components/world/Water";
import { MUSHROOM_SPOTS } from "@/components/world/Props";
import { resolveCollisions } from "@/world/collision";
import { useInteractable, triggerById } from "@/interaction/registry";
import { playAction } from "@/components/character/CharacterController";
import { playCroak } from "@/lib/audio";
import { spawnSparkle } from "@/components/world/Sparkles";
import { useGameStore, type Location } from "@/store/gameStore";
import { COMPANION_NAME, FROG_GREETINGS } from "@/config/world";
import { damp, dampAngle, lerp, mulberry32 } from "@/lib/math";

export type FrogBehaviour = "sit" | "lilypad" | "sleep" | "wander" | "follower";

export interface FrogDef {
  id: string;
  x: number;
  z: number;
  /** Fixed perch height (lily pad, mushroom); otherwise the ground. */
  perchY?: number;
  rotation: number;
  behaviour: FrogBehaviour;
  look: FrogLook;
  label?: string;
  greeting?: string;
  scale?: number;
}

const LOOKS = {
  green: { body: "#8cc27a", belly: "#e8f2c8", cheeks: "#f7a3b5", accessory: "none" },
  mint: { body: "#9fd4b4", belly: "#eef7e6", spots: "#7ab894", accessory: "none" },
  peach: { body: "#f2b49a", belly: "#fde9dc", spots: "#e89a80", accessory: "bow", accent: "#c3b3dc" },
  lavender: { body: "#b9a8d8", belly: "#f1ebf8", accessory: "none" },
  sage: { body: "#a4b987", belly: "#eef0d8", spots: "#869e68", accessory: "leaf" },
  sky: { body: "#9cc8de", belly: "#eef6fb", accessory: "none" },
} satisfies Record<string, FrogLook>;

function frogDefs(): FrogDef[] {
  const art = HOUSE_BY_ID.art;
  const journal = HOUSE_BY_ID.journal;
  const memory = HOUSE_BY_ID.memory;
  const music = HOUSE_BY_ID.music;
  const side = (h: typeof art, along: number, out: number) => {
    const fx = Math.sin(h.rotation);
    const fz = Math.cos(h.rotation);
    const rx = Math.cos(h.rotation);
    const rz = -Math.sin(h.rotation);
    return { x: h.doorstep.x + rx * along + fx * out, z: h.doorstep.z + rz * along + fz * out, rot: h.rotation };
  };
  const pad = LILY_PADS[3];
  const pad2 = LILY_PADS[7];
  const mush = MUSHROOM_SPOTS[0];
  const pondBench = BENCHES.find((b) => b.id === "pond-bench")!;
  const a = side(art, 2.4, 0.2);
  const j = side(journal, -1.6, 0.4);
  const m = side(memory, 1.9, -0.2);
  const mu = side(music, -2.2, 0.6);
  const s8 = STREAM[14];
  return [
    { id: "frog-lily", x: pad.x, z: pad.z, perchY: POND.waterLevel + 0.035, rotation: 1.2, behaviour: "lilypad", look: LOOKS.green, greeting: "this frog has the best seat on the pond." },
    { id: "frog-lily2", x: pad2.x, z: pad2.z, perchY: POND.waterLevel + 0.035, rotation: -2, behaviour: "lilypad", look: LOOKS.sky, scale: 0.85 },
    { id: "frog-flower", x: a.x, z: a.z, rotation: a.rot, behaviour: "sit", look: { ...LOOKS.green, accessory: "flower", accent: "#f4b6c2" }, greeting: "she's wearing her favourite flower today ✿" },
    { id: "frog-sleepy", x: mush.x, z: mush.z, perchY: heightAt(mush.x, mush.z) + 0.36 * mush.s, rotation: 0.5, behaviour: "sleep", look: LOOKS.lavender, label: "peek at the sleepy frog", greeting: "shh… they're dreaming about dragonflies." },
    { id: "frog-mailbox", x: MAILBOX.x + 0.55, z: MAILBOX.z + 0.55, rotation: MAILBOX.rotation, behaviour: "sit", look: LOOKS.mint, greeting: "the mailbox frog is waiting for letters too." },
    { id: "frog-party", x: CAKE_TABLE.x + 1.0, z: CAKE_TABLE.z + 0.7, rotation: 0.6, behaviour: "sit", look: { ...LOOKS.peach, accessory: "birthdayHat", accent: "#e8848f" }, label: "say hello to the party frog", greeting: "🎂 happy birthday! *ribbit*" },
    { id: "frog-journal", x: j.x, z: j.z, rotation: j.rot, behaviour: "sit", look: LOOKS.sage, greeting: "this frog keeps all your secrets." },
    { id: "frog-memory", x: m.x, z: m.z, rotation: m.rot, behaviour: "wander", look: LOOKS.peach },
    { id: "frog-music", x: mu.x, z: mu.z, rotation: mu.rot, behaviour: "sit", look: { ...LOOKS.sky, accessory: "bow", accent: "#f6d77d" }, greeting: "they've been humming along all day." },
    { id: "frog-field", x: OPEN_FIELD.x - 2, z: OPEN_FIELD.z + 1, rotation: 0, behaviour: "wander", look: LOOKS.green },
    { id: "frog-field2", x: OPEN_FIELD.x + 3, z: OPEN_FIELD.z - 2, rotation: 2, behaviour: "wander", look: LOOKS.mint, scale: 0.9 },
    { id: "frog-stream", x: s8.x + 0.4, z: s8.z + 2.3, rotation: 3.3, behaviour: "sit", look: { ...LOOKS.sage, accessory: "none" } },
    { id: "frog-follower", x: pondBench.x + 1.2, z: pondBench.z - 0.6, rotation: 0, behaviour: "follower", look: LOOKS.green, greeting: "this one would like to come along for a bit." },
  ];
}

interface Motion {
  x: number;
  z: number;
  y: number;
  yaw: number;
  hop: { fx: number; fz: number; tx: number; tz: number; t: number; dur: number; h: number } | null;
  next: number;
  croak: number;
  croakT: number;
  blink: number;
  awake: number;
  happy: number;
}

function newMotion(x: number, z: number, y: number, yaw: number, seed: number): Motion {
  const r = mulberry32(seed);
  return { x, z, y, yaw, hop: null, next: 1 + r() * 4, croak: 4 + r() * 10, croakT: 0, blink: r() * 4, awake: 0, happy: 0 };
}

const tmp = { x: 0, z: 0 };

/** Shared animation for any frog rig (breathing, blinking, hopping, croaking). */
function animateFrog(rig: ReturnType<typeof buildFrog>, m: Motion, t: number, dt: number, asleep: boolean) {
  // hop arc + squash and stretch
  let lift = 0;
  let stretch = 1;
  if (m.hop) {
    m.hop.t += dt / m.hop.dur;
    const k = Math.min(1, m.hop.t);
    m.x = lerp(m.hop.fx, m.hop.tx, k);
    m.z = lerp(m.hop.fz, m.hop.tz, k);
    lift = Math.sin(Math.PI * k) * m.hop.h;
    stretch = 1 + Math.sin(Math.PI * k) * 0.25;
    rig.backLegs.forEach((l) => (l.rotation.x = -Math.sin(Math.PI * k) * 1.1));
    rig.frontLegs.forEach((l) => (l.rotation.x = Math.sin(Math.PI * k) * 0.6));
    if (k >= 1) m.hop = null;
  } else {
    rig.backLegs.forEach((l) => (l.rotation.x = damp(l.rotation.x, 0, 12, dt)));
    rig.frontLegs.forEach((l) => (l.rotation.x = damp(l.rotation.x, 0, 12, dt)));
  }
  const breath = 1 + Math.sin(t * (asleep ? 1.4 : 2.4) + m.blink) * (asleep ? 0.05 : 0.03);
  rig.body.scale.set(1 / Math.sqrt(stretch), stretch * breath, 1 / Math.sqrt(stretch));
  rig.body.position.y = lift;

  // croak: throat balloons
  if (m.croakT > 0) {
    m.croakT -= dt;
    const k = 1 - m.croakT / 0.6;
    const puff = 1 + Math.sin(Math.min(1, k) * Math.PI * 2) ** 2 * 0.9;
    rig.throat.scale.set(0.06 * puff, 0.045 * puff, 0.04 * puff);
  } else {
    rig.throat.scale.set(0.06, 0.045, 0.04);
  }

  // blink (or stay closed while asleep)
  m.blink -= dt;
  if (m.blink < 0) m.blink = 2.5 + Math.random() * 4;
  const closed = asleep || m.blink < 0.12;
  rig.lids.forEach((l) => (l.visible = closed));
}

function startHop(m: Motion, tx: number, tz: number, h = 0.16, dur = 0.38) {
  m.hop = { fx: m.x, fz: m.z, tx, tz, t: 0, dur, h };
  m.yaw = Math.atan2(tx - m.x, tz - m.z);
}

function croak(m: Motion, x: number, z: number) {
  m.croakT = 0.6;
  const d = Math.hypot(x - player.position.x, z - player.position.z);
  if (d < 14) playCroak(0.9 + Math.random() * 0.3, Math.max(0.15, 1 - d / 14));
}

function Frog({ def }: { def: FrogDef }) {
  const rig = useMemo(() => {
    const r = buildFrog(def.look);
    r.root.scale.setScalar(def.scale ?? 1);
    return r;
  }, [def.look, def.scale]);
  useEffect(() => () => rig.dispose(), [rig]);
  const ground = (x: number, z: number) => def.perchY ?? heightAt(x, z);
  const motion = useRef<Motion>(newMotion(def.x, def.z, ground(def.x, def.z), def.rotation, def.id.length * 31));
  const label = def.label ?? "say hello to the frog";

  const greet = () => {
    const m = motion.current;
    const d = Math.hypot(m.x - player.position.x, m.z - player.position.z);
    m.happy = 2.5;
    if (def.behaviour === "sleep") m.awake = 6;
    if (!m.hop) startHop(m, m.x, m.z, 0.28, 0.45);
    croak(m, m.x, m.z);
    spawnSparkle("heart", m.x, m.y + 0.45, m.z, 3, 0.3);
    if (d < 2.6) {
      playAction("crouch", 2.4, { x: m.x, z: m.z });
      const msg = def.greeting ?? FROG_GREETINGS[Math.floor(Math.random() * FROG_GREETINGS.length)];
      useGameStore.getState().showToast(msg, "whisper", 3200);
    }
  };

  useInteractable({
    id: def.id,
    label,
    x: def.x,
    z: def.z,
    radius: 1.9,
    location: "village",
    action: greet,
    getPos: () => ({ x: motion.current.x, z: motion.current.z }),
  });

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = state.clock.elapsedTime;
    const m = motion.current;
    const distP = Math.hypot(player.position.x - m.x, player.position.z - m.z);
    // skip far-away frogs' logic (they're too small to see anyway)
    if (distP > 45) return;
    const asleep = def.behaviour === "sleep" && m.awake <= 0;
    m.awake = Math.max(0, m.awake - dt);
    m.happy = Math.max(0, m.happy - dt);

    if (!m.hop) {
      m.next -= dt;
      if (m.next <= 0) {
        m.next = 2.5 + Math.random() * 5;
        if (def.behaviour === "wander") {
          const a = Math.random() * Math.PI * 2;
          tmp.x = def.x + Math.cos(a) * Math.random() * 2.6;
          tmp.z = def.z + Math.sin(a) * Math.random() * 2.6;
          resolveCollisions(tmp, 0.15, world.collision);
          const dx = tmp.x - m.x;
          const dz = tmp.z - m.z;
          const len = Math.hypot(dx, dz);
          const step = Math.min(len, 0.7);
          if (len > 0.1) startHop(m, m.x + (dx / len) * step, m.z + (dz / len) * step);
          m.next = len > 0.8 ? 0.15 : m.next; // chain hops toward the target
        } else if (def.behaviour === "follower") {
          const home = Math.hypot(def.x - m.x, def.z - m.z);
          const wantsToFollow = distP < 8 && home < 14;
          const tx = wantsToFollow ? player.position.x : def.x;
          const tz = wantsToFollow ? player.position.z : def.z;
          const dx = tx - m.x;
          const dz = tz - m.z;
          const len = Math.hypot(dx, dz);
          const keep = wantsToFollow ? 1.4 : 0.2;
          if (len > keep) {
            const step = Math.min(len - keep, 0.75);
            tmp.x = m.x + (dx / len) * step;
            tmp.z = m.z + (dz / len) * step;
            resolveCollisions(tmp, 0.15, world.collision);
            startHop(m, tmp.x, tmp.z);
            m.next = 0.12;
          }
        } else if (def.behaviour === "sit" && Math.random() < 0.25) {
          // a little turn-in-place hop
          startHop(m, m.x, m.z, 0.07, 0.25);
          m.yaw += (Math.random() - 0.5) * 1.5;
        }
      }
      // turn to look at the player when they're close
      if (!asleep && distP < 3.5) m.yaw = dampAngle(m.yaw, Math.atan2(player.position.x - m.x, player.position.z - m.z), 3, dt);
    }

    m.croak -= dt;
    if (m.croak <= 0) {
      m.croak = 7 + Math.random() * 12;
      if (!asleep && def.behaviour !== "wander") croak(m, m.x, m.z);
    }
    if (asleep && Math.floor(t * 0.6) !== Math.floor((t - dt) * 0.6)) spawnSparkle("z", m.x + 0.08, m.y + 0.35, m.z, 1, 0.05);

    m.y = damp(m.y, ground(m.x, m.z), 20, dt);
    animateFrog(rig, m, t, dt, asleep);
    rig.root.position.set(m.x, m.y, m.z);
    rig.root.rotation.y = m.yaw;
  });

  return (
    <group
      onClick={(e) => {
        if (e.delta > 6) return;
        e.stopPropagation();
        const m = motion.current;
        if (Math.hypot(m.x - player.position.x, m.z - player.position.z) < 2.1) {
          triggerById(def.id, 1.2); // close enough: crouch and say hello
          return;
        }
        // from afar: a startled little jump and a croak
        if (!m.hop) startHop(m, m.x, m.z, 0.3, 0.45);
        croak(m, m.x, m.z);
        if (def.behaviour === "sleep") m.awake = 4;
        spawnSparkle("heart", m.x, m.y + 0.45, m.z, 1, 0.2);
      }}
      onPointerOver={() => (document.body.style.cursor = "pointer")}
      onPointerOut={() => (document.body.style.cursor = "")}
    >
      <primitive object={rig.root} />
    </group>
  );
}

export function Frogs() {
  const defs = useMemo(() => frogDefs(), []);
  return (
    <group>
      {defs.map((d) => (
        <Frog key={d.id} def={d} />
      ))}
    </group>
  );
}

/** Ghonokanti: the companion frog who hops along behind you, indoors and out. */
export function CompanionFrog({ location }: { location: Location }) {
  const rig = useMemo(() => buildFrog({ body: "#93c983", belly: "#f1f6d8", cheeks: "#f7a3b5", accessory: "scarf", accent: "#c3b3dc" }), []);
  useEffect(() => () => rig.dispose(), [rig]);
  const motion = useRef<Motion>(newMotion(player.position.x + 1, player.position.z + 1, 0, player.yaw, 1));
  const lastLocation = useRef(location);

  useInteractable({
    id: "companion",
    label: `say hi to ${COMPANION_NAME}`,
    x: 0,
    z: 0,
    radius: 1.6,
    location,
    action: () => {
      const m = motion.current;
      m.happy = 2;
      if (!m.hop) startHop(m, m.x, m.z, 0.3, 0.45);
      croak(m, m.x, m.z);
      spawnSparkle("heart", m.x, m.y + 0.45, m.z, 3, 0.3);
      playAction("crouch", 2.2, { x: m.x, z: m.z });
      useGameStore.getState().showToast(`${COMPANION_NAME} is very happy to be here with you ✿`, "whisper", 3000);
    },
    getPos: () => ({ x: motion.current.x, z: motion.current.z }),
  });

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = state.clock.elapsedTime;
    const m = motion.current;
    // Teleport alongside the player after changing location or getting far behind.
    const tx = player.position.x + Math.sin(player.yaw + 2.3) * 1.1;
    const tz = player.position.z + Math.cos(player.yaw + 2.3) * 1.1;
    const dist = Math.hypot(tx - m.x, tz - m.z);
    if (lastLocation.current !== location || dist > 14) {
      lastLocation.current = location;
      tmp.x = tx;
      tmp.z = tz;
      resolveCollisions(tmp, 0.15, world.collision);
      m.x = tmp.x;
      m.z = tmp.z;
      m.hop = null;
      m.y = world.groundAt(m.x, m.z);
    }
    if (!m.hop) {
      m.next -= dt;
      if (dist > 0.9 && m.next <= 0) {
        const step = Math.min(dist, player.speed > 3 ? 1.0 : 0.7);
        tmp.x = m.x + ((tx - m.x) / dist) * step;
        tmp.z = m.z + ((tz - m.z) / dist) * step;
        resolveCollisions(tmp, 0.15, world.collision);
        startHop(m, tmp.x, tmp.z, player.speed > 3 ? 0.2 : 0.15, player.speed > 3 ? 0.28 : 0.36);
        m.next = player.speed > 0.5 ? 0.02 : 0.25;
      } else if (dist <= 0.9) {
        // idle: face the player, glance around now and then
        const look = Math.atan2(player.position.x - m.x, player.position.z - m.z) + Math.sin(t * 0.4) * 0.5;
        m.yaw = dampAngle(m.yaw, look, 2, dt);
      }
    }
    m.croak -= dt;
    if (m.croak <= 0) {
      m.croak = 14 + Math.random() * 18;
      if (player.speed < 0.3) croak(m, m.x, m.z);
    }
    m.y = damp(m.y, world.groundAt(m.x, m.z), 20, dt);
    animateFrog(rig, m, t, dt, false);
    rig.root.position.set(m.x, m.y, m.z);
    rig.root.rotation.y = m.yaw;
  });

  return <primitive object={rig.root} scale={0.95} />;
}
