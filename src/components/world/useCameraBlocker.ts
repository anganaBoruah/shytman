"use client";
import { useEffect, type RefObject } from "react";
import type * as THREE from "three";
import { world } from "@/world/runtime";

/** Register an object the follow camera must not pass through. */
export function useCameraBlocker(ref: RefObject<THREE.Object3D | null>) {
  useEffect(() => {
    const obj = ref.current;
    if (!obj) return;
    world.cameraBlockers.push(obj);
    return () => {
      const i = world.cameraBlockers.indexOf(obj);
      if (i >= 0) world.cameraBlockers.splice(i, 1);
    };
  }, [ref]);
}
