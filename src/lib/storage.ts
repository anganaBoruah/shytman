/**
 * Storage transparency + backups: how much space is used, asking the browser
 * to keep data, and exporting/importing everything as one JSON file.
 * Backups are files the user saves themselves; nothing is uploaded anywhere.
 */
import { db, type StoreName, type Stores } from "./database";

export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  if (typeof navigator === "undefined" || !navigator.storage?.estimate) return null;
  const e = await navigator.storage.estimate();
  return { usage: e.usage ?? 0, quota: e.quota ?? 0 };
}

export async function requestPersistence(): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.storage?.persist) return false;
  if (await navigator.storage.persisted?.()) return true;
  return navigator.storage.persist();
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });
}

async function dataUrlToBlob(url: string): Promise<Blob> {
  const res = await fetch(url);
  return res.blob();
}

const BLOB_MARK = "__blob__";

async function encode(value: unknown): Promise<unknown> {
  if (value instanceof Blob) return { [BLOB_MARK]: await blobToDataUrl(value) };
  if (Array.isArray(value)) return Promise.all(value.map(encode));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = await encode(v);
    return out;
  }
  return value;
}

async function decode(value: unknown): Promise<unknown> {
  if (value && typeof value === "object" && BLOB_MARK in (value as Record<string, unknown>)) {
    return dataUrlToBlob((value as Record<string, string>)[BLOB_MARK]);
  }
  if (Array.isArray(value)) return Promise.all(value.map(decode));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = await decode(v);
    return out;
  }
  return value;
}

export const BACKUP_STORES: StoreName[] = ["paintings", "journal", "photos", "albums", "tracks", "kv"];

/** Export chosen stores (default: everything) into a single downloadable JSON file. */
export async function exportBackup(stores: StoreName[] = BACKUP_STORES): Promise<Blob> {
  const data: Record<string, unknown> = {};
  for (const s of stores) data[s] = await encode(await db.getAll(s));
  const payload = { app: "a-little-world", version: 1, exportedAt: new Date().toISOString(), data };
  return new Blob([JSON.stringify(payload)], { type: "application/json" });
}

/** Restore from a backup file. Existing items with the same id are replaced; others are kept. */
export async function importBackup(file: File): Promise<{ counts: Record<string, number> }> {
  let parsed: { app?: string; data?: Record<string, unknown[]> };
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error("That file doesn't look like a backup from this little world.");
  }
  if (parsed.app !== "a-little-world" || !parsed.data) throw new Error("That file doesn't look like a backup from this little world.");
  const counts: Record<string, number> = {};
  for (const s of BACKUP_STORES) {
    const rows = parsed.data[s];
    if (!Array.isArray(rows)) continue;
    const decoded = (await decode(rows)) as Stores[typeof s][];
    await db.putMany(s, decoded);
    counts[s] = decoded.length;
  }
  return { counts };
}

/** Trigger a browser download of a blob. */
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function dateStamp() {
  return new Date().toISOString().slice(0, 10);
}
