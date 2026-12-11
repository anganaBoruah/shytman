/** Geometry helpers for building soft, organic shapes in code. */
import * as THREE from "three";

/** Adds a mesh (geometry tracked for disposal) to a parent, with optional transform. */
export type MeshFn = (
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  parent: THREE.Object3D,
  pos?: [number, number, number],
  scale?: [number, number, number],
  rot?: [number, number, number],
) => THREE.Mesh;
import { lerp, smoothstep } from "@/lib/math";

/**
 * A rounded, tapered limb hanging down from its joint (y = 0 → y = -length),
 * built as a lathe so it has smooth normals and soft end caps.
 */
export function taperedLimb(length: number, rTop: number, rBottom: number, radial = 14, segs = 8) {
  const pts: THREE.Vector2[] = [];
  const cap = 4;
  // bottom cap (from the pole upward)
  for (let i = 0; i <= cap; i++) {
    const a = (i / cap) * (Math.PI / 2);
    pts.push(new THREE.Vector2(Math.sin(a) * rBottom, -length - Math.cos(a) * rBottom * 0.85));
  }
  for (let i = segs - 1; i >= 1; i--) {
    const t = i / segs;
    // a little muscle curve: fuller near the top third
    const bulge = Math.sin(t * Math.PI) * 0.06 * rTop;
    pts.push(new THREE.Vector2(lerp(rTop, rBottom, t) + bulge, -t * length));
  }
  // top cap
  for (let i = 0; i <= cap; i++) {
    const a = (i / cap) * (Math.PI / 2);
    pts.push(new THREE.Vector2(Math.cos(a) * rTop, Math.sin(a) * rTop * 0.85));
  }
  return new THREE.LatheGeometry(pts, radial);
}

/** Lathe from a (radius, y) profile listed bottom → top. */
export function latheProfile(profile: Array<[number, number]>, radial = 24, phiStart = 0, phiLength = Math.PI * 2) {
  return new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y)),
    radial,
    phiStart,
    phiLength,
  );
}

/**
 * Tube along a curve whose radius tapers from r0 → r1, with an optional per-vertex colour.
 * Used for hair strands, stems and vines.
 */
export function taperedTube(
  curve: THREE.Curve<THREE.Vector3>,
  segments: number,
  radial: number,
  r0: number,
  r1: number,
  color?: THREE.Color,
) {
  const frames = curve.computeFrenetFrames(segments, false);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const P = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    curve.getPointAt(t, P);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    let r = lerp(r0, r1, Math.pow(t, 0.85));
    r *= 1 - smoothstep(0.9, 1, t) * 0.75;
    for (let j = 0; j <= radial; j++) {
      const v = (j / radial) * Math.PI * 2;
      const sin = Math.sin(v);
      const cos = -Math.cos(v);
      n.set(cos * N.x + sin * B.x, cos * N.y + sin * B.y, cos * N.z + sin * B.z).normalize();
      positions.push(P.x + r * n.x, P.y + r * n.y, P.z + r * n.z);
      normals.push(n.x, n.y, n.z);
      uvs.push(t, j / radial);
      if (color) colors.push(color.r, color.g, color.b);
    }
  }
  for (let i = 1; i <= segments; i++) {
    for (let j = 1; j <= radial; j++) {
      const a = (radial + 1) * (i - 1) + (j - 1);
      const b = (radial + 1) * i + (j - 1);
      const c = (radial + 1) * i + j;
      const d = (radial + 1) * (i - 1) + j;
      indices.push(a, b, d, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  if (color) g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  return g;
}

/** Soft fabric texture (denim twill, knit, leather grain or plaid) drawn to a canvas. */
export function makeFabricTexture(base: string, kind: "denim" | "knit" | "leather" | "plaid", size = 128) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  if (kind === "denim") {
    for (let i = -size; i < size * 2; i += 3) {
      ctx.strokeStyle = `rgba(255,255,255,${0.05 + Math.random() * 0.06})`;
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + size, size);
      ctx.stroke();
    }
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = `rgba(${Math.random() < 0.5 ? "0,0,30" : "255,255,255"},${Math.random() * 0.07})`;
      ctx.fillRect(Math.random() * size, Math.random() * size, 1, 2);
    }
  } else if (kind === "leather") {
    // fine pebbled grain with a few soft creases
    for (let i = 0; i < 1400; i++) {
      ctx.fillStyle = `rgba(${Math.random() < 0.5 ? "0,0,0" : "255,235,230"},${Math.random() * 0.06})`;
      const r = 0.6 + Math.random() * 1.4;
      ctx.beginPath();
      ctx.arc(Math.random() * size, Math.random() * size, r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 10; i++) {
      ctx.strokeStyle = `rgba(0,0,0,${0.05 + Math.random() * 0.05})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      const y = Math.random() * size;
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(size * 0.3, y + 6, size * 0.6, y - 6, size, y + Math.random() * 4);
      ctx.stroke();
    }
  } else if (kind === "plaid") {
    // a simple tartan: dark bands both ways, thin light over-check lines
    const band = (color: string, pos: number, w: number) => {
      ctx.fillStyle = color;
      ctx.fillRect(pos, 0, w, size);
      ctx.fillRect(0, pos, size, w);
    };
    const u = size / 8;
    band("rgba(20,10,10,0.38)", 0, u * 2);
    band("rgba(20,10,10,0.38)", u * 4, u * 2);
    band("rgba(255,220,180,0.28)", u * 3, 2);
    band("rgba(255,220,180,0.28)", u * 7, 2);
    band("rgba(30,20,20,0.55)", u, 2);
    band("rgba(30,20,20,0.55)", u * 5, 2);
  } else {
    for (let y = 0; y < size; y += 4) {
      for (let x = 0; x < size; x += 4) {
        ctx.fillStyle = `rgba(255,255,255,${0.03 + Math.random() * 0.05})`;
        ctx.fillRect(x, y, 2, 3);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
