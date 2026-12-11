"use client";
import { useEffect, useMemo } from "react";

/**
 * One blob: URL per Blob, shared by every component showing it and revoked a
 * moment after the last one lets go. The delay matters: React (in
 * development) mounts effects twice, and an eager revoke would break images
 * that are still on screen.
 */
const entries = new WeakMap<Blob, { url: string; refs: number; timer: number | null }>();

function entryFor(blob: Blob) {
  let e = entries.get(blob);
  if (!e) {
    e = { url: URL.createObjectURL(blob), refs: 0, timer: null };
    entries.set(blob, e);
    scheduleRelease(blob, e);
  }
  return e;
}

function scheduleRelease(blob: Blob, e: { url: string; refs: number; timer: number | null }) {
  if (e.timer !== null) window.clearTimeout(e.timer);
  e.timer = window.setTimeout(() => {
    if (e.refs > 0) return;
    URL.revokeObjectURL(e.url);
    entries.delete(blob);
  }, 4000);
}

export function useObjectUrl(blob: Blob | null | undefined): string | null {
  const url = useMemo(() => (blob ? entryFor(blob).url : null), [blob]);
  useEffect(() => {
    if (!blob) return;
    const e = entryFor(blob);
    e.refs++;
    if (e.timer !== null) {
      window.clearTimeout(e.timer);
      e.timer = null;
    }
    return () => {
      e.refs--;
      if (e.refs <= 0) scheduleRelease(blob, e);
    };
  }, [blob]);
  return url;
}
