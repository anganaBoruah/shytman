/** The world's colour palette and time-of-day lighting keyframes. */
import * as THREE from "three";

export const PALETTE = {
  pink: "#f4b6c2",
  blossom: "#f7c5d3",
  blossomDeep: "#eb9bb2",
  sage: "#9dbb86",
  grass: "#94bd74",
  grassDark: "#76a262",
  sky: "#a9d3ea",
  cream: "#f7efe2",
  brown: "#8a5f43",
  warmBrown: "#a87552",
  lavender: "#c3b3dc",
  sunset: "#f3b38a",
  path: "#dcc7a1",
  stone: "#d8ccb8",
  /** Pond water in the shallows (also the murk the koi fade into). */
  water: "#4d7d72",
  /** Pond water over the deep middle. */
  waterDeep: "#173431",
};

export interface SkyKey {
  t: number; // time of day 0..1
  zenith: string;
  horizon: string;
  ground: string;
  sun: string;
  sunIntensity: number;
  hemiIntensity: number;
  ambient: number;
  fog: string;
  night: number;
}

/** Keyframes around the day; interpolated by `skyAt`. */
export const SKY_KEYS: SkyKey[] = [
  { t: 0.0, zenith: "#1b1f3e", horizon: "#3d3f6b", ground: "#2a3346", sun: "#9fb3ff", sunIntensity: 0.35, hemiIntensity: 0.35, ambient: 0.18, fog: "#2f3558", night: 1 },
  { t: 0.2, zenith: "#2c3a6e", horizon: "#e7a8a0", ground: "#5b5d6b", sun: "#ffc2a0", sunIntensity: 0.7, hemiIntensity: 0.55, ambient: 0.2, fog: "#c9a3a8", night: 0.55 },
  { t: 0.28, zenith: "#86bde0", horizon: "#f8dcc8", ground: "#8a9a74", sun: "#ffe3c2", sunIntensity: 1.9, hemiIntensity: 0.95, ambient: 0.25, fog: "#eadfd2", night: 0 },
  { t: 0.5, zenith: "#8cc6ea", horizon: "#f3ead9", ground: "#93a878", sun: "#fff4e2", sunIntensity: 2.4, hemiIntensity: 1.05, ambient: 0.28, fog: "#e5eadf", night: 0 },
  { t: 0.68, zenith: "#93b9dd", horizon: "#f7d9bc", ground: "#8f9a72", sun: "#ffdcb5", sunIntensity: 2.1, hemiIntensity: 0.95, ambient: 0.26, fog: "#efdccb", night: 0 },
  { t: 0.77, zenith: "#6b7fb5", horizon: "#f5a98a", ground: "#7a7466", sun: "#ffb58a", sunIntensity: 1.3, hemiIntensity: 0.7, ambient: 0.22, fog: "#e6b3a0", night: 0.2 },
  { t: 0.84, zenith: "#2f3670", horizon: "#b78aa8", ground: "#4c4f63", sun: "#c4a0ff", sunIntensity: 0.5, hemiIntensity: 0.45, ambient: 0.2, fog: "#6f6588", night: 0.8 },
  { t: 1.0, zenith: "#1b1f3e", horizon: "#3d3f6b", ground: "#2a3346", sun: "#9fb3ff", sunIntensity: 0.35, hemiIntensity: 0.35, ambient: 0.18, fog: "#2f3558", night: 1 },
];

export interface SkyState {
  zenith: THREE.Color;
  horizon: THREE.Color;
  ground: THREE.Color;
  sun: THREE.Color;
  fog: THREE.Color;
  sunIntensity: number;
  hemiIntensity: number;
  ambient: number;
  night: number;
  /** Direction toward the sun (or moon at night). */
  sunDir: THREE.Vector3;
}

const cA = new THREE.Color();
const cB = new THREE.Color();

export function createSkyState(): SkyState {
  return {
    zenith: new THREE.Color(),
    horizon: new THREE.Color(),
    ground: new THREE.Color(),
    sun: new THREE.Color(),
    fog: new THREE.Color(),
    sunIntensity: 1,
    hemiIntensity: 1,
    ambient: 0.2,
    night: 0,
    sunDir: new THREE.Vector3(0.5, 0.8, 0.3).normalize(),
  };
}

/** Interpolate the sky keyframes at time-of-day `t` (0..1) into `out`. */
export function skyAt(t: number, out: SkyState) {
  t = ((t % 1) + 1) % 1;
  let i = 0;
  while (i < SKY_KEYS.length - 2 && SKY_KEYS[i + 1].t < t) i++;
  const a = SKY_KEYS[i];
  const b = SKY_KEYS[i + 1];
  const k = (t - a.t) / (b.t - a.t || 1);
  const mix = (target: THREE.Color, x: string, y: string) => target.copy(cA.set(x)).lerp(cB.set(y), k);
  mix(out.zenith, a.zenith, b.zenith);
  mix(out.horizon, a.horizon, b.horizon);
  mix(out.ground, a.ground, b.ground);
  mix(out.sun, a.sun, b.sun);
  mix(out.fog, a.fog, b.fog);
  out.sunIntensity = a.sunIntensity + (b.sunIntensity - a.sunIntensity) * k;
  out.hemiIntensity = a.hemiIntensity + (b.hemiIntensity - a.hemiIntensity) * k;
  out.ambient = a.ambient + (b.ambient - a.ambient) * k;
  out.night = a.night + (b.night - a.night) * k;

  // Sun arc: rises in the east (+X) around t=0.25, sets in the west at 0.75.
  // At night we light from the moon on the opposite side, softly.
  const ang = (t - 0.25) * Math.PI * 2;
  const sunUp = Math.sin(ang);
  if (sunUp > -0.05) {
    out.sunDir.set(Math.cos(ang), Math.max(0.12, sunUp), 0.35).normalize();
  } else {
    out.sunDir.set(-Math.cos(ang) * 0.6, 0.8, -0.3).normalize();
  }
  return out;
}
