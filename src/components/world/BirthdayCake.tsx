"use client";
/**
 * A little birthday cake on a round table by the cherry tree. Interacting
 * opens the birthday moment; blowing out the candle bursts petals here.
 * The candle relights itself a while later.
 */
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { RoundedBox } from "@react-three/drei";
import { CAKE_TABLE } from "@/world/layout";
import { heightAt } from "@/world/terrain";
import { celebration, world } from "@/world/runtime";
import { getMaterials } from "./materials";
import { spawnSparkle } from "./Sparkles";
import { useInteractable } from "@/interaction/registry";
import { useGameStore } from "@/store/gameStore";
import { playAction } from "@/components/character/CharacterController";
import { mulberry32 } from "@/lib/math";

const TOP = 0.74; // table top height
const RELIGHT_AFTER = 25;

function Cake() {
  const frosting = useMemo(() => new THREE.MeshStandardMaterial({ color: "#fbe3ea", roughness: 0.55 }), []);
  const sponge = useMemo(() => new THREE.MeshStandardMaterial({ color: "#f7c9d2", roughness: 0.7 }), []);
  const deco = useMemo(() => {
    const rand = mulberry32(3);
    return Array.from({ length: 14 }, (_, i) => {
      const a = (i / 14) * Math.PI * 2;
      return { a, berry: i % 2 === 0, c: ["#e8848f", "#f6d77d", "#c3b3dc", "#9dbb86"][Math.floor(rand() * 4)] };
    });
  }, []);
  return (
    <group>
      {/* cake stand */}
      <mesh position={[0, 0.03, 0]} castShadow>
        <cylinderGeometry args={[0.32, 0.12, 0.06, 28]} />
        <meshStandardMaterial color="#fdfaf4" roughness={0.3} />
      </mesh>
      {/* bottom tier */}
      <mesh material={sponge} position={[0, 0.15, 0]} castShadow>
        <cylinderGeometry args={[0.25, 0.25, 0.18, 32]} />
      </mesh>
      <mesh material={frosting} position={[0, 0.245, 0]} castShadow>
        <cylinderGeometry args={[0.255, 0.255, 0.03, 32]} />
      </mesh>
      {/* drips */}
      {deco.map((d, i) => (
        <mesh key={`drip${i}`} material={frosting} position={[Math.cos(d.a) * 0.252, 0.215 - (i % 3) * 0.015, Math.sin(d.a) * 0.252]} scale={[1, 1.6 + (i % 3) * 0.4, 1]}>
          <sphereGeometry args={[0.025, 8, 6]} />
        </mesh>
      ))}
      {/* top tier */}
      <mesh material={sponge} position={[0, 0.33, 0]} castShadow>
        <cylinderGeometry args={[0.16, 0.16, 0.14, 28]} />
      </mesh>
      <mesh material={frosting} position={[0, 0.405, 0]} castShadow>
        <cylinderGeometry args={[0.165, 0.165, 0.025, 28]} />
      </mesh>
      {/* berries and sugar flowers around the tiers */}
      {deco.map((d, i) => (
        <mesh key={`b${i}`} position={[Math.cos(d.a) * 0.21, 0.27, Math.sin(d.a) * 0.21]}>
          <sphereGeometry args={[d.berry ? 0.024 : 0.018, 8, 6]} />
          <meshStandardMaterial color={d.berry ? "#d9534f" : d.c} roughness={0.35} />
        </mesh>
      ))}
      {deco.slice(0, 8).map((d, i) => (
        <mesh key={`t${i}`} position={[Math.cos(d.a * 2 + 0.3) * 0.12, 0.425, Math.sin(d.a * 2 + 0.3) * 0.12]}>
          <sphereGeometry args={[0.017, 8, 6]} />
          <meshStandardMaterial color={d.c} roughness={0.4} />
        </mesh>
      ))}
    </group>
  );
}

function Candle() {
  const flame = useRef<THREE.Group>(null);
  const light = useRef<THREE.PointLight>(null);
  const smokeTimer = useRef(0);
  const lit = useRef(1);
  const flameMat = useMemo(() => new THREE.MeshBasicMaterial({ color: "#ffcf6e", transparent: true, toneMapped: false }), []);
  const glowMat = useMemo(() => new THREE.MeshBasicMaterial({ color: "#fff1c2", transparent: true, opacity: 0.6, toneMapped: false, depthWrite: false }), []);
  const cx = CAKE_TABLE.x;
  const cz = CAKE_TABLE.z;
  const base = heightAt(cx, cz) + TOP + 0.43;

  useFrame((st, dt) => {
    const t = st.clock.elapsedTime;
    if (celebration.burst) {
      celebration.burst = false;
      celebration.relightAt = t + RELIGHT_AFTER;
      spawnSparkle("petal", cx, base + 0.3, cz, 26, 1.1);
      spawnSparkle("heart", cx, base + 0.4, cz, 6, 0.6);
      spawnSparkle("star", cx, base + 0.5, cz, 5, 0.7);
      smokeTimer.current = 1.6;
    }
    if (!celebration.candleLit && celebration.relightAt > 0 && t > celebration.relightAt && useGameStore.getState().openApp !== "birthday") {
      celebration.candleLit = true;
    }
    lit.current = THREE.MathUtils.damp(lit.current, celebration.candleLit ? 1 : 0, celebration.candleLit ? 3 : 14, dt);
    const flick = 1 + Math.sin(t * 23) * 0.06 + Math.sin(t * 37) * 0.04;
    if (flame.current) {
      const k = Math.max(0.001, lit.current);
      flame.current.scale.set(k * (1 - Math.sin(t * 19) * 0.05), k * flick, k);
      flame.current.rotation.z = Math.sin(t * 3.1) * 0.08;
      flame.current.visible = lit.current > 0.02;
    }
    if (light.current) light.current.intensity = lit.current * (0.6 + 0.25 * Math.sin(t * 17)) * (0.5 + world.nightAmount * 1.3);
    if (smokeTimer.current > 0) {
      smokeTimer.current -= dt;
      if (Math.random() < dt * 9) spawnSparkle("z", cx, base + 0.12, cz, 1, 0.04);
    }
  });

  return (
    <group position={[0, 0.43, 0]}>
      <mesh position={[0, 0.06, 0]} castShadow>
        <cylinderGeometry args={[0.014, 0.014, 0.12, 10]} />
        <meshStandardMaterial color="#a9d3ea" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.125, 0]}>
        <cylinderGeometry args={[0.002, 0.002, 0.015, 4]} />
        <meshBasicMaterial color="#3a2a20" />
      </mesh>
      <group ref={flame} position={[0, 0.135, 0]}>
        <mesh material={flameMat} position={[0, 0.025, 0]} scale={[1, 1.9, 1]}>
          <sphereGeometry args={[0.014, 10, 8]} />
        </mesh>
        <mesh material={glowMat}>
          <sphereGeometry args={[0.03, 10, 8]} />
        </mesh>
      </group>
      <pointLight ref={light} position={[0, 0.2, 0]} color="#ffcf8a" distance={2.4} decay={1.8} />
    </group>
  );
}

export function BirthdayCake() {
  const m = getMaterials();
  const y = heightAt(CAKE_TABLE.x, CAKE_TABLE.z);
  useInteractable({
    id: "birthday-cake",
    label: "make a wish",
    x: CAKE_TABLE.x,
    z: CAKE_TABLE.z,
    radius: 1.7,
    location: "village",
    action: () => {
      playAction("interact", 0.9, { x: CAKE_TABLE.x, z: CAKE_TABLE.z });
      useGameStore.getState().openAppWith("birthday");
    },
  });
  return (
    <group position={[CAKE_TABLE.x, y, CAKE_TABLE.z]}>
      {/* little round table with a cloth */}
      <mesh material={m.woodDark} position={[0, TOP / 2, 0]} castShadow>
        <cylinderGeometry args={[0.05, 0.07, TOP, 10]} />
      </mesh>
      <mesh material={m.woodDark} position={[0, 0.03, 0]} castShadow>
        <cylinderGeometry args={[0.28, 0.32, 0.05, 16]} />
      </mesh>
      <mesh material={m.wood} position={[0, TOP, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.46, 0.46, 0.04, 28]} />
      </mesh>
      <mesh position={[0, TOP - 0.06, 0]} castShadow>
        <cylinderGeometry args={[0.5, 0.56, 0.16, 28, 1, true]} />
        <meshStandardMaterial color="#fbf7f0" side={THREE.DoubleSide} roughness={0.9} />
      </mesh>
      <group position={[0, TOP + 0.02, 0]}>
        <Cake />
        <Candle />
        {/* a couple of small gifts on the table */}
        {[
          [0.33, 0.06, -0.1, "#c3b3dc", 0.4],
          [-0.3, 0.05, 0.16, "#9cc3dd", -0.3],
        ].map(([x, h, z, c, r], i) => (
          <group key={i} position={[x as number, (h as number), z as number]} rotation={[0, r as number, 0]}>
            <RoundedBox args={[0.12, (h as number) * 2, 0.12]} radius={0.01} castShadow>
              <meshStandardMaterial color={c as string} />
            </RoundedBox>
            <mesh>
              <boxGeometry args={[0.125, (h as number) * 2 + 0.005, 0.025]} />
              <meshStandardMaterial color="#fbf7f0" />
            </mesh>
            <mesh>
              <boxGeometry args={[0.025, (h as number) * 2 + 0.005, 0.125]} />
              <meshStandardMaterial color="#fbf7f0" />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}
