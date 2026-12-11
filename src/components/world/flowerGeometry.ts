/**
 * Wildflower models, each one mesh (stem, leaves and flower) in real sizes:
 * - cosmos: eight broad petals with toothed tips round a golden disc
 * - tulip: a cup of six egg-shaped petals over broad, arching leaves
 * - spike: a lavender/salvia spire of small florets
 * - daisy: a low flower of many slender white rays round a domed eye
 *
 * Every vertex carries `aTint`: 1 where the per-instance petal colour applies,
 * 0 for the greens and the flower's eye, which keep their own colour
 * (see `flowerMaterial`).
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { mulberry32, lerp } from "@/lib/math";
import { taperedTube } from "@/components/character/geometry";
import { applyWind } from "./wind";

export type FlowerSpecies = "cosmos" | "tulip" | "spike" | "daisy";
export const FLOWER_SPECIES: FlowerSpecies[] = ["cosmos", "tulip", "spike", "daisy"];

type RGB = [number, number, number];

/** Give a geometry flat-or-computed vertex colours and a tint flag, ready to merge. */
function finish(g: THREE.BufferGeometry, color: RGB | ((p: THREE.Vector3, i: number) => RGB), tint: number) {
  const ng = g.index ? g.toNonIndexed() : g;
  if (ng !== g) g.dispose();
  ng.deleteAttribute("uv");
  const pos = ng.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const tints = new Float32Array(pos.count).fill(tint);
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    colors.set(typeof color === "function" ? color(p, i) : color, i * 3);
  }
  ng.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  ng.setAttribute("aTint", new THREE.BufferAttribute(tints, 1));
  return ng;
}

interface StripOpts {
  len: number;
  /** Half width at its widest. */
  halfWidth: number;
  /** Half-width along the strip, 0..1 of halfWidth, for u in 0..1. */
  profile: (u: number) => number;
  /** Edges raised (cup > 0) or a folded midrib (cup < 0), in multiples of the local half-width. */
  cup?: number;
  /** Curls the tip up (> 0) or down (< 0), in metres at the tip. */
  bend?: number;
  /** Offsets of the tip row along the strip (length segW+1), in multiples of len: teeth and notches. */
  tip?: number[];
  segL?: number;
  segW?: number;
}

/**
 * A petal or leaf lying along +x from the origin, face up (+y). The colour
 * function is given u (0 base .. 1 tip) as p.x / len.
 */
function strip(o: StripOpts) {
  const segL = o.segL ?? 5;
  const segW = o.segW ?? 4;
  const g = new THREE.PlaneGeometry(1, 1, segL, segW);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) + 0.5;
    const v = pos.getY(i) * 2; // -1..1 across
    const w = o.halfWidth * o.profile(u);
    const col = Math.round(((v + 1) / 2) * segW);
    const tipOff = o.tip && u > 0.999 ? o.tip[col] * o.len : 0;
    const lift = (o.cup ?? 0) * (o.cup! < 0 ? Math.abs(v) : v * v) * w + (o.bend ?? 0) * u * u;
    // same handedness as rotateX(-PI/2): the face points up
    pos.setXYZ(i, u * o.len + tipOff, lift, -v * w);
  }
  g.computeVertexNormals();
  return g;
}

/** Place a part: tilt it up by `tilt` from the horizontal, turn it to azimuth `az`, move it to `at`. */
function place(g: THREE.BufferGeometry, tilt: number, az: number, at: THREE.Vector3) {
  g.rotateZ(tilt);
  g.rotateY(az);
  g.translate(at.x, at.y, at.z);
  return g;
}

const GREEN: RGB = [0.36, 0.55, 0.26];
const leafColor = (len: number, light: number) => (p: THREE.Vector3): RGB => {
  const u = Math.min(1, Math.hypot(p.x, p.z) / len);
  return [lerp(0.3, 0.46, u) * light, lerp(0.5, 0.66, u) * light, lerp(0.22, 0.3, u) * light];
};

/** A gently curved stem from the ground to `top`. */
function stem(top: THREE.Vector3, r0: number, r1: number, rand: () => number) {
  const mid = new THREE.Vector3(top.x * 0.3 + (rand() - 0.5) * 0.02, top.y * 0.5, top.z * 0.3 + (rand() - 0.5) * 0.02);
  const g = taperedTube(new THREE.CatmullRomCurve3([new THREE.Vector3(0, -0.01, 0), mid, top]), 6, 4, r0, r1);
  return finish(g, GREEN, 0);
}

/** A leaf growing from height `y` on the stem, toward `az`. */
function leaf(len: number, halfWidth: number, y: number, az: number, tilt: number, bend: number, light = 1) {
  const g = strip({ len, halfWidth, profile: (u) => Math.pow(Math.sin(Math.PI * Math.min(u, 0.999) ** 0.8), 0.9), cup: -0.35, bend, segL: 6, segW: 2 });
  const shaped = finish(g, leafColor(len, light), 0);
  return place(shaped, tilt, az, new THREE.Vector3(0, y, 0));
}

/** Rotate a flower head (built facing +y at the origin) to face `tilt` off vertical, and move it to the stem tip. */
function mountHead(parts: THREE.BufferGeometry[], tilt: number, top: THREE.Vector3) {
  for (const p of parts) {
    p.rotateX(tilt);
    p.translate(top.x, top.y, top.z);
  }
  return parts;
}

function cosmos(rand: () => number) {
  const top = new THREE.Vector3(0.02, 0.42, 0.015);
  const parts = [stem(top, 0.0045, 0.0025, rand)];
  // fine, narrow leaves
  for (let i = 0; i < 3; i++) parts.push(leaf(0.09, 0.006, 0.08 + i * 0.09, i * 2.3, 0.5, -0.02));
  const head: THREE.BufferGeometry[] = [];
  const N = 8;
  for (let i = 0; i < N; i++) {
    const len = 0.058 * (0.94 + rand() * 0.12);
    const g = strip({
      len,
      halfWidth: 0.017,
      // wedge-shaped: narrow at the eye, broad at the toothed end
      profile: (u) => (0.32 + 0.68 * Math.sqrt(u)) * (1 - Math.pow(u, 8) * 0.25),
      cup: 0.15,
      bend: -0.004,
      tip: [-0.08, 0, -0.07, 0, -0.08],
    });
    const c = finish(g, (p) => {
      const u = p.x / len;
      const k = lerp(0.72, 1.04, Math.min(1, u * 2.2)); // a deeper flush round the eye
      return [k, k, k];
    }, 1);
    head.push(place(c, 0.12, (i / N) * Math.PI * 2 + (rand() - 0.5) * 0.12, new THREE.Vector3(0, 0.003, 0)));
  }
  const disc = new THREE.SphereGeometry(0.014, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2);
  disc.scale(1, 0.55, 1);
  head.push(finish(disc, (p) => (p.y > 0.004 ? [0.95, 0.68, 0.12] : [0.8, 0.5, 0.08]), 0));
  parts.push(...mountHead(head, 0.45, top));
  return parts;
}

function tulip(rand: () => number) {
  const top = new THREE.Vector3(0.01, 0.34, 0);
  const parts = [stem(top, 0.0065, 0.005, rand)];
  // two broad leaves clasping the stem low down, arching out
  parts.push(leaf(0.19, 0.028, 0.02, 0.3, 1.2, -0.09, 0.95));
  parts.push(leaf(0.16, 0.024, 0.05, 3.5, 1.15, -0.07, 1.02));
  const head: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const inner = i % 2 === 1;
    const len = inner ? 0.065 : 0.07;
    const g = strip({
      len,
      halfWidth: 0.025,
      // egg-shaped
      profile: (u) => Math.pow(Math.sin(Math.PI * Math.min(u, 0.999) ** 0.85), 0.7),
      cup: 0.9,
      bend: 0.008, // tips curve in toward the middle of the cup
      segL: 6,
    });
    const c = finish(g, (p) => {
      const u = p.x / len;
      const k = lerp(0.78, 1.04, Math.min(1, u * 1.6));
      return [k, k, k];
    }, 1);
    // petals stand nearly upright round the cup
    head.push(place(c, inner ? 1.2 : 1.1, (i / 6) * Math.PI * 2 + (inner ? 0.12 : 0), new THREE.Vector3(0, 0, 0)));
  }
  parts.push(...mountHead(head, 0.06, top));
  return parts;
}

function spike(rand: () => number) {
  const top = new THREE.Vector3(0.01, 0.4, 0.01);
  const parts = [stem(top, 0.004, 0.0025, rand)];
  for (let i = 0; i < 4; i++) parts.push(leaf(0.1, 0.007, 0.02 + i * 0.03, i * 1.7 + 0.4, 0.75, -0.03, 0.92));
  // florets in a spiral up the top of the stem, smaller toward the tip
  const N = 26;
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    const y = top.y - 0.14 + t * 0.15;
    const a = i * 2.4;
    const r = 0.0085 * (1 - t * 0.55);
    const s = 0.009 * (1 - t * 0.5);
    const f = new THREE.IcosahedronGeometry(s, 0);
    f.scale(1, 1.35, 1);
    f.rotateZ(0.6);
    f.rotateY(-a);
    f.translate(top.x * (y / top.y) + Math.cos(a) * r, y, top.z * (y / top.y) + Math.sin(a) * r);
    const k = 0.82 + rand() * 0.24;
    // the lowest florets fade a little, like a spire opening from the bottom
    parts.push(finish(f, [k * lerp(0.9, 1, t), k * lerp(0.9, 1, t), k], 1));
  }
  return parts;
}

function daisy(rand: () => number) {
  const top = new THREE.Vector3(0.01, 0.17, 0);
  const parts = [stem(top, 0.0025, 0.0018, rand)];
  // a rosette of spoon-shaped leaves at the foot
  for (let i = 0; i < 5; i++) {
    parts.push(leaf(0.06, 0.011, 0.004, i * 1.26 + rand() * 0.3, 0.25, -0.01, 0.9));
  }
  const head: THREE.BufferGeometry[] = [];
  const N = 18;
  for (let i = 0; i < N; i++) {
    const len = 0.027 * (0.9 + rand() * 0.2);
    const g = strip({ len, halfWidth: 0.003, profile: (u) => 0.5 + 0.5 * Math.sin(Math.PI * Math.min(u, 0.999) ** 0.6), cup: 0.2, bend: 0.002, segL: 3, segW: 2 });
    const c = finish(g, (p) => {
      // pink-tipped rays, as on lawn daisies, through the instance tint
      const u = p.x / len;
      return u > 0.85 ? [1, 0.86, 0.9] : [1, 1, 1];
    }, 1);
    head.push(place(c, 0.08, (i / N) * Math.PI * 2, new THREE.Vector3(0, 0.002, 0)));
  }
  const eye = new THREE.SphereGeometry(0.007, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2);
  eye.scale(1, 0.7, 1);
  head.push(finish(eye, [1, 0.74, 0.1], 0));
  parts.push(...mountHead(head, 0.25, top));
  return parts;
}

const BUILDERS: Record<FlowerSpecies, (rand: () => number) => THREE.BufferGeometry[]> = { cosmos, tulip, spike, daisy };

/** The merged model of one species. */
export function flowerGeometry(species: FlowerSpecies) {
  const parts = BUILDERS[species](mulberry32(species.length * 97 + 11));
  const g = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  g.computeBoundingSphere();
  return g;
}

/**
 * Flower material: vertex colours times the instance's petal colour where
 * `aTint` is 1. Thin petals and leaves are drawn from both sides. Swaying in
 * the wind and bending out of the player's way.
 */
export function flowerMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aTint;")
      // three's color_vertex chunk, with the instance colour applied only where aTint is 1
      // (the chunk is still an #include at this point, so it is replaced whole)
      .replace(
        "#include <color_vertex>",
        `vColor = vec4(1.0);
#ifdef USE_COLOR
  vColor.rgb *= color;
#endif
#ifdef USE_INSTANCING_COLOR
  vColor.rgb *= mix(vec3(1.0), instanceColor.rgb, aTint);
#endif`,
      );
  };
  m.customProgramCacheKey = () => "flower-tint";
  return applyWind(m, 30, 0, 0.3, 0.75);
}
