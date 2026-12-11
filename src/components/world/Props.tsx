"use client";
/** Village props: benches, lamps, mailbox, bridge, rocks and mushrooms. */
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { RoundedBox } from "@react-three/drei";
import { BENCHES, LAMPS, MAILBOX, BRIDGE, POND, STREAM, TREES } from "@/world/layout";
import { heightAt } from "@/world/terrain";
import { getMaterials } from "./materials";
import { rockGeometry, stoneMaterial, type StoneKind } from "./rocks";
import { benchModel, bridgeModel, lampModel } from "./propModels";
import { mushroomGeometry, mushroomMaterial, MUSHROOM_KINDS } from "./mushrooms";
import { mulberry32 } from "@/lib/math";
import { useInteractable } from "@/interaction/registry";
import { anchorPlayer } from "@/components/character/CharacterController";
import { useGameStore } from "@/store/gameStore";
import { playChime } from "@/lib/audio";

type BenchDef = (typeof BENCHES)[number];

/** Sit down on a bench (any movement stands back up). */
function useBenchSeat(b: BenchDef) {
  const fx = Math.sin(b.rotation);
  const fz = Math.cos(b.rotation);
  useInteractable({
    id: `sit-${b.id}`,
    label: "sit on the bench",
    x: b.x + fx * 0.75,
    z: b.z + fz * 0.75,
    radius: 1.5,
    location: "village",
    action: () => {
      // a touch forward of the seat centre: the seated pose leans the hips back
      anchorPlayer("sit", b.x + fx * 0.06, b.z + fz * 0.06, b.rotation);
      playChime("soft");
      if (!sessionSatOnce) {
        sessionSatOnce = true;
        useGameStore.getState().showToast("Take your time. Move whenever you like to stand up.");
      }
    },
  });
}
let sessionSatOnce = false;

function SittableBench({ b }: { b: BenchDef }) {
  useBenchSeat(b);
  return <Bench position={[b.x, heightAt(b.x, b.z), b.z]} rotation={b.rotation} />;
}

/** A park bench: hardwood slats on cast-iron ends (front toward +z). */
export function Bench({ position, rotation = 0 }: { position: [number, number, number]; rotation?: number }) {
  const m = getMaterials();
  const b = benchModel();
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh geometry={b.wood} material={b.woodMat} castShadow receiveShadow />
      <mesh geometry={b.iron} material={m.iron} castShadow />
    </group>
  );
}

/** A cast-iron lamp post with a glazed lantern that glows at night. */
export function Lamp({ position }: { position: [number, number, number] }) {
  const m = getMaterials();
  const l = lampModel();
  return (
    <group position={position}>
      <mesh geometry={l.iron} material={m.iron} castShadow />
      <mesh geometry={l.glass} material={m.lampGlass} />
      <sprite material={m.glow} scale={2.4} position={[0, 2.3, 0]} />
    </group>
  );
}

export function Mailbox({ hasLetter }: { hasLetter: boolean }) {
  const m = getMaterials();
  const y = heightAt(MAILBOX.x, MAILBOX.z);
  return (
    <group position={[MAILBOX.x, y, MAILBOX.z]} rotation={[0, MAILBOX.rotation, 0]}>
      <mesh material={m.woodDark} position={[0, 0.55, 0]} castShadow>
        <boxGeometry args={[0.1, 1.1, 0.1]} />
      </mesh>
      <group position={[0, 1.2, 0]}>
        <RoundedBox args={[0.34, 0.28, 0.5]} radius={0.04} castShadow>
          <meshStandardMaterial color="#c3b3dc" roughness={0.6} />
        </RoundedBox>
        <mesh position={[0, 0.14, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.17, 0.17, 0.5, 16, 1, false, 0, Math.PI]} />
          <meshStandardMaterial color="#c3b3dc" roughness={0.6} />
        </mesh>
        {/* little door with a heart */}
        <mesh position={[0, 0.02, 0.252]}>
          <circleGeometry args={[0.05, 16]} />
          <meshStandardMaterial color="#f4b6c2" />
        </mesh>
        {/* flag: up when there's a new letter */}
        <group position={[0.19, 0.05, -0.1]} rotation={[hasLetter ? 0 : Math.PI / 2, 0, 0]}>
          <mesh material={m.iron} position={[0, 0.15, 0]}>
            <boxGeometry args={[0.02, 0.3, 0.02]} />
          </mesh>
          <mesh position={[0, 0.26, 0.06]}>
            <boxGeometry args={[0.015, 0.09, 0.12]} />
            <meshStandardMaterial color="#e8848f" />
          </mesh>
        </group>
      </group>
    </group>
  );
}

/** The timber footbridge over the stream. */
export function Bridge() {
  const b = bridgeModel();
  return (
    <group position={[BRIDGE.x, 0, BRIDGE.z]} rotation={[0, BRIDGE.rotation, 0]}>
      <mesh geometry={b.wood} material={b.woodMat} castShadow receiveShadow />
    </group>
  );
}

const ROCK_VARIANTS: Array<{ kind: StoneKind; mossy: number }> = [
  { kind: "granite", mossy: 0 },
  { kind: "granite", mossy: 0.6 },
  { kind: "slate", mossy: 0.3 },
  { kind: "sandstone", mossy: 0 },
  { kind: "granite", mossy: 1 },
  { kind: "slate", mossy: 0 },
];

/** Placements as matrices, grouped by geometry variant. */
function byVariant(items: Array<{ variant: number; m: THREE.Matrix4; c?: THREE.Color }>, variants: number) {
  return Array.from({ length: variants }, (_, v) => items.filter((it) => it.variant === v));
}

/** Weathered rocks along the water's edge, with pebbles washed up round them. */
export function Rocks() {
  const rockGeos = useMemo(() => ROCK_VARIANTS.map((v, i) => rockGeometry(40 + i * 11, v.kind, 24, v.mossy)), []);
  const pebbleGeos = useMemo(() => [0, 1, 2, 3].map((i) => rockGeometry(300 + i * 7, (["granite", "slate", "sandstone", "granite"] as const)[i], 4)), []);
  const { rocks, pebbles } = useMemo(() => {
    const rand = mulberry32(5);
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const place = (x: number, z: number, s: number, rot: number, sink: number) => {
      // tipped a little, as stones settle, and partly buried
      e.set((rand() - 0.5) * 0.25, rot, (rand() - 0.5) * 0.25);
      q.setFromEuler(e);
      const sy = s * (0.8 + rand() * 0.4);
      return new THREE.Matrix4().compose(new THREE.Vector3(x, heightAt(x, z) - sink * s, z), q, new THREE.Vector3(s, sy, s * (0.85 + rand() * 0.3)));
    };
    const rocks: Array<{ variant: number; m: THREE.Matrix4 }> = [];
    const anchors: Array<{ x: number; z: number; s: number }> = [];
    for (let i = 0; i < 16; i++) {
      const a = rand() * Math.PI * 2;
      const lx = Math.cos(a) * POND.rx * (1.12 + rand() * 0.15);
      const lz = Math.sin(a) * POND.rz * (1.12 + rand() * 0.15);
      const c = Math.cos(POND.rotation);
      const s = Math.sin(POND.rotation);
      const x = POND.x + lx * c + lz * s;
      const z = POND.z - lx * s + lz * c;
      const sc = 0.25 + rand() * 0.4;
      rocks.push({ variant: i % ROCK_VARIANTS.length, m: place(x, z, sc, rand() * 6, 0.12) });
      anchors.push({ x, z, s: sc });
    }
    for (let i = 2; i < STREAM.length - 6; i += 3) {
      const p = STREAM[i];
      const side = rand() < 0.5 ? -1 : 1;
      const x = p.x + side * (1.9 + rand() * 0.5);
      const z = p.z + (rand() - 0.5) * 1.5;
      const sc = 0.2 + rand() * 0.35;
      rocks.push({ variant: (i + 3) % ROCK_VARIANTS.length, m: place(x, z, sc, rand() * 6, 0.12) });
      anchors.push({ x, z, s: sc });
    }
    // pebbles: in drifts round the rocks and scattered along the pond's muddy lip
    const pebbles: Array<{ variant: number; m: THREE.Matrix4; c: THREE.Color }> = [];
    const addPebble = (x: number, z: number) => {
      const s = 0.035 + Math.pow(rand(), 2) * 0.07;
      const shade = 0.75 + rand() * 0.4;
      pebbles.push({ variant: Math.floor(rand() * 4), m: place(x, z, s, rand() * 6, 0.25), c: new THREE.Color(shade, shade, shade * (0.95 + rand() * 0.08)) });
    };
    for (const a of anchors) {
      const n = 4 + Math.floor(rand() * 6);
      for (let k = 0; k < n; k++) {
        const ang = rand() * Math.PI * 2;
        const d = a.s * (1.1 + rand() * 1.4);
        addPebble(a.x + Math.cos(ang) * d, a.z + Math.sin(ang) * d);
      }
    }
    for (let i = 0; i < 140; i++) {
      const ang = rand() * Math.PI * 2;
      const r = 1.02 + rand() * 0.18;
      const lx = Math.cos(ang) * POND.rx * r;
      const lz = Math.sin(ang) * POND.rz * r;
      const c = Math.cos(POND.rotation);
      const s = Math.sin(POND.rotation);
      addPebble(POND.x + lx * c + lz * s, POND.z - lx * s + lz * c);
    }
    return { rocks: byVariant(rocks, ROCK_VARIANTS.length), pebbles: byVariant(pebbles, 4) };
  }, []);
  useEffect(() => () => [...rockGeos, ...pebbleGeos].forEach((g) => g.dispose()), [rockGeos, pebbleGeos]);
  const mat = stoneMaterial();
  return (
    <group>
      {rocks.map((items, v) => (
        <Instances key={`r${v}`} geometry={rockGeos[v]} material={mat} items={items} shadows />
      ))}
      {pebbles.map((items, v) => (
        <Instances key={`p${v}`} geometry={pebbleGeos[v]} material={mat} items={items} />
      ))}
    </group>
  );
}

function Instances({
  geometry,
  material,
  items,
  shadows = false,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  items: Array<{ m: THREE.Matrix4; c?: THREE.Color }>;
  shadows?: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    items.forEach((it, i) => {
      mesh.setMatrixAt(i, it.m);
      if (it.c) mesh.setColorAt(i, it.c);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items]);
  if (!items.length) return null;
  return <instancedMesh ref={ref} args={[geometry, material, items.length]} castShadow={shadows} receiveShadow />;
}

/**
 * Fungi under a few trees (frogs like to nap on them). The first spot is
 * always a big fly agaric, cap top 0.36·s up: the sleepy frog's bed.
 */
export const MUSHROOM_SPOTS = (() => {
  const rand = mulberry32(31);
  return TREES.filter((t) => t.kind !== "pine" && Math.hypot(t.x, t.z) < 40)
    .slice(0, 9)
    .map((t) => {
      const a = rand() * Math.PI * 2;
      return { x: t.x + Math.cos(a) * 1.4, z: t.z + Math.sin(a) * 1.4, s: 0.8 + rand() * 0.6 };
    });
})();

/** Each spot grows one species: a fly agaric family, a pair of penny buns, or a troop of bonnets. */
const MUSHROOM_PLANTING = (() => {
  const rand = mulberry32(37);
  const out: Array<{ kind: number; m: THREE.Matrix4; c: THREE.Color }> = [];
  const e = new THREE.Euler();
  const grow = (kind: number, x: number, z: number, s: number, tilt: number) => {
    e.set((rand() - 0.5) * tilt, rand() * Math.PI * 2, (rand() - 0.5) * tilt);
    const k = 0.9 + rand() * 0.18;
    out.push({
      kind,
      m: new THREE.Matrix4().compose(new THREE.Vector3(x, heightAt(x, z) - 0.005, z), new THREE.Quaternion().setFromEuler(e), new THREE.Vector3(s, s * (0.92 + rand() * 0.16), s)),
      c: new THREE.Color(k, k, k),
    });
  };
  const near = (x: number, z: number, r: number) => {
    const a = rand() * Math.PI * 2;
    const d = r * (0.4 + rand() * 0.6);
    return [x + Math.cos(a) * d, z + Math.sin(a) * d] as const;
  };
  MUSHROOM_SPOTS.forEach((spot, i) => {
    const kind = i % MUSHROOM_KINDS.length;
    if (kind === 0) {
      // the big one stands straight (a frog sleeps on it), its younger ones round it
      e.set(0, rand() * Math.PI * 2, 0);
      out.push({ kind, m: new THREE.Matrix4().compose(new THREE.Vector3(spot.x, heightAt(spot.x, spot.z) - 0.005, spot.z), new THREE.Quaternion().setFromEuler(e), new THREE.Vector3(spot.s, spot.s, spot.s)), c: new THREE.Color(1, 1, 1) });
      for (const s of [0.55, 0.35]) grow(kind, ...near(spot.x, spot.z, 0.45), spot.s * s, 0.2);
    } else if (kind === 1) {
      grow(kind, spot.x, spot.z, spot.s * 0.85, 0.12);
      grow(kind, ...near(spot.x, spot.z, 0.35), spot.s * 0.55, 0.2);
    } else {
      const n = 5 + Math.floor(rand() * 4);
      for (let k = 0; k < n; k++) grow(kind, ...near(spot.x, spot.z, 0.3), spot.s * (0.55 + rand() * 0.4), 0.35);
    }
  });
  return out;
})();

export function Mushrooms() {
  const groups = useMemo(() => byVariant(MUSHROOM_PLANTING.map((p) => ({ variant: p.kind, m: p.m, c: p.c })), MUSHROOM_KINDS.length), []);
  const mat = mushroomMaterial();
  return (
    <group>
      {groups.map((items, k) => (
        <Instances key={k} geometry={mushroomGeometry(MUSHROOM_KINDS[k])} material={mat} items={items} shadows />
      ))}
    </group>
  );
}

export function Benches() {
  return (
    <>
      {BENCHES.map((b) => (
        <SittableBench key={b.id} b={b} />
      ))}
    </>
  );
}

export function Lamps() {
  return (
    <>
      {LAMPS.map((l, i) => (
        <Lamp key={i} position={[l.x, heightAt(l.x, l.z), l.z]} />
      ))}
    </>
  );
}
