"use client";
/**
 * The four village houses, each with its own architectural identity:
 *  - Art Studio: timber-framed cottage with big studio windows and a paint-splashed door
 *  - Journal House: round lavender cottage with a thatched cone roof and a bay window
 *  - Memory House: fieldstone cottage with ivy and a porch strung with polaroids
 *  - Music House: sky-blue plank cabin with a round window, fairy lights and a note weathervane
 */
import { useMemo, useRef, type ReactNode } from "react";
import * as THREE from "three";
import { RoundedBox } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { HOUSES, type HouseDef } from "@/world/layout";
import { useInteractable, triggerById } from "@/interaction/registry";
import { enterHouse } from "@/world/transitions";
import { world } from "@/world/runtime";
import { getMaterials } from "../materials";
import { plasterTexture, stoneWallTexture, plankTexture, thatchTexture } from "../textures";
import { useCameraBlocker } from "../useCameraBlocker";
import { GableRoof, Window, Door, Chimney, WallLantern, Foundation, FlowerBox } from "./HouseParts";

function useHouseDoor(house: HouseDef) {
  const id = `door-${house.id}`;
  useInteractable({
    id,
    label: `enter the ${house.name}`,
    x: house.doorstep.x,
    z: house.doorstep.z,
    radius: 2.3,
    location: "village",
    action: () => enterHouse(house.id),
  });
  return (e: { delta: number }) => {
    if (e.delta > 6) return; // that was a camera drag, not a click
    triggerById(id);
  };
}

function HouseShell({ house, children, walls }: { house: HouseDef; children: ReactNode; walls: ReactNode }) {
  const wallRef = useRef<THREE.Group>(null);
  useCameraBlocker(wallRef);
  return (
    <group position={[house.x, house.elevation, house.z]} rotation={[0, house.rotation, 0]}>
      <group ref={wallRef}>{walls}</group>
      {children}
    </group>
  );
}

// ---------------------------------------------------------------- Art Studio
function ArtStudioHouse({ house }: { house: HouseDef }) {
  const onDoor = useHouseDoor(house);
  const m = getMaterials();
  const { width: w, depth: d } = house;
  const H = 3.0;
  const wallMat = useMemo(() => new THREE.MeshStandardMaterial({ map: plasterTexture("#f6ead8", [2, 1]), roughness: 0.95 }), []);
  const beam = m.woodDark;
  const timber = (
    <group>
      {/* corner posts */}
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} material={beam} position={[sx * (w / 2 - 0.02), H / 2, sz * (d / 2 - 0.02)]} castShadow>
            <boxGeometry args={[0.2, H, 0.2]} />
          </mesh>
        )),
      )}
      {/* mid and top beams on all sides */}
      {[1.55, H - 0.06].map((y) => (
        <group key={y}>
          <mesh material={beam} position={[0, y, d / 2 + 0.02]}>
            <boxGeometry args={[w, 0.14, 0.08]} />
          </mesh>
          <mesh material={beam} position={[0, y, -d / 2 - 0.02]}>
            <boxGeometry args={[w, 0.14, 0.08]} />
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} material={beam} position={[s * (w / 2 + 0.02), y, 0]}>
              <boxGeometry args={[0.08, 0.14, d]} />
            </mesh>
          ))}
        </group>
      ))}
      {/* diagonal braces on the front */}
      {[-1, 1].map((s) => (
        <mesh key={s} material={beam} position={[s * (w / 2 - 0.75), 2.25, d / 2 + 0.02]} rotation={[0, 0, s * 0.75]}>
          <boxGeometry args={[0.1, 1.5, 0.07]} />
        </mesh>
      ))}
    </group>
  );
  return (
    <HouseShell
      house={house}
      walls={
        <>
          <Foundation width={w} depth={d} />
          <mesh material={wallMat} position={[0, H / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, H, d]} />
          </mesh>
          <GableRoof width={w} depth={d} wallHeight={H} pitch={2.5} color="#d9928e" wallMaterial={wallMat} />
        </>
      }
    >
      {timber}
      <Chimney position={[-w / 4, H + 1.0, -d / 4]} height={2.1} />
      <Door position={[0, 0, d / 2]} color="#8fbcd6" onClick={onDoor}>
        {/* paint splashes */}
        {[["#e8848f", -0.25, 1.6], ["#f6d77d", 0.2, 1.75], ["#9dbb86", 0.05, 0.4], ["#c3b3dc", -0.2, 0.75], ["#f3b38a", 0.3, 1.1]].map(([c, x, y], i) => (
          <mesh key={i} position={[x as number, y as number, 0.11]}>
            <circleGeometry args={[0.05 + (i % 3) * 0.02, 12]} />
            <meshStandardMaterial color={c as string} roughness={0.4} />
          </mesh>
        ))}
      </Door>
      <WallLantern position={[0.85, 2.2, d / 2 + 0.12]} />
      <Window position={[-2.3, 1.55, d / 2 + 0.03]} width={1.1} height={1.2} flowerBox={["#f4b6c2", "#f7efe2", "#e8848f"]} />
      <Window position={[2.3, 1.55, d / 2 + 0.03]} width={1.1} height={1.2} flowerBox={["#c3b3dc", "#f4b6c2", "#f6d77d"]} />
      {/* tall studio windows on both sides */}
      {[-1, 1].map((s) => (
        <Window key={s} position={[s * (w / 2 + 0.03), 1.55, 0]} rotationY={(s * Math.PI) / 2} width={2.4} height={2.0} panes={[4, 3]} />
      ))}
      {/* round gable window */}
      <group position={[0, H + 1.0, d / 2 + 0.02]}>
        <mesh material={m.windowGlass}>
          <circleGeometry args={[0.42, 24]} />
        </mesh>
        <mesh material={m.white}>
          <torusGeometry args={[0.44, 0.05, 6, 24]} />
        </mesh>
      </group>
      {/* palette sign */}
      <group position={[-0.95, 2.35, d / 2 + 0.35]}>
        <mesh material={m.iron} position={[0, 0.25, -0.15]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.015, 0.015, 0.4, 6]} />
        </mesh>
        <mesh position={[0, 0, 0]} rotation={[0, 0, 0.2]} castShadow>
          <cylinderGeometry args={[0.28, 0.28, 0.04, 20]} />
          <meshStandardMaterial color="#e9cfa6" roughness={0.7} />
        </mesh>
      </group>
      <OutdoorEasel position={[2.0, 0, d / 2 + 1.4]} />
    </HouseShell>
  );
}

function OutdoorEasel({ position }: { position: [number, number, number] }) {
  const m = getMaterials();
  return (
    <group position={position} rotation={[0, -0.5, 0]}>
      {[-0.28, 0.28].map((x) => (
        <mesh key={x} material={m.wood} position={[x, 0.75, 0]} rotation={[0.08, 0, -x * 0.25]} castShadow>
          <boxGeometry args={[0.05, 1.55, 0.05]} />
        </mesh>
      ))}
      <mesh material={m.wood} position={[0, 0.7, -0.35]} rotation={[-0.4, 0, 0]} castShadow>
        <boxGeometry args={[0.05, 1.5, 0.05]} />
      </mesh>
      <mesh material={m.wood} position={[0, 0.72, 0.04]}>
        <boxGeometry args={[0.7, 0.04, 0.08]} />
      </mesh>
      {/* a little painting of the cherry tree */}
      <group position={[0, 1.08, 0.06]} rotation={[-0.08, 0, 0]}>
        <mesh castShadow>
          <boxGeometry args={[0.7, 0.55, 0.03]} />
          <meshStandardMaterial color="#fbf7f0" />
        </mesh>
        <mesh position={[0, -0.12, 0.017]}>
          <planeGeometry args={[0.66, 0.26]} />
          <meshStandardMaterial color="#9dbb86" />
        </mesh>
        <mesh position={[0, 0.12, 0.017]}>
          <planeGeometry args={[0.66, 0.22]} />
          <meshStandardMaterial color="#cfe5ee" />
        </mesh>
        <mesh position={[0.05, 0.07, 0.02]}>
          <circleGeometry args={[0.14, 16]} />
          <meshStandardMaterial color="#f4b6c2" />
        </mesh>
        <mesh position={[0.05, -0.08, 0.019]}>
          <planeGeometry args={[0.03, 0.16]} />
          <meshStandardMaterial color="#8a5f43" />
        </mesh>
      </group>
      {/* paint pots */}
      {["#e8848f", "#9cc3dd", "#f6d77d"].map((c, i) => (
        <mesh key={c} position={[-0.45 + i * 0.16, 0.07, 0.3 + (i % 2) * 0.1]} castShadow>
          <cylinderGeometry args={[0.06, 0.06, 0.13, 12]} />
          <meshStandardMaterial color={c} roughness={0.5} />
        </mesh>
      ))}
    </group>
  );
}

// ---------------------------------------------------------------- Journal House
function JournalHouse({ house }: { house: HouseDef }) {
  const onDoor = useHouseDoor(house);
  const m = getMaterials();
  const R = 2.85;
  const H = 2.8;
  const wallMat = useMemo(() => new THREE.MeshStandardMaterial({ map: plasterTexture("#efe5ef", [4, 1]), roughness: 0.95 }), []);
  const thatch = useMemo(() => new THREE.MeshStandardMaterial({ map: thatchTexture("#d6b57c", [6, 2]), roughness: 1 }), []);
  return (
    <HouseShell
      house={house}
      walls={
        <>
          <Foundation width={R * 2} depth={R * 2} round />
          <mesh material={wallMat} position={[0, H / 2, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[R, R, H, 40]} />
          </mesh>
          {/* thatched cone with a soft drooping rim */}
          <mesh material={thatch} position={[0, H + 1.35, 0]} castShadow receiveShadow>
            <coneGeometry args={[R + 0.75, 2.9, 40, 4]} />
          </mesh>
          <mesh material={thatch} position={[0, H - 0.02, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <torusGeometry args={[R + 0.55, 0.22, 8, 40]} />
          </mesh>
          {/* bay window bump */}
          <group rotation={[0, -0.85, 0]}>
            <mesh material={wallMat} position={[0, 1.1, R + 0.05]} castShadow>
              <boxGeometry args={[1.7, 1.6, 0.9]} />
            </mesh>
            <mesh material={thatch} position={[0, 2.05, R + 0.15]} rotation={[0.35, 0, 0]} castShadow>
              <boxGeometry args={[1.95, 0.14, 1.2]} />
            </mesh>
          </group>
        </>
      }
    >
      <mesh position={[0, H + 2.85, 0]} castShadow>
        <sphereGeometry args={[0.18, 12, 10]} />
        <meshStandardMaterial color="#b9a6d6" roughness={0.6} />
      </mesh>
      <Chimney position={[1.2, H + 0.6, -1.0]} height={2.1} color="#c4b2a3" />
      <Door position={[0, 0, R - 0.02]} color="#b9a6d6" rounded height={1.8} onClick={onDoor} />
      <WallLantern position={[-0.85, 2.05, R + 0.12]} />
      {/* windows around the curve */}
      {[0.85, 2.2, -2.2, Math.PI].map((a) => (
        <Window key={a} position={[Math.sin(a) * (R + 0.02), 1.5, Math.cos(a) * (R + 0.02)]} rotationY={a} width={0.75} height={0.85} arched shutterColor="#c3b3dc" />
      ))}
      <group rotation={[0, -0.85, 0]}>
        <Window position={[0, 1.15, R + 0.52]} width={1.3} height={0.95} panes={[3, 2]} flowerBox={["#f4b6c2", "#f7efe2"]} />
      </group>
      {/* climbing roses either side of the door */}
      {[-1, 1].map((s) => (
        <group key={s} position={[s * 0.95, 0, R + 0.05]}>
          {[0.4, 0.9, 1.4, 1.85].map((y, i) => (
            <group key={y} position={[Math.sin(i * 2.1) * 0.08, y, 0]}>
              <mesh>
                <sphereGeometry args={[0.18, 8, 6]} />
                <meshStandardMaterial color="#7da666" roughness={0.9} />
              </mesh>
              <mesh position={[0.06, 0.08, 0.12]}>
                <sphereGeometry args={[0.07, 8, 6]} />
                <meshStandardMaterial color={i % 2 ? "#f4b6c2" : "#e8848f"} roughness={0.6} />
              </mesh>
            </group>
          ))}
        </group>
      ))}
      {/* a stack of books on a little crate */}
      <group position={[-1.6, 0, R + 0.9]} rotation={[0, 0.3, 0]}>
        <RoundedBox args={[0.5, 0.4, 0.4]} radius={0.03} position={[0, 0.2, 0]} material={m.wood} castShadow />
        {["#c3b3dc", "#f4b6c2", "#9dbb86"].map((c, i) => (
          <mesh key={c} position={[0, 0.43 + i * 0.055, 0]} rotation={[0, i * 0.3, 0]} castShadow>
            <boxGeometry args={[0.32, 0.05, 0.23]} />
            <meshStandardMaterial color={c} roughness={0.7} />
          </mesh>
        ))}
      </group>
    </HouseShell>
  );
}

// ---------------------------------------------------------------- Memory House
function MemoryHouse({ house }: { house: HouseDef }) {
  const onDoor = useHouseDoor(house);
  const m = getMaterials();
  const { width: w, depth: d } = house;
  const H = 2.75;
  const wallMat = useMemo(() => new THREE.MeshStandardMaterial({ map: stoneWallTexture("#d6c8b4", [2.5, 1.2]), roughness: 0.95 }), []);
  const gableMat = useMemo(() => new THREE.MeshStandardMaterial({ map: plasterTexture("#f3e4d0", [1, 1]), roughness: 0.95 }), []);
  const photoColors = ["#f4b6c2", "#9cc3dd", "#f6d77d", "#9dbb86", "#c3b3dc", "#f3b38a"];
  const polaroids = useMemo(() => {
    const out: Array<{ x: number; y: number; r: number }> = [];
    for (let i = 0; i < 6; i++) {
      const t = (i + 0.5) / 6;
      const x = -1.2 + t * 2.4;
      const sag = Math.sin(t * Math.PI) * 0.22;
      out.push({ x, y: 2.48 - sag - 0.12, r: (i % 2 ? 1 : -1) * 0.12 });
    }
    return out;
  }, []);
  const stringCurve = useMemo(
    () => new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => new THREE.Vector3(-1.3 + (i / 8) * 2.6, 2.48 - Math.sin((i / 8) * Math.PI) * 0.22, 0))),
    [],
  );
  return (
    <HouseShell
      house={house}
      walls={
        <>
          <Foundation width={w} depth={d} />
          <mesh material={wallMat} position={[0, H / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, H, d]} />
          </mesh>
          <GableRoof width={w} depth={d} wallHeight={H} pitch={2.2} color="#a39cc0" wallMaterial={gableMat} />
        </>
      }
    >
      <Chimney position={[w / 4, H + 0.9, d / 5]} height={2.0} color="#bdb1a3" />
      <Door position={[0, 0, d / 2]} color="#f2b48a" onClick={onDoor} />
      <Window position={[-2.0, 1.45, d / 2 + 0.03]} width={1.0} height={1.05} shutterColor="#9cc3dd" flowerBox={["#f3b38a", "#f7efe2"]} />
      <Window position={[2.0, 1.45, d / 2 + 0.03]} width={1.0} height={1.05} shutterColor="#9cc3dd" flowerBox={["#f4b6c2", "#f6d77d"]} />
      {[-1, 1].map((s) => (
        <Window key={s} position={[s * (w / 2 + 0.03), 1.45, 0.6]} rotationY={(s * Math.PI) / 2} width={1.0} height={1.05} shutterColor="#9cc3dd" />
      ))}
      {/* porch: posts + little canopy */}
      <group position={[0, 0, d / 2 + 1.05]}>
        {[-1.3, 1.3].map((x) => (
          <mesh key={x} material={m.woodLight} position={[x, 1.3, 0]} castShadow>
            <cylinderGeometry args={[0.07, 0.08, 2.6, 8]} />
          </mesh>
        ))}
        <mesh position={[0, 2.68, -0.45]} rotation={[0.28, 0, 0]} castShadow>
          <boxGeometry args={[3.1, 0.1, 1.3]} />
          <meshStandardMaterial color="#a39cc0" roughness={0.8} />
        </mesh>
        {/* polaroid string */}
        <mesh>
          <tubeGeometry args={[stringCurve, 20, 0.008, 4, false]} />
          <meshStandardMaterial color="#8a5f43" />
        </mesh>
        {polaroids.map((p, i) => (
          <group key={i} position={[p.x, p.y, 0.01]} rotation={[0, 0, p.r]}>
            <mesh material={m.white} castShadow>
              <boxGeometry args={[0.2, 0.24, 0.01]} />
            </mesh>
            <mesh position={[0, 0.02, 0.006]}>
              <planeGeometry args={[0.16, 0.15]} />
              <meshStandardMaterial color={photoColors[i]} />
            </mesh>
            <mesh position={[0, 0.12, 0.01]}>
              <boxGeometry args={[0.03, 0.04, 0.02]} />
              <meshStandardMaterial color="#c9a27a" />
            </mesh>
          </group>
        ))}
      </group>
      {/* ivy climbing the corners */}
      {[[-w / 2, d / 2], [w / 2, d / 2], [-w / 2, -d / 2]].map(([x, z], k) => (
        <group key={k} position={[x, 0, z]}>
          {Array.from({ length: 9 }, (_, i) => (
            <mesh key={i} position={[Math.sin(i * 1.7) * 0.18, 0.25 + i * 0.27, Math.cos(i * 2.3) * 0.18]}>
              <sphereGeometry args={[0.2 - i * 0.012, 7, 6]} />
              <meshStandardMaterial color={i % 2 ? "#6f9a5c" : "#7fab68"} roughness={0.9} />
            </mesh>
          ))}
        </group>
      ))}
      <FlowerBox position={[1.9, 0.12, d / 2 + 0.45]} width={0.9} colors={["#f3b38a", "#f4b6c2"]} />
    </HouseShell>
  );
}

// ---------------------------------------------------------------- Music House
function MusicHouse({ house }: { house: HouseDef }) {
  const onDoor = useHouseDoor(house);
  const m = getMaterials();
  const { width: w, depth: d } = house;
  const H = 2.85;
  const wallMat = useMemo(() => new THREE.MeshStandardMaterial({ map: plankTexture("#9cc3dd", [1.5, 2.5]), roughness: 0.85 }), []);
  const fairyMats = useMemo(
    () => ["#ffd27f", "#f7a8c0", "#c3b3dc", "#a8e0ff"].map((c) => new THREE.MeshStandardMaterial({ color: c, emissive: new THREE.Color(c), emissiveIntensity: 0.4 })),
    [],
  );
  useFrame((state) => {
    const t = state.clock.elapsedTime;
    fairyMats.forEach((mat, i) => {
      mat.emissiveIntensity = 0.35 + world.nightAmount * 2.2 * (0.75 + 0.25 * Math.sin(t * 2 + i * 1.7));
    });
  });
  const pitch = 2.6;
  const bulbs = useMemo(() => {
    const out: Array<[number, number, number]> = [];
    const half = w / 2 + 0.45;
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      const x = -half + t * half * 2;
      const y = H + pitch - Math.abs(x) * (pitch / (w / 2)) - 0.12 - Math.sin(t * Math.PI * 6) * 0.04;
      out.push([x, Math.max(H - 0.25, y), d / 2 + 0.5]);
    }
    return out;
  }, [w, d]);
  return (
    <HouseShell
      house={house}
      walls={
        <>
          <Foundation width={w} depth={d} />
          <mesh material={wallMat} position={[0, H / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, H, d]} />
          </mesh>
          <GableRoof width={w} depth={d} wallHeight={H} pitch={pitch} color="#617699" wallMaterial={wallMat} />
        </>
      }
    >
      {/* white trim */}
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} material={m.white} position={[sx * (w / 2 - 0.02), H / 2, sz * (d / 2 - 0.02)]} castShadow>
            <boxGeometry args={[0.16, H, 0.16]} />
          </mesh>
        )),
      )}
      <Door position={[0, 0, d / 2]} color="#f7efe2" onClick={onDoor}>
        {/* a little music note on the door */}
        <group position={[0, 1.45, 0.11]}>
          <mesh position={[-0.04, -0.08, 0]}>
            <circleGeometry args={[0.06, 14]} />
            <meshStandardMaterial color="#617699" />
          </mesh>
          <mesh position={[0.015, 0.04, 0]}>
            <planeGeometry args={[0.022, 0.25]} />
            <meshStandardMaterial color="#617699" />
          </mesh>
        </group>
      </Door>
      <WallLantern position={[-0.85, 2.15, d / 2 + 0.12]} />
      <Window position={[-2.2, 1.5, d / 2 + 0.03]} width={1.1} height={1.1} shutterColor="#f7efe2" flowerBox={["#f6d77d", "#9cc3dd"]} />
      <Window position={[2.2, 1.5, d / 2 + 0.03]} width={1.1} height={1.1} shutterColor="#f7efe2" flowerBox={["#f4b6c2", "#c3b3dc"]} />
      {[-1, 1].map((s) => (
        <Window key={s} position={[s * (w / 2 + 0.03), 1.5, -0.4]} rotationY={(s * Math.PI) / 2} width={1.3} height={1.1} panes={[3, 2]} />
      ))}
      {/* round porthole window in the gable */}
      <group position={[0, H + 1.05, d / 2 + 0.02]}>
        <mesh material={m.windowGlass}>
          <circleGeometry args={[0.45, 24]} />
        </mesh>
        <mesh material={m.white}>
          <torusGeometry args={[0.47, 0.06, 6, 24]} />
        </mesh>
        <mesh material={m.white}>
          <boxGeometry args={[0.9, 0.04, 0.03]} />
        </mesh>
        <mesh material={m.white}>
          <boxGeometry args={[0.04, 0.9, 0.03]} />
        </mesh>
      </group>
      {/* fairy lights along the front eaves */}
      {bulbs.map((p, i) => (
        <mesh key={i} position={p} material={fairyMats[i % fairyMats.length]}>
          <sphereGeometry args={[0.05, 8, 6]} />
        </mesh>
      ))}
      {/* music-note weathervane */}
      <group position={[0, H + pitch + 0.15, d / 2 - 0.3]}>
        <mesh material={m.iron} position={[0, 0.45, 0]}>
          <cylinderGeometry args={[0.02, 0.02, 0.9, 6]} />
        </mesh>
        <group position={[0, 0.95, 0]}>
          <mesh material={m.iron} position={[-0.09, -0.12, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.09, 0.09, 0.03, 14]} />
          </mesh>
          <mesh material={m.iron} position={[0, 0.06, 0]}>
            <boxGeometry args={[0.03, 0.4, 0.03]} />
          </mesh>
          <mesh material={m.iron} position={[0.08, 0.22, 0]} rotation={[0, 0, -0.5]}>
            <boxGeometry args={[0.18, 0.05, 0.03]} />
          </mesh>
        </group>
      </group>
      {/* porch bench + a ukulele leaning on it */}
      <group position={[2.4, 0, d / 2 + 0.9]} rotation={[0, -0.25, 0]}>
        <RoundedBox args={[1.1, 0.08, 0.38]} radius={0.02} position={[0, 0.42, 0]} material={m.wood} castShadow />
        {[-0.45, 0.45].map((x) => (
          <mesh key={x} material={m.woodDark} position={[x, 0.2, 0]}>
            <boxGeometry args={[0.07, 0.4, 0.32]} />
          </mesh>
        ))}
        <group position={[-0.2, 0.62, 0.05]} rotation={[0, 0, 0.35]}>
          <mesh castShadow>
            <sphereGeometry args={[0.13, 14, 10]} />
            <meshStandardMaterial color="#e8b27d" roughness={0.5} />
          </mesh>
          <mesh position={[0, 0.14, 0]} castShadow>
            <sphereGeometry args={[0.1, 14, 10]} />
            <meshStandardMaterial color="#e8b27d" roughness={0.5} />
          </mesh>
          <mesh material={m.woodDark} position={[0, 0.38, 0]}>
            <boxGeometry args={[0.04, 0.32, 0.03]} />
          </mesh>
        </group>
      </group>
    </HouseShell>
  );
}

export function Houses() {
  const byId = Object.fromEntries(HOUSES.map((h) => [h.id, h]));
  return (
    <group>
      <ArtStudioHouse house={byId.art} />
      <JournalHouse house={byId.journal} />
      <MemoryHouse house={byId.memory} />
      <MusicHouse house={byId.music} />
    </group>
  );
}
