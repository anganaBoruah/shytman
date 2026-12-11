/**
 * Shared materials (created once, reused everywhere) and the night-glow
 * animator that brightens lamps and windows as the sky darkens.
 */
import * as THREE from "three";

let cache: ReturnType<typeof create> | null = null;

function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,240,210,1)");
  g.addColorStop(0.25, "rgba(255,214,160,0.55)");
  g.addColorStop(1, "rgba(255,200,150,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function create() {
  const glowTex = glowTexture();
  return {
    wood: new THREE.MeshStandardMaterial({ color: "#a77a55", roughness: 0.85 }),
    woodLight: new THREE.MeshStandardMaterial({ color: "#c9a27a", roughness: 0.8 }),
    woodDark: new THREE.MeshStandardMaterial({ color: "#6e4a35", roughness: 0.85 }),
    iron: new THREE.MeshStandardMaterial({ color: "#4a4744", roughness: 0.55, metalness: 0.5 }),
    stone: new THREE.MeshStandardMaterial({ color: "#c9c0b2", roughness: 0.95 }),
    rock: new THREE.MeshStandardMaterial({ color: "#a9a69c", roughness: 0.95, vertexColors: false }),
    cream: new THREE.MeshStandardMaterial({ color: "#f5ecdc", roughness: 0.9 }),
    white: new THREE.MeshStandardMaterial({ color: "#fbf7f0", roughness: 0.7 }),
    /** Lamp/window glass: warm emissive scaled with night. */
    lampGlass: new THREE.MeshStandardMaterial({ color: "#fff1c9", emissive: new THREE.Color("#ffc977"), emissiveIntensity: 0.15, roughness: 0.3, transparent: true, opacity: 0.92 }),
    windowGlass: new THREE.MeshStandardMaterial({ color: "#cfe5ee", emissive: new THREE.Color("#ffcf8a"), emissiveIntensity: 0, roughness: 0.15, metalness: 0.1 }),
    glow: new THREE.SpriteMaterial({ map: glowTex, color: "#ffd9a0", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
    glowTex,
  };
}

export function getMaterials() {
  if (!cache) cache = create();
  return cache;
}

/** Called once per frame by the world: lamps glow at night. */
export function updateNightMaterials(night: number, time: number) {
  const m = getMaterials();
  const flicker = 1 + Math.sin(time * 13) * 0.03 + Math.sin(time * 7.3) * 0.03;
  m.lampGlass.emissiveIntensity = 0.15 + night * 2.4 * flicker;
  m.windowGlass.emissiveIntensity = night * 1.25;
  m.glow.opacity = night * 0.85 * flicker;
}
