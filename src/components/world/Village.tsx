"use client";
/** The outdoor village scene. Installs village collision + ground on mount. */
import { Garden } from "./Garden";
import { useLayoutEffect } from "react";
import { useGameStore } from "@/store/gameStore";
import { world } from "@/world/runtime";
import { buildVillageCollision } from "@/world/collision";
import { walkHeightAt } from "@/world/terrain";
import { Terrain } from "./Terrain";
import { Water } from "./Water";
import { Koi } from "./Koi";
import { Trees } from "./Trees";
import { Houses } from "./houses/Houses";
import { Benches, Lamps, Bridge, Rocks, Mushrooms } from "./Props";
import { Surprises } from "./Surprises";
import { BirthdayCake } from "./BirthdayCake";
import { CentralTree } from "./CentralTree";
import { WorldLighting } from "./WorldLighting";
import { Flowers } from "./Flowers";
import { EnvironmentEffects } from "./EnvironmentEffects";
import { Frogs } from "@/components/frogs/Frogs";

const villageCollision = buildVillageCollision();

/**
 * Stays mounted while you're indoors (hidden), so coming back outside is
 * instant and nothing has to be rebuilt.
 */
export function Village() {
  const location = useGameStore((s) => s.location);
  const inVillage = location === "village";
  useLayoutEffect(() => {
    if (!inVillage) return;
    world.collision = villageCollision;
    world.groundAt = walkHeightAt;
  }, [inVillage]);

  return (
    <group visible={inVillage}>
      <WorldLighting />
      <Terrain />
      <Water />
      <Koi />
      <Trees />
      <CentralTree />
      <Houses />
      <Bridge />
      <Benches />
      <Lamps />
      <Surprises />
      <BirthdayCake />
      <Rocks />
      <Mushrooms />
      <Garden />
      <Flowers />
      <EnvironmentEffects />
      <Frogs />
    </group>
  );
}
