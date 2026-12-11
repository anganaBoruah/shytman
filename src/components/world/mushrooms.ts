/**
 * Woodland fungi, each species turned on a lathe from a measured profile and
 * painted with vertex colours:
 * - fly agaric: scarlet cap flecked with white warts, white gills, a skirt
 *   on the stem and a swollen base (big enough for a frog to nap on),
 * - penny bun: a glossy chestnut bun on a fat pale stem, sponge-like pores
 *   underneath,
 * - bonnet: small tan conical caps that come up in clusters.
 * Each model is 1 unit = 1 metre at scale 1, base at y = 0.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { mulberry32, lerp } from "@/lib/math";

export type MushroomKind = "agaric" | "bolete" | "bonnet";
export const MUSHROOM_KINDS: MushroomKind[] = ["agaric", "bolete", "bonnet"];

type Profile = Array<[number, number]>;

/** Colour for the vertex at profile point `j` (of `n`), segment `i` (of `seg`). */
type Painter = (j: number, i: number, r: number, y: number, out: THREE.Color) => void;

function lathe(profile: Profile, seg: number, paint: Painter) {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  const n = profile.length;
  const pos = g.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  // LatheGeometry lays its vertices out segment by segment, the profile within each
  for (let v = 0; v < pos.count; v++) {
    const i = Math.floor(v / n);
    const j = v % n;
    paint(j, i, profile[j][0], profile[j][1], c);
    col.set([c.r, c.g, c.b], v * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return g;
}

/** A hash in 0..1 for an integer pair: for streaks and blotches that are fixed per vertex. */
function hash(a: number, b: number) {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Height of the cap's upper surface at radius r (profile points from rim to crown). */
function capHeightAt(top: Profile, r: number) {
  for (let k = 0; k < top.length - 1; k++) {
    const [r0, y0] = top[k];
    const [r1, y1] = top[k + 1];
    if ((r <= r0 && r >= r1) || (r >= r0 && r <= r1)) return lerp(y0, y1, (r - r0) / (r1 - r0 || 1));
  }
  return top[top.length - 1][1];
}

/** Small flattened warts or flecks scattered over a cap. */
function warts(top: Profile, count: number, maxR: number, size: [number, number], color: THREE.Color, seed: number) {
  const rand = mulberry32(seed);
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < count; k++) {
    const r = maxR * Math.sqrt(rand()) * 0.95;
    const a = rand() * Math.PI * 2;
    const s = lerp(size[0], size[1], rand());
    const y = capHeightAt(top, r);
    const g = new THREE.IcosahedronGeometry(1, 1);
    // lie flat on the cap's slope
    const slope = Math.atan2(capHeightAt(top, Math.max(0, r - 0.01)) - capHeightAt(top, r + 0.01), 0.02);
    g.scale(s, s * 0.45, s);
    g.rotateZ(-slope);
    g.rotateY(-a);
    g.translate(Math.cos(a) * r, y + s * 0.1, Math.sin(a) * r);
    const col = new Float32Array(g.attributes.position.count * 3);
    for (let v = 0; v < g.attributes.position.count; v++) col.set([color.r, color.g, color.b], v * 3);
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    parts.push(g);
  }
  return parts;
}

function finish(parts: THREE.BufferGeometry[]) {
  const plain = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p.clone();
    g.deleteAttribute("uv");
    return g;
  });
  const g = mergeGeometries(plain)!;
  [...parts, ...plain].forEach((p) => p.dispose());
  g.computeBoundingSphere();
  return g;
}

const C = (hex: string) => new THREE.Color(hex);

function agaric() {
  const white = C("#efe9dc");
  const earth = C("#8f7a5c");
  const stem = lathe(
    [[0, 0], [0.05, 0.002], [0.062, 0.022], [0.058, 0.05], [0.042, 0.08], [0.036, 0.15], [0.033, 0.24], [0.031, 0.315]],
    16,
    (j, i, r, y, c) => {
      c.copy(white).lerp(earth, 1 - Math.min(1, y / 0.045));
      // the volva: ragged rings of white scales round the bulb
      if (y > 0.02 && y < 0.08) c.multiplyScalar(0.9 + hash(i, j) * 0.14);
    },
  );
  const skirt = lathe([[0.033, 0.27], [0.05, 0.257], [0.06, 0.24], [0.058, 0.233]], 16, (j, i, r, y, c) => {
    c.copy(white).multiplyScalar(0.92 + hash(i, j) * 0.1);
  });
  const red = C("#b8241b");
  const deep = C("#7d140f");
  const orange = C("#d9562b");
  const gills = C("#f1ebdc");
  // underside from the stem out to the rim, then over the top to the crown
  const cap: Profile = [[0.031, 0.312], [0.07, 0.305], [0.12, 0.294], [0.165, 0.284], [0.178, 0.288], [0.176, 0.3], [0.158, 0.322], [0.115, 0.346], [0.06, 0.358], [0, 0.362]];
  const capGeo = lathe(cap, 72, (j, i, r, y, c) => {
    if (j <= 3) {
      // gills: fine radial lines, darkening toward the stem
      c.copy(gills).multiplyScalar((i % 2 ? 0.84 : 1) * (0.9 + (r / 0.18) * 0.1));
      return;
    }
    // scarlet, deepest at the crown, fading to orange where the rim stretched as it opened
    c.copy(red).lerp(deep, 1 - r / 0.12 > 0 ? (1 - r / 0.12) * 0.7 : 0).lerp(orange, Math.max(0, (r - 0.13) / 0.05) * 0.5);
    c.multiplyScalar(0.92 + hash(i, j) * 0.12);
  });
  const top = cap.slice(4).reverse();
  return finish([stem, skirt, capGeo, ...warts(top, 30, 0.16, [0.006, 0.015], white, 9)]);
}

function bolete() {
  const pale = C("#ddd0ae");
  const net = C("#b9a37a");
  const stem = lathe([[0, 0], [0.045, 0.002], [0.06, 0.025], [0.064, 0.06], [0.056, 0.11], [0.046, 0.16], [0.042, 0.185]], 18, (j, i, r, y, c) => {
    // a fine brown net high on the stem, which is otherwise pale and earthy at the foot
    c.copy(pale).lerp(net, y > 0.1 ? (hash(i, j) > 0.5 ? 0.5 : 0.1) : 0).lerp(C("#7e6a4e"), Math.max(0, 1 - y / 0.03) * 0.6);
  });
  const pores = C("#cbb565");
  const chestnut = C("#6d4224");
  const crown = C("#55321b");
  const rim = C("#a7794a");
  const cap: Profile = [[0.042, 0.18], [0.08, 0.172], [0.115, 0.168], [0.135, 0.175], [0.142, 0.19], [0.137, 0.21], [0.116, 0.233], [0.075, 0.251], [0.035, 0.257], [0, 0.259]];
  const capGeo = lathe(cap, 48, (j, i, r, y, c) => {
    if (j <= 2) {
      c.copy(pores).multiplyScalar(0.92 + hash(i, j) * 0.12);
      return;
    }
    // a pale band at the very edge, chestnut over the dome, darker and mottled at the crown
    c.copy(chestnut).lerp(rim, j <= 4 ? 0.7 : 0).lerp(crown, Math.max(0, 1 - r / 0.08) * 0.6);
    c.multiplyScalar(0.9 + hash(i * 3, j) * 0.16);
  });
  return finish([stem, capGeo]);
}

function bonnet() {
  const stemCol = C("#dccfb7");
  const stem = lathe([[0, 0], [0.012, 0.001], [0.011, 0.06], [0.01, 0.14], [0.009, 0.175]], 10, (j, i, r, y, c) => {
    c.copy(stemCol).lerp(C("#8a7456"), Math.max(0, 1 - y / 0.04) * 0.5);
  });
  const gills = C("#b7a07f");
  const tan = C("#9b7344");
  const dark = C("#5a3e24");
  const edge = C("#cdb08a");
  const cap: Profile = [[0.009, 0.172], [0.03, 0.168], [0.048, 0.16], [0.053, 0.162], [0.047, 0.18], [0.032, 0.2], [0.014, 0.212], [0, 0.216]];
  const capGeo = lathe(cap, 36, (j, i, r, y, c) => {
    if (j <= 2) {
      c.copy(gills).multiplyScalar(i % 2 ? 0.82 : 1);
      return;
    }
    // striate: lines showing through toward the edge, dark at the tip of the cone
    c.copy(tan).lerp(edge, j <= 3 ? 0.7 : 0).lerp(dark, Math.max(0, 1 - r / 0.025) * 0.8);
    if (r > 0.025) c.multiplyScalar(i % 2 ? 0.9 : 1.04);
  });
  return finish([stem, capGeo]);
}

const cache = new Map<MushroomKind, THREE.BufferGeometry>();

export function mushroomGeometry(kind: MushroomKind) {
  let g = cache.get(kind);
  if (!g) {
    g = kind === "agaric" ? agaric() : kind === "bolete" ? bolete() : bonnet();
    cache.set(kind, g);
  }
  return g;
}

let material: THREE.MeshStandardMaterial | null = null;

/** Caps are a little glossy; the gills and skirts are seen from both sides. */
export function mushroomMaterial() {
  material ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide });
  return material;
}
