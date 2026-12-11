"use client";
/**
 * Instanced flowers: the walled flower garden by the pond, and a small bed by
 * every house door. Four species (see flowerGeometry.ts), one draw call each,
 * with the petal colour per instance.
 *
 * Each raised bed in the garden is planted like a real island bed: low
 * daisies round its edge, then tulips, then cosmos, with tall spires along
 * the middle, in drifts of colour from that bed's own scheme.
 */
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { heightAt } from "@/world/terrain";
import {
  HOUSES,
  BENCHES,
  CAKE_TABLE,
  LAMPS,
  GARDEN,
  GARDEN_BEDS,
  GARDEN_BED_HEIGHT,
  fromGardenLocal,
  distToPath,
  pondEllipse,
  distToStream,
  STREAM_HALF_WIDTH,
  PLAZA,
} from "@/world/layout";
import { mulberry32 } from "@/lib/math";
import { useSettings } from "@/store/settingsStore";
import { FLOWER_SPECIES, flowerGeometry, flowerMaterial, type FlowerSpecies } from "./flowerGeometry";

const PALETTES: Record<FlowerSpecies, string[]> = {
  cosmos: ["#f4b6c2", "#f7c5d3", "#e8848f", "#fbf7f0", "#d96d9a", "#c3b3dc"],
  tulip: ["#e8848f", "#f4b6c2", "#f6d77d", "#fbf7f0", "#e2574c", "#f3b38a"],
  spike: ["#9d86c9", "#b9a6d6", "#8fa8d8", "#a48ad0"],
  daisy: ["#ffffff", "#fbf7f0", "#fdf3f6"],
};

/** Which species grow in the house beds, by weight. */
type Mix = Array<[FlowerSpecies, number]>;
const BED: Mix = [["tulip", 0.45], ["cosmos", 0.3], ["daisy", 0.25]];

/** Each garden bed's colour scheme, per species. */
const BED_SCHEMES: Array<Record<FlowerSpecies, string[]>> = [
  // pinks and whites
  { daisy: ["#ffffff", "#fdf3f6"], tulip: ["#f4b6c2", "#e8848f", "#fbf7f0"], cosmos: ["#f7c5d3", "#fbf7f0", "#e8848f"], spike: ["#b9a6d6", "#a48ad0"] },
  // sunny: yellows, apricot and red
  { daisy: ["#fbf7f0", "#ffffff"], tulip: ["#f6d77d", "#f3b38a", "#e2574c"], cosmos: ["#f0a868", "#fbf7f0", "#f6d77d"], spike: ["#9d86c9", "#8fa8d8"] },
  // cool: blues, lilac and white
  { daisy: ["#ffffff", "#fbf7f0"], tulip: ["#fbf7f0", "#c3b3dc", "#b9a6d6"], cosmos: ["#c3b3dc", "#f7c5d3", "#fbf7f0"], spike: ["#8fa8d8", "#9db4de", "#9d86c9"] },
  // deep rose
  { daisy: ["#fdf3f6", "#ffffff"], tulip: ["#d96d9a", "#e8848f", "#f4b6c2"], cosmos: ["#d96d9a", "#f4b6c2", "#fbf7f0"], spike: ["#a48ad0", "#b9a6d6"] },
];
/** Plants per square metre of each species, as densely as a well-kept bed. */
const DENSITY: Record<FlowerSpecies, number> = { daisy: 50, tulip: 40, cosmos: 28, spike: 30 };
/** Which species grows at a given distance (m) in from the bed's edge. */
function speciesAt(edge: number): FlowerSpecies {
  if (edge < 0.3) return "daisy";
  if (edge < 0.6) return "tulip";
  if (edge < 0.86) return "cosmos";
  return "spike";
}

interface Flower {
  x: number;
  z: number;
  /** Ground height, if not the terrain's (the garden's raised beds). */
  y?: number;
  s: number;
  r: number;
  color: string;
}

function ok(x: number, z: number) {
  if (distToPath(x, z, 2) < 1.1) return false;
  if (pondEllipse(x, z) < 1.12) return false;
  if (distToStream(x, z, 4) < STREAM_HALF_WIDTH + 0.6) return false;
  if (Math.hypot(x, z) < PLAZA.radius + 0.5) return false;
  // keep benches (and the legs of whoever sits there) and the cake table clear
  for (const b of BENCHES) if (Math.hypot(x - b.x, z - b.z) < 2) return false;
  if (Math.hypot(x - CAKE_TABLE.x, z - CAKE_TABLE.z) < 1.4) return false;
  for (const l of LAMPS) if (Math.hypot(x - l.x, z - l.z) < 0.6) return false;
  for (const h of HOUSES) {
    const c = Math.cos(h.rotation);
    const s = Math.sin(h.rotation);
    const dx = x - h.x;
    const dz = z - h.z;
    if (Math.abs(dx * c - dz * s) < h.width / 2 + 0.3 && Math.abs(dx * s + dz * c) < h.depth / 2 + 0.3) return false;
  }
  return true;
}

export function Flowers() {
  const quality = useSettings((s) => s.quality);
  const coarse = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
  const scale = quality === "low" ? 0.4 : coarse ? 0.65 : 1;

  const data = useMemo(() => {
    const rand = mulberry32(2024);
    const out: Record<FlowerSpecies, Flower[]> = { cosmos: [], tulip: [], spike: [], daisy: [] };
    const pick = (mix: Mix): FlowerSpecies => {
      let r = rand();
      for (const [sp, w] of mix) if ((r -= w) <= 0) return sp;
      return mix[mix.length - 1][0];
    };
    const cluster = (cx: number, cz: number, radius: number, count: number, mix: Mix, accent?: string) => {
      for (let i = 0; i < count * scale; i++) {
        const a = rand() * Math.PI * 2;
        const d = Math.sqrt(rand()) * radius;
        const x = cx + Math.cos(a) * d;
        const z = cz + Math.sin(a) * d;
        if (!ok(x, z)) continue;
        const sp = pick(mix);
        const palette = accent && sp !== "daisy" && rand() < 0.4 ? [accent] : PALETTES[sp];
        // daisies grow in little colonies: a few round each one
        const n = sp === "daisy" ? 3 : 1;
        for (let k = 0; k < n; k++) {
          const ox = k ? (rand() - 0.5) * 0.35 : 0;
          const oz = k ? (rand() - 0.5) * 0.35 : 0;
          out[sp].push({ x: x + ox, z: z + oz, s: 0.8 + rand() * 0.45, r: rand() * Math.PI * 2, color: palette[Math.floor(rand() * palette.length)] });
        }
      }
    };
    // garden beds hugging each house front
    for (const h of HOUSES) {
      const fx = Math.sin(h.rotation);
      const fz = Math.cos(h.rotation);
      const rx = Math.cos(h.rotation);
      const rz = -Math.sin(h.rotation);
      for (const side of [-1, 1]) {
        const bx = h.x + fx * (h.depth / 2 + 0.9) + rx * side * (h.width / 2 - 0.6);
        const bz = h.z + fz * (h.depth / 2 + 0.9) + rz * side * (h.width / 2 - 0.6);
        cluster(bx, bz, 1.3, 30, BED, h.accent);
      }
    }
    // the garden's raised beds
    const soil = GARDEN.y + GARDEN_BED_HEIGHT;
    GARDEN_BEDS.forEach((bed, bi) => {
      const scheme = BED_SCHEMES[bi % BED_SCHEMES.length];
      const inset = 0.06; // clear of the boards
      const hw = bed.hw - inset;
      const hd = bed.hd - inset;
      const n = Math.round(4 * hw * hd * DENSITY.daisy * scale);
      for (let i = 0; i < n; i++) {
        const lx = (rand() * 2 - 1) * hw;
        const lz = (rand() * 2 - 1) * hd;
        const edge = Math.min(hw - Math.abs(lx), hd - Math.abs(lz));
        const sp = speciesAt(edge + (rand() - 0.5) * 0.08);
        // sampled at the densest rate, thinned to each species' own
        if (rand() > DENSITY[sp] / DENSITY.daisy) continue;
        // colour drifts about a metre long, the odd stray among them
        const palette = scheme[sp];
        const drift = Math.floor((lx * 0.9 + lz * 1.4 + bi * 2.3 + 10) / 0.9);
        const color = rand() < 0.1 ? palette[Math.floor(rand() * palette.length)] : palette[drift % palette.length];
        const w = fromGardenLocal(bed.x + lx, bed.z + lz);
        // the soil is mounded a little toward the middle of the bed
        const mound = Math.max(0, (1 - (lx / bed.hw) ** 2) * (1 - (lz / bed.hd) ** 2)) * 0.03;
        // well-fed garden plants grow larger than wild ones
        out[sp].push({ x: w.x, z: w.z, y: soil + mound, s: 1.15 + rand() * 0.35, r: rand() * Math.PI * 2, color });
      }
    });
    return out;
  }, [scale]);

  const material = useMemo(() => flowerMaterial(), []);
  useEffect(() => () => material.dispose(), [material]);

  return (
    <group>
      {FLOWER_SPECIES.map((sp) => (
        <Species key={`${sp}${data[sp].length}`} species={sp} flowers={data[sp]} material={material} />
      ))}
    </group>
  );
}

function Species({ species, flowers, material }: { species: FlowerSpecies; flowers: Flower[]; material: THREE.Material }) {
  const geo = useMemo(() => flowerGeometry(species), [species]);
  useEffect(() => () => geo.dispose(), [geo]);
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const c = new THREE.Color();
    const inst = mesh.current;
    if (!inst) return;
    flowers.forEach((f, i) => {
      p.set(f.x, f.y ?? heightAt(f.x, f.z), f.z);
      e.set(Math.sin(i) * 0.12, f.r, Math.cos(i * 1.3) * 0.12);
      q.setFromEuler(e);
      // a little taller or shorter, without squashing the flower out of shape
      s.set(f.s, f.s * (0.9 + ((i * 0.618) % 1) * 0.2), f.s);
      m.compose(p, q, s);
      inst.setMatrixAt(i, m);
      inst.setColorAt(i, c.set(f.color));
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
  }, [flowers]);
  if (!flowers.length) return null;
  return <instancedMesh ref={mesh} args={[geo, material, flowers.length]} castShadow={false} />;
}
