"use client";
/**
 * Pond and stream. The water knows how deep it is at every point (from the
 * terrain under it): clear and pale over the shallows, darkening with depth,
 * fading out at the waterline instead of stopping at a hard edge. Two layers
 * of wind ripples drift across each other, the sun glints off them, and at
 * low angles the surface turns to a mirror of the sky (Fresnel). Plus lily pads.
 */
import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { POND, STREAM, STREAM_HALF_WIDTH, STREAM_WATER_LEVEL, pondEllipse } from "@/world/layout";
import { heightAt } from "@/world/terrain";
import { PALETTE } from "@/world/palette";
import { mulberry32 } from "@/lib/math";

/**
 * A tileable normal map of small wind ripples: a sum of sine waves whose
 * wave numbers are whole numbers of cycles per tile, so it wraps seamlessly.
 */
function makeWaveNormalMap(size = 256, seed = 42) {
  const rand = mulberry32(seed);
  const waves: Array<{ kx: number; ky: number; a: number; ph: number }> = [];
  while (waves.length < 34) {
    // the breeze favours one direction a little
    const kx = Math.round((rand() * 2 - 1) * 16);
    const ky = Math.round((rand() * 2 - 1) * 10);
    const k = Math.hypot(kx, ky);
    if (k < 2.5 || k > 16) continue;
    waves.push({ kx, ky, a: 1 / Math.pow(k, 1.5), ph: rand() * Math.PI * 2 });
  }
  const dx = new Float32Array(size * size);
  const dy = new Float32Array(size * size);
  let sum = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sx = 0;
      let sy = 0;
      for (const w of waves) {
        const arg = Math.PI * 2 * ((w.kx * x + w.ky * y) / size) + w.ph;
        // sharpen the crests a touch, as real ripples are
        const c = Math.cos(arg) * (1 + 0.35 * Math.sin(arg));
        sx += w.a * w.kx * c;
        sy += w.a * w.ky * c;
      }
      const i = y * size + x;
      dx[i] = sx;
      dy[i] = sy;
      sum += sx * sx + sy * sy;
    }
  }
  const scale = 0.4 / Math.sqrt(sum / (size * size));
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const nx = -dx[i] * scale;
    const ny = -dy[i] * scale;
    const len = Math.hypot(nx, ny, 1);
    data[i * 4] = ((nx / len) * 0.5 + 0.5) * 255;
    data[i * 4 + 1] = ((ny / len) * 0.5 + 0.5) * 255;
    data[i * 4 + 2] = ((1 / len) * 0.5 + 0.5) * 255;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

const NORMAL_LINE = "vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;";

interface WaterOptions {
  /** Ripple tiles per metre. */
  scale: number;
  /** Drift of the two ripple layers, in tiles per second. */
  flowA: [number, number];
  flowB: [number, number];
  time: { value: number };
}

/**
 * The water surface material. Its geometry carries `aDepth`, the depth of
 * water over the bed at each vertex, and UVs in metres.
 */
function waterMaterial(normalMap: THREE.Texture, o: WaterOptions) {
  const m = new THREE.MeshStandardMaterial({
    roughness: 0.07,
    metalness: 0,
    normalMap,
    normalScale: new THREE.Vector2(0.28, 0.28),
    transparent: true,
    depthWrite: false,
  });
  const uniforms = {
    uTime: o.time,
    uScale: { value: o.scale },
    uFlowA: { value: new THREE.Vector2(...o.flowA) },
    uFlowB: { value: new THREE.Vector2(...o.flowB) },
    uShallow: { value: new THREE.Color(PALETTE.water) },
    uDeep: { value: new THREE.Color(PALETTE.waterDeep) },
    uSky: { value: new THREE.Color(PALETTE.sky) },
  };
  // the ripples: two layers of the same map at different scales, drifting apart
  const normalChunk = THREE.ShaderChunk.normal_fragment_maps.replace(
    NORMAL_LINE,
    `vec3 nA = texture2D( normalMap, vNormalMapUv * uScale + uFlowA * uTime ).xyz * 2.0 - 1.0;
	vec3 nB = texture2D( normalMap, vNormalMapUv * uScale * 2.37 + vec2( 0.37, 0.71 ) + uFlowB * uTime ).xyz * 2.0 - 1.0;
	vec3 mapN = normalize( vec3( nA.xy + nB.xy * 0.6, nA.z * nB.z ) );`,
  );
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aDepth;\nvarying float vDepth;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvDepth = aDepth;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uTime;
uniform float uScale;
uniform vec2 uFlowA;
uniform vec2 uFlowB;
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform vec3 uSky;
varying float vDepth;`,
      )
      .replace("#include <normal_fragment_maps>", normalChunk)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
float wDepth = max( vDepth, 0.0 );
float wDeep = 1.0 - exp( -wDepth * 1.7 );
diffuseColor.rgb = mix( uShallow, uDeep, wDeep );`,
      )
      .replace(
        "#include <opaque_fragment>",
        `{
  // Fresnel: looking down you see into the water; at a low angle, the sky
  float cosT = clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 );
  float fres = 0.02 + 0.98 * pow( 1.0 - cosT, 5.0 );
  vec3 sky = uSky;
  #ifdef USE_FOG
    // the haze at the horizon, blued toward the sky, as bright as the hour
    sky = mix( fogColor, uSky * dot( fogColor, vec3( 0.33 ) ) * 1.1, 0.6 );
  #endif
  outgoingLight = mix( outgoingLight, sky, fres * 0.7 );
  // clear over the shallows, and gone entirely at the waterline
  float shore = smoothstep( 0.0, 0.3, wDepth );
  diffuseColor.a = shore * mix( mix( 0.42, 0.94, wDeep ), 1.0, fres );
}
#include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => "water";
  return m;
}

/**
 * Fill `aDepth` from the terrain under each vertex. `limit` can cap it, e.g.
 * to zero at the pond surface's outer rim, where it meets the stream's mouth.
 */
function setDepth(g: THREE.BufferGeometry, level: number, limit?: (x: number, z: number) => number) {
  const pos = g.attributes.position as THREE.BufferAttribute;
  const depth = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    depth[i] = Math.min(level - heightAt(x, z), limit ? limit(x, z) : Infinity);
  }
  g.setAttribute("aDepth", new THREE.BufferAttribute(depth, 1));
}

/** The pond surface: a fine elliptical disc in world space, a little larger than the shore. */
const RIM = 1.32;

function buildPondGeometry() {
  const RINGS = 22;
  const SEG = 96;
  const c = Math.cos(POND.rotation);
  const s = Math.sin(POND.rotation);
  const positions: number[] = [POND.x, POND.waterLevel, POND.z];
  const indices: number[] = [];
  for (let j = 1; j <= RINGS; j++) {
    const t = (j / RINGS) * RIM;
    for (let k = 0; k < SEG; k++) {
      const a = (k / SEG) * Math.PI * 2;
      const lx = Math.cos(a) * POND.rx * t;
      const lz = Math.sin(a) * POND.rz * t;
      positions.push(POND.x + lx * c + lz * s, POND.waterLevel, POND.z - lx * s + lz * c);
    }
  }
  const at = (j: number, k: number) => (j === 0 ? 0 : 1 + (j - 1) * SEG + (k % SEG));
  for (let j = 0; j < RINGS; j++) {
    for (let k = 0; k < SEG; k++) {
      if (j === 0) indices.push(0, at(1, k + 1), at(1, k));
      else indices.push(at(j, k), at(j, k + 1), at(j + 1, k), at(j, k + 1), at(j + 1, k + 1), at(j + 1, k));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  finishSurface(g, (x, z) => [x, z]);
  // fade to nothing over the outer rings, so the disc has no visible edge
  setDepth(g, POND.waterLevel, (x, z) => (RIM - pondEllipse(x, z)) * 1.5);
  return g;
}

/** The stream: a strip down its course, several vertices across so the depth follows the channel. */
function buildStreamGeometry() {
  const ACROSS = 8;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const w = STREAM_HALF_WIDTH + 0.9;
  let along = 0;
  for (let i = 0; i < STREAM.length; i++) {
    const p = STREAM[i];
    const n = STREAM[Math.min(i + 1, STREAM.length - 1)];
    const pr = STREAM[Math.max(i - 1, 0)];
    const len = Math.hypot(n.x - pr.x, n.z - pr.z) || 1;
    const nx = -(n.z - pr.z) / len;
    const nz = (n.x - pr.x) / len;
    if (i > 0) along += Math.hypot(p.x - STREAM[i - 1].x, p.z - STREAM[i - 1].z);
    for (let k = 0; k <= ACROSS; k++) {
      const off = -w + (2 * w * k) / ACROSS;
      positions.push(p.x + nx * off, STREAM_WATER_LEVEL, p.z + nz * off);
      // metres: across, and along the flow
      uvs.push(off, along);
    }
    if (i > 0) {
      const a = (i - 1) * (ACROSS + 1);
      const b = i * (ACROSS + 1);
      // wound to face up
      for (let k = 0; k < ACROSS; k++) indices.push(a + k, a + k + 1, b + k, a + k + 1, b + k + 1, b + k);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  finishSurface(g);
  // where it runs into the pond, fade out under the pond's own surface (which fades the other way)
  setDepth(g, STREAM_WATER_LEVEL, (x, z) => (pondEllipse(x, z) - 1.05) * 1.2);
  return g;
}

/** Flat, up-facing normals, and (optionally) UVs in metres from world x/z. */
function finishSurface(g: THREE.BufferGeometry, uvFrom?: (x: number, z: number) => [number, number]) {
  const pos = g.attributes.position as THREE.BufferAttribute;
  const nrm = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) nrm[i * 3 + 1] = 1;
  g.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
  if (uvFrom) {
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) uv.set(uvFrom(pos.getX(i), pos.getZ(i)), i * 2);
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  }
}

export const LILY_PADS = (() => {
  const rand = mulberry32(99);
  const pads: Array<{ x: number; z: number; r: number; rot: number; flower: boolean }> = [];
  for (let i = 0; i < 11; i++) {
    const a = rand() * Math.PI * 2;
    const d = 0.25 + rand() * 0.55;
    const lx = Math.cos(a) * POND.rx * d;
    const lz = Math.sin(a) * POND.rz * d;
    const c = Math.cos(POND.rotation);
    const s = Math.sin(POND.rotation);
    pads.push({ x: POND.x + lx * c + lz * s, z: POND.z - lx * s + lz * c, r: 0.32 + rand() * 0.25, rot: rand() * Math.PI * 2, flower: rand() < 0.4 });
  }
  return pads;
})();

export function Water() {
  const { normalMap, pondMat, streamMat, pondGeo, streamGeo, time } = useMemo(() => {
    const normalMap = makeWaveNormalMap();
    const time = { value: 0 };
    return {
      normalMap,
      time,
      // the pond: slow, crossing ripples from a light breeze
      pondMat: waterMaterial(normalMap, { scale: 0.5, flowA: [0.018, 0.011], flowB: [-0.012, 0.02], time }),
      // the stream: ripples carried along by the current (v runs downstream)
      streamMat: waterMaterial(normalMap, { scale: 0.45, flowA: [0.0, -0.16], flowB: [0.01, -0.24], time }),
      pondGeo: buildPondGeometry(),
      streamGeo: buildStreamGeometry(),
    };
  }, []);
  useEffect(
    () => () => {
      normalMap.dispose();
      pondMat.dispose();
      streamMat.dispose();
      pondGeo.dispose();
      streamGeo.dispose();
    },
    [normalMap, pondMat, streamMat, pondGeo, streamGeo],
  );

  useFrame((_, dt) => {
    time.value += Math.min(dt, 0.1);
  });

  return (
    <group>
      <mesh geometry={pondGeo} material={pondMat} receiveShadow />
      <mesh geometry={streamGeo} material={streamMat} receiveShadow />
      <LilyPads />
    </group>
  );
}

function LilyPads() {
  const { padGeo, petalGeo, padMats, petalMat, heartMat } = useMemo(
    () => ({
      // a round leaf with its notch, faintly cupped
      padGeo: (() => {
        const g = new THREE.CircleGeometry(1, 28, 0.3, Math.PI * 2 - 0.3).rotateX(-Math.PI / 2);
        const pos = g.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const r = Math.hypot(pos.getX(i), pos.getZ(i));
          pos.setY(i, r * r * 0.04);
        }
        g.computeVertexNormals();
        return g;
      })(),
      // a long, pointed petal
      petalGeo: new THREE.SphereGeometry(1, 10, 6).scale(0.022, 0.008, 0.07).translate(0, 0, 0.06),
      padMats: ["#40693a", "#4e7a40", "#5a7d3a"].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, side: THREE.DoubleSide })),
      petalMat: new THREE.MeshStandardMaterial({ color: "#f7e3ea", roughness: 0.5 }),
      heartMat: new THREE.MeshStandardMaterial({ color: "#f2c94c", roughness: 0.6 }),
    }),
    [],
  );
  useEffect(
    () => () => {
      padGeo.dispose();
      petalGeo.dispose();
      [...padMats, petalMat, heartMat].forEach((m) => m.dispose());
    },
    [padGeo, petalGeo, padMats, petalMat, heartMat],
  );
  return (
    <group>
      {LILY_PADS.map((p, i) => (
        <group key={i} position={[p.x, POND.waterLevel + 0.012, p.z]} rotation={[0, p.rot, 0]}>
          <mesh geometry={padGeo} material={padMats[i % padMats.length]} scale={p.r} receiveShadow />
          {p.flower && (
            <group position={[p.r * 0.3, 0.02, 0]}>
              {/* two rings of petals, the inner ones standing more upright */}
              {[0, 1].map((ring) =>
                Array.from({ length: 8 }, (_, k) => {
                  const a = ((k + ring * 0.5) / 8) * Math.PI * 2;
                  // turned to face its way round, then tipped up (yaw applied last)
                  return <mesh key={`${ring}-${k}`} geometry={petalGeo} material={petalMat} rotation={[-(0.35 + ring * 0.5), a, 0, "YXZ"]} scale={1 - ring * 0.2} />;
                }),
              )}
              <mesh material={heartMat} position={[0, 0.02, 0]}>
                <sphereGeometry args={[0.03, 10, 6]} />
              </mesh>
            </group>
          )}
        </group>
      ))}
    </group>
  );
}
