/**
 * Lightweight 2D (XZ-plane) collision. The village is mostly flat-ish, so a
 * circle-shaped player pushed out of circles, rotated boxes, capsules and
 * ellipses is all we need. No physics engine required.
 */
import { clamp } from "@/lib/math";
import {
  HOUSES,
  TREES,
  CENTRAL_TREE,
  LAMPS,
  BENCHES,
  MAILBOX,
  CAKE_TABLE,
  POND,
  STREAM,
  STREAM_HALF_WIDTH,
  BRIDGE,
  WORLD_RADIUS,
  GARDEN,
  GARDEN_BEDS,
  fromGardenLocal,
} from "./layout";

export type Collider =
  | { kind: "circle"; x: number; z: number; r: number }
  | { kind: "box"; x: number; z: number; hw: number; hd: number; rot: number }
  | { kind: "capsule"; ax: number; az: number; bx: number; bz: number; r: number }
  | { kind: "ellipse"; x: number; z: number; rx: number; rz: number; rot: number };

export interface CollisionWorld {
  colliders: Collider[];
  /** Optional circular boundary the player must stay inside. */
  boundsRadius?: number;
  /** Optional rectangular bounds (interiors). */
  rect?: { minX: number; maxX: number; minZ: number; maxZ: number };
}

function pushFromCircle(p: { x: number; z: number }, radius: number, cx: number, cz: number, cr: number) {
  const dx = p.x - cx;
  const dz = p.z - cz;
  const d = Math.hypot(dx, dz);
  const min = radius + cr;
  if (d < min) {
    if (d < 1e-6) {
      p.x = cx + min;
      return;
    }
    p.x = cx + (dx / d) * min;
    p.z = cz + (dz / d) * min;
  }
}

function pushFromBox(p: { x: number; z: number }, radius: number, c: Extract<Collider, { kind: "box" }>) {
  const cos = Math.cos(c.rot);
  const sin = Math.sin(c.rot);
  // world → box local (box local Z is the rotated forward)
  const dx = p.x - c.x;
  const dz = p.z - c.z;
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  const qx = clamp(lx, -c.hw, c.hw);
  const qz = clamp(lz, -c.hd, c.hd);
  let nx = lx;
  let nz = lz;
  const ddx = lx - qx;
  const ddz = lz - qz;
  const dist = Math.hypot(ddx, ddz);
  if (dist > 0 && dist < radius) {
    nx = qx + (ddx / dist) * radius;
    nz = qz + (ddz / dist) * radius;
  } else if (dist === 0) {
    // Centre is inside the box: push out along the shallowest axis.
    const px = c.hw - Math.abs(lx);
    const pz = c.hd - Math.abs(lz);
    if (px < pz) nx = Math.sign(lx || 1) * (c.hw + radius);
    else nz = Math.sign(lz || 1) * (c.hd + radius);
  } else {
    return;
  }
  // local → world
  p.x = c.x + nx * cos + nz * sin;
  p.z = c.z - nx * sin + nz * cos;
}

function pushFromCapsule(p: { x: number; z: number }, radius: number, c: Extract<Collider, { kind: "capsule" }>) {
  const abx = c.bx - c.ax;
  const abz = c.bz - c.az;
  const len2 = abx * abx + abz * abz || 1e-9;
  const t = clamp(((p.x - c.ax) * abx + (p.z - c.az) * abz) / len2, 0, 1);
  pushFromCircle(p, radius, c.ax + abx * t, c.az + abz * t, c.r);
}

function pushFromEllipse(p: { x: number; z: number }, radius: number, c: Extract<Collider, { kind: "ellipse" }>) {
  // three.js rotation.y convention, matching pushFromBox
  const cos = Math.cos(c.rot);
  const sin = Math.sin(c.rot);
  const dx = p.x - c.x;
  const dz = p.z - c.z;
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  const rx = c.rx + radius;
  const rz = c.rz + radius;
  const e = Math.hypot(lx / rx, lz / rz);
  if (e >= 1) return;
  const s = e < 1e-6 ? 1 / 1e-6 : 1 / e;
  const nx = lx * s;
  const nz = lz * s;
  p.x = c.x + nx * cos + nz * sin;
  p.z = c.z - nx * sin + nz * cos;
}

/** Push `p` out of every collider. A few iterations settle corners. */
export function resolveCollisions(p: { x: number; z: number }, radius: number, world: CollisionWorld) {
  for (let iter = 0; iter < 3; iter++) {
    for (const c of world.colliders) {
      switch (c.kind) {
        case "circle":
          pushFromCircle(p, radius, c.x, c.z, c.r);
          break;
        case "box":
          pushFromBox(p, radius, c);
          break;
        case "capsule":
          pushFromCapsule(p, radius, c);
          break;
        case "ellipse":
          pushFromEllipse(p, radius, c);
          break;
      }
    }
    if (world.boundsRadius) {
      const d = Math.hypot(p.x, p.z);
      const max = world.boundsRadius - radius;
      if (d > max) {
        p.x = (p.x / d) * max;
        p.z = (p.z / d) * max;
      }
    }
    if (world.rect) {
      p.x = clamp(p.x, world.rect.minX + radius, world.rect.maxX - radius);
      p.z = clamp(p.z, world.rect.minZ + radius, world.rect.maxZ - radius);
    }
  }
  return p;
}

/** House walls, but with the doorway area left as part of the wall (doors are interacted with, not walked through). */
function houseColliders(): Collider[] {
  return HOUSES.map((h) => ({ kind: "box", x: h.x, z: h.z, hw: h.width / 2 + 0.15, hd: h.depth / 2 + 0.15, rot: h.rotation }));
}

function streamColliders(): Collider[] {
  const out: Collider[] = [];
  // Leave a gap where the bridge crosses.
  for (let i = 0; i < STREAM.length - 1; i++) {
    const a = STREAM[i];
    const b = STREAM[i + 1];
    const mx = (a.x + b.x) / 2;
    const mz = (a.z + b.z) / 2;
    if (Math.hypot(mx - BRIDGE.x, mz - BRIDGE.z) < BRIDGE.width / 2 + 1.0) continue;
    out.push({ kind: "capsule", ax: a.x, az: a.z, bx: b.x, bz: b.z, r: STREAM_HALF_WIDTH * 0.9 });
  }
  return out;
}

function bridgeRails(): Collider[] {
  const sx = Math.sin(BRIDGE.rotation);
  const sz = Math.cos(BRIDGE.rotation);
  // rail offset is along local X (perpendicular to length)
  const px = Math.cos(BRIDGE.rotation);
  const pz = -Math.sin(BRIDGE.rotation);
  const half = BRIDGE.length / 2 - 0.2;
  const off = BRIDGE.width / 2 + 0.05;
  return [-1, 1].map((side) => ({
    kind: "capsule" as const,
    ax: BRIDGE.x + px * off * side - sx * half,
    az: BRIDGE.z + pz * off * side - sz * half,
    bx: BRIDGE.x + px * off * side + sx * half,
    bz: BRIDGE.z + pz * off * side + sz * half,
    r: 0.08,
  }));
}

/** The garden fence (open at the gate) and its raised beds. */
function gardenColliders(): Collider[] {
  const hw = GARDEN.width / 2;
  const hd = GARDEN.depth / 2;
  const g = GARDEN.gateWidth / 2;
  const rails: Array<[number, number, number, number]> = [
    [-hw, hd, hw, hd],
    [-hw, -hd, -hw, hd],
    [hw, -hd, hw, hd],
    [-hw, -hd, -g, -hd],
    [g, -hd, hw, -hd],
  ];
  const out: Collider[] = rails.map(([ax, az, bx, bz]) => {
    const a = fromGardenLocal(ax, az);
    const b = fromGardenLocal(bx, bz);
    return { kind: "capsule", ax: a.x, az: a.z, bx: b.x, bz: b.z, r: 0.07 };
  });
  for (const bed of GARDEN_BEDS) {
    const c = fromGardenLocal(bed.x, bed.z);
    out.push({ kind: "box", x: c.x, z: c.z, hw: bed.hw + 0.04, hd: bed.hd + 0.04, rot: GARDEN.rotation });
  }
  return out;
}

export function buildVillageCollision(): CollisionWorld {
  const colliders: Collider[] = [
    ...houseColliders(),
    { kind: "circle", x: CENTRAL_TREE.x, z: CENTRAL_TREE.z, r: CENTRAL_TREE.trunkRadius + 0.15 },
    ...TREES.map((t) => ({ kind: "circle" as const, x: t.x, z: t.z, r: 0.38 * t.scale + 0.1 })),
    ...LAMPS.map((l) => ({ kind: "circle" as const, x: l.x, z: l.z, r: 0.16 })),
    ...BENCHES.map((b) => ({ kind: "box" as const, x: b.x, z: b.z, hw: 0.85, hd: 0.3, rot: b.rotation })),
    { kind: "circle", x: MAILBOX.x, z: MAILBOX.z, r: 0.22 },
    { kind: "circle", x: CAKE_TABLE.x, z: CAKE_TABLE.z, r: 0.5 },
    { kind: "ellipse", x: POND.x, z: POND.z, rx: POND.rx * 0.98, rz: POND.rz * 0.98, rot: POND.rotation },
    ...streamColliders(),
    ...bridgeRails(),
    ...gardenColliders(),
  ];
  return { colliders, boundsRadius: WORLD_RADIUS };
}
