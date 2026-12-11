/**
 * Terrain height + surface queries. Used by the terrain mesh (to build vertices)
 * and by the player/camera (to stand on the ground), so they always agree.
 */
import { fbm, lerp, smoothstep, clamp } from "@/lib/math";
import {
  HOUSES,
  PLAZA,
  POND,
  OPEN_FIELD,
  BRIDGE,
  STREAM_WATER_LEVEL,
  STREAM_HALF_WIDTH,
  pondEllipse,
  distToStream,
  distToPath,
  GARDEN,
  gardenDist,
} from "./layout";

export const TERRAIN_SIZE = 150;

/** Raw ground height (no bridge). */
export function heightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);

  // Rolling meadow.
  let h = (fbm(x * 0.04 + 3.1, z * 0.04 - 1.7, 3) - 0.5) * 2.6;
  h += Math.sin(x * 0.07 + 0.6) * 0.35 + Math.cos(z * 0.06 + 1.3) * 0.35;
  // A gentle rise to the north-west so houses sit on different levels.
  h += smoothstep(10, 40, -x * 0.6 - z * 0.8) * 1.3;

  // The ridge ring: a soft, natural boundary.
  const ridge = smoothstep(38, 64, r);
  h += Math.pow(ridge, 1.35) * (11 + fbm(x * 0.08, z * 0.08, 2) * 7);

  // Flat plaza around the central tree.
  h = lerp(0, h, smoothstep(PLAZA.radius + 1, PLAZA.radius + 9, r));

  // Terraces under each house.
  for (const house of HOUSES) {
    const d = Math.hypot(x - house.x, z - house.z);
    const inner = Math.max(house.width, house.depth) * 0.62;
    const w = 1 - smoothstep(inner, inner + 5.5, d);
    if (w > 0) h = lerp(h, house.elevation, w);
  }

  // Gently levelled open field.
  {
    const d = Math.hypot(x - OPEN_FIELD.x, z - OPEN_FIELD.z);
    const w = 1 - smoothstep(OPEN_FIELD.radius - 2, OPEN_FIELD.radius + 6, d);
    if (w > 0) h = lerp(h, 0.25 + Math.sin(x * 0.4) * 0.08, w);
  }

  // Paths are slightly smoothed so walking feels even.
  {
    const d = distToPath(x, z);
    if (d < 3) h = lerp(h, h * 0.92, 1 - d / 3);
  }

  // The flower garden sits on level ground.
  {
    const d = gardenDist(x, z);
    if (d < 3) h = lerp(h, GARDEN.y, 1 - smoothstep(0.4, 3, d));
  }

  // Pond basin.
  {
    const e = pondEllipse(x, z);
    if (e < 1.8) {
      const bowl = 1 - smoothstep(0.55, 1.25, e);
      h = lerp(h, POND.waterLevel - 1.1, bowl);
      // a soft muddy lip right at the shore
      const lip = 1 - Math.abs(e - 1.12) / 0.25;
      if (lip > 0) h = Math.min(h, lerp(h, POND.waterLevel + 0.12, lip * 0.6));
    }
  }

  // Stream channel.
  {
    const d = distToStream(x, z);
    if (d < STREAM_HALF_WIDTH + 3) {
      const w = 1 - smoothstep(STREAM_HALF_WIDTH * 0.6, STREAM_HALF_WIDTH + 2.2, d);
      h = lerp(h, STREAM_WATER_LEVEL - 0.7, w);
    }
  }
  return h;
}

/** Bridge-local coordinates: u along the bridge length, v across. */
export function toBridgeLocal(x: number, z: number) {
  const dx = x - BRIDGE.x;
  const dz = z - BRIDGE.z;
  // three.js rotation.y convention: local +Z (u) points along (sin r, cos r)
  const c = Math.cos(BRIDGE.rotation);
  const s = Math.sin(BRIDGE.rotation);
  return { v: dx * c - dz * s, u: dx * s + dz * c };
}

const BRIDGE_END_HEIGHT = Math.max(
  heightAt(
    BRIDGE.x + Math.sin(BRIDGE.rotation) * (BRIDGE.length / 2),
    BRIDGE.z + Math.cos(BRIDGE.rotation) * (BRIDGE.length / 2),
  ),
  heightAt(
    BRIDGE.x - Math.sin(BRIDGE.rotation) * (BRIDGE.length / 2),
    BRIDGE.z - Math.cos(BRIDGE.rotation) * (BRIDGE.length / 2),
  ),
);
export const BRIDGE_ARCH = 0.55;

/** Height of the bridge deck at a bridge-local `u`. */
export function bridgeDeckHeight(u: number) {
  const t = clamp(u / (BRIDGE.length / 2), -1, 1);
  return BRIDGE_END_HEIGHT + 0.12 + BRIDGE_ARCH * Math.cos((t * Math.PI) / 2);
}

export function isOnBridge(x: number, z: number) {
  const { u, v } = toBridgeLocal(x, z);
  return Math.abs(u) <= BRIDGE.length / 2 + 0.3 && Math.abs(v) <= BRIDGE.width / 2;
}

/** Height the player actually stands at (ground or bridge deck). */
export function walkHeightAt(x: number, z: number) {
  const ground = heightAt(x, z);
  const { u, v } = toBridgeLocal(x, z);
  if (Math.abs(u) <= BRIDGE.length / 2 + 0.3 && Math.abs(v) <= BRIDGE.width / 2 + 0.1) {
    return Math.max(ground, bridgeDeckHeight(u));
  }
  return ground;
}

export type Surface = "grass" | "path" | "stone" | "wood";

/** What the player is walking on: used for footstep sounds. */
export function surfaceAt(x: number, z: number): Surface {
  if (isOnBridge(x, z)) return "wood";
  if (Math.hypot(x, z) < PLAZA.radius) return "stone";
  if (distToPath(x, z) < 1.1 || gardenDist(x, z) < 0) return "path";
  return "grass";
}
