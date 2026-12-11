/**
 * The village map: the single source of truth for where everything lives.
 * Visual components, colliders and interactables all read from here, so moving
 * a house in this file moves its model, its walls and its door prompt together.
 *
 * Units are metres. +X is east, -Z is north. The cherry tree sits at the origin.
 */
import { mulberry32, sampleSpline, distToPolyline, type Vec2 } from "@/lib/math";

export type HouseId = "art" | "journal" | "memory" | "music";

export interface HouseDef {
  id: HouseId;
  name: string;
  /** Footprint centre. */
  x: number;
  z: number;
  /** Footprint width (local X) and depth (local Z). */
  width: number;
  depth: number;
  /** Terrace height the house is built on. */
  elevation: number;
  /** Y rotation; the front door faces local +Z, so this points the door at the plaza. */
  rotation: number;
  /** Point just outside the door where the player stands / returns to. */
  doorstep: Vec2;
  /** Accent colour used for small details and UI. */
  accent: string;
}

function houseFacingPlaza(
  id: HouseId,
  name: string,
  x: number,
  z: number,
  width: number,
  depth: number,
  elevation: number,
  accent: string,
): HouseDef {
  const rotation = Math.atan2(-x, -z);
  const fx = Math.sin(rotation);
  const fz = Math.cos(rotation);
  const out = depth / 2 + 1.6;
  return {
    id,
    name,
    x,
    z,
    width,
    depth,
    elevation,
    rotation,
    doorstep: { x: x + fx * out, z: z + fz * out },
    accent,
  };
}

export const HOUSES: HouseDef[] = [
  houseFacingPlaza("art", "Art Studio", -18, -15, 7.5, 6.5, 1.1, "#e8a0a8"),
  houseFacingPlaza("journal", "Journal House", 17, -17, 6.5, 6, 0.9, "#b9a6d6"),
  houseFacingPlaza("memory", "Memory House", -25, 6, 6.8, 6.2, 0.5, "#f2b48a"),
  houseFacingPlaza("music", "Music House", -8, 24, 7, 6.4, 0.35, "#9cc3dd"),
];

export const HOUSE_BY_ID: Record<HouseId, HouseDef> = Object.fromEntries(
  HOUSES.map((h) => [h.id, h]),
) as Record<HouseId, HouseDef>;

/** Central plaza + the big cherry tree. */
export const PLAZA = { x: 0, z: 0, radius: 7.5 };
export const CENTRAL_TREE = { x: 0, z: 0, trunkRadius: 0.75 };

export const POND = { x: 13, z: 9, rx: 6, rz: 4.4, rotation: 0.35, waterLevel: -0.3 };

/** Stream flowing out of the pond to the eastern hills. */
export const STREAM_POINTS: Vec2[] = [
  { x: 18.5, z: 11 },
  { x: 24, z: 12.5 },
  { x: 30, z: 12 },
  { x: 36, z: 15 },
  { x: 43, z: 20 },
  { x: 54, z: 25 },
];
export const STREAM = sampleSpline(STREAM_POINTS, 10);
export const STREAM_HALF_WIDTH = 1.25;
export const STREAM_WATER_LEVEL = -0.4;

/** Wooden bridge over the stream. Rotation aligns its length with local Z. */
export const BRIDGE = { x: 30.2, z: 12.1, rotation: 0.12, length: 6.4, width: 1.9 };

export const OPEN_FIELD = { x: 28, z: 29, radius: 8.5 };

export const MAILBOX = { x: 7.8, z: -8.2, rotation: -0.6 };

/**
 * The flower garden by the pond: a fenced plot with four raised beds round a
 * crossing of gravel aisles, a bench at the back, and its gate facing the pond.
 * Local frame (three.js rotation.y convention): x along its width, z along its
 * depth, the gate in the middle of the -z side.
 */
export const GARDEN = { x: 15, z: 21.5, width: 9, depth: 7, rotation: -0.35, y: 0, gateWidth: 1.4 };

export function toGardenLocal(x: number, z: number) {
  const c = Math.cos(GARDEN.rotation);
  const s = Math.sin(GARDEN.rotation);
  const dx = x - GARDEN.x;
  const dz = z - GARDEN.z;
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}

export function fromGardenLocal(lx: number, lz: number) {
  const c = Math.cos(GARDEN.rotation);
  const s = Math.sin(GARDEN.rotation);
  return { x: GARDEN.x + lx * c + lz * s, z: GARDEN.z - lx * s + lz * c };
}

/** Distance from the garden fence: positive outside, negative inside. */
export function gardenDist(x: number, z: number) {
  const l = toGardenLocal(x, z);
  const ox = Math.abs(l.x) - GARDEN.width / 2;
  const oz = Math.abs(l.z) - GARDEN.depth / 2;
  return Math.hypot(Math.max(ox, 0), Math.max(oz, 0)) + Math.min(Math.max(ox, oz), 0);
}

/**
 * The four raised beds, in garden-local coordinates (centre and half sizes).
 * Aisles: 1.3 m down the middle, 1.1 m across, and 0.85 m round the fence,
 * all wide enough to walk.
 */
export const GARDEN_BEDS = [-1, 1].flatMap((sx) =>
  [-1, 1].map((sz) => ({ x: sx * (0.65 + 1.5), z: sz * (0.55 + 1.05), hw: 1.5, hd: 1.05 })),
);
/** Height of the raised beds' soil above the garden floor. */
export const GARDEN_BED_HEIGHT = 0.2;

const gardenBench = fromGardenLocal(0, GARDEN.depth / 2 - 0.5);

/** Benches: the player can sit on any of them. */
export const BENCHES = [
  { id: "tree-bench", x: 0, z: 3.4, rotation: 0 },
  { id: "pond-bench", x: 8.2, z: 15.2, rotation: Math.PI * 0.82 },
  { id: "field-bench", x: 22.5, z: 26, rotation: 1.07 },
  // at the back of the flower garden, looking down the aisle to the gate
  { id: "garden-bench", x: gardenBench.x, z: gardenBench.z, rotation: Math.PI + GARDEN.rotation },
];

export const CAKE_TABLE = { x: -3.3, z: 2.2 };

/** Paths from the plaza to each door, plus the bridge path to the field. */
function plazaToDoor(h: HouseDef, bend: number): Vec2[] {
  const startAngle = Math.atan2(h.z, h.x);
  const start = { x: Math.cos(startAngle) * (PLAZA.radius - 1), z: Math.sin(startAngle) * (PLAZA.radius - 1) };
  const mid = {
    x: (start.x + h.doorstep.x) / 2 + Math.cos(startAngle + Math.PI / 2) * bend,
    z: (start.z + h.doorstep.z) / 2 + Math.sin(startAngle + Math.PI / 2) * bend,
  };
  const fx = Math.sin(h.rotation);
  const fz = Math.cos(h.rotation);
  return [start, mid, h.doorstep, { x: h.doorstep.x - fx * 1.2, z: h.doorstep.z - fz * 1.2 }];
}

export const PATH_POINTS: Vec2[][] = [
  plazaToDoor(HOUSE_BY_ID.art, 2.2),
  [{ x: 5, z: -5 }, { x: MAILBOX.x + 1.4, z: MAILBOX.z + 0.6 }, { x: 13, z: -12 }, HOUSE_BY_ID.journal.doorstep],
  plazaToDoor(HOUSE_BY_ID.memory, -2),
  plazaToDoor(HOUSE_BY_ID.music, 1.8),
  // East path: plaza → over the bridge → open field
  [
    { x: 6.5, z: -1.5 },
    { x: 15, z: 0.5 },
    { x: 24, z: 4.5 },
    { x: 29.5, z: 8 },
    { x: BRIDGE.x, z: BRIDGE.z },
    { x: 30.8, z: 17 },
    { x: 29.5, z: 23 },
  ],
  // Pond walk
  [{ x: 5.5, z: 4.5 }, { x: 6.5, z: 10 }, { x: 9.5, z: 14.3 }, { x: 15, z: 15.2 }],
  // from the end of the pond walk to the garden gate
  [{ x: 15, z: 15.2 }, { x: 15.7, z: 16.9 }, fromGardenLocal(0, -GARDEN.depth / 2 - 0.4), fromGardenLocal(0, -GARDEN.depth / 2 + 0.4)],
];
export const PATHS = PATH_POINTS.map((p) => sampleSpline(p, 10));

/** Distance to the nearest path, capped at `maxDist` (keeps terrain generation fast). */
export function distToPath(x: number, z: number, maxDist = 8) {
  let best = maxDist;
  for (const p of PATHS) {
    const d = distToPolyline(x, z, p, best);
    if (d < best) best = d;
  }
  return best;
}

/** Street lamps along the paths. */
export const LAMPS: Vec2[] = [
  { x: 5.2, z: -5.6 },
  { x: -5.6, z: -5.2 },
  { x: -5.6, z: 5.6 },
  { x: 5.8, z: 5.2 },
  { x: -12.2, z: -9.8 },
  { x: 12.2, z: -12.5 },
  { x: -16.5, z: 2.3 },
  { x: -5.8, z: 15.2 },
  { x: 18.5, z: 2.4 },
  { x: 28, z: 6.8 },
  { x: 32.4, z: 17.5 },
];

/** Ellipse test for the pond in its own local frame (returns <1 inside). */
export function pondEllipse(x: number, z: number, grow = 0) {
  const dx = x - POND.x;
  const dz = z - POND.z;
  // three.js rotation.y convention (same as the pond mesh)
  const c = Math.cos(POND.rotation);
  const s = Math.sin(POND.rotation);
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  return Math.hypot(lx / (POND.rx + grow), lz / (POND.rz + grow));
}

export function distToStream(x: number, z: number, maxDist = 12) {
  return distToPolyline(x, z, STREAM, maxDist);
}

export const WORLD_RADIUS = 44;

/** Places a tree may not go: houses, water, paths, plaza and the open field. */
function isClear(x: number, z: number, margin: number) {
  if (Math.hypot(x, z) < PLAZA.radius + 4 + margin) return false;
  for (const h of HOUSES) if (Math.hypot(x - h.x, z - h.z) < Math.max(h.width, h.depth) * 0.75 + 3 + margin) return false;
  if (pondEllipse(x, z, 3 + margin) < 1) return false;
  if (distToStream(x, z) < STREAM_HALF_WIDTH + 2.5 + margin) return false;
  if (distToPath(x, z) < 2.6 + margin) return false;
  if (Math.hypot(x - OPEN_FIELD.x, z - OPEN_FIELD.z) < OPEN_FIELD.radius + margin) return false;
  for (const l of LAMPS) if (Math.hypot(x - l.x, z - l.z) < 2) return false;
  if (Math.hypot(x - MAILBOX.x, z - MAILBOX.z) < 2.5) return false;
  for (const b of BENCHES) if (Math.hypot(x - b.x, z - b.z) < 3) return false;
  // clear of the garden, so no crown hangs over its fence or gate
  if (gardenDist(x, z) < 3.5) return false;
  return true;
}

export type TreeKind = "cherry" | "round" | "pine";
export interface TreeDef {
  x: number;
  z: number;
  kind: TreeKind;
  scale: number;
  rotation: number;
}

/** Deterministically scatter trees: cherry trees inside the village, mixed woodland on the ridge. */
function scatterTrees(): TreeDef[] {
  const rand = mulberry32(20261210);
  const trees: TreeDef[] = [];
  const tooClose = (x: number, z: number, d: number) => trees.some((t) => Math.hypot(t.x - x, t.z - z) < d);

  // Hand-placed cherry trees framing the houses and pond.
  const accents: Array<[number, number]> = [
    [-11, -19], [-25, -10], [9, -21], [24, -11], [-30, 14], [-17, 17], [-1, 31], [-15, 30],
    [19, 4], [4, 18], [-10, 9], [11, -27], [-6, -24],
  ];
  for (const [x, z] of accents) {
    if (isClear(x, z, 0)) trees.push({ x, z, kind: "cherry", scale: 0.85 + rand() * 0.35, rotation: rand() * Math.PI * 2 });
  }

  // Village interior scatter.
  for (let i = 0; i < 260 && trees.length < 34; i++) {
    const a = rand() * Math.PI * 2;
    const r = 15 + rand() * 24;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (!isClear(x, z, 0.5) || tooClose(x, z, 6)) continue;
    const kind: TreeKind = rand() < 0.62 ? "cherry" : "round";
    trees.push({ x, z, kind, scale: 0.75 + rand() * 0.4, rotation: rand() * Math.PI * 2 });
  }

  // Ridge woodland: the soft natural boundary of the world.
  for (let i = 0; i < 400 && trees.length < 120; i++) {
    const a = rand() * Math.PI * 2;
    const r = 43 + rand() * 18;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (distToStream(x, z) < 4 || tooClose(x, z, 4.2)) continue;
    const roll = rand();
    const kind: TreeKind = roll < 0.45 ? "pine" : roll < 0.8 ? "round" : "cherry";
    trees.push({ x, z, kind, scale: 0.9 + rand() * 0.6, rotation: rand() * Math.PI * 2 });
  }
  return trees;
}

export const TREES: TreeDef[] = scatterTrees();

export const PLAYER_SPAWN = { x: 0, z: 9.5, yaw: Math.PI };
