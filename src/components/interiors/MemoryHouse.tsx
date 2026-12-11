"use client";
/**
 * The Memory House: warm peach stone, a big cork board of polaroids, framed
 * photos on the walls (pinned memories fill them), scrapbooks and trinkets.
 */
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { RoundedBox } from "@react-three/drei";
import { InteriorShell } from "./InteriorScene";
import { Room, InteriorWindow, Rug, Plant, Table, Armchair, FloorLamp, ExitDoor, PictureFrame, Shelf, FairyLights, useWallMaterial, useWallCull, O } from "./RoomKit";
import { plasterTexture } from "@/components/world/textures";
import { getMaterials } from "@/components/world/materials";
import { useInteractable } from "@/interaction/registry";
import { useGameStore } from "@/store/gameStore";
import { useDbList, useBlobTextures, type BlobTexture } from "./useBlobTextures";
import { mulberry32 } from "@/lib/math";
import type { Collider } from "@/world/collision";

const W = 8;
const D = 7;

const COLLIDERS: Collider[] = [
  { kind: "box", x: 0.2, z: 0.3, hw: 0.75, hd: 0.5, rot: 0.2 },
  { kind: "circle", x: -2.9, z: 1.9, r: 0.55 },
  { kind: "box", x: 3.6, z: -1.6, hw: 0.25, hd: 0.8, rot: 0 },
  { kind: "circle", x: -3.4, z: -2.9, r: 0.3 },
  { kind: "circle", x: 3.5, z: 2.9, r: 0.3 },
];

const BOARD = { w: 2.8, h: 1.55, y: 1.65 };

function corkTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#c99b6d";
  ctx.fillRect(0, 0, 256, 256);
  const rand = mulberry32(5);
  for (let i = 0; i < 4000; i++) {
    const v = rand();
    ctx.fillStyle = v < 0.5 ? "rgba(120,80,45,0.25)" : "rgba(240,210,170,0.25)";
    ctx.fillRect(rand() * 256, rand() * 256, 1 + rand() * 2, 1 + rand() * 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 1.2);
  return t;
}

/** A polaroid: white card, square-ish photo, a pin. Empty ones show a soft tint. */
function Polaroid({ position, tilt, photo, pin, onClick }: { position: [number, number, number]; tilt: number; photo?: BlobTexture; pin: string; onClick: () => void }) {
  const s = 0.34;
  const pw = photo ? (photo.aspect >= 1 ? s * 0.86 : s * 0.86 * photo.aspect) : s * 0.86;
  const ph = photo ? (photo.aspect >= 1 ? (s * 0.86) / photo.aspect : s * 0.86) : s * 0.86;
  return (
    <group
      position={position}
      rotation={[0, 0, tilt]}
      onClick={(e) => {
        if (e.delta > 6) return;
        e.stopPropagation();
        onClick();
      }}
      onPointerOver={() => (document.body.style.cursor = "pointer")}
      onPointerOut={() => (document.body.style.cursor = "")}
    >
      <mesh castShadow>
        <boxGeometry args={[s, s * 1.18, 0.006]} />
        <meshStandardMaterial color="#fdfbf6" roughness={0.9} />
      </mesh>
      <mesh position={[0, s * 0.08, 0.004]}>
        <planeGeometry args={[pw, ph]} />
        {photo ? <meshStandardMaterial key={photo.texture.uuid} map={photo.texture} roughness={0.6} /> : <meshStandardMaterial key="empty" color="#efe3d3" roughness={1} />}
      </mesh>
      <mesh position={[0, s * 0.55, 0.012]}>
        <sphereGeometry args={[0.018, 10, 8]} />
        <meshStandardMaterial color={pin} roughness={0.3} />
      </mesh>
    </group>
  );
}

function MemoryBoard({ photos }: { photos: BlobTexture[] }) {
  const tex = useMemo(() => corkTexture(), []);
  const m = getMaterials();
  const openApp = useGameStore((s) => s.openAppWith);
  const slots = useMemo(() => {
    const rand = mulberry32(42);
    const out: Array<{ x: number; y: number; tilt: number; pin: string }> = [];
    const pins = ["#e8848f", "#9cc3dd", "#f6d77d", "#9dbb86", "#c3b3dc"];
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 6; c++) {
        out.push({
          x: -BOARD.w / 2 + 0.3 + c * ((BOARD.w - 0.6) / 5) + (rand() - 0.5) * 0.08,
          y: BOARD.h / 2 - 0.3 - r * 0.47 + (rand() - 0.5) * 0.06,
          tilt: (rand() - 0.5) * 0.3,
          pin: pins[Math.floor(rand() * pins.length)],
        });
      }
    return out;
  }, []);
  const ref = useRef<THREE.Group>(null);
  useWallCull(ref, 0.08);
  return (
    <group ref={ref} position={[0, BOARD.y, -D / 2 + 0.04]}>
      <mesh material={m.wood} castShadow>
        <boxGeometry args={[BOARD.w + 0.14, BOARD.h + 0.14, 0.05]} />
      </mesh>
      <mesh position={[0, 0, 0.027]}>
        <planeGeometry args={[BOARD.w, BOARD.h]} />
        <meshStandardMaterial map={tex} roughness={1} />
      </mesh>
      {/* as many polaroids as there are photos, with at least a few empty ones inviting more */}
      {slots.slice(0, Math.max(7, photos.length)).map((sl, i) => (
        <Polaroid key={i} position={[sl.x, sl.y, 0.04]} tilt={sl.tilt} pin={sl.pin} photo={photos[i]} onClick={() => openApp("memories", photos[i]?.id ?? null)} />
      ))}
      {/* string of twine across the top with paper hearts */}
      {[-1.1, -0.4, 0.35, 1.05].map((x, i) => (
        <mesh key={x} position={[x, BOARD.h / 2 + 0.17, 0.03]} rotation={[0, 0, Math.PI / 4 + i * 0.1]}>
          <boxGeometry args={[0.07, 0.07, 0.005]} />
          <meshStandardMaterial color={i % 2 ? "#f4b6c2" : "#e8848f"} />
        </mesh>
      ))}
    </group>
  );
}

function ScrapbookTable() {
  const colors = ["#f3b38a", "#c3b3dc", "#9dbb86"];
  return (
    <group position={[0.2, 0, 0.3]} rotation={[0, 0.2, 0]}>
      <Table position={[0, 0, 0]} size={[1.5, 0.5, 1.0]} color="#a77a55" />
      {colors.map((c, i) => (
        <RoundedBox key={c} args={[0.38, 0.05, 0.3]} radius={0.01} position={[-0.35 + i * 0.05, 0.56 + i * 0.052, -0.1]} rotation={[0, i * 0.25 - 0.2, 0]} castShadow>
          <meshStandardMaterial color={c} />
        </RoundedBox>
      ))}
      {/* an open scrapbook with tiny photos */}
      <group position={[0.35, 0.54, 0.12]} rotation={[0, -0.3, 0]}>
        <mesh castShadow>
          <boxGeometry args={[0.6, 0.02, 0.4]} />
          <meshStandardMaterial color="#f7efe2" />
        </mesh>
        {[
          [-0.16, -0.06, "#cfe5ee"],
          [0.15, 0.06, "#f4d6dc"],
          [0.12, -0.1, "#e9f0dc"],
        ].map(([x, z, c], i) => (
          <mesh key={i} position={[x as number, 0.012, z as number]} rotation={[-Math.PI / 2, 0, i * 0.2 - 0.2]}>
            <planeGeometry args={[0.13, 0.11]} />
            <meshStandardMaterial color={c as string} />
          </mesh>
        ))}
      </group>
      {/* a little camera */}
      <group position={[-0.45, 0.56, 0.3]} rotation={[0, 0.6, 0]}>
        <RoundedBox args={[0.18, 0.11, 0.08]} radius={0.015} castShadow>
          <meshStandardMaterial color="#f4b6c2" />
        </RoundedBox>
        <mesh position={[0, 0, 0.045]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.035, 0.035, 0.03, 16]} />
          <meshStandardMaterial color="#3a3a42" roughness={0.2} />
        </mesh>
      </group>
    </group>
  );
}

function TrinketCabinet() {
  const m = getMaterials();
  return (
    <group position={[W / 2 - 0.27, 0, -1.6]} rotation={[0, -Math.PI / 2, 0]}>
      <RoundedBox args={[1.6, 0.9, 0.45]} radius={0.03} position={[0, 0.45, 0]} material={m.woodLight} castShadow receiveShadow />
      {[-0.4, 0.4].map((x) => (
        <mesh key={x} material={m.iron} position={[x, 0.6, 0.235]}>
          <sphereGeometry args={[0.025, 8, 6]} />
        </mesh>
      ))}
      {/* jar of shells, tiny vase, a snow globe */}
      <mesh position={[-0.5, 1.02, 0]} castShadow>
        <cylinderGeometry args={[0.09, 0.09, 0.22, 14]} />
        <meshStandardMaterial color="#d6ecf3" transparent opacity={0.55} roughness={0.1} />
      </mesh>
      <mesh position={[0, 1.0, 0]} castShadow>
        <sphereGeometry args={[0.1, 16, 12]} />
        <meshStandardMaterial color="#e8f4fa" transparent opacity={0.5} roughness={0.05} />
      </mesh>
      <mesh position={[0, 0.92, 0]}>
        <cylinderGeometry args={[0.08, 0.09, 0.05, 14]} />
        <meshStandardMaterial color="#a77a55" />
      </mesh>
      <group position={[0.5, 0.9, 0]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.05, 0.07, 0.2, 12]} />
          <meshStandardMaterial color="#9cc3dd" />
        </mesh>
        {[0, 1, 2].map((i) => (
          <mesh key={i} position={[Math.sin(i * 2) * 0.04, 0.18, Math.cos(i * 2) * 0.04]}>
            <sphereGeometry args={[0.035, 8, 6]} />
            <meshStandardMaterial color={["#f4b6c2", "#fbf7f0", "#f6d77d"][i]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

export default function MemoryHouse() {
  const wall = useWallMaterial(plasterTexture("#f6e6d6", [1, 1]), [2.6, 1.2]);
  const photos = useDbList("photos");
  const openApp = useGameStore((s) => s.openAppWith);

  // board: pinned first, then in the order arranged in the gallery; wall frames: pinned only
  const ordered = useMemo(() => {
    const list = photos ? [...photos] : [];
    list.sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.order - b.order || a.createdAt - b.createdAt);
    return list;
  }, [photos]);
  const boardTex = useBlobTextures(ordered.slice(0, 18).map((p) => ({ id: p.id, blob: p.thumb })));
  const pinned = useMemo(() => ordered.filter((p) => p.pinned).slice(0, 4), [ordered]);
  const frameTex = useBlobTextures(pinned.map((p) => ({ id: p.id, blob: p.thumb })));

  useInteractable({
    id: "memory-board",
    label: "open your memories",
    x: O.x,
    z: O.z - D / 2 + 1.2,
    radius: 1.8,
    location: "memory",
    action: () => openApp("memories"),
  });

  const frames: Array<{ pos: [number, number, number]; rot: number; size: number; text: string }> = [
    { pos: [-W / 2 + 0.04, 1.75, -1.2], rot: Math.PI / 2, size: 0.8, text: "a memory waits here" },
    { pos: [-W / 2 + 0.04, 1.6, 0.4], rot: Math.PI / 2, size: 0.6, text: "pin a favourite" },
    { pos: [W / 2 - 0.04, 1.9, 0.6], rot: -Math.PI / 2, size: 0.7, text: "for a happy day" },
    { pos: [W / 2 - 0.04, 1.85, 1.95], rot: -Math.PI / 2, size: 0.5, text: "this spot is yours" },
  ];

  return (
    <InteriorShell width={W} depth={D} colliders={COLLIDERS} sunFrom={[4, 5, 1]}>
      <Room width={W} depth={D} height={3.2} wall={wall} floorColor="#c08e66" trim="#fbf1e6">
        <InteriorWindow position={[-W / 2 + 0.02, 1.75, 2.0]} rotationY={Math.PI / 2} width={1.2} height={1.3} view="blossom" seed={33} />
        <InteriorWindow position={[2.4, 1.85, -D / 2 + 0.02]} width={1.0} height={1.1} view="garden" seed={41} shaftLength={1.4} />
      </Room>
      <ExitDoor z={D / 2} color="#f2b48a" location="memory" />
      <Rug position={[0.2, 0, 0.4]} round={false} size={[3, 2.2]} colors={["#f6d9c2", "#fbf7f0", "#f2b48a", "#c3b3dc"]} />
      <MemoryBoard photos={boardTex} />
      <ScrapbookTable />
      <Armchair position={[-2.9, 0, 1.9]} rotationY={Math.PI / 2 + 0.5} color="#f2c6a8" />
      <TrinketCabinet />
      {frames.map((f, i) => (
        <PictureFrame
          key={i}
          position={f.pos}
          rotationY={f.rot}
          size={f.size}
          texture={frameTex[i]?.texture}
          aspect={frameTex[i]?.aspect ?? 1}
          placeholder={f.text}
          frameColor={i % 2 ? "#e9cfa6" : "#a77a55"}
          onClick={() => openApp("memories", frameTex[i]?.id ?? null)}
        />
      ))}
      {/* polaroid garland along the left wall */}
      <FairyLights from={[-W / 2 + 0.1, 2.75, -3.2]} to={[-W / 2 + 0.1, 2.75, 2.9]} count={14} sag={0.25} />
      <Shelf position={[-2.0, 2.3, -D / 2 + 0.16]} width={1.0}>
        {["#f4b6c2", "#9cc3dd"].map((c, i) => (
          <RoundedBox key={c} args={[0.22, 0.28, 0.03]} radius={0.01} position={[-0.2 + i * 0.35, 0.14, 0]} rotation={[-0.1, 0, i ? -0.06 : 0.05]} castShadow>
            <meshStandardMaterial color={c} />
          </RoundedBox>
        ))}
      </Shelf>
      <Plant position={[-3.4, 0, -2.9]} scale={1.15} potColor="#f2b48a" />
      <FloorLamp position={[3.5, 0, 2.9]} shade="#fbe3cf" />
    </InteriorShell>
  );
}
