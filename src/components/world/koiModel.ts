/**
 * Koi: body and fin geometry, painted skins for the classic varieties, and a
 * material that swims. Everything is built at unit body length; each fish is
 * scaled to its own size.
 *
 * Fish space: the head points along +x, up is +y and the fish's left is +z.
 * The snout is at x = SNOUT and the base of the tail at x = SNOUT - 0.9.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { mulberry32, lerp, smoothstep, clamp, fbm } from "@/lib/math";

const SNOUT = 0.42;
/** Length along the body (0 = snout, 0.9 = base of the tail) to fish-space x. */
const xAt = (s: number) => SNOUT - s;

// half-width (side to side) and half-height of the body along its length: a
// deep, rounded koi with a broad head and a narrow tail stalk
const HALF_W: Array<[number, number]> = [
  [0, 0.004], [0.02, 0.03], [0.06, 0.056], [0.14, 0.079], [0.26, 0.091], [0.42, 0.087],
  [0.58, 0.067], [0.72, 0.043], [0.82, 0.025], [0.88, 0.019], [0.9, 0.004],
];
const HALF_H: Array<[number, number]> = [
  [0, 0.004], [0.02, 0.034], [0.06, 0.063], [0.14, 0.094], [0.26, 0.11], [0.42, 0.106],
  [0.58, 0.083], [0.72, 0.055], [0.82, 0.033], [0.88, 0.027], [0.9, 0.004],
];
function table(t: Array<[number, number]>, s: number) {
  if (s <= t[0][0]) return t[0][1];
  for (let i = 0; i < t.length - 1; i++) {
    const [s0, v0] = t[i];
    const [s1, v1] = t[i + 1];
    if (s <= s1) {
      const k = (s - s0) / (s1 - s0);
      return lerp(v0, v1, k * k * (3 - 2 * k));
    }
  }
  return t[t.length - 1][1];
}
/** Centre line height: the belly hangs a little lower than the back rises. */
const centreY = (s: number) => -0.12 * table(HALF_H, s);
/** Height of the back along the body. */
const backY = (s: number) => centreY(s) + table(HALF_H, s);

/**
 * The body as a lofted tube of elliptical rings. UV: u along the body (0 at the
 * snout), v round it, starting and ending under the belly so the seam is hidden.
 */
export function koiBodyGeometry() {
  const RINGS = 48;
  const RADIAL = 28;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= RINGS; i++) {
    // more rings round the head, where the shape changes fastest
    const s = 0.9 * Math.pow(i / RINGS, 1.15);
    const w = table(HALF_W, s);
    const h = table(HALF_H, s);
    const cy = centreY(s);
    for (let j = 0; j <= RADIAL; j++) {
      const phi = (j / RADIAL) * Math.PI * 2;
      // slightly squarer than an ellipse across the back, as a fish is
      const c = -Math.cos(phi);
      const sn = Math.sin(phi);
      const sq = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), 0.9);
      pos.push(xAt(s), cy + h * sq(c), w * sq(sn));
      uv.push(s / 0.9, j / RADIAL);
    }
  }
  for (let i = 0; i < RINGS; i++) {
    for (let j = 0; j < RADIAL; j++) {
      const a = i * (RADIAL + 1) + j;
      const b = a + RADIAL + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // the winding above faces inward on one side of the seam convention; make every normal point out
  const n = g.attributes.normal as THREE.BufferAttribute;
  const p = g.attributes.position as THREE.BufferAttribute;
  let inward = 0;
  for (let i = 0; i < n.count; i++) {
    const s = clamp(SNOUT - p.getX(i), 0, 0.9);
    inward += n.getY(i) * (p.getY(i) - centreY(s)) + n.getZ(i) * p.getZ(i) < 0 ? 1 : 0;
  }
  if (inward > n.count / 2) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  g.setAttribute("aFlap", new THREE.Float32BufferAttribute(new Float32Array(p.count), 1));
  g.setAttribute("aPaddle", new THREE.Float32BufferAttribute(new Float32Array(p.count), 1));
  return g;
}

/**
 * A fin as a fan of rays from `base[i]` out to `edge[i]`, so the texture's u runs
 * along the rays (root to edge) and v across them. `paddle` marks the paired
 * fins (+1 left, -1 right), which scull on their own.
 */
function fin(base: THREE.Vector3[], edge: THREE.Vector3[], paddle = 0, rings = 4) {
  const pos: number[] = [];
  const uv: number[] = [];
  const flap: number[] = [];
  const pad: number[] = [];
  const idx: number[] = [];
  const p = new THREE.Vector3();
  const n = base.length;
  for (let i = 0; i < n; i++) {
    for (let r = 0; r <= rings; r++) {
      const t = r / rings;
      p.copy(base[i]).lerp(edge[i], t);
      pos.push(p.x, p.y, p.z);
      uv.push(t, i / (n - 1));
      flap.push(t);
      pad.push(paddle);
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let r = 0; r < rings; r++) {
      const a = i * (rings + 1) + r;
      const b = a + rings + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("aFlap", new THREE.Float32BufferAttribute(flap, 1));
  g.setAttribute("aPaddle", new THREE.Float32BufferAttribute(pad, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A paired fin (pectoral or pelvic): a rounded paddle angled back, out and down. */
function pairedFin(s: number, length: number, width: number, drop: number, side: number) {
  const w = table(HALF_W, s);
  const root = new THREE.Vector3(xAt(s), centreY(s) - table(HALF_H, s) * drop, side * w * 0.82);
  const out = new THREE.Vector3(-0.62, -0.32, side * 0.72).normalize();
  const along = new THREE.Vector3(1, 0, 0);
  const base: THREE.Vector3[] = [];
  const edge: THREE.Vector3[] = [];
  const K = 9;
  for (let k = 0; k <= K; k++) {
    const th = (k / K) * Math.PI;
    // a short root along the body, a broad rounded blade
    base.push(root.clone().addScaledVector(along, Math.cos(th) * width * 0.18));
    edge.push(
      root
        .clone()
        .addScaledVector(out, length * (0.55 + 0.45 * Math.sin(th)))
        .addScaledVector(along, Math.cos(th) * width * 0.5 - Math.sin(th) * width * 0.25),
    );
  }
  return fin(base, edge, side);
}

/** A fin standing on the back (dorsal, dir 1) or under the belly (anal, dir -1). */
function keelFin(s0: number, s1: number, h0: number, h1: number, dir: 1 | -1) {
  const base: THREE.Vector3[] = [];
  const edge: THREE.Vector3[] = [];
  const K = 10;
  for (let k = 0; k <= K; k++) {
    const t = k / K;
    const s = lerp(s0, s1, t);
    const y = dir > 0 ? backY(s) - 0.006 : centreY(s) - table(HALF_H, s) + 0.006;
    const h = lerp(h0, h1, Math.pow(t, 0.8)) * Math.sin(Math.PI * Math.min(1, t * 1.6 + 0.12)) + 0.004;
    base.push(new THREE.Vector3(xAt(s), y, 0));
    // rays slant back toward the tail
    edge.push(new THREE.Vector3(xAt(s) - h * 0.45, y + dir * h, 0));
  }
  return fin(base, edge);
}

/** The broad, softly forked tail. */
function tailFin() {
  const root = new THREE.Vector3(xAt(0.84), centreY(0.84), 0);
  const outline: Array<[number, number]> = [
    [-0.44, 0.03], [-0.52, 0.09], [-0.6, 0.13], [-0.67, 0.14], [-0.69, 0.11], [-0.655, 0.055], [-0.625, 0.0],
    [-0.655, -0.05], [-0.685, -0.1], [-0.665, -0.13], [-0.6, -0.12], [-0.52, -0.085], [-0.44, -0.028],
  ];
  const base = outline.map(([, y]) => root.clone().setY(root.y + y * 0.2));
  // a little fuller than the outline: koi have generous, flowing tails
  const edge = outline.map(([x, y]) => new THREE.Vector3(root.x + (x - root.x) * 1.15, root.y + y * 1.2, 0));
  return fin(base, edge, 0, 6);
}

/** All the fins of a koi, merged. */
export function koiFinGeometry() {
  const parts = [
    tailFin(),
    keelFin(0.32, 0.66, 0.075, 0.03, 1),
    keelFin(0.7, 0.8, 0.04, 0.02, -1),
    pairedFin(0.2, 0.15, 0.085, 0.55, 1),
    pairedFin(0.2, 0.15, 0.085, 0.55, -1),
    pairedFin(0.5, 0.07, 0.04, 0.85, 1),
    pairedFin(0.5, 0.07, 0.04, 0.85, -1),
  ];
  const g = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  return g;
}

// ---------------------------------------------------------------------------
// skins

export type KoiVariety = "kohaku" | "tancho" | "sanke" | "showa" | "ogon" | "platinum" | "chagoi";

const SHIRO = new THREE.Color("#f4f0e8"); // white ground
const HI = new THREE.Color("#d63a1c"); // red
const SUMI = new THREE.Color("#151210"); // black
const GOLD = new THREE.Color("#e9a73a");
const PLATINUM = new THREE.Color("#ece9e1");
const CHA = new THREE.Color("#b8864f");

export interface KoiSkin {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  fins: THREE.CanvasTexture;
  metalness: number;
}

/**
 * Paint a koi's skin. The pattern is laid out in body units (so blotches keep
 * their shape round the body) and lives mostly on the back, as on real koi,
 * with the overlapping scales picked out over everything but the head.
 */
export function paintKoi(variety: KoiVariety, seed: number): KoiSkin {
  const W = 512;
  const H = 256;
  const rand = mulberry32(seed);
  const ox = rand() * 100;
  const oy = rand() * 100;
  const mk = () => {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    return c;
  };
  const colCanvas = mk();
  const bumpCanvas = mk();
  const cctx = colCanvas.getContext("2d")!;
  const bctx = bumpCanvas.getContext("2d")!;
  const img = cctx.createImageData(W, H);
  const bimg = bctx.createImageData(W, H);
  const col = new THREE.Color();
  const tmp = new THREE.Color();
  const CIRC = 0.55; // roughly the girth, in body lengths
  for (let py = 0; py < H; py++) {
    const v = (py + 0.5) / H;
    const top = Math.cos((v - 0.5) * Math.PI * 2); // 1 along the back, -1 under the belly
    const ay = (v - 0.5) * CIRC;
    for (let px = 0; px < W; px++) {
      const u = (px + 0.5) / W;
      const ax = u * 0.9;
      const dorsal = smoothstep(-0.3, 0.35, top);
      const blot = fbm(ax * 7 + ox, ay * 7 + oy, 4);
      const head = 1 - smoothstep(0.1, 0.2, ax);
      const tailEnd = smoothstep(0.74, 0.84, ax);
      // red: big blotches on the back, a clean white tail stalk
      let hiMask = smoothstep(0.47, 0.51, blot * dorsal + head * 0.12) * (1 - tailEnd);
      const spots = fbm(ax * 18 + oy, ay * 18 + ox, 3);
      let sumiMask = 0;
      let ground = SHIRO;
      if (variety === "tancho") {
        // one round red spot on the head, nothing else
        hiMask = 1 - smoothstep(0.034, 0.04, Math.hypot(ax - 0.09, ay));
      } else if (variety === "sanke") {
        sumiMask = smoothstep(0.66, 0.7, spots) * smoothstep(-0.1, 0.4, top) * smoothstep(0.18, 0.24, ax) * (1 - tailEnd * 0.5);
      } else if (variety === "showa") {
        // black ground wrapping round the body, broken by white, with red over the back
        ground = SUMI;
        const white = smoothstep(0.5, 0.54, fbm(ax * 5 + oy, ay * 5 + ox, 4) + (top < -0.4 ? 0.12 : 0));
        tmp.copy(SUMI).lerp(SHIRO, white);
        ground = tmp.clone();
        hiMask *= 0.95;
      } else if (variety === "ogon" || variety === "platinum" || variety === "chagoi") {
        hiMask = 0;
        ground = variety === "ogon" ? GOLD : variety === "platinum" ? PLATINUM : CHA;
      }
      col.copy(ground);
      if (variety === "ogon" || variety === "chagoi") {
        // darker along the back, paler under the belly
        col.multiplyScalar(lerp(1.12, 0.86, smoothstep(-0.8, 0.9, top)));
      }
      col.lerp(HI, hiMask);
      col.lerp(SUMI, sumiMask);
      if (variety !== "showa" && top < -0.5) col.lerp(SHIRO, 0.25); // pale belly
      // scales: rows of overlapping scales, their rear edges outlined
      const P = 0.018;
      const Q = 0.015;
      const row = Math.floor(ay / Q + 1000);
      const fx = (((ax + (row % 2) * P * 0.5) / P) % 1 + 1) % 1;
      const fy = (((ay / Q) % 1) + 1) % 1 - 0.5;
      const e = Math.hypot((fx - 0.25) / 0.8, fy);
      const ring = smoothstep(0.38, 0.46, e) * (1 - smoothstep(0.5, 0.58, e));
      const scaled = smoothstep(0.13, 0.2, ax);
      const edgeDark = variety === "chagoi" ? 0.18 : variety === "ogon" || variety === "platinum" ? -0.12 : 0.05;
      col.multiplyScalar(1 - ring * edgeDark * scaled);
      // eyes: dark, with a golden ring, high on each side of the head
      const eye = Math.hypot((ax - 0.072) * 1.1, Math.abs(ay) - 0.098);
      if (eye < 0.017) {
        col.copy(eye < 0.011 ? SUMI : tmp.set("#8a6a2c"));
        if (Math.hypot(ax - 0.068, Math.abs(ay) - 0.104) < 0.0035) col.set("#ffffff");
      }
      const k = (py * W + px) * 4;
      img.data[k] = clamp(col.r, 0, 1) * 255;
      img.data[k + 1] = clamp(col.g, 0, 1) * 255;
      img.data[k + 2] = clamp(col.b, 0, 1) * 255;
      img.data[k + 3] = 255;
      // relief: each scale a shallow dome
      const b = 128 + (scaled * (1 - Math.min(1, e / 0.5)) * 34 - ring * 16 * scaled);
      bimg.data[k] = bimg.data[k + 1] = bimg.data[k + 2] = b;
      bimg.data[k + 3] = 255;
    }
  }
  cctx.putImageData(img, 0, 0);
  bctx.putImageData(bimg, 0, 0);

  // fins: fine rays, more see-through toward the edge
  const fc = document.createElement("canvas");
  fc.width = 128;
  fc.height = 128;
  const fctx = fc.getContext("2d")!;
  const finCol =
    variety === "ogon" ? "#efb54e" : variety === "platinum" ? "#f1efe8" : variety === "chagoi" ? "#9e7650" : "#f3efe8";
  const grad = fctx.createLinearGradient(0, 0, 128, 0);
  grad.addColorStop(0, finCol);
  grad.addColorStop(1, finCol);
  fctx.fillStyle = grad;
  fctx.fillRect(0, 0, 128, 128);
  const fimg = fctx.getImageData(0, 0, 128, 128);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const t = x / 127; // root to edge
      const ray = 0.5 + 0.5 * Math.cos((y / 127) * Math.PI * 2 * 16);
      const k = (y * 128 + x) * 4;
      let dark = ray * 0.18 * (1 - t * 0.5);
      // showa have black at the root of the fins, sanke a few black stripes
      if (variety === "showa") dark = Math.max(dark, 1 - smoothstep(0.25, 0.5, t));
      if (variety === "sanke" && Math.abs(Math.sin((t + 0.1) * 9)) > 0.93) dark = Math.max(dark, 0.8);
      fimg.data[k] *= 1 - dark;
      fimg.data[k + 1] *= 1 - dark;
      fimg.data[k + 2] *= 1 - dark;
      // ragged, see-through edge
      const edge = 1 - smoothstep(0.86, 1, t + (Math.sin(y * 0.9) * 0.5 + 0.5) * 0.06);
      fimg.data[k + 3] = 255 * lerp(0.92, 0.42, t) * edge;
    }
  }
  fctx.putImageData(fimg, 0, 0);

  const map = new THREE.CanvasTexture(colCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const bump = new THREE.CanvasTexture(bumpCanvas);
  const fins = new THREE.CanvasTexture(fc);
  fins.colorSpace = THREE.SRGBColorSpace;
  return { map, bump, fins, metalness: variety === "ogon" ? 0.55 : variety === "platinum" ? 0.45 : 0.04 };
}

// ---------------------------------------------------------------------------
// the swimming, underwater material

export interface SwimUniforms {
  uTime: { value: number };
  /** Phase of the tail beat, advanced on the CPU so the beat can speed up and slow down smoothly. */
  uPhase: { value: number };
  /** Tail beat amplitude, in body lengths. */
  uAmp: { value: number };
  /** Bend of the whole body into a turn. */
  uBend: { value: number };
  uWaterLevel: { value: number };
  uWaterColor: { value: THREE.Color };
}

/**
 * Bend the fish along its length as it swims (the head barely moves, the tail
 * sweeps), scull the paired fins, and colour it as seen through water: tinted
 * toward the water with depth, with moving caustics across the back.
 */
export function makeSwimming(material: THREE.MeshPhysicalMaterial, u: SwimUniforms, key: string) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uTime;
uniform float uPhase;
uniform float uAmp;
uniform float uBend;
attribute float aFlap;
attribute float aPaddle;
varying vec3 vKoiWorld;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
{
  float s = clamp(${SNOUT.toFixed(2)} - position.x, 0.0, 1.2);
  // a travelling wave, growing toward the tail
  float env = 0.1 + 0.9 * s * s;
  transformed.z += uAmp * env * sin(s * 5.5 - uPhase);
  // the whole body curves into a turn, head and tail to the inside
  float c = s - 0.42;
  transformed.z += uBend * c * c;
  // the paired fins scull gently, out and back
  float scull = sin(uTime * 2.6 + aPaddle * 1.3) * aFlap * abs(aPaddle);
  transformed.z += aPaddle * scull * 0.02;
  transformed.y += scull * 0.012;
}
vKoiWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uTime;
uniform float uWaterLevel;
uniform vec3 uWaterColor;
varying vec3 vKoiWorld;
float koiCaustic(vec2 p, float t) {
  vec2 q = p * 3.2;
  float c = sin(q.x + t * 0.9 + sin(q.y * 1.3 + t * 0.7)) * sin(q.y * 1.1 - t * 0.8 + sin(q.x * 0.9 - t * 0.5));
  return pow(abs(c), 3.0);
}`,
      )
      .replace(
        "#include <opaque_fragment>",
        `{
  float under = max(uWaterLevel - vKoiWorld.y, 0.0);
  float murk = clamp(0.06 + under * 0.9, 0.0, 0.6);
  outgoingLight += koiCaustic(vKoiWorld.xz, uTime) * 0.16 * (1.0 - murk) * diffuseColor.rgb;
  outgoingLight = mix(outgoingLight, uWaterColor * 0.55, murk);
}
#include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => `koi-${key}`;
  return material;
}
