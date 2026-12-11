"use client";
/**
 * The Journal House: a quiet lavender room. A writing desk under the window
 * (sit down to write), bookcases, a reading armchair with tea, soft lamps.
 */
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { RoundedBox } from "@react-three/drei";
import { InteriorShell } from "./InteriorScene";
import { Room, InteriorWindow, Rug, Plant, Books, Table, Chair, Armchair, FloorLamp, ExitDoor, PictureFrame, Shelf, useWallMaterial, useWallCull, O } from "./RoomKit";
import { plasterTexture } from "@/components/world/textures";
import { getMaterials } from "@/components/world/materials";
import { useInteractable } from "@/interaction/registry";
import { startActivity } from "@/world/activities";
import { useGameStore } from "@/store/gameStore";
import type { Collider } from "@/world/collision";

const W = 7.5;
const D = 7;
const DESK = { x: 0, z: -2.95 };

const COLLIDERS: Collider[] = [
  { kind: "box", x: DESK.x, z: DESK.z, hw: 0.8, hd: 0.38, rot: 0 },
  { kind: "circle", x: DESK.x, z: DESK.z + 0.7, r: 0.24 },
  { kind: "box", x: -3.45, z: -1.1, hw: 0.3, hd: 1.1, rot: 0 },
  { kind: "box", x: -3.45, z: 1.3, hw: 0.3, hd: 0.7, rot: 0 },
  { kind: "circle", x: 2.6, z: 0.7, r: 0.55 },
  { kind: "circle", x: 2.65, z: -0.45, r: 0.3 },
  { kind: "circle", x: 3.25, z: 2.85, r: 0.3 },
];

function Bookcase({ position, height = 2.2, width = 2.1 }: { position: [number, number, number]; height?: number; width?: number }) {
  const m = getMaterials();
  const shelves = Math.floor(height / 0.45);
  const ref = useRef<THREE.Group>(null);
  useWallCull(ref, 0.4);
  return (
    <group ref={ref} position={position} rotation={[0, Math.PI / 2, 0]}>
      {/* back + sides + top */}
      <mesh material={m.woodDark} position={[0, height / 2, -0.17]} receiveShadow>
        <boxGeometry args={[width, height, 0.03]} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} material={m.wood} position={[(s * width) / 2, height / 2, 0]} castShadow>
          <boxGeometry args={[0.05, height, 0.36]} />
        </mesh>
      ))}
      {Array.from({ length: shelves + 1 }, (_, i) => (
        <mesh key={i} material={m.wood} position={[0, 0.04 + i * (height - 0.08) / shelves, 0]} castShadow receiveShadow>
          <boxGeometry args={[width, 0.04, 0.36]} />
        </mesh>
      ))}
      {Array.from({ length: shelves }, (_, i) => (
        <Books key={i} count={22} width={width - 0.25} seed={11 + i * 7} position={[0, 0.06 + i * (height - 0.08) / shelves, 0.02]} />
      ))}
    </group>
  );
}

function WritingDesk() {
  const m = getMaterials();
  const lampLight = useMemo(() => new THREE.Color("#ffd6a3"), []);
  return (
    <group position={[DESK.x, 0, DESK.z]}>
      <Table position={[0, 0, 0]} size={[1.55, 0.74, 0.72]} color="#b98a62" />
      {/* drawer */}
      <mesh material={m.woodDark} position={[0, 0.64, 0.33]}>
        <boxGeometry args={[0.7, 0.14, 0.04]} />
      </mesh>
      {/* the open journal */}
      <group position={[0, 0.78, 0.08]} rotation={[0, 0.05, 0]}>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.15, 0.008, 0]} rotation={[0, 0, -s * 0.06]} castShadow>
            <boxGeometry args={[0.29, 0.012, 0.38]} />
            <meshStandardMaterial color="#fbf7f0" roughness={0.95} />
          </mesh>
        ))}
        <mesh position={[0, -0.002, 0]}>
          <boxGeometry args={[0.62, 0.012, 0.4]} />
          <meshStandardMaterial color="#b9a6d6" />
        </mesh>
        {/* ribbon bookmark */}
        <mesh position={[0.05, 0.016, 0.21]} rotation={[0, 0, 0]}>
          <boxGeometry args={[0.015, 0.002, 0.08]} />
          <meshStandardMaterial color="#e8848f" />
        </mesh>
        {/* handwriting lines */}
        {Array.from({ length: 7 }, (_, i) => (
          <mesh key={i} position={[-0.15, 0.0155, -0.14 + i * 0.04]}>
            <boxGeometry args={[0.2 - (i === 6 ? 0.1 : 0), 0.001, 0.004]} />
            <meshStandardMaterial color="#8a7aa8" />
          </mesh>
        ))}
      </group>
      {/* pen */}
      <mesh position={[0.42, 0.785, 0.12]} rotation={[Math.PI / 2, 0, 0.6]} castShadow>
        <cylinderGeometry args={[0.007, 0.007, 0.15, 8]} />
        <meshStandardMaterial color="#5a4a6a" metalness={0.3} roughness={0.4} />
      </mesh>
      {/* stack of finished journals */}
      {["#c3b3dc", "#f4b6c2", "#9dbb86"].map((c, i) => (
        <RoundedBox key={c} args={[0.24, 0.04, 0.32]} radius={0.008} position={[-0.6, 0.79 + i * 0.042, -0.05]} rotation={[0, i * 0.12, 0]} castShadow>
          <meshStandardMaterial color={c} />
        </RoundedBox>
      ))}
      {/* tea cup */}
      <group position={[0.6, 0.77, -0.12]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.045, 0.035, 0.08, 14]} />
          <meshStandardMaterial color="#fbf7f0" />
        </mesh>
        <mesh position={[0, 0.035, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.04, 14]} />
          <meshStandardMaterial color="#b7804f" />
        </mesh>
      </group>
      {/* desk lamp */}
      <group position={[0.55, 0.77, -0.25]}>
        <mesh material={m.iron}>
          <cylinderGeometry args={[0.07, 0.08, 0.02, 14]} />
        </mesh>
        <mesh material={m.iron} position={[0, 0.18, 0]} rotation={[0, 0, 0.2]}>
          <cylinderGeometry args={[0.01, 0.01, 0.36, 6]} />
        </mesh>
        <mesh position={[-0.06, 0.35, 0.03]} rotation={[0.3, 0, -0.5]}>
          <coneGeometry args={[0.09, 0.12, 16, 1, true]} />
          <meshStandardMaterial color="#c3b3dc" emissive={lampLight} emissiveIntensity={0.3} side={THREE.DoubleSide} />
        </mesh>
        <pointLight position={[-0.1, 0.3, 0.05]} color="#ffd6a3" intensity={1.2} distance={2.6} decay={1.8} />
      </group>
    </group>
  );
}

export default function JournalHouse() {
  const wall = useWallMaterial(plasterTexture("#efe4f0", [1, 1]), [2.5, 1.2]);
  const openApp = useGameStore((s) => s.openAppWith);

  useInteractable({
    id: "journal-desk",
    label: "write in your journal",
    x: O.x + DESK.x,
    z: O.z + DESK.z + 1.05,
    radius: 1.5,
    location: "journal",
    action: () => startActivity("write", { x: DESK.x, z: DESK.z + 0.66, yaw: Math.PI }, "journal"),
  });
  useInteractable({
    id: "journal-shelf",
    label: "browse your entries",
    x: O.x - 2.8,
    z: O.z - 0.3,
    radius: 1.4,
    location: "journal",
    action: () => openApp("journal", "browse"),
  });

  return (
    <InteriorShell width={W} depth={D} colliders={COLLIDERS} sunFrom={[1, 5, -4]}>
      <Room width={W} depth={D} height={3.2} wall={wall} floorColor="#b58a66" trim="#f6eef8">
        <InteriorWindow position={[0, 1.75, -D / 2 + 0.02]} width={1.5} height={1.25} view="blossom" seed={14} shaftLength={1.4} />
        <InteriorWindow position={[W / 2 - 0.02, 1.7, 1.2]} rotationY={-Math.PI / 2} width={1.1} height={1.3} view="garden" seed={21} />
      </Room>
      <ExitDoor z={D / 2} color="#b9a6d6" location="journal" />
      <Rug position={[0.3, 0, 0.6]} radius={1.5} colors={["#e3d6ef", "#fbf7f0", "#b9a6d6", "#f4b6c2"]} />
      <WritingDesk />
      <Chair position={[DESK.x, 0, DESK.z + 0.7]} rotationY={Math.PI} cushion="#c3b3dc" />
      <Bookcase position={[-W / 2 + 0.2, 0, -1.1]} height={2.25} width={2.1} />
      <Bookcase position={[-W / 2 + 0.2, 0, 1.3]} height={1.35} width={1.3} />
      <Plant position={[-W / 2 + 0.25, 1.37, 1.0]} scale={0.6} />
      {/* reading corner */}
      <Armchair position={[2.6, 0, 0.7]} rotationY={-Math.PI / 2 - 0.4} color="#c9b3dd" />
      <group position={[2.65, 0, -0.45]}>
        <mesh material={getMaterials().wood} position={[0, 0.5, 0]} castShadow>
          <cylinderGeometry args={[0.26, 0.26, 0.04, 20]} />
        </mesh>
        <mesh material={getMaterials().woodDark} position={[0, 0.25, 0]}>
          <cylinderGeometry args={[0.04, 0.08, 0.5, 8]} />
        </mesh>
        <mesh position={[0.05, 0.56, 0]} castShadow>
          <cylinderGeometry args={[0.05, 0.04, 0.08, 14]} />
          <meshStandardMaterial color="#f4b6c2" />
        </mesh>
        <RoundedBox args={[0.18, 0.03, 0.24]} radius={0.006} position={[-0.08, 0.535, 0.05]} rotation={[0, 0.5, 0]}>
          <meshStandardMaterial color="#9cc3dd" />
        </RoundedBox>
      </group>
      <FloorLamp position={[3.25, 0, 2.85]} shade="#efe4f0" />
      {/* wall shelf with candles + framed words above the desk area */}
      <Shelf position={[-1.9, 2.0, -D / 2 + 0.16]} width={1.2}>
        {[-0.35, -0.15, 0.3].map((x, i) => (
          <mesh key={x} position={[x, 0.06 + i * 0.02, 0]} castShadow>
            <cylinderGeometry args={[0.04, 0.04, 0.12 + i * 0.04, 12]} />
            <meshStandardMaterial color="#fbf7f0" />
          </mesh>
        ))}
      </Shelf>
      <PictureFrame position={[1.75, 1.9, -D / 2 + 0.04]} size={0.6} placeholder="take your time" frameColor="#e3d6ef" />
      <PictureFrame position={[W / 2 - 0.04, 1.75, -1.3]} rotationY={-Math.PI / 2} size={0.55} placeholder="you are enough" frameColor="#b98a62" />
      <Plant position={[1.55, 0, -3.1]} scale={1.1} potColor="#b9a6d6" />
      <Plant position={[-2.9, 0, 3.0]} scale={0.9} />
    </InteriorShell>
  );
}
