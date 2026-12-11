"use client";
/**
 * Building blocks for cosy interiors. Walls face inward and are single-sided,
 * so when the camera swings outside a wall that wall simply disappears
 * (a gentle dollhouse view instead of the camera bumping into it).
 */
import { useEffect, useMemo, useRef, type ReactNode, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { RoundedBox } from "@react-three/drei";
import { world } from "@/world/runtime";
import { getMaterials } from "@/components/world/materials";
import { floorTexture } from "@/components/world/textures";
import { useInteractable, triggerById } from "@/interaction/registry";
import { INTERIOR_ORIGIN, exitHouse } from "@/world/transitions";
import type { Location } from "@/store/gameStore";
import { mulberry32 } from "@/lib/math";

type V3 = [number, number, number];

export const O = INTERIOR_ORIGIN;

const _wp = new THREE.Vector3();
const _wn = new THREE.Vector3();
const _wq = new THREE.Quaternion();

/**
 * Things hung on a wall (door, windows, frames, shelves) vanish together with
 * their wall when the camera swings behind it, keeping the dollhouse view clear.
 * The object's local +Z must face into the room; `depth` is how far it stands
 * out from the wall surface.
 */
export function useWallCull(ref: RefObject<THREE.Object3D | null>, depth = 0.1) {
  useFrame(({ camera }) => {
    const o = ref.current;
    if (!o) return;
    o.getWorldPosition(_wp);
    o.getWorldQuaternion(_wq);
    _wn.set(0, 0, 1).applyQuaternion(_wq);
    _wn.y = 0;
    _wn.normalize();
    o.visible = (camera.position.x - _wp.x) * _wn.x + (camera.position.z - _wp.z) * _wn.z > -depth;
  });
}

export function WallMounted({ position, rotationY = 0, depth = 0.1, children }: { position: V3; rotationY?: number; depth?: number; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useWallCull(ref, depth);
  return (
    <group ref={ref} position={position} rotation={[0, rotationY, 0]}>
      {children}
    </group>
  );
}

/** Handwriting font family as loaded by next/font, for canvas text. */
export function handFont() {
  if (typeof document === "undefined") return "cursive";
  const v = getComputedStyle(document.documentElement).getPropertyValue("--nf-hand").trim();
  return v || "cursive";
}

export function Room({
  width,
  depth,
  height = 3.2,
  wall,
  floorColor = "#c79a6e",
  trim = "#fbf7f0",
  children,
}: {
  width: number;
  depth: number;
  height?: number;
  wall: THREE.Material;
  floorColor?: string;
  trim?: string;
  children?: ReactNode;
}) {
  const floorMat = useMemo(() => {
    const t = floorTexture(floorColor, [width / 2.2, depth / 2.2]).clone();
    t.needsUpdate = true;
    t.repeat.set(width / 2.2, depth / 2.2);
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.75 });
  }, [floorColor, width, depth]);
  const trimMat = useMemo(() => new THREE.MeshStandardMaterial({ color: trim, roughness: 0.6 }), [trim]);
  useEffect(() => () => floorMat.dispose(), [floorMat]);
  const hw = width / 2;
  const hd = depth / 2;
  return (
    <group>
      <mesh material={floorMat} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[width, depth]} />
      </mesh>
      {/* walls: back, front (door), left, right; all facing inward */}
      <mesh material={wall} position={[0, height / 2, -hd]} receiveShadow>
        <planeGeometry args={[width, height]} />
      </mesh>
      <mesh material={wall} position={[0, height / 2, hd]} rotation={[0, Math.PI, 0]} receiveShadow>
        <planeGeometry args={[width, height]} />
      </mesh>
      <mesh material={wall} position={[-hw, height / 2, 0]} rotation={[0, Math.PI / 2, 0]} receiveShadow>
        <planeGeometry args={[depth, height]} />
      </mesh>
      <mesh material={wall} position={[hw, height / 2, 0]} rotation={[0, -Math.PI / 2, 0]} receiveShadow>
        <planeGeometry args={[depth, height]} />
      </mesh>
      {/* ceiling, visible only from inside */}
      <mesh material={wall} position={[0, height, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[width, depth]} />
      </mesh>
      {/* skirting boards */}
      {[
        [0, -hd + 0.02, 0, width],
        [0, hd - 0.02, Math.PI, width],
        [-hw + 0.02, 0, Math.PI / 2, depth],
        [hw - 0.02, 0, -Math.PI / 2, depth],
      ].map(([x, z, r, len], i) => (
        <mesh key={i} material={trimMat} position={[x, 0.07, z]} rotation={[0, r, 0]}>
          <boxGeometry args={[len, 0.14, 0.03]} />
        </mesh>
      ))}
      {children}
    </group>
  );
}

/** Wall material helper: plaster/plank textures with an inward-facing single side. */
export function useWallMaterial(map: THREE.Texture, repeat: [number, number]) {
  const [rx, ry] = repeat;
  const mat = useMemo(() => {
    const t = map.clone();
    t.needsUpdate = true;
    t.repeat.set(rx, ry);
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.92, side: THREE.FrontSide });
  }, [map, rx, ry]);
  useEffect(() => () => mat.dispose(), [mat]);
  return mat;
}

// ------------------------------------------------------------------ windows with a painted view
function viewTexture(kind: "blossom" | "garden" | "sky", seed: number) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "#9fd0ec");
  g.addColorStop(0.65, "#f6e7d8");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const rand = mulberry32(seed);
  // soft clouds
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  for (let i = 0; i < 4; i++) {
    const x = rand() * 256;
    const y = 20 + rand() * 60;
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      ctx.arc(x + k * 14, y + Math.sin(k) * 5, 12 + rand() * 8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // hills
  ctx.fillStyle = "#a9c98a";
  ctx.beginPath();
  ctx.moveTo(0, 190);
  for (let x = 0; x <= 256; x += 16) ctx.lineTo(x, 175 + Math.sin(x * 0.03 + seed) * 14);
  ctx.lineTo(256, 256);
  ctx.lineTo(0, 256);
  ctx.fill();
  ctx.fillStyle = "#8fb873";
  ctx.fillRect(0, 215, 256, 41);
  if (kind !== "sky") {
    // trees: pink blossom clouds or green
    for (let i = 0; i < 5; i++) {
      const x = 20 + rand() * 216;
      const y = 150 + rand() * 40;
      ctx.fillStyle = "#7a5440";
      ctx.fillRect(x - 3, y, 6, 40);
      ctx.fillStyle = kind === "blossom" ? (rand() < 0.5 ? "#f4b6c2" : "#f7c5d3") : rand() < 0.5 ? "#9dbb86" : "#b6d38f";
      for (let k = 0; k < 5; k++) {
        ctx.beginPath();
        ctx.arc(x + (rand() - 0.5) * 34, y - 8 + (rand() - 0.5) * 24, 14 + rand() * 8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * A window on an interior wall: frame, a painted view, a soft shaft of light
 * and a warm patch on the floor. Views dim at night.
 */
export function InteriorWindow({
  position,
  rotationY = 0,
  width = 1.3,
  height = 1.4,
  view = "blossom",
  seed = 1,
  frameColor = "#fbf7f0",
  shaft = true,
  shaftLength = 2.2,
}: {
  position: V3;
  rotationY?: number;
  width?: number;
  height?: number;
  view?: "blossom" | "garden" | "sky";
  seed?: number;
  frameColor?: string;
  shaft?: boolean;
  shaftLength?: number;
}) {
  const viewMat = useMemo(() => new THREE.MeshBasicMaterial({ map: viewTexture(view, seed), toneMapped: false }), [view, seed]);
  const frame = useMemo(() => new THREE.MeshStandardMaterial({ color: frameColor, roughness: 0.6 }), [frameColor]);
  const shaftMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: "#fff1d6",
        transparent: true,
        opacity: 0.08,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    [],
  );
  useEffect(
    () => () => {
      viewMat.map?.dispose();
      viewMat.dispose();
      frame.dispose();
      shaftMat.dispose();
    },
    [viewMat, frame, shaftMat],
  );
  const night = useMemo(() => new THREE.Color("#3a4170"), []);
  useFrame(() => {
    viewMat.color.setRGB(1, 1, 1).lerp(night, world.nightAmount * 0.85);
    shaftMat.opacity = 0.08 * (1 - world.nightAmount) * (1 - world.rain * 0.6);
  });
  const f = 0.08;
  const framed = useRef<THREE.Group>(null);
  useWallCull(framed, 0.05);
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <group ref={framed}>
        <mesh material={viewMat} position={[0, 0, 0.005]}>
          <planeGeometry args={[width, height]} />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={`v${s}`} material={frame} position={[(s * (width + f)) / 2, 0, 0.05]} castShadow>
            <boxGeometry args={[f, height + f * 2, 0.1]} />
          </mesh>
        ))}
        <mesh material={frame} position={[0, height / 2 + f / 2, 0.05]}>
          <boxGeometry args={[width + f * 2, f, 0.1]} />
        </mesh>
        <mesh material={frame} position={[0, -height / 2 - f / 2, 0.09]} castShadow>
          <boxGeometry args={[width + f * 3, f * 1.1, 0.2]} />
        </mesh>
        <mesh material={frame} position={[0, 0, 0.03]}>
          <boxGeometry args={[0.04, height, 0.03]} />
        </mesh>
        <mesh material={frame} position={[0, 0, 0.03]}>
          <boxGeometry args={[width, 0.04, 0.03]} />
        </mesh>
        {/* little plant on the sill */}
        <Plant position={[width * 0.3, -height / 2 + 0.02, 0.12]} scale={0.45} />
      </group>
      {shaft && (
        <>
          <mesh material={shaftMat} position={[0, -height * 0.25, shaftLength / 2]} rotation={[-0.75, 0, 0]}>
            <planeGeometry args={[width * 0.95, shaftLength * 1.3]} />
          </mesh>
          <mesh material={shaftMat} position={[0, -position[1] + 0.012, shaftLength * 0.85]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[width * 1.05, height * 0.9]} />
          </mesh>
        </>
      )}
    </group>
  );
}

// ------------------------------------------------------------------ furniture & decor
export function Rug({ position, radius = 1.4, colors = ["#f4b6c2", "#fbf7f0", "#c3b3dc"], round = true, size = [2.6, 1.8] }: { position: V3; radius?: number; colors?: string[]; round?: boolean; size?: [number, number] }) {
  // keyed by value so callers can pass inline arrays
  const colorKey = colors.join(",");
  const tex = useMemo(() => {
    const colors = colorKey.split(",");
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = colors[0];
    ctx.fillRect(0, 0, 256, 256);
    // concentric soft bands with a woven speckle
    for (let i = 0; i < 6; i++) {
      ctx.strokeStyle = colors[(i % (colors.length - 1)) + 1];
      ctx.lineWidth = 10;
      if (round) {
        ctx.beginPath();
        ctx.arc(128, 128, 120 - i * 20, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.strokeRect(10 + i * 18, 10 + i * 18, 236 - i * 36, 236 - i * 36);
      }
    }
    const rand = mulberry32(7);
    for (let i = 0; i < 2500; i++) {
      ctx.fillStyle = `rgba(255,255,255,${rand() * 0.12})`;
      ctx.fillRect(rand() * 256, rand() * 256, 1, 1);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [colorKey, round]);
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <mesh position={[position[0], position[1] + 0.008, position[2]]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      {round ? <circleGeometry args={[radius, 40]} /> : <planeGeometry args={size} />}
      <meshStandardMaterial map={tex} roughness={1} />
    </mesh>
  );
}

export function Plant({ position, scale = 1, potColor = "#d98f72", leafColor = "#7fab68" }: { position: V3; scale?: number; potColor?: string; leafColor?: string }) {
  const seed = Math.round(position[0] * 100 + position[2] * 10);
  const leaves = useMemo(() => {
    const rand = mulberry32(seed);
    return Array.from({ length: 7 }, () => ({ a: rand() * Math.PI * 2, t: 0.4 + rand() * 0.7, l: 0.25 + rand() * 0.2 }));
  }, [seed]);
  return (
    <group position={position} scale={scale}>
      <mesh position={[0, 0.15, 0]} castShadow>
        <cylinderGeometry args={[0.17, 0.13, 0.3, 14]} />
        <meshStandardMaterial color={potColor} roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.3, 0]}>
        <cylinderGeometry args={[0.155, 0.155, 0.02, 14]} />
        <meshStandardMaterial color="#6b4e3a" roughness={1} />
      </mesh>
      {leaves.map((l, i) => (
        <mesh key={i} position={[Math.sin(l.a) * 0.1, 0.32 + l.l * 0.5, Math.cos(l.a) * 0.1]} rotation={[Math.cos(l.a) * l.t, 0, -Math.sin(l.a) * l.t]} castShadow>
          <sphereGeometry args={[0.09, 8, 6]} />
          <meshStandardMaterial color={i % 2 ? leafColor : "#8fb873"} roughness={0.85} />
        </mesh>
      ))}
    </group>
  );
}

export function Shelf({ position, rotationY = 0, width = 1.6, children }: { position: V3; rotationY?: number; width?: number; children?: ReactNode }) {
  const m = getMaterials();
  const ref = useRef<THREE.Group>(null);
  useWallCull(ref, 0.2);
  return (
    <group ref={ref} position={position} rotation={[0, rotationY, 0]}>
      <RoundedBox args={[width, 0.05, 0.3]} radius={0.01} material={m.wood} castShadow receiveShadow />
      {[-1, 1].map((s) => (
        <mesh key={s} material={m.iron} position={[s * (width / 2 - 0.15), -0.08, -0.1]}>
          <boxGeometry args={[0.03, 0.16, 0.1]} />
        </mesh>
      ))}
      <group position={[0, 0.025, 0]}>{children}</group>
    </group>
  );
}

const BOOK_COLORS = ["#c3b3dc", "#f4b6c2", "#9dbb86", "#f3b38a", "#9cc3dd", "#e8848f", "#f7efe2", "#b9a6d6", "#d9b77c"];

export function Books({ count = 10, width = 1.3, seed = 1, position = [0, 0, 0] as V3 }: { count?: number; width?: number; seed?: number; position?: V3 }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const data = useMemo(() => {
    const rand = mulberry32(seed);
    let x = -width / 2;
    const out: Array<{ x: number; w: number; h: number; tilt: number; c: string }> = [];
    for (let i = 0; i < count && x < width / 2 - 0.05; i++) {
      const w = 0.04 + rand() * 0.04;
      const h = 0.2 + rand() * 0.12;
      const tilt = rand() < 0.12 ? 0.25 : 0;
      out.push({ x: x + w / 2, w, h, tilt, c: BOOK_COLORS[Math.floor(rand() * BOOK_COLORS.length)] });
      x += w + 0.005 + (tilt ? 0.06 : 0);
    }
    return out;
  }, [count, width, seed]);
  const geo = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.75 }), []);
  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const c = new THREE.Color();
    data.forEach((b, i) => {
      e.set(0, 0, b.tilt);
      q.setFromEuler(e);
      p.set(b.x, b.h / 2, 0);
      s.set(b.w, b.h, 0.2);
      m.compose(p, q, s);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.set(b.c));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mat.needsUpdate = true;
  }, [data, mat]);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  return <instancedMesh ref={ref} args={[geo, mat, data.length]} position={position} castShadow />;
}

/** A wooden picture frame showing a texture, or a gentle placeholder message. */
export function PictureFrame({
  position,
  rotationY = 0,
  texture,
  aspect = 1,
  size = 0.7,
  placeholder,
  frameColor = "#a77a55",
  matColor = "#fbf7f0",
  onClick,
}: {
  position: V3;
  rotationY?: number;
  texture?: THREE.Texture | null;
  aspect?: number;
  size?: number;
  placeholder?: string;
  frameColor?: string;
  matColor?: string;
  onClick?: () => void;
}) {
  const w = aspect >= 1 ? size : size * aspect;
  const h = aspect >= 1 ? size / aspect : size;
  const placeholderTex = useMemo(() => {
    if (texture || !placeholder) return null;
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#f6efe4";
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = "rgba(138,95,67,0.25)";
    ctx.setLineDash([8, 8]);
    ctx.lineWidth = 3;
    ctx.strokeRect(18, 18, 220, 220);
    ctx.fillStyle = "#8a5f43";
    ctx.font = `34px ${handFont()}`;
    ctx.textAlign = "center";
    const words = placeholder.split(" ");
    const lines: string[] = [];
    let line = "";
    for (const wd of words) {
      if ((line + " " + wd).trim().length > 14) {
        lines.push(line.trim());
        line = wd;
      } else line += " " + wd;
    }
    lines.push(line.trim());
    lines.forEach((l, i) => ctx.fillText(l, 128, 128 - ((lines.length - 1) * 36) / 2 + i * 36 + 10));
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [texture, placeholder]);
  useEffect(() => () => placeholderTex?.dispose(), [placeholderTex]);
  const m = getMaterials();
  const frameMat = useMemo(() => new THREE.MeshStandardMaterial({ color: frameColor, roughness: 0.55 }), [frameColor]);
  const b = 0.05;
  const ref = useRef<THREE.Group>(null);
  useWallCull(ref, 0.06);
  return (
    <group
      ref={ref}
      position={position}
      rotation={[0, rotationY, 0]}
      onClick={(e) => {
        if (!onClick || e.delta > 6) return;
        e.stopPropagation();
        onClick();
      }}
      onPointerOver={() => onClick && (document.body.style.cursor = "pointer")}
      onPointerOut={() => (document.body.style.cursor = "")}
    >
      <RoundedBox args={[w + b * 2 + 0.08, h + b * 2 + 0.08, 0.05]} radius={0.015} material={frameMat} castShadow />
      <mesh position={[0, 0, 0.027]}>
        <planeGeometry args={[w + 0.08, h + 0.08]} />
        <meshStandardMaterial color={matColor} roughness={0.9} />
      </mesh>
      <mesh position={[0, 0, 0.03]}>
        <planeGeometry args={[w, h]} />
        {texture ? (
          <meshStandardMaterial key={texture.uuid} map={texture} roughness={0.7} />
        ) : placeholderTex ? (
          <meshStandardMaterial key={placeholderTex.uuid} map={placeholderTex} roughness={0.9} />
        ) : (
          <primitive key="cream" object={m.cream} attach="material" />
        )}
      </mesh>
    </group>
  );
}

export function Table({ position, rotationY = 0, size = [1.4, 0.75, 0.8] as V3, color }: { position: V3; rotationY?: number; size?: V3; color?: string }) {
  const m = getMaterials();
  const mat = useMemo(() => (color ? new THREE.MeshStandardMaterial({ color, roughness: 0.7 }) : m.wood), [color, m.wood]);
  const [w, h, d] = size;
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <RoundedBox args={[w, 0.06, d]} radius={0.02} position={[0, h, 0]} material={mat} castShadow receiveShadow />
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} material={m.woodDark} position={[sx * (w / 2 - 0.08), h / 2, sz * (d / 2 - 0.08)]} castShadow>
            <cylinderGeometry args={[0.03, 0.025, h, 8]} />
          </mesh>
        )),
      )}
    </group>
  );
}

export function Chair({ position, rotationY = 0, cushion = "#f4b6c2" }: { position: V3; rotationY?: number; cushion?: string }) {
  const m = getMaterials();
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <RoundedBox args={[0.48, 0.05, 0.46]} radius={0.015} position={[0, 0.39, 0]} material={m.wood} castShadow />
      <RoundedBox args={[0.42, 0.05, 0.4]} radius={0.02} position={[0, 0.425, 0.01]} castShadow>
        <meshStandardMaterial color={cushion} roughness={0.9} />
      </RoundedBox>
      <RoundedBox args={[0.48, 0.5, 0.04]} radius={0.015} position={[0, 0.72, -0.22]} material={m.wood} castShadow />
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} material={m.woodDark} position={[sx * 0.2, 0.19, sz * 0.19]}>
            <cylinderGeometry args={[0.02, 0.018, 0.38, 6]} />
          </mesh>
        )),
      )}
    </group>
  );
}

export function Armchair({ position, rotationY = 0, color = "#c3b3dc" }: { position: V3; rotationY?: number; color?: string }) {
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: 0.95 }), [color]);
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <RoundedBox args={[0.95, 0.4, 0.85]} radius={0.12} position={[0, 0.3, 0]} material={mat} castShadow receiveShadow />
      <RoundedBox args={[0.95, 0.65, 0.22]} radius={0.1} position={[0, 0.7, -0.32]} material={mat} castShadow />
      {[-1, 1].map((s) => (
        <RoundedBox key={s} args={[0.2, 0.32, 0.8]} radius={0.08} position={[s * 0.42, 0.6, 0]} material={mat} castShadow />
      ))}
      <RoundedBox args={[0.35, 0.3, 0.12]} radius={0.06} position={[0.15, 0.62, -0.15]} rotation={[0.2, 0.3, 0]} castShadow>
        <meshStandardMaterial color="#fbf7f0" roughness={0.95} />
      </RoundedBox>
    </group>
  );
}

/** Lamp with a real warm point light (the room's main light at night). */
export function FloorLamp({ position, shade = "#f7efe2", intensity = 4 }: { position: V3; shade?: string; intensity?: number }) {
  const m = getMaterials();
  const light = useRef<THREE.PointLight>(null);
  useFrame(() => {
    if (light.current) light.current.intensity = intensity * (0.45 + world.nightAmount * 0.9);
  });
  return (
    <group position={position}>
      <mesh material={m.iron} position={[0, 0.03, 0]}>
        <cylinderGeometry args={[0.18, 0.2, 0.05, 16]} />
      </mesh>
      <mesh material={m.iron} position={[0, 0.8, 0]}>
        <cylinderGeometry args={[0.018, 0.018, 1.55, 8]} />
      </mesh>
      <mesh position={[0, 1.6, 0]} castShadow>
        <cylinderGeometry args={[0.16, 0.26, 0.32, 20, 1, true]} />
        <meshStandardMaterial color={shade} emissive={new THREE.Color("#ffd9a0")} emissiveIntensity={0.6} side={THREE.DoubleSide} roughness={0.9} />
      </mesh>
      <pointLight ref={light} position={[0, 1.5, 0]} color="#ffd6a3" distance={8} decay={1.6} />
    </group>
  );
}

/** Soft interior light rig: warm fill + a gentle "sun through the window" with shadows. */
export function InteriorLights({ sunFrom = [3, 5, 2] as V3 }: { sunFrom?: V3 }) {
  const sun = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  useFrame(() => {
    const day = 1 - world.nightAmount;
    if (sun.current) {
      sun.current.intensity = 1.6 * day * (1 - world.rain * 0.5);
      // the target isn't in the scene graph, so place it in world space by hand
      sun.current.target.position.set(O.x, 0, O.z);
      sun.current.target.updateMatrixWorld();
    }
    if (hemi.current) hemi.current.intensity = 0.55 + day * 0.45;
  });
  return (
    <>
      <hemisphereLight ref={hemi} args={["#fff3e6", "#a07c5e", 0.9]} />
      <ambientLight intensity={0.25} color="#ffe9d6" />
      <directionalLight
        ref={sun}
        position={sunFrom}
        color="#ffe8c8"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-6}
        shadow-camera-right={6}
        shadow-camera-top={6}
        shadow-camera-bottom={-6}
        shadow-bias={-0.0005}
        shadow-normalBias={0.02}
      />
    </>
  );
}

/** The inside of the front door, with the "step outside" interaction. */
export function ExitDoor({ z, color, location }: { z: number; color: string; location: Location }) {
  const m = getMaterials();
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: 0.65 }), [color]);
  useInteractable({ id: `exit-${location}`, label: "step outside", x: O.x, z: O.z + z - 0.6, radius: 1.5, location, action: exitHouse });
  const ref = useRef<THREE.Group>(null);
  useWallCull(ref, 0.08);
  return (
    <group
      ref={ref}
      position={[0, 0, z - 0.03]}
      rotation={[0, Math.PI, 0]}
      onClick={(e) => {
        if (e.delta > 6) return;
        e.stopPropagation();
        triggerById(`exit-${location}`, 2.5);
      }}
      onPointerOver={() => (document.body.style.cursor = "pointer")}
      onPointerOut={() => (document.body.style.cursor = "")}
    >
      <RoundedBox args={[1.05, 2.05, 0.06]} radius={0.02} position={[0, 1.025, 0]} material={mat} />
      <mesh material={m.iron} position={[-0.38, 1.0, 0.05]}>
        <sphereGeometry args={[0.04, 10, 8]} />
      </mesh>
      <mesh material={m.woodDark} position={[0, 2.12, 0]}>
        <boxGeometry args={[1.3, 0.12, 0.1]} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} material={m.woodDark} position={[s * 0.6, 1.05, 0]}>
          <boxGeometry args={[0.1, 2.15, 0.1]} />
        </mesh>
      ))}
      {/* doormat */}
      <mesh position={[0, 0.01, 0.55]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[1.1, 0.6]} />
        <meshStandardMaterial color="#c9a27a" roughness={1} />
      </mesh>
    </group>
  );
}

/** Fairy-light garland along a wall; glows softly, more at night. */
export function FairyLights({ from, to, count = 16, sag = 0.18 }: { from: V3; to: V3; count?: number; sag?: number }) {
  const mats = useMemo(() => ["#ffd27f", "#f7a8c0", "#c3b3dc", "#a8e0ff"].map((c) => new THREE.MeshStandardMaterial({ color: c, emissive: new THREE.Color(c), emissiveIntensity: 1 })), []);
  useEffect(() => () => mats.forEach((m) => m.dispose()), [mats]);
  useFrame((st) => {
    const t = st.clock.elapsedTime;
    mats.forEach((m, i) => (m.emissiveIntensity = 0.8 + world.nightAmount * 1.4 + Math.sin(t * 1.5 + i * 1.3) * 0.3));
  });
  const points = useMemo(() => {
    const out: V3[] = [];
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      out.push([from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t - Math.sin(t * Math.PI) * sag, from[2] + (to[2] - from[2]) * t]);
    }
    return out;
  }, [from, to, count, sag]);
  const curve = useMemo(() => new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), [points]);
  return (
    <group>
      <mesh>
        <tubeGeometry args={[curve, 32, 0.006, 4, false]} />
        <meshStandardMaterial color="#5a4a40" />
      </mesh>
      {points.map((p, i) => (
        <mesh key={i} position={p} material={mats[i % mats.length]}>
          <sphereGeometry args={[0.035, 8, 6]} />
        </mesh>
      ))}
    </group>
  );
}
