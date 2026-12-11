/**
 * Cherry blossom trees, built the way a real one grows: a short trunk that
 * splits into a few spreading scaffold limbs, each dividing into branches and
 * then fine twigs. The blossom is thousands of small cards, each painted with a
 * cluster of five-petalled sakura flowers (notched petals, a deep pink eye,
 * stamens, the odd bud and young bronze leaf), packed along the twigs.
 *
 * The bark and blossom textures are painted once and shared by every tree.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { mulberry32, lerp, smoothstep, fbm } from "@/lib/math";
import { taperedTube } from "@/components/character/geometry";
import type { TreeGeometry } from "./treeGeometry";

// ---------------------------------------------------------------------------
// textures

let textures: { bark: THREE.CanvasTexture; blossom: THREE.CanvasTexture } | null = null;

/** Shared bark and blossom textures (painted on first use, kept for the session). */
export function cherryTextures() {
  if (!textures) textures = { bark: barkTexture(), blossom: blossomTexture() };
  return textures;
}

/**
 * Cherry bark: smooth, dark reddish grey-brown, banded across the trunk, with
 * the pale horizontal lenticels cherries are known for. x runs round the
 * branch (tiles), y along it.
 */
function barkTexture() {
  const W = 256;
  const H = 512;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(W, H);
  const dark = new THREE.Color("#5d4640");
  const mid = new THREE.Color("#977469");
  const warm = new THREE.Color("#94634f");
  const col = new THREE.Color();
  // seamless round the branch: blend the noise with itself one period over
  const n = (x: number, y: number) => {
    const t = x / W;
    return lerp(fbm(x / 34, y / 9, 4), fbm((x - W) / 34, y / 9, 4), t);
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const a = n(x, y);
      const b = lerp(fbm(x / 9 + 50, y / 30, 2), fbm((x - W) / 9 + 50, y / 30, 2), x / W);
      col.copy(dark).lerp(mid, smoothstep(0.25, 0.75, a)).lerp(warm, smoothstep(0.55, 0.8, b) * 0.5);
      const k = (y * W + x) * 4;
      img.data[k] = col.r * 255;
      img.data[k + 1] = col.g * 255;
      img.data[k + 2] = col.b * 255;
      img.data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const rand = mulberry32(5);
  // thin peeling bands running round the trunk
  for (let i = 0; i < 40; i++) {
    const y = rand() * H;
    ctx.strokeStyle = rand() < 0.5 ? "rgba(140,108,92,0.35)" : "rgba(25,16,14,0.4)";
    ctx.lineWidth = 0.8 + rand() * 1.5;
    ctx.beginPath();
    const x0 = rand() * W;
    const len = 40 + rand() * 120;
    ctx.moveTo(x0, y);
    ctx.lineTo(x0 + len, y + (rand() - 0.5) * 3);
    ctx.stroke();
  }
  // lenticels: short pale dashes with a shadowed lower lip, wrapped round the seam
  for (let i = 0; i < 230; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const w = 6 + rand() * 22;
    const h = 1.5 + rand() * 2;
    for (const ox of [0, -W, W]) {
      ctx.fillStyle = "rgba(20,12,10,0.45)";
      ctx.fillRect(x + ox, y + h * 0.7, w, h * 0.6);
      ctx.fillStyle = `rgba(${170 + rand() * 30},${140 + rand() * 25},${118 + rand() * 20},0.75)`;
      ctx.fillRect(x + ox, y, w, h);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

const PETAL_BASE = "#f0a2bb";
const PETAL_MID = "#f8cddb";
const PETAL_EDGE = "#fff5f7";

/** One sakura flower: five notched petals, a deep pink eye and a ring of stamens. */
function drawFlower(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number, squash: number, rand: () => number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(1, squash);
  // the odd flower pinker or whiter than its neighbours
  const pink = rand();
  for (let k = 0; k < 5; k++) {
    ctx.save();
    ctx.rotate((k / 5) * Math.PI * 2 + (rand() - 0.5) * 0.12);
    const pr = r * (0.92 + rand() * 0.12);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, pr);
    g.addColorStop(0, pink < 0.3 ? "#e98aa8" : PETAL_BASE);
    g.addColorStop(0.32, PETAL_MID);
    g.addColorStop(1, pink > 0.7 ? "#ffffff" : PETAL_EDGE);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-0.5 * pr, -0.2 * pr, -0.62 * pr, -0.9 * pr, -0.16 * pr, -pr);
    // the notch at the tip of each petal
    ctx.lineTo(0, -0.84 * pr);
    ctx.lineTo(0.16 * pr, -pr);
    ctx.bezierCurveTo(0.62 * pr, -0.9 * pr, 0.5 * pr, -0.2 * pr, 0, 0);
    ctx.fill();
    // faint veins and a soft edge
    ctx.strokeStyle = "rgba(214,120,150,0.22)";
    ctx.lineWidth = Math.max(0.6, r * 0.025);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -0.1 * pr);
    ctx.lineTo(0, -0.7 * pr);
    ctx.stroke();
    ctx.restore();
  }
  // eye
  const eye = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.26);
  eye.addColorStop(0, "#9e2048");
  eye.addColorStop(0.6, "#d4587e");
  eye.addColorStop(1, "rgba(242,176,196,0)");
  ctx.fillStyle = eye;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.26, 0, Math.PI * 2);
  ctx.fill();
  // stamens with golden anthers
  const n = 14 + Math.floor(rand() * 8);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand() * 0.3;
    const len = r * (0.26 + rand() * 0.16);
    const ex = Math.cos(a) * len;
    const ey = Math.sin(a) * len;
    ctx.strokeStyle = "rgba(248,226,232,0.95)";
    ctx.lineWidth = Math.max(0.5, r * 0.018);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.fillStyle = "#d9a23c";
    ctx.beginPath();
    ctx.arc(ex, ey, Math.max(0.8, r * 0.035), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawBud(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = "#7d6a3c"; // sepals
  ctx.beginPath();
  ctx.ellipse(0, r * 0.5, r * 0.32, r * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createLinearGradient(0, -r, 0, r * 0.4);
  g.addColorStop(0, "#f7c1d1");
  g.addColorStop(1, "#d9567f");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.1, r * 0.36, r * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** A young, bronze-green serrated leaf, as they unfurl with the blossom. */
function drawLeaf(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, rot: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  const w = len * 0.36;
  const g = ctx.createLinearGradient(0, 0, 0, -len);
  g.addColorStop(0, "#6f7a36");
  g.addColorStop(1, "#a06a3a");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  const teeth = 9;
  for (let i = 1; i <= teeth; i++) {
    const t = i / teeth;
    const ww = Math.sin(Math.PI * Math.pow(t, 0.8)) * w;
    ctx.lineTo(-ww - (i % 2) * len * 0.012, -len * t);
  }
  for (let i = teeth; i >= 0; i--) {
    const t = i / teeth;
    const ww = Math.sin(Math.PI * Math.pow(t, 0.8)) * w;
    ctx.lineTo(ww + (i % 2) * len * 0.012, -len * t);
  }
  ctx.fill();
  ctx.strokeStyle = "rgba(60,50,20,0.5)";
  ctx.lineWidth = Math.max(0.6, len * 0.02);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -len * 0.95);
  ctx.stroke();
  ctx.restore();
}

/**
 * The blossom atlas, 2 x 2 cells: two loose clusters, one with buds and young
 * leaves, and one dense mass for the inside of the crown.
 */
function blossomTexture() {
  const S = 1024;
  const C = S / 2;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const ctx = c.getContext("2d")!;
  // nearly transparent petal colour rather than transparent black, so the mipmaps
  // don't grow dark fringes round the flowers
  ctx.fillStyle = "rgba(249,214,225,0.004)";
  ctx.fillRect(0, 0, S, S);
  const rand = mulberry32(31);
  for (let cell = 0; cell < 4; cell++) {
    const ox = (cell % 2) * C;
    const oy = Math.floor(cell / 2) * C;
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, C, C);
    ctx.clip();
    const dense = cell === 3;
    const groups = dense ? 6 : 3;
    for (let gi = 0; gi < groups; gi++) {
      // each group hangs from one spur on long, thin stalks
      const gx = ox + C * (0.25 + rand() * 0.5);
      const gy = oy + C * (0.25 + rand() * 0.5);
      const flowers = dense ? 5 : 3 + Math.floor(rand() * 3);
      const spots: Array<[number, number, number]> = [];
      for (let f = 0; f < flowers; f++) {
        const a = rand() * Math.PI * 2;
        const d = C * (0.06 + rand() * (dense ? 0.3 : 0.2));
        spots.push([gx + Math.cos(a) * d, gy + Math.sin(a) * d, C * (dense ? 0.085 : 0.075 + rand() * 0.02)]);
      }
      ctx.strokeStyle = "#8c7a4a";
      ctx.lineWidth = 2.2;
      for (const [x, y] of spots) {
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.quadraticCurveTo((gx + x) / 2, (gy + y) / 2 + 6, x, y);
        ctx.stroke();
      }
      if (cell === 2 && gi < 1) drawLeaf(ctx, gx, gy, C * (0.2 + rand() * 0.08), rand() * Math.PI * 2);
      for (const [x, y, r] of spots) {
        if (cell === 2 && rand() < 0.3) drawBud(ctx, x, y, r * 0.5, rand() * Math.PI * 2);
        // squashed a little, as if turned to face a different way
        else drawFlower(ctx, x, y, r, rand() * Math.PI * 2, 0.62 + rand() * 0.38, rand);
      }
    }
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// ---------------------------------------------------------------------------
// geometry

export interface CherryOptions {
  /** Overall scale of the tree. */
  size?: number;
  /** Roughly how many blossom cards for a tree of size 1 (scales with the crown's area). */
  cards?: number;
  /** Multiplies the blossom colour: white for pale yoshino, pinker for others. */
  tint?: THREE.Color;
}

interface Limb {
  curve: THREE.CatmullRomCurve3;
  depth: number;
}

const tmpV = new THREE.Vector3();

/** Turn `dir` away from itself by `angle`, round a random axis, leaning outward from the trunk. */
function deviate(dir: THREE.Vector3, angle: number, outward: THREE.Vector3, rand: () => number) {
  const axis = new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).cross(dir).normalize();
  const d = dir.clone().applyAxisAngle(axis, angle);
  // cherries spread wide: pull every branch a little outward and toward the horizontal
  d.addScaledVector(outward, 0.35);
  d.y *= 0.8;
  return d.normalize();
}

/** A cherry tree of the given seed: branching wood plus blossom cards. */
export function cherryTree(seed: number, opts: CherryOptions = {}): TreeGeometry {
  const size = opts.size ?? 1;
  const rand = mulberry32(seed);
  const limbs: Limb[] = [];
  const anchors: Array<{ p: THREE.Vector3; twig: boolean }> = [];
  // a big tree branches once more, rather than having longer, barer limbs
  const levels = size > 1.5 ? 4 : 3;

  // grow one limb as a gently arching curve, then its children along its outer half
  const grow = (start: THREE.Vector3, dir: THREE.Vector3, len: number, depth: number) => {
    const pts = [start.clone()];
    const d = dir.clone();
    const steps = depth <= 1 ? 4 : 3;
    const p = start.clone();
    for (let i = 1; i <= steps; i++) {
      // arching: rises, then levels and droops a touch toward the tip on the finer branches
      d.y -= depth >= levels - 1 ? 0.12 : 0.05;
      d.add(tmpV.set(rand() - 0.5, (rand() - 0.5) * 0.4, rand() - 0.5).multiplyScalar(0.22)).normalize();
      p.addScaledVector(d, len / steps);
      pts.push(p.clone());
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    limbs.push({ curve, depth });
    // blossom along the twigs and the outer part of the branches they grow from
    const twig = depth === levels;
    if (depth >= 2) for (let t = twig ? 0.2 : depth === levels - 1 ? 0.55 : 0.35; t <= 1.001; t += 0.2) anchors.push({ p: curve.getPoint(Math.min(t, 1)), twig });
    if (twig) return;
    const outward = new THREE.Vector3(p.x, 0, p.z).normalize();
    const children = depth === 0 ? 4 + Math.floor(rand() * 2) : depth < levels - 1 ? levels - 1 : 2 + Math.floor(rand() * 2);
    for (let c = 0; c < children; c++) {
      if (depth === 0) {
        // scaffold limbs from the top of the trunk, spread evenly round it
        const az = (c / children) * Math.PI * 2 + rand() * 0.5;
        // an old, big tree spreads lower and wider
        const elev = levels === 4 ? 0.4 + rand() * 0.35 : 0.55 + rand() * 0.4;
        const cd = new THREE.Vector3(Math.cos(az) * Math.cos(elev), Math.sin(elev), Math.sin(az) * Math.cos(elev));
        grow(curve.getPoint(0.86 + rand() * 0.14), cd, (levels === 4 ? 1.25 + rand() * 0.5 : 1.5 + rand() * 0.6) * size, 1);
      } else {
        const from = levels === 4 && depth <= 2 ? 0.3 : 0.45;
        const t = from + ((c + rand() * 0.6) / children) * (1 - from);
        const tan = curve.getTangent(Math.min(t, 1));
        const cd = deviate(tan, 0.5 + rand() * 0.45, outward, rand);
        grow(curve.getPoint(Math.min(t, 1)), cd, len * (0.55 + rand() * 0.15), depth + 1);
      }
    }
  };
  const lean = new THREE.Vector3((rand() - 0.5) * 0.3, 1, (rand() - 0.5) * 0.3).normalize();
  grow(new THREE.Vector3(0, -0.3, 0), lean, (1.75 + rand() * 0.35) * size, 0);

  // ---- wood: tapering tubes, with bark UVs in metres so the texture keeps its scale.
  // Radii count back from the twigs, which are as fine on a big tree as on a small one.
  const thick = Math.sqrt(size);
  const RADII: Array<[number, number]> = [[0.03, 0.011], [0.065, 0.032], [0.13 * thick, 0.065 * thick], [0.2 * thick, 0.1 * thick]];
  const RADIAL = [3, 4, 6, 8];
  const woods: THREE.BufferGeometry[] = [];
  const white = new THREE.Color(1, 1, 1);
  for (const l of limbs) {
    const k = levels - l.depth; // 0 for a twig
    // the trunk thickens more slowly than the tree grows, or a big one looks clumsy
    const trunk = 0.3 * Math.pow(size, 0.8);
    const [r0, r1] = l.depth === 0 ? [trunk, trunk * 0.6] : RADII[k];
    const length = l.curve.getLength();
    const segs = l.depth === 0 ? 16 : k >= 2 ? 8 : k === 1 ? 4 : 3;
    const g = taperedTube(l.curve, segs, l.depth === 0 ? 12 : RADIAL[k], r0, r1, white);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    const around = Math.max(1, Math.round((Math.PI * 2 * r0) / 0.45));
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * around, (uv.getX(i) * length) / 0.9);
    woods.push(g);
  }
  const wood = mergeGeometries(woods)!;
  woods.forEach((g) => g.dispose());

  // ---- blossom cards round the twigs
  const box = new THREE.Box3();
  anchors.forEach((a) => box.expandByPoint(a.p));
  const centre = box.getCenter(new THREE.Vector3());
  const half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5).addScalar(0.4 * size);
  const tint = opts.tint ?? white;
  const total = Math.round((opts.cards ?? 1500) * size * size);
  const pos: number[] = [];
  const nor: number[] = [];
  const uvs: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const n = new THREE.Vector3();
  const out = new THREE.Vector3();
  const ax1 = new THREE.Vector3();
  const ax2 = new THREE.Vector3();
  const sn = new THREE.Vector3();
  const corner = new THREE.Vector3();
  for (let i = 0; i < total; i++) {
    const a = anchors[Math.floor(rand() * anchors.length)];
    // blossom crowds along and just above the twigs
    const spread = a.twig ? 0.28 : 0.36;
    const p = a.p.clone().add(tmpV.set((rand() - 0.5) * 2, (rand() - 0.3) * 1.4, (rand() - 0.5) * 2).multiplyScalar(spread));
    out.copy(p).sub(centre).divide(half);
    const depthIn = out.length(); // 0 deep inside the crown, ~1 at its surface
    out.normalize();
    n.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize().lerp(out, 0.6).normalize();
    ax1.set(0, 1, 0).cross(n);
    if (ax1.lengthSq() < 1e-4) ax1.set(1, 0, 0);
    ax1.normalize().applyAxisAngle(n, rand() * Math.PI * 2);
    ax2.crossVectors(n, ax1);
    const s = 0.17 + rand() * 0.08; // half-size: real-sized clusters, not scaled up with the tree
    const inner = depthIn < 0.55;
    const cell = inner ? 3 : rand() < 0.06 ? 2 : Math.floor(rand() * 2);
    const u0 = (cell % 2) * 0.5;
    const v0 = cell < 2 ? 0.5 : 0; // canvas row 0 is the texture's top (v = 1)
    // shade: darker deep in the crown and underneath, sunnier on top
    const shade = lerp(0.74, 1, smoothstep(0.25, 1, depthIn)) * lerp(0.82, 1.04, smoothstep(-0.6, 0.8, out.y));
    // light the cards as one soft volume rather than as separate flat planes
    sn.copy(n).lerp(out, 0.75).normalize();
    const base = pos.length / 3;
    for (const [cu, cv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      corner.copy(p).addScaledVector(ax1, cu * s).addScaledVector(ax2, cv * s);
      pos.push(corner.x, corner.y, corner.z);
      nor.push(sn.x, sn.y, sn.z);
      uvs.push(u0 + (cu > 0 ? 0.5 : 0), v0 + (cv > 0 ? 0.5 : 0));
      col.push(tint.r * shade, tint.g * shade, tint.b * shade);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const foliage = new THREE.BufferGeometry();
  foliage.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  foliage.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  foliage.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  foliage.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  foliage.setIndex(idx);
  foliage.computeBoundingSphere();
  return { wood, foliage };
}

/** Bark material (textured, with a little relief from the same painting). */
export function cherryBarkMaterial() {
  const { bark } = cherryTextures();
  return new THREE.MeshStandardMaterial({ map: bark, bumpMap: bark, bumpScale: 2, vertexColors: true, roughness: 0.82 });
}

/**
 * Blossom material: alpha-cut flower cards. Both sides of a card are lit the
 * same way (by the crown's soft outward normals), and a faint pink glow from
 * the texture stands in for light coming through the thin petals, so blossom
 * in shade stays pink rather than turning grey.
 */
export function cherryBlossomMaterial() {
  const { blossom } = cherryTextures();
  const m = new THREE.MeshStandardMaterial({
    map: blossom,
    vertexColors: true,
    alphaTest: 0.42,
    alphaToCoverage: true,
    side: THREE.DoubleSide,
    roughness: 0.78,
    emissive: new THREE.Color("#5a2c3a"),
    emissiveMap: blossom,
  });
  m.onBeforeCompile = (shader) => {
    // undo three's flip of the normal on back faces
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <normal_fragment_begin>",
      "#include <normal_fragment_begin>\nnormal *= faceDirection;",
    );
  };
  m.customProgramCacheKey = () => "cherry-blossom";
  return m;
}
