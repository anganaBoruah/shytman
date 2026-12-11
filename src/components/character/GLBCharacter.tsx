"use client";
/**
 * Loader for a future Blender-made character. Plays clips named in
 * CHARACTER_CONFIG.clips and cross-fades between them from the same driver the
 * procedural character uses. Not active until `CHARACTER_CONFIG.glbUrl` is set.
 */
import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useAnimations, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { CHARACTER_CONFIG } from "@/config/character";
import { WALK_SPEED, RUN_SPEED } from "./poses";
import type { CharacterDriver } from "./CharacterModel";

export function GLBCharacter({ url, driver }: { url: string; driver: CharacterDriver }) {
  const group = useRef<THREE.Group>(null);
  const { scene, animations } = useGLTF(url);
  const { actions } = useAnimations(animations, group);
  const current = useRef<string | null>(null);

  useEffect(() => {
    scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
  }, [scene]);

  useFrame(() => {
    const c = CHARACTER_CONFIG.clips;
    let clip: string;
    if (driver.state === "locomotion") {
      clip = driver.speed < 0.15 ? c.idle : driver.speed < (WALK_SPEED + RUN_SPEED) / 2 ? c.walk : c.run;
    } else {
      clip = c[driver.state];
    }
    if (clip !== current.current && actions[clip]) {
      const next = actions[clip]!;
      const prev = current.current ? actions[current.current] : null;
      next.reset().fadeIn(0.25).play();
      prev?.fadeOut(0.25);
      current.current = clip;
    }
    // Match walk/run playback speed to movement so feet don't slide.
    if (current.current === c.walk && actions[c.walk]) actions[c.walk]!.timeScale = driver.speed / WALK_SPEED;
    if (current.current === c.run && actions[c.run]) actions[c.run]!.timeScale = driver.speed / RUN_SPEED;
  });

  return (
    <group ref={group} scale={CHARACTER_CONFIG.scale}>
      <primitive object={scene} />
    </group>
  );
}
