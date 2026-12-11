/**
 * Geometry for the village's furniture, built once and shared:
 * - the park bench: planed hardwood slats on cast-iron ends,
 * - the footbridge: a timber deck on stringers, with posts and handrails,
 * - the lamp post: a turned cast-iron column carrying a glazed lantern.
 * Wood pieces go through the Timberyard (grain-aligned UVs, a tint per piece).
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BRIDGE } from "@/world/layout";
import { bridgeDeckHeight } from "@/world/terrain";
import { mulberry32 } from "@/lib/math";
import { Timberyard, X } from "./timber";
import { weatheredWoodTexture } from "./textures";

/** Merge indexed and non-indexed parts alike, keeping only position and normal (plain painted metal needs no UVs). */
function mergePlain(parts: THREE.BufferGeometry[]) {
  const plain = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p.clone();
    for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal") g.deleteAttribute(name);
    return g;
  });
  const g = mergeGeometries(plain)!;
  [...parts, ...plain].forEach((p) => p.dispose());
  return g;
}

/** A path through (z, y) points in the plane x = `x`. */
function sidePath(x: number, pts: Array<[number, number]>) {
  return new THREE.CatmullRomCurve3(pts.map(([z, y]) => new THREE.Vector3(x, y, z)));
}

/** A timber running straight from `a` to `b`, `h` deep and `t` wide, its top edge kept horizontal. */
function strut(yard: Timberyard, a: THREE.Vector3, b: THREE.Vector3, h: number, t: number, tone = 1, round = 0) {
  const dir = b.clone().sub(a);
  const len = dir.length();
  dir.normalize();
  const side = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3().crossVectors(side, dir);
  const g = round ? new RoundedBoxGeometry(len, h, t, 2, round) : new THREE.BoxGeometry(len, h, t);
  yard.add(g, X, new THREE.Matrix4().makeBasis(dir, up, side).setPosition(a.clone().add(b).multiplyScalar(0.5)), tone);
  g.dispose();
}

// ------------------------------------------------------------------ bench

let benchCache: { wood: THREE.BufferGeometry; iron: THREE.BufferGeometry; woodMat: THREE.MeshStandardMaterial } | null = null;

/** The bench, front toward +z, seat 0.4 m up, 1.7 m long. */
export function benchModel() {
  if (benchCache) return benchCache;
  const yard = new Timberyard(mulberry32(404));
  for (const z of [-0.145, 0, 0.145]) yard.beam(1.7, 0.042, 0.125, new THREE.Vector3(0, 0.404, z), X, { round: 0.012 });
  // backrest: two wide boards, leaning back with the frame
  for (const y of [0.6, 0.79]) {
    const g = new RoundedBoxGeometry(1.7, 0.115, 0.034, 2, 0.01);
    yard.add(g, X, new THREE.Matrix4().makeRotationX(-0.12).setPosition(0, y, -0.25 - (y - 0.6) * 0.12));
    g.dispose();
  }
  const wood = yard.merge();

  // cast-iron ends: front leg sweeping up into the armrest, back leg rising into the back support
  const iron: THREE.BufferGeometry[] = [];
  for (const x of [-0.72, 0.72]) {
    const tube = (pts: Array<[number, number]>, r: number) => iron.push(new THREE.TubeGeometry(sidePath(x, pts), 28, r, 8, false));
    tube([[0.21, 0.0], [0.19, 0.18], [0.18, 0.37], [0.2, 0.5], [0.23, 0.6], [0.16, 0.66], [0.02, 0.655], [-0.12, 0.64], [-0.24, 0.63]], 0.021);
    tube([[-0.23, 0.0], [-0.21, 0.2], [-0.215, 0.37], [-0.27, 0.55], [-0.3, 0.75], [-0.32, 0.9]], 0.022);
    tube([[0.2, 0.365], [0.0, 0.36], [-0.22, 0.365]], 0.017); // seat bearer
    // a decorative scroll under the arm
    const scroll = new THREE.TorusGeometry(0.06, 0.011, 6, 18, Math.PI * 1.4).rotateY(Math.PI / 2).rotateX(0.6).translate(x, 0.53, 0.06);
    iron.push(scroll);
    for (const z of [0.21, -0.23]) iron.push(new THREE.BoxGeometry(0.06, 0.02, 0.09).translate(x, 0.01, z)); // feet
  }
  const tex = weatheredWoodTexture("#9a6f4c");
  const woodMat = new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 0.6, vertexColors: true, roughness: 0.78 });
  benchCache = { wood, iron: mergePlain(iron), woodMat };
  return benchCache;
}

// ------------------------------------------------------------------ bridge

let bridgeCache: { wood: THREE.BufferGeometry; woodMat: THREE.MeshStandardMaterial } | null = null;

/** The footbridge in its own frame: u (length) along z, across along x. */
export function bridgeModel() {
  if (bridgeCache) return bridgeCache;
  const rand = mulberry32(606);
  const yard = new Timberyard(rand);
  const L = BRIDGE.length;
  const W = BRIDGE.width;
  const at = (x: number, u: number, dy = 0) => new THREE.Vector3(x, bridgeDeckHeight(u) + dy, u);

  // decking: planks across, a finger's gap between, each laid a little out of true
  const n = Math.floor(L / 0.235);
  for (let i = 0; i <= n; i++) {
    const u = -L / 2 + (i / n) * L;
    const slope = Math.atan2(bridgeDeckHeight(u + 0.05) - bridgeDeckHeight(u - 0.05), 0.1);
    const g = new RoundedBoxGeometry(W + 0.18 + (rand() - 0.5) * 0.08, 0.055, 0.205, 1, 0.008);
    const m = new THREE.Matrix4()
      .makeRotationY((rand() - 0.5) * 0.025)
      .premultiply(new THREE.Matrix4().makeRotationX(-slope))
      .setPosition((rand() - 0.5) * 0.04, bridgeDeckHeight(u) - 0.035, u);
    yard.add(g, X, m, 0.92 + rand() * 0.12);
    g.dispose();
  }

  // three stringers under the deck, following the arch in short straight lengths
  const SEG = 14;
  for (const x of [-(W / 2 - 0.12), 0, W / 2 - 0.12]) {
    for (let i = 0; i < SEG; i++) {
      const u0 = -L / 2 - 0.1 + (i / SEG) * (L + 0.2);
      const u1 = -L / 2 - 0.1 + ((i + 1) / SEG) * (L + 0.2);
      strut(yard, at(x, u0, -0.15), at(x, u1, -0.15), 0.17, 0.085, 0.72);
    }
  }

  // posts, a lower rail and a handrail on each side
  const railX = W / 2 + 0.02;
  const POSTS = 5;
  for (const s of [-1, 1]) {
    for (let i = 0; i < POSTS; i++) {
      const u = -L / 2 + 0.1 + (i / (POSTS - 1)) * (L - 0.2);
      const base = bridgeDeckHeight(u);
      yard.beam(1.08, 0.095, 0.095, new THREE.Vector3(s * railX, base - 0.2 + 1.08 / 2, u), null, { tone: 0.8 });
      yard.beam(0.125, 0.03, 0.125, new THREE.Vector3(s * railX, base + 0.895, u), X, { tone: 0.8 }); // cap
    }
    for (let i = 0; i < SEG; i++) {
      const u0 = -L / 2 + 0.1 + (i / SEG) * (L - 0.2);
      const u1 = -L / 2 + 0.1 + ((i + 1) / SEG) * (L - 0.2);
      strut(yard, at(s * railX, u0, 0.83), at(s * railX, u1, 0.83), 0.06, 0.1, 0.95, 0.012);
      strut(yard, at(s * (railX + 0.005), u0, 0.42), at(s * (railX + 0.005), u1, 0.42), 0.07, 0.04, 0.85);
    }
  }
  const tex = weatheredWoodTexture("#8e7056");
  bridgeCache = {
    wood: yard.merge(),
    woodMat: new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 0.9, vertexColors: true, roughness: 0.9 }),
  };
  return bridgeCache;
}

// ------------------------------------------------------------------ lamp post

let lampCache: { iron: THREE.BufferGeometry; glass: THREE.BufferGeometry } | null = null;

/** A lamp post, 2.7 m to the finial; the lantern's glass is centred 2.3 m up. */
export function lampModel() {
  if (lampCache) return lampCache;
  // the column, turned: a stepped plinth, a fluted-looking collar, a tapering shaft, a cup for the lantern
  const profile: Array<[number, number]> = [
    [0.001, 0], [0.165, 0], [0.165, 0.045], [0.135, 0.065], [0.125, 0.095], [0.125, 0.16], [0.095, 0.2], [0.072, 0.26],
    [0.066, 0.32], [0.082, 0.335], [0.082, 0.37], [0.056, 0.39], [0.049, 0.6], [0.041, 1.86], [0.058, 1.885], [0.058, 1.925],
    [0.04, 1.95], [0.034, 2.0], [0.064, 2.08], [0.095, 2.125], [0.095, 2.14], [0.001, 2.14],
  ];
  const iron: THREE.BufferGeometry[] = [new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 20)];
  // lantern: base and top plates, four corner bars, a pyramid roof and a finial
  iron.push(new THREE.BoxGeometry(0.21, 0.025, 0.21).translate(0, 2.152, 0));
  iron.push(new THREE.BoxGeometry(0.23, 0.03, 0.23).translate(0, 2.455, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) iron.push(new THREE.BoxGeometry(0.018, 0.3, 0.018).translate(sx * 0.091, 2.3, sz * 0.091));
  // glazing bars across the middle of each pane
  for (const s of [-1, 1]) {
    iron.push(new THREE.BoxGeometry(0.18, 0.01, 0.01).translate(0, 2.3, s * 0.088));
    iron.push(new THREE.BoxGeometry(0.01, 0.01, 0.18).translate(s * 0.088, 2.3, 0));
  }
  iron.push(new THREE.ConeGeometry(0.175, 0.15, 4, 1).rotateY(Math.PI / 4).translate(0, 2.545, 0));
  iron.push(new THREE.CylinderGeometry(0.03, 0.04, 0.03, 10).translate(0, 2.63, 0));
  iron.push(new THREE.SphereGeometry(0.026, 10, 8).translate(0, 2.665, 0));
  iron.push(new THREE.ConeGeometry(0.011, 0.06, 8).translate(0, 2.715, 0));
  lampCache = { iron: mergePlain(iron), glass: new THREE.BoxGeometry(0.168, 0.28, 0.168).translate(0, 2.3, 0) };
  return lampCache;
}
