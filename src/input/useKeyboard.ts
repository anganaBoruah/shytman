"use client";
import { useEffect } from "react";
import { input, clearInput } from "./inputState";
import { triggerNearby } from "@/interaction/registry";
import { useGameStore } from "@/store/gameStore";

const GAME_KEYS = new Set([
  "KeyW", "KeyA", "KeyS", "KeyD",
  "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
  "ShiftLeft", "ShiftRight", "Space",
]);

function isTypingTarget(el: EventTarget | null) {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

/** Global keyboard handling for movement and interaction. */
export function useKeyboard() {
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const { openApp, phase } = useGameStore.getState();
      if (e.code === "Escape" && openApp) {
        // Apps handle their own close (unsaved-work guards); they listen for this too.
        return;
      }
      if (openApp || phase !== "playing") return;
      if (GAME_KEYS.has(e.code)) {
        input.keys.add(e.code);
        if (e.code.startsWith("Arrow") || e.code === "Space") e.preventDefault();
      }
      if ((e.code === "KeyE" || e.code === "Enter") && !e.repeat) triggerNearby();
    };
    const onUp = (e: KeyboardEvent) => input.keys.delete(e.code);
    const onBlur = () => clearInput();
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  // Opening an app releases held keys so the character doesn't keep walking.
  useEffect(
    () =>
      useGameStore.subscribe((s, prev) => {
        if (s.openApp !== prev.openApp && s.openApp) clearInput();
      }),
    [],
  );
}
