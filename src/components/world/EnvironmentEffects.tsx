"use client";
/**
 * Living atmosphere: drifting cherry petals (and the odd falling leaf),
 * slow clouds, fireflies after dusk and gentle rain. All instanced and
 * animated in place without React re-renders.
 */
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { player, world } from "@/world/runtime";
import { heightAt } from "@/world/terrain";
import { CENTRAL_TREE, TREES } from "@/world/layout";
import { mulberry32 } from "@/lib/math";
import { blob } from "./treeGeometry";
import { getMaterials } from "./materials";
import { useSettings } from "@/store/settingsStore";

const coarse = () => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

// ------------------------------------------------------------------ petals & leaves
function petalGeometry() {
  // a small, slightly cupped petal
  const g = new THREE.PlaneGeometry(0.09, 0.065, 2, 1);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.abs(pos.getX(i)) * 0.25);
  g.computeVertexNormals();
  return g;
}

interface Falling {
  x: number;
  y: number;
  z: number;
  vy: number;
  phase: number;
  spin: number;
  ax: number;
  az: number;
  tree: boolean;
}

export function FallingPetals() {
  const quality = useSettings((s) => s.quality);
  const count = quality === "low" ? 120 : coarse() ? 220 : 380;
  const ref = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => petalGeometry(), []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.6, vertexColors: false }), []);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );

  const cherryTrees = useMemo(() => TREES.filter((t) => t.kind === "cherry" && Math.hypot(t.x, t.z) < 42), []);
  const state = useMemo(() => {
    const rand = mulberry32(3);
    const items: Falling[] = [];
    for (let i = 0; i < count; i++) {
      // ~35% fall from the great tree, the rest drift around the player
      const tree = i < count * 0.35;
      items.push({ x: 0, y: 0, z: 0, vy: 0.35 + rand() * 0.35, phase: rand() * 100, spin: 0.5 + rand() * 2, ax: rand() * 6, az: rand() * 6, tree });
    }
    return { items, rand };
  }, [count]);

  const respawn = (p: Falling, initial: boolean) => {
    const r = state.rand;
    if (p.tree) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * 4.6;
      p.x = CENTRAL_TREE.x + Math.cos(a) * d;
      p.z = CENTRAL_TREE.z + Math.sin(a) * d;
      p.y = initial ? 0.5 + r() * 7 : 5 + r() * 3;
    } else if (r() < 0.6 && cherryTrees.length) {
      // under a cherry tree near the player
      const near = cherryTrees.filter((t) => Math.hypot(t.x - player.position.x, t.z - player.position.z) < 30);
      const t = near.length ? near[Math.floor(r() * near.length)] : cherryTrees[Math.floor(r() * cherryTrees.length)];
      const a = r() * Math.PI * 2;
      p.x = t.x + Math.cos(a) * r() * 2.5 * t.scale;
      p.z = t.z + Math.sin(a) * r() * 2.5 * t.scale;
      p.y = heightAt(p.x, p.z) + (initial ? r() * 4 : 3 + r() * 1.5);
    } else {
      // carried on the breeze around the player
      p.x = player.position.x + (r() - 0.5) * 36;
      p.z = player.position.z + (r() - 0.5) * 36;
      p.y = player.position.y + (initial ? r() * 9 : 7 + r() * 3);
    }
  };

  const colors = useMemo(() => {
    const rand = mulberry32(9);
    const pinks = ["#fbd3de", "#f7c5d3", "#f4b6c2", "#fde6ec", "#eda7bb"].map((c) => new THREE.Color(c));
    const leaves = ["#a3c37f", "#d8b26a", "#e0a070"].map((c) => new THREE.Color(c));
    return Array.from({ length: count }, (_, i) => (i > count * 0.35 && rand() < 0.08 ? leaves[i % leaves.length] : pinks[i % pinks.length]));
  }, [count]);

  useLayoutEffect(() => {
    state.items.forEach((p) => respawn(p, true));
    const mesh = ref.current;
    if (!mesh) return;
    colors.forEach((c, i) => mesh.setColorAt(i, c));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mat.needsUpdate = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, colors, mat]);

  const m = useMemo(() => new THREE.Matrix4(), []);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const e = useMemo(() => new THREE.Euler(), []);
  const s = useMemo(() => new THREE.Vector3(1, 1, 1), []);
  const v = useMemo(() => new THREE.Vector3(), []);

  useFrame((st, rawDt) => {
    const mesh = ref.current;
    if (!mesh) return;
    const dt = Math.min(rawDt, 0.05);
    const t = st.clock.elapsedTime;
    const wind = 0.35 + 0.25 * Math.sin(t * 0.3) + world.rain * 0.6;
    for (let i = 0; i < state.items.length; i++) {
      const p = state.items[i];
      p.y -= p.vy * dt * (1 + world.rain * 1.5);
      p.x += (Math.sin(t * 0.8 + p.phase) * 0.35 + wind) * dt;
      p.z += Math.cos(t * 0.6 + p.phase * 1.3) * 0.3 * dt;
      const ground = heightAt(p.x, p.z);
      const far = Math.hypot(p.x - player.position.x, p.z - player.position.z) > 40;
      if (p.y < ground + 0.02 || (!p.tree && far)) respawn(p, false);
      e.set(t * p.spin + p.ax, t * p.spin * 0.7 + p.phase, t * p.spin * 0.5 + p.az);
      q.setFromEuler(e);
      v.set(p.x, p.y, p.z);
      m.compose(v, q, s);
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return <instancedMesh key={count} ref={ref} args={[geo, mat, count]} frustumCulled={false} />;
}

// ------------------------------------------------------------------ clouds
export function Clouds() {
  const data = useMemo(() => {
    const rand = mulberry32(55);
    return Array.from({ length: 11 }, () => ({
      a: rand() * Math.PI * 2,
      r: 50 + rand() * 70,
      y: 34 + rand() * 18,
      s: 0.8 + rand() * 0.9,
      speed: 0.004 + rand() * 0.004,
    }));
  }, []);
  const geo = useMemo(() => {
    const rand = mulberry32(5);
    const parts: THREE.BufferGeometry[] = [];
    const top = new THREE.Color("#ffffff");
    const bottom = new THREE.Color("#e9e4ef");
    for (let i = 0; i < 6; i++) {
      parts.push(blob(2.2 + rand() * 1.6, new THREE.Vector3((i - 2.5) * 2.4, rand() * 1.0, (rand() - 0.5) * 2.5), top, bottom, i * 7.3, 2, 0.7));
    }
    const g = mergeGeometries(parts)!;
    parts.forEach((p) => p.dispose());
    return g;
  }, []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, emissive: new THREE.Color("#ffffff"), emissiveIntensity: 0.35, fog: false, transparent: true, opacity: 0.95 }), []);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  const group = useRef<THREE.Group>(null);
  useFrame((st) => {
    const g = group.current;
    if (!g) return;
    const t = st.clock.elapsedTime;
    g.children.forEach((c, i) => {
      const d = data[i];
      const a = d.a + t * d.speed;
      c.position.set(Math.cos(a) * d.r, d.y, Math.sin(a) * d.r);
    });
    mat.emissiveIntensity = 0.35 * (1 - world.nightAmount * 0.85);
    mat.color.setScalar(1 - world.nightAmount * 0.55 - world.rain * 0.25);
  });
  return (
    <group ref={group}>
      {data.map((d, i) => (
        <mesh key={i} geometry={geo} material={mat} scale={[d.s * 1.3, d.s * 0.8, d.s]} rotation={[0, d.a, 0]} />
      ))}
    </group>
  );
}

// ------------------------------------------------------------------ fireflies
export function Fireflies() {
  const count = coarse() ? 40 : 70;
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    return g;
  }, [count]);
  const mat = useMemo(
    () =>
      new THREE.PointsMaterial({
        map: getMaterials().glowTex,
        color: "#f8f0a0",
        size: 0.55,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [],
  );
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  const seeds = useMemo(() => {
    const rand = mulberry32(77);
    return Array.from({ length: count }, () => ({ ox: (rand() - 0.5) * 40, oz: (rand() - 0.5) * 40, ph: rand() * 100, h: 0.4 + rand() * 1.8 }));
  }, [count]);
  useFrame((st) => {
    mat.opacity = Math.max(0, world.nightAmount - 0.25) * 1.3 * (1 - world.rain);
    if (mat.opacity <= 0.01) return;
    const t = st.clock.elapsedTime;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    // fireflies live in a loose cloud that follows the player in 40m cells
    const cx = Math.round(player.position.x / 40) * 40;
    const cz = Math.round(player.position.z / 40) * 40;
    seeds.forEach((s, i) => {
      const x = cx + s.ox + Math.sin(t * 0.3 + s.ph) * 1.5;
      const z = cz + s.oz + Math.cos(t * 0.27 + s.ph * 1.7) * 1.5;
      const y = heightAt(x, z) + s.h + Math.sin(t * 0.9 + s.ph) * 0.3;
      pos.setXYZ(i, x, y, z);
    });
    pos.needsUpdate = true;
    mat.size = 0.4 + Math.sin(t * 3) * 0.08;
  });
  return <points geometry={geo} material={mat} frustumCulled={false} />;
}

// ------------------------------------------------------------------ rain
export function Rain() {
  const count = coarse() ? 600 : 1400;
  const ref = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => new THREE.CylinderGeometry(0.006, 0.006, 0.45, 3, 1), []);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: "#d8e6f0", transparent: true, opacity: 0, depthWrite: false }), []);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  const drops = useMemo(() => {
    const rand = mulberry32(4);
    return Array.from({ length: count }, () => ({ x: (rand() - 0.5) * 40, y: rand() * 18, z: (rand() - 0.5) * 40, v: 11 + rand() * 5 }));
  }, [count]);
  const m = useMemo(() => new THREE.Matrix4(), []);
  useFrame((_, rawDt) => {
    const mesh = ref.current;
    if (!mesh) return;
    mat.opacity = world.rain * 0.55;
    mesh.visible = world.rain > 0.02;
    if (!mesh.visible) return;
    const dt = Math.min(rawDt, 0.05);
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      d.y -= d.v * dt;
      d.x += 0.8 * dt;
      if (d.y < -1) {
        d.y = 16;
        d.x = (Math.random() - 0.5) * 40;
        d.z = (Math.random() - 0.5) * 40;
      }
      m.makeTranslation(player.position.x + d.x, player.position.y + d.y, player.position.z + d.z);
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[geo, mat, count]} frustumCulled={false} />;
}

export function EnvironmentEffects() {
  return (
    <>
      <FallingPetals />
      <Clouds />
      <Fireflies />
      <Rain />
    </>
  );
}
