"use client";
/** The ground: a height-mapped plane with painted-in grass, paths, plaza and shores. */
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { heightAt, TERRAIN_SIZE } from "@/world/terrain";
import { distToPath, distToStream, pondEllipse, gardenDist, PLAZA, POND, STREAM_HALF_WIDTH, OPEN_FIELD, HOUSES } from "@/world/layout";
import { fbm, smoothstep, lerp } from "@/lib/math";
import { PALETTE } from "@/world/palette";
import { grassDetailTexture, gravelDetailTexture, pavingDetailTexture } from "./textures";

function buildTerrain(segments: number) {
  const geo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  // which ground detail shows: x = earth and gravel, y = paving (grass elsewhere)
  const surf = new Float32Array(pos.count * 2);

  const grassA = new THREE.Color(PALETTE.grass);
  const grassB = new THREE.Color(PALETTE.grassDark);
  const grassSun = new THREE.Color("#b5cf86");
  const meadow = new THREE.Color("#a9c98a");
  const ridge = new THREE.Color("#6f9563");
  const path = new THREE.Color(PALETTE.path);
  const pathEdge = new THREE.Color("#c9b48c");
  const stone = new THREE.Color(PALETTE.stone);
  const stoneB = new THREE.Color("#cbbca4");
  const mud = new THREE.Color("#a6956f");
  const underwater = new THREE.Color("#6f8f86");
  const terrace = new THREE.Color("#a3c37f");
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = heightAt(x, z);
    pos.setY(i, h);
    const r = Math.hypot(x, z);

    // grass base with soft variation
    const n = fbm(x * 0.09, z * 0.09, 3);
    const n2 = fbm(x * 0.35 + 7, z * 0.35 - 3, 2);
    c.copy(grassA).lerp(grassB, smoothstep(0.35, 0.75, n));
    c.lerp(grassSun, smoothstep(0.55, 0.85, n2) * 0.45);
    c.lerp(ridge, smoothstep(40, 58, r) * 0.7);
    // meadow tint in the open field
    const fieldD = Math.hypot(x - OPEN_FIELD.x, z - OPEN_FIELD.z);
    c.lerp(meadow, (1 - smoothstep(OPEN_FIELD.radius - 3, OPEN_FIELD.radius + 4, fieldD)) * 0.6);
    // tidy, lighter grass around the houses
    for (const hs of HOUSES) {
      const d = Math.hypot(x - hs.x, z - hs.z);
      c.lerp(terrace, (1 - smoothstep(4, 9, d)) * 0.35);
    }

    // paths with a soft, slightly irregular edge
    const pd = distToPath(x, z, 3);
    const edgeNoise = (n2 - 0.5) * 0.5;
    const pathW = 1 - smoothstep(0.75 + edgeNoise, 1.45 + edgeNoise, pd);
    if (pathW > 0) {
      c.lerp(pathEdge, Math.min(1, pathW * 1.4) * 0.6);
      c.lerp(path, smoothstep(0.35, 1, pathW));
    }

    // gravel over the whole garden floor, between its beds
    const gd = gardenDist(x, z);
    if (gd < 0.6) {
      const gardenW = 1 - smoothstep(-0.2, 0.6, gd);
      c.lerp(pathEdge, gardenW * 0.5);
      c.lerp(path.clone().lerp(stoneB, 0.3 + n2 * 0.3), gardenW * 0.85);
    }

    // stone plaza around the tree
    const plazaW = 1 - smoothstep(PLAZA.radius - 0.4, PLAZA.radius + 0.6 + edgeNoise, r);
    if (plazaW > 0) {
      // the flagstones themselves come from the paving detail texture
      c.lerp(stone.clone().lerp(stoneB, n2 * 0.5), plazaW);
    }

    // shores and water beds
    const e = pondEllipse(x, z);
    const sd = distToStream(x, z, 5);
    const shore = Math.max(1 - smoothstep(1.0, 1.35, e), 1 - smoothstep(STREAM_HALF_WIDTH, STREAM_HALF_WIDTH + 1.6, sd));
    if (shore > 0) c.lerp(mud, shore * 0.75);
    if (shore > 0 && h < POND.waterLevel - 0.05) c.lerp(underwater, smoothstep(POND.waterLevel - 0.05, POND.waterLevel - 0.6, h));

    // tiny brightness noise so it never looks flat
    const v = lerp(0.96, 1.04, n2);
    colors[i * 3] = c.r * v;
    colors[i * 3 + 1] = c.g * v;
    colors[i * 3 + 2] = c.b * v;

    const gw = gd < 0.6 ? 1 - smoothstep(-0.2, 0.6, gd) : 0;
    surf[i * 2] = Math.min(1, Math.max(smoothstep(0.15, 0.8, pathW), gw, shore * 0.9)) * (1 - plazaW);
    surf[i * 2 + 1] = Math.max(0, plazaW);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.setAttribute("aSurf", new THREE.BufferAttribute(surf, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * The ground material: the painted vertex colours, broken up close to by
 * detail textures in world space (grass blades, gravel, flagstones), each at
 * two scales so the tiling doesn't show.
 */
function groundMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  const uniforms = {
    tGrass: { value: grassDetailTexture() },
    tGravel: { value: gravelDetailTexture() },
    tPaving: { value: pavingDetailTexture() },
  };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aSurf;\nvarying vec2 vSurf;\nvarying vec2 vGroundXZ;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSurf = aSurf;\nvGroundXZ = (modelMatrix * vec4(position, 1.0)).xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D tGrass;\nuniform sampler2D tGravel;\nuniform sampler2D tPaving;\nvarying vec2 vSurf;\nvarying vec2 vGroundXZ;")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  vec2 p = vGroundXZ;
  // one tile every 1.4 m, and a broad one every 9 m at half strength to break the repeat
  // (the blades are drawn subtly in the texture; stretch their contrast here)
  vec3 grass = ( 1.0 + ( texture2D( tGrass, p / 1.4 ).rgb * 2.0 - 1.0 ) * 1.8 ) * mix( vec3( 1.0 ), texture2D( tGrass, p / 9.0 + 0.37 ).rgb * 2.0, 0.7 );
  vec3 gravel = texture2D( tGravel, p / 1.6 ).rgb * 2.0 * mix( vec3( 1.0 ), texture2D( tGravel, p / 7.0 + 0.61 ).rgb * 2.0, 0.4 );
  vec3 paving = texture2D( tPaving, p / 3.2 ).rgb * 2.0;
  diffuseColor.rgb *= mix( mix( grass, gravel, vSurf.x ), paving, vSurf.y );
}`,
      );
  };
  m.customProgramCacheKey = () => "ground-detail";
  return m;
}

export function Terrain() {
  const geometry = useMemo(() => {
    const coarse = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
    return buildTerrain(coarse ? 150 : 200);
  }, []);
  const material = useMemo(() => groundMaterial(), []);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  return <mesh geometry={geometry} material={material} receiveShadow />;
}
