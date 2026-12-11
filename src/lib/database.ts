/**
 * Local-only persistence with IndexedDB. Everything stays on this device:
 * there is no server, no sync and no analytics. A tiny typed wrapper (no
 * dependency) plus change events so the 3D world can react to new data.
 */
import type { YouTubeRef } from "./youtube";

export interface Painting {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  width: number;
  height: number;
  blob: Blob;
  thumb: Blob;
}

export interface JournalEntry {
  id: string;
  title: string;
  body: string;
  createdAt: number;
  updatedAt: number;
}

export interface Photo {
  id: string;
  blob: Blob;
  thumb: Blob;
  caption: string;
  /** yyyy-mm-dd, chosen by the user. */
  date: string;
  albumId: string | null;
  order: number;
  pinned: boolean;
  createdAt: number;
  fileName: string;
  mimeType: string;
}

export interface Album {
  id: string;
  name: string;
  createdAt: number;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  /** Uploaded audio, a direct link to an audio file, or a YouTube / YouTube Music song or playlist. */
  blob?: Blob;
  url?: string;
  youtube?: YouTubeRef & {
    /** The title was a placeholder: fill it in from YouTube the first time it plays. */
    autoTitle?: boolean;
  };
  artwork?: Blob;
  mimeType?: string;
  order: number;
  createdAt: number;
}

export interface KV {
  key: string;
  value: unknown;
}

export interface Stores {
  paintings: Painting;
  journal: JournalEntry;
  photos: Photo;
  albums: Album;
  tracks: Track;
  kv: KV;
}
export type StoreName = keyof Stores;

const DB_NAME = "a-little-world";
const DB_VERSION = 1;
const STORES: Record<StoreName, string> = {
  paintings: "id",
  journal: "id",
  photos: "id",
  albums: "id",
  tracks: "id",
  kv: "key",
};

export class StorageError extends Error {
  constructor(
    message: string,
    public readonly kind: "quota" | "unavailable" | "unknown",
  ) {
    super(message);
  }
}

function friendly(err: unknown): StorageError {
  const name = (err as DOMException)?.name;
  if (name === "QuotaExceededError") {
    return new StorageError("Your device is running out of space for this little world. Try exporting a backup and removing a few large photos or songs.", "quota");
  }
  if (name === "InvalidStateError" || name === "SecurityError") {
    return new StorageError("Saving isn't available in this browser mode (private browsing can block it).", "unavailable");
  }
  return new StorageError("Something went wrong while saving. Please try again.", "unknown");
}

let dbPromise: Promise<IDBDatabase> | null = null;

export function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new StorageError("This browser can't store things locally.", "unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const [name, keyPath] of Object.entries(STORES)) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(friendly(req.error));
    };
    req.onblocked = () => reject(new StorageError("Please close other tabs of this world and try again.", "unavailable"));
  });
  return dbPromise;
}

function run<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        let tx: IDBTransaction;
        try {
          tx = db.transaction(store, mode);
        } catch (e) {
          reject(friendly(e));
          return;
        }
        const s = tx.objectStore(store);
        let result: T;
        const req = fn(s);
        if (req) req.onsuccess = () => (result = req.result);
        tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(friendly(tx.error));
        tx.onabort = () => reject(friendly(tx.error));
      }),
  );
}

// ------------------------------------------------------------------ change events
type Listener = () => void;
const listeners = new Map<StoreName, Set<Listener>>();

export function onDbChange(store: StoreName, fn: Listener) {
  if (!listeners.has(store)) listeners.set(store, new Set());
  listeners.get(store)!.add(fn);
  return () => listeners.get(store)?.delete(fn);
}
function emit(store: StoreName) {
  listeners.get(store)?.forEach((fn) => fn());
}

// ------------------------------------------------------------------ API
export const db = {
  getAll<S extends StoreName>(store: S): Promise<Stores[S][]> {
    return run<Stores[S][]>(store, "readonly", (s) => s.getAll() as IDBRequest<Stores[S][]>);
  },
  get<S extends StoreName>(store: S, key: string): Promise<Stores[S] | undefined> {
    return run<Stores[S] | undefined>(store, "readonly", (s) => s.get(key) as IDBRequest<Stores[S] | undefined>);
  },
  async put<S extends StoreName>(store: S, value: Stores[S]): Promise<void> {
    await run(store, "readwrite", (s) => s.put(value));
    emit(store);
  },
  async putMany<S extends StoreName>(store: S, values: Stores[S][]): Promise<void> {
    await run(store, "readwrite", (s) => {
      values.forEach((v) => s.put(v));
    });
    emit(store);
  },
  async delete(store: StoreName, key: string): Promise<void> {
    await run(store, "readwrite", (s) => s.delete(key));
    emit(store);
  },
  async clear(store: StoreName): Promise<void> {
    await run(store, "readwrite", (s) => s.clear());
    emit(store);
  },
  async getKV<T>(key: string, fallback: T): Promise<T> {
    try {
      const row = await db.get("kv", key);
      return row ? (row.value as T) : fallback;
    } catch {
      return fallback;
    }
  },
  setKV(key: string, value: unknown) {
    return db.put("kv", { key, value });
  },
};

export function uid() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
