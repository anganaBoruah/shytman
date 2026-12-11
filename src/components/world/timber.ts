/**
 * Building outdoor woodwork out of sawn timbers: each piece gets UVs in metres
 * with the grain running its length, and a slight tint of its own, and all the
 * pieces of one structure are merged into a single geometry (one draw call).
 * Used by the garden fence, the benches and the bridge.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export const UP = new THREE.Vector3(0, 1, 0);
export const X = new THREE.Vector3(1, 0, 0);
export const Z = new THREE.Vector3(0, 0, 1);

/**
 * UVs in metres, with v along the grain: each face maps its own two in-plane
 * axes, so the grain runs the length of every timber. Offsets keep pieces
 * from all showing the same patch of texture.
 */
export function metreUV(g: THREE.BufferGeometry, grain: THREE.Vector3, ou: number, ov: number) {
  const pos = g.attributes.position as THREE.BufferAttribute;
  const nrm = g.attributes.normal as THREE.BufferAttribute;
  const uv = new Float32Array(pos.count * 2);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const across = new THREE.Vector3();
  const along = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nrm, i);
    across.crossVectors(n, grain);
    if (across.lengthSq() < 0.25) {
      // end grain: any in-plane pair will do
      across.crossVectors(n, Math.abs(n.x) < 0.9 ? X : Z);
    }
    across.normalize();
    along.crossVectors(across, n).normalize();
    uv[i * 2] = p.dot(across) + ou;
    uv[i * 2 + 1] = p.dot(along) + ov;
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

/** Collects timber pieces, each with its own slight tint, into one geometry. */
export class Timberyard {
  parts: THREE.BufferGeometry[] = [];
  constructor(private rand: () => number) {}

  /**
   * Add a geometry (built in its own frame, grain along `grain`), placed by `m`.
   * `tone` darkens (<1) or lightens (>1) the piece.
   */
  add(g: THREE.BufferGeometry, grain: THREE.Vector3, m: THREE.Matrix4, tone = 1) {
    const ng = g.index ? g.toNonIndexed() : g.clone();
    metreUV(ng, grain, this.rand() * 4, this.rand() * 4);
    ng.applyMatrix4(m);
    const count = ng.attributes.position.count;
    const colors = new Float32Array(count * 3);
    // some boards weathered greyer, some still warm
    const k = (0.86 + this.rand() * 0.22) * tone;
    const grey = this.rand() * 0.12;
    for (let i = 0; i < count; i++) colors.set([k * (1 - grey * 0.3), k * (1 - grey * 0.1), k * (1 + grey * 0.2)], i * 3);
    ng.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    this.parts.push(ng);
  }

  /**
   * A sawn timber of the given size, centred on `at`, its length along `dir`
   * (horizontal) or up. `round` eases the arrises, for planed furniture timber.
   */
  beam(len: number, h: number, t: number, at: THREE.Vector3, dir: THREE.Vector3 | null, opts: { round?: number; tone?: number } = {}) {
    const box = (w: number, hh: number, d: number) => (opts.round ? new RoundedBoxGeometry(w, hh, d, 2, opts.round) : new THREE.BoxGeometry(w, hh, d));
    if (!dir) {
      // vertical: len is the height
      const g = box(h, len, t);
      this.add(g, UP, new THREE.Matrix4().makeTranslation(at.x, at.y, at.z), opts.tone);
      g.dispose();
      return;
    }
    const g = box(len, h, t);
    // a right-handed frame, or the timber would be turned inside out
    const side = new THREE.Vector3().crossVectors(dir, UP).normalize();
    const m = new THREE.Matrix4().makeBasis(dir, UP, side).setPosition(at);
    this.add(g, X, m, opts.tone);
    g.dispose();
  }

  merge() {
    const g = mergeGeometries(this.parts)!;
    this.parts.forEach((p) => p.dispose());
    this.parts = [];
    return g;
  }
}
