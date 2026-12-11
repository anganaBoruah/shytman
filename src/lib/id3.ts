/**
 * Minimal ID3v2 reader for title, artist and embedded cover art (APIC/PIC).
 * Only reads the tag at the start of the file; anything unusual is skipped.
 */
export interface AudioTags {
  title?: string;
  artist?: string;
  picture?: Blob;
}

const synchsafe = (b: Uint8Array, o: number) => (b[o] << 21) | (b[o + 1] << 14) | (b[o + 2] << 7) | b[o + 3];
const be32 = (b: Uint8Array, o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
const be24 = (b: Uint8Array, o: number) => (b[o] << 16) | (b[o + 1] << 8) | b[o + 2];

function decodeText(enc: number, bytes: Uint8Array) {
  // encoding 1 is UTF-16 with a byte-order mark
  const bigEndianBom = enc === 1 && bytes[0] === 0xfe && bytes[1] === 0xff;
  const label = enc === 0 ? "latin1" : enc === 1 ? (bigEndianBom ? "utf-16be" : "utf-16le") : enc === 2 ? "utf-16be" : "utf-8";
  try {
    return new TextDecoder(label).decode(bytes).replace(/\0+$/g, "").replace(/\0/g, " / ").trim();
  } catch {
    return "";
  }
}

/** Index just past a terminator (single 0 byte, or 00 00 on an even boundary for UTF-16). */
function skipTerminated(b: Uint8Array, start: number, wide: boolean) {
  if (!wide) {
    let i = start;
    while (i < b.length && b[i] !== 0) i++;
    return i + 1;
  }
  let i = start;
  while (i + 1 < b.length && !(b[i] === 0 && b[i + 1] === 0)) i += 2;
  return i + 2;
}

export async function readAudioTags(file: Blob): Promise<AudioTags> {
  try {
    const head = new Uint8Array(await file.slice(0, 10).arrayBuffer());
    if (head[0] !== 0x49 || head[1] !== 0x44 || head[2] !== 0x33) return {}; // "ID3"
    const major = head[3];
    const flags = head[5];
    if (flags & 0x80) return {}; // whole-tag unsynchronisation: rare, skip
    const size = synchsafe(head, 6);
    if (size <= 0 || size > 20 * 1024 * 1024) return {};
    const b = new Uint8Array(await file.slice(10, 10 + size).arrayBuffer());
    let o = 0;
    if (flags & 0x40 && major >= 3) {
      // extended header
      o += major === 4 ? synchsafe(b, 0) : be32(b, 0) + 4;
    }
    const tags: AudioTags = {};
    const v22 = major === 2;
    const headerLen = v22 ? 6 : 10;
    while (o + headerLen <= b.length) {
      const id = String.fromCharCode(...b.subarray(o, o + (v22 ? 3 : 4)));
      if (!/^[A-Z0-9]{3,4}$/.test(id)) break; // padding
      const len = v22 ? be24(b, o + 3) : major === 4 ? synchsafe(b, o + 4) : be32(b, o + 4);
      const body = b.subarray(o + headerLen, o + headerLen + len);
      o += headerLen + len;
      if (len <= 0 || body.length < len) break;
      if (id === "TIT2" || id === "TT2") tags.title = decodeText(body[0], body.subarray(1));
      else if (id === "TPE1" || id === "TP1") tags.artist = decodeText(body[0], body.subarray(1));
      else if ((id === "APIC" || id === "PIC") && !tags.picture) {
        const enc = body[0];
        let p = 1;
        let mime: string;
        if (v22) {
          const fmt = String.fromCharCode(...body.subarray(1, 4)).toLowerCase();
          mime = fmt === "png" ? "image/png" : "image/jpeg";
          p = 4;
        } else {
          const end = skipTerminated(body, 1, false);
          mime = new TextDecoder("latin1").decode(body.subarray(1, end - 1)) || "image/jpeg";
          p = end;
        }
        p += 1; // picture type
        p = skipTerminated(body, p, enc === 1 || enc === 2);
        if (!mime.includes("/")) mime = `image/${mime.toLowerCase() === "png" ? "png" : "jpeg"}`;
        if (p < body.length) tags.picture = new Blob([body.slice(p)], { type: mime });
      }
    }
    return tags;
  } catch {
    return {};
  }
}
