/**
 * Moving between the village and house interiors, with a soft fade.
 * Leaving a house puts the player back on its doorstep, facing outward.
 */
import { useGameStore } from "@/store/gameStore";
import { HOUSE_BY_ID, type HouseId } from "./layout";
import { player, camera, world } from "./runtime";
import { releaseAnchor } from "@/components/character/CharacterController";
import { playDoor } from "@/lib/audio";
import { clearInput } from "@/input/inputState";
import { walkHeightAt } from "./terrain";

/** Interiors live far from the village so nothing outside can be heard or seen. */
export const INTERIOR_ORIGIN = { x: 1000, z: 0 };

const FADE_MS = 450;

function fadeThen(fn: () => void) {
  const store = useGameStore.getState();
  if (store.transitioning) return;
  store.setTransitioning(true);
  clearInput();
  playDoor();
  window.setTimeout(() => {
    fn();
    // give the new scene a moment to mount before fading back in
    window.setTimeout(() => useGameStore.getState().setTransitioning(false), 350);
  }, FADE_MS);
}

export function enterHouse(id: HouseId) {
  const house = HOUSE_BY_ID[id];
  fadeThen(() => {
    releaseAnchor();
    // Remember the doorstep, facing away from the door.
    const returnSpawn = { x: house.doorstep.x, z: house.doorstep.z, yaw: house.rotation };
    // Just inside the interior's door, facing into the room.
    player.position.set(INTERIOR_ORIGIN.x, 0, INTERIOR_ORIGIN.z + 2.2);
    // Until the room's own module has loaded, hold the player in a small safe
    // box (the village collision would push them back towards the village).
    world.collision = { colliders: [], rect: { minX: INTERIOR_ORIGIN.x - 2, maxX: INTERIOR_ORIGIN.x + 2, minZ: INTERIOR_ORIGIN.z, maxZ: INTERIOR_ORIGIN.z + 3 } };
    world.groundAt = () => 0;
    player.velocity.set(0, 0, 0);
    player.yaw = Math.PI;
    camera.yaw = 0;
    camera.pitch = 0.5;
    camera.distance = 4.4;
    useGameStore.getState().setLocation(id, returnSpawn);
  });
}

export function exitHouse() {
  const { returnSpawn, location } = useGameStore.getState();
  if (location === "village") return;
  fadeThen(() => {
    releaseAnchor();
    useGameStore.getState().closeApp();
    const spawn = returnSpawn ?? { x: 0, z: 9.5, yaw: Math.PI };
    player.position.set(spawn.x, walkHeightAt(spawn.x, spawn.z), spawn.z);
    player.velocity.set(0, 0, 0);
    player.yaw = spawn.yaw;
    camera.yaw = spawn.yaw + Math.PI;
    camera.pitch = 0.36;
    camera.distance = 6.2;
    useGameStore.getState().setLocation("village", null);
  });
}
