"use client";
/** Reusable architectural pieces for the village houses. */
import { useMemo, type ReactNode } from "react";
import * as THREE from "three";
import { RoundedBox } from "@react-three/drei";
import { getMaterials } from "../materials";
import { shingleTexture } from "../textures";

type V3 = [number, number, number];

/** Gable roof whose ridge runs front-to-back (local Z), with shingles and overhang. */
export function GableRoof({
  width,
  depth,
  wallHeight,
  pitch,
  color,
  overhang = 0.45,
  thickness = 0.16,
  wallMaterial,
}: {
  width: number;
  depth: number;
  wallHeight: number;
  pitch: number;
  color: string;
  overhang?: number;
  thickness?: number;
  wallMaterial: THREE.Material;
}) {
  const tex = useMemo(() => {
    const t = shingleTexture(color, [3, 3]).clone();
    t.needsUpdate = true;
    t.repeat.set(depth / 1.2, width / 1.6);
    t.rotation = Math.PI / 2;
    return t;
  }, [color, depth, width]);
  const roofMat = useMemo(() => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }), [tex]);
  const edgeMat = useMemo(() => new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.78), roughness: 0.8 }), [color]);
  const gable = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-width / 2, 0);
    s.lineTo(width / 2, 0);
    s.lineTo(0, pitch);
    s.closePath();
    return new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false });
  }, [width, pitch]);

  const half = width / 2;
  const angle = Math.atan2(pitch, half);
  const span = (half + overhang) / Math.cos(angle);
  const cx = (half + overhang) / 2;
  const cy = wallHeight + pitch - Math.tan(angle) * cx + thickness * 0.5;

  return (
    <group>
      {[1, -1].map((side) => (
        <group key={side} position={[side * cx, cy, 0]} rotation={[0, 0, -side * angle]}>
          <mesh material={roofMat} castShadow receiveShadow>
            <boxGeometry args={[span, thickness, depth + overhang * 2]} />
          </mesh>
          {/* fascia board along the eave */}
          <mesh material={edgeMat} position={[(side * span) / 2 - side * 0.02, -0.02, 0]} castShadow>
            <boxGeometry args={[0.06, thickness + 0.06, depth + overhang * 2 + 0.02]} />
          </mesh>
        </group>
      ))}
      {/* ridge cap */}
      <mesh material={edgeMat} position={[0, wallHeight + pitch + thickness * 0.9, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.11, 0.11, depth + overhang * 2 + 0.05, 10]} />
      </mesh>
      {/* gable walls */}
      <mesh geometry={gable} material={wallMaterial} position={[0, wallHeight, depth / 2 - 0.12]} castShadow receiveShadow />
      <mesh geometry={gable} material={wallMaterial} position={[0, wallHeight, -depth / 2]} castShadow receiveShadow />
    </group>
  );
}

/** A framed window with mullions, sill, optional shutters and flower box. */
export function Window({
  position,
  rotationY = 0,
  width = 1,
  height = 1.15,
  frameColor = "#fbf7f0",
  shutterColor,
  flowerBox,
  panes = [2, 2],
  arched = false,
}: {
  position: V3;
  rotationY?: number;
  width?: number;
  height?: number;
  frameColor?: string;
  shutterColor?: string;
  flowerBox?: string[];
  panes?: [number, number];
  arched?: boolean;
}) {
  const m = getMaterials();
  const frame = useMemo(() => new THREE.MeshStandardMaterial({ color: frameColor, roughness: 0.7 }), [frameColor]);
  const shutter = useMemo(() => (shutterColor ? new THREE.MeshStandardMaterial({ color: shutterColor, roughness: 0.75 }) : null), [shutterColor]);
  const f = 0.07;
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh material={m.windowGlass} position={[0, 0, 0.01]}>
        <planeGeometry args={[width, height]} />
      </mesh>
      {arched && (
        <mesh material={m.windowGlass} position={[0, height / 2, 0.01]}>
          <circleGeometry args={[width / 2, 20, 0, Math.PI]} />
        </mesh>
      )}
      {arched && (
        <mesh material={frame} position={[0, height / 2, 0.04]}>
          <torusGeometry args={[width / 2, f / 2, 6, 20, Math.PI]} />
        </mesh>
      )}
      {/* frame */}
      {!arched && (
        <mesh material={frame} position={[0, height / 2, 0.04]} castShadow>
          <boxGeometry args={[width + f * 2, f, 0.08]} />
        </mesh>
      )}
      <mesh material={frame} position={[0, -height / 2, 0.06]} castShadow>
        <boxGeometry args={[width + f * 3, f * 1.2, 0.16]} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} material={frame} position={[(s * (width + f)) / 2, 0, 0.04]} castShadow>
          <boxGeometry args={[f, height, 0.08]} />
        </mesh>
      ))}
      {/* mullions */}
      {Array.from({ length: panes[0] - 1 }, (_, i) => (
        <mesh key={`v${i}`} material={frame} position={[-width / 2 + ((i + 1) * width) / panes[0], 0, 0.03]}>
          <boxGeometry args={[0.035, height, 0.03]} />
        </mesh>
      ))}
      {Array.from({ length: panes[1] - 1 }, (_, i) => (
        <mesh key={`h${i}`} material={frame} position={[0, -height / 2 + ((i + 1) * height) / panes[1], 0.03]}>
          <boxGeometry args={[width, 0.035, 0.03]} />
        </mesh>
      ))}
      {shutter &&
        [-1, 1].map((s) => (
          <group key={s} position={[s * (width / 2 + f + width * 0.27), 0, 0.05]} rotation={[0, s * 0.15, 0]}>
            <RoundedBox args={[width * 0.5, height + 0.05, 0.05]} radius={0.015} material={shutter} castShadow />
            {[-0.25, 0, 0.25].map((y) => (
              <mesh key={y} position={[0, y * height, 0.03]} material={frame}>
                <boxGeometry args={[width * 0.38, 0.02, 0.01]} />
              </mesh>
            ))}
          </group>
        ))}
      {flowerBox && <FlowerBox position={[0, -height / 2 - 0.12, 0.17]} width={width + 0.1} colors={flowerBox} />}
    </group>
  );
}

export function FlowerBox({ position, width, colors }: { position: V3; width: number; colors: string[] }) {
  const m = getMaterials();
  const n = Math.max(3, Math.round(width / 0.17));
  return (
    <group position={position}>
      <RoundedBox args={[width, 0.18, 0.22]} radius={0.03} material={m.wood} castShadow />
      {Array.from({ length: n }, (_, i) => {
        const x = -width / 2 + 0.08 + (i / (n - 1)) * (width - 0.16);
        return (
          <group key={i} position={[x, 0.13 + (i % 2) * 0.04, (i % 3) * 0.03 - 0.03]}>
            <mesh>
              <sphereGeometry args={[0.075, 8, 6]} />
              <meshStandardMaterial color={i % 2 ? "#7da666" : "#8fb873"} roughness={0.9} />
            </mesh>
            <mesh position={[0, 0.06, 0.03]}>
              <sphereGeometry args={[0.05, 8, 6]} />
              <meshStandardMaterial color={colors[i % colors.length]} roughness={0.6} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

/** A front door with frame, knob, step and a small arched transom or round top. */
export function Door({
  position,
  rotationY = 0,
  color,
  width = 1.05,
  height = 2.05,
  rounded = false,
  onClick,
  children,
}: {
  position: V3;
  rotationY?: number;
  color: string;
  width?: number;
  height?: number;
  rounded?: boolean;
  onClick?: (e: { delta: number; stopPropagation: () => void }) => void;
  children?: ReactNode;
}) {
  const m = getMaterials();
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: 0.65 }), [color]);
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <group
        onClick={(e) => {
          if (!onClick) return;
          e.stopPropagation();
          onClick(e);
        }}
        onPointerOver={() => onClick && (document.body.style.cursor = "pointer")}
        onPointerOut={() => (document.body.style.cursor = "")}
      >
        <RoundedBox args={[width, height, 0.08]} radius={0.03} position={[0, height / 2, 0.04]} material={mat} castShadow />
        {rounded && (
          <mesh material={mat} position={[0, height, 0.04]}>
            <cylinderGeometry args={[width / 2, width / 2, 0.08, 20, 1, false, -Math.PI / 2, Math.PI]} />
          </mesh>
        )}
        {/* panels */}
        {[0.55, 1.35].map((y) => (
          <mesh key={y} position={[0, y, 0.09]}>
            <boxGeometry args={[width * 0.7, 0.55, 0.02]} />
            <meshStandardMaterial color={new THREE.Color(color).multiplyScalar(0.9)} roughness={0.7} />
          </mesh>
        ))}
        <mesh material={m.iron} position={[width * 0.36, 1.0, 0.12]}>
          <sphereGeometry args={[0.04, 10, 8]} />
        </mesh>
      </group>
      {/* frame */}
      <mesh material={m.woodDark} position={[0, height + (rounded ? width / 2 : 0) + 0.06, 0.05]} castShadow>
        <boxGeometry args={[width + 0.3, 0.12, 0.14]} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} material={m.woodDark} position={[(s * (width + 0.15)) / 2, (height + (rounded ? width / 2 : 0)) / 2, 0.05]} castShadow>
          <boxGeometry args={[0.13, height + (rounded ? width / 2 : 0), 0.14]} />
        </mesh>
      ))}
      {/* stone step */}
      <RoundedBox args={[width + 0.7, 0.16, 0.7]} radius={0.05} position={[0, 0.05, 0.42]} material={m.stone} receiveShadow castShadow />
      {children}
    </group>
  );
}

export function Chimney({ position, height = 1.6, color = "#b9a89a" }: { position: V3; height?: number; color?: string }) {
  return (
    <group position={position}>
      <RoundedBox args={[0.6, height, 0.6]} radius={0.04} position={[0, height / 2, 0]} castShadow>
        <meshStandardMaterial color={color} roughness={0.9} />
      </RoundedBox>
      <RoundedBox args={[0.72, 0.14, 0.72]} radius={0.03} position={[0, height, 0]} castShadow>
        <meshStandardMaterial color={new THREE.Color(color).multiplyScalar(0.85)} roughness={0.9} />
      </RoundedBox>
    </group>
  );
}

/** Little wall lantern beside a door; glows at night. */
export function WallLantern({ position }: { position: V3 }) {
  const m = getMaterials();
  return (
    <group position={position}>
      <mesh material={m.iron} position={[0, 0, -0.06]}>
        <boxGeometry args={[0.06, 0.06, 0.14]} />
      </mesh>
      <mesh material={m.lampGlass} position={[0, -0.06, 0.04]}>
        <cylinderGeometry args={[0.07, 0.06, 0.2, 6]} />
      </mesh>
      <mesh material={m.iron} position={[0, 0.07, 0.04]}>
        <coneGeometry args={[0.1, 0.08, 6]} />
      </mesh>
      <sprite material={m.glow} scale={1.3} position={[0, -0.06, 0.06]} />
    </group>
  );
}

/** Stone plinth the house sits on, hiding uneven ground. */
export function Foundation({ width, depth, round = false }: { width: number; depth: number; round?: boolean }) {
  const m = getMaterials();
  if (round) {
    return (
      <mesh material={m.stone} position={[0, -0.25, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[width / 2 + 0.2, width / 2 + 0.3, 0.75, 32]} />
      </mesh>
    );
  }
  return <RoundedBox args={[width + 0.35, 0.75, depth + 0.35]} radius={0.06} position={[0, -0.25, 0]} material={m.stone} receiveShadow castShadow />;
}
