"use client";
/** All scattered trees, drawn with instancing: one draw call per tree variant part. */
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { TREES, type TreeDef, type TreeKind } from "@/world/layout";
import { heightAt } from "@/world/terrain";
import type { TreeGeometry } from "./treeGeometry";
import { cherryTree, cherryBarkMaterial, cherryBlossomMaterial } from "./cherry";
import { broadleafTree, coniferTree, woodlandBarkMaterial, woodlandFoliageMaterial } from "./woodland";
import { applyWind } from "./wind";

const VARIANTS = 2;
/** Blossom tints of the two cherry variants: a pale, almost white yoshino and a pinker tree. */
const CHERRY_TINTS = [new THREE.Color(1, 0.98, 0.98), new THREE.Color(1, 0.84, 0.9)];
/** A fresh, yellower green and a deeper one, so neighbouring trees differ. */
const BROADLEAF_TINTS = [new THREE.Color(1.04, 1.04, 0.86), new THREE.Color(0.9, 0.97, 0.95)];
const CONIFER_TINTS = [new THREE.Color(1, 1, 1), new THREE.Color(0.9, 0.98, 1.02)];

function buildVariant(kind: TreeKind, v: number): TreeGeometry {
  const seed = 1000 + v * 77 + kind.length * 13;
  if (kind === "cherry") return cherryTree(seed, { tint: CHERRY_TINTS[v % CHERRY_TINTS.length] });
  if (kind === "round") return broadleafTree(seed, { tint: BROADLEAF_TINTS[v % BROADLEAF_TINTS.length] });
  return coniferTree(seed, { tint: CONIFER_TINTS[v % CONIFER_TINTS.length] });
}

function InstancedTrees({ kind, variant, trees }: { kind: TreeKind; variant: number; trees: TreeDef[] }) {
  const geo = useMemo(() => buildVariant(kind, variant), [kind, variant]);
  const woodMat = useMemo(
    () => (kind === "cherry" ? cherryBarkMaterial() : woodlandBarkMaterial(kind === "pine" ? "conifer" : "broadleaf")),
    [kind],
  );
  const leafMat = useMemo(
    () =>
      applyWind(
        kind === "cherry" ? cherryBlossomMaterial() : woodlandFoliageMaterial(kind === "pine" ? "conifer" : "broadleaf"),
        // the branches show through the foliage, so it may only stir, not sway off them
        kind === "pine" ? 0.1 : 0.15,
        1.6,
        0.4,
      ),
    [kind],
  );
  const wood = useRef<THREE.InstancedMesh>(null);
  const leaves = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    trees.forEach((t, i) => {
      p.set(t.x, heightAt(t.x, t.z), t.z);
      q.setFromAxisAngle(up, t.rotation);
      s.setScalar(t.scale);
      m.compose(p, q, s);
      wood.current?.setMatrixAt(i, m);
      leaves.current?.setMatrixAt(i, m);
    });
    for (const mesh of [wood.current, leaves.current]) {
      if (!mesh) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [trees]);

  useEffect(
    () => () => {
      geo.wood.dispose();
      geo.foliage.dispose();
      woodMat.dispose();
      leafMat.dispose();
    },
    [geo, woodMat, leafMat],
  );

  return (
    <>
      <instancedMesh ref={wood} args={[geo.wood, woodMat, trees.length]} castShadow receiveShadow />
      <instancedMesh ref={leaves} args={[geo.foliage, leafMat, trees.length]} castShadow receiveShadow />
    </>
  );
}

export function Trees() {
  const groups = useMemo(() => {
    const out: Array<{ kind: TreeKind; variant: number; trees: TreeDef[] }> = [];
    for (const kind of ["cherry", "round", "pine"] as TreeKind[]) {
      for (let v = 0; v < VARIANTS; v++) {
        const trees = TREES.filter((t, i) => t.kind === kind && i % VARIANTS === v);
        if (trees.length) out.push({ kind, variant: v, trees });
      }
    }
    return out;
  }, []);
  return (
    <group>
      {groups.map((g) => (
        <InstancedTrees key={`${g.kind}-${g.variant}`} {...g} />
      ))}
    </group>
  );
}
