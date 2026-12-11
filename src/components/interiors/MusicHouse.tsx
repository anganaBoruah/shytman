"use client";
/**
 * The Music House: blue painted planks, fairy lights, a guitar on a stand
 * (sit and play), a ukulele on the wall, a record player that opens the music
 * player, speakers, a microphone, original posters and a hidden folded note.
 */
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { RoundedBox } from "@react-three/drei";
import { InteriorShell } from "./InteriorScene";
import { Room, InteriorWindow, Rug, Plant, Armchair, FloorLamp, ExitDoor, FairyLights, Shelf, WallMounted, useWallMaterial, handFont, O } from "./RoomKit";
import { plankTexture } from "@/components/world/textures";
import { getMaterials } from "@/components/world/materials";
import { useInteractable } from "@/interaction/registry";
import { startActivity } from "@/world/activities";
import { useGameStore } from "@/store/gameStore";
import { player } from "@/world/runtime";
import { useMusic } from "@/lib/musicPlayer";
import type { Collider } from "@/world/collision";

const W = 8.5;
const D = 7.5;
const STOOL = { x: -2.5, z: -1.55 };
const PLAY_YAW = 0.55;
const RECORD = { x: 1.3, z: -D / 2 + 0.35 };
const NOTE = { x: 3.75, z: -D / 2 + 0.55 };

const COLLIDERS: Collider[] = [
  { kind: "circle", x: STOOL.x, z: STOOL.z, r: 0.25 },
  { kind: "circle", x: -3.55, z: -2.65, r: 0.3 },
  { kind: "box", x: RECORD.x, z: RECORD.z, hw: 0.75, hd: 0.3, rot: 0 },
  { kind: "box", x: 3.6, z: -D / 2 + 0.3, hw: 0.28, hd: 0.25, rot: 0 },
  { kind: "box", x: -1.0, z: -D / 2 + 0.3, hw: 0.28, hd: 0.25, rot: 0 },
  { kind: "circle", x: 0.2, z: -1.4, r: 0.18 },
  { kind: "circle", x: 3.0, z: 1.6, r: 0.55 },
  { kind: "circle", x: -3.7, z: 3.2, r: 0.3 },
];

/** A small acoustic guitar (or ukulele with `scale`), standing upright. */
function Guitar({ body = "#d9a066", scale = 1 }: { body?: string; scale?: number }) {
  const m = getMaterials();
  const bodyMat = useMemo(() => new THREE.MeshStandardMaterial({ color: body, roughness: 0.45 }), [body]);
  return (
    <group scale={scale}>
      <mesh material={bodyMat} position={[0, 0.27, 0]} scale={[1, 1, 0.32]} castShadow>
        <sphereGeometry args={[0.2, 20, 14]} />
      </mesh>
      <mesh material={bodyMat} position={[0, 0.5, 0]} scale={[1, 1, 0.32]} castShadow>
        <sphereGeometry args={[0.15, 20, 14]} />
      </mesh>
      <mesh position={[0, 0.42, 0.05]} rotation={[Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.055, 20]} />
        <meshStandardMaterial color="#2c1e16" />
      </mesh>
      <mesh material={m.woodDark} position={[0, 0.85, 0.02]} castShadow>
        <boxGeometry args={[0.055, 0.5, 0.03]} />
      </mesh>
      <mesh material={m.woodDark} position={[0, 1.15, 0.015]} rotation={[-0.15, 0, 0]}>
        <boxGeometry args={[0.08, 0.14, 0.025]} />
      </mesh>
      <mesh material={m.woodDark} position={[0, 0.24, 0.065]}>
        <boxGeometry args={[0.12, 0.02, 0.01]} />
      </mesh>
      {[-1.5, -0.5, 0.5, 1.5].map((k) => (
        <mesh key={k} position={[k * 0.009, 0.68, 0.064]}>
          <boxGeometry args={[0.002, 0.88, 0.002]} />
          <meshStandardMaterial color="#e8e2d4" metalness={0.6} roughness={0.3} />
        </mesh>
      ))}
    </group>
  );
}

function GuitarCorner() {
  const m = getMaterials();
  const standGuitar = useRef<THREE.Group>(null);
  // the guitar on the stand is the one she picks up
  useFrame(() => {
    if (standGuitar.current) standGuitar.current.visible = player.state !== "guitar";
  });
  return (
    <>
      {/* stool */}
      <group position={[STOOL.x, 0, STOOL.z]}>
        <mesh position={[0, 0.42, 0]} castShadow>
          <cylinderGeometry args={[0.22, 0.2, 0.07, 18]} />
          <meshStandardMaterial color="#9cc3dd" roughness={0.85} />
        </mesh>
        {[0, 1, 2].map((i) => {
          const a = (i / 3) * Math.PI * 2;
          return (
            <mesh key={i} material={m.woodDark} position={[Math.cos(a) * 0.13, 0.2, Math.sin(a) * 0.13]} rotation={[Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12]}>
              <cylinderGeometry args={[0.02, 0.022, 0.42, 6]} />
            </mesh>
          );
        })}
      </group>
      {/* guitar stand */}
      <group position={[-3.55, 0, -2.65]} rotation={[0, 0.7, 0]}>
        <mesh material={m.iron} position={[0, 0.1, 0]}>
          <boxGeometry args={[0.32, 0.03, 0.3]} />
        </mesh>
        <mesh material={m.iron} position={[0, 0.45, -0.1]} rotation={[-0.2, 0, 0]}>
          <cylinderGeometry args={[0.012, 0.012, 0.8, 6]} />
        </mesh>
        <group ref={standGuitar} position={[0, 0.1, 0.02]} rotation={[-0.2, 0, 0]}>
          <Guitar />
        </group>
      </group>
    </>
  );
}

function RecordPlayer() {
  const m = getMaterials();
  const platter = useRef<THREE.Group>(null);
  const tonearm = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    const on = useMusic.getState().playing;
    if (platter.current && on) platter.current.rotation.y -= dt * 3.5;
    if (tonearm.current) tonearm.current.rotation.y = THREE.MathUtils.damp(tonearm.current.rotation.y, on ? 0.45 : 0, 4, dt);
  });
  return (
    <group position={[RECORD.x, 0, RECORD.z]}>
      <RoundedBox args={[1.5, 0.75, 0.55]} radius={0.03} position={[0, 0.375, 0]} material={m.woodLight} castShadow receiveShadow />
      {/* records in the cubbies */}
      {Array.from({ length: 9 }, (_, i) => (
        <mesh key={i} position={[-0.6 + i * 0.05 + (i > 4 ? 0.55 : 0), 0.3, 0.05]} rotation={[0, 0, (i % 3) * 0.04]}>
          <boxGeometry args={[0.02, 0.32, 0.32]} />
          <meshStandardMaterial color={["#e8848f", "#9cc3dd", "#f6d77d", "#c3b3dc", "#9dbb86"][i % 5]} />
        </mesh>
      ))}
      {/* turntable */}
      <RoundedBox args={[0.55, 0.08, 0.42]} radius={0.02} position={[-0.25, 0.79, 0]} castShadow>
        <meshStandardMaterial color="#f7efe2" />
      </RoundedBox>
      <group ref={platter} position={[-0.3, 0.84, 0]}>
        <mesh>
          <cylinderGeometry args={[0.16, 0.16, 0.012, 32]} />
          <meshStandardMaterial color="#1f1b22" roughness={0.25} metalness={0.2} />
        </mesh>
        <mesh position={[0, 0.007, 0]}>
          <cylinderGeometry args={[0.05, 0.05, 0.002, 20]} />
          <meshStandardMaterial color="#e8848f" />
        </mesh>
        <mesh position={[0.1, 0.007, 0]}>
          <boxGeometry args={[0.04, 0.002, 0.01]} />
          <meshStandardMaterial color="#3a3540" />
        </mesh>
      </group>
      <group ref={tonearm} position={[-0.06, 0.86, -0.14]}>
        <mesh material={m.iron} position={[-0.05, 0, 0.09]} rotation={[0, 0.5, Math.PI / 2]}>
          <cylinderGeometry args={[0.006, 0.006, 0.22, 6]} />
        </mesh>
      </group>
      {/* little radio + plant */}
      <RoundedBox args={[0.32, 0.2, 0.16]} radius={0.03} position={[0.4, 0.85, -0.05]} castShadow>
        <meshStandardMaterial color="#f4b6c2" />
      </RoundedBox>
      <mesh position={[0.36, 0.86, 0.035]}>
        <circleGeometry args={[0.06, 16]} />
        <meshStandardMaterial color="#c97a86" />
      </mesh>
    </group>
  );
}

function Speaker({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <RoundedBox args={[0.5, 0.9, 0.42]} radius={0.04} position={[0, 0.45, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#5e7a8f" roughness={0.8} />
      </RoundedBox>
      {[0.62, 0.3].map((y, i) => (
        <mesh key={y} position={[0, y, 0.215]}>
          <circleGeometry args={[i ? 0.15 : 0.07, 24]} />
          <meshStandardMaterial color="#2f3a44" roughness={0.6} />
        </mesh>
      ))}
    </group>
  );
}

function Microphone() {
  const m = getMaterials();
  return (
    <group position={[0.2, 0, -1.4]}>
      <mesh material={m.iron} position={[0, 0.02, 0]}>
        <cylinderGeometry args={[0.16, 0.18, 0.03, 16]} />
      </mesh>
      <mesh material={m.iron} position={[0, 0.72, 0]}>
        <cylinderGeometry args={[0.012, 0.012, 1.42, 6]} />
      </mesh>
      <group position={[0, 1.45, 0.05]} rotation={[0.5, 0, 0]}>
        <mesh material={m.iron}>
          <cylinderGeometry args={[0.02, 0.016, 0.14, 8]} />
        </mesh>
        <mesh position={[0, 0.1, 0]}>
          <sphereGeometry args={[0.045, 14, 10]} />
          <meshStandardMaterial color="#b9bcc4" metalness={0.6} roughness={0.35} />
        </mesh>
      </group>
    </group>
  );
}

/** Original gig-style posters, painted on a canvas. */
function posterTexture(title: string, sub: string, bg: string, ink: string, seed: number) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 352;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 352);
  ctx.globalAlpha = 0.5;
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 ? "#ffffff" : ink;
    ctx.beginPath();
    ctx.arc(128 + Math.sin(seed + i * 1.7) * 70, 130 + Math.cos(seed + i * 2.3) * 60, 20 + i * 9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  ctx.font = `bold 44px ${handFont()}`;
  ctx.fillText(title, 128, 270);
  ctx.font = `26px ${handFont()}`;
  ctx.fillText(sub, 128, 310);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function Poster({ position, rotationY = 0, title, sub, bg, ink, seed }: { position: [number, number, number]; rotationY?: number; title: string; sub: string; bg: string; ink: string; seed: number }) {
  const tex = useMemo(() => posterTexture(title, sub, bg, ink, seed), [title, sub, bg, ink, seed]);
  return (
    <WallMounted position={position} rotationY={rotationY} depth={0.04}>
      <mesh rotation={[0, 0, (seed % 3) * 0.02 - 0.02]}>
        <planeGeometry args={[0.6, 0.82]} />
        <meshStandardMaterial map={tex} roughness={0.9} />
      </mesh>
    </WallMounted>
  );
}

export default function MusicHouse() {
  const wall = useWallMaterial(plankTexture("#cfe2ee", [1, 1]), [3, 1.4]);
  const openApp = useGameStore((s) => s.openAppWith);

  useInteractable({
    id: "music-guitar",
    label: "play the guitar",
    x: O.x + STOOL.x + 0.5,
    z: O.z + STOOL.z + 0.6,
    radius: 1.5,
    location: "music",
    action: () =>
      startActivity("guitar", { x: STOOL.x + Math.sin(PLAY_YAW) * 0.08, z: STOOL.z + Math.cos(PLAY_YAW) * 0.08, yaw: PLAY_YAW }, "instrument", "guitar"),
  });
  useInteractable({
    id: "music-ukulele",
    label: "strum the ukulele",
    x: O.x + W / 2 - 0.9,
    z: O.z - 1.3,
    radius: 1.3,
    location: "music",
    action: () => openApp("instrument", "ukulele"),
  });
  useInteractable({
    id: "music-player",
    label: "open the music player",
    x: O.x + RECORD.x,
    z: O.z + RECORD.z + 0.95,
    radius: 1.5,
    location: "music",
    action: () => openApp("music"),
  });
  useInteractable({
    id: "music-note",
    label: "unfold a little note",
    x: O.x + NOTE.x - 0.3,
    z: O.z + NOTE.z + 0.4,
    radius: 0.9,
    location: "music",
    action: () => openApp("letter", "music-note"),
  });

  return (
    <InteriorShell width={W} depth={D} colliders={COLLIDERS} sunFrom={[-3, 5, 3]}>
      <Room width={W} depth={D} height={3.3} wall={wall} floorColor="#b88f6c" trim="#f3f8fb">
        <InteriorWindow position={[-W / 2 + 0.02, 1.8, 0.8]} rotationY={Math.PI / 2} width={1.3} height={1.3} view="garden" seed={51} />
        {/* the round porthole window */}
        <WallMounted position={[-2.3, 2.15, -D / 2 + 0.03]} depth={0.08}>
          <mesh>
            <circleGeometry args={[0.45, 32]} />
            <meshBasicMaterial color="#bfe0f2" toneMapped={false} />
          </mesh>
          <mesh>
            <torusGeometry args={[0.47, 0.05, 10, 32]} />
            <meshStandardMaterial color="#fbf7f0" />
          </mesh>
        </WallMounted>
      </Room>
      <ExitDoor z={D / 2} color="#9cc3dd" location="music" />
      <Rug position={[-0.4, 0, 0.3]} radius={1.8} colors={["#cfe2ee", "#fbf7f0", "#9cc3dd", "#f4b6c2"]} />
      <GuitarCorner />
      <RecordPlayer />
      <Speaker position={[3.6, 0, -D / 2 + 0.3]} />
      <Speaker position={[-1.0, 0, -D / 2 + 0.3]} />
      {/* the hidden note, tucked beside the right speaker */}
      <group position={[NOTE.x, 0.93, NOTE.z - 0.15]} rotation={[-0.3, -0.4, 0.1]}>
        <mesh castShadow>
          <boxGeometry args={[0.14, 0.1, 0.004]} />
          <meshStandardMaterial color="#fff8ec" />
        </mesh>
        <mesh position={[0.03, -0.01, 0.003]}>
          <circleGeometry args={[0.014, 12]} />
          <meshStandardMaterial color="#e8848f" />
        </mesh>
      </group>
      <Microphone />
      {/* ukulele hanging on the right wall */}
      <WallMounted position={[W / 2 - 0.04, 0, -1.3]} rotationY={-Math.PI / 2} depth={0.15}>
        <group position={[0, 1.05, 0.04]} rotation={[0, 0, 0.08]}>
          <Guitar body="#f2b48a" scale={0.68} />
        </group>
        <mesh material={getMaterials().woodDark} position={[0, 1.88, 0]}>
          <boxGeometry args={[0.12, 0.04, 0.06]} />
        </mesh>
      </WallMounted>
      <Poster position={[W / 2 - 0.02, 1.9, 0.4]} rotationY={-Math.PI / 2} title="Lily Pad" sub="sunday sessions" bg="#f4d6dc" ink="#6b4a5a" seed={3} />
      <Poster position={[W / 2 - 0.02, 1.85, 1.3]} rotationY={-Math.PI / 2} title="Croak & Co." sub="live by the pond" bg="#d8ead0" ink="#3f5a40" seed={7} />
      <Poster position={[-0.15, 2.2, -D / 2 + 0.02]} title="Petal Waltz" sub="one night only" bg="#e3d6ef" ink="#4d3f66" seed={11} />
      <Shelf position={[2.6, 2.05, -D / 2 + 0.16]} width={1.4}>
        {[0, 1, 2].map((i) => (
          <mesh key={i} position={[-0.45 + i * 0.38, 0.14, 0]} rotation={[0, 0, (i - 1) * 0.06]} castShadow>
            <boxGeometry args={[0.28, 0.28, 0.02]} />
            <meshStandardMaterial color={["#f6d77d", "#9cc3dd", "#e8848f"][i]} />
          </mesh>
        ))}
      </Shelf>
      <FairyLights from={[-W / 2 + 0.1, 3.0, -D / 2 + 0.1]} to={[W / 2 - 0.1, 3.0, -D / 2 + 0.1]} count={22} sag={0.3} />
      <FairyLights from={[W / 2 - 0.1, 3.0, -D / 2 + 0.1]} to={[W / 2 - 0.1, 3.0, 2.8]} count={16} sag={0.25} />
      <Armchair position={[3.0, 0, 1.6]} rotationY={-Math.PI / 2 - 0.5} color="#9cc3dd" />
      <FloorLamp position={[-3.7, 0, 3.2]} shade="#e5f0f6" />
      <Plant position={[-3.6, 0, -0.6]} scale={1.1} potColor="#9cc3dd" />
    </InteriorShell>
  );
}
