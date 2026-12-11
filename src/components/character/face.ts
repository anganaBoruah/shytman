/**
 * The face. One sculpted head mesh: a sphere pushed into shape by smooth
 * fields (jaw, cheekbones, eye sockets, nose, lips, chin). Its painted skin
 * texture adds soft contour, blush, brows, lip colour and eye shadow. The eyes
 * have real upper and lower lids, so they read as almond-shaped and can blink
 * without squashing.
 *
 * Head-space coordinates: metres, +Z forward, +Y up, origin at the head joint.
 */
import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { mulberry32, smoothstep } from "@/lib/math";
import { latheProfile, type MeshFn } from "./geometry";

/** Base ellipsoid of the skull. The hair is fitted to this too. */
export const HEAD = { cx: 0, cy: 0.112, cz: 0, rx: 0.075, ry: 0.105, rz: 0.093 };
const EYE = { x: 0.031, y: 0.118, z: 0.0645, r: 0.0145 };
/** Upper-lid tilt at rest, and how far it rotates to close. */
const LID_OPEN = -0.5;
const LID_TRAVEL = 0.88;

export interface FaceLook {
  skin: string;
  lips: string;
  iris: string;
  brows: string;
}

const gauss = (dx: number, dy: number, sx: number, sy = sx) => Math.exp(-(dx * dx) / (2 * sx * sx) - (dy * dy) / (2 * sy * sy));
/** A soft-edged plateau: ~1 for |x| < w, falling quickly beyond it. */
const plateau = (x: number, w: number) => Math.exp(-Math.pow(x / w, 4));

/** Maps a unit direction on the base sphere to a point on the sculpted head. */
function sculpt(d: THREE.Vector3, out: THREE.Vector3) {
  const { cx, cy, cz, rx, ry, rz } = HEAD;
  let x = cx + d.x * rx;
  let y = cy + d.y * ry;
  let z = cz + d.z * rz;
  // a soft V from the cheeks down to a small chin; the back of the lower head tucks in to the neck
  const below = smoothstep(cy + 0.01, cy - 0.1, y);
  const front = smoothstep(-0.2, 0.6, d.z);
  x *= 1 - 0.26 * below * (0.55 + 0.45 * front);
  if (d.z < 0) z = cz + (z - cz) * (1 - 0.35 * below);
  z += 0.006 * below * front;
  y -= 0.01 * below * front;
  // the face is flatter than the skull
  z -= 0.01 * smoothstep(0.55, 1, d.z);

  const wf = smoothstep(0.3, 0.75, d.z);
  if (wf > 0) {
    const ax = Math.abs(x);
    let dz = 0;
    dz += 0.005 * gauss(ax - 0.044, y - 0.088, 0.016); // cheekbones
    dz -= 0.006 * gauss(ax - EYE.x, y - EYE.y - 0.003, 0.013, 0.01); // eye sockets
    dz += 0.003 * gauss(ax - 0.03, y - 0.138, 0.014, 0.008); // brow bone
    // nose: a slim bridge growing to a soft, rounded tip, then tucking under
    const tipY = 0.089;
    // the underside slopes gently back to the lip, so it doesn't fall into deep shadow
    const nh = y >= tipY ? 0.0165 * smoothstep(0.128, tipY, y) : 0.0165 * smoothstep(0.0775, tipY, y);
    const nw = 0.0048 + 0.0038 * smoothstep(0.12, tipY, y);
    dz += nh * Math.exp(-(x * x) / (2 * nw * nw));
    dz += 0.0026 * gauss(ax - 0.0098, y - 0.0845, 0.005, 0.0042); // nostril wings
    // lips: a defined upper lip, a fuller lower lip, and the line between
    dz += 0.0045 * plateau(x, 0.02) * gauss(0, y - 0.066, 1, 0.0042);
    dz += 0.0058 * plateau(x, 0.017) * gauss(0, y - 0.0555, 1, 0.0048);
    dz -= 0.0024 * plateau(x, 0.022) * gauss(0, y - 0.0612, 1, 0.0013);
    dz += 0.005 * gauss(x, y - 0.025, 0.016, 0.014); // chin
    z += dz * wf;
  }
  out.set(x, y, z);
}

/** Planar face UV: the texture is painted in head-space metres around the face. */
const FACE_SPAN = 0.2;
const FACE_CY = 0.11;
function faceUV(x: number, y: number) {
  return [0.5 + x / FACE_SPAN, 0.5 + (y - FACE_CY) / FACE_SPAN] as const;
}

function headGeometry() {
  // seam at the back (phiStart -PI/2) where it is under the hair
  const g = new THREE.SphereGeometry(1, 160, 120, -Math.PI / 2);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const d = new THREE.Vector3();
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    d.fromBufferAttribute(pos, i).normalize();
    sculpt(d, p);
    pos.setXYZ(i, p.x, p.y, p.z);
    // the back of the head shares one plain-skin corner of the texture
    if (d.z > 0) uv.setXY(i, ...faceUV(p.x, p.y));
    else uv.setXY(i, 0.02, 0.02);
  }
  g.deleteAttribute("normal");
  const merged = mergeVertices(g, 1e-6);
  g.dispose();
  merged.computeVertexNormals();
  return merged;
}

/** Paints contour, blush, brows, lips and eye shadow onto a skin-coloured canvas. */
function faceTexture(look: FaceLook) {
  const S = 1024;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const ctx = c.getContext("2d")!;
  const rand = mulberry32(31);
  const P = (x: number, y: number) => {
    const [u, v] = faceUV(x, y);
    return [u * S, (1 - v) * S] as const;
  };
  const M = S / FACE_SPAN; // pixels per metre
  const radial = (x: number, y: number, r: number, inner: string, outer: string, sx = 1, sy = 1) => {
    const [px, py] = P(x, y);
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(sx, sy);
    const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, r * M);
    gr.addColorStop(0, inner);
    gr.addColorStop(1, outer);
    ctx.fillStyle = gr;
    ctx.fillRect(-r * M, -r * M, r * M * 2, r * M * 2);
    ctx.restore();
  };

  ctx.fillStyle = look.skin;
  ctx.fillRect(0, 0, S, S);
  // soft contour toward the edges of the face, a little light down the centre
  radial(0, 0.1, 0.085, "rgba(90,40,25,0)", "rgba(90,40,25,0.2)");
  radial(0, 0.125, 0.03, "rgba(255,226,205,0.16)", "rgba(255,226,205,0)", 0.8, 1.4);
  radial(0, 0.095, 0.012, "rgba(255,226,205,0.14)", "rgba(255,226,205,0)", 0.7, 1.6);
  for (const s of [-1, 1]) {
    radial(s * 0.046, 0.08, 0.026, "rgba(214,92,92,0.24)", "rgba(214,92,92,0)"); // blush
    radial(s * 0.031, 0.103, 0.016, "rgba(70,35,28,0.1)", "rgba(70,35,28,0)", 1.2, 0.5); // under-eye
    radial(s * 0.034, 0.126, 0.02, "rgba(105,52,44,0.32)", "rgba(105,52,44,0)", 1.15, 0.5); // lid crease / shadow
    radial(s * 0.0068, 0.0808, 0.0024, "rgba(60,25,20,0.32)", "rgba(60,25,20,0)", 1.3, 0.65); // nostrils
  }

  // a touch of painted fill light under the nose and on the chin, where the sun can't reach
  radial(0, 0.077, 0.014, "rgba(255,214,190,0.22)", "rgba(255,214,190,0)", 1.4, 0.7);
  radial(0, 0.03, 0.018, "rgba(255,214,190,0.12)", "rgba(255,214,190,0)", 1.3, 0.8);
  // lips
  const lipPath = (pts: Array<[number, number]>) => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => {
      const [px, py] = P(x, y);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
  };
  const lip = new THREE.Color(look.lips);
  const lipDark = lip.clone().multiplyScalar(0.72);
  const lipLight = lip.clone().lerp(new THREE.Color("#f2b0a6"), 0.35);
  const upper: Array<[number, number]> = [
    [-0.0225, 0.0618], [-0.017, 0.0638], [-0.011, 0.0662], [-0.0055, 0.0686], [-0.0025, 0.0676], [0, 0.0668],
    [0.0025, 0.0676], [0.0055, 0.0686], [0.011, 0.0662], [0.017, 0.0638], [0.0225, 0.0618],
    [0.015, 0.0614], [0.007, 0.061], [0, 0.0606], [-0.007, 0.061], [-0.015, 0.0614],
  ];
  const lower: Array<[number, number]> = [
    [-0.0225, 0.0618], [-0.015, 0.0614], [-0.007, 0.061], [0, 0.0606], [0.007, 0.061], [0.015, 0.0614], [0.0225, 0.0618],
    [0.017, 0.0572], [0.01, 0.0536], [0, 0.0522], [-0.01, 0.0536], [-0.017, 0.0572],
  ];
  ctx.filter = `blur(${(S / 1024) * 1.2}px)`;
  for (const [shape, top, bottom] of [[upper, 0.0686, 0.0606], [lower, 0.0618, 0.0522]] as const) {
    const [, y0] = P(0, top);
    const [, y1] = P(0, bottom);
    const gr = ctx.createLinearGradient(0, y0, 0, y1);
    gr.addColorStop(0, `#${(shape === upper ? lipDark : lip).getHexString()}`);
    gr.addColorStop(1, `#${(shape === upper ? lip : lipLight).getHexString()}`);
    ctx.fillStyle = gr;
    lipPath(shape as Array<[number, number]>);
    ctx.fill();
  }
  ctx.filter = "none";
  radial(0, 0.0558, 0.007, "rgba(255,225,215,0.3)", "rgba(255,225,215,0)", 1.6, 0.6); // lower-lip sheen
  // the line between the lips
  ctx.strokeStyle = "rgba(85,35,33,0.85)";
  ctx.lineWidth = 0.0007 * M;
  ctx.beginPath();
  [[-0.0225, 0.0618], [-0.015, 0.0613], [-0.007, 0.0609], [0, 0.0606], [0.007, 0.0609], [0.015, 0.0613], [0.0225, 0.0618]].forEach(([x, y], i) => {
    const [px, py] = P(x, y);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.stroke();

  // brows: many short hair strokes along a soft arch, full at the inner end, tapering out
  const brow = new THREE.Color(look.brows);
  for (const s of [-1, 1]) {
    const arch = (t: number) => {
      const x = 0.011 + t * 0.041;
      const y = 0.1305 + Math.sin(Math.min(t / 0.7, 1) * Math.PI * 0.5) * 0.0085 - smoothstep(0.7, 1, t) * 0.006;
      return [s * x, y] as const;
    };
    for (let i = 0; i < 340; i++) {
      const t = rand();
      const [x, y] = arch(t);
      const thick = 0.0048 * (1 - t) + 0.0015 * t;
      const oy = (rand() - 0.5) * thick;
      const [px, py] = P(x + (rand() - 0.5) * 0.0015, y + oy);
      // inner hairs point up, the rest sweep outward along the arch
      const ang = t < 0.18 ? -Math.PI / 2 + s * 0.35 : (s > 0 ? -0.25 : Math.PI + 0.25) + (rand() - 0.5) * 0.3;
      const len = (0.0035 + rand() * 0.003) * M;
      ctx.strokeStyle = `rgba(${Math.round(brow.r * 255)},${Math.round(brow.g * 255)},${Math.round(brow.b * 255)},${0.3 + rand() * 0.45})`;
      ctx.lineWidth = 0.00045 * M;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + Math.cos(ang) * len, py + Math.sin(ang) * len);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Iris texture for a spherical cap: top row = centre (pupil), bottom row = the rim. */
function irisTexture(color: string) {
  const W = 128;
  const H = 64;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  const base = new THREE.Color(color);
  const mid = base.clone().lerp(new THREE.Color("#8a5a32"), 0.55);
  const gr = ctx.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, "#050302");
  gr.addColorStop(0.36, "#050302");
  gr.addColorStop(0.42, `#${base.getHexString()}`);
  gr.addColorStop(0.62, `#${mid.getHexString()}`);
  gr.addColorStop(0.86, `#${base.getHexString()}`);
  gr.addColorStop(1, "#140b07");
  ctx.fillStyle = gr;
  ctx.fillRect(0, 0, W, H);
  // radial fibres
  const rand = mulberry32(5);
  for (let i = 0; i < 160; i++) {
    const x = rand() * W;
    ctx.strokeStyle = rand() < 0.5 ? `rgba(0,0,0,${0.1 + rand() * 0.15})` : `rgba(200,140,80,${0.08 + rand() * 0.12})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, H * 0.4);
    ctx.lineTo(x + (rand() - 0.5) * 3, H * (0.75 + rand() * 0.2));
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface Face {
  eyes: THREE.Group[];
  /** 0 = open, 1 = closed. */
  setBlink: (closed: number) => void;
}

export function buildFace(
  headGroup: THREE.Object3D,
  look: FaceLook,
  skin: THREE.Material,
  skinShade: THREE.Material,
  track: <T extends { dispose: () => void }>(x: T) => T,
  mesh: MeshFn,
): Face {
  const faceTex = track(faceTexture(look));
  const faceMat = track(new THREE.MeshPhysicalMaterial({
    map: faceTex,
    roughness: 0.52,
    sheen: 0.3,
    sheenColor: new THREE.Color("#ff9585"),
    sheenRoughness: 0.5,
    // a little constant warmth so shadowed skin (under the nose, chin) stays warm, not
    // tinted by the green bounce from the ground; a cheap stand-in for subsurface light
    emissive: new THREE.Color("#5a2414"),
    emissiveIntensity: 0.16,
  }));
  mesh(headGeometry(), faceMat, headGroup);

  // ears, mostly under the hair
  for (const side of [-1, 1]) {
    mesh(new THREE.SphereGeometry(0.02, 12, 10), skinShade, headGroup, [side * 0.071, 0.106, -0.006], [0.36, 1, 0.66], [0, side * 0.25, 0]);
    mesh(new THREE.SphereGeometry(0.008, 8, 6), skin, headGroup, [side * 0.071, 0.088, 0.0], [0.6, 1, 0.8]);
  }

  // ---------- eyes ----------
  const sclera = track(new THREE.MeshPhysicalMaterial({ color: "#f1e8e1", roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.06 }));
  const irisTex = track(irisTexture(look.iris));
  const irisMat = track(new THREE.MeshPhysicalMaterial({ map: irisTex, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.04 }));
  const shine = track(new THREE.MeshBasicMaterial({ color: "#ffffff" }));
  const warm = { emissive: new THREE.Color("#5a2414"), emissiveIntensity: 0.2 };
  const lidMat = track(new THREE.MeshStandardMaterial({
    color: new THREE.Color(look.skin).multiplyScalar(0.9).lerp(new THREE.Color("#7a4a48"), 0.1),
    roughness: 0.55,
    side: THREE.DoubleSide,
    ...warm,
  }));
  const lowerLidMat = track(new THREE.MeshStandardMaterial({ color: new THREE.Color(look.skin).multiplyScalar(1.04), roughness: 0.55, side: THREE.DoubleSide, ...warm }));
  const lashMat = track(new THREE.MeshStandardMaterial({ color: "#0d0807", roughness: 0.7, side: THREE.DoubleSide }));

  const r = EYE.r;
  const UPPER = 1.607; // upper lid cap angle from its pole
  const LOWER = 1.44;
  const eyes: THREE.Group[] = [];
  const lids: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(side * EYE.x, EYE.y, EYE.z);
    eye.rotation.set(0, side * 0.16, side * 0.07); // follow the face's curve; outer corner a touch lifted
    headGroup.add(eye);
    eyes.push(eye);
    mesh(new THREE.SphereGeometry(r, 28, 18), sclera, eye);
    const irisGeo = new THREE.SphereGeometry(r * 1.004, 32, 8, 0, Math.PI * 2, 0, 0.5);
    irisGeo.rotateX(Math.PI / 2);
    mesh(irisGeo, irisMat, eye);
    mesh(new THREE.SphereGeometry(r * 0.11, 8, 6), shine, eye, [-0.28 * r, 0.3 * r, 0.93 * r]);

    // upper lid, lash line and lashes, tilted back so its edge arches over the iris
    const upper = new THREE.Group();
    upper.rotation.x = LID_OPEN;
    eye.add(upper);
    const ru = r * 1.07;
    mesh(new THREE.SphereGeometry(ru, 32, 10, 0, Math.PI * 2, 0, UPPER), lidMat, upper);
    const edgeR = ru * Math.sin(UPPER);
    const edgeY = ru * Math.cos(UPPER);
    const liner = new THREE.TorusGeometry(edgeR, 0.0011, 5, 32, Math.PI);
    liner.rotateX(Math.PI / 2);
    mesh(liner, lashMat, upper, [0, edgeY, 0]);
    mesh(
      latheProfile([[edgeR, edgeY], [edgeR + 0.0035, edgeY + 0.0012], [edgeR + 0.0062, edgeY + 0.004]], 32, -Math.PI / 2, Math.PI),
      lashMat, upper,
    );
    lids.push(upper);

    // lower lid
    const lower = new THREE.Group();
    lower.rotation.x = 0.36;
    eye.add(lower);
    const rl = r * 1.05;
    mesh(new THREE.SphereGeometry(rl, 32, 8, 0, Math.PI * 2, Math.PI - LOWER, LOWER), lowerLidMat, lower);
    const lowLine = new THREE.TorusGeometry(rl * Math.sin(LOWER), 0.0005, 4, 32, Math.PI);
    lowLine.rotateX(Math.PI / 2);
    mesh(lowLine, lashMat, lower, [0, -rl * Math.cos(LOWER), 0]);
  }

  return {
    eyes,
    setBlink: (closed) => {
      for (const lid of lids) lid.rotation.x = LID_OPEN + closed * LID_TRAVEL;
    },
  };
}
