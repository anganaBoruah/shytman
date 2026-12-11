/** Image helpers: decode uploads safely, resize, and make thumbnails. */

export const MAX_IMAGE_BYTES = 30 * 1024 * 1024;
export const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp,image/gif,image/avif,image/heic,image/heif,.heic,.heif";

export class ImageError extends Error {}

/** Decode an uploaded image (respecting EXIF orientation), with friendly errors. */
export async function decodeImage(file: Blob & { name?: string }): Promise<ImageBitmap | HTMLImageElement> {
  const name = file.name ?? "this file";
  if (file.size > MAX_IMAGE_BYTES) {
    throw new ImageError(`"${name}" is a bit too large (over 30 MB). Try a smaller copy of the photo.`);
  }
  if (file.type && !file.type.startsWith("image/")) {
    throw new ImageError(`"${name}" doesn't look like a photo. Try a JPG, PNG, WebP or GIF.`);
  }
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // Safari can decode some formats (like HEIC) through <img> but not createImageBitmap
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.decoding = "async";
      img.src = url;
      await img.decode();
      return img;
    } catch {
      const heic = /\.(heic|heif)$/i.test(name) || /hei[cf]/i.test(file.type);
      throw new ImageError(
        heic
          ? `"${name}" is a HEIC photo, which this browser can't open. Try exporting it as JPG first (on iPhone: Settings › Camera › Formats › Most Compatible).`
          : `"${name}" couldn't be opened. It may be damaged or in a format this browser doesn't support.`,
      );
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

export function sourceSize(src: CanvasImageSource): { w: number; h: number } {
  if (src instanceof HTMLImageElement) return { w: src.naturalWidth, h: src.naturalHeight };
  if (src instanceof HTMLCanvasElement) return { w: src.width, h: src.height };
  const s = src as ImageBitmap;
  return { w: s.width, h: s.height };
}

export function canvasToBlob(canvas: HTMLCanvasElement, type = "image/png", quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new ImageError("The image couldn't be saved."))), type, quality),
  );
}

/** Scale an image so its longest side is at most `maxSide`, then encode. */
export async function resizeToBlob(src: CanvasImageSource, maxSide: number, type = "image/jpeg", quality = 0.88): Promise<{ blob: Blob; width: number; height: number }> {
  const { w, h } = sourceSize(src);
  const k = Math.min(1, maxSide / Math.max(w, h));
  const width = Math.max(1, Math.round(w * k));
  const height = Math.max(1, Math.round(h * k));
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  if (type === "image/jpeg") {
    // JPEG has no transparency: put transparent areas on soft paper, not black
    ctx.fillStyle = "#fffdf8";
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(src, 0, 0, width, height);
  const blob = await canvasToBlob(c, type, quality);
  return { blob, width, height };
}

export function safeFileName(name: string, fallback = "untitled") {
  const s = name
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .toLowerCase()
    .slice(0, 60);
  return s || fallback;
}

export function extensionFor(mime: string) {
  return ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif" } as Record<string, string>)[mime] ?? "jpg";
}
