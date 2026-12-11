"use client";
/** Mounts the current house interior (each one lazy-loaded on first visit). */
import { lazy, Suspense, useLayoutEffect, type ReactNode } from "react";
import { world } from "@/world/runtime";
import type { Collider } from "@/world/collision";
import type { HouseId } from "@/world/layout";
import { O, InteriorLights } from "./RoomKit";

const ArtStudio = lazy(() => import("./ArtStudio"));
const JournalHouse = lazy(() => import("./JournalHouse"));
const MemoryHouse = lazy(() => import("./MemoryHouse"));
const MusicHouse = lazy(() => import("./MusicHouse"));

/**
 * Common wrapper: places the room at the interior origin and installs its
 * collision (room bounds + furniture boxes given in room-local coordinates).
 */
export function InteriorShell({
  width,
  depth,
  colliders,
  sunFrom,
  children,
}: {
  width: number;
  depth: number;
  colliders: Collider[];
  sunFrom?: [number, number, number];
  children: ReactNode;
}) {
  useLayoutEffect(() => {
    const offset = (c: Collider): Collider => {
      switch (c.kind) {
        case "circle":
        case "box":
        case "ellipse":
          return { ...c, x: c.x + O.x, z: c.z + O.z };
        case "capsule":
          return { ...c, ax: c.ax + O.x, az: c.az + O.z, bx: c.bx + O.x, bz: c.bz + O.z };
      }
    };
    world.collision = {
      colliders: colliders.map(offset),
      rect: { minX: O.x - width / 2 + 0.15, maxX: O.x + width / 2 - 0.15, minZ: O.z - depth / 2 + 0.15, maxZ: O.z + depth / 2 - 0.15 },
    };
    world.groundAt = () => 0;
  }, [colliders, width, depth]);
  return (
    <group position={[O.x, 0, O.z]}>
      <InteriorLights sunFrom={sunFrom} />
      {children}
    </group>
  );
}

export function InteriorScene({ id }: { id: HouseId }) {
  return (
    <Suspense fallback={null}>
      {id === "art" && <ArtStudio />}
      {id === "journal" && <JournalHouse />}
      {id === "memory" && <MemoryHouse />}
      {id === "music" && <MusicHouse />}
    </Suspense>
  );
}
