"use client";
/** The single WebGL canvas: the village, plus the current interior when indoors. */
import { Suspense, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { PerformanceMonitor, AdaptiveDpr } from "@react-three/drei";
import * as THREE from "three";
import { useGameStore } from "@/store/gameStore";
import { useSettings } from "@/store/settingsStore";
import { world, player } from "@/world/runtime";
import { Village } from "./Village";
import { CameraController } from "./CameraController";
import { CharacterController } from "@/components/character/CharacterController";
import { windUniforms } from "./wind";
import { updateNightMaterials } from "./materials";
import { Sparkles } from "./Sparkles";
import { AudioDirector } from "./AudioDirector";
import { CompanionFrog } from "@/components/frogs/Frogs";
import { InteriorScene } from "@/components/interiors/InteriorScene";
import { WorldDirector } from "./WorldDirector";

const INTERIOR_CAMERA = { minDistance: 2, maxDistance: 5.6, defaultDistance: 4.4 };

/** Ticks shared, world-wide animated values once per frame. */
function WorldClock() {
  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    windUniforms.uTime.value = t;
    windUniforms.uWind.value = 1 + world.rain * 0.8;
    windUniforms.uPlayer.value.copy(player.position);
    updateNightMaterials(world.nightAmount, t);
    void dt;
  });
  return null;
}

export function WorldCanvas() {
  const quality = useSettings((s) => s.quality);
  const location = useGameStore((s) => s.location);
  const isCoarse = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
  const maxDpr = quality === "low" ? 1 : quality === "high" ? 2 : isCoarse ? 1.5 : 1.75;
  const [dpr, setDpr] = useState(maxDpr);

  return (
    <Canvas
      shadows={quality === "low" ? false : "percentage"}
      dpr={[1, Math.min(dpr, maxDpr)]}
      camera={{ fov: 50, near: 0.1, far: 900, position: [0, 12, 27] }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.outputColorSpace = THREE.SRGBColorSpace;
      }}
      className="!fixed inset-0"
    >
      <PerformanceMonitor onDecline={() => setDpr(1)} onIncline={() => setDpr(maxDpr)} />
      <AdaptiveDpr pixelated={false} />
      <WorldClock />
      <WorldDirector />
      {/* the village stays mounted (hidden) while indoors so stepping out is instant */}
      <Suspense fallback={null}>
        <Village />
      </Suspense>
      {location !== "village" && <InteriorScene id={location} />}
      <CharacterController />
      <CompanionFrog location={location} />
      <Sparkles />
      <AudioDirector />
      <CameraController limits={location === "village" ? undefined : INTERIOR_CAMERA} />
    </Canvas>
  );
}
