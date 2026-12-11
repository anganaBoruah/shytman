"use client";
/** Load IndexedDB data and turn image blobs into textures for the 3D rooms. */
import { useEffect, useState } from "react";
import * as THREE from "three";
import { db, onDbChange, type StoreName, type Stores } from "@/lib/database";

/** Live list from a store; refreshes whenever that store changes. */
export function useDbList<S extends StoreName>(store: S): Stores[S][] | null {
  const [items, setItems] = useState<Stores[S][] | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      db
        .getAll(store)
        .then((rows) => alive && setItems(rows))
        .catch(() => alive && setItems([]));
    load();
    const off = onDbChange(store, load);
    return () => {
      alive = false;
      off();
    };
  }, [store]);
  return items;
}

export interface BlobTexture {
  id: string;
  texture: THREE.Texture;
  aspect: number;
}

/** Create textures for a list of blobs (disposed automatically when the list changes). */
export function useBlobTextures(entries: Array<{ id: string; blob: Blob }>): BlobTexture[] {
  const [textures, setTextures] = useState<BlobTexture[]>([]);
  const key = entries.map((e) => e.id).join("|");
  useEffect(() => {
    let alive = true;
    const made: THREE.Texture[] = [];
    Promise.all(
      entries.map(async (e) => {
        const bmp = await createImageBitmap(e.blob);
        const tex = new THREE.Texture(bmp as unknown as HTMLImageElement);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        tex.needsUpdate = true;
        made.push(tex);
        return { id: e.id, texture: tex, aspect: bmp.width / bmp.height };
      }),
    )
      .then((list) => alive && setTextures(list))
      .catch(() => alive && setTextures([]));
    return () => {
      alive = false;
      made.forEach((t) => t.dispose());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return textures;
}
