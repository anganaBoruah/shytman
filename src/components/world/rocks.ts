/**
 * Natural stone: rocks shaped the way stone breaks (an irregular lump cut by
 * a few flat fracture faces, then weathered with fine noise), and coloured
 * vertex by vertex: mottled mineral colour, speckles, dark crevices, a damp
 * darker foot, and lichen or moss on the faces that look at the sky.
 */
import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { mulberry32, lerp, smoothstep, clamp } from "@/lib/math";

function hash3(x: number, y: number, z: number) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return s - Math.floor(s);
}

/** Smooth 3D value noise in [0, 1]. */
export function noise3(x: number, y: number, z: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const f = (t: number) => t * t * (3 - 2 * t);
  const u = f(x - xi);
  const v = f(y - yi);
  const w = f(z - zi);
  const c = (dx: number, dy: number, dz: number) => hash3(xi + dx, yi + dy, zi + dz);
  return lerp(
    lerp(lerp(c(0, 0, 0), c(1, 0, 0), u), lerp(c(0, 1, 0), c(1, 1, 0), u), v),
    lerp(lerp(c(0, 0, 1), c(1, 0, 1), u), lerp(c(0, 1, 1), c(1, 1, 1), u), v),
    w,
  );
}

export function fbm3(x: number, y: number, z: number, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise3(x * freq, y * freq, z * freq);
    norm += amp;
    freq *= 2.07;
    amp *= 0.5;
  }
  return sum / norm;
}

export type StoneKind = "granite" | "slate" | "sandstone";

const STONE: Record<StoneKind, { a: string; b: string; speck: string }> = {
  granite: { a: "#9a958b", b: "#817c73", speck: "#dcd7cb" },
  slate: { a: "#77797a", b: "#626566", speck: "#9a9c98" },
  sandstone: { a: "#b09f83", b: "#978670", speck: "#cdbd9d" },
};

/**
 * One rock, about a unit across, resting on y = 0 with its base sunk a little.
 * `detail` is the icosphere subdivision (about 24 for rocks, 4 for pebbles).
 */
export function rockGeometry(seed: number, kind: StoneKind, detail = 24, mossy = 0) {
  const rand = mulberry32(seed);
  // welded, so the weathered surface shades smoothly instead of in flat facets
  const ico = new THREE.IcosahedronGeometry(1, detail);
  ico.deleteAttribute("normal");
  ico.deleteAttribute("uv");
  const g = mergeVertices(ico);
  ico.dispose();
  const pos = g.attributes.position as THREE.BufferAttribute;
  const scale = new THREE.Vector3(1, 0.5 + rand() * 0.3, 0.72 + rand() * 0.28);
  // the fracture faces: flat cuts across the lump
  const cuts: Array<{ n: THREE.Vector3; d: number }> = [];
  const nCuts = 4 + Math.floor(rand() * 4);
  for (let i = 0; i < nCuts; i++) {
    const n = new THREE.Vector3(rand() - 0.5, (rand() - 0.25) * 1.2, rand() - 0.5).normalize();
    cuts.push({ n, d: 0.55 + rand() * 0.3 });
  }
  const ox = rand() * 50;
  const p = new THREE.Vector3();
  const weather = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    // lumpy base shape
    const lump = fbm3(p.x * 1.3 + ox, p.y * 1.3, p.z * 1.3, 3);
    p.multiplyScalar(0.8 + lump * 0.45);
    for (const c of cuts) {
      const k = p.dot(c.n) - c.d;
      // pull anything past the plane back onto it, leaving a slightly rounded edge
      if (k > 0) p.addScaledVector(c.n, -k * 0.92);
    }
    p.multiply(scale);
    // weathering: fine pits and grain over everything
    const fine = fbm3(p.x * 6 + ox, p.y * 6, p.z * 6, 3) - 0.5;
    const grain = noise3(p.x * 22 + ox, p.y * 22, p.z * 22) - 0.5;
    const len = p.length() || 1;
    p.multiplyScalar(1 + (fine * 0.07 + grain * 0.012) / len);
    weather[i] = fine;
    // sit on the ground, with the bottom flattened and sunk
    if (p.y < -0.05) p.y = -0.05 + (p.y + 0.05) * 0.25;
    pos.setXYZ(i, p.x, p.y + 0.06, p.z);
  }
  g.computeVertexNormals();

  const look = STONE[kind];
  const a = new THREE.Color(look.a);
  const b = new THREE.Color(look.b);
  const speck = new THREE.Color(look.speck);
  const lichen = new THREE.Color("#b5b37c");
  const lichenPale = new THREE.Color("#d6d4c2");
  const moss = new THREE.Color("#4e6630");
  const col = new THREE.Color();
  const colors = new Float32Array(pos.count * 3);
  const nrm = g.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const ny = nrm.getY(i);
    const mottle = fbm3(p.x * 5 + ox, p.y * 5, p.z * 5, 4);
    col.copy(b).lerp(a, smoothstep(0.25, 0.75, mottle));
    // mineral speckle
    // per-vertex salt-and-pepper grain, kept faint so it reads as texture, not spots
    const s = hash3(Math.floor(p.x * 400), Math.floor(p.y * 400), Math.floor(p.z * 400));
    col.multiplyScalar(0.92 + s * 0.14);
    if (s > 0.9) col.lerp(speck, 0.28);
    else if (s < 0.08) col.multiplyScalar(0.85);
    // crevices and pits darker, worn edges lighter
    col.multiplyScalar(clamp(1 + weather[i] * 2.2, 0.55, 1.2));
    // a damp, darker foot where it meets the ground
    col.multiplyScalar(lerp(0.62, 1, smoothstep(0.0, 0.22, p.y)));
    // lichen on the upper faces, and moss on the mossy ones
    const up = smoothstep(0.35, 0.85, ny);
    const patch = fbm3(p.x * 4 - ox, p.y * 4, p.z * 4 + ox, 3);
    if (mossy > 0) {
      // patchy cushions, thicker in the hollows
      const cushion = smoothstep(0.56 - mossy * 0.1, 0.64 - mossy * 0.1, patch) * smoothstep(0.35, 0.6, fbm3(p.x * 14, p.y * 14, p.z * 14 - ox, 2));
      col.lerp(moss.clone().multiplyScalar(0.8 + patch * 0.4), up * cushion * 0.85);
    }
    col.lerp(patch > 0.55 ? lichen : lichenPale, up * smoothstep(0.64, 0.74, fbm3(p.x * 9 + ox, p.y * 9, p.z * 9, 2)) * 0.4);
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return g;
}

let stoneMat: THREE.MeshStandardMaterial | null = null;
/** Shared stone material. */
export function stoneMaterial() {
  if (!stoneMat) stoneMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
  return stoneMat;
}
