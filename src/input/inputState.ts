/**
 * Unified input, written by keyboard / pointer / virtual joystick and read
 * each frame by the player and camera. Mutable on purpose (no re-renders).
 */
export const input = {
  keys: new Set<string>(),
  /** Virtual joystick vector, x right, y forward, magnitude ≤ 1. */
  joyX: 0,
  joyY: 0,
  runToggle: false,
  /** Accumulated camera look deltas in pixels, consumed by the camera each frame. */
  lookDX: 0,
  lookDY: 0,
  /** Accumulated zoom (positive = further away). */
  zoom: 0,
};

const has = (...codes: string[]) => codes.some((c) => input.keys.has(c));

/** Current movement intent: x = right, y = forward, magnitude ≤ 1, plus run flag. */
export function readMove() {
  let x = 0;
  let y = 0;
  if (has("KeyW", "ArrowUp")) y += 1;
  if (has("KeyS", "ArrowDown")) y -= 1;
  if (has("KeyD", "ArrowRight")) x += 1;
  if (has("KeyA", "ArrowLeft")) x -= 1;
  let run = has("ShiftLeft", "ShiftRight");
  if (x === 0 && y === 0) {
    x = input.joyX;
    y = input.joyY;
    // Pushing the stick all the way out breaks into a gentle run.
    run = Math.hypot(x, y) > 0.92;
  } else {
    const len = Math.hypot(x, y);
    x /= len;
    y /= len;
  }
  return { x, y, run: run || input.runToggle };
}

export function clearInput() {
  input.keys.clear();
  input.joyX = 0;
  input.joyY = 0;
  input.lookDX = 0;
  input.lookDY = 0;
  input.zoom = 0;
}
