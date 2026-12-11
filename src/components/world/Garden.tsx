"use client";
/**
 * The flower garden by the pond: a weathered post-and-picket fence, a timber
 * arch over the gate with a painted name sign, and four raised beds with
 * plank sides and dark soil. The flowers in the beds are planted by
 * Flowers.tsx; collisions are in world/collision.ts.
 *
 * Everything is built in the garden's own frame and merged, so the whole
 * garden is a handful of draw calls.
 */
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { GARDEN, GARDEN_BEDS, GARDEN_BED_HEIGHT } from "@/world/layout";
import { BIRTHDAY } from "@/config/birthday";
import { mulberry32 } from "@/lib/math";
import { weatheredWoodTexture, soilTexture } from "./textures";
import { Timberyard, metreUV, UP, X, Z } from "./timber";

function picketGeometry() {
  const s = new THREE.Shape();
  const w = 0.037;
  s.moveTo(-w, 0);
  s.lineTo(w, 0);
  s.lineTo(w, 0.86);
  s.lineTo(0, 0.935);
  s.lineTo(-w, 0.86);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.018, bevelEnabled: false });
  g.translate(0, 0.02, -0.009);
  return g;
}

/** Fence, gate arch and the raised beds' plank sides: all the wood, in garden-local coordinates. */
function buildWood() {
  const rand = mulberry32(808);
  const yard = new Timberyard(rand);
  const hw = GARDEN.width / 2;
  const hd = GARDEN.depth / 2;
  const g = GARDEN.gateWidth / 2;
  const POST = 0.09;
  const archX = g + 0.055;
  const picket = picketGeometry();

  // the fence runs round in segments; the front is split by the gate
  const v = (x: number, z: number) => new THREE.Vector3(x, 0, z);
  const segments: Array<{ a: THREE.Vector3; b: THREE.Vector3; out: THREE.Vector3 }> = [
    { a: v(-hw, -hd), b: v(-archX, -hd), out: v(0, -1) },
    { a: v(archX, -hd), b: v(hw, -hd), out: v(0, -1) },
    { a: v(hw, -hd), b: v(hw, hd), out: v(1, 0) },
    { a: v(hw, hd), b: v(-hw, hd), out: v(0, 1) },
    { a: v(-hw, hd), b: v(-hw, -hd), out: v(-1, 0) },
  ];
  const posts = new Map<string, THREE.Vector3>();
  for (const seg of segments) {
    const span = seg.b.clone().sub(seg.a);
    const len = span.length();
    const t = span.clone().normalize();
    const n = Math.max(1, Math.ceil(len / 1.6));
    for (let i = 0; i <= n; i++) {
      const p = seg.a.clone().addScaledVector(t, (len * i) / n);
      // the gate ends are the arch posts
      if (Math.abs(Math.abs(p.x) - archX) < 0.01 && Math.abs(p.z + hd) < 0.01) continue;
      posts.set(`${p.x.toFixed(2)},${p.z.toFixed(2)}`, p);
    }
    // two rails on the outside of the posts, then the pickets on the rails
    for (const y of [0.3, 0.76]) {
      const mid = seg.a.clone().add(seg.b).multiplyScalar(0.5).addScaledVector(seg.out, POST / 2 + 0.0175).setY(y);
      yard.beam(len, 0.07, 0.035, mid, t);
    }
    const count = Math.floor(len / 0.13);
    const side = seg.out.clone();
    const face = new THREE.Vector3().crossVectors(t, UP); // the picket's own (right-handed) z
    for (let k = 0; k < count; k++) {
      const s = ((k + 0.5) * len) / count;
      const at = seg.a.clone().addScaledVector(t, s).addScaledVector(side, POST / 2 + 0.035 + 0.009);
      // hand-built: each picket a touch out of true and of its own height
      const lean = new THREE.Matrix4().makeRotationAxis(face, (rand() - 0.5) * 0.03);
      const m = new THREE.Matrix4().makeBasis(t, UP, face).premultiply(lean).setPosition(at.x, (rand() - 0.5) * 0.03, at.z);
      yard.add(picket, UP, m);
    }
  }
  for (const p of posts.values()) {
    yard.beam(1.15, POST, POST, p.clone().setY(1.05 - 1.15 / 2), null);
    yard.beam(0.12, 0.03, 0.12, p.clone().setY(1.065), X); // cap
  }

  // gate arch: two tall posts, a pair of beams and purlins across the top
  for (const sx of [-1, 1]) yard.beam(2.45, 0.11, 0.11, v(sx * archX, -hd).setY(2.35 - 2.45 / 2), null);
  for (const dz of [-0.085, 0.085]) yard.beam(archX * 2 + 0.7, 0.16, 0.05, v(0, -hd + dz).setY(2.2), X);
  for (let i = 0; i < 7; i++) yard.beam(0.55, 0.045, 0.045, v(-0.9 + i * 0.3, -hd).setY(2.305), Z);
  // the sign's hanging ropes (thin, so wood will pass for rope at this size)
  for (const sx of [-0.36, 0.36]) yard.beam(0.12, 0.012, 0.012, v(sx, -hd).setY(2.06), null);

  // raised beds: two planks a side, posts in the corners
  const T = 0.045;
  for (const bed of GARDEN_BEDS) {
    for (const [y, hgt] of [[0.035, 0.125], [0.165, 0.12]] as const) {
      for (const sz of [-1, 1]) yard.beam(2 * (bed.hw + T), hgt, T, v(bed.x, bed.z + sz * (bed.hd + T / 2)).setY(y + hgt / 2 - 0.04), X);
      for (const sx of [-1, 1]) yard.beam(2 * bed.hd, hgt, T, v(bed.x + sx * (bed.hw + T / 2), bed.z).setY(y + hgt / 2 - 0.04), Z);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) yard.beam(0.33, 0.07, 0.07, v(bed.x + sx * (bed.hw + T / 2), bed.z + sz * (bed.hd + T / 2)).setY(0.29 - 0.33 / 2), null);
  }
  picket.dispose();
  return yard.merge();
}

function buildSoil() {
  const parts = GARDEN_BEDS.map((bed) => {
    // slightly mounded: the soil is heaped a little higher in the middle of the bed
    const g = new THREE.BoxGeometry(bed.hw * 2, GARDEN_BED_HEIGHT + 0.04, bed.hd * 2, 8, 1, 6);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) <= 0) continue;
      const k = (1 - (pos.getX(i) / bed.hw) ** 2) * (1 - (pos.getZ(i) / bed.hd) ** 2);
      pos.setY(i, pos.getY(i) + Math.max(0, k) * 0.03);
    }
    g.computeVertexNormals();
    g.translate(bed.x, (GARDEN_BED_HEIGHT - 0.04) / 2, bed.z);
    const ng = g.toNonIndexed();
    g.dispose();
    metreUV(ng, Z, bed.x, bed.z);
    return ng;
  });
  const g = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  return g;
}

/** The painted name board that hangs under the arch. */
function signTexture() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext("2d")!;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const hand = getComputedStyle(document.documentElement).getPropertyValue("--nf-hand").trim() || "cursive";
  const draw = () => {
    const rand = mulberry32(3);
    ctx.fillStyle = "#efe4cf";
    ctx.fillRect(0, 0, 512, 160);
    // worn paint: the wood shows through at the edges
    for (let i = 0; i < 120; i++) {
      const edge = rand() < 0.5;
      const x = edge ? (rand() < 0.5 ? rand() * 30 : 512 - rand() * 30) : rand() * 512;
      const y = edge ? rand() * 160 : rand() < 0.5 ? rand() * 14 : 160 - rand() * 14;
      ctx.fillStyle = `rgba(140,105,75,${0.15 + rand() * 0.3})`;
      ctx.fillRect(x, y, 2 + rand() * 10, 1 + rand() * 3);
    }
    ctx.fillStyle = "#7a4a3a";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `64px ${hand}`;
    ctx.fillText(`${BIRTHDAY.name}'s garden`, 256, 84);
    // a little painted blossom at each end
    for (const x of [44, 468]) {
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        ctx.fillStyle = "#e8848f";
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(a) * 10, 80 + Math.sin(a) * 10, 8, 6, a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "#f6d77d";
      ctx.beginPath();
      ctx.arc(x, 80, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    tex.needsUpdate = true;
  };
  draw();
  // the handwriting font may still be loading: paint again once it is ready
  document.fonts?.load(`64px ${hand}`).then(draw, () => undefined);
  return tex;
}

export function Garden() {
  const wood = useMemo(() => buildWood(), []);
  const soil = useMemo(() => buildSoil(), []);
  const mats = useMemo(() => {
    const grain = weatheredWoodTexture("#9b7d60");
    const dirt = soilTexture();
    const sign = signTexture();
    const woodMat = new THREE.MeshStandardMaterial({ map: grain, bumpMap: grain, bumpScale: 0.8, vertexColors: true, roughness: 0.92 });
    const signMat = new THREE.MeshStandardMaterial({ map: sign, roughness: 0.85 });
    return {
      wood: woodMat,
      soil: new THREE.MeshStandardMaterial({ map: dirt, bumpMap: dirt, bumpScale: 1.5, roughness: 1 }),
      sign: signMat,
      signTex: sign,
      // the board's edges are plain wood; its two faces carry the painting
      signFaces: [woodMat, woodMat, woodMat, woodMat, signMat, signMat],
    };
  }, []);
  useEffect(
    () => () => {
      wood.dispose();
      soil.dispose();
      mats.wood.dispose();
      mats.soil.dispose();
      mats.sign.dispose();
      mats.signTex.dispose();
    },
    [wood, soil, mats],
  );

  return (
    <group position={[GARDEN.x, GARDEN.y, GARDEN.z]} rotation={[0, GARDEN.rotation, 0]}>
      <mesh geometry={wood} material={mats.wood} castShadow receiveShadow />
      <mesh geometry={soil} material={mats.soil} receiveShadow />
      <mesh position={[0, 1.88, -GARDEN.depth / 2]} material={mats.signFaces} castShadow>
        <boxGeometry args={[0.95, 0.3, 0.03]} />
      </mesh>
    </group>
  );
}
