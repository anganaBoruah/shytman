/**
 * Shared wind: one set of uniforms ticked once per frame, injected into any
 * MeshStandardMaterial so foliage, grass and flowers sway together.
 */
import * as THREE from "three";

export const windUniforms = {
  uTime: { value: 0 },
  uWind: { value: 1 },
  /** Where the player is, so low plants can bend out of her way. */
  uPlayer: { value: new THREE.Vector3(0, -999, 0) },
};

/**
 * @param strength how far the top moves
 * @param heightStart below this local Y nothing moves (trunks, stems)
 * @param flutter adds a small fast leaf flutter
 * @param pushRadius if > 0, plants whose base is within this many metres of
 *   the player bend away from her instead of passing through her legs
 */
export function applyWind(material: THREE.Material, strength = 1, heightStart = 0, flutter = 0.3, pushRadius = 0) {
  const m = material as THREE.MeshStandardMaterial;
  // keep any shader changes the material already has
  const prevCompile = m.onBeforeCompile.bind(m);
  const prevKey = m.customProgramCacheKey.bind(m)();
  m.onBeforeCompile = (shader, renderer) => {
    prevCompile(shader, renderer);
    shader.uniforms.uTime = windUniforms.uTime;
    shader.uniforms.uWind = windUniforms.uWind;
    shader.uniforms.uPlayer = windUniforms.uPlayer;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uTime;
uniform float uWind;
uniform vec3 uPlayer;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
{
  vec3 basePos = vec3(0.0);
  #ifdef USE_INSTANCING
    basePos = instanceMatrix[3].xyz;
  #endif
  basePos += (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float h = max(position.y - ${heightStart.toFixed(3)}, 0.0);
  float phase = basePos.x * 0.21 + basePos.z * 0.17;
  float gust = 0.6 + 0.4 * sin(uTime * 0.35 + basePos.x * 0.03);
  float sway = sin(uTime * 1.25 + phase) * gust;
  float sway2 = cos(uTime * 0.95 + phase * 1.3) * gust;
  float fl = sin(uTime * 7.0 + position.x * 9.0 + position.z * 7.0 + phase) * ${flutter.toFixed(3)};
  float k = ${strength.toFixed(3)} * uWind * h * h * 0.05;
  transformed.x += (sway + fl * 0.3) * k;
  transformed.z += (sway2 * 0.6 + fl * 0.3) * k;
}`,
      );
    if (pushRadius > 0) {
      // Same as three's project_vertex, but the bend-away is added in world space
      // (after the instance's own rotation and scale), so it always points away from her.
      shader.vertexShader = shader.vertexShader.replace(
        "#include <project_vertex>",
        `vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
#endif
vec4 worldPos = modelMatrix * mvPosition;
{
  vec4 rootPos = vec4(0.0, 0.0, 0.0, 1.0);
  #ifdef USE_INSTANCING
    rootPos = instanceMatrix * rootPos;
  #endif
  rootPos = modelMatrix * rootPos;
  vec2 away = rootPos.xz - uPlayer.xz;
  float d = length(away);
  vec2 dir = d > 0.0001 ? away / d : vec2(1.0, 0.0);
  float near = 1.0 - smoothstep(${(pushRadius * 0.35).toFixed(3)}, ${pushRadius.toFixed(3)}, d);
  near *= 1.0 - smoothstep(0.6, 1.4, abs(rootPos.y - uPlayer.y));
  float up = clamp(worldPos.y - rootPos.y, 0.0, 1.2);
  worldPos.xz += dir * near * up * 1.1;
  worldPos.y -= near * up * 0.45;
}
mvPosition = viewMatrix * worldPos;
gl_Position = projectionMatrix * mvPosition;`,
      );
    }
  };
  m.customProgramCacheKey = () => `${prevKey}|wind-${strength}-${heightStart}-${flutter}-${pushRadius}`;
  return m;
}
