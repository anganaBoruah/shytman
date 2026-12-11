"use client";
/**
 * The painting app: freehand brush with smoothing (and pen pressure), colour
 * palette + picker, brush size, eraser, undo/redo, clear, save to the studio
 * gallery (IndexedDB) and PNG download.
 *
 * History is stored as strokes and replayed with the exact same drawing code
 * used live, so undo is cheap on memory (no full-canvas snapshots).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { AppWindow, Notice } from "./AppWindow";
import { useGameStore } from "@/store/gameStore";
import { db, uid, type Painting } from "@/lib/database";
import { canvasToBlob, resizeToBlob, safeFileName } from "@/lib/image";
import { downloadBlob } from "@/lib/storage";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { playChime } from "@/lib/audio";

const CW = 1600;
const CH = 1200;
const PAPER = "#fffdf8";
const PALETTE = [
  "#2f2a2e", "#7a7a85", "#ffffff", "#8a5f43", "#c9a27a", "#d9534f",
  "#e8848f", "#f4b6c2", "#f08a24", "#f3b38a", "#f6d77d", "#9dbb86",
  "#5e9c6a", "#3d7d7a", "#a9d3ea", "#5b8fc9", "#c3b3dc", "#8f6fb8",
];
const CUSTOM_KEY = "alwfy-paint-colors";

type Tool = "brush" | "eraser";
type Stroke = { kind: "stroke"; tool: Tool; color: string; size: number; pts: number[] } | { kind: "clear" };

// ---------------------------------------------------------------- drawing (shared by live + replay)
function segment(ctx: CanvasRenderingContext2D, s: Extract<Stroke, { kind: "stroke" }>, i: number) {
  const p = s.pts;
  const x0 = p[(i - 1) * 3], y0 = p[(i - 1) * 3 + 1], w0 = p[(i - 1) * 3 + 2];
  const x1 = p[i * 3], y1 = p[i * 3 + 1], w1 = p[i * 3 + 2];
  const sx = i === 1 ? x0 : (p[(i - 2) * 3] + x0) / 2;
  const sy = i === 1 ? y0 : (p[(i - 2) * 3 + 1] + y0) / 2;
  ctx.strokeStyle = s.tool === "eraser" ? PAPER : s.color;
  ctx.lineWidth = s.size * (w0 + w1) * 0.5;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
  ctx.stroke();
}

function finish(ctx: CanvasRenderingContext2D, s: Extract<Stroke, { kind: "stroke" }>) {
  const p = s.pts;
  const n = p.length / 3;
  ctx.strokeStyle = s.tool === "eraser" ? PAPER : s.color;
  ctx.fillStyle = ctx.strokeStyle;
  if (n === 1) {
    ctx.beginPath();
    ctx.arc(p[0], p[1], (s.size * p[2]) / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const i = n - 1;
  ctx.lineWidth = s.size * p[i * 3 + 2];
  ctx.beginPath();
  ctx.moveTo((p[(i - 1) * 3] + p[i * 3]) / 2, (p[(i - 1) * 3 + 1] + p[i * 3 + 1]) / 2);
  ctx.lineTo(p[i * 3], p[i * 3 + 1]);
  ctx.stroke();
}

function prepare(ctx: CanvasRenderingContext2D) {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.globalCompositeOperation = "source-over";
}

function loadCustomColors(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(CUSTOM_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((c) => typeof c === "string").slice(0, 6) : [];
  } catch {
    return [];
  }
}

function defaultTitle() {
  return `Painting, ${new Date().toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`;
}

export default function PaintingApp() {
  const payload = useGameStore((s) => s.appPayload);
  const showToast = useGameStore((s) => s.showToast);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const base = useRef<CanvasImageSource | null>(null);
  const strokes = useRef<Stroke[]>([]);
  const redo = useRef<Stroke[]>([]);
  const current = useRef<Extract<Stroke, { kind: "stroke" }> | null>(null);
  const activePointer = useRef<number | null>(null);

  const [tool, setTool] = useState<Tool>("brush");
  const [color, setColor] = useState("#e8848f");
  const [size, setSize] = useState(14);
  const [custom, setCustom] = useState<string[]>(loadCustomColors);
  // history counters mirrored into state so the buttons re-render
  const [hist, setHist] = useState({ version: 0, undo: 0, redo: 0 });
  const [savedVersion, setSavedVersion] = useState(0);
  const version = hist.version;
  const [title, setTitle] = useState(defaultTitle);
  const [editing, setEditing] = useState<Painting | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, confirmDialog] = useConfirm();
  const dirty = version !== savedVersion;
  const bump = () => setHist((h) => ({ version: h.version + 1, undo: strokes.current.length, redo: redo.current.length }));

  const redraw = useCallback(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    prepare(ctx);
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, CW, CH);
    if (base.current) ctx.drawImage(base.current, 0, 0, CW, CH);
    // only replay what comes after the last "clear"
    let start = 0;
    strokes.current.forEach((s, i) => s.kind === "clear" && (start = i + 1));
    if (start > 0) {
      ctx.fillStyle = PAPER;
      ctx.fillRect(0, 0, CW, CH);
    }
    for (let k = start; k < strokes.current.length; k++) {
      const s = strokes.current[k];
      if (s.kind !== "stroke") continue;
      for (let i = 1; i < s.pts.length / 3; i++) segment(ctx, s, i);
      finish(ctx, s);
    }
  }, []);

  // open an existing painting to keep working on it
  useEffect(() => {
    let alive = true;
    (async () => {
      if (payload) {
        try {
          const p = await db.get("paintings", payload);
          if (p && alive) {
            base.current = await createImageBitmap(p.blob);
            setEditing(p);
            setTitle(p.title);
          }
        } catch {
          if (alive) setError("That painting couldn't be opened, so here's a fresh canvas instead.");
        }
      }
      if (alive) redraw();
    })();
    return () => {
      alive = false;
    };
  }, [payload, redraw]);

  // ------------------------------------------------------------ pointer input
  const toCanvas = (e: { clientX: number; clientY: number }) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * CW, ((e.clientY - r.top) / r.height) * CH] as const;
  };
  const pressureOf = (e: PointerEvent) => (e.pointerType === "pen" && e.pressure > 0 ? 0.3 + e.pressure * 0.9 : 1);

  const moveCursor = (e: React.PointerEvent) => {
    const el = cursorRef.current;
    const c = canvasRef.current;
    if (!el || !c) return;
    const r = c.getBoundingClientRect();
    const d = Math.max(4, (size * r.width) / CW);
    el.style.width = el.style.height = `${d}px`;
    el.style.transform = `translate(${e.clientX - r.left - d / 2}px, ${e.clientY - r.top - d / 2}px)`;
    el.style.opacity = e.pointerType === "mouse" ? "1" : "0";
  };

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointer.current !== null || (e.pointerType === "mouse" && e.button !== 0)) return;
    activePointer.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = toCanvas(e);
    current.current = { kind: "stroke", tool, color, size, pts: [x, y, pressureOf(e.nativeEvent)] };
  };

  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    moveCursor(e);
    const s = current.current;
    if (!s || e.pointerId !== activePointer.current) return;
    const ctx = canvasRef.current!.getContext("2d")!;
    prepare(ctx);
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
    for (const ev of events.length ? events : [e.nativeEvent]) {
      const [x, y] = toCanvas(ev);
      const n = s.pts.length / 3;
      const lx = s.pts[(n - 1) * 3], ly = s.pts[(n - 1) * 3 + 1];
      if ((x - lx) ** 2 + (y - ly) ** 2 < 2.5) continue; // skip jitter
      s.pts.push(x, y, pressureOf(ev));
      segment(ctx, s, n);
    }
  };

  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerId !== activePointer.current) return;
    activePointer.current = null;
    const s = current.current;
    current.current = null;
    if (!s) return;
    const ctx = canvasRef.current!.getContext("2d")!;
    prepare(ctx);
    finish(ctx, s);
    strokes.current.push(s);
    redo.current = [];
    bump();
  };

  // ------------------------------------------------------------ history
  const undo = useCallback(() => {
    const s = strokes.current.pop();
    if (!s) return;
    redo.current.push(s);
    redraw();
    bump();
  }, [redraw]);
  const redoStroke = useCallback(() => {
    const s = redo.current.pop();
    if (!s) return;
    strokes.current.push(s);
    redraw();
    bump();
  }, [redraw]);

  const clearCanvas = async () => {
    if ((await confirm({ title: "Clear the canvas?", body: "You can still undo this afterwards.", confirmLabel: "Clear", danger: true })) !== true) return;
    strokes.current.push({ kind: "clear" });
    redo.current = [];
    redraw();
    bump();
  };

  const newPainting = async () => {
    if (dirty && (await confirm({ title: "Start a new painting?", body: "Your current painting has unsaved changes.", confirmLabel: "Start fresh", danger: true })) !== true) return;
    strokes.current = [];
    redo.current = [];
    base.current = null;
    setEditing(null);
    setTitle(defaultTitle());
    redraw();
    // a fresh canvas has nothing to lose
    setHist({ version: version + 1, undo: 0, redo: 0 });
    setSavedVersion(version + 1);
  };

  // ------------------------------------------------------------ save / download
  const save = async (): Promise<boolean> => {
    const canvas = canvasRef.current;
    if (!canvas || busy) return false;
    setBusy(true);
    setError(null);
    try {
      const blob = await canvasToBlob(canvas, "image/png");
      const { blob: thumb } = await resizeToBlob(canvas, 640, "image/jpeg", 0.88);
      const now = Date.now();
      const painting: Painting = {
        id: editing?.id ?? uid(),
        title: title.trim() || defaultTitle(),
        createdAt: editing?.createdAt ?? now,
        updatedAt: now,
        width: CW,
        height: CH,
        blob,
        thumb,
      };
      await db.put("paintings", painting);
      setEditing(painting);
      setSavedVersion(version);
      playChime("sparkle");
      showToast(editing ? "Painting updated ✿" : "Saved to your gallery ✿");
      return true;
    } catch (e) {
      setError((e as Error).message || "Your painting couldn't be saved. Please try again.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const download = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      downloadBlob(await canvasToBlob(canvas, "image/png"), `${safeFileName(title, "painting")}.png`);
    } catch {
      setError("The download couldn't be prepared. Please try again.");
    }
  };

  const pickCustom = (c: string) => {
    setColor(c);
    setTool("brush");
    setCustom((prev) => {
      const next = [c, ...prev.filter((x) => x !== c)].slice(0, 6);
      try {
        localStorage.setItem(CUSTOM_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  // ------------------------------------------------------------ shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redoStroke();
        else undo();
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redoStroke();
      } else if (!mod && e.key.toLowerCase() === "b") setTool("brush");
      else if (!mod && e.key.toLowerCase() === "e") setTool("eraser");
      else if (e.key === "[") setSize((s) => Math.max(1, Math.round(s * 0.8)));
      else if (e.key === "]") setSize((s) => Math.min(120, Math.round(s * 1.25) + 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redoStroke]);

  const canUndo = hist.undo > 0;
  const canRedo = hist.redo > 0;

  const swatch = (c: string, key?: string) => (
    <button
      key={key ?? c}
      onClick={() => {
        setColor(c);
        setTool("brush");
      }}
      aria-label={`Colour ${c}`}
      aria-pressed={tool === "brush" && color === c}
      className="h-8 w-8 shrink-0 rounded-full border border-ink/15 shadow-[inset_0_-2px_0_rgba(0,0,0,0.08)] transition-transform hover:scale-110 aria-pressed:scale-110 aria-pressed:ring-2 aria-pressed:ring-pink-deep aria-pressed:ring-offset-2 aria-pressed:ring-offset-paper"
      style={{ background: c }}
    />
  );

  return (
    <AppWindow
      title="Painting"
      subtitle="make something beautiful today"
      icon="🎨"
      width="sm:max-w-[min(96vw,1400px)]"
      dirty={dirty}
      dirtyMessage="Your painting has changes that aren't in the gallery yet."
      onSaveAndClose={save}
      headerActions={
        <div className="hidden items-center gap-2 md:flex">
          <input value={title} onChange={(e) => setTitle(e.target.value)} className="field w-56 py-1.5 text-sm" aria-label="Painting title" maxLength={80} />
        </div>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* tools */}
        <aside className="soft-scroll order-2 flex shrink-0 gap-4 overflow-x-auto border-t border-brown/10 p-3 md:order-1 md:w-60 md:flex-col md:overflow-y-auto md:overflow-x-hidden md:border-r md:border-t-0 md:p-4">
          <div className="flex shrink-0 gap-2 md:grid md:grid-cols-2">
            <button className="chip" aria-pressed={tool === "brush"} onClick={() => setTool("brush")} title="Brush (B)">
              🖌️ Brush
            </button>
            <button className="chip" aria-pressed={tool === "eraser"} onClick={() => setTool("eraser")} title="Eraser (E)">
              🩹 Eraser
            </button>
          </div>

          <label className="flex shrink-0 items-center gap-3 md:flex-col md:items-stretch">
            <span className="text-xs font-semibold uppercase tracking-wide text-ink/60">Size · {size}</span>
            <div className="flex items-center gap-3">
              <input type="range" min={1} max={120} value={size} onChange={(e) => setSize(Number(e.target.value))} className="slider w-32 md:w-full" aria-label="Brush size" />
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/70">
                <span className="rounded-full" style={{ width: Math.max(3, Math.min(44, size * 0.45)), height: Math.max(3, Math.min(44, size * 0.45)), background: tool === "eraser" ? "#e8dccb" : color }} />
              </span>
            </div>
          </label>

          <div className="shrink-0">
            <span className="mb-2 block text-xs font-semibold uppercase tracking-wide text-ink/60 max-md:hidden">Colours</span>
            <div className="flex gap-2 md:grid md:grid-cols-6">{PALETTE.map((c) => swatch(c))}</div>
          </div>

          <div className="flex shrink-0 items-center gap-2 md:flex-wrap">
            <label className="relative flex h-8 cursor-pointer items-center gap-2 rounded-full border border-ink/15 bg-white/70 px-3 text-xs font-semibold" title="Pick any colour">
              <span className="h-4 w-4 rounded-full" style={{ background: "conic-gradient(#e8848f,#f6d77d,#9dbb86,#a9d3ea,#c3b3dc,#e8848f)" }} />
              Any colour
              <input type="color" value={color} onChange={(e) => pickCustom(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Pick a custom colour" />
            </label>
            {custom.map((c) => swatch(c, `custom-${c}`))}
          </div>

          <div className="mt-auto flex shrink-0 gap-2 md:grid md:grid-cols-2">
            <button className="btn-soft text-sm" onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)">
              ↶ Undo
            </button>
            <button className="btn-soft text-sm" onClick={redoStroke} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)">
              ↷ Redo
            </button>
            <button className="btn-soft text-sm" onClick={clearCanvas}>
              Clear
            </button>
            <button className="btn-soft text-sm" onClick={newPainting}>
              New
            </button>
          </div>
        </aside>

        {/* canvas */}
        <div className="order-1 flex min-h-0 flex-1 flex-col gap-3 p-3 md:order-2 md:p-5">
          {error && (
            <Notice tone="error" onDismiss={() => setError(null)}>
              {error}
            </Notice>
          )}
          {/* size the canvas to the largest 4:3 box that fits (container query units) */}
          <div className="relative flex min-h-[40dvh] flex-1 items-center justify-center sm:h-[62dvh] sm:flex-none" style={{ containerType: "size" }}>
            <div className="relative" style={{ aspectRatio: `${CW} / ${CH}`, width: `min(100cqw, calc(100cqh * ${CW} / ${CH}))` }}>
              <canvas
                ref={canvasRef}
                width={CW}
                height={CH}
                className="h-full w-full touch-none rounded-xl bg-white shadow-[0_12px_30px_-12px_rgba(74,58,50,0.45),0_0_0_10px_#e9d8bf,0_0_0_12px_#c9a27a]"
                style={{ cursor: "none" }}
                onPointerDown={onDown}
                onPointerMove={onMove}
                onPointerUp={onUp}
                onPointerCancel={onUp}
                onPointerLeave={() => cursorRef.current && (cursorRef.current.style.opacity = "0")}
              />
              <div ref={cursorRef} aria-hidden className="pointer-events-none absolute left-0 top-0 rounded-full border border-ink/60 opacity-0 mix-blend-difference" style={{ boxShadow: "0 0 0 1px rgba(255,255,255,0.7)" }} />
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
            <input value={title} onChange={(e) => setTitle(e.target.value)} className="field flex-1 py-2 text-sm md:hidden" aria-label="Painting title" maxLength={80} />
            <span className="mr-auto hidden text-xs text-ink/55 md:inline">{dirty ? "Unsaved changes" : editing ? "Saved in your gallery" : "A fresh canvas"}</span>
            <button className="btn-soft text-sm" onClick={download}>
              ⬇ PNG
            </button>
            <button className="btn-soft btn-primary text-sm" onClick={save} disabled={busy || (!dirty && !!editing)}>
              {busy ? "Saving…" : editing ? "Save changes" : "Save to gallery"}
            </button>
          </div>
        </div>
      </div>
      {confirmDialog}
    </AppWindow>
  );
}
