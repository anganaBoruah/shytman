"use client";
/** A letter from the mailbox or a hidden note: an envelope that opens onto paper. */
import { useEffect, useState } from "react";
import { useGameStore } from "@/store/gameStore";
import { useEscape } from "@/components/ui/escapeStack";
import { closeCurrentApp } from "./AppWindow";
import { HIDDEN_NOTES, type Letter } from "@/config/messages";
import { loadLetters, nextMailboxLetter, markLetterRead, useLetters } from "@/lib/letters";
import { playChime } from "@/lib/audio";
import { CloseIcon } from "@/components/ui/icons";

export default function LetterApp() {
  const payload = useGameStore((s) => s.appPayload) ?? "mailbox";
  const read = useLetters((s) => s.read);
  const loaded = useLetters((s) => s.loaded);
  // choose the letter once, when opened
  const [picked, setPicked] = useState<{ id: string; letter: Letter; isNew: boolean } | null>(null);
  const [opened, setOpened] = useState(false);
  useEscape(closeCurrentApp);

  useEffect(() => {
    void loadLetters();
  }, []);

  useEffect(() => {
    if (picked || (payload === "mailbox" && !loaded)) return;
    const t = window.setTimeout(() => {
      if (payload === "mailbox") {
        const { letter, isNew } = nextMailboxLetter(read);
        setPicked({ id: letter.id, letter, isNew });
        markLetterRead(letter.id);
      } else {
        const note = HIDDEN_NOTES[payload];
        if (note) setPicked({ id: payload, letter: note, isNew: true });
        else closeCurrentApp();
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, [payload, loaded, read, picked]);

  const open = () => {
    if (opened) return;
    setOpened(true);
    playChime("sparkle");
  };

  // the envelope opens by itself after a moment
  useEffect(() => {
    if (!picked) return;
    const t = window.setTimeout(open, 1100);
    return () => window.clearTimeout(t);
  });

  if (!picked) return null;
  const { letter } = picked;
  const tint = letter.tint ?? "#f4b6c2";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/20 p-4 backdrop-blur-[6px]" onPointerDown={(e) => e.target === e.currentTarget && opened && closeCurrentApp()}>
      {!opened ? (
        <button
          onClick={open}
          className="pop-in relative h-48 w-72 overflow-hidden rounded-[1.6rem] ring-1 ring-white/80 sm:h-52 sm:w-80"
          style={{ background: `linear-gradient(160deg, #ffffff, ${tint}30)`, boxShadow: `0 30px 70px -28px ${tint}, 0 2px 6px rgba(90,40,60,0.06)` }}
          aria-label="Open the envelope"
        >
          {/* envelope flap + seal */}
          <span className="absolute inset-x-0 top-0 h-1/2 origin-top" style={{ background: `linear-gradient(180deg, #ffffff, ${tint}45)`, clipPath: "polygon(0 0, 100% 0, 50% 100%)" }} />
          <span
            className="absolute left-1/2 top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-base text-white ring-4 ring-white/60"
            style={{ background: `linear-gradient(135deg, ${tint}, #e7788f)`, boxShadow: `0 8px 18px -8px ${tint}` }}
          >
            ✿
          </span>
          <span className="absolute inset-x-0 bottom-5 text-center font-hand text-xl text-ink/70">{picked.isNew ? letter.label : `${letter.label} (read again)`}</span>
        </button>
      ) : (
        <article
          role="dialog"
          aria-modal="true"
          aria-label={letter.label}
          className="paper fade-up relative max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-[2rem] px-7 pb-8 pt-7 sm:px-11 sm:pb-11 sm:pt-9"
        >
          {/* a wash of the letter's colour across the top */}
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-28" style={{ background: `linear-gradient(180deg, ${tint}38, transparent)` }} />
          <button onClick={closeCurrentApp} className="btn-soft btn-icon absolute right-4 top-4 text-base" aria-label="Close letter">
            <CloseIcon />
          </button>
          <span className="eyebrow relative">{letter.label}</span>
          {letter.greeting && <h2 className="relative mt-4 pr-10 font-hand text-[2.1rem] leading-tight text-ink">{letter.greeting}</h2>}
          <div className="relative mt-4 space-y-4 text-[1.02rem] leading-[1.8] text-ink/80">
            {letter.paragraphs.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
          {letter.signoff && <p className="mt-7 text-right font-hand text-[1.6rem] text-ink/80">{letter.signoff}</p>}
          {!picked.isNew && <p className="mt-6 text-center text-xs text-ink/45">No new letters today. Here&apos;s an old favourite.</p>}
        </article>
      )}
    </div>
  );
}
