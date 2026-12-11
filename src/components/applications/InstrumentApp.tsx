"use client";
/**
 * Play the guitar or ukulele: tap a string to pluck it, drag across the
 * strings to strum, pick a chord. Notes are synthesised (plucked-string
 * synthesis), so there are no samples or recordings involved.
 */
import { useEffect, useRef, useState } from "react";
import { AppWindow } from "./AppWindow";
import { useGameStore } from "@/store/gameStore";
import { pluckString, duckBackgroundMusic, startAudio } from "@/lib/audio";
import { useMusic } from "@/lib/musicPlayer";

type Kind = "guitar" | "ukulele";

/** Open-string frequencies, lowest string first (as fretted). */
const TUNING: Record<Kind, Array<{ name: string; hz: number }>> = {
  guitar: [
    { name: "E", hz: 82.41 },
    { name: "A", hz: 110 },
    { name: "D", hz: 146.83 },
    { name: "G", hz: 196 },
    { name: "B", hz: 246.94 },
    { name: "e", hz: 329.63 },
  ],
  ukulele: [
    { name: "G", hz: 392 },
    { name: "C", hz: 261.63 },
    { name: "E", hz: 329.63 },
    { name: "A", hz: 440 },
  ],
};

/** Fret per string (same order as TUNING); -1 = not played. */
const CHORDS: Record<Kind, Record<string, number[]>> = {
  guitar: {
    Open: [0, 0, 0, 0, 0, 0],
    C: [-1, 3, 2, 0, 1, 0],
    G: [3, 2, 0, 0, 0, 3],
    Am: [-1, 0, 2, 2, 1, 0],
    F: [1, 3, 3, 2, 1, 1],
    D: [-1, -1, 0, 2, 3, 2],
    Em: [0, 2, 2, 0, 0, 0],
  },
  ukulele: {
    Open: [0, 0, 0, 0],
    C: [0, 0, 0, 3],
    G: [0, 2, 3, 2],
    Am: [2, 0, 0, 0],
    F: [2, 0, 1, 0],
    D: [2, 2, 2, 0],
    Em: [0, 4, 3, 2],
  },
};
const CHORD_KEYS = ["q", "w", "e", "r", "t", "y", "u"];

export default function InstrumentApp() {
  const payload = useGameStore((s) => s.appPayload);
  const [kind, setKind] = useState<Kind>(payload === "ukulele" ? "ukulele" : "guitar");
  const [chord, setChord] = useState("Open");
  const [ring, setRing] = useState<number[]>(() => new Array(6).fill(0));
  const board = useRef<HTMLDivElement>(null);
  const lastY = useRef<number | null>(null);
  const strings = TUNING[kind];
  const frets = CHORDS[kind][chord];

  // let the instrument be heard over the background music
  useEffect(() => {
    startAudio();
    duckBackgroundMusic(true);
    return () => duckBackgroundMusic(useMusic.getState().playing);
  }, []);

  const pluck = (i: number, velocity = 1) => {
    const f = frets[i];
    if (f < 0) return;
    const hz = strings[i].hz * Math.pow(2, f / 12);
    pluckString(hz, kind === "ukulele" ? { volume: 0.85 * velocity, brightness: 0.22, seconds: 1.6 } : { volume: velocity, brightness: 0.12, seconds: 3 });
    setRing((r) => {
      const n = r.slice();
      n[i] = (n[i] ?? 0) + 1;
      return n;
    });
  };

  const strum = (down = true) => {
    const order = strings.map((_, i) => i);
    if (!down) order.reverse();
    order.forEach((i, k) => window.setTimeout(() => pluck(i, 0.85), k * 28));
  };

  // strings are drawn highest-pitched at the top, like reading tab
  const rows = strings.map((s, i) => ({ ...s, i })).reverse();
  const rowIndexAt = (clientY: number) => {
    const r = board.current!.getBoundingClientRect();
    return ((clientY - r.top) / r.height) * rows.length - 0.5;
  };

  const onDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const y = rowIndexAt(e.clientY);
    const nearest = Math.round(y);
    if (nearest >= 0 && nearest < rows.length && Math.abs(y - nearest) < 0.42) pluck(rows[nearest].i);
    lastY.current = y;
  };
  const onMove = (e: React.PointerEvent) => {
    if (lastY.current === null) return;
    const y = rowIndexAt(e.clientY);
    const a = Math.min(lastY.current, y);
    const b = Math.max(lastY.current, y);
    // pluck every string the pointer crossed since the last event
    for (let k = Math.ceil(a); k <= Math.floor(b); k++) {
      if (k >= 0 && k < rows.length && k !== Math.round(lastY.current)) pluck(rows[k].i, 0.9);
    }
    lastY.current = y;
  };
  const onUp = () => (lastY.current = null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey) return;
      const n = Number(e.key);
      if (n >= 1 && n <= strings.length) pluck(strings.length - n); // 1 = highest string
      else if (e.code === "Space") {
        e.preventDefault();
        strum(!e.shiftKey);
      } else {
        const ci = CHORD_KEYS.indexOf(e.key.toLowerCase());
        const names = Object.keys(CHORDS[kind]);
        if (ci >= 0 && ci < names.length) setChord(names[ci]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <AppWindow title={kind === "guitar" ? "Acoustic Guitar" : "Ukulele"} subtitle="strum something, just for you" icon={kind === "guitar" ? "🎸" : "🪕"} width="sm:max-w-3xl">
      <div className="flex flex-col gap-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <button className="chip" aria-pressed={kind === "guitar"} onClick={() => (setKind("guitar"), setChord("Open"))}>
            🎸 Guitar
          </button>
          <button className="chip" aria-pressed={kind === "ukulele"} onClick={() => (setKind("ukulele"), setChord("Open"))}>
            🪕 Ukulele
          </button>
          <span className="mx-1 h-5 w-px bg-brown/20" />
          {Object.keys(CHORDS[kind]).map((c, i) => (
            <button key={c} className="chip min-w-11" aria-pressed={chord === c} onClick={() => setChord(c)} title={`Key ${CHORD_KEYS[i].toUpperCase()}`}>
              {c}
            </button>
          ))}
        </div>

        <div
          ref={board}
          className="relative touch-none select-none overflow-hidden rounded-3xl"
          style={{
            height: kind === "guitar" ? 300 : 220,
            background: "linear-gradient(90deg, #6b4a36 0%, #8a5f43 40%, #9a6c4c 100%)",
            boxShadow: "inset 0 2px 12px rgba(0,0,0,0.35), 0 14px 30px -14px rgba(74,58,50,0.6)",
          }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        >
          {/* frets + sound hole */}
          {[18, 34, 48, 60].map((x) => (
            <div key={x} className="absolute inset-y-0 w-1 bg-[#d8c9a8]/70" style={{ left: `${x}%` }} />
          ))}
          {[26, 41, 54].map((x) => (
            <div key={x} className="absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full bg-[#f3e9d6]/80" style={{ left: `${x}%` }} />
          ))}
          <div className="absolute right-[-6%] top-1/2 aspect-square h-[92%] -translate-y-1/2 rounded-full bg-[#2c1e16] shadow-[0_0_0_10px_#d9a066,0_0_0_14px_#6b4a36]" />
          {rows.map((s, row) => {
            const thickness = kind === "guitar" ? 1.5 + (s.i === 0 ? 2.5 : (5 - s.i) * 0.45) : 2;
            const muted = frets[s.i] < 0;
            return (
              <div key={`${kind}-${s.i}`} className="absolute inset-x-0" style={{ top: `${((row + 0.5) / rows.length) * 100}%` }}>
                <div
                  key={ring[s.i]}
                  className={ring[s.i] ? "string-ring" : ""}
                  style={{
                    height: thickness,
                    marginTop: -thickness / 2,
                    background: muted ? "rgba(230,220,200,0.35)" : "linear-gradient(180deg,#fff7e6,#c9b48c)",
                    boxShadow: "0 2px 2px rgba(0,0,0,0.35)",
                  }}
                />
                <span className="absolute left-3 -translate-y-1/2 rounded-full bg-paper/90 px-2 text-xs font-bold text-ink/80">
                  {s.name}
                  {frets[s.i] > 0 ? <sup className="ml-0.5 text-[9px] text-pink-deep">{frets[s.i]}</sup> : muted ? <sup className="ml-0.5 text-[9px] text-ink/40">×</sup> : null}
                </span>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-soft btn-primary" onClick={() => strum(true)}>
            Strum ↓
          </button>
          <button className="btn-soft" onClick={() => strum(false)}>
            Strum ↑
          </button>
          <p className="ml-auto text-xs leading-relaxed text-ink/55">
            Tap a string, or drag across them to strum.
            <span className="max-sm:hidden">
              {" "}
              Keys: <span className="key-cap">1</span>–<span className="key-cap">{strings.length}</span> strings · <span className="key-cap">Space</span> strum · <span className="key-cap">Q</span>–<span className="key-cap">U</span> chords
            </span>
          </p>
        </div>
      </div>
    </AppWindow>
  );
}
