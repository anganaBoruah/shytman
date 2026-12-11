/**
 * Hair built from strand cards: curved ribbons carrying a painted texture of
 * many fine strands with ragged, see-through tips, layered over a dark scalp.
 * Cards start at a soft side part, follow the skull and fall in loose waves to
 * the shoulder blades. A few pieces frame the face, and a side-swept front
 * section sweeps across the forehead.
 *
 * The sway is done in the vertex shader. Everything below the nape bends from
 * there, so the crown stays put on the skull while the lengths swing.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { mulberry32, lerp, smoothstep, clamp } from "@/lib/math";
import { HEAD } from "./face";
import type { MeshFn } from "./geometry";

export interface HairLook {
  hair: string;
  hairHighlight: string;
}

export interface Hair {
  /** Swing angles (x = back/forth, y = side to side) for the back and the face-framing hair. */
  swing: { back: THREE.Vector2; front: THREE.Vector2 };
}

/** Height (head space) below which the hair swings. */
const PIVOT_Y = 0.098;
const PART_X = 0.024;

function strandTexture(look: HairLook) {
  const W = 128;
  const H = 512;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  const rand = mulberry32(77);
  const base = new THREE.Color(look.hair);
  const hi = new THREE.Color(look.hairHighlight);
  // a dense core, fading out toward the card's edges and its tip
  const img = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      // solid for most of the length, so the cards read as one mass of hair; only the tips thin out
      const a = 0.95 * smoothstep(0, 0.22, u) * smoothstep(1, 0.78, u) * (1 - smoothstep(0.76, 0.97, v));
      const k = (y * W + x) * 4;
      img.data[k] = base.r * 255;
      img.data[k + 1] = base.g * 255;
      img.data[k + 2] = base.b * 255;
      img.data[k + 3] = a * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // individual strands, some lighter, ending at ragged lengths
  const tmp = new THREE.Color();
  for (let i = 0; i < 340; i++) {
    const x0 = rand() * W;
    const end = H * (0.8 + rand() * 0.2);
    const ph = rand() * Math.PI * 2;
    const drift = (rand() - 0.5) * 0.02;
    tmp.copy(base).lerp(hi, Math.pow(rand(), 1.6));
    if (rand() < 0.08) tmp.lerp(new THREE.Color("#6b4632"), 0.5);
    ctx.strokeStyle = `#${tmp.getHexString()}`;
    ctx.globalAlpha = 0.45 + rand() * 0.5;
    ctx.lineWidth = 0.6 + rand() * 1.1;
    ctx.beginPath();
    ctx.moveTo(x0, 0);
    for (let y = 12; y <= end; y += 12) ctx.lineTo(x0 + Math.sin(y * 0.012 + ph) * 2.2 + drift * y, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false; // canvas top = root (v = 0)
  tex.anisotropy = 4;
  return tex;
}

const C = new THREE.Vector3(HEAD.cx, HEAD.cy, HEAD.cz);
const onSkull = (d: THREE.Vector3, off: number) =>
  new THREE.Vector3(C.x + d.x * (HEAD.rx + off), C.y + d.y * (HEAD.ry + off), C.z + d.z * (HEAD.rz + off));
/** Unit direction at polar angle `theta` from the crown and azimuth `a` (0 = back, ±PI = face). */
const dirAt = (theta: number, a: number) =>
  new THREE.Vector3(Math.sin(theta) * Math.sin(a), Math.cos(theta), -Math.sin(theta) * Math.cos(a));
/** Root on the side part; `zFrac` slides it from the back of the part (-) to the front (+). */
function partRoot(zFrac: number, off: number) {
  const x = PART_X / (HEAD.rx + off);
  const z = clamp(zFrac, -0.85, 0.66);
  return new THREE.Vector3(x, Math.sqrt(Math.max(0, 1 - x * x - z * z)), z);
}

/**
 * Her upper back and shoulders in head space (rig at rest), from the jacket's
 * profile: half-width of the torso at height y. The back is that oval squashed
 * to 0.78 in depth, centred a touch behind the head.
 */
const TORSO: Array<[number, number]> = [
  [-0.042, 0.078], [-0.048, 0.104], [-0.066, 0.146], [-0.097, 0.166], [-0.132, 0.169],
  [-0.172, 0.174], [-0.212, 0.171], [-0.272, 0.16], [-0.35, 0.153],
];
function torsoHalfWidth(y: number) {
  if (y > TORSO[0][0]) return 0;
  for (let i = 0; i < TORSO.length - 1; i++) {
    const [y0, r0] = TORSO[i];
    const [y1, r1] = TORSO[i + 1];
    if (y >= y1) return lerp(r0, r1, (y0 - y) / (y0 - y1));
  }
  return TORSO[TORSO.length - 1][1];
}
/** Back surface z of the body at (x, y): the neck above the shoulders, the jacket below. */
function backZ(x: number, y: number) {
  const r = torsoHalfWidth(y);
  const torso = r > Math.abs(x) ? -0.007 - 0.78 * Math.sqrt(r * r - x * x) : Infinity;
  const neck = Math.abs(x) < 0.05 && y < 0.02 ? -0.052 : Infinity;
  return Math.min(torso, neck);
}
/** Front surface z of her shoulders and chest at (x, y), lapels included. */
function frontZ(x: number, y: number) {
  const r = torsoHalfWidth(y);
  if (r === 0) return -Infinity;
  const rl = r + 0.01;
  return rl > Math.abs(x) ? -0.007 + 0.78 * Math.sqrt(rl * rl - x * x) : -Infinity;
}

/**
 * Lean a hanging strand off the body, out along +z (`dir` 1) or -z (-1): every
 * point stays `clearance` clear of `surface` at and below it, so the strand
 * bends round her shoulders no steeper than `slope` (dz per unit of drop).
 */
function liftOff(
  pts: THREE.Vector3[], clearance: number, dir: 1 | -1, slope: number, surface: (x: number, y: number) => number,
) {
  for (let i = 0; i < pts.length; i++) {
    let z = pts[i].z * dir;
    for (let j = i; j < pts.length; j++) {
      const s = surface(pts[j].x, pts[j].y) * dir;
      z = Math.max(z, s + clearance - (pts[i].y - pts[j].y) * slope);
    }
    pts[i].z = z * dir;
  }
}

/** Path for a card that falls down the back or sides, resting on the upper back. */
function backPath(a: number, length: number, off: number, rand: () => number) {
  const pts: THREE.Vector3[] = [];
  const root = partRoot(-Math.cos(a) * 0.8, off);
  // leave the skull where it's widest at the back, a little lower round the sides
  const end = dirAt(lerp(1.6, 1.72, smoothstep(0.9, 1.6, Math.abs(a))), a);
  for (let k = 0; k <= 5; k++) {
    const s = k / 5;
    pts.push(onSkull(root.clone().lerp(end, s).normalize(), off + 0.004 * Math.sin(Math.PI * s)));
  }
  return pts.concat(drape(pts[pts.length - 1], a, length, off, rand));
}

/**
 * The hanging length of a card from where it leaves the skull at `E`: straight
 * down under gravity, then lifted clear of her neck, shoulders and back so it
 * lies on them. Cards from round the sides (azimuth `a`) fan out to the edges
 * of her back, so they lie beside the ones from the back rather than through them.
 */
function drape(E: THREE.Vector3, a: number, length: number, off: number, rand: () => number) {
  const phase = rand() * Math.PI * 2;
  const waves = 1.3 + rand() * 0.5;
  const N = 12;
  const sides = smoothstep(1, 2, Math.abs(a));
  // the layers sit further apart here than on the skull, so their waves never cross; side
  // hair lies over the back hair at the edges
  const clearance = 0.004 + off * 1.2 + 0.005 * sides + rand() * 0.003;
  const xRest = Math.sign(a) * 0.115 * Math.sin((Math.min(Math.abs(a), 2) * Math.PI) / 4);
  const hang: THREE.Vector3[] = [];
  for (let i = 1; i <= N; i++) {
    const t = i / N;
    hang.push(new THREE.Vector3(lerp(E.x, xRest, smoothstep(0, 0.7, t)), E.y - length * t, E.z));
  }
  // then lift it off the body, so it bends onto her shoulders in a curve rather than a kink
  liftOff(hang, clearance, -1, 0.9, backZ);
  for (let i = 0; i < N; i++) {
    const t = (i + 1) / N;
    // soft waves, across the fall of the hair
    const w = Math.sin(t * Math.PI * 2 * waves + phase) * 0.014 * smoothstep(0.1, 0.45, t);
    const p = hang[i];
    p.x += w * 0.9;
    // waves only ever lift away from the back, and only a little, so the layers stay apart
    p.z -= Math.abs(w) * 0.2;
  }
  return hang;
}

/** Path for a face-framing piece: from high on the side of the head, past the temple, over the collarbone. */
function frontPath(a: number, length: number, off: number, rand: () => number) {
  const pts: THREE.Vector3[] = [];
  const side = Math.sign(a) || 1;
  const root = dirAt(0.5, a * 0.8);
  const end = dirAt(1.45, side * Math.min(Math.abs(a), 2.25));
  for (let k = 0; k <= 5; k++) {
    const s = k / 5;
    pts.push(onSkull(root.clone().lerp(end, s).normalize(), off + 0.005 * Math.sin(Math.PI * s)));
  }
  const E = pts[pts.length - 1];
  const phase = rand() * Math.PI * 2;
  const xEnd = 0.074 + rand() * 0.01;
  const N = 10;
  const hang: THREE.Vector3[] = [];
  for (let i = 1; i <= N; i++) {
    const t = i / N;
    const k = smoothstep(0, 0.4, t);
    // straight down past the cheek, just behind the line of the jaw...
    const x = side * lerp(Math.abs(E.x), xEnd + smoothstep(0.4, 1, t) * 0.025, k);
    hang.push(new THREE.Vector3(x, E.y - length * t, lerp(E.z, 0.028, k)));
  }
  // ...then over her collarbone, resting on the front of her shoulder and chest
  const face = (x: number, y: number) => Math.max(skullFrontZ(x, y, off), frontZ(x, y));
  liftOff(hang, 0.006, 1, 1.4, face);
  for (let i = 0; i < N; i++) {
    const t = (i + 1) / N;
    const w = Math.sin(t * Math.PI * 2 * 1.4 + phase) * 0.012 * smoothstep(0.1, 0.5, t);
    hang[i].x += side * w * 0.6;
    hang[i].z += Math.abs(w) * 0.5;
  }
  return pts.concat(hang);
}

/** Front of the skull (plus `off`) at (x, y), or -Infinity off its outline. */
function skullFrontZ(x: number, y: number, off: number) {
  const nx = x / (HEAD.rx + off);
  const ny = (y - HEAD.cy) / (HEAD.ry + off);
  const q = 1 - nx * nx - ny * ny;
  return q > 0 ? HEAD.cz + (HEAD.rz + off) * Math.sqrt(q) : -Infinity;
}

/**
 * Hair from the front of the part back over her left temple, behind the ear:
 * covers the scalp on the short side of the part.
 */
function tuckPath(i: number, length: number, off: number, rand: () => number) {
  const a = 1.72 - i * 0.12; // where it leaves the skull, behind her ear
  const keys = [partRoot(0.62 - i * 0.08, off), dirAt(1.12, 2.3 - i * 0.14), dirAt(1.7, a)];
  const pts: THREE.Vector3[] = [];
  for (let k = 0; k <= 6; k++) {
    const s = k / 6;
    const d = s < 0.5 ? keys[0].clone().lerp(keys[1], s * 2) : keys[1].clone().lerp(keys[2], s * 2 - 1);
    pts.push(onSkull(d.normalize(), off + 0.004 * Math.sin(Math.PI * s)));
  }
  return pts.concat(drape(pts[pts.length - 1], a, length, off, rand));
}

/** The side-swept front section: from the part, across the forehead, down past her right cheek. */
function sweepPath(i: number, off: number) {
  const skullZ = (x: number, y: number) => {
    const nx = x / (HEAD.rx + off);
    const ny = (y - HEAD.cy) / (HEAD.ry + off);
    return HEAD.cz + (HEAD.rz + off) * Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
  };
  const lift = i * 0.006;
  const raw: Array<[number, number, number?]> = [
    [PART_X + 0.004 - i * 0.004, 0.212 - i * 0.002],
    [0.002, 0.204 - lift],
    [-0.022, 0.19 - lift],
    [-0.043, 0.171 - lift],
    [-0.06, 0.149 - lift * 0.7],
    [-0.073, 0.121, 0.052],
    [-0.083, 0.088, 0.05],
    [-0.093, 0.05, 0.055],
    [-0.1, 0.012, 0.068],
  ];
  return raw.map(([x, y, z]) => new THREE.Vector3(x, y, z ?? skullZ(x, y) + 0.003));
}

/**
 * The scalp under the cards: a unit sphere cut along a natural hairline,
 * high over the forehead, lower at the temples, down to the nape at the back.
 */
function scalpGeometry() {
  const g = new THREE.SphereGeometry(1, 56, 36);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const keep: boolean[] = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const theta = Math.acos(clamp(y, -1, 1));
    const az = Math.abs(Math.atan2(x, -z)); // 0 = back, PI = face
    const frontness = smoothstep(Math.PI / 2 - 0.2, Math.PI, az);
    keep.push(theta < lerp(1.95, 0.8, frontness));
  }
  const src = g.index!;
  const idx: number[] = [];
  for (let i = 0; i < src.count; i += 3) {
    const a = src.getX(i);
    const b = src.getX(i + 1);
    const c = src.getX(i + 2);
    if (keep[a] && keep[b] && keep[c]) idx.push(a, b, c);
  }
  g.setIndex(idx);
  return g;
}

/**
 * Which way a card faces at `p`: away from the middle of the head on the skull;
 * lower down, away from a line further forward, so hair lying on her back and
 * shoulders faces back as a flat sheet instead of turning edge-on over the shoulder.
 */
function outward(p: THREE.Vector3, out: THREE.Vector3) {
  const k = smoothstep(HEAD.cy, HEAD.cy - 0.12, p.y);
  return out.set(p.x * lerp(1, 0.6, k), p.y - Math.min(p.y, HEAD.cy), p.z - lerp(-0.01, 0.05, k)).normalize();
}

/** A curved ribbon along `pts`, three vertices wide, arched slightly outward for volume. */
function card(pts: THREE.Vector3[], width: number, shade: number, front: number) {
  const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
  const segs = 28;
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const fr: number[] = [];
  const idx: number[] = [];
  const p = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const out = new THREE.Vector3();
  const side = new THREE.Vector3();
  const n = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    curve.getPointAt(t, p);
    curve.getTangentAt(t, tan);
    outward(p, out);
    side.crossVectors(tan, out).normalize();
    n.crossVectors(side, tan).normalize();
    if (n.dot(out) < 0) n.negate();
    // `width` is the full width of the card
    const w = 0.5 * width * lerp(0.45, 1, smoothstep(0, 0.22, t)) * lerp(1, 0.7, smoothstep(0.6, 1, t));
    for (let j = -1; j <= 1; j++) {
      tmp.copy(p).addScaledVector(side, w * j).addScaledVector(n, j === 0 ? w * 0.16 : 0);
      pos.push(tmp.x, tmp.y, tmp.z);
      // shade mostly by the smooth outward field rather than each card's own bends, with only a
      // slight roundness across the card, so neighbouring cards light as one sheet
      tmp.copy(n).multiplyScalar(0.4).addScaledVector(out, 0.6).addScaledVector(side, j * 0.18).normalize();
      nor.push(tmp.x, tmp.y, tmp.z);
      uv.push((j + 1) / 2, t);
      col.push(shade, shade, shade);
      fr.push(front);
    }
  }
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < 2; j++) {
      const a = i * 3 + j;
      const b = a + 3;
      // wound so the front face points outward (away from the head)
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute("aFront", new THREE.Float32BufferAttribute(fr, 1));
  g.setIndex(idx);
  return g;
}

export function buildHair(
  headGroup: THREE.Object3D,
  look: HairLook,
  track: <T extends { dispose: () => void }>(x: T) => T,
  mesh: MeshFn,
): Hair {
  const rand = mulberry32(11);
  const swing = { back: new THREE.Vector2(), front: new THREE.Vector2() };

  const tex = track(strandTexture(look));
  // scalp: the same strands, running down from the crown, so no skin shows between the cards
  // and the part reads as hair rather than a gap
  const scalpTex = track(tex.clone());
  scalpTex.wrapS = THREE.RepeatWrapping;
  scalpTex.repeat.set(22, 1);
  const scalp = track(new THREE.MeshStandardMaterial({ map: scalpTex, color: "#d8d0cc", roughness: 0.6 }));
  const capR: [number, number, number] = [HEAD.rx + 0.003, HEAD.ry + 0.003, HEAD.rz + 0.003];
  mesh(scalpGeometry(), scalp, headGroup, [C.x, C.y, C.z], capR);

  const mat = track(new THREE.MeshPhysicalMaterial({
    map: tex,
    vertexColors: true,
    alphaTest: 0.3,
    alphaToCoverage: true,
    side: THREE.DoubleSide,
    roughness: 0.55,
    specularIntensity: 0.55,
    sheen: 0.45,
    sheenColor: new THREE.Color(look.hairHighlight).multiplyScalar(1.6),
    sheenRoughness: 0.32,
  }));
  mat.onBeforeCompile = (shader) => {
    // the inner side of each card is in the shadow of the hair above it; less so round the
    // face, where the underside of the front pieces is what you see from the side
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vFront;")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
if (!gl_FrontFacing) diffuseColor.rgb *= mix(0.5, 0.78, vFront);`,
      )
      // and light that underside as if it faced out, so the edge of the fringe isn't a black lip
      .replace(
        "#include <normal_fragment_begin>",
        `#include <normal_fragment_begin>
if (!gl_FrontFacing && vFront > 0.5) normal = -normal;`,
      );
    shader.uniforms.uSwingBack = { value: swing.back };
    shader.uniforms.uSwingFront = { value: swing.front };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute float aFront;
varying float vFront;
uniform vec2 uSwingBack;
uniform vec2 uSwingFront;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vFront = aFront;
{
  // bend everything below the nape about a horizontal line at PIVOT_Y
  float h = max(${PIVOT_Y.toFixed(3)} - position.y, 0.0);
  vec2 sw = mix(uSwingBack, uSwingFront, aFront);
  transformed.z -= sin(sw.x) * h;
  transformed.x += sin(sw.y) * h;
  transformed.y += (2.0 - cos(sw.x) - cos(sw.y)) * h;
}`,
      );
  };
  mat.customProgramCacheKey = () => "hair-cards";

  const cards: THREE.BufferGeometry[] = [];
  // under layer, then a staggered top layer a touch further out
  for (let i = 0; i < 30; i++) {
    const a = lerp(-1.98, 1.98, i / 29) + (rand() - 0.5) * 0.05;
    const len = 0.31 + rand() * 0.05 - Math.abs(a) * 0.025;
    cards.push(card(backPath(a, len, 0.006, rand), 0.05, 0.78 + rand() * 0.12, 0));
  }
  for (let i = 0; i < 26; i++) {
    const a = lerp(-1.9, 1.9, (i + 0.5) / 26) + (rand() - 0.5) * 0.06;
    const len = 0.29 + rand() * 0.06 - Math.abs(a) * 0.03;
    cards.push(card(backPath(a, len, 0.013, rand), 0.054, 0.9 + rand() * 0.1, 0));
  }
  // face-framing pieces on both sides
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const a = side * (2.02 + i * 0.12 + rand() * 0.04);
      cards.push(card(frontPath(a, 0.24 + rand() * 0.05, 0.009 + (i % 2) * 0.005, rand), 0.042, 0.85 + rand() * 0.2, 1));
    }
  }
  for (let i = 0; i < 3; i++) cards.push(card(tuckPath(i, 0.26 + rand() * 0.04, 0.012 + i * 0.002, rand), 0.05, 0.9 + rand() * 0.15, 0));
  // the side-swept front section
  for (let i = 0; i < 4; i++) cards.push(card(sweepPath(i, 0.008 + i * 0.003), 0.046 - i * 0.003, 0.9 + rand() * 0.15, 1));

  const merged = mergeGeometries(cards)!;
  cards.forEach((g) => g.dispose());
  mesh(merged, mat, headGroup);

  return { swing };
}
