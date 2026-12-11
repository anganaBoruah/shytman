/**
 * The jeans, waist to hem, as one continuous skinned surface, so there's no
 * line where a pelvis shape meets the thighs or a thigh meets a shin.
 *
 * Each leg is a ring of four elliptical quarters (outer, front, inner, back)
 * swept down the body. Above the crotch, each leg's ring is half of the hip
 * oval: its inner half folds flat onto the midline, so the two halves meet as
 * one smooth waist. Below the crotch the ring gradually becomes the leg's own
 * oval, slim through the knee and flaring over the shoe.
 *
 * Vertices are weighted hips → thigh through the hip, and thigh → shin across
 * the knee, so the fabric bends with the leg instead of the leg poking out.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { smoothstep, lerp } from "@/lib/math";

type Table = Array<[number, number]>;

// Profiles in hips space (y up from the hips joint) for the left leg (+x), rows top → bottom.
// With the rig at rest, the thigh and shin joints sit at x = 0.093 and the shin joint at
// y = -0.495; below the knee, (outer + inner) / 2 stays on that line so the leg is round about it.
/** Outermost x of the hip and leg. */
const OUTER: Table = [
  [0.13, 0.13], [0.1, 0.145], [0.055, 0.164], [0, 0.175], [-0.04, 0.177], [-0.1, 0.171],
  [-0.2, 0.163], [-0.3, 0.156], [-0.4, 0.152], [-0.5, 0.151], [-0.565, 0.147], [-0.665, 0.15],
  [-0.765, 0.159], [-0.855, 0.171], [-0.92, 0.176],
];
/** Inner edge x of the leg once it has separated from the other one: thighs close at the top. */
const INNER: Table = [
  [-0.04, 0.0], [-0.12, 0.004], [-0.2, 0.018], [-0.3, 0.028], [-0.4, 0.033], [-0.5, 0.035],
  [-0.565, 0.039], [-0.665, 0.036], [-0.765, 0.027], [-0.855, 0.015], [-0.92, 0.01],
];
/** How far the front reaches forward. */
const FRONT: Table = [
  [0.13, 0.074], [0.1, 0.084], [0.055, 0.096], [0, 0.103], [-0.05, 0.097], [-0.1, 0.088],
  [-0.2, 0.078], [-0.3, 0.069], [-0.4, 0.063], [-0.5, 0.058], [-0.565, 0.054], [-0.665, 0.057],
  [-0.765, 0.066], [-0.855, 0.078], [-0.92, 0.083],
];
/** How far the seat and back of the leg reach back. */
const BACK: Table = [
  [0.13, 0.098], [0.1, 0.108], [0.055, 0.122], [0, 0.132], [-0.04, 0.135], [-0.08, 0.126],
  [-0.12, 0.104], [-0.17, 0.085], [-0.25, 0.074], [-0.35, 0.065], [-0.5, 0.058], [-0.565, 0.054],
  [-0.665, 0.057], [-0.765, 0.066], [-0.855, 0.078], [-0.92, 0.083],
];
const TOP = 0.13;
const HEM = -0.92;
const KNEE = -0.495;
const OVERLAP = 0.004; // how far the folded inner half reaches past the midline (hidden inside the other half)

/** Smooth (cubic Hermite, Catmull-Rom tangents) interpolation of a table sorted by descending y. */
function sample(t: Table, y: number) {
  if (y >= t[0][0]) return t[0][1];
  const n = t.length - 1;
  if (y <= t[n][0]) return t[n][1];
  let i = 0;
  while (t[i + 1][0] > y) i++;
  const [y0, v0] = t[i];
  const [y1, v1] = t[i + 1];
  const slope = (k: number) => {
    const a = t[Math.max(k - 1, 0)];
    const b = t[Math.min(k + 1, n)];
    return (b[1] - a[1]) / (b[0] - a[0]);
  };
  const h = y1 - y0;
  const s = (y - y0) / h;
  const m0 = slope(i) * h;
  const m1 = slope(i + 1) * h;
  const s2 = s * s;
  const s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * v0 + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * v1 + (s3 - s2) * m1;
}

const RADIAL = 48; // a multiple of 4, so columns land on the quarter points
const ROWS = 140;

/** Point on the left leg (+x) at ring angle `phi` (0 = outward, PI/2 = front, PI = inner, 3PI/2 = back). */
function point(phi: number, y: number, out: THREE.Vector3) {
  // 0 above the crotch (half of the hip oval), 1 once the leg is its own oval
  const k = smoothstep(-0.035, -0.105, y);
  // the front stays whole a little lower than the seat, and the fronts of the thighs stay
  // close together, so the legs part in a soft fold rather than a deep V
  const kFront = smoothstep(-0.06, -0.15, y) * lerp(0.7, 1, smoothstep(-0.15, -0.4, y));
  const outer = sample(OUTER, y);
  const inner = k * sample(INNER, y) - (1 - k) * OVERLAP;
  const mid = (outer + sample(INNER, y)) / 2;
  const c = Math.cos(phi);
  const s = Math.sin(phi);
  const cx = mid * (s >= 0 ? kFront : k);
  const rx = c >= 0 ? outer - cx : cx - inner;
  const rz = s >= 0 ? sample(FRONT, y) : sample(BACK, y);
  const x = Math.max(cx + rx * c, -OVERLAP);
  let z = rz * s;
  // a soft seam groove down the centre back of the seat
  if (z < 0) z *= 1 - 0.05 * Math.exp(-((x / 0.02) ** 2)) * smoothstep(0.09, 0.02, y) * smoothstep(-0.12, -0.04, y);
  return out.set(x, y, z);
}

/** Weights of [hips, thigh, shin]. The seat stays with the hips a little longer than the front. */
function weights(phi: number, y: number): [number, number, number] {
  const back = Math.max(0, -Math.sin(phi));
  const top = -0.02 - back * 0.035;
  const thigh = smoothstep(top, top - 0.12, y);
  const shin = smoothstep(KNEE + 0.03, KNEE - 0.035, y);
  return [1 - thigh, thigh * (1 - shin), thigh * shin];
}

/** The left (+x) or right (-x) leg, with its half of the waist. */
function legGeometry(side: 1 | -1, thighBone: number, shinBone: number) {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const skinIndex: number[] = [];
  const skinWeight: number[] = [];
  const p = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const tPhi = new THREE.Vector3();
  const tY = new THREE.Vector3();
  const n = new THREE.Vector3();
  const e = 1e-4;
  const frontCol = RADIAL / 4;
  const backCol = (3 * RADIAL) / 4;
  for (let i = 0; i <= ROWS; i++) {
    const y = lerp(TOP, HEM, i / ROWS);
    for (let j = 0; j <= RADIAL; j++) {
      const phi = (j / RADIAL) * Math.PI * 2;
      const col = j % RADIAL;
      point(phi, y, p);
      // tangent round the ring; on the front and back midline take it from the outer side,
      // so both halves of the waist share one normal there and meet without a crease
      if (col === frontCol) tPhi.subVectors(point(phi, y, a), point(phi - e, y, b));
      else if (col === backCol) tPhi.subVectors(point(phi + e, y, a), point(phi, y, b));
      else tPhi.subVectors(point(phi + e, y, a), point(phi - e, y, b));
      tY.subVectors(point(phi, y + e, a), point(phi, y - e, b));
      n.crossVectors(tY, tPhi);
      if (col === frontCol || col === backCol) n.x = 0;
      n.normalize();
      pos.push(p.x * side, p.y, p.z);
      nor.push(n.x * side, n.y, n.z);
      // u: once round each leg (the texture seam lands on the outer side seam); v: ~7 repeats a metre
      uv.push(j / RADIAL, ((TOP - y) * 7) / 3);
      const [wh, wt, ws] = weights(phi, y);
      skinIndex.push(0, thighBone, shinBone, 0);
      skinWeight.push(wh, wt, ws, 0);
    }
  }
  const idx: number[] = [];
  const stride = RADIAL + 1;
  for (let i = 0; i < ROWS; i++) {
    for (let j = 0; j < RADIAL; j++) {
      const v0 = i * stride + j;
      const v2 = v0 + stride;
      idx.push(v0, v2, v0 + 1, v0 + 1, v2, v2 + 1);
    }
  }
  // wind every triangle to face the way its normals point (the right leg is mirrored)
  for (let t = 0; t < idx.length; t += 3) {
    const [i0, i1, i2] = [idx[t], idx[t + 1], idx[t + 2]];
    p.fromArray(pos, i0 * 3);
    a.fromArray(pos, i1 * 3).sub(p);
    b.fromArray(pos, i2 * 3).sub(p);
    n.crossVectors(a, b);
    tY.fromArray(nor, i0 * 3).add(tPhi.fromArray(nor, i1 * 3)).add(a.fromArray(nor, i2 * 3));
    if (n.dot(tY) < 0) {
      idx[t + 1] = i2;
      idx[t + 2] = i1;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skinIndex, 4));
  g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skinWeight, 4));
  g.setIndex(idx);
  return g;
}

/** A point `off` out from the surface of the given leg (normal taken from the surface around it). */
function surface(side: 1 | -1, phi: number, y: number, off: number) {
  const p = point(phi, y, new THREE.Vector3());
  const e = 1e-4;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const tPhi = new THREE.Vector3().subVectors(point(phi + e, y, a), point(phi - e, y, b));
  const tY = new THREE.Vector3().subVectors(point(phi, y + e, a), point(phi, y - e, b));
  p.addScaledVector(new THREE.Vector3().crossVectors(tY, tPhi).normalize(), off);
  p.x *= side;
  return p;
}

/** A stitch line through (phi, y) key points, sampled densely so it hugs the surface. */
function stitch(side: 1 | -1, keys: Array<[number, number]>, radius: number) {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < keys.length - 1; i++) {
    const steps = 6;
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      pts.push(surface(side, lerp(keys[i][0], keys[i + 1][0], t), lerp(keys[i][1], keys[i + 1][1], t), radius));
    }
  }
  const last = keys[keys.length - 1];
  pts.push(surface(side, last[0], last[1], radius));
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, "centripetal"), pts.length * 2, radius, 4, false);
}

/**
 * Topstitching: front pocket openings, the fly's J, and the outlines of the back
 * pockets. All of it sits above the crotch, where the jeans move with the hips.
 */
function stitchGeometry() {
  const lines: THREE.BufferGeometry[] = [];
  const r = 0.0011;
  for (const side of [1, -1] as const) {
    // scooped front pocket, from the waistband round to the side seam
    lines.push(stitch(side, [[1.02, 0.075], [0.82, 0.05], [0.58, 0.03], [0.38, 0.014], [0.2, 0.006]], r));
    // back patch pocket: a pentagon on each side of the seat
    const top = 0.062;
    lines.push(stitch(side, [[4.92, top], [5.42, top], [5.39, -0.026], [5.16, -0.05], [4.95, -0.026], [4.92, top]], r));
    lines.push(stitch(side, [[4.92, top - 0.008], [5.42, top - 0.008]], r));
  }
  // the fly, on her left
  lines.push(stitch(1, [[1.42, 0.075], [1.42, 0.0], [1.45, -0.024], [1.52, -0.035], [Math.PI / 2, -0.037]], r));
  const merged = mergeGeometries(lines)!;
  lines.forEach((g) => g.dispose());
  return merged;
}

/**
 * Builds the jeans as a skinned mesh under `hips`, bound to the rig in its rest
 * pose, so call it before any pose is applied. Returns the jeans and their
 * topstitching (a plain mesh on the hips).
 */
export function buildJeans(
  root: THREE.Object3D,
  bones: { hips: THREE.Object3D; thighL: THREE.Object3D; thighR: THREE.Object3D; shinL: THREE.Object3D; shinR: THREE.Object3D },
  material: THREE.Material,
  threadMaterial: THREE.Material,
) {
  const stitches = new THREE.Mesh(stitchGeometry(), threadMaterial);
  stitches.name = "jeans-stitching";
  bones.hips.add(stitches);
  const left = legGeometry(1, 1, 3);
  const right = legGeometry(-1, 2, 4);
  const geo = mergeGeometries([left, right])!;
  left.dispose();
  right.dispose();
  const mesh = new THREE.SkinnedMesh(geo, material);
  mesh.name = "jeans";
  mesh.castShadow = true;
  // bounds would only be computed once, from the rest pose; she's always on screen anyway
  mesh.frustumCulled = false;
  bones.hips.add(mesh);
  root.updateMatrixWorld(true);
  // the rig's joints are plain groups: skinning only reads their world matrices
  const skeleton = new THREE.Skeleton(
    [bones.hips, bones.thighL, bones.thighR, bones.shinL, bones.shinR] as unknown as THREE.Bone[],
  );
  mesh.bind(skeleton, mesh.matrixWorld);
  return { mesh, stitches };
}
