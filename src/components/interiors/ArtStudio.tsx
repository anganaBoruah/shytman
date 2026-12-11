"use client";
/**
 * The Art Studio: a sunny, wood-floored studio with big windows, an easel
 * (paint here), a cluttered painting desk, shelves of canvases and a gallery
 * wall that fills up with the paintings you save.
 */
import { useMemo } from "react";
import * as THREE from "three";
import { RoundedBox } from "@react-three/drei";
import { InteriorShell } from "./InteriorScene";
import { Room, InteriorWindow, Rug, Plant, Shelf, PictureFrame, FloorLamp, ExitDoor, Table, useWallMaterial, O } from "./RoomKit";
import { plasterTexture } from "@/components/world/textures";
import { getMaterials } from "@/components/world/materials";
import { useInteractable } from "@/interaction/registry";
import { startActivity } from "@/world/activities";
import { useGameStore } from "@/store/gameStore";
import { useDbList, useBlobTextures } from "./useBlobTextures";
import type { Collider } from "@/world/collision";

const W = 9;
const D = 7.5;
const EASEL = { x: -1.6, z: -1.3 };

const COLLIDERS: Collider[] = [
  { kind: "box", x: EASEL.x, z: EASEL.z - 0.05, hw: 0.45, hd: 0.3, rot: 0 },
  { kind: "box", x: 2.7, z: -3.1, hw: 0.85, hd: 0.45, rot: 0 },
  { kind: "circle", x: -3.9, z: -3.1, r: 0.45 },
  { kind: "circle", x: 3.9, z: 2.9, r: 0.35 },
  { kind: "circle", x: -3.95, z: 2.4, r: 0.3 },
  { kind: "box", x: -4.1, z: 0.4, hw: 0.3, hd: 0.7, rot: 0 },
];

function Easel({ texture, aspect }: { texture: THREE.Texture | null; aspect: number }) {
  const m = getMaterials();
  const w = aspect >= 1 ? 0.95 : 0.95 * aspect;
  const h = aspect >= 1 ? 0.95 / aspect : 0.95;
  return (
    <group position={[EASEL.x, 0, EASEL.z]}>
      {[-0.38, 0.38].map((x) => (
        <mesh key={x} material={m.wood} position={[x, 0.95, 0]} rotation={[0.06, 0, -x * 0.22]} castShadow>
          <boxGeometry args={[0.06, 1.95, 0.06]} />
        </mesh>
      ))}
      <mesh material={m.wood} position={[0, 0.9, -0.45]} rotation={[-0.42, 0, 0]} castShadow>
        <boxGeometry args={[0.06, 1.9, 0.06]} />
      </mesh>
      <mesh material={m.woodDark} position={[0, 0.85, 0.06]} castShadow>
        <boxGeometry args={[0.95, 0.05, 0.12]} />
      </mesh>
      <group position={[0, 0.88 + h / 2 + 0.03, 0.05]} rotation={[-0.06, 0, 0]}>
        <mesh castShadow>
          <boxGeometry args={[w + 0.06, h + 0.06, 0.04]} />
          <meshStandardMaterial color="#efe6d8" />
        </mesh>
        <mesh position={[0, 0, 0.022]}>
          <planeGeometry args={[w, h]} />
          {texture ? <meshStandardMaterial key={texture.uuid} map={texture} roughness={0.8} /> : <meshStandardMaterial key="blank" color="#fffdf8" roughness={0.9} />}
        </mesh>
      </group>
      {/* palette resting on the ledge */}
      <mesh position={[0.25, 0.9, 0.12]} rotation={[-1.3, 0, 0.3]} castShadow>
        <cylinderGeometry args={[0.16, 0.16, 0.015, 18]} />
        <meshStandardMaterial color="#d9b48a" />
      </mesh>
    </group>
  );
}

function PaintingDesk() {
  const m = getMaterials();
  const blobs = ["#e8848f", "#f6d77d", "#9cc3dd", "#9dbb86", "#c3b3dc", "#f3b38a"];
  return (
    <group position={[2.7, 0, -3.1]}>
      <Table position={[0, 0, 0]} size={[1.7, 0.85, 0.9]} />
      {/* palettes with paint dabs */}
      {[-0.45, 0.2].map((x, k) => (
        <group key={x} position={[x, 0.89, 0.1 + k * 0.1]} rotation={[0, k * 0.6, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.2, 0.2, 0.015, 20]} />
            <meshStandardMaterial color="#d9b48a" />
          </mesh>
          {blobs.map((c, i) => (
            <mesh key={c} position={[Math.cos(i) * 0.12, 0.012, Math.sin(i) * 0.12]}>
              <sphereGeometry args={[0.025, 8, 6]} />
              <meshStandardMaterial color={c} roughness={0.3} />
            </mesh>
          ))}
        </group>
      ))}
      {/* jars of brushes */}
      {[0.6, 0.35].map((x, k) => (
        <group key={x} position={[x, 0.88, -0.22 + k * 0.05]}>
          <mesh>
            <cylinderGeometry args={[0.07, 0.07, 0.16, 14]} />
            <meshStandardMaterial color="#cfe5ee" transparent opacity={0.6} roughness={0.1} />
          </mesh>
          {[0, 1, 2, 3].map((i) => (
            <group key={i} position={[Math.cos(i * 1.7) * 0.03, 0.15, Math.sin(i * 1.7) * 0.03]} rotation={[Math.sin(i) * 0.25, 0, Math.cos(i) * 0.25]}>
              <mesh material={m.wood}>
                <cylinderGeometry args={[0.006, 0.008, 0.26, 6]} />
              </mesh>
              <mesh position={[0, 0.14, 0]}>
                <coneGeometry args={[0.012, 0.04, 6]} />
                <meshStandardMaterial color={blobs[(i + k) % blobs.length]} />
              </mesh>
            </group>
          ))}
        </group>
      ))}
      {/* paint tubes */}
      {blobs.slice(0, 4).map((c, i) => (
        <mesh key={c} position={[-0.6 + i * 0.12, 0.9, -0.25]} rotation={[0, 0.3 * i, Math.PI / 2]} castShadow>
          <capsuleGeometry args={[0.018, 0.08, 4, 8]} />
          <meshStandardMaterial color={c} roughness={0.4} />
        </mesh>
      ))}
    </group>
  );
}

function CanvasStack() {
  const colors = ["#f7efe2", "#cfe5ee", "#f4d6dc", "#e9f0dc"];
  return (
    <group position={[-4.1, 0, 0.4]}>
      {colors.map((c, i) => (
        <mesh key={c} position={[0.05 + i * 0.07, 0.5 + (i % 2) * 0.05, -0.35 + i * 0.22]} rotation={[0, Math.PI / 2, 0.12 + i * 0.02]} castShadow>
          <boxGeometry args={[0.8 - i * 0.08, 0.95 - i * 0.1, 0.04]} />
          <meshStandardMaterial color={c} />
        </mesh>
      ))}
    </group>
  );
}

export default function ArtStudio() {
  const wall = useWallMaterial(plasterTexture("#f8ede0", [1, 1]), [3, 1.5]);
  const paintings = useDbList("paintings");
  const sorted = useMemo(() => (paintings ? [...paintings].sort((a, b) => b.updatedAt - a.updatedAt) : []), [paintings]);
  const textures = useBlobTextures(sorted.slice(0, 7).map((p) => ({ id: p.id, blob: p.thumb })));
  const openApp = useGameStore((s) => s.openAppWith);

  useInteractable({
    id: "art-easel",
    label: "paint at the easel",
    x: O.x + EASEL.x,
    z: O.z + EASEL.z + 0.75,
    radius: 1.6,
    location: "art",
    action: () => startActivity("paint", { x: EASEL.x + 0.1, z: EASEL.z + 0.72, yaw: Math.PI }, "painting"),
  });
  useInteractable({
    id: "art-gallery",
    label: "browse your gallery",
    x: O.x + 3.4,
    z: O.z + 0.2,
    radius: 1.7,
    location: "art",
    action: () => openApp("gallery"),
  });
  useInteractable({
    id: "art-secret",
    label: "turn the canvas around",
    x: O.x - 3.6,
    z: O.z - 2.6,
    radius: 1.3,
    location: "art",
    action: () => openApp("letter", "secret-painting"),
  });

  const easelTex = textures[0] ?? null;
  // gallery wall: 2 rows of 3 on the right wall, facing into the room
  const slots: Array<[number, number, number]> = [
    [-1.6, 2.15, 0.85],
    [0, 2.2, 0.9],
    [1.6, 2.15, 0.85],
    [-1.6, 1.15, 0.7],
    [0, 1.15, 0.75],
    [1.6, 1.15, 0.7],
  ];
  const placeholders = ["your art will hang here", "a little masterpiece", "paint something lovely", "room for one more", "made with love", "this spot is waiting"];

  return (
    <InteriorShell width={W} depth={D} colliders={COLLIDERS} sunFrom={[-4, 5, 1.5]}>
      <Room width={W} depth={D} height={3.4} wall={wall} floorColor="#caa078">
        {/* big studio windows on the left wall + one on the back */}
        <InteriorWindow position={[-W / 2 + 0.02, 1.75, -1.4]} rotationY={Math.PI / 2} width={1.6} height={1.7} view="blossom" seed={2} />
        <InteriorWindow position={[-W / 2 + 0.02, 1.75, 1.6]} rotationY={Math.PI / 2} width={1.6} height={1.7} view="garden" seed={5} />
        <InteriorWindow position={[-0.6, 1.9, -D / 2 + 0.02]} width={1.5} height={1.3} view="sky" seed={9} shaftLength={1.6} />
      </Room>
      <ExitDoor z={D / 2} color="#8fbcd6" location="art" />
      <Rug position={[-0.6, 0, 0.6]} radius={1.6} colors={["#f4d6dc", "#fbf7f0", "#e8848f", "#c3b3dc"]} />
      <Easel texture={easelTex?.texture ?? null} aspect={easelTex?.aspect ?? 1.33} />
      {/* stool by the easel */}
      <group position={[EASEL.x + 0.85, 0, EASEL.z + 0.6]}>
        <mesh position={[0, 0.5, 0]} castShadow>
          <cylinderGeometry args={[0.2, 0.2, 0.06, 16]} />
          <meshStandardMaterial color="#e8848f" />
        </mesh>
        {[0, 1, 2].map((i) => (
          <mesh key={i} material={getMaterials().woodDark} position={[Math.cos((i / 3) * Math.PI * 2) * 0.12, 0.24, Math.sin((i / 3) * Math.PI * 2) * 0.12]}>
            <cylinderGeometry args={[0.02, 0.02, 0.5, 6]} />
          </mesh>
        ))}
      </group>
      <PaintingDesk />
      <CanvasStack />
      {/* gallery wall (right) */}
      <group position={[W / 2 - 0.04, 0, 0.2]} rotation={[0, -Math.PI / 2, 0]}>
        {slots.map(([x, y, size], i) => {
          const t = textures[i];
          return (
            <PictureFrame
              key={i}
              position={[x, y, 0]}
              size={size}
              texture={t?.texture}
              aspect={t?.aspect ?? 1}
              placeholder={placeholders[i]}
              frameColor={i % 2 ? "#a77a55" : "#e9cfa6"}
              onClick={() => openApp("gallery", t?.id ?? null)}
            />
          );
        })}
      </group>
      {/* shelves on the back wall with little canvases, jars and plants */}
      <group position={[2.2, 0, -D / 2 + 0.17]}>
        <Shelf position={[0, 2.25, 0]} width={2}>
          <mesh position={[-0.6, 0.2, 0]} rotation={[0, 0, 0.08]} castShadow>
            <boxGeometry args={[0.4, 0.32, 0.03]} />
            <meshStandardMaterial color="#cfe5ee" />
          </mesh>
          <mesh position={[-0.1, 0.17, 0]} castShadow>
            <boxGeometry args={[0.3, 0.3, 0.03]} />
            <meshStandardMaterial color="#f4b6c2" />
          </mesh>
          <Plant position={[0.55, 0, 0]} scale={0.6} />
        </Shelf>
        <Shelf position={[0, 1.55, 0]} width={2}>
          {["#e8848f", "#f6d77d", "#9cc3dd", "#9dbb86", "#c3b3dc"].map((c, i) => (
            <mesh key={c} position={[-0.7 + i * 0.3, 0.08, 0]} castShadow>
              <cylinderGeometry args={[0.06, 0.06, 0.14, 12]} />
              <meshStandardMaterial color={c} roughness={0.4} />
            </mesh>
          ))}
        </Shelf>
      </group>
      {/* the secret canvas, turned to face the wall */}
      <group position={[-3.9, 0, -3.25]} rotation={[0, 0.6, 0]}>
        <RoundedBox args={[0.9, 1.1, 0.05]} radius={0.01} position={[0, 0.56, 0]} rotation={[-0.15, Math.PI, 0]} castShadow>
          <meshStandardMaterial color="#c9a27a" />
        </RoundedBox>
        <mesh position={[0, 0.85, 0.12]} rotation={[-0.15, 0, 0]}>
          <planeGeometry args={[0.18, 0.12]} />
          <meshStandardMaterial color="#fbf7f0" />
        </mesh>
      </group>
      <Plant position={[3.9, 0, 2.9]} scale={1.2} />
      <Plant position={[-3.95, 0, 2.4]} scale={0.9} potColor="#9cc3dd" />
      <FloorLamp position={[3.8, 0, -1.7]} />
    </InteriorShell>
  );
}
