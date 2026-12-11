"use client";
/**
 * The birthday moment at the cake: make a wish, blow out the candle, petals
 * and confetti, then the message (edit it in src/config/birthday.ts).
 * Only ever opened by the player, never automatically.
 */
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { BIRTHDAY } from "@/config/birthday";
import { blowOutCandle, celebration } from "@/world/runtime";
import { closeCurrentApp } from "@/components/applications/AppWindow";
import { useEscape } from "./escapeStack";
import { playChime, pluckString, duckBackgroundMusic } from "@/lib/audio";
import { useMusic } from "@/lib/musicPlayer";
import { mulberry32 } from "@/lib/math";

/** A short, original celebratory flourish on the plucked strings. */
function playFlourish() {
  const notes = [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5, 1318.5];
  notes.forEach((hz, i) => window.setTimeout(() => pluckString(hz, { volume: 0.7, brightness: 0.25, seconds: 2 }), 140 + i * 150));
  window.setTimeout(() => [523.25, 659.25, 783.99].forEach((hz) => pluckString(hz / 2, { volume: 0.5, seconds: 3 })), 140 + notes.length * 150);
}

function Confetti() {
  const pieces = useMemo(() => {
    const rand = mulberry32(12);
    const colors = ["#f4b6c2", "#f6d77d", "#a9d3ea", "#c3b3dc", "#9dbb86", "#f3b38a"];
    return Array.from({ length: 70 }, (_, i) => {
      const petal = i % 2 === 0;
      return {
        key: i,
        petal,
        left: `${rand() * 100}%`,
        delay: `${rand() * 1.6}s`,
        duration: `${4 + rand() * 5}s`,
        drift: `${(rand() - 0.5) * 220}px`,
        spin: `${(rand() < 0.5 ? -1 : 1) * (360 + rand() * 720)}deg`,
        size: 0.6 + rand() * 0.9,
        color: colors[Math.floor(rand() * colors.length)],
      };
    });
  }, []);
  return (
    <div className="pointer-events-none fixed inset-0 z-[55] overflow-hidden" aria-hidden>
      {pieces.map((p) => (
        <span
          key={p.key}
          className="petal"
          style={
            {
              left: p.left,
              animationDelay: p.delay,
              animationDuration: p.duration,
              animationIterationCount: 2,
              "--drift": p.drift,
              "--spin": p.spin,
              width: (p.petal ? 14 : 8) * p.size,
              height: (p.petal ? 10 : 12) * p.size,
              ...(p.petal ? {} : { background: p.color, borderRadius: 2 }),
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

export default function BirthdayExperience() {
  // if the candle is already out (revisiting soon after), go straight to the message
  const [stage, setStage] = useState<"wish" | "celebrate">(() => (celebration.candleLit ? "wish" : "celebrate"));
  const [showCard, setShowCard] = useState(!celebration.candleLit);
  useEscape(closeCurrentApp);

  useEffect(() => {
    duckBackgroundMusic(true);
    return () => duckBackgroundMusic(useMusic.getState().playing);
  }, []);

  const blow = () => {
    blowOutCandle();
    playChime("sparkle");
    playFlourish();
    setStage("celebrate");
    window.setTimeout(() => setShowCard(true), 1300);
  };

  return (
    <>
      {stage === "wish" && (
        <div className="fixed inset-x-0 bottom-0 z-50 flex justify-center p-4" style={{ paddingBottom: "calc(1.25rem + var(--safe-bottom))" }}>
          <div className="glass fade-up flex w-full max-w-md flex-col items-center gap-3 rounded-[2rem] px-6 py-5 text-center">
            <p className="font-hand text-[1.9rem] leading-tight text-ink">{BIRTHDAY.wishPrompt}</p>
            <div className="flex flex-wrap justify-center gap-2">
              <button className="btn-soft" onClick={closeCurrentApp}>
                Not just yet
              </button>
              <button autoFocus className="btn-soft btn-primary" onClick={blow}>
                Blow out the candle 🕯️
              </button>
            </div>
          </div>
        </div>
      )}

      {stage === "celebrate" && (
        <>
          <Confetti />
          {showCard && (
            <div className="fixed inset-0 z-[56] flex items-center justify-center bg-ink/15 p-4 backdrop-blur-[2px]" onPointerDown={(e) => e.target === e.currentTarget && closeCurrentApp()}>
              <article
                role="dialog"
                aria-modal="true"
                aria-label={BIRTHDAY.heading}
                className="paper pop-in relative max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-[2rem] px-7 py-8 text-center sm:px-11 sm:py-11"
              >
                <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-[#fbd3de]/70 to-transparent" />
                <div className="relative text-4xl" aria-hidden>
                  🎂
                </div>
                <h2 className="fade-up relative mt-3 font-display text-[2.4rem] leading-none text-ink sm:text-5xl">{BIRTHDAY.heading}</h2>
                <div className="relative mt-6 space-y-4">
                  {BIRTHDAY.paragraphs.map((p, i) => (
                    <p key={i} className="fade-up text-[1.05rem] leading-[1.8] text-ink/80" style={{ animationDelay: `${0.5 + i * 0.7}s`, animationFillMode: "both" }}>
                      {p}
                    </p>
                  ))}
                </div>
                {BIRTHDAY.signoff && (
                  <p className="fade-up mt-7 font-hand text-[1.6rem] text-ink/80" style={{ animationDelay: `${0.5 + BIRTHDAY.paragraphs.length * 0.7}s`, animationFillMode: "both" }}>
                    {BIRTHDAY.signoff}
                  </p>
                )}
                <button
                  className="btn-soft btn-primary fade-up mt-7"
                  style={{ animationDelay: `${0.8 + BIRTHDAY.paragraphs.length * 0.7}s`, animationFillMode: "both" }}
                  onClick={closeCurrentApp}
                >
                  Thank you ✿
                </button>
              </article>
            </div>
          )}
        </>
      )}
    </>
  );
}
