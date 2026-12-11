"use client";
/**
 * Sky dome, sun/moon, hemisphere light and fog, all driven by world.timeOfDay.
 * The sun's shadow camera follows the player so shadows stay crisp nearby.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { player, world } from "@/world/runtime";
import { createSkyState, skyAt } from "@/world/palette";
import { useSettings } from "@/store/settingsStore";
import { damp } from "@/lib/math";

const RAIN_FOG = new THREE.Color("#9aa3ad");

const skyVertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * p;
  gl_Position.z = gl_Position.w; // keep at the far plane
}`;

const skyFragment = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uNight;
uniform float uTime;
varying vec3 vDir;

float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }

void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uHorizon, uZenith, smoothstep(0.0, 0.55, h));
  col = mix(col, uGround, smoothstep(0.0, -0.25, h));
  // soft sun glow + disc
  float s = max(dot(d, normalize(uSunDir)), 0.0);
  col += uSunColor * (pow(s, 12.0) * 0.25 + pow(s, 600.0) * 1.2) * (1.0 - uNight * 0.6);
  // stars at night
  if (uNight > 0.01 && h > 0.0) {
    vec3 cell = floor(d * 220.0);
    float star = step(0.9965, hash(cell));
    float tw = 0.6 + 0.4 * sin(uTime * 2.0 + hash(cell + 1.0) * 30.0);
    col += vec3(star * tw * uNight * smoothstep(0.05, 0.3, h));
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export function WorldLighting({ interior = false }: { interior?: boolean }) {
  const { scene, gl } = useThree();
  const sky = useMemo(() => createSkyState(), []);
  const sun = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const ambient = useRef<THREE.AmbientLight>(null);
  const quality = useSettings((s) => s.quality);

  const skyMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: skyVertex,
        fragmentShader: skyFragment,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          uZenith: { value: new THREE.Color() },
          uHorizon: { value: new THREE.Color() },
          uGround: { value: new THREE.Color() },
          uSunDir: { value: new THREE.Vector3(0, 1, 0) },
          uSunColor: { value: new THREE.Color() },
          uNight: { value: 0 },
          uTime: { value: 0 },
        },
      }),
    [],
  );
  useEffect(() => () => skyMat.dispose(), [skyMat]);

  useEffect(() => {
    scene.fog = new THREE.Fog("#e5eadf", 60, 170);
    return () => {
      scene.fog = null;
    };
  }, [scene]);

  const isMobile = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
  const shadowSize = quality === "low" ? 512 : quality === "high" ? 2048 : isMobile ? 1024 : 2048;

  useEffect(() => {
    const l = sun.current;
    if (!l) return;
    l.shadow.mapSize.set(shadowSize, shadowSize);
    l.shadow.map?.dispose();
    l.shadow.map = null;
  }, [shadowSize]);

  useEffect(() => {
    gl.toneMappingExposure = 1.0;
  }, [gl]);

  useFrame((state, dt) => {
    skyAt(world.timeOfDay, sky);
    world.nightAmount = damp(world.nightAmount, sky.night, 4, dt);
    const u = skyMat.uniforms;
    u.uZenith.value.copy(sky.zenith);
    u.uHorizon.value.copy(sky.horizon);
    u.uGround.value.copy(sky.ground);
    u.uSunDir.value.copy(sky.sunDir);
    u.uSunColor.value.copy(sky.sun);
    u.uNight.value = sky.night;
    u.uTime.value = state.clock.elapsedTime;

    const rainDim = 1 - world.rain * 0.35;
    if (sun.current) {
      const l = sun.current;
      l.color.copy(sky.sun);
      l.intensity = sky.sunIntensity * rainDim * (interior ? 0.6 : 1);
      l.position.set(
        player.position.x + sky.sunDir.x * 40,
        player.position.y + sky.sunDir.y * 40,
        player.position.z + sky.sunDir.z * 40,
      );
      l.target.position.set(player.position.x, player.position.y, player.position.z);
      l.target.updateMatrixWorld();
    }
    if (hemi.current) {
      hemi.current.color.copy(sky.zenith).lerp(sky.horizon, 0.35);
      hemi.current.groundColor.copy(sky.ground);
      hemi.current.intensity = sky.hemiIntensity * rainDim;
    }
    if (ambient.current) ambient.current.intensity = sky.ambient + (interior ? 0.15 : 0);
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.color.copy(sky.fog).lerp(RAIN_FOG, world.rain * 0.4);
      scene.fog.near = interior ? 60 : 58 - world.rain * 25;
      scene.fog.far = interior ? 200 : 170 - world.rain * 60;
    }
  });

  return (
    <>
      {!interior && (
        <mesh material={skyMat} scale={400} frustumCulled={false} renderOrder={-1}>
          <sphereGeometry args={[1, 32, 16]} />
        </mesh>
      )}
      <hemisphereLight ref={hemi} intensity={1} />
      <ambientLight ref={ambient} intensity={0.25} />
      <directionalLight
        ref={sun}
        castShadow
        intensity={2}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-camera-left={-24}
        shadow-camera-right={24}
        shadow-camera-top={24}
        shadow-camera-bottom={-24}
        shadow-camera-near={1}
        shadow-camera-far={100}
      />
    </>
  );
}
