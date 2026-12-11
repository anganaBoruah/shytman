"use client";
/**
 * The great cherry blossom tree at the heart of the village: the main
 * landmark. Ringed with flowers and stones, with lanterns hanging from it.
 */
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { CENTRAL_TREE } from "@/world/layout";
import { cherryTree, cherryBarkMaterial, cherryBlossomMaterial } from "./cherry";
import { applyWind } from "./wind";
import { getMaterials } from "./materials";
import { mulberry32 } from "@/lib/math";

export function CentralTree() {
  const geo = useMemo(() => cherryTree(20261210, { size: 2.1, cards: 2000, tint: new THREE.Color(1, 0.93, 0.95) }), []);
  const woodMat = useMemo(() => cherryBarkMaterial(), []);
  const leafMat = useMemo(() => applyWind(cherryBlossomMaterial(), 0.06, 3.5, 0.35), []);
  useEffect(
    () => () => {
      geo.wood.dispose();
      geo.foliage.dispose();
      woodMat.dispose();
      leafMat.dispose();
    },
    [geo, woodMat, leafMat],
  );
  const m = getMaterials();

  const ring = useMemo(() => {
    const rand = mulberry32(8);
    const stones: Array<{ a: number; s: number }> = [];
    for (let i = 0; i < 22; i++) stones.push({ a: (i / 22) * Math.PI * 2 + rand() * 0.05, s: 0.8 + rand() * 0.4 });
    const flowers: Array<{ x: number; z: number; c: string; s: number }> = [];
    const colors = ["#f4b6c2", "#f7efe2", "#c3b3dc", "#f3b38a", "#e8848f", "#fbf7f0"];
    for (let i = 0; i < 70; i++) {
      const a = rand() * Math.PI * 2;
      const r = 1.2 + rand() * 1.35;
      flowers.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, c: colors[Math.floor(rand() * colors.length)], s: 0.7 + rand() * 0.6 });
    }
    return { stones, flowers };
  }, []);

  const lanterns: Array<[number, number, number]> = [
    [1.9, 3.6, 0.8],
    [-1.6, 3.9, 1.3],
    [0.4, 4.1, -2.1],
    [-2.2, 3.5, -0.9],
    [2.2, 3.8, -1.4],
  ];

  return (
    <group position={[CENTRAL_TREE.x, 0, CENTRAL_TREE.z]}>
      <mesh geometry={geo.wood} material={woodMat} castShadow receiveShadow />
      <mesh geometry={geo.foliage} material={leafMat} castShadow receiveShadow />
      {/* ring of smooth stones around the flower bed */}
      {ring.stones.map((s, i) => (
        <mesh key={i} position={[Math.cos(s.a) * 2.75, 0.06, Math.sin(s.a) * 2.75]} rotation={[0, s.a, 0]} scale={[s.s, 0.6, s.s * 0.8]} material={m.stone} castShadow receiveShadow>
          <sphereGeometry args={[0.2, 10, 8]} />
        </mesh>
      ))}
      {/* soil + flower bed */}
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[2.7, 40]} />
        <meshStandardMaterial color="#8a6b4f" roughness={1} />
      </mesh>
      {ring.flowers.map((f, i) => (
        <group key={i} position={[f.x, 0, f.z]} scale={f.s}>
          <mesh position={[0, 0.12, 0]}>
            <sphereGeometry args={[0.13, 7, 5]} />
            <meshStandardMaterial color={i % 2 ? "#7fab68" : "#8fb873"} roughness={0.9} />
          </mesh>
          <mesh position={[0.02, 0.24, 0.02]}>
            <sphereGeometry args={[0.075, 8, 6]} />
            <meshStandardMaterial color={f.c} roughness={0.6} />
          </mesh>
        </group>
      ))}
      {/* paper lanterns hanging from the branches */}
      {lanterns.map((p, i) => (
        <group key={i} position={p}>
          <mesh position={[0, 0.45, 0]}>
            <cylinderGeometry args={[0.008, 0.008, 0.9, 4]} />
            <meshStandardMaterial color="#6e4a35" />
          </mesh>
          <mesh material={m.lampGlass} scale={[1, 1.15, 1]}>
            <sphereGeometry args={[0.17, 12, 10]} />
          </mesh>
          <sprite material={m.glow} scale={1.6} />
        </group>
      ))}
    </group>
  );
}
