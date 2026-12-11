/** Sitting down to paint, write or play: anchor the player in a pose and open an app. */
import { anchorPlayer, releaseAnchor } from "@/components/character/CharacterController";
import { useGameStore, type AppId } from "@/store/gameStore";
import { player, type CharacterState } from "./runtime";
import { INTERIOR_ORIGIN } from "./transitions";
import { playChime } from "@/lib/audio";

const ACTIVITY_STATES: CharacterState[] = ["paint", "write", "guitar", "sit"];

/** Coordinates are interior-local (relative to INTERIOR_ORIGIN). */
export function startActivity(state: CharacterState, spot: { x: number; z: number; yaw: number }, app: AppId | null, payload: string | null = null) {
  anchorPlayer(state, INTERIOR_ORIGIN.x + spot.x, INTERIOR_ORIGIN.z + spot.z, spot.yaw);
  if (app) {
    playChime("open");
    useGameStore.getState().openAppWith(app, payload);
  }
}

/** When an app closes, stand back up from the activity pose (keeps bench-sitting as is). */
export function installActivityRelease() {
  return useGameStore.subscribe((s, prev) => {
    if (prev.openApp && !s.openApp && player.anchored && ACTIVITY_STATES.includes(player.state) && player.state !== "sit") {
      releaseAnchor();
    }
  });
}
