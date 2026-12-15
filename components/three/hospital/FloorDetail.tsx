"use client";

import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Color, MathUtils, ShaderMaterial, type Group, type Mesh } from "three";
import { DETAILED_LEVELS, levelById, levelIndex, SLAB, type LevelId } from "@/lib/hospital";
import { useHospitalStore } from "@/lib/hospitalStore";
import { matches, REDUCED_MOTION_QUERY } from "@/lib/hooks";
import { scene3d } from "./sceneState";
import { ClinicalOverlay } from "./ClinicalOverlay";
import { ToolRun } from "./ToolRun";

/** Seconds for the tools' work to grow across the whole floor. */
const BUILD_SECONDS = 3.4;
/** Wait for the floors above to clear before building. */
const BUILD_DELAY = 0.7;

const plateMaterial = new ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: { uOpacity: { value: 0 }, uColor: { value: new Color("#1BA3E0") } },
  vertexShader: /* glsl */ `
    varying vec2 vXZ;
    void main() {
      vec4 world = modelMatrix * vec4(position, 1.0);
      vXZ = world.xz;
      gl_Position = projectionMatrix * viewMatrix * world;
    }`,
  fragmentShader: /* glsl */ `
    uniform float uOpacity;
    uniform vec3 uColor;
    varying vec2 vXZ;
    float line(vec2 p, float size, float width) {
      vec2 g = abs(fract(p / size - 0.5) - 0.5) * size;
      vec2 w = fwidth(p) * width;
      vec2 l = 1.0 - smoothstep(vec2(0.0), w, g);
      return max(l.x, l.y);
    }
    void main() {
      float a = max(line(vXZ, 1.6, 1.0) * 0.25, line(vXZ, 8.0, 1.5));
      gl_FragColor = vec4(uColor, (0.08 + a * 0.6) * uOpacity);
      #include <colorspace_fragment>
    }`,
});

/** The level whose plate shows: only the floor explorer opens plates. */
const useOpenedPlate = () => useHospitalStore((s) => (s.mode === "floors" ? s.level : null));

/**
 * Inside the opened storey: a blueprint grid on the slab (until the real
 * interior's floor finishes are in) and, on the detailed levels, whatever the
 * MorphLab tools have laid out (ToolRun.tsx) and the clinical layers.
 */
export function FloorDetail() {
  const id = useOpenedPlate();
  if (!id) return null;
  return <Plate key={id} id={id} />;
}

function Plate({ id }: { id: LevelId }) {
  const level = levelById(id);
  const fp = level.fp;
  const group = useRef<Group>(null);
  const plate = useRef<Mesh>(null);
  const work = useRef<Group>(null);
  const opened = useRef(0);
  const detailed = DETAILED_LEVELS.includes(id);
  const index = levelIndex(id);

  useEffect(() => {
    scene3d.build = 0;
  }, []);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.1);
    const instant = matches(REDUCED_MOTION_QUERY);
    opened.current += dt;
    plateMaterial.uniforms.uOpacity.value = instant ? 1 : MathUtils.damp(plateMaterial.uniforms.uOpacity.value, 1, 4, dt);
    // The real interior's floor finishes take the grid's place.
    const real = scene3d.interior === index;
    if (plate.current) plate.current.visible = !real;
    // The tools' work hangs at ceiling height: the rooms view keeps it out of the plan.
    if (work.current) work.current.visible = !real || useHospitalStore.getState().floorView === "services";
    if (detailed) {
      scene3d.build = instant ? 1 : MathUtils.clamp((opened.current - BUILD_DELAY) / BUILD_SECONDS, 0, 1);
    }
  });
  useEffect(() => () => void (plateMaterial.uniforms.uOpacity.value = 0), []);

  return (
    <group ref={group} position={[0, level.elevation, 0]}>
      <mesh ref={plate} material={plateMaterial} rotation-x={-Math.PI / 2} position={[fp.x, SLAB + 0.03, fp.z]} renderOrder={2}>
        <planeGeometry args={[fp.width, fp.depth]} />
      </mesh>
      <group ref={work}>{detailed && <ToolRun id={id} />}</group>
      {detailed && <ClinicalOverlay id={id} />}
    </group>
  );
}
