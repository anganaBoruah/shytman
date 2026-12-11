/**
 * The green trees of the village and the ridge woodland, built like the cherry
 * trees in cherry.ts: real branching wood, dressed in thousands of small
 * alpha-cut cards painted with leaves or needles.
 *
 * - Broadleaf ("round"): a linden/beech shape. A straight trunk that opens into
 *   rising scaffold limbs and a leader, dividing into branches and twigs, each
 *   twig carrying clumps of serrated, veined leaves.
 * - Conifer ("pine"): a spruce. One straight, tapering stem with whorls of
 *   level branches that sag and turn up at the tip, long at the bottom and short
 *   at the top, each with side shoots, all clothed in needle sprays.
 *
 * The bark and foliage textures are painted once and shared by every tree.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { mulberry32, lerp, smoothstep, fbm } from "@/lib/math";
import { taperedTube } from "@/components/character/geometry";
import type { TreeGeometry } from "./treeGeometry";

export type WoodKind = "broadleaf" | "conifer";

// ---------------------------------------------------------------------------
// textures

const textureCache = new Map<string, THREE.CanvasTexture>();
function cached(key: string, make: () => THREE.CanvasTexture) {
  let t = textureCache.get(key);
  if (!t) {
    t = make();
    textureCache.set(key, t);
  }
  return t;
}

/**
 * Bark, x round the branch (tiles), y along it. Broadleaf: smooth grey-brown
 * with long shallow vertical fissures. Conifer: red-brown scaly plates split by
 * dark cracks.
 */
function barkTexture(kind: WoodKind) {
  const W = 256;
  const H = 512;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(W, H);
  const conifer = kind === "conifer";
  const dark = new THREE.Color(conifer ? "#5a3d2c" : "#625a50");
  const base = new THREE.Color(conifer ? "#94684c" : "#958d80");
  const light = new THREE.Color(conifer ? "#b48466" : "#b0a99c");
  const col = new THREE.Color();
  // seamless round the branch: blend the noise with itself one period over
  const seam = (fx: number, fy: number, x: number, y: number, o: number, oct: number) =>
    lerp(fbm(x / fx + o, y / fy, oct), fbm((x - W) / fx + o, y / fy, oct), x / W);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const tone = seam(30, 40, x, y, 0, 4);
      col.copy(base).lerp(light, smoothstep(0.35, 0.75, tone));
      if (conifer) {
        // plates: cells of noise with dark cracks along their borders
        const plate = seam(16, 26, x, y, 20, 3);
        const crack = 1 - smoothstep(0.015, 0.06, Math.abs(plate - 0.5));
        const crack2 = 1 - smoothstep(0.01, 0.04, Math.abs(seam(7, 60, x, y, 40, 2) - 0.5));
        col.lerp(dark, Math.max(crack * 0.85, crack2 * 0.5));
      } else {
        // long, shallow vertical fissures
        const ridge = seam(9, 90, x, y, 60, 3);
        col.lerp(dark, (1 - smoothstep(0.02, 0.09, Math.abs(ridge - 0.5))) * 0.7);
      }
      // fine grain
      col.multiplyScalar(0.9 + seam(2.5, 6, x, y, 90, 1) * 0.2);
      const k = (y * W + x) * 4;
      img.data[k] = col.r * 255;
      img.data[k + 1] = col.g * 255;
      img.data[k + 2] = col.b * 255;
      img.data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

const LEAF_GREENS = ["#5f8a34", "#6f9a3a", "#4d7a2e", "#86a845", "#3f6a2c", "#7aa042"];

/** One leaf: ovate, pointed, finely toothed, folded along a pale midrib with side veins. */
function drawLeaf(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, rot: number, rand: () => number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  const w = len * (0.42 + rand() * 0.08);
  const base = new THREE.Color(LEAF_GREENS[Math.floor(rand() * LEAF_GREENS.length)]);
  const lit = base.clone().lerp(new THREE.Color("#c9dc7a"), 0.25 + rand() * 0.15);
  const shade = base.clone().multiplyScalar(0.72);
  // outline, with small teeth along the edge
  const outline = (side: number) => {
    const pts: Array<[number, number]> = [];
    const n = 16;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      // widest a third of the way up, tapering to a drawn-out tip
      const ww = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.75)), 0.9) * w * 0.5;
      const tooth = i > 1 && i < n ? (i % 2) * len * 0.012 : 0;
      pts.push([side * (ww + tooth), -len * t]);
    }
    return pts;
  };
  for (const side of [-1, 1]) {
    // each half its own tone: the leaf is folded a little along the midrib
    const g = ctx.createLinearGradient(0, 0, side * w * 0.5, 0);
    g.addColorStop(0, side > 0 ? lit.getStyle() : base.getStyle());
    g.addColorStop(1, side > 0 ? base.getStyle() : shade.getStyle());
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (const [px, py] of outline(side)) ctx.lineTo(px, py);
    ctx.lineTo(0, -len);
    ctx.closePath();
    ctx.fill();
  }
  // veins
  ctx.strokeStyle = "rgba(220,235,170,0.45)";
  ctx.lineWidth = Math.max(0.8, len * 0.018);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -len * 0.96);
  ctx.stroke();
  ctx.strokeStyle = "rgba(220,235,170,0.22)";
  ctx.lineWidth = Math.max(0.5, len * 0.009);
  for (let i = 1; i <= 6; i++) {
    const t = i / 7.5;
    const reach = Math.sin(Math.PI * Math.pow(t, 0.75)) * w * 0.42;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, -len * t);
      ctx.quadraticCurveTo(side * reach * 0.6, -len * (t + 0.03), side * reach, -len * (t + 0.1));
      ctx.stroke();
    }
  }
  // a faint darker rim
  ctx.strokeStyle = "rgba(30,50,15,0.35)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  for (const [px, py] of outline(-1)) ctx.lineTo(px, py);
  for (const [px, py] of outline(1).reverse()) ctx.lineTo(px, py);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

/** A leafy sprig: a thin twig with alternate leaves on short stalks and one at the tip. */
function drawSprig(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, size: number, leaves: number, rand: () => number) {
  const bx = (x0 + x1) / 2 + (rand() - 0.5) * size * 0.3;
  const by = (y0 + y1) / 2;
  const at = (t: number) => [
    (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * bx + t * t * x1,
    (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * by + t * t * y1,
  ];
  ctx.strokeStyle = "#5b4a33";
  ctx.lineWidth = Math.max(1.5, size * 0.012);
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(bx, by, x1, y1);
  ctx.stroke();
  const dirAt = (t: number) => {
    const [ax, ay] = at(Math.max(0, t - 0.02));
    const [cx, cy] = at(Math.min(1, t + 0.02));
    return Math.atan2(cy - ay, cx - ax);
  };
  for (let i = 0; i < leaves; i++) {
    const t = 0.18 + (i / leaves) * 0.8;
    const [px, py] = at(t);
    const side = i % 2 ? 1 : -1;
    const a = dirAt(t) + Math.PI / 2 + side * (0.75 + rand() * 0.35) * -1;
    // stalk
    const sl = size * 0.035;
    const sx = px + Math.cos(a - Math.PI / 2) * sl;
    const sy = py + Math.sin(a - Math.PI / 2) * sl;
    ctx.strokeStyle = "#6a7a36";
    ctx.lineWidth = Math.max(1, size * 0.006);
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(sx, sy);
    ctx.stroke();
    // leaves shrink toward the tip
    drawLeaf(ctx, sx, sy, size * (0.26 - t * 0.08) * (0.85 + rand() * 0.3), a, rand);
  }
  drawLeaf(ctx, x1, y1, size * 0.2, dirAt(1) + Math.PI / 2, rand);
}

/** A spruce spray: a twig with side shoots, every shoot thick with short needles. */
function drawSpray(ctx: CanvasRenderingContext2D, ox: number, oy: number, C: number, dense: boolean, rand: () => number) {
  const greens = ["#2f4b2c", "#3a5a34", "#28432a", "#456a3c", "#35553a"];
  const shoot = (x0: number, y0: number, ang: number, len: number, needle: number) => {
    const steps = Math.round(len / 2.2);
    let x = x0;
    let y = y0;
    let a = ang;
    const pts: Array<[number, number, number]> = [];
    for (let i = 0; i < steps; i++) {
      a += (rand() - 0.5) * 0.04;
      x += Math.cos(a) * 2.2;
      y += Math.sin(a) * 2.2;
      pts.push([x, y, a]);
    }
    ctx.strokeStyle = "#5a3f2a";
    ctx.lineWidth = Math.max(1.2, needle * 0.12);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    for (const [px, py] of pts) ctx.lineTo(px, py);
    ctx.stroke();
    ctx.lineCap = "round";
    pts.forEach(([px, py, pa], i) => {
      const t = i / pts.length;
      // shorter needles at the shoot's tip
      const nl = needle * (1 - t * 0.45) * (0.8 + rand() * 0.4);
      for (const side of [-1, 1]) {
        const na = pa + side * (0.75 + rand() * 0.5);
        ctx.strokeStyle = greens[Math.floor(rand() * greens.length)];
        ctx.lineWidth = Math.max(1.3, needle * 0.07);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + Math.cos(na) * nl, py + Math.sin(na) * nl);
        ctx.stroke();
      }
      // needles lying along the top of the shoot, foreshortened
      if (rand() < 0.5) {
        const na = pa + (rand() - 0.5) * 0.6;
        ctx.strokeStyle = "#4f7444";
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + Math.cos(na) * nl * 0.5, py + Math.sin(na) * nl * 0.5);
        ctx.stroke();
      }
    });
    return pts;
  };
  // the main shoot grows up the cell (texture v), so it lines up with the branch
  const main = shoot(ox + C * (0.5 + (rand() - 0.5) * 0.1), oy + C * 0.98, -Math.PI / 2 + (rand() - 0.5) * 0.15, C * 0.88, C * 0.07);
  const sides = dense ? 8 : 5;
  for (let i = 0; i < sides; i++) {
    const [px, py, pa] = main[Math.floor((0.12 + (i / sides) * 0.7) * main.length)];
    const side = i % 2 ? 1 : -1;
    shoot(px, py, pa + side * (0.6 + rand() * 0.3), C * (0.34 - (i / sides) * 0.14) * (dense ? 1.15 : 1), C * 0.06);
  }
  // fresh pale tips
  ctx.fillStyle = "rgba(140,170,100,0.5)";
  const [tx, ty] = main[main.length - 1];
  ctx.beginPath();
  ctx.arc(tx, ty, C * 0.012, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Foliage atlas, 2 x 2 cells. Broadleaf: three sprigs and one dense mass.
 * Conifer: four needle sprays, the last denser.
 */
function foliageTexture(kind: WoodKind) {
  const S = 1024;
  const C = S / 2;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const ctx = c.getContext("2d")!;
  // nearly transparent leaf colour, so the mipmaps don't grow dark fringes
  ctx.fillStyle = kind === "conifer" ? "rgba(52,80,48,0.004)" : "rgba(98,138,56,0.004)";
  ctx.fillRect(0, 0, S, S);
  const rand = mulberry32(kind === "conifer" ? 71 : 43);
  for (let cell = 0; cell < 4; cell++) {
    const ox = (cell % 2) * C;
    const oy = Math.floor(cell / 2) * C;
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, C, C);
    ctx.clip();
    if (kind === "conifer") drawSpray(ctx, ox, oy, C, cell === 3, rand);
    else if (cell === 3) {
      // a dense clump from several sprigs, for the inside of the crown
      for (let k = 0; k < 4; k++) {
        const a = rand() * Math.PI * 2;
        drawSprig(ctx, ox + C * 0.5 - Math.cos(a) * C * 0.4, oy + C * 0.5 - Math.sin(a) * C * 0.4, ox + C * 0.5 + Math.cos(a) * C * 0.3, oy + C * 0.5 + Math.sin(a) * C * 0.3, C * 0.9, 6, rand);
      }
    } else {
      drawSprig(ctx, ox + C * (0.45 + rand() * 0.1), oy + C * 0.97, ox + C * (0.4 + rand() * 0.2), oy + C * 0.16, C, 7 + cell, rand);
    }
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// ---------------------------------------------------------------------------
// geometry helpers

interface Limb {
  curve: THREE.CatmullRomCurve3;
  r0: number;
  r1: number;
  segs: number;
  radial: number;
}

/** Tapering bark-mapped tubes, UVs in metres so the bark keeps its scale. */
function woodGeometry(limbs: Limb[]) {
  const white = new THREE.Color(1, 1, 1);
  const parts = limbs.map((l) => {
    const g = taperedTube(l.curve, l.segs, l.radial, l.r0, l.r1, white);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    const length = l.curve.getLength();
    const around = Math.max(1, Math.round((Math.PI * 2 * l.r0) / 0.45));
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * around, (uv.getX(i) * length) / 0.9);
    return g;
  });
  const wood = mergeGeometries(parts)!;
  parts.forEach((g) => g.dispose());
  return wood;
}

interface Card {
  centre: THREE.Vector3;
  /** Card's own axes (u, v) and half-sizes. */
  ax1: THREE.Vector3;
  ax2: THREE.Vector3;
  su: number;
  sv: number;
  /** Shading normal: soft, outward from the crown, so it lights as one volume. */
  sn: THREE.Vector3;
  cell: number;
  color: THREE.Color;
}

function cardGeometry(cards: Card[]) {
  const pos = new Float32Array(cards.length * 12);
  const nor = new Float32Array(cards.length * 12);
  const uvs = new Float32Array(cards.length * 8);
  const col = new Float32Array(cards.length * 12);
  const idx = new Uint32Array(cards.length * 6);
  const corner = new THREE.Vector3();
  cards.forEach((c, i) => {
    const u0 = (c.cell % 2) * 0.5;
    const v0 = c.cell < 2 ? 0.5 : 0; // canvas row 0 is the texture's top (v = 1)
    ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).forEach(([cu, cv], k) => {
      corner.copy(c.centre).addScaledVector(c.ax1, cu * c.su).addScaledVector(c.ax2, cv * c.sv);
      const j = i * 4 + k;
      pos.set([corner.x, corner.y, corner.z], j * 3);
      nor.set([c.sn.x, c.sn.y, c.sn.z], j * 3);
      uvs.set([u0 + (cu > 0 ? 0.5 : 0), v0 + (cv > 0 ? 0.5 : 0)], j * 2);
      col.set([c.color.r, c.color.g, c.color.b], j * 3);
    });
    const b = i * 4;
    idx.set([b, b + 1, b + 2, b, b + 2, b + 3], i * 6);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}

const tmp = new THREE.Vector3();

/** Turn `dir` by `angle` round a random axis, then lean it outward from the trunk. */
function deviate(dir: THREE.Vector3, angle: number, outward: THREE.Vector3, pull: number, rand: () => number) {
  const axis = new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).cross(dir).normalize();
  return dir.clone().applyAxisAngle(axis, angle).addScaledVector(outward, pull).normalize();
}

export interface WoodlandOptions {
  /** Overall scale of the tree. */
  size?: number;
  /** Roughly how many foliage cards for a tree of size 1. */
  cards?: number;
  /** Multiplies the foliage colour, so variants differ in shade. */
  tint?: THREE.Color;
}

// ---------------------------------------------------------------------------
// broadleaf

/** A broadleaf tree (linden/beech shape): rising scaffold limbs and a leader, leafy clumps on every twig. */
export function broadleafTree(seed: number, opts: WoodlandOptions = {}): TreeGeometry {
  const size = opts.size ?? 1;
  const rand = mulberry32(seed);
  const TWIG = 3;
  const limbs: Limb[] = [];
  const anchors: Array<{ p: THREE.Vector3; twig: boolean }> = [];
  const thick = Math.sqrt(size);
  const RADII: Array<[number, number]> = [[0.028, 0.01], [0.06, 0.03], [0.13 * thick, 0.07 * thick]];

  const grow = (start: THREE.Vector3, dir: THREE.Vector3, len: number, depth: number) => {
    const pts = [start.clone()];
    const d = dir.clone();
    const p = start.clone();
    const steps = depth <= 1 ? 4 : 3;
    for (let i = 1; i <= steps; i++) {
      // the finer the branch, the more it bends under its leaves
      d.y -= depth === 0 ? 0 : depth === 1 ? 0.02 : 0.07;
      d.add(tmp.set(rand() - 0.5, (rand() - 0.5) * 0.4, rand() - 0.5).multiplyScalar(depth === 0 ? 0.08 : 0.22)).normalize();
      p.addScaledVector(d, len / steps);
      pts.push(p.clone());
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const k = TWIG - depth;
    const trunk = 0.2 * Math.pow(size, 0.8);
    const [r0, r1] = depth === 0 ? [trunk, trunk * 0.62] : RADII[k];
    limbs.push({ curve, r0, r1, segs: depth === 0 ? 16 : k >= 2 ? 8 : 4, radial: depth === 0 ? 12 : [3, 4, 6][k] });
    const twig = depth === TWIG;
    if (depth >= 2) for (let t = twig ? 0.15 : 0.5; t <= 1.001; t += 0.17) anchors.push({ p: curve.getPoint(Math.min(t, 1)), twig });
    if (twig) return;
    const outward = new THREE.Vector3(p.x, 0, p.z);
    if (outward.lengthSq() < 1e-4) outward.set(rand() - 0.5, 0, rand() - 0.5);
    outward.normalize();
    if (depth === 0) {
      const n = 4 + Math.floor(rand() * 2);
      for (let c = 0; c < n; c++) {
        const az = (c / n) * Math.PI * 2 + rand() * 0.6;
        const elev = 0.65 + rand() * 0.4;
        const cd = new THREE.Vector3(Math.cos(az) * Math.cos(elev), Math.sin(elev), Math.sin(az) * Math.cos(elev));
        grow(curve.getPoint(0.8 + rand() * 0.2), cd, (1.85 + rand() * 0.45) * size, 1);
      }
      // the leader, carrying on up the middle
      grow(curve.getPoint(1), new THREE.Vector3((rand() - 0.5) * 0.3, 1, (rand() - 0.5) * 0.3).normalize(), 1.6 * size, 1);
      return;
    }
    const children = depth === 1 ? 3 + Math.floor(rand() * 2) : 3;
    for (let c = 0; c < children; c++) {
      const t = 0.35 + ((c + rand() * 0.7) / children) * 0.65;
      const cd = deviate(curve.getTangent(Math.min(t, 1)), 0.5 + rand() * 0.4, outward, 0.3, rand);
      grow(curve.getPoint(Math.min(t, 1)), cd, len * (0.58 + rand() * 0.14), depth + 1);
    }
  };
  grow(new THREE.Vector3(0, -0.3, 0), new THREE.Vector3((rand() - 0.5) * 0.15, 1, (rand() - 0.5) * 0.15).normalize(), (1.5 + rand() * 0.3) * size, 0);

  // ---- leaf cards in clumps round the twigs
  const box = new THREE.Box3();
  anchors.forEach((a) => box.expandByPoint(a.p));
  const centre = box.getCenter(new THREE.Vector3());
  const half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5).addScalar(0.4 * size);
  const tint = opts.tint ?? new THREE.Color(1, 1, 1);
  const total = Math.round((opts.cards ?? 2300) * size * size);
  const cards: Card[] = [];
  for (let i = 0; i < total; i++) {
    const a = anchors[Math.floor(rand() * anchors.length)];
    const spread = a.twig ? 0.36 : 0.42;
    const p = a.p.clone().add(tmp.set((rand() - 0.5) * 2, (rand() - 0.25) * 1.3, (rand() - 0.5) * 2).multiplyScalar(spread));
    const out = p.clone().sub(centre).divide(half);
    const depthIn = out.length(); // 0 deep inside the crown, ~1 at its surface
    out.normalize();
    const n = new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize().lerp(out, 0.55).normalize();
    const ax1 = new THREE.Vector3(0, 1, 0).cross(n);
    if (ax1.lengthSq() < 1e-4) ax1.set(1, 0, 0);
    ax1.normalize().applyAxisAngle(n, rand() * Math.PI * 2);
    const ax2 = new THREE.Vector3().crossVectors(n, ax1);
    const s = 0.2 + rand() * 0.1;
    const inner = depthIn < 0.5;
    // leaves deep in a crown are much darker than the sunlit outer shell
    const shade = lerp(0.5, 1, smoothstep(0.2, 1, depthIn)) * lerp(0.78, 1.05, smoothstep(-0.6, 0.8, out.y));
    const hue = 0.94 + rand() * 0.12;
    cards.push({
      centre: p,
      ax1,
      ax2,
      su: s,
      sv: s,
      sn: n.clone().lerp(out, 0.75).normalize(),
      cell: inner ? 3 : Math.floor(rand() * 3),
      color: new THREE.Color(tint.r * shade * hue, tint.g * shade, tint.b * shade * (2 - hue)),
    });
  }
  return { wood: woodGeometry(limbs), foliage: cardGeometry(cards) };
}

// ---------------------------------------------------------------------------
// conifer

/** A spruce: whorls of level, sagging, up-tipped branches round a straight stem, all in needle sprays. */
export function coniferTree(seed: number, opts: WoodlandOptions = {}): TreeGeometry {
  const size = opts.size ?? 1;
  const rand = mulberry32(seed);
  const H = (4.5 + rand() * 0.6) * size;
  const limbs: Limb[] = [];
  const anchors: Array<{ p: THREE.Vector3; dir: THREE.Vector3; light: number; rel: number }> = [];
  const stem = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.3, 0),
    new THREE.Vector3((rand() - 0.5) * 0.08, H * 0.35, (rand() - 0.5) * 0.08),
    new THREE.Vector3((rand() - 0.5) * 0.08, H * 0.7, (rand() - 0.5) * 0.08),
    new THREE.Vector3(0, H, 0),
  ]);
  const trunk = 0.2 * Math.pow(size, 0.8);
  limbs.push({ curve: stem, r0: trunk, r1: 0.012, segs: 16, radial: 10 });
  const stemAt = (y: number) => stem.getPoint(THREE.MathUtils.clamp((y + 0.3) / (H + 0.3), 0, 1));

  const addAnchors = (curve: THREE.CatmullRomCurve3, from: number, spacing: number, rel: number, lightFrom: number, lightTo: number) => {
    const len = curve.getLength();
    const n = Math.max(2, Math.round((len * (1 - from)) / spacing));
    for (let i = 0; i < n; i++) {
      const t = from + ((i + 0.5) / n) * (1 - from);
      anchors.push({ p: curve.getPoint(t), dir: curve.getTangent(t), light: lerp(lightFrom, lightTo, t), rel });
    }
  };

  const up = new THREE.Vector3(0, 1, 0);
  let y = 0.7 * size;
  let az0 = rand() * Math.PI * 2;
  while (y < H - 0.3) {
    const rel = (y - 0.7 * size) / (H - 0.7 * size); // 0 at the bottom whorl, 1 at the top
    const n = 5 + Math.floor(rand() * 2);
    for (let c = 0; c < n; c++) {
      const az = az0 + (c / n) * Math.PI * 2 + (rand() - 0.5) * 0.5;
      const L = (0.22 + 1.5 * Math.pow(1 - rel, 1.05)) * size * (0.88 + rand() * 0.24);
      const flat = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
      // lower branches droop from the stem; all of them sag, then turn up at the tip
      const elev0 = lerp(-0.42, 0.35, rel) + (rand() - 0.5) * 0.15;
      const start = stemAt(y).addScaledVector(flat, 0.03);
      const pts = [start.clone()];
      const p = start.clone();
      [elev0, elev0 - 0.12, elev0 + 0.12, elev0 + 0.32].forEach((e) => {
        p.addScaledVector(tmp.copy(flat).multiplyScalar(Math.cos(e)).setY(Math.sin(e)), L / 4);
        pts.push(p.clone());
      });
      const curve = new THREE.CatmullRomCurve3(pts);
      const r0 = (0.01 + 0.026 * (L / (1.7 * size))) * Math.sqrt(size);
      limbs.push({ curve, r0, r1: 0.006, segs: 5, radial: 4 });
      addAnchors(curve, 0.12, 0.13, rel, 0.35, 1);
      // side shoots, alternating, swept forward along the branch
      if (L > 0.45) {
        const m = Math.floor(L / 0.2) * 2;
        for (let k = 0; k < m; k++) {
          const t = 0.18 + (Math.floor(k / 2) / (m / 2)) * 0.7 + rand() * 0.04;
          const side = k % 2 ? 1 : -1;
          const tan = curve.getTangent(t);
          const bd = tan.clone().applyAxisAngle(up, side * (0.85 + rand() * 0.3)).setY(tan.y - 0.08).normalize();
          const bl = L * 0.34 * (1 - t * 0.5);
          const s0 = curve.getPoint(t);
          const sc = new THREE.CatmullRomCurve3([s0, s0.clone().addScaledVector(bd, bl * 0.5).setY(s0.y - bl * 0.05), s0.clone().addScaledVector(bd, bl).setY(s0.y + bl * 0.06)]);
          limbs.push({ curve: sc, r0: 0.01, r1: 0.004, segs: 3, radial: 3 });
          addAnchors(sc, 0.2, 0.13, rel, lerp(0.35, 1, t) * 0.9, 1);
        }
      }
    }
    y += (0.3 + rand() * 0.08) * size;
    az0 += 2.4;
  }
  // the leading shoot at the very top
  const top = new THREE.CatmullRomCurve3([stemAt(H - 0.6), stemAt(H - 0.3), new THREE.Vector3(0, H + 0.15, 0)]);
  addAnchors(top, 0, 0.1, 1, 1, 1);

  // ---- needle sprays laid along the branches, facing mostly up
  const tint = opts.tint ?? new THREE.Color(1, 1, 1);
  const total = Math.round((opts.cards ?? 3600) * size * size);
  const perAnchor = total / anchors.length;
  const cards: Card[] = [];
  let carry = 0;
  for (const a of anchors) {
    carry += perAnchor;
    for (; carry >= 1; carry--) {
      // sprays fan round their shoot, and many hang down from it, as on a spruce
      const dir = a.dir.clone().add(tmp.set(rand() - 0.5, (rand() - 0.5) * 0.5 - rand() * 0.6, rand() - 0.5).multiplyScalar(0.45)).normalize();
      const side = new THREE.Vector3().crossVectors(dir, up);
      if (side.lengthSq() < 1e-4) side.set(1, 0, 0).applyAxisAngle(up, rand() * Math.PI * 2);
      side.normalize();
      // roll each spray a little round its shoot
      side.applyAxisAngle(dir, (rand() - 0.5) * 1.2);
      const su = 0.16 + rand() * 0.05;
      const sv = 0.24 + rand() * 0.08;
      const centre = a.p.clone().add(tmp.set(rand() - 0.5, (rand() - 0.5) * 0.8 - 0.1, rand() - 0.5).multiplyScalar(0.2)).addScaledVector(dir, sv * 0.5);
      // the crown is a cone: light it from its own outward-and-up normal
      const out = new THREE.Vector3(centre.x, 0, centre.z);
      if (out.lengthSq() < 1e-4) out.set(0, 1, 0);
      out.normalize().setY(0.55).normalize();
      const cardN = new THREE.Vector3().crossVectors(side, dir).normalize();
      if (cardN.y < 0) cardN.negate();
      const shade = lerp(0.55, 1, a.light) * lerp(0.82, 1.05, a.rel);
      cards.push({
        centre,
        ax1: side,
        ax2: dir,
        su,
        sv,
        sn: cardN.lerp(out, 0.6).normalize(),
        cell: a.light < 0.55 ? 3 : Math.floor(rand() * 3),
        color: new THREE.Color(tint.r * shade, tint.g * shade, tint.b * shade),
      });
    }
  }
  return { wood: woodGeometry(limbs), foliage: cardGeometry(cards) };
}

// ---------------------------------------------------------------------------
// materials

/** Bark material for the given kind (textured, with relief from the same painting). */
export function woodlandBarkMaterial(kind: WoodKind) {
  const bark = cached(`bark-${kind}`, () => barkTexture(kind));
  return new THREE.MeshStandardMaterial({ map: bark, bumpMap: bark, bumpScale: 1.5, vertexColors: true, roughness: 0.9 });
}

/**
 * Leaf or needle cards: alpha-cut, both sides lit alike from the crown's soft
 * normals, with a faint glow from the texture for light through the leaves.
 */
export function woodlandFoliageMaterial(kind: WoodKind) {
  const map = cached(`foliage-${kind}`, () => foliageTexture(kind));
  const m = new THREE.MeshStandardMaterial({
    map,
    vertexColors: true,
    alphaTest: 0.45,
    alphaToCoverage: true,
    side: THREE.DoubleSide,
    roughness: kind === "conifer" ? 0.85 : 0.72,
    emissive: new THREE.Color(kind === "conifer" ? "#0d160c" : "#1c2a0e"),
    emissiveMap: map,
  });
  m.onBeforeCompile = (shader) => {
    // undo three's flip of the normal on back faces
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <normal_fragment_begin>",
      "#include <normal_fragment_begin>\nnormal *= faceDirection;",
    );
  };
  m.customProgramCacheKey = () => `woodland-foliage-${kind}`;
  return m;
}
