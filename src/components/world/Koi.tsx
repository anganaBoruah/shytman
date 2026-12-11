"use client";
/**
 * Koi in the pond. Each fish cruises in slow bursts and glides, turning
 * smoothly toward a wandering goal and bending its body into the turn, keeps
 * clear of the bank and of the others, rises and sinks a little, and drifts
 * over to wherever she stands at the water's edge, as koi do when someone comes
 * to the pond.
 *
 * They're drawn just after the water (which doesn't write depth), tinted as if
 * seen through it, so they stay visible below the surface.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { POND, pondEllipse } from "@/world/layout";
import { PALETTE } from "@/world/palette";
import { player } from "@/world/runtime";
import { mulberry32, lerp, clamp, damp, wrapAngle } from "@/lib/math";
import { koiBodyGeometry, koiFinGeometry, paintKoi, makeSwimming, type KoiVariety, type SwimUniforms } from "./koiModel";
import { windUniforms } from "./wind";

const SCHOOL: Array<{ variety: KoiVariety; length: number }> = [
  { variety: "kohaku", length: 0.82 },
  { variety: "kohaku", length: 0.66 },
  { variety: "tancho", length: 0.62 },
  { variety: "sanke", length: 0.74 },
  { variety: "sanke", length: 0.58 },
  { variety: "showa", length: 0.76 },
  { variety: "ogon", length: 0.78 },
  { variety: "platinum", length: 0.6 },
  { variety: "chagoi", length: 0.9 },
];

/** Pond-local (along its long axis, across it) to world x/z, as the pond mesh is rotated. */
function pondToWorld(lx: number, lz: number) {
  const c = Math.cos(POND.rotation);
  const s = Math.sin(POND.rotation);
  return { x: POND.x + lx * c + lz * s, z: POND.z - lx * s + lz * c };
}

interface Fish {
  x: number;
  z: number;
  heading: number;
  turnRate: number;
  speed: number;
  depth: number;
  targetDepth: number;
  goalX: number;
  goalZ: number;
  goalTimer: number;
  /** Seconds left in the current burst (> 0), or minus the seconds left in a glide (< 0). */
  stroke: number;
  amp: number;
  length: number;
}

const BANK = 0.74; // fish keep inside this fraction of the pond ellipse

export function Koi() {
  const bodyGeo = useMemo(() => koiBodyGeometry(), []);
  const finGeo = useMemo(() => koiFinGeometry(), []);
  const school = useMemo(() => {
    const rand = mulberry32(808);
    return SCHOOL.map((def, i) => {
      const skin = paintKoi(def.variety, 100 + i * 17);
      const uniforms: SwimUniforms = {
        uTime: windUniforms.uTime,
        uPhase: { value: rand() * 10 },
        uAmp: { value: 0.03 },
        uBend: { value: 0 },
        uWaterLevel: { value: POND.waterLevel },
        uWaterColor: { value: new THREE.Color(PALETTE.water) },
      };
      const body = makeSwimming(
        new THREE.MeshPhysicalMaterial({
          map: skin.map,
          bumpMap: skin.bump,
          bumpScale: 1.2,
          roughness: 0.34,
          metalness: skin.metalness,
          clearcoat: 0.7,
          clearcoatRoughness: 0.22,
          transparent: true,
        }),
        uniforms,
        "body",
      );
      const fins = makeSwimming(
        new THREE.MeshPhysicalMaterial({
          map: skin.fins,
          roughness: 0.4,
          metalness: skin.metalness * 0.5,
          transparent: true,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
        uniforms,
        "fins",
      );
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * BANK * 0.8;
      const start = pondToWorld(Math.cos(a) * POND.rx * r, Math.sin(a) * POND.rz * r);
      const fish: Fish = {
        ...start,
        heading: rand() * Math.PI * 2,
        turnRate: 0,
        speed: 0.1,
        depth: 0.15 + rand() * 0.15,
        targetDepth: 0.2,
        goalX: start.x,
        goalZ: start.z,
        goalTimer: 0,
        stroke: rand() * 2,
        amp: 0.03,
        length: def.length,
      };
      return { skin, uniforms, body, fins, fish, rand: mulberry32(900 + i) };
    });
  }, []);

  useEffect(
    () => () => {
      bodyGeo.dispose();
      finGeo.dispose();
      for (const k of school) {
        k.body.dispose();
        k.fins.dispose();
        k.skin.map.dispose();
        k.skin.bump.dispose();
        k.skin.fins.dispose();
      }
    },
    [bodyGeo, finGeo, school],
  );

  const groups = useRef<Array<THREE.Group | null>>([]);
  const wasVisitor = useRef(false);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    // is she standing at the water's edge? then that's where the koi want to be
    const pe = pondEllipse(player.position.x, player.position.z);
    const visitor = pe > 0.85 && pe < 1.45;
    // the moment she arrives, they notice
    const arrived = visitor && !wasVisitor.current;
    wasVisitor.current = visitor;
    school.forEach((k, i) => {
      const f = k.fish;
      const rand = k.rand;
      f.goalTimer -= dt;
      if (arrived) f.goalTimer = rand() * 1.5;
      if (f.goalTimer <= 0 || Math.hypot(f.goalX - f.x, f.goalZ - f.z) < 0.5) {
        if (visitor && rand() < 0.65) {
          // gather just off the bank in front of her, a little spread out
          const t = BANK * 0.92 / pe;
          f.goalX = lerp(POND.x, player.position.x, t) + (rand() - 0.5) * 1.4;
          f.goalZ = lerp(POND.z, player.position.z, t) + (rand() - 0.5) * 1.4;
          f.targetDepth = 0.05 + rand() * 0.04;
        } else {
          const a = rand() * Math.PI * 2;
          const r = Math.sqrt(rand()) * BANK * 0.9;
          const g = pondToWorld(Math.cos(a) * POND.rx * r, Math.sin(a) * POND.rz * r);
          f.goalX = g.x;
          f.goalZ = g.z;
          f.targetDepth = 0.08 + rand() * 0.16;
        }
        f.goalTimer = 6 + rand() * 8;
      }
      // steer: toward the goal, away from the bank and from the others
      let sx = f.goalX - f.x;
      let sz = f.goalZ - f.z;
      const len = Math.hypot(sx, sz) || 1;
      sx /= len;
      sz /= len;
      const e = pondEllipse(f.x, f.z);
      if (e > BANK * 0.9) {
        const push = (e - BANK * 0.9) * 12;
        sx += (POND.x - f.x) * push;
        sz += (POND.z - f.z) * push;
      }
      school.forEach((o, j) => {
        if (j === i) return;
        const dx = f.x - o.fish.x;
        const dz = f.z - o.fish.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.7 && d > 1e-4) {
          sx += (dx / d) * (0.7 - d) * 2.5;
          sz += (dz / d) * (0.7 - d) * 2.5;
        }
      });
      const want = Math.atan2(sz, sx);
      const turn = clamp(wrapAngle(want - f.heading), -1, 1) * 1.1;
      f.turnRate = damp(f.turnRate, turn, 3, dt);
      f.heading += f.turnRate * dt;
      // burst and glide: a few strong beats of the tail, then coast
      if (f.stroke > 0) {
        f.stroke -= dt;
        if (f.stroke <= 0) f.stroke = -(1.2 + rand() * 2.8);
      } else {
        f.stroke += dt;
        if (f.stroke >= 0) f.stroke = 0.6 + rand() * 1.2;
      }
      const bursting = f.stroke > 0;
      const near = Math.hypot(f.goalX - f.x, f.goalZ - f.z);
      const cruise = visitor && near < 1.2 ? 0.05 : 0.26;
      f.speed = damp(f.speed, bursting ? cruise * 1.3 : cruise * 0.35, bursting ? 1.6 : 0.5, dt);
      f.x += Math.cos(f.heading) * f.speed * dt;
      f.z += Math.sin(f.heading) * f.speed * dt;
      // never through the bank, whatever the steering did
      const e2 = pondEllipse(f.x, f.z);
      if (e2 > BANK) {
        f.x = lerp(POND.x, f.x, BANK / e2);
        f.z = lerp(POND.z, f.z, BANK / e2);
      }
      f.depth = damp(f.depth, f.targetDepth, 0.4, dt);
      // the tail beats faster and wider in a burst, and lazily in a glide
      f.amp = damp(f.amp, bursting ? 0.075 : 0.022, 3, dt);
      k.uniforms.uPhase.value += dt * Math.PI * 2 * (bursting ? 1.7 : 0.55);
      k.uniforms.uAmp.value = f.amp;
      k.uniforms.uBend.value = clamp(f.turnRate * 0.35, -0.5, 0.5);

      const g = groups.current[i];
      if (g) {
        g.position.set(f.x, POND.waterLevel - f.depth, f.z);
        g.rotation.set(0, -f.heading, 0);
        g.scale.setScalar(f.length);
      }
    });
  });

  return (
    <group>
      {school.map((k, i) => (
        <group
          key={i}
          ref={(g) => {
            groups.current[i] = g;
          }}
        >
          <mesh geometry={bodyGeo} material={k.body} renderOrder={2} />
          <mesh geometry={finGeo} material={k.fins} renderOrder={3} />
        </group>
      ))}
    </group>
  );
}
