"use client";
/**
 * Escape closes the innermost open layer only (a confirm dialog above a
 * lightbox above an app). Each layer registers while it is mounted.
 */
import { useEffect, useRef } from "react";

const stack: Array<{ current: () => void }> = [];
let installed = false;

function install() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !stack.length) return;
    e.preventDefault();
    e.stopPropagation();
    stack[stack.length - 1].current();
  });
}

export function useEscape(handler: () => void, enabled = true) {
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });
  useEffect(() => {
    if (!enabled) return;
    install();
    const entry = { current: () => ref.current() };
    stack.push(entry);
    return () => {
      const i = stack.indexOf(entry);
      if (i >= 0) stack.splice(i, 1);
    };
  }, [enabled]);
}
