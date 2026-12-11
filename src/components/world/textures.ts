/** Hand-painted-looking textures drawn into canvases (no image assets needed). */
import * as THREE from "three";
import { mulberry32 } from "@/lib/math";

const cache = new Map<string, THREE.CanvasTexture>();

function finish(c: HTMLCanvasElement, key: string, repeat: [number, number]) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.repeat.set(...repeat);
  cache.set(key, t);
  return t;
}

function shade(hex: string, amt: number) {
  const c = new THREE.Color(hex);
  c.offsetHSL(0, 0, amt);
  return `#${c.getHexString()}`;
}

/** Soft plaster with gentle mottling. */
export function plasterTexture(color: string, repeat: [number, number] = [2, 2]) {
  const key = `plaster-${color}-${repeat}`;
  if (cache.has(key)) return cache.get(key)!;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 256, 256);
  const rand = mulberry32(color.length * 31);
  for (let i = 0; i < 120; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 10 + rand() * 40;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const tint = rand() < 0.5 ? "255,255,255" : "120,90,60";
    g.addColorStop(0, `rgba(${tint},${0.03 + rand() * 0.04})`);
    g.addColorStop(1, `rgba(${tint},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return finish(c, key, repeat);
}

/** Rows of rounded shingles. */
export function shingleTexture(color: string, repeat: [number, number] = [3, 3]) {
  const key = `shingle-${color}-${repeat}`;
  if (cache.has(key)) return cache.get(key)!;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = shade(color, -0.08);
  ctx.fillRect(0, 0, 256, 256);
  const rand = mulberry32(7 + color.length);
  const rowH = 32;
  const w = 32;
  for (let row = 0; row < 256 / rowH + 1; row++) {
    const off = row % 2 ? w / 2 : 0;
    for (let col = -1; col < 256 / w + 1; col++) {
      const x = col * w + off;
      const y = row * rowH;
      ctx.fillStyle = shade(color, (rand() - 0.5) * 0.08);
      ctx.beginPath();
      ctx.moveTo(x + 1, y);
      ctx.lineTo(x + w - 1, y);
      ctx.lineTo(x + w - 1, y + rowH * 0.7);
      ctx.quadraticCurveTo(x + w / 2, y + rowH * 1.25, x + 1, y + rowH * 0.7);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(60,30,20,0.18)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  return finish(c, key, repeat);
}

/** Thatch: streaky straw. */
export function thatchTexture(color: string, repeat: [number, number] = [4, 2]) {
  const key = `thatch-${color}-${repeat}`;
  if (cache.has(key)) return cache.get(key)!;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 256, 256);
  const rand = mulberry32(99);
  for (let i = 0; i < 1400; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    ctx.strokeStyle = rand() < 0.5 ? `rgba(255,240,200,${0.1 + rand() * 0.15})` : `rgba(90,60,30,${0.08 + rand() * 0.12})`;
    ctx.lineWidth = 1 + rand();
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 4, y + 12 + rand() * 18);
    ctx.stroke();
  }
  for (let y = 0; y < 256; y += 42) {
    ctx.fillStyle = "rgba(90,60,30,0.12)";
    ctx.fillRect(0, y, 256, 4);
  }
  return finish(c, key, repeat);
}

/** Irregular fieldstone wall. */
export function stoneWallTexture(color: string, repeat: [number, number] = [2, 2]) {
  const key = `stone-${color}-${repeat}`;
  if (cache.has(key)) return cache.get(key)!;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = shade(color, -0.18);
  ctx.fillRect(0, 0, 256, 256);
  const rand = mulberry32(13);
  let y = 0;
  while (y < 256) {
    const h = 26 + rand() * 18;
    let x = -rand() * 30;
    while (x < 256) {
      const w = 34 + rand() * 40;
      ctx.fillStyle = shade(color, (rand() - 0.5) * 0.12);
      const r = 8;
      ctx.beginPath();
      ctx.roundRect(x + 2, y + 2, w - 4, h - 4, r);
      ctx.fill();
      x += w;
    }
    y += h;
  }
  return finish(c, key, repeat);
}

/** Horizontal painted planks. */
export function plankTexture(color: string, repeat: [number, number] = [1, 3]) {
  const key = `plank-${color}-${repeat}`;
  if (cache.has(key)) return cache.get(key)!;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 256, 256);
  const rand = mulberry32(3);
  for (let y = 0; y < 256; y += 32) {
    ctx.fillStyle = shade(color, (rand() - 0.5) * 0.06);
    ctx.fillRect(0, y, 256, 30);
    ctx.fillStyle = "rgba(40,30,30,0.22)";
    ctx.fillRect(0, y + 30, 256, 2);
    for (let i = 0; i < 6; i++) {
      ctx.strokeStyle = `rgba(80,60,50,${0.05 + rand() * 0.05})`;
      ctx.beginPath();
      const yy = y + 4 + rand() * 22;
      ctx.moveTo(0, yy);
      ctx.bezierCurveTo(80, yy + 3, 160, yy - 3, 256, yy + 1);
      ctx.stroke();
    }
  }
  return finish(c, key, repeat);
}

/** Wooden floorboards (for interiors). */
export function floorTexture(color: string, repeat: [number, number] = [4, 4]) {
  const key = `floor-${color}-${repeat}`;
  if (cache.has(key)) return cache.get(key)!;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d")!;
  const rand = mulberry32(17);
  for (let x = 0; x < 256; x += 32) {
    let y = -rand() * 128;
    while (y < 256) {
      const len = 90 + rand() * 120;
      ctx.fillStyle = shade(color, (rand() - 0.5) * 0.1);
      ctx.fillRect(x, y, 31, len);
      ctx.fillStyle = "rgba(40,25,15,0.3)";
      ctx.fillRect(x, y + len - 1, 31, 2);
      for (let i = 0; i < 5; i++) {
        ctx.strokeStyle = `rgba(60,40,25,${0.06 + rand() * 0.06})`;
        ctx.beginPath();
        const xx = x + 3 + rand() * 25;
        ctx.moveTo(xx, y);
        ctx.bezierCurveTo(xx + 3, y + len / 3, xx - 3, y + (2 * len) / 3, xx + 1, y + len);
        ctx.stroke();
      }
      y += len;
    }
    ctx.fillStyle = "rgba(40,25,15,0.35)";
    ctx.fillRect(x + 31, 0, 1, 256);
  }
  return finish(c, key, repeat);
}

/**
 * Weathered outdoor timber, grain running along v. Tiles; meant for UVs in
 * metres (one tile is 0.5 m across and 1 m along the grain).
 */
export function weatheredWoodTexture(color: string) {
  const key = `weathered-${color}`;
  if (cache.has(key)) return cache.get(key)!;
  const W = 128;
  const H = 512;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, W, H);
  const rand = mulberry32(29);
  // long grain lines, wavering, light and dark, wrapping across the seam
  for (let i = 0; i < 70; i++) {
    const x = rand() * W;
    const dark = rand() < 0.6;
    ctx.strokeStyle = dark ? `rgba(60,42,28,${0.08 + rand() * 0.14})` : `rgba(235,220,200,${0.05 + rand() * 0.08})`;
    ctx.lineWidth = 0.6 + rand() * 1.6;
    for (const ox of [0, -W, W]) {
      ctx.beginPath();
      ctx.moveTo(x + ox, 0);
      const wob = 2 + rand() * 5;
      for (let y = 0; y <= H; y += 32) ctx.lineTo(x + ox + Math.sin(y * 0.02 + i) * wob, y);
      ctx.stroke();
    }
  }
  // weathering: silvery blotches and fine checks
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(190,185,175,${0.04 + rand() * 0.06})`;
    const x = rand() * W;
    const y = rand() * H;
    ctx.beginPath();
    ctx.ellipse(x, y, 4 + rand() * 14, 20 + rand() * 60, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 26; i++) {
    ctx.strokeStyle = "rgba(35,24,16,0.35)";
    ctx.lineWidth = 0.8;
    const x = rand() * W;
    const y = rand() * H;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 2, y + 10 + rand() * 40);
    ctx.stroke();
  }
  // a couple of knots
  for (let i = 0; i < 3; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const g = ctx.createRadialGradient(x, y, 0, x, y, 7);
    g.addColorStop(0, "rgba(50,32,20,0.7)");
    g.addColorStop(1, "rgba(50,32,20,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, 5, 9, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  return finish(c, key, [2, 1]);
}

/*
 * Ground detail. These are multipliers, not colours: mid-grey (128) leaves the
 * ground's own colour as it is, lighter or darker shades it, and a tint shifts
 * its hue. They are stored linear (no sRGB decode), so 128 reads as 0.5 and the
 * terrain shader doubles it. Each tiles seamlessly.
 */

function detailCanvas(size: number) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "rgb(128,128,128)";
  ctx.fillRect(0, 0, size, size);
  return { c, ctx };
}

/** Draw `fn` at (x, y) and at its wrapped copies, so marks near an edge tile. */
function wrapped(size: number, x: number, y: number, pad: number, fn: (x: number, y: number) => void) {
  for (const ox of [-size, 0, size]) {
    for (const oy of [-size, 0, size]) {
      const px = x + ox;
      const py = y + oy;
      if (px < -pad || px > size + pad || py < -pad || py > size + pad) continue;
      fn(px, py);
    }
  }
}

/** Fine per-pixel grain, wrapped: lumpiness of soil or the speckle of stone. */
function addGrain(ctx: CanvasRenderingContext2D, size: number, amount: number, seed: number) {
  const img = ctx.getImageData(0, 0, size, size);
  const rand = mulberry32(seed);
  for (let i = 0; i < size * size; i++) {
    const g = (rand() - 0.5) * amount;
    img.data[i * 4] += g;
    img.data[i * 4 + 1] += g;
    img.data[i * 4 + 2] += g;
  }
  ctx.putImageData(img, 0, 0);
}

function finishDetail(c: HTMLCanvasElement, key: string) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 8;
  cache.set(key, t);
  return t;
}

/** Grass seen from above: a dense mat of short blades, sunlit tips, dark gaps between tufts. */
export function grassDetailTexture() {
  const key = "detail-grass";
  if (cache.has(key)) return cache.get(key)!;
  const S = 512;
  const { c, ctx } = detailCanvas(S);
  const rand = mulberry32(71);
  // soft clumping: darker hollows and brighter tufts
  for (let i = 0; i < 90; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const r = 18 + rand() * 50;
    const dark = rand() < 0.55;
    wrapped(S, x, y, r, (px, py) => {
      const g = ctx.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, dark ? "rgba(70,80,60,0.22)" : "rgba(190,190,150,0.16)");
      g.addColorStop(1, "rgba(128,128,128,0)");
      ctx.fillStyle = g;
      ctx.fillRect(px - r, py - r, r * 2, r * 2);
    });
  }
  // blades: short strokes, mostly in tufts, dark at the root and lit at the tip
  for (let i = 0; i < 14000; i++) {
    const tuft = rand() < 0.7;
    const x = rand() * S;
    const y = rand() * S;
    const len = 5 + rand() * 11;
    const a = tuft ? -Math.PI / 2 + (rand() - 0.5) * 1.6 : rand() * Math.PI * 2;
    const tone = rand();
    // greener, yellower or darker than the base, never far from it
    const col =
      tone < 0.45
        ? `rgba(${100 + rand() * 30},${140 + rand() * 30},${90 + rand() * 25},0.55)`
        : tone < 0.75
          ? `rgba(${165 + rand() * 30},${160 + rand() * 25},${100 + rand() * 20},0.5)`
          : `rgba(${60 + rand() * 25},${85 + rand() * 25},${60 + rand() * 20},0.6)`;
    ctx.strokeStyle = col;
    ctx.lineWidth = 0.8 + rand() * 1.2;
    ctx.lineCap = "round";
    wrapped(S, x, y, len, (px, py) => {
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.quadraticCurveTo(px + Math.cos(a) * len * 0.5 + (rand() - 0.5) * 3, py + Math.sin(a) * len * 0.5, px + Math.cos(a) * len, py + Math.sin(a) * len);
      ctx.stroke();
    });
  }
  // the odd dry blade and clover leaf
  for (let i = 0; i < 260; i++) {
    const x = rand() * S;
    const y = rand() * S;
    if (rand() < 0.6) {
      ctx.fillStyle = `rgba(${90 + rand() * 20},${135 + rand() * 20},${85 + rand() * 15},0.7)`;
      wrapped(S, x, y, 6, (px, py) => {
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(px + Math.cos(a) * 2.2, py + Math.sin(a) * 2.2, 2.1, 0, Math.PI * 2);
          ctx.fill();
        }
      });
    } else {
      ctx.strokeStyle = "rgba(200,180,120,0.55)";
      ctx.lineWidth = 1;
      const a = rand() * Math.PI * 2;
      wrapped(S, x, y, 14, (px, py) => {
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + Math.cos(a) * 12, py + Math.sin(a) * 12);
        ctx.stroke();
      });
    }
  }
  addGrain(ctx, S, 14, 72);
  return finishDetail(c, key);
}

/** Trodden earth and gravel: packed dirt with grit, small stones lit from above with a shadow under. */
export function gravelDetailTexture() {
  const key = "detail-gravel";
  if (cache.has(key)) return cache.get(key)!;
  const S = 512;
  const { c, ctx } = detailCanvas(S);
  const rand = mulberry32(73);
  for (let i = 0; i < 70; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const r = 20 + rand() * 60;
    const dark = rand() < 0.5;
    wrapped(S, x, y, r, (px, py) => {
      const g = ctx.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, dark ? "rgba(95,85,72,0.2)" : "rgba(170,160,145,0.18)");
      g.addColorStop(1, "rgba(128,128,128,0)");
      ctx.fillStyle = g;
      ctx.fillRect(px - r, py - r, r * 2, r * 2);
    });
  }
  for (let i = 0; i < 2600; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const r = 1.2 + Math.pow(rand(), 2.5) * 6;
    const rot = rand() * Math.PI;
    const squash = 0.55 + rand() * 0.4;
    const v = 120 + rand() * 70;
    const warm = rand() * 14;
    wrapped(S, x, y, r * 2, (px, py) => {
      // shadow, offset down-right, then the stone, then a highlight on its upper edge
      ctx.fillStyle = "rgba(55,48,40,0.45)";
      ctx.beginPath();
      ctx.ellipse(px + r * 0.25, py + r * 0.3, r * 1.05, r * squash * 1.05, rot, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgb(${v + warm},${v + warm * 0.4},${v - warm * 0.3})`;
      ctx.beginPath();
      ctx.ellipse(px, py, r, r * squash, rot, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(235,230,220,0.35)";
      ctx.beginPath();
      ctx.ellipse(px - r * 0.25, py - r * 0.25, r * 0.45, r * squash * 0.35, rot, 0, Math.PI * 2);
      ctx.fill();
    });
  }
  addGrain(ctx, S, 34, 74);
  return finishDetail(c, key);
}

/** Old flagstones in running courses: each stone its own shade, worn edges, dark joints with grit. */
export function pavingDetailTexture() {
  const key = "detail-paving";
  if (cache.has(key)) return cache.get(key)!;
  const S = 512;
  const { c, ctx } = detailCanvas(S);
  const rand = mulberry32(79);
  ctx.fillStyle = "rgb(78,74,68)";
  ctx.fillRect(0, 0, S, S);
  // courses of varying height that add up to the tile, stones of varying length that fill each course
  const heights: number[] = [];
  {
    let left = S;
    while (left > 0) {
      const h = Math.min(left, 70 + Math.floor(rand() * 60));
      heights.push(left - h < 50 ? left : h);
      left -= heights[heights.length - 1];
    }
  }
  let y = 0;
  for (const h of heights) {
    const widths: number[] = [];
    let left = S;
    while (left > 0) {
      const w = 80 + Math.floor(rand() * 110);
      widths.push(left - w < 60 ? left : w);
      left -= widths[widths.length - 1];
    }
    let x = rand() * S;
    for (const w of widths) {
      const v = 112 + rand() * 40;
      const warm = (rand() - 0.4) * 16;
      const corner = 7 + rand() * 6;
      // a stone running off the right edge carries on at the left
      for (const px of [x, x - S]) {
        if (px + w < 0 || px > S) continue;
        ctx.fillStyle = `rgb(${v + warm},${v + warm * 0.3},${v - warm * 0.4})`;
        ctx.beginPath();
        ctx.roundRect(px + 3, y + 3, w - 6, h - 6, corner);
        ctx.fill();
        // wear: a lighter middle, darker edges
        const g = ctx.createRadialGradient(px + w / 2, y + h / 2, 4, px + w / 2, y + h / 2, Math.max(w, h) * 0.65);
        g.addColorStop(0, "rgba(220,215,205,0.12)");
        g.addColorStop(1, "rgba(60,55,50,0.18)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.roundRect(px + 3, y + 3, w - 6, h - 6, corner);
        ctx.fill();
      }
      x = (x + w) % S;
    }
    y += h;
  }
  // lichen spots and stains
  for (let i = 0; i < 160; i++) {
    const x = rand() * S;
    const yy = rand() * S;
    const r = 1.5 + rand() * 5;
    ctx.fillStyle = rand() < 0.5 ? "rgba(185,190,150,0.35)" : "rgba(70,65,55,0.25)";
    wrapped(S, x, yy, r, (px, py) => {
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }
  addGrain(ctx, S, 28, 80);
  return finishDetail(c, key);
}

/** Dark, crumbly garden soil with clods and the odd small stone. One tile per metre. */
export function soilTexture() {
  const key = "soil";
  if (cache.has(key)) return cache.get(key)!;
  const S = 256;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#4b3627";
  ctx.fillRect(0, 0, S, S);
  const rand = mulberry32(61);
  for (let i = 0; i < 900; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const r = 1 + rand() * 4;
    const light = rand() < 0.5;
    ctx.fillStyle = light ? `rgba(120,92,68,${0.25 + rand() * 0.3})` : `rgba(30,20,14,${0.25 + rand() * 0.3})`;
    for (const [ox, oy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) {
      ctx.beginPath();
      ctx.ellipse(x + ox, y + oy, r, r * (0.6 + rand() * 0.4), rand() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(${150 + rand() * 40},${140 + rand() * 30},${120 + rand() * 30},0.8)`;
    ctx.beginPath();
    ctx.ellipse(rand() * S, rand() * S, 1 + rand() * 2, 1 + rand() * 1.5, rand() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  return finish(c, key, [1, 1]);
}
