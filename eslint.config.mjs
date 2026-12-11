import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // React Three Fiber scenes mutate three.js objects (materials, uniforms,
    // cameras, textures) inside useFrame every frame by design. The React
    // Compiler immutability rule can't distinguish this from state mutation,
    // so it is disabled only for the 3D scene folders.
    files: ["src/components/world/**", "src/components/character/**", "src/components/interiors/**", "src/components/frogs/**"],
    rules: { "react-hooks/immutability": "off" },
  },
  {
    // The apps show the player's own images from local blob: URLs, which
    // next/image cannot optimise, so plain <img> is the right element here.
    files: ["src/components/applications/**"],
    rules: { "@next/next/no-img-element": "off" },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
