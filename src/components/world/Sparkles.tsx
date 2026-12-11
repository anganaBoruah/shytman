"use client";
/**
 * Little floating sprites (hearts, notes, sparkles, "z"s) spawned from anywhere
 * with `spawnSparkle(...)`. Pooled; no React re-renders.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

export type SparkleKind = "heart" | "note" | "star" | "z" | "petal";

interface Particle {
  active: boolean;
  kind: SparkleKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  size: number;
}

const queue: Array<Omit<Particle, "active" | "life">> = [];

/** Spawn `count` sprites of a kind at a world position. */
export function spawnSparkle(kind: SparkleKind, x: number, y: number, z: number, count = 1, spread = 0.25) {
  for (let i = 0; i < count; i++) {
    queue.push({
      kind,
      x: x + (Math.random() - 0.5) * spread,
      y: y + Math.random() * spread * 0.5,
      z: z + (Math.random() - 0.5) * spread,
      vx: (Math.random() - 0.5) * (kind === "star" || kind === "petal" ? 1.6 : 0.25),
      vy: kind === "z" ? 0.25 : kind === "petal" ? 1.2 + Math.random() : 0.5 + Math.random() * 0.4,
      vz: (Math.random() - 0.5) * (kind === "star" || kind === "petal" ? 1.6 : 0.25),
      max: kind === "z" ? 2.4 : kind === "petal" ? 3.2 : 1.6 + Math.random() * 0.5,
      size: kind === "z" ? 0.16 : kind === "petal" ? 0.12 : 0.22,
    });
  }
}

function drawTexture(kind: SparkleKind) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
  ctx.translate(32, 32);
  if (kind === "heart") {
    ctx.fillStyle = "#f08aa0";
    ctx.beginPath();
    ctx.moveTo(0, 18);
    ctx.bezierCurveTo(-30, -2, -16, -26, 0, -10);
    ctx.bezierCurveTo(16, -26, 30, -2, 0, 18);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.beginPath();
    ctx.ellipse(-9, -8, 4, 3, -0.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === "note") {
    ctx.fillStyle = "#7d8fb8";
    ctx.beginPath();
    ctx.ellipse(-6, 14, 9, 7, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(1, -22, 4, 36);
    ctx.beginPath();
    ctx.moveTo(5, -22);
    ctx.quadraticCurveTo(22, -14, 14, 0);
    ctx.quadraticCurveTo(16, -12, 5, -12);
    ctx.fill();
  } else if (kind === "star") {
    ctx.fillStyle = "#f8d877";
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 9 : 24;
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
  } else if (kind === "petal") {
    ctx.fillStyle = "#f7c0d0";
    ctx.beginPath();
    ctx.ellipse(0, 0, 22, 13, 0.6, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = "#8a7fb0";
    ctx.font = "bold 44px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("z", 0, 0);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const KINDS: SparkleKind[] = ["heart", "note", "star", "z", "petal"];
const POOL = 60;

export function Sparkles() {
  const materials = useMemo(
    () =>
      Object.fromEntries(
        KINDS.map((k) => [k, new THREE.SpriteMaterial({ map: drawTexture(k), transparent: true, depthWrite: false })]),
      ) as Record<SparkleKind, THREE.SpriteMaterial>,
    [],
  );
  useEffect(
    () => () => {
      Object.values(materials).forEach((m) => {
        m.map?.dispose();
        m.dispose();
      });
    },
    [materials],
  );
  const group = useRef<THREE.Group>(null);
  const particles = useMemo<Particle[]>(
    () => Array.from({ length: POOL }, () => ({ active: false, kind: "heart", x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 0.2 })),
    [],
  );

  useFrame((_, rawDt) => {
    const g = group.current;
    if (!g) return;
    const dt = Math.min(rawDt, 0.05);
    while (queue.length) {
      const free = particles.findIndex((p) => !p.active);
      if (free < 0) {
        queue.length = 0;
        break;
      }
      Object.assign(particles[free], queue.shift(), { active: true, life: 0 });
    }
    particles.forEach((p, i) => {
      const s = g.children[i] as THREE.Sprite;
      if (!p.active) {
        s.visible = false;
        return;
      }
      p.life += dt;
      if (p.life >= p.max) {
        p.active = false;
        s.visible = false;
        return;
      }
      if (p.kind === "petal" || p.kind === "star") p.vy -= 1.4 * dt;
      p.x += p.vx * dt + (p.kind === "z" ? Math.sin(p.life * 3) * 0.004 : 0);
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const k = p.life / p.max;
      s.visible = true;
      s.material = materials[p.kind];
      s.position.set(p.x, p.y, p.z);
      const grow = Math.min(1, p.life * 6);
      // shared materials per kind, so particles shrink away instead of fading
      const shrink = 1 - Math.max(0, (k - 0.7) / 0.3);
      s.scale.setScalar(p.size * grow * shrink * (p.kind === "z" ? 0.6 + k : 1));
    });
  });

  return (
    <group ref={group}>
      {particles.map((_, i) => (
        <sprite key={i} visible={false} material={materials.heart} />
      ))}
    </group>
  );
}
