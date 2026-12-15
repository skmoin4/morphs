"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { BackSide, Color, Fog, MathUtils, Vector3, type DirectionalLight, type HemisphereLight, type Mesh } from "three";
import { daylight } from "@/lib/hospital";
import { useHospitalStore } from "@/lib/hospitalStore";
import { matches, REDUCED_MOTION_QUERY } from "@/lib/hooks";
import { BakedEnvironment } from "../scene/Environment";
import { POOL } from "./lightPools";
import { scene3d } from "./sceneState";

/** Shadow box around the building (m): podium plus the site around it. */
const SHADOW_EXTENT = 140;
const SUN_DISTANCE = 260;
/** Where the moon hangs at night (unit vector, upper north-west). */
const MOON_DIR = new Vector3(-0.45, 0.78, 0.43).normalize();
/** Hours per second the displayed time catches up with the slider. */
const TIME_DAMPING = 5;

const skyUniforms = {
  uZenith: { value: new Color() },
  uHorizon: { value: new Color() },
  uSunDir: { value: new Vector3(0, 1, 0) },
  uSunColor: { value: new Color() },
  uNight: { value: 0 },
};

/** Gradient sky with a sun disc by day and a field of stars by night. */
function Sky() {
  const ref = useRef<Mesh>(null);
  // Centred on the camera, so the shader's horizon sits at eye level and meets the fog.
  useFrame(({ camera }) => ref.current?.position.copy(camera.position));
  return (
    <mesh ref={ref} scale={1200} renderOrder={-1} frustumCulled={false}>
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
          uniform vec3 uZenith;
          uniform vec3 uHorizon;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform float uNight;
          varying vec3 vDir;
          float starHash(vec3 p) {
            return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453);
          }
          void main() {
            vec3 dir = normalize(vDir);
            float h = clamp(dir.y, 0.0, 1.0);
            vec3 col = mix(uHorizon, uZenith, pow(h, 0.5));
            // Sun: tight disc plus a wide warm glow, faded out below the horizon.
            float sunUp = smoothstep(-0.08, 0.04, uSunDir.y);
            float d = max(dot(dir, normalize(uSunDir)), 0.0);
            col += uSunColor * (pow(d, 1600.0) * 6.0 + pow(d, 12.0) * 0.28) * sunUp * (1.0 - uNight);
            // Stars: sparse cells on a fine grid of directions, only well above the horizon.
            vec3 cell = floor(dir * 260.0);
            float star = step(0.9975, starHash(cell)) * smoothstep(0.08, 0.35, dir.y);
            col += vec3(0.75, 0.85, 1.0) * star * uNight * (0.5 + 0.5 * starHash(cell + 7.0));
            gl_FragColor = vec4(col, 1.0);
            #include <colorspace_fragment>
          }`
        }
      />
    </mesh>
  );
}

/**
 * Time of day for the hospital scene: sky, fog, sun / moon key (the only
 * shadow caster), hemisphere fill and environment intensity. Runs first
 * in the scene so everything after reads this frame's light. The shadow map only re-renders when the sun moves or
 * storeys move (scene3d.moved).
 */
export function Daylight({ shadowMapSize }: { shadowMapSize: number }) {
  const sun = useRef<DirectionalLight>(null);
  const hemi = useRef<HemisphereLight>(null);
  const fog = useMemo(() => new Fog("#cfe2ee", 260, 900), []);
  const dir = useMemo(() => new Vector3(), []);
  const lastShadowTime = useRef(Number.NaN);

  // Shadows are baked on demand, not every frame.
  useEffect(() => {
    lastShadowTime.current = Number.NaN;
  }, [shadowMapSize]);

  useFrame(({ gl, scene }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.1);
    const target = useHospitalStore.getState().time;
    scene3d.time = matches(REDUCED_MOTION_QUERY)
      ? target
      : MathUtils.damp(scene3d.time, target, TIME_DAMPING, dt);
    if (Math.abs(scene3d.time - target) < 0.002) scene3d.time = target;
    const l = daylight(scene3d.time, scene3d.light);

    skyUniforms.uZenith.value.copy(l.zenith);
    skyUniforms.uHorizon.value.copy(l.horizon);
    skyUniforms.uSunDir.value.set(l.sun[0], l.sun[1], l.sun[2]);
    skyUniforms.uSunColor.value.copy(l.sunColor);
    skyUniforms.uNight.value = l.night;

    fog.color.copy(l.horizon);
    if (scene.background instanceof Color) scene.background.copy(l.zenith);

    // Key light: the sun while it is up, the moon at night (never from below the ground).
    dir.set(l.sun[0], Math.max(l.sun[1], 0.06), l.sun[2]).normalize().lerp(MOON_DIR, l.night).normalize();
    const key = sun.current;
    if (key) {
      key.position.copy(dir).multiplyScalar(SUN_DISTANCE);
      key.color.copy(l.sunColor).lerp(MOON_COLOR, l.night);
      key.intensity = l.sunIntensity;
    }
    // Work light: an opened floor's interior gets a soft, neutral fill (more of it standing in a
    // room, under the floors above), so its rooms read at any hour.
    const st = useHospitalStore.getState();
    const workTarget = scene3d.interior >= 0 ? (st.space !== null ? 1 : 0.55 * scene3d.cutOn) : 0;
    work.value = matches(REDUCED_MOTION_QUERY) ? workTarget : MathUtils.damp(work.value, workTarget, 3, dt);
    const w = work.value;
    if (hemi.current) {
      hemi.current.color.copy(l.hemiSky).lerp(WORK_SKY, w * 0.75);
      hemi.current.groundColor.copy(l.hemiGround).lerp(WORK_GROUND, w * 0.75);
      // Standing in a room (w near 1) adds the light a lit room's walls and floor bounce round it;
      // at night less of it, where the floor's own fittings light the rooms instead (the pools).
      const bounce = POOL.has ? MathUtils.lerp(1, ROOM_NIGHT_SHARE, l.night) : 1;
      hemi.current.intensity =
        MathUtils.lerp(l.hemiIntensity, Math.max(l.hemiIntensity, WORK_INTENSITY), w) + (ROOM_INTENSITY - WORK_INTENSITY) * w ** 4 * bounce;
    }
    // The fittings' pools: there whenever a floor is open, strongest at night.
    POOL.strength.value = POOL.has ? w * MathUtils.lerp(POOL_DAY, POOL_NIGHT, l.night) : 0;
    if (scene.environment) scene.environmentIntensity = l.envIntensity * (1 + 0.35 * w);

    gl.shadowMap.autoUpdate = false;
    if (scene3d.moved || Math.abs(scene3d.time - lastShadowTime.current) > 0.01 || Number.isNaN(lastShadowTime.current)) {
      gl.shadowMap.needsUpdate = true;
      lastShadowTime.current = scene3d.time;
    }
  });

  return (
    <>
      <color attach="background" args={["#04090d"]} />
      {/* On the scene from the first frame: adding fog later would recompile every material. */}
      <primitive attach="fog" object={fog} />
      <Sky />
      <BakedEnvironment />
      <hemisphereLight ref={hemi} args={["#b9d6ee", "#3a3f3d", 0.8]} />
      <directionalLight
        ref={sun}
        position={[120, 200, 90]}
        intensity={2}
        castShadow
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-bias={-0.0005}
        shadow-normalBias={0.06}
        shadow-camera-left={-SHADOW_EXTENT}
        shadow-camera-right={SHADOW_EXTENT}
        shadow-camera-top={SHADOW_EXTENT}
        shadow-camera-bottom={-SHADOW_EXTENT}
        shadow-camera-near={20}
        shadow-camera-far={SUN_DISTANCE + 200}
      />
    </>
  );
}

const MOON_COLOR = new Color("#bcd2ff");
/** The work light's fill: warm white from above, a pale floor bounce. */
const WORK_SKY = new Color("#fff4e8");
const WORK_GROUND = new Color("#cfc8bd");
const WORK_INTENSITY = 1.7;
const ROOM_INTENSITY = 3.4;
/** Share of a room's bounce light left at night, when its fittings' pools take over. */
const ROOM_NIGHT_SHARE = 0.5;
/** Irradiance of a full pool under a fitting by day and by night. */
const POOL_DAY = 0.75;
const POOL_NIGHT = 3.2;
/** Eased work light, 0..1. */
const work = { value: 0 };
