"use client";
/** The studio gallery: every saved painting, with a larger lightbox view. */
import { useMemo, useState } from "react";
import { AppWindow } from "./AppWindow";
import { useGameStore } from "@/store/gameStore";
import { db, type Painting } from "@/lib/database";
import { downloadBlob } from "@/lib/storage";
import { safeFileName } from "@/lib/image";
import { useDbList } from "@/components/interiors/useBlobTextures";
import { useObjectUrl } from "@/lib/useObjectUrl";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { Lightbox } from "./Lightbox";

const fmt = (t: number) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

function Card({ p, onOpen }: { p: Painting; onOpen: () => void }) {
  const url = useObjectUrl(p.thumb);
  return (
    <button onClick={onOpen} className="group text-left">
      <div className="overflow-hidden rounded-xl bg-white p-2 shadow-[0_8px_20px_-10px_rgba(74,58,50,0.5),0_0_0_6px_#e9d8bf] transition-transform group-hover:-translate-y-1">
        {url ? <img src={url} alt={p.title} className="aspect-[4/3] w-full rounded-md object-cover" /> : <div className="aspect-[4/3] w-full rounded-md bg-cream" />}
      </div>
      <div className="mt-3 truncate px-1 font-hand text-xl leading-tight text-ink">{p.title}</div>
      <div className="px-1 text-xs text-ink/55">{fmt(p.updatedAt)}</div>
    </button>
  );
}

function PaintingView({ p }: { p: Painting }) {
  const url = useObjectUrl(p.blob);
  return url ? <img src={url} alt={p.title} className="max-h-full max-w-full rounded-lg bg-white object-contain shadow-2xl" /> : null;
}

export default function GalleryApp() {
  const payload = useGameStore((s) => s.appPayload);
  const openAppWith = useGameStore((s) => s.openAppWith);
  const list = useDbList("paintings");
  const paintings = useMemo(() => (list ? [...list].sort((a, b) => b.updatedAt - a.updatedAt) : null), [list]);
  const [openId, setOpenId] = useState<string | null>(payload);
  const [confirm, dialog] = useConfirm();
  const index = paintings?.findIndex((p) => p.id === openId) ?? -1;
  const current = index >= 0 ? paintings![index] : null;

  const remove = async (p: Painting) => {
    const ok = await confirm({ title: `Delete “${p.title}”?`, body: "It will be removed from your gallery and the studio walls. This can't be undone.", confirmLabel: "Delete", danger: true });
    if (ok !== true) return;
    await db.delete("paintings", p.id);
    setOpenId(null);
  };

  const rename = (p: Painting, title: string) => {
    const t = title.trim();
    if (t && t !== p.title) void db.put("paintings", { ...p, title: t });
  };

  return (
    <AppWindow title="Your Gallery" subtitle="everything you've painted" icon="🖼️" width="sm:max-w-5xl">
      <div className="soft-scroll min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
        {paintings === null ? (
          <p className="py-16 text-center text-ink/50">Opening the gallery…</p>
        ) : paintings.length === 0 ? (
          <div className="flex flex-col items-center gap-4 py-16 text-center">
            <div className="text-5xl">🎨</div>
            <p className="font-hand text-2xl text-ink/80">Your gallery is waiting for its first painting.</p>
            <button className="btn-soft btn-primary" onClick={() => openAppWith("painting")}>
              Start painting
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-5 gap-y-7 sm:grid-cols-3 lg:grid-cols-4">
            <button onClick={() => openAppWith("painting")} className="flex aspect-[4/3] flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-brown/25 text-ink/60 transition-colors hover:border-pink-deep hover:text-pink-deep">
              <span className="text-3xl">＋</span>
              <span className="font-hand text-xl">a new painting</span>
            </button>
            {paintings.map((p) => (
              <Card key={p.id} p={p} onOpen={() => setOpenId(p.id)} />
            ))}
          </div>
        )}
      </div>

      {current && paintings && (
        <Lightbox
          onClose={() => setOpenId(null)}
          onPrev={index > 0 ? () => setOpenId(paintings[index - 1].id) : undefined}
          onNext={index < paintings.length - 1 ? () => setOpenId(paintings[index + 1].id) : undefined}
          footer={
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <input
                  key={current.id}
                  defaultValue={current.title}
                  onBlur={(e) => rename(current, e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                  className="w-full bg-transparent font-hand text-2xl text-ink outline-none focus:underline"
                  aria-label="Painting title"
                  maxLength={80}
                />
                <div className="text-xs text-ink/55">{fmt(current.createdAt)}{current.updatedAt - current.createdAt > 60000 ? ` · edited ${fmt(current.updatedAt)}` : ""}</div>
              </div>
              <button className="btn-soft text-sm" onClick={() => openAppWith("painting", current.id)}>
                🖌️ Keep painting
              </button>
              <button className="btn-soft text-sm" onClick={() => downloadBlob(current.blob, `${safeFileName(current.title, "painting")}.png`)}>
                ⬇ Download
              </button>
              <button className="btn-soft text-sm" onClick={() => remove(current)}>
                Delete
              </button>
            </div>
          }
        >
          <PaintingView p={current} />
        </Lightbox>
      )}
      {dialog}
    </AppWindow>
  );
}
