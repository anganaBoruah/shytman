/**
 * Interactables register themselves here with a position, radius and action.
 * The player polls for the nearest one; E / the touch button / a click triggers it.
 */
import { useEffect, useLayoutEffect, useRef } from "react";
import { useGameStore, type Location } from "@/store/gameStore";
import { player } from "@/world/runtime";

export interface Interactable {
  id: string;
  /** Verb phrase for the prompt, e.g. "enter the Art Studio". */
  label: string;
  x: number;
  z: number;
  radius: number;
  location: Location;
  action: () => void;
  /** Hidden from the prompt (still clickable), e.g. secret spots that reveal on approach. */
  enabled?: () => boolean;
  /** For things that move (frogs): current position, overrides x/z. */
  getPos?: () => { x: number; z: number };
}

function posOf(item: Interactable) {
  return item.getPos ? item.getPos() : item;
}

const registry = new Map<string, Interactable>();

export function registerInteractable(item: Interactable) {
  registry.set(item.id, item);
  return () => {
    if (registry.get(item.id) === item) registry.delete(item.id);
  };
}

export function getInteractable(id: string) {
  return registry.get(id);
}

export function findNearest(x: number, z: number, location: Location): Interactable | null {
  let best: Interactable | null = null;
  let bestScore = Infinity;
  for (const item of registry.values()) {
    if (item.location !== location) continue;
    if (item.enabled && !item.enabled()) continue;
    const p = posOf(item);
    const d = Math.hypot(p.x - x, p.z - z);
    if (d > item.radius) continue;
    // Prefer things in front of the player a little.
    const ang = Math.atan2(p.x - x, p.z - z) - player.yaw;
    const facing = Math.cos(ang);
    const score = d - facing * 0.6;
    if (score < bestScore) {
      bestScore = score;
      best = item;
    }
  }
  return best;
}

/** Trigger whatever the player is currently near. */
export function triggerNearby() {
  const { nearby, openApp, transitioning } = useGameStore.getState();
  if (!nearby || openApp || transitioning) return;
  registry.get(nearby.id)?.action();
}

/** Trigger by id (mouse/touch click on the object itself), if close enough. */
export function triggerById(id: string, maxDistanceScale = 2.2) {
  const item = registry.get(id);
  const { openApp, transitioning, location, showToast } = useGameStore.getState();
  if (!item || openApp || transitioning || item.location !== location) return;
  const p = posOf(item);
  const d = Math.hypot(p.x - player.position.x, p.z - player.position.z);
  if (d <= item.radius * maxDistanceScale) item.action();
  else showToast("Come a little closer ✿", "whisper", 1800);
}

/** React hook: register an interactable for the component's lifetime. */
export function useInteractable(item: Interactable | null) {
  const ref = useRef(item);
  useLayoutEffect(() => {
    ref.current = item;
  });
  const id = item?.id;
  const x = item?.x;
  const z = item?.z;
  const label = item?.label;
  const location = item?.location;
  const radius = item?.radius;
  useEffect(() => {
    if (!id || x === undefined || z === undefined || !label || !location || radius === undefined) return;
    return registerInteractable({
      id,
      label,
      x,
      z,
      radius,
      location,
      action: () => ref.current?.action(),
      enabled: () => (ref.current?.enabled ? ref.current.enabled() : true),
      getPos: () => (ref.current?.getPos ? ref.current.getPos() : { x: ref.current?.x ?? x, z: ref.current?.z ?? z }),
    });
  }, [id, x, z, label, location, radius]);
}
