"use client";
/**
 * The memory gallery: a personal scrapbook of photos stored only on this
 * device. Upload, caption, date, albums, arrange, view large, download,
 * delete, and pin favourites to the Memory House walls.
 */
import { useMemo, useRef, useState } from "react";
import { AppWindow, Notice } from "./AppWindow";
import { Lightbox } from "./Lightbox";
import { useGameStore } from "@/store/gameStore";
import { db, uid, type Album, type Photo } from "@/lib/database";
import { downloadBlob } from "@/lib/storage";
import { IMAGE_ACCEPT, decodeImage, resizeToBlob, sourceSize, extensionFor, safeFileName } from "@/lib/image";
import { useDbList } from "@/components/interiors/useBlobTextures";
import { useObjectUrl } from "@/lib/useObjectUrl";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { playChime } from "@/lib/audio";

const KEEP_ORIGINAL_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const MAX_SIDE = 2400;
const WALL_FRAMES = 4;

const today = () => toDateInput(Date.now());
function toDateInput(t: number) {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const prettyDate = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return y ? new Date(y, m - 1, d).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : "";
};

/** Sort: pinned photos keep their own order, everything else by the user's arrangement. */
export function arrangedPhotos(photos: Photo[]) {
  return [...photos].sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
}

async function processFile(file: File, order: number, albumId: string | null): Promise<Photo> {
  const img = await decodeImage(file);
  const { w, h } = sourceSize(img);
  const keep = KEEP_ORIGINAL_TYPES.has(file.type) && Math.max(w, h) <= MAX_SIDE && file.size <= 6 * 1024 * 1024;
  const main = keep ? { blob: file as Blob } : await resizeToBlob(img, MAX_SIDE, "image/jpeg", 0.9);
  const { blob: thumb } = await resizeToBlob(img, 520, "image/jpeg", 0.85);
  if ("close" in img) img.close();
  return {
    id: uid(),
    blob: main.blob,
    thumb,
    caption: "",
    date: file.lastModified ? toDateInput(file.lastModified) : today(),
    albumId,
    order,
    pinned: false,
    createdAt: Date.now(),
    fileName: file.name,
    mimeType: main.blob.type || "image/jpeg",
  };
}

function Thumb({ p, onOpen }: { p: Photo; onOpen: () => void }) {
  const url = useObjectUrl(p.thumb);
  return (
    <button onClick={onOpen} className="group relative text-left" style={{ transform: `rotate(${((p.order * 37) % 7) - 3}deg)` }}>
      <div className="rounded-md bg-white p-2 pb-8 shadow-[0_8px_18px_-8px_rgba(74,58,50,0.55)] transition-transform group-hover:-translate-y-1 group-hover:rotate-0">
        {url ? <img src={url} alt={p.caption || "A photo"} className="aspect-square w-full rounded-sm object-cover" /> : <div className="aspect-square w-full bg-cream" />}
        <div className="absolute inset-x-2 bottom-1.5 truncate text-center font-hand text-lg leading-tight text-ink/80">{p.caption || prettyDate(p.date)}</div>
      </div>
      {p.pinned && (
        <span className="absolute -right-1 -top-2 text-xl drop-shadow" title="Pinned to the wall">
          📌
        </span>
      )}
    </button>
  );
}

function FullPhoto({ p }: { p: Photo }) {
  const url = useObjectUrl(p.blob);
  return url ? <img src={url} alt={p.caption || "A photo"} className="max-h-full max-w-full rounded-md object-contain shadow-2xl" /> : null;
}

export default function MemoryGallery() {
  const payload = useGameStore((s) => s.appPayload);
  const showToast = useGameStore((s) => s.showToast);
  const photoList = useDbList("photos");
  const albumList = useDbList("albums");
  const photos = useMemo(() => (photoList ? arrangedPhotos(photoList) : null), [photoList]);
  const albums = useMemo(() => (albumList ? [...albumList].sort((a, b) => a.createdAt - b.createdAt) : []), [albumList]);

  const [filter, setFilter] = useState<string>("all"); // all | pinned | none | albumId
  const [openId, setOpenId] = useState<string | null>(payload);
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [newAlbum, setNewAlbum] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [confirm, dialog] = useConfirm();

  const shown = useMemo(() => {
    if (!photos) return [];
    if (filter === "all") return photos;
    if (filter === "pinned") return photos.filter((p) => p.pinned);
    if (filter === "none") return photos.filter((p) => !p.albumId);
    return photos.filter((p) => p.albumId === filter);
  }, [photos, filter]);
  const index = shown.findIndex((p) => p.id === openId);
  const current = index >= 0 ? shown[index] : photos?.find((p) => p.id === openId) ?? null;
  const currentAlbum = albums.find((a) => a.id === filter);

  // ------------------------------------------------------------ upload
  const upload = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length || busy) return;
    setErrors([]);
    setBusy({ done: 0, total: list.length });
    let order = (photos?.reduce((m, p) => Math.max(m, p.order), 0) ?? 0) + 1;
    const albumId = currentAlbum?.id ?? null;
    const errs: string[] = [];
    let added = 0;
    for (const f of list) {
      try {
        const photo = await processFile(f, order++, albumId);
        await db.put("photos", photo);
        added++;
      } catch (e) {
        errs.push((e as Error).message || `"${f.name}" couldn't be added.`);
        // stop early if storage is full: the rest would fail the same way
        if ((e as { kind?: string }).kind === "quota") break;
      }
      setBusy((b) => (b ? { ...b, done: b.done + 1 } : b));
    }
    setBusy(null);
    setErrors(errs);
    if (added) {
      playChime("sparkle");
      showToast(added === 1 ? "A new memory, tucked away safely ✿" : `${added} new memories, tucked away safely ✿`);
    }
  };

  // ------------------------------------------------------------ edits
  const update = (p: Photo, patch: Partial<Photo>) => void db.put("photos", { ...p, ...patch }).catch((e) => setErrors([(e as Error).message]));

  const move = (p: Photo, dir: -1 | 1) => {
    const i = shown.findIndex((x) => x.id === p.id);
    const other = shown[i + dir];
    if (!other) return;
    void db.putMany("photos", [
      { ...p, order: other.order },
      { ...other, order: p.order === other.order ? p.order + dir : p.order },
    ]);
  };

  const remove = async (p: Photo) => {
    const ok = await confirm({ title: "Delete this photo?", body: "It will be removed from your memories and the walls. You might like to download it first.", confirmLabel: "Delete", danger: true });
    if (ok !== true) return;
    const next = shown[index + 1] ?? shown[index - 1] ?? null;
    await db.delete("photos", p.id);
    setOpenId(next?.id ?? null);
  };

  const togglePin = (p: Photo) => {
    update(p, { pinned: !p.pinned });
    if (!p.pinned) {
      const pinnedCount = (photos ?? []).filter((x) => x.pinned).length + 1;
      showToast(pinnedCount <= WALL_FRAMES ? "Pinned to the wall ✿" : `Pinned. The walls show your first ${WALL_FRAMES} pins; the board shows them all.`);
    }
  };

  const createAlbum = async () => {
    const name = (newAlbum ?? "").trim();
    if (!name) return setNewAlbum(null);
    const album: Album = { id: uid(), name: name.slice(0, 40), createdAt: Date.now() };
    await db.put("albums", album);
    setNewAlbum(null);
    setFilter(album.id);
  };
  const renameAlbum = async (a: Album) => {
    const name = window.prompt("Rename album", a.name)?.trim();
    if (name) await db.put("albums", { ...a, name: name.slice(0, 40) });
  };
  const deleteAlbum = async (a: Album) => {
    const ok = await confirm({ title: `Delete the album “${a.name}”?`, body: "The photos stay in your memories, just without an album.", confirmLabel: "Delete album", danger: true });
    if (ok !== true) return;
    const inAlbum = (photos ?? []).filter((p) => p.albumId === a.id).map((p) => ({ ...p, albumId: null }));
    if (inAlbum.length) await db.putMany("photos", inAlbum);
    await db.delete("albums", a.id);
    setFilter("all");
  };

  const chip = (id: string, label: string) => (
    <button key={id} className="chip shrink-0" aria-pressed={filter === id} onClick={() => setFilter(id)}>
      {label}
    </button>
  );

  return (
    <AppWindow
      title="Memories"
      subtitle="for the days worth keeping"
      icon="📸"
      width="sm:max-w-5xl"
      headerActions={
        <button className="btn-soft btn-primary text-sm" onClick={() => fileInput.current?.click()} disabled={!!busy}>
          ＋ <span className="max-sm:hidden">Add photos</span>
        </button>
      }
    >
      <input ref={fileInput} type="file" accept={IMAGE_ACCEPT} multiple hidden onChange={(e) => e.target.files && upload(e.target.files).finally(() => (e.target.value = ""))} />

      <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-brown/10 px-4 py-2.5 sm:px-6">
        {chip("all", "All")}
        {chip("pinned", "📌 On the wall")}
        {albums.map((a) => chip(a.id, a.name))}
        {albums.length > 0 && chip("none", "No album")}
        {newAlbum === null ? (
          <button className="chip shrink-0 border-dashed" onClick={() => setNewAlbum("")}>
            ＋ Album
          </button>
        ) : (
          <form
            className="flex shrink-0 items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              void createAlbum();
            }}
          >
            <input autoFocus value={newAlbum} onChange={(e) => setNewAlbum(e.target.value)} onBlur={() => void createAlbum()} placeholder="Album name" className="field w-36 py-1 text-sm" maxLength={40} />
          </form>
        )}
        {currentAlbum && (
          <span className="ml-auto flex shrink-0 gap-1">
            <button className="chip" onClick={() => renameAlbum(currentAlbum)}>
              Rename
            </button>
            <button className="chip" onClick={() => deleteAlbum(currentAlbum)}>
              Delete album
            </button>
          </span>
        )}
      </div>

      <div
        className={`soft-scroll relative min-h-0 flex-1 overflow-y-auto p-4 sm:min-h-[60dvh] sm:p-6 ${dragOver ? "bg-pink/15" : ""}`}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (e.dataTransfer.files.length) void upload(e.dataTransfer.files);
        }}
      >
        <div className="mb-4 space-y-2">
          {busy && (
            <Notice>
              Tucking away your photos… {busy.done} of {busy.total}
            </Notice>
          )}
          {errors.length > 0 && (
            <Notice tone="error" onDismiss={() => setErrors([])}>
              <ul className="space-y-1">
                {errors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            </Notice>
          )}
        </div>

        {photos === null ? (
          <p className="py-16 text-center text-ink/50">Opening your memories…</p>
        ) : shown.length === 0 ? (
          <div className="flex flex-col items-center gap-4 py-14 text-center">
            <div className="text-5xl">🖼️</div>
            <p className="max-w-md font-hand text-2xl leading-snug text-ink/75">
              {filter === "pinned" ? "Pin a favourite photo and it will hang on the walls of the Memory House." : "A memory waits here. Add photos of the things you make, the places you love, and the little moments."}
            </p>
            {filter !== "pinned" && (
              <button className="btn-soft btn-primary" onClick={() => fileInput.current?.click()}>
                ＋ Add photos
              </button>
            )}
            <p className="text-xs text-ink/50">You can also drag photos here. JPG, PNG, WebP and GIF work everywhere.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-5 gap-y-7 sm:grid-cols-3 lg:grid-cols-5">
            {shown.map((p) => (
              <Thumb key={p.id} p={p} onOpen={() => setOpenId(p.id)} />
            ))}
          </div>
        )}
        <p className="mt-8 text-center text-[11px] text-ink/45">Your photos are stored only in this browser on this device. Use Settings › Backup to keep a copy.</p>
      </div>

      {current && (
        <Lightbox
          onClose={() => setOpenId(null)}
          onPrev={index > 0 ? () => setOpenId(shown[index - 1].id) : undefined}
          onNext={index >= 0 && index < shown.length - 1 ? () => setOpenId(shown[index + 1].id) : undefined}
          footer={
            <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
              <div className="space-y-2">
                <input
                  key={`c-${current.id}`}
                  defaultValue={current.caption}
                  onBlur={(e) => e.target.value !== current.caption && update(current, { caption: e.target.value.slice(0, 200) })}
                  onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                  placeholder="Add a caption…"
                  className="w-full bg-transparent font-hand text-2xl text-ink outline-none placeholder:text-ink/35 focus:underline"
                  aria-label="Caption"
                  maxLength={200}
                />
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <input type="date" value={current.date} onChange={(e) => update(current, { date: e.target.value })} className="field w-auto py-1 text-xs" aria-label="Date" />
                  <select value={current.albumId ?? ""} onChange={(e) => update(current, { albumId: e.target.value || null })} className="field w-auto py-1 text-xs" aria-label="Album">
                    <option value="">No album</option>
                    {albums.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                <button className="btn-soft text-sm" onClick={() => togglePin(current)} aria-pressed={current.pinned}>
                  {current.pinned ? "📌 Unpin" : "📌 Pin to wall"}
                </button>
                <button className="btn-soft btn-icon text-sm" onClick={() => move(current, -1)} disabled={index <= 0} title="Move earlier" aria-label="Move earlier">
                  ←
                </button>
                <button className="btn-soft btn-icon text-sm" onClick={() => move(current, 1)} disabled={index < 0 || index >= shown.length - 1} title="Move later" aria-label="Move later">
                  →
                </button>
                <button
                  className="btn-soft btn-icon text-sm"
                  onClick={() => downloadBlob(current.blob, current.fileName || `${safeFileName(current.caption, "memory")}.${extensionFor(current.mimeType)}`)}
                  title="Download"
                  aria-label="Download"
                >
                  ⬇
                </button>
                <button className="btn-soft btn-icon text-sm" onClick={() => remove(current)} title="Delete" aria-label="Delete">
                  🗑
                </button>
              </div>
            </div>
          }
        >
          <FullPhoto p={current} />
        </Lightbox>
      )}
      {dialog}
    </AppWindow>
  );
}
