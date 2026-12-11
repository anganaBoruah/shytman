"use client";
/** A small, kind confirmation dialog, plus a promise-based hook to use it. */
import { useCallback, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useEscape } from "./escapeStack";

export interface ConfirmOptions {
  title: string;
  body?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Show the confirm button in the rose "careful" colour. */
  danger?: boolean;
  /** Optional third choice (e.g. "Save & close"). Resolves "alt". */
  altLabel?: string;
}

export type ConfirmResult = boolean | "alt";

export function ConfirmDialog({ opts, onDone }: { opts: ConfirmOptions; onDone: (r: ConfirmResult) => void }) {
  useEscape(() => onDone(false));
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-ink/25 p-5 backdrop-blur-[2px]" onPointerDown={(e) => e.target === e.currentTarget && onDone(false)}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" className="paper pop-in w-full max-w-sm rounded-3xl p-6 text-center">
        <h2 id="confirm-title" className="font-display text-xl text-ink">
          {opts.title}
        </h2>
        {opts.body && <div className="mt-2 text-sm leading-relaxed text-ink/75">{opts.body}</div>}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button autoFocus className="btn-soft" onClick={() => onDone(false)}>
            {opts.cancelLabel ?? "Cancel"}
          </button>
          {opts.altLabel && (
            <button className="btn-soft" onClick={() => onDone("alt")}>
              {opts.altLabel}
            </button>
          )}
          <button className={opts.danger ? "btn-soft btn-primary" : "btn-soft btn-sage"} onClick={() => onDone(true)}>
            {opts.confirmLabel ?? "OK"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** `const [confirm, dialog] = useConfirm()`; render `dialog`, then `await confirm({...})`. */
export function useConfirm(): [(opts: ConfirmOptions) => Promise<ConfirmResult>, ReactNode] {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((r: ConfirmResult) => void) | null>(null);
  const confirm = useCallback((o: ConfirmOptions) => {
    resolver.current?.(false);
    setOpts(o);
    return new Promise<ConfirmResult>((res) => (resolver.current = res));
  }, []);
  const dialog = opts ? (
    <ConfirmDialog
      opts={opts}
      onDone={(r) => {
        setOpts(null);
        const res = resolver.current;
        resolver.current = null;
        res?.(r);
      }}
    />
  ) : null;
  return [confirm, dialog];
}
