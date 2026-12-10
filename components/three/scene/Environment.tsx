"use client";

import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import {
  BackSide,
  Color,
  CompressedCubeTexture,
  ImageBitmapLoader,
  LinearFilter,
  LinearMipmapLinearFilter,
  SRGBColorSpace,
  type CompressedTextureMipmap,
} from "three";
import { useAppStore } from "@/lib/store";

export const NIGHT = {
  zenith: "#02070b",
  horizon: "#0a1e2a",
  fog: "#0a1e2a", // = horizon, so distant ground melts into the sky
  background: "#04090d",
} as const;

const skyUniforms = {
  zenith: { value: new Color(NIGHT.zenith) },
  horizon: { value: new Color(NIGHT.horizon) },
};

/** Gradient night sky with a soft blue glow on the horizon (blends into the fog). */
function Sky() {
  return (
    <mesh scale={1000} renderOrder={-1}>
      <sphereGeometry args={[1, 32, 16]} />
      <shaderMaterial
        side={BackSide}
        depthWrite={false}
        fog={false}
        uniforms={skyUniforms}
        vertexShader={
          /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`
        }
        fragmentShader={
          /* glsl */ `
          uniform vec3 zenith;
          uniform vec3 horizon;
          varying vec3 vDir;
          void main() {
            float h = clamp(vDir.y, 0.0, 1.0);
            vec3 col = mix(horizon, zenith, pow(h, 0.45));
            gl_FragColor = vec4(col, 1.0);
            #include <colorspace_fragment>
          }`
        }
      />
    </mesh>
  );
}

/**
 * Image-based lighting, prefiltered offline (npm run bake:env, see
 * scripts/bake-env/index.html): cool sky bands, the moon, warm city glow and a
 * blue bounce from the grid, as three's PMREMGenerator would build them at
 * load. Shipping the result skips that GPU work and its shader compiles on
 * every visit, and works offline on the kiosk.
 */
const ENV_URL = "/env/night-pmrem.png";
/** Texels are stored divided by this (see the bake page); the intensity scales back. */
const ENV_SCALE = 6;
const ENV_INTENSITY = 0.42;

type CubeFace = { width: number; height: number; mipmaps: CompressedTextureMipmap[] };

/**
 * Atlas → mipmapped cube texture flagged as a PMREM, so the renderer samples it
 * as-is. One band per mip level, six faces side by side; 8-bit sRGB data that
 * the GPU decodes (hardware sRGB) before filtering.
 */
function cubeFromAtlas(atlas: ImageBitmap): CompressedCubeTexture {
  const { width, height } = atlas;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("2D canvas unavailable");
  ctx.drawImage(atlas, 0, 0);
  const pixels = ctx.getImageData(0, 0, width, height).data;

  const faces: CubeFace[] = Array.from({ length: 6 }, () => ({ width: width / 6, height: width / 6, mipmaps: [] }));
  for (let size = width / 6, top = 0; top < height; top += size, size /= 2) {
    faces.forEach((face, f) => {
      const data = new Uint8Array(size * size * 4);
      for (let y = 0; y < size; y++) {
        const from = ((top + y) * width + f * size) * 4;
        data.set(pixels.subarray(from, from + size * 4), y * size * 4);
      }
      face.mipmaps.push({ data, width: size, height: size });
    });
  }

  // RGBA / unsigned byte are the defaults; three uploads each listed level as-is.
  const texture = new CompressedCubeTexture(faces);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = false;
  texture.isPMREMTexture = true;
  texture.needsUpdate = true;
  return texture;
}

let nightEnvironment: Promise<CompressedCubeTexture> | null = null;

/**
 * The baked map, fetched and decoded once (through three's loading manager, so
 * the intro's progress counts it). Not a suspending useLoader: suspending the
 * canvas tree makes React render the whole stage twice on first load.
 */
function loadNightEnvironment(): Promise<CompressedCubeTexture> {
  nightEnvironment ??= new ImageBitmapLoader()
    .setOptions({ premultiplyAlpha: "none", colorSpaceConversion: "none" })
    .loadAsync(ENV_URL)
    .then(cubeFromAtlas);
  return nightEnvironment;
}

// Start the download with this chunk, while the canvas creates its WebGL context.
if (typeof window !== "undefined") void loadNightEnvironment().catch(() => undefined);

/**
 * Puts the baked map on the scene, then lets the stage compile (see Precompile
 * in CanvasRoot). Shared with the hospital scene, which then drives the
 * intensity from its time of day.
 */
export function BakedEnvironment() {
  const get = useThree((s) => s.get);
  const setEnvReady = useAppStore((s) => s.setEnvReady);

  useEffect(() => {
    let alive = true;
    let restore: (() => void) | null = null;
    loadNightEnvironment()
      .then((texture) => {
        if (!alive) return;
        const scene = get().scene;
        const previous = { map: scene.environment, intensity: scene.environmentIntensity };
        scene.environment = texture;
        scene.environmentIntensity = ENV_INTENSITY * ENV_SCALE;
        restore = () => {
          scene.environment = previous.map;
          scene.environmentIntensity = previous.intensity;
        };
      })
      // Without it the glass only reflects less: never hold the stage back.
      .catch(() => undefined)
      .finally(() => alive && setEnvReady(true));
    return () => {
      alive = false;
      restore?.();
      setEnvReady(false);
    };
  }, [get, setEnvReady]);
  return null;
}

/** Night environment: background, fog, sky dome and the baked lighting map (gives the glass something to reflect). */
export function SceneEnvironment() {
  return (
    <>
      <color attach="background" args={[NIGHT.background]} />
      <fog attach="fog" args={[NIGHT.fog, 55, 150]} />
      <Sky />
      <BakedEnvironment />
    </>
  );
}
