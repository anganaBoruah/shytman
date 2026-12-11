"use client";
/**
 * Small discoveries around the village: the mailbox (letters arrive one at a
 * time), the cherry tree's occasional whispers, and a note tucked behind a
 * tree near the edge of the world.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { MAILBOX, TREES, BENCHES, CENTRAL_TREE } from "@/world/layout";
import { heightAt } from "@/world/terrain";
import { player } from "@/world/runtime";
import { Mailbox } from "./Props";
import { spawnSparkle } from "./Sparkles";
import { useInteractable } from "@/interaction/registry";
import { useGameStore } from "@/store/gameStore";
import { playAction } from "@/components/character/CharacterController";
import { useLetters, loadLetters, hasUnreadLetters } from "@/lib/letters";
import { TREE_WHISPERS, TREE_SPECIAL } from "@/config/messages";
import { playChime } from "@/lib/audio";

// ------------------------------------------------------------------ mailbox
function MailboxSpot() {
  const read = useLetters((s) => s.read);
  const loaded = useLetters((s) => s.loaded);
  useEffect(() => {
    void loadLetters();
  }, []);
  const fx = Math.sin(MAILBOX.rotation);
  const fz = Math.cos(MAILBOX.rotation);
  const unread = loaded && hasUnreadLetters(read);
  useInteractable({
    id: "mailbox",
    label: unread ? "open the mailbox ✉" : "peek in the mailbox",
    x: MAILBOX.x + fx * 0.7,
    z: MAILBOX.z + fz * 0.7,
    radius: 1.5,
    location: "village",
    action: () => {
      playAction("interact", 0.8, { x: MAILBOX.x, z: MAILBOX.z });
      window.setTimeout(() => useGameStore.getState().openAppWith("letter", "mailbox"), 450);
    },
  });
  return <Mailbox hasLetter={unread} />;
}

// ------------------------------------------------------------------ tree whispers
let lastWhisper = -1;
function nextWhisper() {
  // now and then the tree says something a little more special
  if (Math.random() < 0.18) return TREE_SPECIAL;
  let i = Math.floor(Math.random() * TREE_WHISPERS.length);
  if (i === lastWhisper) i = (i + 1) % TREE_WHISPERS.length;
  lastWhisper = i;
  return TREE_WHISPERS[i];
}

function TreeWhispers() {
  const cooldown = useRef(0);
  const sitTime = useRef(0);
  const whisperedThisSit = useRef(false);
  const bench = BENCHES.find((b) => b.id === "tree-bench")!;

  useInteractable({
    id: "central-tree",
    label: "listen to the tree",
    x: CENTRAL_TREE.x,
    z: CENTRAL_TREE.z,
    radius: 2.5,
    location: "village",
    action: () => {
      const now = performance.now();
      if (now < cooldown.current) return;
      cooldown.current = now + 4000;
      playAction("interact", 1.0, { x: CENTRAL_TREE.x, z: CENTRAL_TREE.z });
      playChime("soft");
      spawnSparkle("petal", CENTRAL_TREE.x + (player.position.x - CENTRAL_TREE.x) * 0.4, 3.2, CENTRAL_TREE.z + (player.position.z - CENTRAL_TREE.z) * 0.4, 8, 1.2);
      useGameStore.getState().showToast(nextWhisper(), "whisper", 4200);
    },
  });

  // sitting quietly on the tree's bench, the tree sometimes says something on its own
  useFrame((_, dt) => {
    const seated = player.state === "sit" && Math.hypot(player.position.x - bench.x, player.position.z - bench.z) < 0.6;
    if (!seated) {
      sitTime.current = 0;
      whisperedThisSit.current = false;
      return;
    }
    sitTime.current += dt;
    if (!whisperedThisSit.current && sitTime.current > 11) {
      whisperedThisSit.current = true;
      spawnSparkle("petal", bench.x, 3, bench.z - 0.6, 6, 1);
      useGameStore.getState().showToast(nextWhisper(), "whisper", 4500);
    }
  });
  return null;
}

// ------------------------------------------------------------------ the note behind a tree
const NOTE_TREE = (() => {
  // a cherry tree out towards the north-east edge, away from the paths
  const target = { x: 24, z: -27 };
  const candidates = TREES.filter((t) => t.kind === "cherry" && Math.hypot(t.x, t.z) > 16);
  const pool = candidates.length ? candidates : TREES;
  return pool.reduce((best, t) => (Math.hypot(t.x - target.x, t.z - target.z) < Math.hypot(best.x - target.x, best.z - target.z) ? t : best), pool[0]);
})();

function HiddenNote() {
  const ref = useRef<THREE.Group>(null);
  const { pos, yaw, look } = useMemo(() => {
    const d = Math.hypot(NOTE_TREE.x, NOTE_TREE.z) || 1;
    const ox = NOTE_TREE.x / d;
    const oz = NOTE_TREE.z / d;
    const r = 0.38 * NOTE_TREE.scale + 0.12;
    const x = NOTE_TREE.x + ox * r;
    const z = NOTE_TREE.z + oz * r;
    return { pos: [x, heightAt(x, z), z] as [number, number, number], yaw: Math.atan2(ox, oz), look: { x: NOTE_TREE.x + ox * (r + 0.75), z: NOTE_TREE.z + oz * (r + 0.75) } };
  }, []);
  useInteractable({
    id: "tree-note",
    label: "a little note is tucked here",
    x: look.x,
    z: look.z,
    radius: 1.2,
    location: "village",
    action: () => {
      playAction("crouch", 1.1, { x: pos[0], z: pos[2] });
      window.setTimeout(() => useGameStore.getState().openAppWith("letter", "tree-note"), 600);
    },
  });
  useFrame((st) => {
    if (ref.current) ref.current.rotation.z = Math.sin(st.clock.elapsedTime * 1.3) * 0.05;
  });
  return (
    <group position={pos} rotation={[0, yaw, 0]}>
      <group ref={ref} position={[0, 0.55, 0]}>
        {/* a rolled note tied to the trunk with a ribbon */}
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.035, 0.035, 0.2, 12]} />
          <meshStandardMaterial color="#fff8ec" roughness={0.9} />
        </mesh>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <torusGeometry args={[0.038, 0.008, 6, 14]} />
          <meshStandardMaterial color="#e8848f" />
        </mesh>
        <mesh position={[0, -0.05, 0.01]} rotation={[0, 0, 0.3]}>
          <boxGeometry args={[0.012, 0.08, 0.004]} />
          <meshStandardMaterial color="#e8848f" />
        </mesh>
      </group>
    </group>
  );
}

export function Surprises() {
  return (
    <>
      <MailboxSpot />
      <TreeWhispers />
      <HiddenNote />
    </>
  );
}
