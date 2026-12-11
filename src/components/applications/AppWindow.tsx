"use client";
/**
 * The paper "window" every in-world app opens in. Full-screen on phones, a
 * floating sheet on larger screens. Guards unsaved work on close and on
 * leaving the page.
 */
import { useEffect, useState, type ReactNode } from "react";
import { useGameStore } from "@/store/gameStore";
import { playChime } from "@/lib/audio";
import { useEscape } from "@/components/ui/escapeStack";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CloseIcon } from "@/components/ui/icons";

export interface AppWindowProps {
  title: string;
  subtitle?: string;
  icon?: string;
  /** Tailwind max-width class for the sheet on larger screens. */
  width?: string;
  /** Unsaved work that would be lost by closing. */
  dirty?: boolean;
  dirtyMessage?: string;
  /** Offered as "Save & close" when closing with unsaved work. Return false if saving failed. */
  onSaveAndClose?: () => Promise<boolean>;
  headerActions?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function closeCurrentApp() {
  playChime("close");
  useGameStore.getState().closeApp();
}

export function AppWindow({ title, subtitle, icon, width = "sm:max-w-4xl", dirty, dirtyMessage, onSaveAndClose, headerActions, children, className = "" }: AppWindowProps) {
  const [asking, setAsking] = useState(false);

  const requestClose = () => {
    if (dirty) setAsking(true);
    else closeCurrentApp();
  };
  useEscape(requestClose, !asking);

  // closing the tab with unsaved work
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-ink/15 backdrop-blur-[6px] sm:items-center sm:p-5" onPointerDown={(e) => e.stopPropagation()}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`paper pop-in relative flex h-[100dvh] w-full flex-col overflow-hidden sm:h-auto sm:max-h-[92dvh] sm:rounded-[2rem] ${width} ${className}`}
        style={{ paddingTop: "var(--safe-top)", paddingBottom: "var(--safe-bottom)" }}
      >
        <header className="flex shrink-0 items-center gap-3 border-b border-brown/10 px-4 py-3.5 sm:px-6">
          {icon && (
            <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#fde3ea] to-[#f3dcf0] text-xl ring-1 ring-white/80">
              {icon}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-display text-[1.6rem] leading-none text-ink sm:text-[1.85rem]">{title}</h1>
            {subtitle && <p className="mt-1 truncate text-[0.8rem] leading-tight text-ink/55">{subtitle}</p>}
          </div>
          {headerActions}
          <button onClick={requestClose} className="btn-soft btn-icon text-lg" aria-label="Close" title="Close (Esc)">
            <CloseIcon />
          </button>
        </header>
        <div className="relative flex min-h-0 flex-1 flex-col">{children}</div>
      </section>
      {asking && (
        <ConfirmDialog
          opts={{
            title: "Leave without saving?",
            body: dirtyMessage ?? "You have changes that haven't been saved yet.",
            cancelLabel: "Keep going",
            confirmLabel: "Discard",
            danger: true,
            altLabel: onSaveAndClose ? "Save & close" : undefined,
          }}
          onDone={async (r) => {
            setAsking(false);
            if (r === true) closeCurrentApp();
            else if (r === "alt" && onSaveAndClose && (await onSaveAndClose())) closeCurrentApp();
          }}
        />
      )}
    </div>
  );
}

/** Friendly inline message strip for errors and notes. */
export function Notice({ tone = "info", children, onDismiss }: { tone?: "info" | "error" | "ok"; children: ReactNode; onDismiss?: () => void }) {
  const tones = {
    info: "bg-sky/25 border-sky/50",
    error: "bg-pink/30 border-pink-deep/40",
    ok: "bg-sage/25 border-sage/50",
  } as const;
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`flex items-start gap-2 rounded-2xl border px-3 py-2 text-sm text-ink/90 ${tones[tone]}`}>
      <div className="flex-1">{children}</div>
      {onDismiss && (
        <button onClick={onDismiss} className="mt-0.5 text-ink/40 hover:text-ink" aria-label="Dismiss">
          <CloseIcon />
        </button>
      )}
    </div>
  );
}
