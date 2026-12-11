/**
 * Procedural stand-in for the player character, styled from photos of the
 * recipient: dark, softly wavy hair to the shoulder blades, warm brown skin,
 * an oxblood leather moto jacket over a black top with a plaid layer at the
 * neckline, sunglasses hooked on the top, blue flared jeans, dark sneakers and
 * a black shoulder bag on a chain strap.
 *
 * It is a real joint hierarchy (hips → spine → chest → neck → head, arms, legs)
 * with meshes parented to joints and animated procedurally. Built in code
 * because no Blender GLB is available yet. See DEVELOPMENT.md → "Character
 * model" for how to swap in a GLB.
 *
 * Coordinates: metres, origin at the feet, facing +Z. Her left is +X.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { taperedLimb, latheProfile, taperedTube, makeFabricTexture } from "./geometry";
import { buildFace } from "./face";
import { buildHair } from "./hair";
import { buildJeans } from "./jeans";

export const JOINT_NAMES = [
  "hips", "spine", "chest", "neck", "head",
  "shoulderL", "upperArmL", "forearmL", "handL",
  "shoulderR", "upperArmR", "forearmR", "handR",
  "thighL", "shinL", "footL",
  "thighR", "shinR", "footR",
] as const;
export type JointName = (typeof JOINT_NAMES)[number];

export interface CharacterLook {
  skin: string;
  /** The top under the jacket. */
  top: string;
  jacket: string;
  plaid: string;
  denim: string;
  sneaker: string;
  bag: string;
  hair: string;
  hairHighlight: string;
  brows: string;
  lips: string;
  iris: string;
  gold: string;
}

export const DEFAULT_LOOK: CharacterLook = {
  skin: "#c08a68",
  top: "#1d1a1c",
  jacket: "#5e1f25",
  plaid: "#8e3b2c",
  denim: "#5d84b4",
  sneaker: "#2b2a2f",
  bag: "#151314",
  hair: "#1e140f",
  hairHighlight: "#4a3124",
  brows: "#1b110c",
  lips: "#a25a54",
  iris: "#3a2216",
  gold: "#d8b36a",
};

export interface Rig {
  root: THREE.Group;
  joints: Record<JointName, THREE.Group>;
  /** Rest (bind) positions of each joint; hips offsets are added on top. */
  rest: Record<JointName, THREE.Vector3>;
  /** Hair sway (radians): x = back/forth, y = side to side. */
  hairSwing: { back: THREE.Vector2; front: THREE.Vector2 };
  eyes: THREE.Group[];
  /** 0 = eyes open, 1 = closed. */
  setBlink: (closed: number) => void;
  topMesh: THREE.Mesh;
  /** Optional props held in hands for activities (brush, pen, guitar). */
  props: { brush: THREE.Object3D; pen: THREE.Object3D; guitar: THREE.Object3D };
  dispose: () => void;
}

export function buildRig(look: CharacterLook = DEFAULT_LOOK): Rig {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(x: T) => {
    disposables.push(x);
    return x;
  };

  // ---------- materials ----------
  const skin = track(new THREE.MeshStandardMaterial({ color: look.skin, roughness: 0.58, metalness: 0 }));
  skin.emissive = new THREE.Color("#5a2414");
  skin.emissiveIntensity = 0.16; // a little warmth in shadow, faking subsurface (matches the face)
  const skinShade = track(new THREE.MeshStandardMaterial({ color: new THREE.Color(look.skin).multiplyScalar(0.88), roughness: 0.6 }));
  const knitTex = track(makeFabricTexture(look.top, "knit"));
  knitTex.repeat.set(3, 3);
  const top = track(new THREE.MeshStandardMaterial({ map: knitTex, roughness: 0.92 }));
  const leatherTex = track(makeFabricTexture(look.jacket, "leather"));
  leatherTex.repeat.set(2, 2);
  // leather: a soft sheen from a light clearcoat; double-sided so the lining shows at the open front
  const jacket = track(new THREE.MeshPhysicalMaterial({
    map: leatherTex, roughness: 0.48, metalness: 0.04, clearcoat: 0.35, clearcoatRoughness: 0.42, side: THREE.DoubleSide,
  }));
  const jacketSeam = track(new THREE.MeshStandardMaterial({ color: new THREE.Color(look.jacket).multiplyScalar(0.62), roughness: 0.5 }));
  const plaidTex = track(makeFabricTexture(look.plaid, "plaid", 64));
  plaidTex.repeat.set(2, 2);
  const plaid = track(new THREE.MeshStandardMaterial({ map: plaidTex, roughness: 0.9 }));
  const silver = track(new THREE.MeshStandardMaterial({ color: "#cfd0d6", roughness: 0.3, metalness: 0.9 }));
  const bagMat = track(new THREE.MeshPhysicalMaterial({ color: look.bag, roughness: 0.42, clearcoat: 0.4, clearcoatRoughness: 0.35 }));
  const lens = track(new THREE.MeshStandardMaterial({ color: "#6a3d24", roughness: 0.06, metalness: 0.35 }));
  const denimTex = track(makeFabricTexture(look.denim, "denim"));
  denimTex.repeat.set(2, 3);
  const denim = track(new THREE.MeshStandardMaterial({ map: denimTex, roughness: 0.88, side: THREE.DoubleSide }));
  const denimSeam = track(new THREE.MeshStandardMaterial({ color: new THREE.Color(look.denim).multiplyScalar(0.72), roughness: 0.9 }));
  const sneaker = track(new THREE.MeshStandardMaterial({ color: look.sneaker, roughness: 0.62 }));
  const sole = track(new THREE.MeshStandardMaterial({ color: "#e2ddd4", roughness: 0.8 }));
  const sneakerAccent = track(new THREE.MeshStandardMaterial({ color: "#77757c", roughness: 0.6 }));
  const sneakerToe = track(new THREE.MeshStandardMaterial({ color: new THREE.Color(look.sneaker).multiplyScalar(1.45), roughness: 0.6 }));
  const lash = track(new THREE.MeshStandardMaterial({ color: "#120b09", roughness: 0.6 }));
  const gold = track(new THREE.MeshStandardMaterial({ color: look.gold, roughness: 0.28, metalness: 0.85 }));

  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, pos?: [number, number, number], scale?: [number, number, number], rot?: [number, number, number]) => {
    track(geo);
    const m = new THREE.Mesh(geo, mat);
    if (pos) m.position.set(...pos);
    if (scale) m.scale.set(...scale);
    if (rot) m.rotation.set(...rot);
    m.castShadow = true;
    parent.add(m);
    return m;
  };

  // ---------- skeleton ----------
  const root = new THREE.Group();
  root.name = "character";
  const rest = {} as Record<JointName, THREE.Vector3>;
  const joints = {} as Record<JointName, THREE.Group>;
  const joint = (name: JointName, parent: THREE.Object3D, x: number, y: number, z: number) => {
    const g = new THREE.Group();
    g.name = name;
    g.position.set(x, y, z);
    parent.add(g);
    joints[name] = g;
    rest[name] = new THREE.Vector3(x, y, z);
    return g;
  };

  const hips = joint("hips", root, 0, 0.965, 0);
  const spine = joint("spine", hips, 0, 0.085, 0);
  const chest = joint("chest", spine, 0, 0.17, 0);
  const neck = joint("neck", chest, 0, 0.225, -0.005);
  const head = joint("head", neck, 0, 0.062, 0.012);
  const shoulderL = joint("shoulderL", chest, 0.168, 0.178, -0.012);
  const shoulderR = joint("shoulderR", chest, -0.168, 0.178, -0.012);
  const upperArmL = joint("upperArmL", shoulderL, 0, 0, 0);
  const upperArmR = joint("upperArmR", shoulderR, 0, 0, 0);
  const forearmL = joint("forearmL", upperArmL, 0, -0.288, 0);
  const forearmR = joint("forearmR", upperArmR, 0, -0.288, 0);
  const handL = joint("handL", forearmL, 0, -0.245, 0);
  const handR = joint("handR", forearmR, 0, -0.245, 0);
  const thighL = joint("thighL", hips, 0.093, -0.065, 0);
  const thighR = joint("thighR", hips, -0.093, -0.065, 0);
  const shinL = joint("shinL", thighL, 0, -0.43, 0);
  const shinR = joint("shinR", thighR, 0, -0.43, 0);
  const footL = joint("footL", shinL, 0, -0.405, 0);
  const footR = joint("footR", shinR, 0, -0.405, 0);

  // ---------- jeans: waist to hem as one skinned surface (see jeans.ts) ----------
  const thread = track(new THREE.MeshStandardMaterial({ color: "#b08c5e", roughness: 0.85 }));
  const jeans = buildJeans(root, { hips, thighL, thighR, shinL, shinR }, denim, thread);
  track(jeans.mesh.geometry);
  track(jeans.mesh.skeleton);
  track(jeans.stitches.geometry);
  // waistband + button
  mesh(new THREE.TorusGeometry(0.133, 0.011, 8, 32), denimSeam, hips, [0, 0.118, -0.012], [1, 0.66, 1], [Math.PI / 2, 0, 0]);
  mesh(new THREE.SphereGeometry(0.008, 8, 6), gold, hips, [0, 0.118, 0.08]);

  // ---------- black top (seen at the open front of the jacket) ----------
  mesh(
    latheProfile([
      [0.0, -0.012], [0.142, -0.01], [0.14, 0.02], [0.128, 0.065], [0.13, 0.12], [0.145, 0.19],
      [0.156, 0.25], [0.158, 0.29], [0.152, 0.33], [0.152, 0.365], [0.13, 0.392], [0.085, 0.405], [0.0, 0.41],
    ]),
    top, spine, [0, -0.005, 0], [1, 1, 0.72],
  );
  // bust: soft, subtle shaping under the top
  for (const side of [-1, 1]) {
    mesh(new THREE.SphereGeometry(0.06, 18, 14), top, spine, [side * 0.06, 0.262, 0.072], [1, 0.88, 0.78]);
  }
  // scoop neckline (skin) just above the top
  mesh(new THREE.SphereGeometry(0.07, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2.4), skin, chest, [0, 0.172, 0.022], [1.05, 0.5, 0.75]);

  // ---------- leather moto jacket: cropped at the waist, worn open ----------
  const JACKET_GAP = 0.6; // half-angle of the open front, radians either side of +Z
  const JACKET_Z = 0.78;
  const jacketProfile: Array<[number, number]> = [
    [0.153, 0.015], [0.149, 0.05], [0.147, 0.11], [0.16, 0.19], [0.171, 0.25],
    [0.174, 0.29], [0.169, 0.33], [0.166, 0.365], [0.146, 0.396], [0.104, 0.414], [0.078, 0.42],
  ];
  const topMesh = mesh(
    latheProfile(jacketProfile, 32, JACKET_GAP, Math.PI * 2 - JACKET_GAP * 2),
    jacket, spine, [0, -0.005, 0], [1, 1, JACKET_Z],
  );
  topMesh.name = "jacket";
  // piping down both front edges: a silver zip on her left, a leather edge on her right
  for (const side of [-1, 1]) {
    const phi = side * JACKET_GAP;
    const pts = jacketProfile.slice(0, 9).map(
      ([r, y]) => new THREE.Vector3(Math.sin(phi) * (r + 0.003), y - 0.005, Math.cos(phi) * (r + 0.003) * JACKET_Z),
    );
    const edge = new THREE.CatmullRomCurve3(pts);
    mesh(taperedTube(edge, 24, 5, 0.0055, 0.0055), side > 0 ? silver : jacketSeam, spine);
  }
  // hem band and a little belt tab
  mesh(latheProfile([[0.156, 0.0], [0.157, 0.028]], 32, JACKET_GAP, Math.PI * 2 - JACKET_GAP * 2), jacketSeam, spine, [0, -0.005, 0], [1, 1, JACKET_Z]);
  for (const side of [-1, 1]) {
    mesh(new RoundedBoxGeometry(0.03, 0.02, 0.008, 2, 0.003), silver, spine, [side * 0.152, 0.01, 0.02], undefined, [0, side * 1.45, 0]);
  }
  // lapels: a raised band of leather folded back along each upper front edge
  for (const side of [-1, 1]) {
    const lapelProfile: Array<[number, number]> = [[0.168, 0.27], [0.182, 0.29], [0.177, 0.33], [0.174, 0.365], [0.154, 0.396]];
    const from = side > 0 ? JACKET_GAP - 0.07 : -1.08;
    mesh(latheProfile(lapelProfile, 8, from, 1.08 - (JACKET_GAP - 0.07)), jacket, spine, [0, -0.005, 0], [1, 1, JACKET_Z]);
  }
  // shoulders / trapezius under the leather
  mesh(new THREE.CapsuleGeometry(0.058, 0.21, 6, 14), jacket, chest, [0, 0.163, -0.014], [1, 1, 0.82], [0, 0, Math.PI / 2]);
  // stand collar at the back of the neck
  mesh(latheProfile([[0.082, 0.0], [0.078, 0.03], [0.074, 0.045]], 24, 1.25, Math.PI * 2 - 2.5), jacket, chest, [0, 0.19, -0.012], [1, 1, 0.9]);

  // ---------- plaid layer peeking out at the neckline ----------
  mesh(new THREE.TorusGeometry(0.066, 0.014, 8, 32), plaid, neck, [0, -0.016, 0.006], [1, 1, 0.86], [Math.PI / 2 - 0.5, 0, 0]);

  // ---------- sunglasses hooked on the neckline of the top ----------
  {
    const shades = new THREE.Group();
    shades.position.set(0, 0.345, 0.114);
    shades.rotation.set(-0.2, 0, 0.06);
    spine.add(shades);
    for (const side of [-1, 1]) {
      mesh(new THREE.SphereGeometry(0.019, 16, 10), lens, shades, [side * 0.023, -0.022, 0.004], [1.15, 0.9, 0.28]);
      mesh(new THREE.TorusGeometry(0.019, 0.0022, 5, 20), lash, shades, [side * 0.023, -0.022, 0.006], [1.15, 0.9, 1]);
    }
    // bridge, and one temple tucked inside the top
    mesh(new THREE.CapsuleGeometry(0.0022, 0.012, 3, 6), lash, shades, [0, -0.012, 0.007], undefined, [0, 0, Math.PI / 2]);
    mesh(new THREE.CapsuleGeometry(0.0022, 0.03, 3, 6), lash, shades, [0, 0.004, -0.002], undefined, [0.3, 0, 0]);
  }

  // ---------- black bag on a chain strap, worn crossbody (left shoulder → back of right hip) ----------
  // Sits behind the hip rather than at the side so the swinging arm doesn't pass through it.
  {
    const bag = new THREE.Group();
    bag.position.set(-0.078, -0.275, -0.142);
    bag.rotation.set(-0.06, -2.42, 0);
    chest.add(bag);
    mesh(new RoundedBoxGeometry(0.17, 0.12, 0.048, 3, 0.016), bagMat, bag, [0, 0, 0]);
    mesh(new RoundedBoxGeometry(0.172, 0.07, 0.008, 2, 0.004), bagMat, bag, [0, 0.028, 0.026], undefined, [0.06, 0, 0]);
    mesh(new RoundedBoxGeometry(0.028, 0.018, 0.006, 2, 0.003), gold, bag, [0, -0.004, 0.031]);
    for (const s of [-1, 1]) mesh(new THREE.TorusGeometry(0.008, 0.002, 4, 10), gold, bag, [s * 0.078, 0.064, 0]);
    // the chain: over the left shoulder, across the chest to the bag's outer ring,
    // and down the back to its inner ring
    const toChest = (x: number, y: number) => new THREE.Vector3(x, y, 0).applyEuler(bag.rotation).add(bag.position);
    const front = [
      new THREE.Vector3(0.118, 0.218, -0.012),
      new THREE.Vector3(0.095, 0.17, 0.118),
      new THREE.Vector3(0.04, 0.09, 0.142),
      new THREE.Vector3(-0.05, -0.02, 0.135),
      new THREE.Vector3(-0.132, -0.11, 0.09),
      new THREE.Vector3(-0.168, -0.19, 0.0),
      toChest(-0.078, 0.07),
    ];
    const back = [
      new THREE.Vector3(0.118, 0.218, -0.012),
      new THREE.Vector3(0.085, 0.15, -0.135),
      new THREE.Vector3(0.03, -0.03, -0.155),
      toChest(0.078, 0.07),
    ];
    for (const pts of [front, back]) {
      mesh(taperedTube(new THREE.CatmullRomCurve3(pts), 60, 4, 0.0042, 0.0042), gold, chest);
    }
  }

  // ---------- neck & head ----------
  mesh(taperedLimb(0.1, 0.043, 0.052), skin, neck, [0, 0.08, 0.004]);

  const headGroup = new THREE.Group();
  head.add(headGroup);
  const face = buildFace(headGroup, { skin: look.skin, lips: look.lips, iris: look.iris, brows: look.brows }, skin, skinShade, track, mesh);
  const hair = buildHair(headGroup, look, track, mesh);

  // ---------- arms ----------
  for (const [upper, fore, hand, side] of [
    [upperArmL, forearmL, handL, 1],
    [upperArmR, forearmR, handR, -1],
  ] as const) {
    // long leather sleeves, a little roomy, with a darker zipped cuff
    mesh(new THREE.SphereGeometry(0.05, 14, 12), jacket, upper, [0, -0.012, 0]);
    mesh(taperedLimb(0.28, 0.05, 0.042, 22), jacket, upper, [0, -0.01, 0]);
    mesh(new THREE.SphereGeometry(0.043, 18, 14), jacket, fore, [0, 0, 0]); // elbow
    mesh(taperedLimb(0.215, 0.042, 0.036, 22), jacket, fore, [0, 0, 0]);
    mesh(new THREE.TorusGeometry(0.036, 0.006, 6, 20), jacketSeam, fore, [0, -0.214, 0], undefined, [Math.PI / 2, 0, 0]);
    mesh(new THREE.BoxGeometry(0.003, 0.05, 0.004), silver, fore, [side * 0.034, -0.19, -0.012]);
    mesh(taperedLimb(0.04, 0.027, 0.025), skin, fore, [0, -0.205, 0]); // wrist
    mesh(handGeometry(side), skin, hand, [0, -0.008, 0]);
  }

  // ---------- legs (jeans) & sneakers ----------
  for (const [shin, foot] of [
    [shinL, footL],
    [shinR, footR],
  ] as const) {
    // (the legs themselves are the skinned jeans, flared over the shoe)
    // stitched hem
    mesh(new THREE.TorusGeometry(0.083, 0.004, 5, 24), denimSeam, shin, [0, -0.423, 0], undefined, [Math.PI / 2, 0, 0]);
    // ankle
    mesh(new THREE.CylinderGeometry(0.03, 0.032, 0.05, 12), skin, foot, [0, 0.01, -0.005]);
    // sneaker body, sole, toe cap, laces, accent stripe
    const shoe = new THREE.Group();
    shoe.position.set(0, -0.03, 0.045);
    foot.add(shoe);
    mesh(new RoundedBoxGeometry(0.088, 0.075, 0.245, 4, 0.034), sneaker, shoe, [0, 0.005, 0]);
    mesh(new RoundedBoxGeometry(0.096, 0.026, 0.258, 3, 0.012), sole, shoe, [0, -0.032, 0]);
    mesh(new RoundedBoxGeometry(0.05, 0.012, 0.1, 2, 0.005), sneakerToe, shoe, [0, 0.044, 0.015], undefined, [-0.12, 0, 0]);
    for (const s of [-1, 1]) {
      mesh(new RoundedBoxGeometry(0.004, 0.018, 0.09, 2, 0.002), sneakerAccent, shoe, [s * 0.045, 0.0, -0.02], undefined, [0.25, 0, 0]);
    }
  }

  // ---------- activity props (hidden until needed) ----------
  const wood = track(new THREE.MeshStandardMaterial({ color: "#b98a5e", roughness: 0.6 }));
  const brush = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.17, 8), wood, brush, [0, -0.04, 0.0]);
  mesh(new THREE.ConeGeometry(0.007, 0.03, 8), track(new THREE.MeshStandardMaterial({ color: "#e88fa0" })), brush, [0, 0.055, 0]);
  brush.position.set(0, -0.09, 0.02);
  brush.rotation.set(Math.PI / 2.2, 0, 0);
  brush.visible = false;
  handR.add(brush);

  const pen = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.003, 0.004, 0.12, 8), track(new THREE.MeshStandardMaterial({ color: "#5e4a7a" })), pen, [0, 0, 0]);
  pen.position.set(0, -0.09, 0.02);
  pen.rotation.set(Math.PI / 2.4, 0, 0);
  pen.visible = false;
  handR.add(pen);

  const guitar = buildGuitar(track, mesh);
  guitar.visible = false;
  chest.add(guitar);

  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = false;
    }
  });

  return {
    root,
    joints,
    rest,
    hairSwing: hair.swing,
    eyes: face.eyes,
    setBlink: face.setBlink,
    topMesh,
    props: { brush, pen, guitar },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/** A small acoustic guitar held across the body when playing. */
function buildGuitar(
  track: <T extends { dispose: () => void }>(x: T) => T,
  mesh: (geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, pos?: [number, number, number], scale?: [number, number, number], rot?: [number, number, number]) => THREE.Mesh,
) {
  const g = new THREE.Group();
  const body = track(new THREE.MeshStandardMaterial({ color: "#d9a066", roughness: 0.45 }));
  const dark = track(new THREE.MeshStandardMaterial({ color: "#5a3a26", roughness: 0.5 }));
  const hole = track(new THREE.MeshBasicMaterial({ color: "#1d120c" }));
  const shape = new THREE.Shape();
  // figure-of-eight body outline
  shape.absellipse(0, -0.09, 0.17, 0.15, 0, Math.PI * 2, false, 0);
  const lower = new THREE.ExtrudeGeometry(shape, { depth: 0.09, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2 });
  mesh(lower, body, g, [0, 0, -0.045]);
  const upperShape = new THREE.Shape();
  upperShape.absellipse(0, 0.11, 0.13, 0.12, 0, Math.PI * 2, false, 0);
  mesh(new THREE.ExtrudeGeometry(upperShape, { depth: 0.09, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2 }), body, g, [0, 0, -0.045]);
  mesh(new THREE.CircleGeometry(0.045, 24), hole, g, [0, 0.03, 0.056]);
  mesh(new THREE.BoxGeometry(0.05, 0.5, 0.025), dark, g, [0, 0.43, 0.03]);
  mesh(new THREE.BoxGeometry(0.07, 0.11, 0.025), dark, g, [0, 0.72, 0.03]);
  mesh(new THREE.BoxGeometry(0.1, 0.02, 0.02), dark, g, [0, -0.13, 0.06]);
  // place across the torso, neck to her left
  g.scale.setScalar(0.85);
  g.position.set(0.02, -0.07, 0.2);
  g.rotation.set(0.05, 0, -1.15);
  return g;
}

/**
 * A relaxed hand in the hand joint's space: palm facing the body, fingers
 * gently curled (more toward the little finger), thumb resting in front.
 * Merged into one geometry. `side` is +1 for her left hand, -1 for her right.
 */
function handGeometry(side: number) {
  const parts: THREE.BufferGeometry[] = [];
  const M = () => new THREE.Matrix4();
  const place = (g: THREE.BufferGeometry, m: THREE.Matrix4) => {
    g.applyMatrix4(m);
    // RoundedBoxGeometry is non-indexed; the others are indexed. Merge needs one kind.
    if (g.index) {
      parts.push(g.toNonIndexed());
      g.dispose();
    } else parts.push(g);
  };
  // palm: a slim, rounded slab, a little wider at the knuckles, with a soft pad by the thumb
  const palm = new THREE.CapsuleGeometry(0.027, 0.03, 6, 14);
  palm.scale(0.36, 1, 1);
  place(palm, M().makeTranslation(-side * 0.002, -0.045, 0.001));
  place(new THREE.SphereGeometry(0.015, 12, 10), M().makeTranslation(-side * 0.006, -0.037, 0.019).multiply(M().makeScale(0.7, 1.35, 0.85)));
  // fingers, index (front, by the thumb) to little finger: three tapering joints each, gently curled
  const fingers = [
    { z: 0.0195, l: [0.024, 0.016, 0.014], r: 0.0066, spread: -0.06 },
    { z: 0.0068, l: [0.026, 0.018, 0.015], r: 0.0068, spread: -0.015 },
    { z: -0.0062, l: [0.025, 0.017, 0.014], r: 0.0064, spread: 0.03 },
    { z: -0.0185, l: [0.02, 0.013, 0.012], r: 0.0056, spread: 0.08 },
  ];
  fingers.forEach((f, i) => {
    const curls = [0.18 + i * 0.06, 0.32 + i * 0.07, 0.22 + i * 0.05];
    let frame = M().makeTranslation(-side * 0.002, -0.07, f.z).multiply(M().makeRotationX(f.spread));
    f.l.forEach((len, k) => {
      const r = f.r * (1 - k * 0.1);
      frame = frame.multiply(M().makeRotationZ(-side * curls[k]));
      place(new THREE.CapsuleGeometry(r, Math.max(len - r, 0.002), 4, 10), frame.clone().multiply(M().makeTranslation(0, -len / 2, 0)));
      frame = frame.multiply(M().makeTranslation(0, -len, 0));
    });
  });
  // thumb: lies along the front of the index finger, turned in toward the palm
  let thumb = M().makeTranslation(-side * 0.007, -0.03, 0.024).multiply(M().makeRotationX(-0.32)).multiply(M().makeRotationZ(-side * 0.42));
  for (const [len, r, bend] of [[0.022, 0.0082, 0], [0.017, 0.0072, 0.25]] as const) {
    thumb = thumb.multiply(M().makeRotationZ(-side * bend));
    place(new THREE.CapsuleGeometry(r, len - r, 4, 10), thumb.clone().multiply(M().makeTranslation(0, -len / 2, 0)));
    thumb = thumb.multiply(M().makeTranslation(0, -len, 0));
  }
  const merged = mergeGeometries(parts)!;
  parts.forEach((g) => g.dispose());
  return merged;
}
