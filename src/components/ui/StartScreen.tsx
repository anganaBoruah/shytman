"use client";
/**
 * Opening screen over a slowly orbiting view of the village. "Enter the World"
 * glides the camera down behind the character (no audio before this click).
 */
import { useMemo, useState, type CSSProperties } from "react";
import gsap from "gsap";
import { useGameStore } from "@/store/gameStore";
import { camera, setCameraBehindPlayer } from "@/world/runtime";
import { mulberry32 } from "@/lib/math";
import { startAudio } from "@/lib/audio";
import { BIRTHDAY } from "@/config/birthday";
import { ArrowIcon } from "./icons";

export const enterWorldHooks: { onEnter: Array<() => void> } = { onEnter: [] };

export function StartScreen() {
  const phase = useGameStore((s) => s.phase);
  const setPhase = useGameStore((s) => s.setPhase);
  const [leaving, setLeaving] = useState(false);

  const petals = useMemo(() => {
    const rand = mulberry32(4);
    return Array.from({ length: 22 }, (_, i) => ({
      left: `${rand() * 100}%`,
      delay: `${-rand() * 14}s`,
      duration: `${9 + rand() * 9}s`,
      drift: `${(rand() - 0.3) * 160}px`,
      spin: `${(rand() < 0.5 ? -1 : 1) * (300 + rand() * 500)}deg`,
      scale: 0.6 + rand() * 0.8,
      key: i,
    }));
  }, []);

  if (phase === "playing") return null;

  const enter = () => {
    if (leaving) return;
    setLeaving(true);
    startAudio(); // first user gesture: audio may begin now
    setCameraBehindPlayer();
    setPhase("entering");
    enterWorldHooks.onEnter.forEach((fn) => fn());
    gsap.to(camera, {
      introBlend: 1,
      duration: 2.8,
      ease: "power2.inOut",
      onComplete: () => setPhase("playing"),
    });
  };

  return (
    <div
      className={`fixed inset-0 z-30 flex flex-col items-center justify-center overflow-hidden transition-opacity duration-[1400ms] ${
        leaving ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
      style={{ background: "radial-gradient(ellipse at center, rgba(251,242,244,0) 0%, rgba(251,242,244,0.12) 55%, rgba(246,214,224,0.5) 100%)" }}
    >
      <div className="pointer-events-none absolute inset-0">
        {petals.map((p) => (
          <span
            key={p.key}
            className="petal"
            style={
              {
                left: p.left,
                animationDelay: p.delay,
                animationDuration: p.duration,
                "--drift": p.drift,
                "--spin": p.spin,
                width: 14 * p.scale,
                height: 10 * p.scale,
              } as CSSProperties
            }
          />
        ))}
      </div>

      <div className="glass relative mx-6 flex max-w-xl flex-col items-center rounded-[2.25rem] px-8 pb-9 pt-8 text-center sm:px-14 sm:pb-11 sm:pt-10">
        <span className="fade-up eyebrow" style={{ animationDelay: "0.1s" }}>
          <span aria-hidden className="text-[0.8rem] leading-none">✿</span> made for {BIRTHDAY.name}
        </span>
        <h1 className="fade-up mt-5 font-display text-[2.9rem] leading-[0.95] text-ink sm:text-[4.4rem]" style={{ animationDelay: "0.25s" }}>
          A little world
          <br />
          for{" "}
          {/* padded so the gradient (clipped to the glyphs) reaches the y's tail */}
          <span className="font-hand -mb-3 inline-block bg-gradient-to-br from-[#f39ab0] to-[#c9718f] bg-clip-text pb-3 pr-1.5 text-transparent">you</span>
        </h1>
        <p className="fade-up mt-5 max-w-xs text-[0.95rem] leading-relaxed text-ink/60 sm:max-w-sm sm:text-base" style={{ animationDelay: "0.6s" }}>
          A little place to create, explore, and just be.
        </p>
        <button
          onClick={enter}
          className="fade-up btn-soft btn-primary group mt-8 flex items-center gap-2.5 py-3.5 pl-7 pr-6 text-base"
          style={{ animationDelay: "1s" }}
          autoFocus
        >
          Enter the world
          <ArrowIcon className="text-lg transition-transform duration-300 group-hover:translate-x-0.5" />
        </button>
        <p className="fade-up mt-4 text-[0.7rem] font-medium tracking-wide text-ink/40" style={{ animationDelay: "1.3s" }}>
          best with sound on
        </p>
      </div>
    </div>
  );
}
