/**
 * A cute, rounded frog built in code. Faces +Z, sits on Y = 0, ~0.3 m long.
 * Exposes the parts that animate (body breathing, eyelids, throat, legs).
 */
import * as THREE from "three";

export type FrogAccessory = "none" | "flower" | "birthdayHat" | "scarf" | "leaf" | "bow";

export interface FrogLook {
  body: string;
  belly: string;
  spots?: string;
  cheeks?: string;
  accessory: FrogAccessory;
  accent?: string;
}

export interface FrogRig {
  root: THREE.Group;
  /** Group that hops/squashes (everything but the shadow). */
  body: THREE.Group;
  torso: THREE.Mesh;
  lids: THREE.Mesh[];
  throat: THREE.Mesh;
  backLegs: THREE.Group[];
  frontLegs: THREE.Group[];
  dispose: () => void;
}

// Shared geometries (frogs are many, geometry is tiny).
const G = (() => {
  let g: Record<string, THREE.BufferGeometry> | null = null;
  return () => {
    if (!g) {
      g = {
        sphere: new THREE.SphereGeometry(1, 20, 14),
        sphereLo: new THREE.SphereGeometry(1, 12, 8),
        smile: new THREE.TorusGeometry(0.035, 0.006, 4, 12, Math.PI * 0.8),
        cone: new THREE.ConeGeometry(1, 1, 16),
        torus: new THREE.TorusGeometry(1, 0.25, 8, 20),
        petal: new THREE.SphereGeometry(1, 8, 6),
        shadow: new THREE.CircleGeometry(1, 20),
      };
    }
    return g;
  };
})();

export function buildFrog(look: FrogLook): FrogRig {
  const geo = G();
  const mats: THREE.Material[] = [];
  const mat = (color: string, rough = 0.55, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra });
    mats.push(m);
    return m;
  };
  const skin = mat(look.body, 0.42);
  const belly = mat(look.belly, 0.55);
  const white = mat("#ffffff", 0.2);
  const black = mat("#1b1713", 0.15);
  const mouth = mat("#3b2a24", 0.6);
  const cheek = mat(look.cheeks ?? "#f7a3b5", 0.7, { transparent: true, opacity: 0.75 });

  const add = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, pos: [number, number, number], scale: [number, number, number], rot?: [number, number, number]) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(...pos);
    mesh.scale.set(...scale);
    if (rot) mesh.rotation.set(...rot);
    mesh.castShadow = false; // a soft contact shadow disc is cheaper
    parent.add(mesh);
    return mesh;
  };

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // soft contact shadow so frogs feel grounded even on water
  const shadowMat = new THREE.MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.18, depthWrite: false });
  mats.push(shadowMat);
  const shadow = new THREE.Mesh(geo.shadow, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.005;
  shadow.scale.setScalar(0.16);
  root.add(shadow);

  const torso = add(geo.sphere, skin, body, [0, 0.1, 0], [0.135, 0.1, 0.15]);
  add(geo.sphere, belly, body, [0, 0.08, 0.035], [0.115, 0.075, 0.12]);
  add(geo.sphere, skin, body, [0, 0.165, 0.075], [0.125, 0.085, 0.105]); // head
  if (look.spots) {
    const spot = mat(look.spots, 0.5);
    for (const [x, z, s] of [[0.05, -0.04, 0.026], [-0.06, -0.02, 0.022], [0.0, -0.08, 0.03], [-0.03, 0.02, 0.018]] as const) {
      add(geo.sphereLo, spot, body, [x, 0.188, z], [s, s * 0.35, s]);
    }
  }

  // eyes: bump, white, pupil, catch-light, eyelid
  const lids: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    add(geo.sphere, skin, body, [s * 0.065, 0.225, 0.095], [0.052, 0.05, 0.05]);
    add(geo.sphere, white, body, [s * 0.068, 0.236, 0.118], [0.04, 0.04, 0.032]);
    add(geo.sphere, black, body, [s * 0.069, 0.238, 0.142], [0.022, 0.024, 0.012]);
    add(geo.sphereLo, white, body, [s * 0.062, 0.248, 0.152], [0.006, 0.006, 0.004]);
    // eyelid: a skin-coloured cover shown while blinking or asleep
    const lid = add(geo.sphere, skin, body, [s * 0.068, 0.237, 0.121], [0.043, 0.043, 0.036]);
    lid.visible = false;
    lids.push(lid);
    add(geo.sphereLo, cheek, body, [s * 0.08, 0.172, 0.158], [0.02, 0.012, 0.006], [0, s * 0.5, 0]);
  }
  add(geo.smile, mouth, body, [0, 0.17, 0.173], [1, 1, 1], [0, 0, Math.PI + Math.PI * 0.1]);
  const throat = add(geo.sphere, belly, body, [0, 0.12, 0.14], [0.06, 0.045, 0.04]);

  // legs
  const backLegs: THREE.Group[] = [];
  const frontLegs: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const back = new THREE.Group();
    back.position.set(s * 0.1, 0.07, -0.06);
    body.add(back);
    add(geo.sphere, skin, back, [s * 0.015, 0, 0], [0.055, 0.045, 0.085]);
    add(geo.sphere, skin, back, [s * 0.03, -0.055, 0.07], [0.035, 0.012, 0.05]); // foot
    backLegs.push(back);
    const front = new THREE.Group();
    front.position.set(s * 0.075, 0.07, 0.12);
    body.add(front);
    add(geo.sphereLo, skin, front, [0, -0.03, 0], [0.018, 0.04, 0.018]);
    add(geo.sphereLo, skin, front, [s * 0.006, -0.065, 0.012], [0.024, 0.008, 0.024]);
    frontLegs.push(front);
  }

  // accessories
  const acc = look.accent ?? "#f4b6c2";
  if (look.accessory === "flower") {
    const petal = mat(acc, 0.5);
    const centre = mat("#f6d77d", 0.5);
    const f = new THREE.Group();
    f.position.set(0.06, 0.26, 0.05);
    f.rotation.set(-0.3, 0, -0.35);
    body.add(f);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      add(geo.petal, petal, f, [Math.cos(a) * 0.022, 0, Math.sin(a) * 0.022], [0.02, 0.008, 0.014], [0, -a, 0]);
    }
    add(geo.sphereLo, centre, f, [0, 0.005, 0], [0.011, 0.008, 0.011]);
  } else if (look.accessory === "birthdayHat") {
    const hatA = mat(acc, 0.5);
    const hatB = mat("#fff6e8", 0.5);
    const pom = mat("#f6d77d", 0.6);
    const hat = new THREE.Group();
    hat.position.set(0.0, 0.25, 0.06);
    hat.rotation.set(-0.1, 0, 0.25);
    body.add(hat);
    add(geo.cone, hatA, hat, [0, 0.05, 0], [0.045, 0.1, 0.045]);
    add(geo.cone, hatB, hat, [0, 0.062, 0], [0.032, 0.03, 0.032]);
    add(geo.sphereLo, pom, hat, [0, 0.105, 0], [0.016, 0.016, 0.016]);
  } else if (look.accessory === "scarf") {
    const scarf = mat(acc, 0.85);
    add(geo.torus, scarf, body, [0, 0.13, 0.09], [0.1, 0.1, 0.09], [Math.PI / 2 - 0.25, 0, 0]);
    add(geo.sphereLo, scarf, body, [0.06, 0.1, 0.16], [0.02, 0.04, 0.012], [0, 0, -0.4]);
  } else if (look.accessory === "leaf") {
    const leaf = mat("#7fab68", 0.6);
    add(geo.petal, leaf, body, [0, 0.27, 0.05], [0.07, 0.008, 0.045], [0.1, 0.4, 0.15]);
  } else if (look.accessory === "bow") {
    const bow = mat(acc, 0.5);
    add(geo.sphereLo, bow, body, [-0.03, 0.262, 0.04], [0.025, 0.017, 0.012], [0, 0, 0.5]);
    add(geo.sphereLo, bow, body, [0.03, 0.262, 0.04], [0.025, 0.017, 0.012], [0, 0, -0.5]);
    add(geo.sphereLo, bow, body, [0, 0.262, 0.042], [0.01, 0.01, 0.01]);
  }

  return {
    root,
    body,
    torso,
    lids,
    throat,
    backLegs,
    frontLegs,
    dispose: () => mats.forEach((m) => m.dispose()),
  };
}
