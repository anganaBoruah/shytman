"use client";
/** Full-screen viewer for a painting or photo, with arrows, swipe and Esc. */
import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useEscape } from "@/components/ui/escapeStack";

export function Lightbox({ children, footer, onClose, onPrev, onNext }: { children: ReactNode; footer?: ReactNode; onClose: () => void; onPrev?: () => void; onNext?: () => void }) {
  useEscape(onClose);
  const swipe = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
      if (e.key === "ArrowLeft" && onPrev) onPrev();
      if (e.key === "ArrowRight" && onNext) onNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onPrev, onNext]);

  // portalled to <body>: the app sheet's pop-in transform would otherwise trap `fixed`
  return createPortal(
    <div className="fixed inset-0 z-[60] flex flex-col bg-ink/80 backdrop-blur-sm" style={{ paddingTop: "var(--safe-top)", paddingBottom: "var(--safe-bottom)" }}>
      <div className="flex justify-end p-3">
        <button onClick={onClose} className="btn-soft btn-icon text-lg" aria-label="Close viewer">
          ✕
        </button>
      </div>
      <div
        className="relative flex min-h-0 flex-1 items-center justify-center px-4 sm:px-16"
        onPointerDown={(e) => (swipe.current = { x: e.clientX, y: e.clientY })}
        onPointerUp={(e) => {
          const s = swipe.current;
          swipe.current = null;
          if (!s) return;
          const dx = e.clientX - s.x;
          if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(e.clientY - s.y)) (dx > 0 ? onPrev : onNext)?.();
          else if (Math.abs(dx) < 6 && e.target === e.currentTarget) onClose();
        }}
      >
        <div className="pop-in flex h-full w-full items-center justify-center">{children}</div>
        {onPrev && (
          <button onClick={onPrev} className="btn-soft btn-icon absolute left-2 top-1/2 -translate-y-1/2 text-xl sm:left-4" aria-label="Previous">
            ‹
          </button>
        )}
        {onNext && (
          <button onClick={onNext} className="btn-soft btn-icon absolute right-2 top-1/2 -translate-y-1/2 text-xl sm:right-4" aria-label="Next">
            ›
          </button>
        )}
      </div>
      {footer && <div className="paper m-3 rounded-3xl p-4 sm:mx-auto sm:w-full sm:max-w-3xl">{footer}</div>}
    </div>,
    document.body,
  );
}
