"use client";
/**
 * Home of the embedded YouTube player. It is always mounted, and shown while
 * a YouTube / YouTube Music song is the current one (YouTube asks that the
 * player stay visible, at least 200×200, while it plays).
 *
 * With the music player open, it sits exactly over the player's cover spot
 * (an element marked `data-yt-anchor`); otherwise it is a small card in the
 * corner with the song's name, play/pause and stop. The iframe itself never
 * moves in the page (that would reload it): only its fixed frame does.
 */
import { useEffect, useRef } from "react";
import { useGameStore } from "@/store/gameStore";
import { useMusic, registerYouTubeHost, toggle, stop } from "@/lib/musicPlayer";
import { CloseIcon } from "./icons";

const SIZE = 200;
const BAR = 44;

export function YouTubeDock() {
  const frame = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const current = useMusic((s) => s.tracks?.find((t) => t.id === s.currentId) ?? null);
  const playing = useMusic((s) => s.playing);
  const nowPlaying = useMusic((s) => s.nowPlaying);
  const openApp = useGameStore((s) => s.openApp);
  const phase = useGameStore((s) => s.phase);
  const shown = !!current?.youtube && phase === "playing";

  useEffect(() => {
    registerYouTubeHost(host.current);
    return () => registerYouTubeHost(null);
  }, []);

  // follow the cover spot in the music player, or rest in the corner
  useEffect(() => {
    if (!shown) return;
    let raf = 0;
    const place = () => {
      raf = requestAnimationFrame(place);
      const f = frame.current;
      if (!f) return;
      const anchor = document.querySelector<HTMLElement>("[data-yt-anchor]");
      const r = anchor?.getBoundingClientRect();
      const vh = window.innerHeight;
      // docked only while the cover spot is (mostly) on screen
      const docked = !!r && r.width >= SIZE && r.top > -r.height * 0.3 && r.bottom < vh + r.height * 0.3;
      if (docked) {
        f.style.left = `${r!.left}px`;
        f.style.top = `${r!.top}px`;
        f.style.width = `${r!.width}px`;
        f.style.height = `${r!.height}px`;
        f.dataset.mode = "docked";
      } else {
        const w = SIZE + 16;
        const h = SIZE + 16 + BAR;
        const safeR = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--safe-right")) || 0;
        f.style.width = `${w}px`;
        f.style.height = `${h}px`;
        f.style.left = `${window.innerWidth - w - 16 - safeR}px`;
        // under the sound/settings buttons; while another window is open, down in the corner
        f.style.top = openApp ? `${vh - h - 20}px` : "68px";
        f.dataset.mode = "card";
      }
      if (bar.current) bar.current.style.display = docked ? "none" : "flex";
      // a frosted card in the corner; bare when it sits in the cover spot
      f.classList.toggle("glass", !docked);
      f.classList.toggle("p-2", !docked);
    };
    place();
    return () => cancelAnimationFrame(raf);
  }, [shown, openApp]);

  const title = nowPlaying?.title ?? current?.title ?? "";
  return (
    <div
      ref={frame}
      className="fixed z-58 overflow-hidden rounded-[1.6rem] transition-opacity duration-300"
      style={shown ? { opacity: 1 } : { opacity: 0, pointerEvents: "none", visibility: "hidden", left: -9999, top: 0, width: SIZE, height: SIZE }}
      aria-hidden={!shown}
    >
      <div className="flex h-full flex-col gap-2">
        <div ref={host} className="min-h-0 flex-1 overflow-hidden rounded-[1.1rem] bg-ink/90 [&>iframe]:h-full [&>iframe]:w-full" />
        <div ref={bar} className="h-9 shrink-0 items-center gap-1.5 pl-1.5">
          <div className="min-w-0 flex-1">
            <div className="truncate text-[0.72rem] font-semibold leading-tight text-ink">{title}</div>
            <div className="truncate text-[0.62rem] leading-tight text-ink/50">{nowPlaying?.artist || current?.artist || "YouTube"}</div>
          </div>
          <button onClick={() => toggle()} className="btn-soft btn-primary btn-icon h-8 min-w-8 px-0 text-[0.7rem]" aria-label={playing ? "Pause" : "Play"}>
            {playing ? "❚❚" : "▶"}
          </button>
          <button onClick={stop} className="btn-soft btn-icon h-8 min-w-8 px-0 text-sm" aria-label="Stop and hide the player" title="Stop">
            <CloseIcon />
          </button>
        </div>
      </div>
    </div>
  );
}
