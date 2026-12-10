"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  MeshBasicMaterial,
  Object3D,
  type BufferGeometry,
  type IUniform,
  type InstancedMesh,
} from "three";
import {
  CORES,
  LEVELS,
  PODIUM_TOP,
  ROOF_Y,
  SYSTEM_COLOR,
  SYSTEM_ORDER,
  type SystemId,
} from "@/lib/hospital";
import { useHospitalStore } from "@/lib/hospitalStore";
import { matches, REDUCED_MOTION_QUERY } from "@/lib/hooks";
import { scene3d } from "./sceneState";

/** Seconds for the systems to rise from the basement to the roof. */
const RISE_SECONDS = 2.6;
const BASE_Y = -5;

interface Piece {
  x: number;
  y: number;
  z: number;
  /** Size along x / y / z (pipes: diameter in x and z). */
  sx: number;
  sy: number;
  sz: number;
  /** Bottom of the piece: it shows once the rise passes it. */
  from: number;
}

/** Where each system runs inside a core (offset from the core centre, m). */
const RISER_OFFSET: Record<SystemId, [number, number]> = {
  hvac: [-2.2, 3],
  plumbing: [-0.6, 3.4],
  fire: [0.6, 3.4],
  medgas: [1.6, 3.4],
  electrical: [2.6, 3.1],
};

/** Height of each system's main inside a storey, below the slab above (m). */
const MAIN_DROP: Record<SystemId, number> = {
  hvac: 1.0,
  plumbing: 0.45,
  fire: 0.7,
  medgas: 0.55,
  electrical: 1.25,
};

const MAIN_SIZE: Record<SystemId, [number, number]> = {
  hvac: [0.9, 0.5],
  plumbing: [0.18, 0.18],
  fire: [0.2, 0.2],
  medgas: [0.12, 0.12],
  electrical: [0.45, 0.1],
};

/** Risers in the cores, mains along each storey's corridor, HVAC branches out to the facades. */
function schematic(system: SystemId): { risers: Piece[]; runs: Piece[] } {
  const risers: Piece[] = [];
  const runs: Piece[] = [];
  const [ox, oz] = RISER_OFFSET[system];
  const top = (zone: "podium" | "tower") => (zone === "tower" ? ROOF_Y : PODIUM_TOP);
  for (const zone of ["podium", "tower"] as const) {
    for (const c of CORES[zone]) {
      // Tower cores also run through the podium: draw them once, from the tower list.
      if (zone === "podium" && CORES.tower.some((t) => t.x === c.x && t.z === c.z)) continue;
      const height = top(zone) - BASE_Y;
      const d = system === "hvac" ? 1.1 : system === "electrical" ? 0.5 : 0.32;
      risers.push({ x: c.x + ox, y: BASE_Y + height / 2, z: c.z + oz, sx: d, sy: height, sz: d, from: BASE_Y });
    }
  }
  const [w, h] = MAIN_SIZE[system];
  for (const level of LEVELS) {
    if (level.zone === "basement" && level.id !== "B1") continue;
    const fp = level.fp;
    const y = level.elevation + level.height - MAIN_DROP[system];
    const spines = level.zone === "tower" ? [fp.z] : [fp.z - 13, fp.z + 13];
    const len = fp.width - 6;
    for (const s of spines) {
      const z = s + oz * 0.35;
      runs.push({ x: fp.x, y, z, sx: len, sy: h, sz: w, from: level.elevation });
      if (system === "hvac") {
        for (const bx of [-0.33, 0, 0.33]) {
          const reach = level.zone === "tower" ? fp.depth / 2 - 3 : 11;
          runs.push({ x: fp.x + bx * len, y: y - 0.05, z: s, sx: 0.6, sy: 0.35, sz: reach * 2, from: level.elevation });
        }
      }
    }
  }
  const byFrom = (a: Piece, b: Piece) => a.from - b.from;
  risers.sort(byFrom);
  runs.sort(byFrom);
  return { risers, runs };
}

interface FlowUniforms {
  uTime: IUniform<number>;
  uColor: IUniform<Color>;
}

type FlowMaterial = MeshBasicMaterial & { userData: { uniforms: FlowUniforms } };

const fillDummy = new Object3D();

/** Writes each piece's transform into an instanced mesh. */
function fillPieces(mesh: InstancedMesh | null, pieces: Piece[]) {
  if (!mesh) return;
  pieces.forEach((p, i) => {
    fillDummy.position.set(p.x, p.y, p.z);
    fillDummy.scale.set(p.sx, p.sy, p.sz);
    fillDummy.updateMatrix();
    mesh.setMatrixAt(i, fillDummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
}

/** Opacity and flow time, through the mesh (both meshes share the memoised material). */
function setFlow(mesh: InstancedMesh | null, opacity: number, time: number) {
  const flow = mesh?.material as FlowMaterial | undefined;
  if (!flow) return;
  flow.opacity = opacity;
  flow.userData.uniforms.uTime.value = time;
}

/** Unlit material with bright bands travelling along the services (the "flow"). */
function makeFlowMaterial(color: string): FlowMaterial {
  const uniforms: FlowUniforms = { uTime: { value: 0 }, uColor: { value: new Color(color) } };
  const material = new MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false });
  material.userData.uniforms = uniforms;
  material.customProgramCacheKey = () => "hospital-flow";
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vFlowWorld;")
      .replace(
        "#include <project_vertex>",
        /* glsl */ `#include <project_vertex>
        vec4 flowPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          flowPos = instanceMatrix * flowPos;
        #endif
        vFlowWorld = (modelMatrix * flowPos).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;\nuniform vec3 uColor;\nvarying vec3 vFlowWorld;")
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
        float s = fract((vFlowWorld.x * 0.6 + vFlowWorld.y + vFlowWorld.z * 0.6) * 0.12 - uTime * 0.45);
        float band = smoothstep(0.0, 0.08, s) * (1.0 - smoothstep(0.16, 0.3, s));
        diffuseColor.rgb = uColor * (0.55 + 1.25 * band);`,
      );
  };
  return material as FlowMaterial;
}

/**
 * MEP tab: the services through the whole building as a glowing schematic
 * (risers in the cores, mains on every storey) under the x-rayed facade.
 * Rises from the basement when the tab opens; systems switch on and off.
 */
export function MepSchematic() {
  const geos = useMemo(() => ({ box: new BoxGeometry(1, 1, 1), pipe: new CylinderGeometry(0.5, 0.5, 1, 8) }), []);
  useEffect(() => () => Object.values(geos).forEach((g) => g.dispose()), [geos]);
  const rise = useRef(0);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.1);
    const active = useHospitalStore.getState().mode === "mep";
    if (!active) rise.current = 0;
    else rise.current = matches(REDUCED_MOTION_QUERY) ? 1 : Math.min(1, rise.current + dt / RISE_SECONDS);
  });

  return (
    <group name="mep-schematic">
      {SYSTEM_ORDER.map((system) => (
        <SystemSchematic key={system} system={system} geos={geos} rise={rise} />
      ))}
    </group>
  );
}

function SystemSchematic({
  system,
  geos,
  rise,
}: {
  system: SystemId;
  geos: { box: BufferGeometry; pipe: BufferGeometry };
  rise: { current: number };
}) {
  const data = useMemo(() => schematic(system), [system]);
  const material = useMemo(() => makeFlowMaterial(SYSTEM_COLOR[system]), [system]);
  useEffect(() => () => material.dispose(), [material]);
  const risers = useRef<InstancedMesh>(null);
  const runs = useRef<InstancedMesh>(null);
  const riserGeo = system === "hvac" || system === "electrical" ? geos.box : geos.pipe;
  const dummy = useMemo(() => new Object3D(), []);
  const grown = useRef(-1);

  useLayoutEffect(() => {
    fillPieces(risers.current, data.risers);
    fillPieces(runs.current, data.runs);
    grown.current = -1;
  }, [data]);

  useFrame(({ clock }) => {
    const on = useHospitalStore.getState().systems[system];
    const opacity = scene3d.xray * (on ? 1 : 0);
    setFlow(risers.current, opacity, matches(REDUCED_MOTION_QUERY) ? 0 : clock.elapsedTime);
    const visible = opacity > 0.01;
    const y = BASE_Y + rise.current * (ROOF_Y - BASE_Y + 6);
    // Risers grow upwards with the rise; mains appear storey by storey as it passes.
    const r = risers.current;
    if (r) {
      r.visible = visible;
      if (grown.current !== y) {
        grown.current = y;
        data.risers.forEach((p, i) => {
          const h = Math.max(0.001, Math.min(p.sy, y - p.from));
          dummy.position.set(p.x, p.from + h / 2, p.z);
          dummy.scale.set(p.sx, h, p.sz);
          dummy.updateMatrix();
          r.setMatrixAt(i, dummy.matrix);
        });
        r.instanceMatrix.needsUpdate = true;
      }
    }
    const m = runs.current;
    if (m) {
      m.visible = visible;
      let n = 0;
      while (n < data.runs.length && data.runs[n].from <= y) n++;
      m.count = n;
    }
  });

  return (
    <group>
      <instancedMesh ref={risers} args={[riserGeo, material, data.risers.length]} frustumCulled={false} />
      <instancedMesh ref={runs} args={[geos.box, material, data.runs.length]} frustumCulled={false} />
    </group>
  );
}
