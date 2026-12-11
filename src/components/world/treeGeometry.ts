/**
 * Shared tree types, and the soft lumpy `blob` still used for clouds. The trees
 * themselves are in cherry.ts (cherries) and woodland.ts (broadleaf and conifer):
 * each builder returns separate wood and foliage geometries for instancing.
 */
import * as THREE from "three";
import { valueNoise } from "@/lib/math";

/** A lumpy, organic blob with a vertical colour gradient. */
export function blob(radius: number, center: THREE.Vector3, colorTop: THREE.Color, colorBottom: THREE.Color, seed: number, detail = 2, squash = 0.82) {
  const g = new THREE.IcosahedronGeometry(radius, detail);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = valueNoise(v.x * 3.1 + seed, v.y * 3.1 + v.z * 2.3 - seed) - 0.5;
    const n2 = valueNoise(v.x * 7.3 - seed, v.z * 7.3 + v.y * 5.1 + seed) - 0.5;
    v.multiplyScalar(1 + n * 0.28 + n2 * 0.1);
    v.y *= squash;
    pos.setXYZ(i, v.x + center.x, v.y + center.y, v.z + center.z);
    const t = THREE.MathUtils.clamp(v.y / (radius * squash) * 0.5 + 0.5 + n2 * 0.3, 0, 1);
    c.copy(colorBottom).lerp(colorTop, t);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  // soften normals outward from the blob centre for a fluffy, rounded light response
  const nrm = g.attributes.normal as THREE.BufferAttribute;
  const out = new THREE.Vector3();
  for (let i = 0; i < nrm.count; i++) {
    v.fromBufferAttribute(pos, i).sub(center).normalize();
    out.fromBufferAttribute(nrm, i).lerp(v, 0.78).normalize();
    nrm.setXYZ(i, out.x, out.y, out.z);
  }
  return g;
}

export interface TreeGeometry {
  wood: THREE.BufferGeometry;
  foliage: THREE.BufferGeometry;
}
